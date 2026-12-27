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

interface TracePayload {
  sourceFile?: string;
  activeTimeline: number;
  activeTick: number;
  verified: boolean;
  nodes: DagNodeInput[];
  deltas?: TraceDelta[];
  constraintPlanes: Array<{ tick: number; label: string }>;
  causalityVariable?: string;
}

const vscode = acquireVsCodeApi();

let zoom = 1;
let statusFilter: DagStatusFilter = 'all';

let currentData: TracePayload = {
  activeTimeline: 1,
  activeTick: 0,
  verified: true,
  nodes: [],
  deltas: [],
  constraintPlanes: [],
};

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
      return { symbol: '▲', color: '#E5A93C', cls: 'status-warn' };
    default:
      return { symbol: '●', color: '#34D399', cls: 'status-valid' };
  }
}

function selectNode(timelineId: number, tick: number): void {
  currentData.activeTimeline = timelineId;
  currentData.activeTick = tick;
  render(currentData);
  vscode.postMessage({ type: 'jumpToNode', timelineId, tick });
}

function render(data: TracePayload): void {
  const statusEl = document.getElementById('trace-status');
  const sourceEl = document.getElementById('trace-source');
  const zoomEl = document.getElementById('zoom-label');
  const svg = document.getElementById('dag-svg');
  const inspector = document.getElementById('node-inspector');

  if (!statusEl || !sourceEl || !svg || !inspector) {
    return;
  }

  statusEl.className = `badge ${data.verified ? 'badge-valid' : 'badge-err'}`;
  statusEl.textContent = data.verified ? '● BLAKE3 Verified' : '✕ Unverified';
  sourceEl.textContent = data.sourceFile ?? 'No .vyltrace bundle loaded (showing live/sample state)';
  if (zoomEl) {
    zoomEl.textContent = `${Math.round(zoom * 100)}%`;
  }

  const layout = computeDagLayout(data.nodes, { statusFilter });
  svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
  svg.setAttribute('width', String(Math.round(layout.width * zoom)));
  svg.setAttribute('height', String(Math.round(layout.height * zoom)));

  const parts: string[] = [];

  for (let t = 0; t <= layout.maxTick; t++) {
    const y = layout.padY + t * layout.dy;
    parts.push(
      `<line x1="20" y1="${y}" x2="${layout.width - 20}" y2="${y}" stroke="var(--vscode-panel-border)" stroke-width="1" stroke-dasharray="3 3"/>`
    );
    parts.push(
      `<text x="12" y="${y + 4}" fill="var(--vscode-descriptionForeground)" font-size="11" font-family="var(--vscode-editor-font-family)">t=${t}</text>`
    );
  }

  for (const plane of data.constraintPlanes) {
    const y = layout.padY + plane.tick * layout.dy;
    parts.push(
      `<line x1="48" y1="${y}" x2="${layout.width - 24}" y2="${y}" stroke="#E5A93C" stroke-width="1.6" stroke-dasharray="6 3"/>`
    );
    parts.push(
      `<text x="${layout.width - 28}" y="${y - 6}" text-anchor="end" fill="#E5A93C" font-size="11">▲ ${escapeHtml(plane.label)}</text>`
    );
  }

  for (const edge of layout.edges) {
    if (edge.isFork) {
      parts.push(
        `<line x1="${edge.x1}" y1="${edge.y1}" x2="${edge.x2}" y2="${edge.y2}" stroke="#2CC7D0" stroke-width="1.8" stroke-dasharray="4 3"/>`
      );
    } else {
      parts.push(
        `<line x1="${edge.x1}" y1="${edge.y1}" x2="${edge.x2}" y2="${edge.y2}" stroke="#5B6BF8" stroke-width="2.2"/>`
      );
    }
  }

  const svgNS = 'http://www.w3.org/2000/svg';
  const svgChildren: SVGElement[] = [];

  for (const node of layout.nodes) {
    const isActive = node.timelineId === data.activeTimeline && node.tick === data.activeTick;
    const { symbol, color } = statusMarker(node.status);
    const r = isActive ? 11 : 8;
    const stroke = isActive ? '#2CC7D0' : color;

    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', 'dag-node');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `Timeline ${node.timelineId} tick ${node.tick} ${node.status}`);
    g.setAttribute('data-tl', String(node.timelineId));
    g.setAttribute('data-tick', String(node.tick));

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
    symText.setAttribute('fill', color);
    symText.setAttribute('font-size', '11');
    symText.setAttribute('font-weight', '700');
    symText.textContent = symbol;

    const labelText = document.createElementNS(svgNS, 'text');
    labelText.setAttribute('x', String(node.cx + 15));
    labelText.setAttribute('y', String(node.cy + 4));
    labelText.setAttribute('fill', 'var(--vscode-foreground)');
    labelText.setAttribute('font-size', '11');
    labelText.setAttribute('font-family', 'var(--vscode-editor-font-family)');
    labelText.textContent = `#${node.timelineId}@${node.tick}`;

    g.append(circle, symText, labelText);
    svgChildren.push(g);
  }

  const parsedSvg = new DOMParser().parseFromString(
    `<svg xmlns="${svgNS}">${parts.join('')}</svg>`,
    'image/svg+xml'
  );
  const nonNodeEls = Array.from(parsedSvg.documentElement.childNodes).map((n) =>
    document.importNode(n, true)
  );
  svg.replaceChildren(...nonNodeEls, ...svgChildren);

  svg.querySelectorAll('.dag-node').forEach((el) => {
    const activate = () => {
      const tl = Number(el.getAttribute('data-tl'));
      const tick = Number(el.getAttribute('data-tick'));
      selectNode(tl, tick);
    };
    el.addEventListener('click', activate);
    el.addEventListener('keydown', (ev: Event) => {
      const key = (ev as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
        ev.preventDefault();
        activate();
      } else if (key === 'ArrowDown' || key === 'ArrowRight') {
        ev.preventDefault();
        stepTick(1);
      } else if (key === 'ArrowUp' || key === 'ArrowLeft') {
        ev.preventDefault();
        stepTick(-1);
      }
    });
  });

  const selected =
    layout.nodes.find((n) => n.timelineId === data.activeTimeline && n.tick === data.activeTick) ??
    layout.nodes[0];

  if (!selected) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Select a node or load a .vyltrace bundle.';
    inspector.replaceChildren(empty);
    return;
  }

  const marker = statusMarker(selected.status);
  const frag = document.createDocumentFragment();

  if (data.causalityVariable) {
    const banner = document.createElement('div');
    banner.className = 'causality-banner';
    banner.append('◈ Causality Slice: ');
    const strong = document.createElement('strong');
    strong.className = 'mono';
    strong.textContent = data.causalityVariable;
    const clearBtn = document.createElement('button');
    clearBtn.id = 'btn-clear-causality';
    clearBtn.className = 'secondary btn-inline';
    clearBtn.textContent = 'Clear';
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
  copyBtn.id = 'btn-copy-hash';
  copyBtn.className = 'secondary btn-inline';
  copyBtn.textContent = 'Copy';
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
      td2.textContent = JSON.stringify(v);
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

  const deltas = data.deltas ?? [];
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
      td2.textContent = `${JSON.stringify(d.before)} → ${JSON.stringify(d.after)}`;
      tr.append(td1, td2);
      deltaTable.append(tr);
    }
  }
  frag.append(deltaTable);

  inspector.replaceChildren(frag);

  document.getElementById('btn-copy-hash')?.addEventListener('click', () => {
    vscode.postMessage({ type: 'copyHash', hash: selected.hash });
  });
  document.getElementById('btn-clear-causality')?.addEventListener('click', () => {
    currentData.causalityVariable = undefined;
    render(currentData);
  });
}

function stepTick(delta: number): void {
  const tlNodes = currentData.nodes
    .filter((n) => n.timelineId === currentData.activeTimeline)
    .sort((a, b) => a.tick - b.tick);
  if (tlNodes.length === 0) {
    return;
  }
  const idx = tlNodes.findIndex((n) => n.tick === currentData.activeTick);
  const nextIdx = Math.max(0, Math.min(tlNodes.length - 1, (idx < 0 ? 0 : idx) + delta));
  selectNode(tlNodes[nextIdx].timelineId, tlNodes[nextIdx].tick);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as {
    type?: string;
    payload?: TracePayload;
    timelineId?: number;
    tick?: number;
    variable?: string;
  };
  if (msg.type === 'setTrace' && msg.payload) {
    currentData = msg.payload;
    render(currentData);
  } else if (msg.type === 'setActivePosition') {
    if (typeof msg.timelineId === 'number') {
      currentData.activeTimeline = msg.timelineId;
    }
    if (typeof msg.tick === 'number') {
      currentData.activeTick = msg.tick;
    }
    render(currentData);
  } else if (msg.type === 'setCausalityHighlight') {
    currentData.causalityVariable = msg.variable;
    render(currentData);
  }
});

document.getElementById('btn-open-trace')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'pickTraceFile' });
});
document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
  zoom = Math.max(0.5, Number((zoom - 0.15).toFixed(2)));
  render(currentData);
});
document.getElementById('btn-zoom-reset')?.addEventListener('click', () => {
  zoom = 1;
  render(currentData);
});
document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
  zoom = Math.min(2.0, Number((zoom + 0.15).toFixed(2)));
  render(currentData);
});
document.getElementById('btn-prev-tick')?.addEventListener('click', () => stepTick(-1));
document.getElementById('btn-next-tick')?.addEventListener('click', () => stepTick(1));
document.getElementById('filter-status')?.addEventListener('change', (ev) => {
  statusFilter = (ev.target as HTMLSelectElement).value as DagStatusFilter;
  render(currentData);
});

render(currentData);
