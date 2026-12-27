import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';

export class ProofInspectorPanel {
  private panel: vscode.WebviewPanel | undefined;
  private lastDir: string | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getToolchain: () => ToolchainDiscoveryResult
  ) {}

  async open(manifestDir?: string): Promise<void> {
    this.lastDir = manifestDir;

    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        'veyll.proofInspector',
        'Veyll Loom · Proof & Dependency Inspector',
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview')],
        }
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
      this.panel.webview.onDidReceiveMessage(async (msg: { type?: string }) => {
        if (msg.type === 'refresh') {
          await this.refreshData();
        }
      });
      this.panel.webview.html = this.getHtml(this.panel.webview);
    } else {
      this.panel.reveal(vscode.ViewColumn.Beside);
    }

    await this.refreshData();
  }

  private async refreshData(): Promise<void> {
    if (!this.panel || !this.lastDir) {
      return;
    }

    let packageName = path.basename(this.lastDir);
    let packageVersion = '0.1.0';
    let packageClass = 'weave';
    const exportedConstraints: Array<{ name: string; expr: string }> = [];

    const tomlPath = path.join(this.lastDir, 'veyl.toml');
    if (fs.existsSync(tomlPath)) {
      const raw = fs.readFileSync(tomlPath, 'utf8');
      packageName = raw.match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1] ?? packageName;
      packageVersion = raw.match(/^\s*version\s*=\s*"([^"]+)"/m)?.[1] ?? packageVersion;
      packageClass = raw.match(/^\s*class\s*=\s*"([^"]+)"/m)?.[1] ?? packageClass;

      const constraintSection = raw.split(/^\s*\[constraints\]\s*$/m)[1]?.split(/^\s*\[/m)[0] ?? '';
      for (const line of constraintSection.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"([^"]+)"/);
        if (m) {
          exportedConstraints.push({ name: m[1], expr: m[2] });
        }
      }
    }

    let rootChecksum = '';
    let verifyStatus = 'unverified';
    const packages: Array<{ name: string; version: string; class: string; checksum: string }> = [];

    const tc = this.getToolchain();
    if (tc.loom.path && fs.existsSync(tomlPath)) {
      const [verifyRes, treeRes] = await Promise.all([
        runCli(tc.loom.path, ['--manifest-dir', this.lastDir, 'verify', '--proofs', '--json'], this.lastDir, 20_000),
        runCli(tc.loom.path, ['--manifest-dir', this.lastDir, 'tree', '--format', 'json'], this.lastDir, 10_000),
      ]);

      try {
        const v = JSON.parse(verifyRes.stdout) as { root_checksum?: string; status?: string };
        rootChecksum = v.root_checksum ?? '';
        verifyStatus = v.status ?? (verifyRes.exitCode === 0 ? 'verified' : 'failed');
      } catch {
        // Ignore parse error
      }

      try {
        const t = JSON.parse(treeRes.stdout) as {
          root_checksum?: string;
          packages?: Record<string, { version?: string; class?: string; checksum?: string }>;
        };
        rootChecksum = rootChecksum || t.root_checksum || '';
        for (const [name, info] of Object.entries(t.packages ?? {})) {
          packages.push({
            name,
            version: info.version ?? '?',
            class: info.class ?? 'weave',
            checksum: info.checksum ?? '',
          });
        }
      } catch {
        // Ignore parse error
      }
    }

    await this.panel.webview.postMessage({
      type: 'setProofData',
      payload: {
        packageName,
        packageVersion,
        packageClass,
        rootChecksum,
        verifyStatus,
        exportedConstraints,
        packages,
      },
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'webview.css')
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'proofInspector.js')
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Veyll Loom · Proof Inspector</title>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <strong>Veyll Loom · Proof &amp; Dependency Inspector</strong>
      <span id="verify-badge" class="badge badge-valid">● Ready</span>
    </div>
    <div class="toolbar">
      <button id="btn-refresh-proofs" class="secondary">Re-Verify Proofs</button>
    </div>
  </div>
  <div class="card" style="margin-bottom:14px;">
    <h2>Package &amp; BLAKE3 Root</h2>
    <table class="kv-table" id="pkg-meta"></table>
  </div>
  <div class="card" style="margin-bottom:14px;">
    <h2>Exported Temporal Constraints</h2>
    <table class="kv-table">
      <thead><tr><th>Constraint</th><th>Contract</th></tr></thead>
      <tbody id="constraints-body"></tbody>
    </table>
  </div>
  <div class="card">
    <h2>Locked Dependencies (veyl.lock)</h2>
    <table class="kv-table">
      <thead><tr><th>Package</th><th>Class</th><th>BLAKE3 Checksum</th></tr></thead>
      <tbody id="deps-body"></tbody>
    </table>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
