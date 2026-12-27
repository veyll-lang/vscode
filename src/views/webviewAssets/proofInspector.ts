interface VsCodeApi {
  postMessage(message: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

interface ProofPayload {
  packageName: string;
  packageVersion: string;
  packageClass: string;
  rootChecksum: string;
  verifyStatus: string;
  metaProofsSummary?: string;
  tlogCheckpoint?: string;
  exportedConstraints: Array<{ name: string; expr: string; kind?: 'exported' | 'required' }>;
  packages: Array<{ name: string; version: string; class: string; checksum: string }>;
}

const vscode = acquireVsCodeApi();

let lastPayload: ProofPayload | undefined;
let filterQuery = '';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function render(data: ProofPayload): void {
  const statusBadge = document.getElementById('verify-badge');
  const pkgMeta = document.getElementById('pkg-meta');
  const constraintsBody = document.getElementById('constraints-body');
  const depsBody = document.getElementById('deps-body');

  if (!statusBadge || !pkgMeta || !constraintsBody || !depsBody) {
    return;
  }

  const isVerified = data.verifyStatus === 'verified';
  statusBadge.className = `badge ${isVerified ? 'badge-valid' : 'badge-warn'}`;
  statusBadge.textContent = isVerified ? '● Proofs & BLAKE3 Verified' : `▲ ${data.verifyStatus}`;

  const copyBtn = data.rootChecksum
    ? ' <button id="btn-copy-root" class="secondary btn-inline">Copy</button>'
    : '';
  const metaRow = data.metaProofsSummary
    ? `<tr><th>META/proofs.json</th><td class="mono">${escapeHtml(data.metaProofsSummary)}</td></tr>`
    : '';
  const tlogRow = data.tlogCheckpoint
    ? `<tr><th>loom-tlog</th><td class="mono">● ${escapeHtml(data.tlogCheckpoint)}</td></tr>`
    : '';

  pkgMeta.innerHTML = `
    <tr><th>Package</th><td class="mono">${escapeHtml(data.packageName)}@${escapeHtml(data.packageVersion)}</td></tr>
    <tr><th>Loom Class</th><td><span class="badge badge-indigo">${escapeHtml(data.packageClass)}</span></td></tr>
    <tr><th>Root BLAKE3</th><td class="mono">${escapeHtml(data.rootChecksum || 'Not locked yet')}${copyBtn}</td></tr>
    ${metaRow}
    ${tlogRow}
  `;

  document.getElementById('btn-copy-root')?.addEventListener('click', () => {
    if (data.rootChecksum) {
      vscode.postMessage({ type: 'copyRootChecksum', checksum: data.rootChecksum });
    }
  });

  const q = filterQuery.trim().toLowerCase();
  const filteredConstraints = q
    ? data.exportedConstraints.filter(
        (c) => c.name.toLowerCase().includes(q) || c.expr.toLowerCase().includes(q)
      )
    : data.exportedConstraints;

  constraintsBody.innerHTML =
    filteredConstraints.length > 0
      ? filteredConstraints
          .map((c) => {
            const isReq = c.kind === 'required';
            const badge = isReq
              ? '<span class="status-warn">▲</span>'
              : '<span class="status-valid">●</span>';
            return `<tr><td class="mono">${badge} ${escapeHtml(c.name)}</td><td class="mono">${escapeHtml(c.expr)}</td></tr>`;
          })
          .join('')
      : '<tr><td colspan="2">No matching constraints.</td></tr>';

  const filteredDeps = q
    ? data.packages.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.class.toLowerCase().includes(q) ||
          p.checksum.toLowerCase().includes(q)
      )
    : data.packages;

  depsBody.innerHTML =
    filteredDeps.length > 0
      ? filteredDeps
          .map(
            (p) =>
              `<tr><td class="mono">${escapeHtml(p.name)}@${escapeHtml(p.version)}</td><td>${escapeHtml(p.class)}</td><td class="mono">${escapeHtml(p.checksum)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="3">Zero matching locked dependencies.</td></tr>';
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as { type?: string; payload?: ProofPayload };
  if (msg.type === 'setProofData' && msg.payload) {
    lastPayload = msg.payload;
    render(lastPayload);
  }
});

document.getElementById('btn-refresh-proofs')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'refresh' });
});
document.getElementById('btn-run-lock')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'runCommand', command: 'veyll.loom.lock' });
});
document.getElementById('btn-run-verify')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'runCommand', command: 'veyll.loom.verify' });
});
document.getElementById('proof-filter')?.addEventListener('input', (ev) => {
  filterQuery = (ev.target as HTMLInputElement).value;
  if (lastPayload) {
    render(lastPayload);
  }
});
