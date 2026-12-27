import { computeDagLayout, type DagNodeInput, type DagStatusFilter } from '../dagLayout.js';

interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

interface TraceDelta {
  state: string;
  before: unknown;
  after: unknown;
}

interface PrunedInfo {
  timelineId: number;
  constraintName: string;
  violationTick: number;
  violationValue: string;
}

interface ConvergedInfo {
  from: number;
  into: number;
  atTick: number;
  stateHash: string;
}

interface TracePayload {
  sourceFile?: string;
  tracePath?: string;
  activeTimeline: number;
  activeTick: number;
  verified: boolean;
  nodes: DagNodeInput[];
  pruned?: PrunedInfo[];
  converged?: ConvergedInfo[];
  deltas?: TraceDelta[];
  constraintPlanes: Array<{ tick: number; label: string }>;
  causalityVariable?: string;
}

const vscode = acquireVsCodeApi();

let zoom = 1;
let statusFilter: DagStatusFilter = 'all';
let showPruned = true;
let activeTab: 'dag' | 'heatmap' | 'diff' | 'explain' = 'dag';
let playTimer: number | undefined;

let currentData: TracePayload = {
  activeTimeline: 1,
  activeTick: 0,
  verified: true,
  nodes: [],
  pruned: [],
  converged: [],
  deltas: [],
  constraintPlanes: [],
};

function unwrapVeyllValue(val: unknown): unknown {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 1) {
      const [tag, inner] = entries[0];
      if (tag === 'Int' || tag === 'Float' || tag === 'Bool' || tag === 'String' || tag === 'Decimal') {
        return inner;
      }
    }
  }
  return val;
}

function formatVal(val: unknown): string {
  const unwrapped = unwrapVeyllValue(val);
  return typeof unwrapped === 'string' ? unwrapped : JSON.stringify(unwrapped);
}

function statusMarker(status: DagNodeInput['status']): {
  symbol: string;
  color: string;
  cls: string;
} {
  switch (status) {
    case 'Pruned':
    case 'Violation':
      return { symbol: '✕', color: '#F45B69', cls: 'status-err' };
    case 'Converged':
      return { symbol: '▲', color: '#2CC7D0', cls: 'badge-cyan' };
    default:
      return { symbol: '●', color: '#34D399', cls: 'status-valid' };
  }
}

function getTimelineIds(): number[] {
  return Array.from(new Set(currentData.nodes.map((n) => n.timelineId))).sort((a, b) => a - b);
}

function getTicksForTimeline(timelineId: number): number[] {
  return currentData.nodes
    .filter((n) => n.timelineId === timelineId)
    .map((n) => n.tick)
    .sort((a, b) => a - b);
}

function computeDeltasForNode(timelineId: number, tick: number): TraceDelta[] {
  const curr = currentData.nodes.find((n) => n.timelineId === timelineId && n.tick === tick);
  const prev = currentData.nodes.find((n) => n.timelineId === timelineId && n.tick === tick - 1);
  if (!curr || !prev) {
    return currentData.deltas ?? [];
  }
  const keys = Array.from(new Set([...Object.keys(prev.values), ...Object.keys(curr.values)])).sort();
  const diffs: TraceDelta[] = [];
  for (const k of keys) {
    const b = formatVal(prev.values[k]);
    const a = formatVal(curr.values[k]);
    if (b !== a) {
      diffs.push({ state: k, before: unwrapVeyllValue(prev.values[k]), after: unwrapVeyllValue(curr.values[k]) });
    }
  }
  return diffs;
}

function selectNode(timelineId: number, tick: number): void {
  currentData.activeTimeline = timelineId;
  currentData.activeTick = tick;
  renderAll();
  vscode.postMessage({ type: 'jumpToNode', timelineId, tick });
}

function stepTick(delta: number): void {
  const ticks = getTicksForTimeline(currentData.activeTimeline);
  if (ticks.length === 0) {
    return;
  }
  const idx = ticks.indexOf(currentData.activeTick);
  const nextIdx =
    idx === -1 ? 0 : Math.max(0, Math.min(ticks.length - 1, idx + delta));
  selectNode(currentData.activeTimeline, ticks[nextIdx]);
}

function stepTimeline(delta: number): void {
  const ids = getTimelineIds();
  if (ids.length === 0) {
    return;
  }
  const idx = ids.indexOf(currentData.activeTimeline);
  const nextIdx = idx === -1 ? 0 : Math.max(0, Math.min(ids.length - 1, idx + delta));
  const nextTl = ids[nextIdx];
  const ticks = getTicksForTimeline(nextTl);
  const targetTick = ticks.includes(currentData.activeTick) ? currentData.activeTick : (ticks[0] ?? 0);
  selectNode(nextTl, targetTick);
}

function switchTab(tab: 'dag' | 'heatmap' | 'diff' | 'explain'): void {
  activeTab = tab;
  const tabs: Array<'dag' | 'heatmap' | 'diff' | 'explain'> = ['dag', 'heatmap', 'diff', 'explain'];
  for (const t of tabs) {
    const btn = document.getElementById(`tab-${t}`);
    const view = document.getElementById(`view-${t}`);
    const active = t === tab;
    if (btn) {
      btn.className = active ? 'active-tab' : 'secondary';
      btn.setAttribute('aria-selected', String(active));
    }
    if (view) {
      view.classList.toggle('hidden', !active);
    }
  }
  if (tab === 'heatmap') {
    renderHeatmap();
  } else if (tab === 'diff') {
    renderDiff();
  }
}

function renderTelemetry(): void {
  const statusEl = document.getElementById('trace-status');
  const sourceEl = document.getElementById('trace-source');
  const statTimelines = document.getElementById('stat-timelines');
  const statTicks = document.getElementById('stat-ticks');
  const statPruned = document.getElementById('stat-pruned');
  const statConverged = document.getElementById('stat-converged');
  const statHash = document.getElementById('stat-hash');

  if (statusEl) {
    statusEl.className = `badge ${currentData.verified ? 'badge-valid' : 'badge-err'}`;
    statusEl.textContent = currentData.verified ? '● BLAKE3 Verified' : '✕ Unverified';
  }
  if (sourceEl) {
    sourceEl.textContent = currentData.sourceFile ?? 'No .vyltrace loaded';
  }

  const ids = getTimelineIds();
  const prunedCount = currentData.pruned?.length ?? 0;
  const convergedCount = currentData.converged?.length ?? 0;
  const surviving = Math.max(0, ids.length - prunedCount);

  if (statTimelines) {
    statTimelines.textContent = ids.length ? String(surviving) : '—';
  }
  if (statTicks) {
    statTicks.textContent = currentData.nodes.length ? String(currentData.nodes.length) : '—';
  }
  if (statPruned) {
    statPruned.textContent = currentData.nodes.length ? String(prunedCount) : '—';
  }
  if (statConverged) {
    statConverged.textContent = currentData.nodes.length ? String(convergedCount) : '—';
  }

  const activeNode = currentData.nodes.find(
    (n) => n.timelineId === currentData.activeTimeline && n.tick === currentData.activeTick
  );
  if (statHash) {
    const h = activeNode?.hash ?? '';
    statHash.textContent = h ? `${h.slice(0, 10)}…${h.slice(-4)}` : '—';
  }
}

function renderRail(): void {
  const rail = document.getElementById('timeline-rail');
  const filterInput = document.getElementById('rail-filter') as HTMLInputElement | null;
  if (!rail) {
    return;
  }
  const q = (filterInput?.value ?? '').trim().toLowerCase();
  const prunedMap = new Map((currentData.pruned ?? []).map((p) => [p.timelineId, p]));
  const convergedMap = new Map((currentData.converged ?? []).map((c) => [c.from, c]));

  const items: HTMLButtonElement[] = [];
  for (const id of getTimelineIds()) {
    const tlNodes = currentData.nodes.filter((n) => n.timelineId === id);
    const prune = prunedMap.get(id);
    const conv = convergedMap.get(id);
    const status = prune ? 'Pruned' : conv ? 'Converged' : 'Active';
    const subText = prune
      ? `${prune.constraintName} @ t=${prune.violationTick}`
      : conv
        ? `-> #${conv.into} @ t=${conv.atTick}`
        : `${tlNodes.length} ticks`;

    const searchable = `#${id} ${status} ${subText}`.toLowerCase();
    if (q && !searchable.includes(q)) {
      continue;
    }

    const btn = document.createElement('button');
    btn.className = 'rail-item';
    if (id === currentData.activeTimeline) {
      btn.classList.add('active');
    }
    if (prune) {
      btn.classList.add('pruned');
    } else if (conv) {
      btn.classList.add('converged');
    }

    const head = document.createElement('div');
    head.className = 'rail-head';
    const idSpan = document.createElement('span');
    idSpan.textContent = `#${id}`;
    const stSpan = document.createElement('span');
    const mk = statusMarker(status);
    stSpan.className = mk.cls;
    stSpan.textContent = `${mk.symbol} ${status}`;
    head.append(idSpan, stSpan);

    const sub = document.createElement('div');
    sub.className = 'rail-sub';
    sub.textContent = subText;

    btn.append(head, sub);
    btn.addEventListener('click', () => {
      const ticks = getTicksForTimeline(id);
      const t = ticks.includes(currentData.activeTick) ? currentData.activeTick : (ticks[0] ?? 0);
      selectNode(id, t);
    });
    items.push(btn);
  }
  rail.replaceChildren(...items);
}

function renderScrubber(): void {
  const slider = document.getElementById('tick-slider') as HTMLInputElement | null;
  const label = document.getElementById('cursor-label');
  const ticks = getTicksForTimeline(currentData.activeTimeline);
  const minT = ticks[0] ?? 0;
  const maxT = ticks[ticks.length - 1] ?? 0;
  if (slider) {
    slider.min = String(minT);
    slider.max = String(maxT);
    slider.value = String(currentData.activeTick);
  }
  if (label) {
    label.textContent = `#${currentData.activeTimeline} @ t=${currentData.activeTick}`;
  }
}

function renderDag(): void {
  const zoomEl = document.getElementById('zoom-label');
  const svg = document.getElementById('dag-svg');
  if (!svg) {
    return;
  }
  if (zoomEl) {
    zoomEl.textContent = `${Math.round(zoom * 100)}%`;
  }

  const visibleNodes = showPruned
    ? currentData.nodes
    : currentData.nodes.filter((n) => n.status !== 'Pruned' && n.status !== 'Violation');

  const layout = computeDagLayout(visibleNodes, { statusFilter });
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
  svg.setAttribute('width', String(Math.round(layout.width * zoom)));
  svg.setAttribute('height', String(Math.round(layout.height * zoom)));

  const svgNS = 'http://www.w3.org/2000/svg';
  const children: SVGElement[] = [];

  const defs = document.createElementNS(svgNS, 'defs');
  const pattern = document.createElementNS(svgNS, 'pattern');
  pattern.setAttribute('id', 'dagGrid');
  pattern.setAttribute('width', '24');
  pattern.setAttribute('height', '24');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  const dot = document.createElementNS(svgNS, 'circle');
  dot.setAttribute('cx', '2');
  dot.setAttribute('cy', '2');
  dot.setAttribute('r', '1');
  dot.setAttribute('fill', 'var(--vscode-panel-border)');
  pattern.append(dot);
  defs.append(pattern);
  children.push(defs);

  const bgRect = document.createElementNS(svgNS, 'rect');
  bgRect.setAttribute('width', '100%');
  bgRect.setAttribute('height', '100%');
  bgRect.setAttribute('fill', 'url(#dagGrid)');
  children.push(bgRect);

  for (let t = 0; t <= layout.maxTick; t++) {
    const y = layout.padY + t * layout.dy;
    const guide = document.createElementNS(svgNS, 'line');
    guide.setAttribute('x1', '20');
    guide.setAttribute('y1', String(y));
    guide.setAttribute('x2', String(layout.width - 20));
    guide.setAttribute('y2', String(y));
    guide.setAttribute('stroke', 'var(--vscode-panel-border)');
    guide.setAttribute('stroke-width', '1');
    guide.setAttribute('stroke-dasharray', '3 3');
    children.push(guide);

    const lbl = document.createElementNS(svgNS, 'text');
    lbl.setAttribute('x', '12');
    lbl.setAttribute('y', String(y + 4));
    lbl.setAttribute('fill', 'var(--vscode-descriptionForeground)');
    lbl.setAttribute('font-size', '11');
    lbl.setAttribute('font-family', 'var(--vscode-editor-font-family)');
    lbl.textContent = `t=${t}`;
    children.push(lbl);
  }

  for (const plane of currentData.constraintPlanes) {
    const y = layout.padY + plane.tick * layout.dy;
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', '48');
    line.setAttribute('y1', String(y));
    line.setAttribute('x2', String(layout.width - 24));
    line.setAttribute('y2', String(y));
    line.setAttribute('stroke', '#E5A93C');
    line.setAttribute('stroke-width', '1.6');
    line.setAttribute('stroke-dasharray', '6 3');
    children.push(line);

    const txt = document.createElementNS(svgNS, 'text');
    txt.setAttribute('x', String(layout.width - 28));
    txt.setAttribute('y', String(y - 6));
    txt.setAttribute('text-anchor', 'end');
    txt.setAttribute('fill', '#E5A93C');
    txt.setAttribute('font-size', '11');
    txt.textContent = `▲ ${plane.label}`;
    children.push(txt);
  }

  for (const edge of layout.edges) {
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', String(edge.x1));
    line.setAttribute('y1', String(edge.y1));
    line.setAttribute('x2', String(edge.x2));
    line.setAttribute('y2', String(edge.y2));
    if (edge.isFork) {
      line.setAttribute('stroke', '#2CC7D0');
      line.setAttribute('stroke-width', '1.8');
      line.setAttribute('stroke-dasharray', '4 3');
    } else {
      line.setAttribute('stroke', '#5B6BF8');
      line.setAttribute('stroke-width', '2.2');
    }
    children.push(line);
  }

  for (const node of layout.nodes) {
    const isActive =
      node.timelineId === currentData.activeTimeline && node.tick === currentData.activeTick;
    const { symbol, color } = statusMarker(node.status);
    const r = isActive ? 11 : 8;
    const stroke = isActive ? '#E5A93C' : color;

    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', 'dag-node');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `Timeline ${node.timelineId} tick ${node.tick} ${node.status}`);

    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', String(node.cx));
    circle.setAttribute('cy', String(node.cy));
    circle.setAttribute('r', String(r));
    circle.setAttribute('fill', 'var(--vscode-editor-background)');
    circle.setAttribute('stroke', stroke);
    circle.setAttribute('stroke-width', isActive ? '3' : '2');

    const symText = document.createElementNS(svgNS, 'text');
    symText.setAttribute('x', String(node.cx));
    symText.setAttribute('y', String(node.cy + 4));
    symText.setAttribute('text-anchor', 'middle');
    symText.setAttribute('fill', isActive ? '#E5A93C' : color);
    symText.setAttribute('font-size', '11');
    symText.setAttribute('font-weight', '700');
    symText.textContent = isActive ? '◆' : symbol;

    const labelText = document.createElementNS(svgNS, 'text');
    labelText.setAttribute('x', String(node.cx + 15));
    labelText.setAttribute('y', String(node.cy + 4));
    labelText.setAttribute('fill', 'var(--vscode-foreground)');
    labelText.setAttribute('font-size', '11');
    labelText.setAttribute('font-family', 'var(--vscode-editor-font-family)');
    labelText.textContent = `#${node.timelineId}@${node.tick}`;

    g.append(circle, symText, labelText);
    g.addEventListener('click', () => selectNode(node.timelineId, node.tick));
    g.addEventListener('keydown', (ev: Event) => {
      const key = (ev as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
        ev.preventDefault();
        selectNode(node.timelineId, node.tick);
      }
    });
    children.push(g);
  }

  svg.replaceChildren(...children);
}

function renderHeatmap(): void {
  const container = document.getElementById('heatmap-container');
  const detail = document.getElementById('heatmap-detail');
  if (!container) {
    return;
  }

  const rows: HTMLDivElement[] = [];
  for (const id of getTimelineIds()) {
    const row = document.createElement('div');
    row.className = 'hm-row';
    const lbl = document.createElement('span');
    lbl.className = 'hm-label';
    lbl.textContent = `#${id}`;
    row.append(lbl);

    for (const tick of getTicksForTimeline(id)) {
      const deltas = computeDeltasForNode(id, tick);
      const cell = document.createElement('button');
      cell.className = 'hm-cell';
      if (deltas.length > 0) {
        cell.classList.add('hm-hot');
      }
      if (id === currentData.activeTimeline && tick === currentData.activeTick) {
        cell.classList.add('active');
      }
      cell.textContent = `t${tick}:${deltas.length}`;
      cell.addEventListener('click', () => {
        if (detail) {
          detail.textContent =
            deltas.length > 0
              ? `#${id}@t=${tick}: ${deltas.map((d) => `${d.state} (${formatVal(d.before)} → ${formatVal(d.after)})`).join(', ')}`
              : `#${id}@t=${tick}: no state mutations`;
        }
        selectNode(id, tick);
      });
      row.append(cell);
    }
    rows.push(row);
  }
  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Load a .vyltrace bundle to view the state mutations matrix.';
    container.replaceChildren(empty);
  } else {
    container.replaceChildren(...rows);
  }
}

function populateSelectors(): void {
  const ids = getTimelineIds();
  const leftSel = document.getElementById('diff-left') as HTMLSelectElement | null;
  const rightSel = document.getElementById('diff-right') as HTMLSelectElement | null;
  const explainSel = document.getElementById('explain-timeline') as HTMLSelectElement | null;

  for (const sel of [leftSel, rightSel]) {
    if (!sel) {
      continue;
    }
    const prev = sel.value;
    const opts = ids.map((id) => {
      const o = document.createElement('option');
      o.value = String(id);
      o.textContent = `Timeline #${id}`;
      return o;
    });
    sel.replaceChildren(...opts);
    if (prev && ids.includes(Number(prev))) {
      sel.value = prev;
    } else if (sel === rightSel && ids.length > 1) {
      sel.value = String(ids[1]);
    }
  }

  if (explainSel) {
    const prev = explainSel.value;
    const prunedIds = (currentData.pruned ?? []).map((p) => p.timelineId);
    const list = prunedIds.length > 0 ? prunedIds : ids;
    const opts = list.map((id) => {
      const o = document.createElement('option');
      o.value = String(id);
      o.textContent = `Timeline #${id}`;
      return o;
    });
    explainSel.replaceChildren(...opts);
    if (prev && list.includes(Number(prev))) {
      explainSel.value = prev;
    }
  }
}

function renderDiff(): void {
  const leftSel = document.getElementById('diff-left') as HTMLSelectElement | null;
  const rightSel = document.getElementById('diff-right') as HTMLSelectElement | null;
  const keyFilter = (document.getElementById('diff-key-filter') as HTMLInputElement | null)?.value.trim().toLowerCase() ?? '';
  const kpis = document.getElementById('diff-kpis');
  const tbody = document.getElementById('diff-body');
  if (!leftSel || !rightSel || !tbody || !kpis) {
    return;
  }

  const leftId = Number(leftSel.value);
  const rightId = Number(rightSel.value);
  const leftMap = new Map(currentData.nodes.filter((n) => n.timelineId === leftId).map((n) => [n.tick, n]));
  const rightMap = new Map(currentData.nodes.filter((n) => n.timelineId === rightId).map((n) => [n.tick, n]));
  const ticks = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()])).sort((a, b) => a - b);

  let firstDiv: number | undefined;
  let changedTicks = 0;
  const rows: HTMLTableRowElement[] = [];

  for (const t of ticks) {
    const l = leftMap.get(t);
    const r = rightMap.get(t);
    const keys = Array.from(
      new Set([...Object.keys(l?.values ?? {}), ...Object.keys(r?.values ?? {})])
    ).sort();
    let tickChanged = false;
    for (const k of keys) {
      if (keyFilter && !k.toLowerCase().includes(keyFilter)) {
        continue;
      }
      const lv = l ? formatVal(l.values[k]) : '—';
      const rv = r ? formatVal(r.values[k]) : '—';
      const same = lv === rv;
      if (!same) {
        tickChanged = true;
      }
      const tr = document.createElement('tr');
      const c1 = document.createElement('td');
      c1.className = 'mono';
      c1.textContent = `t=${t} · ${k}`;
      const c2 = document.createElement('td');
      c2.className = 'mono';
      c2.textContent = lv;
      const c3 = document.createElement('td');
      c3.className = 'mono';
      c3.textContent = rv;
      const c4 = document.createElement('td');
      c4.className = same ? 'status-valid' : 'status-warn';
      c4.textContent = same ? '● Match' : '▲ Diff';
      tr.append(c1, c2, c3, c4);
      rows.push(tr);
    }
    if (tickChanged) {
      changedTicks++;
      if (firstDiv === undefined) {
        firstDiv = t;
      }
    }
  }

  const unchangedTicks = Math.max(0, ticks.length - changedTicks);
  const makeKpi = (lbl: string, val: string): HTMLDivElement => {
    const card = document.createElement('div');
    card.className = 'kpi-card';
    const l = document.createElement('div');
    l.className = 'kpi-label';
    l.textContent = lbl;
    const v = document.createElement('div');
    v.className = 'kpi-val';
    v.textContent = val;
    card.append(l, v);
    return card;
  };
  kpis.replaceChildren(
    makeKpi('First Divergence', firstDiv === undefined ? 'None' : `t=${firstDiv}`),
    makeKpi('Changed Ticks', String(changedTicks)),
    makeKpi('Unchanged Ticks', String(unchangedTicks))
  );
  tbody.replaceChildren(...rows);
}

function renderInspector(): void {
  const inspector = document.getElementById('node-inspector');
  if (!inspector) {
    return;
  }

  const selected =
    currentData.nodes.find(
      (n) => n.timelineId === currentData.activeTimeline && n.tick === currentData.activeTick
    ) ?? currentData.nodes[0];

  if (!selected) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Select a node or load a .vyltrace bundle.';
    inspector.replaceChildren(empty);
    return;
  }

  const marker = statusMarker(selected.status);
  const frag = document.createDocumentFragment();

  if (currentData.causalityVariable) {
    const banner = document.createElement('div');
    banner.className = 'causality-banner';
    banner.append('◈ Causality Slice: ');
    const strong = document.createElement('strong');
    strong.className = 'mono';
    strong.textContent = currentData.causalityVariable;
    const clearBtn = document.createElement('button');
    clearBtn.className = 'secondary btn-inline';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', () => {
      currentData.causalityVariable = undefined;
      renderInspector();
    });
    banner.append(strong, ' ', clearBtn);
    frag.append(banner);
  }

  const makeKvRow = (label: string, valueNode: Node | string, valueClass?: string): HTMLTableRowElement => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.textContent = label;
    const td = document.createElement('td');
    if (valueClass) {
      td.className = valueClass;
    }
    if (typeof valueNode === 'string') {
      td.textContent = valueNode;
    } else {
      td.append(valueNode);
    }
    tr.append(th, td);
    return tr;
  };

  const metaTable = document.createElement('table');
  metaTable.className = 'kv-table';
  const statusSpan = document.createElement('span');
  statusSpan.className = marker.cls;
  statusSpan.textContent = `${marker.symbol} ${selected.status}`;

  const hashFrag = document.createDocumentFragment();
  const copyBtn = document.createElement('button');
  copyBtn.className = 'secondary btn-inline';
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'copyHash', hash: selected.hash });
  });
  hashFrag.append(selected.hash, ' ', copyBtn);

  metaTable.append(
    makeKvRow('Timeline / Tick', `#${selected.timelineId} @ t=${selected.tick}`, 'mono'),
    makeKvRow('Status', statusSpan),
    makeKvRow('BLAKE3 Root', hashFrag, 'mono')
  );
  frag.append(metaTable);

  const snapHeading = document.createElement('h2');
  snapHeading.className = 'section-heading';
  snapHeading.textContent = 'State Snapshot';
  frag.append(snapHeading);

  const snapTable = document.createElement('table');
  snapTable.className = 'kv-table';
  const snapHeader = document.createElement('tr');
  const sh1 = document.createElement('th');
  sh1.textContent = 'State';
  const sh2 = document.createElement('th');
  sh2.textContent = 'Value';
  snapHeader.append(sh1, sh2);
  snapTable.append(snapHeader);

  const entries = Object.entries(selected.values);
  if (entries.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 2;
    td.textContent = 'No state values';
    tr.append(td);
    snapTable.append(tr);
  } else {
    for (const [k, v] of entries) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.className = 'mono';
      td1.textContent = k;
      const td2 = document.createElement('td');
      td2.className = 'mono';
      td2.textContent = formatVal(v);
      tr.append(td1, td2);
      snapTable.append(tr);
    }
  }
  frag.append(snapTable);

  const deltaHeading = document.createElement('h2');
  deltaHeading.className = 'section-heading';
  deltaHeading.textContent = 'State Deltas (t-1 → t)';
  frag.append(deltaHeading);

  const deltaTable = document.createElement('table');
  deltaTable.className = 'kv-table';
  const deltaHeader = document.createElement('tr');
  const dh1 = document.createElement('th');
  dh1.textContent = 'State';
  const dh2 = document.createElement('th');
  dh2.textContent = 'Transition';
  deltaHeader.append(dh1, dh2);
  deltaTable.append(deltaHeader);

  const deltas = computeDeltasForNode(selected.timelineId, selected.tick);
  if (deltas.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 2;
    td.textContent = 'No state transitions';
    tr.append(td);
    deltaTable.append(tr);
  } else {
    for (const d of deltas) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.className = 'mono';
      td1.textContent = d.state;
      const td2 = document.createElement('td');
      td2.className = 'mono';
      td2.textContent = `${formatVal(d.before)} → ${formatVal(d.after)}`;
      tr.append(td1, td2);
      deltaTable.append(tr);
    }
  }
  frag.append(deltaTable);

  inspector.replaceChildren(frag);
}

function renderAll(): void {
  renderTelemetry();
  renderRail();
  renderScrubber();
  renderDag();
  renderInspector();
  if (activeTab === 'heatmap') {
    renderHeatmap();
  } else if (activeTab === 'diff') {
    renderDiff();
  }
}

document.getElementById('btn-open-trace')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'pickTraceFile' });
});
document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
  zoom = Math.min(2.5, zoom + 0.25);
  renderDag();
});
document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
  zoom = Math.max(0.5, zoom - 0.25);
  renderDag();
});
document.getElementById('btn-zoom-reset')?.addEventListener('click', () => {
  zoom = 1;
  renderDag();
});
document.getElementById('btn-toggle-pruned')?.addEventListener('click', (e) => {
  showPruned = !showPruned;
  (e.currentTarget as HTMLElement).classList.toggle('toggled-on', showPruned);
  renderDag();
});
document.getElementById('btn-first-tick')?.addEventListener('click', () => {
  const ticks = getTicksForTimeline(currentData.activeTimeline);
  if (ticks.length > 0) {
    selectNode(currentData.activeTimeline, ticks[0]);
  }
});
document.getElementById('btn-last-tick')?.addEventListener('click', () => {
  const ticks = getTicksForTimeline(currentData.activeTimeline);
  if (ticks.length > 0) {
    selectNode(currentData.activeTimeline, ticks[ticks.length - 1]);
  }
});
document.getElementById('btn-prev-tick')?.addEventListener('click', () => stepTick(-1));
document.getElementById('btn-next-tick')?.addEventListener('click', () => stepTick(1));
document.getElementById('btn-play')?.addEventListener('click', () => {
  const btn = document.getElementById('btn-play');
  if (playTimer !== undefined) {
    window.clearInterval(playTimer);
    playTimer = undefined;
    if (btn) {
      btn.textContent = '▶ Play';
    }
    return;
  }
  if (btn) {
    btn.textContent = '⏸ Pause';
  }
  playTimer = window.setInterval(() => {
    const ticks = getTicksForTimeline(currentData.activeTimeline);
    const maxT = ticks[ticks.length - 1] ?? 0;
    if (currentData.activeTick >= maxT) {
      window.clearInterval(playTimer);
      playTimer = undefined;
      if (btn) {
        btn.textContent = '▶ Play';
      }
      return;
    }
    stepTick(1);
  }, 550);
});
document.getElementById('tick-slider')?.addEventListener('input', (e) => {
  const tick = Number((e.target as HTMLInputElement).value);
  selectNode(currentData.activeTimeline, tick);
});
document.getElementById('filter-status')?.addEventListener('change', (e) => {
  statusFilter = (e.target as HTMLSelectElement).value as DagStatusFilter;
  renderDag();
});
document.getElementById('rail-filter')?.addEventListener('input', () => renderRail());
document.getElementById('tab-dag')?.addEventListener('click', () => switchTab('dag'));
document.getElementById('tab-heatmap')?.addEventListener('click', () => switchTab('heatmap'));
document.getElementById('tab-diff')?.addEventListener('click', () => switchTab('diff'));
document.getElementById('tab-explain')?.addEventListener('click', () => switchTab('explain'));
document.getElementById('diff-left')?.addEventListener('change', () => renderDiff());
document.getElementById('diff-right')?.addEventListener('change', () => renderDiff());
document.getElementById('diff-key-filter')?.addEventListener('input', () => renderDiff());
document.getElementById('btn-swap-diff')?.addEventListener('click', () => {
  const l = document.getElementById('diff-left') as HTMLSelectElement | null;
  const r = document.getElementById('diff-right') as HTMLSelectElement | null;
  if (l && r) {
    const tmp = l.value;
    l.value = r.value;
    r.value = tmp;
    renderDiff();
  }
});
document.getElementById('btn-run-explain')?.addEventListener('click', () => {
  const tl = Number((document.getElementById('explain-timeline') as HTMLSelectElement | null)?.value ?? currentData.activeTimeline);
  const whatIf = (document.getElementById('explain-whatif') as HTMLInputElement | null)?.value.trim();
  const constraint = (document.getElementById('explain-constraint') as HTMLInputElement | null)?.value.trim();
  const out = document.getElementById('explain-output');
  if (out) {
    out.textContent = 'Running veyl-trace explain…';
  }
  vscode.postMessage({ type: 'runExplain', timelineId: tl, whatIf, constraint });
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    return;
  }
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    stepTick(-1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    stepTick(1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    stepTimeline(-1);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    stepTimeline(1);
  } else if (e.key === ' ') {
    e.preventDefault();
    document.getElementById('btn-play')?.click();
  } else if (e.key === '1') {
    switchTab('dag');
  } else if (e.key === '2') {
    switchTab('heatmap');
  } else if (e.key === '3') {
    switchTab('diff');
  } else if (e.key === '4') {
    switchTab('explain');
  }
});

window.addEventListener('message', (event) => {
  const msg = event.data as { type?: string; payload?: unknown; timelineId?: number; tick?: number; variable?: string };
  if (msg.type === 'setTrace' && msg.payload) {
    currentData = msg.payload as TracePayload;
    populateSelectors();
    renderAll();
  } else if (msg.type === 'setActivePosition') {
    currentData.activeTimeline = msg.timelineId ?? currentData.activeTimeline;
    currentData.activeTick = msg.tick ?? currentData.activeTick;
    renderAll();
  } else if (msg.type === 'setCausalityHighlight') {
    currentData.causalityVariable = msg.variable;
    renderInspector();
  } else if (msg.type === 'explainResult') {
    const out = document.getElementById('explain-output');
    if (out) {
      const p = msg.payload as { error?: string; raw?: string } | undefined;
      out.textContent = p?.error ?? p?.raw ?? 'No explain output returned.';
    }
  }
});

renderAll();
