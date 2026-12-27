interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

interface TraceNode {
  timelineId: number;
  tick: number;
  status: 'Active' | 'Converged' | 'Pruned' | 'Violation';
  hash: string;
  values: Record<string, unknown>;
}

interface TracePayload {
  sourceFile?: string;
  activeTimeline: number;
  activeTick: number;
  verified: boolean;
  nodes: TraceNode[];
  constraintPlanes: Array<{ tick: number; label: string }>;
}

const vscode = acquireVsCodeApi();

let currentData: TracePayload = {
  activeTimeline: 1,
  activeTick: 0,
  verified: true,
  nodes: [],
  constraintPlanes: [],
};

function statusMarker(status: TraceNode['status']): { symbol: string; color: string } {
  switch (status) {
    case 'Pruned':
    case 'Violation':
      return { symbol: '✕', color: '#EF4444' };
    case 'Converged':
      return { symbol: '▲', color: '#F59E0B' };
    default:
      return { symbol: '●', color: '#34D399' };
  }
}

function render(data: TracePayload): void {
  const statusEl = document.getElementById('trace-status');
  const sourceEl = document.getElementById('trace-source');
  const svg = document.getElementById('dag-svg');
  const inspector = document.getElementById('node-inspector');

  if (!statusEl || !sourceEl || !svg || !inspector) {
    return;
  }

  statusEl.className = `badge ${data.verified ? 'badge-valid' : 'badge-err'}`;
  statusEl.textContent = data.verified ? '● BLAKE3 Verified' : '✕ Unverified';
  sourceEl.textContent = data.sourceFile ?? 'No .vyltrace bundle loaded (showing live/sample state)';

  // 1:2 slope (dx = 44, dy = 88 -> atan2(88, 44) = 63.43 deg)
  const dx = 44;
  const dy = 88;
  const padX = 72;
  const padY = 44;

  const timelines = Array.from(new Set(data.nodes.map((n) => n.timelineId))).sort((a, b) => a - b);
  const maxTick = data.nodes.reduce((m, n) => Math.max(m, n.tick), 0);

  const width = Math.max(540, padX * 2 + timelines.length * 140 + maxTick * dx);
  const height = Math.max(300, padY * 2 + (maxTick + 1) * dy);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));

  const parts: string[] = [];

  // Tick ruler + orthogonal amber constraint planes
  for (let t = 0; t <= maxTick; t++) {
    const y = padY + t * dy;
    parts.push(
      `<line x1="20" y1="${y}" x2="${width - 20}" y2="${y}" stroke="var(--vscode-panel-border)" stroke-width="1" stroke-dasharray="3 3"/>`
    );
    parts.push(
      `<text x="12" y="${y + 4}" fill="var(--vscode-descriptionForeground)" font-size="11" font-family="var(--vscode-editor-font-family)">t=${t}</text>`
    );
  }

  for (const plane of data.constraintPlanes) {
    const y = padY + plane.tick * dy;
    parts.push(
      `<line x1="48" y1="${y}" x2="${width - 24}" y2="${y}" stroke="#F59E0B" stroke-width="1.6" stroke-dasharray="6 3"/>`
    );
    parts.push(
      `<text x="${width - 28}" y="${y - 6}" text-anchor="end" fill="#F59E0B" font-size="11">▲ ${escapeHtml(plane.label)}</text>`
    );
  }

  // Edges along 1:2 slope
  for (const tl of timelines) {
    const tlIdx = timelines.indexOf(tl);
    const tlNodes = data.nodes.filter((n) => n.timelineId === tl).sort((a, b) => a.tick - b.tick);
    for (let i = 1; i < tlNodes.length; i++) {
      const prev = tlNodes[i - 1];
      const curr = tlNodes[i];
      const x1 = padX + tlIdx * 130 + prev.tick * dx;
      const y1 = padY + prev.tick * dy;
      const x2 = padX + tlIdx * 130 + curr.tick * dx;
      const y2 = padY + curr.tick * dy;
      parts.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5B6BF8" stroke-width="2.2"/>`
      );
    }
  }

  // Nodes
  for (const node of data.nodes) {
    const tlIdx = timelines.indexOf(node.timelineId);
    const cx = padX + tlIdx * 130 + node.tick * dx;
    const cy = padY + node.tick * dy;
    const isActive = node.timelineId === data.activeTimeline && node.tick === data.activeTick;
    const { symbol, color } = statusMarker(node.status);
    const r = isActive ? 11 : 8;
    const stroke = isActive ? '#2CC7D0' : color;

    parts.push(
      `<g class="dag-node" data-tl="${node.timelineId}" data-tick="${node.tick}">` +
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--vscode-editor-background)" stroke="${stroke}" stroke-width="${isActive ? 3 : 2}"/>` +
        `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${color}" font-size="11" font-weight="700">${symbol}</text>` +
        `<text x="${cx + 15}" y="${cy + 4}" fill="var(--vscode-foreground)" font-size="11" font-family="var(--vscode-editor-font-family)">#${node.timelineId}@${node.tick}</text>` +
        `</g>`
    );
  }

  svg.innerHTML = parts.join('');

  svg.querySelectorAll('.dag-node').forEach((el) => {
    el.addEventListener('click', () => {
      const tl = Number(el.getAttribute('data-tl'));
      const tick = Number(el.getAttribute('data-tick'));
      currentData.activeTimeline = tl;
      currentData.activeTick = tick;
      render(currentData);
      vscode.postMessage({ type: 'jumpToNode', timelineId: tl, tick });
    });
  });

  const selected =
    data.nodes.find((n) => n.timelineId === data.activeTimeline && n.tick === data.activeTick) ??
    data.nodes[0];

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

  inspector.innerHTML = `
    <table class="kv-table">
      <tr><th>Timeline / Tick</th><td class="mono">#${selected.timelineId} @ t=${selected.tick}</td></tr>
      <tr><th>Status</th><td><span style="color:${marker.color}">${marker.symbol} ${escapeHtml(selected.status)}</span></td></tr>
      <tr><th>BLAKE3 Root</th><td class="mono">${escapeHtml(selected.hash)}</td></tr>
    </table>
    <h2 style="margin-top:12px;">State Snapshot</h2>
    <table class="kv-table">
      <tr><th>State</th><th>Value</th></tr>
      ${rows || '<tr><td colspan="2">No state values</td></tr>'}
    </table>
  `;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as { type?: string; payload?: TracePayload; timelineId?: number; tick?: number };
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
  }
});

document.getElementById('btn-open-trace')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'pickTraceFile' });
});

render(currentData);
