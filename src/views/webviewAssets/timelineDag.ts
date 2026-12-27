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

  for (const node of layout.nodes) {
    const isActive = node.timelineId === data.activeTimeline && node.tick === data.activeTick;
    const { symbol, color } = statusMarker(node.status);
    const r = isActive ? 11 : 8;
    const stroke = isActive ? '#2CC7D0' : color;

    parts.push(
      `<g class="dag-node" tabindex="0" role="button" aria-label="Timeline ${node.timelineId} tick ${node.tick} ${node.status}" data-tl="${node.timelineId}" data-tick="${node.tick}">` +
        `<circle cx="${node.cx}" cy="${node.cy}" r="${r}" fill="var(--vscode-editor-background)" stroke="${stroke}" stroke-width="${isActive ? 3 : 2}"/>` +
        `<text x="${node.cx}" y="${node.cy + 4}" text-anchor="middle" fill="${color}" font-size="11" font-weight="700">${symbol}</text>` +
        `<text x="${node.cx + 15}" y="${node.cy + 4}" fill="var(--vscode-foreground)" font-size="11" font-family="var(--vscode-editor-font-family)">#${node.timelineId}@${node.tick}</text>` +
        `</g>`
    );
  }

  svg.innerHTML = parts.join('');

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
    inspector.innerHTML = '<div class="empty-state">Select a node or load a .vyltrace bundle.</div>';
    return;
  }

  const marker = statusMarker(selected.status);
  const rows = Object.entries(selected.values)
    .map(
      ([k, v]) =>
        `<tr><td class="mono">${escapeHtml(k)}</td><td class="mono">${escapeHtml(JSON.stringify(v))}</td></tr>`
    )
    .join('');

  const deltaRows = (data.deltas ?? [])
    .map(
      (d) =>
        `<tr><td class="mono">${escapeHtml(d.state)}</td><td class="mono">${escapeHtml(JSON.stringify(d.before))} → ${escapeHtml(JSON.stringify(d.after))}</td></tr>`
    )
    .join('');

  const causalityBanner = data.causalityVariable
    ? `<div class="causality-banner">◈ Causality Slice: <strong class="mono">${escapeHtml(data.causalityVariable)}</strong> <button id="btn-clear-causality" class="secondary btn-inline">Clear</button></div>`
    : '';

  inspector.innerHTML = `
    ${causalityBanner}
    <table class="kv-table">
      <tr><th>Timeline / Tick</th><td class="mono">#${selected.timelineId} @ t=${selected.tick}</td></tr>
      <tr><th>Status</th><td><span class="${marker.cls}">${marker.symbol} ${escapeHtml(selected.status)}</span></td></tr>
      <tr><th>BLAKE3 Root</th><td class="mono">${escapeHtml(selected.hash)} <button id="btn-copy-hash" class="secondary btn-inline">Copy</button></td></tr>
    </table>
    <h2 class="section-heading">State Snapshot</h2>
    <table class="kv-table">
      <tr><th>State</th><th>Value</th></tr>
      ${rows || '<tr><td colspan="2">No state values</td></tr>'}
    </table>
    <h2 class="section-heading">State Deltas (t-1 → t)</h2>
    <table class="kv-table">
      <tr><th>State</th><th>Transition</th></tr>
      ${deltaRows || '<tr><td colspan="2">No state transitions</td></tr>'}
    </table>
  `;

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
