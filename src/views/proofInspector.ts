import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  parseLoomTreeJson,
  parseLoomVerifyJson,
  parseVeylTomlMetadata,
} from '../loom/parser.js';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
import { buildWebviewCsp } from './csp.js';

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
      this.panel.iconPath = {
        light: vscode.Uri.joinPath(this.extensionUri, 'assets', 'activity-bar', 'loom-sidebar.svg'),
        dark: vscode.Uri.joinPath(this.extensionUri, 'assets', 'activity-bar', 'loom-sidebar.svg'),
      };
      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
      this.panel.webview.onDidReceiveMessage(
        async (msg: { type?: string; checksum?: string; command?: string }) => {
          if (msg.type === 'refresh') {
            await this.refreshData();
          } else if (msg.type === 'copyRootChecksum' && msg.checksum) {
            await vscode.env.clipboard.writeText(msg.checksum);
            void vscode.window.showInformationMessage('● Copied root BLAKE3 checksum to clipboard.');
          } else if (msg.type === 'runCommand' && msg.command) {
            await vscode.commands.executeCommand(msg.command);
            await this.refreshData();
          }
        }
      );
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
    const exportedConstraints: Array<{
      name: string;
      expr: string;
      kind: 'exported' | 'required';
    }> = [];

    const tomlPath = path.join(this.lastDir, 'veyl.toml');
    if (fs.existsSync(tomlPath)) {
      const meta = parseVeylTomlMetadata(fs.readFileSync(tomlPath, 'utf8'));
      packageName = meta.name ?? packageName;
      packageVersion = meta.version ?? packageVersion;
      packageClass = meta.pkgClass ?? packageClass;
      for (const c of meta.constraints) {
        exportedConstraints.push({ name: c.name, expr: c.expr, kind: 'exported' });
      }
      for (const c of meta.requiredConstraints) {
        exportedConstraints.push({ name: `${c.name} (required)`, expr: c.expr, kind: 'required' });
      }
    }

    let metaProofsSummary: string | undefined;
    const metaProofsPath = path.join(this.lastDir, 'META', 'proofs.json');
    if (fs.existsSync(metaProofsPath)) {
      try {
        const rawProofs = JSON.parse(fs.readFileSync(metaProofsPath, 'utf8')) as {
          proofs?: unknown[];
          status?: string;
        };
        const count = Array.isArray(rawProofs.proofs) ? rawProofs.proofs.length : 0;
        metaProofsSummary = `${count} proof attestation(s) · ${rawProofs.status ?? 'present'}`;
      } catch {
        metaProofsSummary = 'META/proofs.json present';
      }
    }

    let rootChecksum = '';
    let verifyStatus = 'unverified';
    let tlogCheckpoint: string | undefined;
    const packages: Array<{ name: string; version: string; class: string; checksum: string }> = [];

    const tc = this.getToolchain();
    if (tc.loom.path && fs.existsSync(tomlPath)) {
      const [verifyRes, treeRes, tlogRes] = await Promise.all([
        runCli(
          tc.loom.path,
          ['--manifest-dir', this.lastDir, 'verify', '--proofs', '--json'],
          this.lastDir,
          20_000
        ),
        runCli(
          tc.loom.path,
          ['--manifest-dir', this.lastDir, 'tree', '--format', 'json'],
          this.lastDir,
          10_000
        ),
        runCli(
          tc.loom.path,
          ['--manifest-dir', this.lastDir, 'tlog', 'checkpoint'],
          this.lastDir,
          8_000
        ),
      ]);

      if (tlogRes.exitCode === 0 && tlogRes.stdout.trim()) {
        tlogCheckpoint = tlogRes.stdout.trim().split(/\r?\n/)[0];
      }

      const verified = parseLoomVerifyJson(verifyRes.stdout);
      if (verified) {
        rootChecksum = verified.rootChecksum ?? '';
        verifyStatus = verified.status;
      } else {
        verifyStatus = verifyRes.exitCode === 0 ? 'verified' : 'failed';
      }

      const tree = parseLoomTreeJson(treeRes.stdout);
      if (tree) {
        rootChecksum = rootChecksum || tree.rootChecksum || '';
        for (const pkg of tree.packages) {
          packages.push({
            name: pkg.isDiamond ? `▲ ${pkg.name}` : pkg.name,
            version: pkg.version,
            class: pkg.pkgClass,
            checksum: pkg.checksum ?? '',
          });
        }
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
        metaProofsSummary,
        tlogCheckpoint,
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
  <meta http-equiv="Content-Security-Policy" content="${buildWebviewCsp(webview.cspSource, nonce)}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Veyll Loom · Proof Inspector</title>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <strong>Veyll Loom · Proof &amp; Dependency Inspector</strong>
      <span id="verify-badge" class="badge badge-valid" aria-live="polite">● Ready</span>
    </div>
    <div class="toolbar">
      <input id="proof-filter" class="filter-input" type="search" placeholder="Filter constraints or deps…" aria-label="Filter constraints or dependencies">
      <button id="btn-run-lock" class="secondary">Lock</button>
      <button id="btn-run-verify" class="secondary">Verify Proofs</button>
      <button id="btn-refresh-proofs" class="secondary">Refresh</button>
    </div>
  </div>
  <main role="main">
    <div class="card card-spaced">
      <h2>Package &amp; BLAKE3 Root</h2>
      <table class="kv-table" id="pkg-meta"></table>
    </div>
    <div class="card card-spaced">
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
  </main>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
