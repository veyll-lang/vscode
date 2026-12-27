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
  exportedConstraints: Array<{ name: string; expr: string }>;
  packages: Array<{ name: string; version: string; class: string; checksum: string }>;
}

const vscode = acquireVsCodeApi();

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

  pkgMeta.innerHTML = `
    <tr><th>Package</th><td class="mono">${escapeHtml(data.packageName)}@${escapeHtml(data.packageVersion)}</td></tr>
    <tr><th>Loom Class</th><td><span class="badge badge-indigo">${escapeHtml(data.packageClass)}</span></td></tr>
    <tr><th>Root BLAKE3</th><td class="mono">${escapeHtml(data.rootChecksum || 'Not locked yet')}</td></tr>
  `;

  constraintsBody.innerHTML =
    data.exportedConstraints.length > 0
      ? data.exportedConstraints
          .map(
            (c) =>
              `<tr><td class="mono">● ${escapeHtml(c.name)}</td><td class="mono">${escapeHtml(c.expr)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="2">No constraints declared in veyl.toml or .vyl sources.</td></tr>';

  depsBody.innerHTML =
    data.packages.length > 0
      ? data.packages
          .map(
            (p) =>
              `<tr><td class="mono">${escapeHtml(p.name)}@${escapeHtml(p.version)}</td><td>${escapeHtml(p.class)}</td><td class="mono">${escapeHtml(p.checksum)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="3">Zero external locked dependencies.</td></tr>';
}

window.addEventListener('message', (event: MessageEvent) => {
  const msg = event.data as { type?: string; payload?: ProofPayload };
  if (msg.type === 'setProofData' && msg.payload) {
    render(msg.payload);
  }
});

document.getElementById('btn-refresh-proofs')?.addEventListener('click', () => {
  vscode.postMessage({ type: 'refresh' });
});
