import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { buildInspectArgs, parseTraceInspectJson } from '../debug/traceParser.js';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
import { buildWebviewCsp } from './csp.js';

export function buildTimelineDagHtml(
  extensionUri: vscode.Uri,
  webview: vscode.Webview
): string {
  const nonce = crypto.randomBytes(16).toString('base64');
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'webview.css')
  );
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'timelineDag.js')
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${buildWebviewCsp(webview.cspSource, nonce)}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Veyll Trace · 1:2 Timeline DAG</title>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <strong>Veyll Trace · 1:2-Slope Timeline DAG</strong>
      <span id="trace-status" class="badge badge-cyan" aria-live="polite">● Ready</span>
      <span id="trace-source" class="mono"></span>
    </div>
    <div class="toolbar">
      <select id="filter-status" class="filter-input" aria-label="Filter timeline nodes by status">
        <option value="all">All Statuses</option>
        <option value="Active">● Active</option>
        <option value="Converged">▲ Converged</option>
        <option value="Pruned">✕ Pruned</option>
      </select>
      <button id="btn-prev-tick" class="secondary" aria-label="Previous tick">◀ Prev</button>
      <button id="btn-next-tick" class="secondary" aria-label="Next tick">Next ▶</button>
      <button id="btn-zoom-out" class="secondary" aria-label="Zoom out">−</button>
      <button id="btn-zoom-reset" class="secondary" aria-label="Reset zoom"><span id="zoom-label">100%</span></button>
      <button id="btn-zoom-in" class="secondary" aria-label="Zoom in">+</button>
      <button id="btn-open-trace" class="secondary">Open .vyltrace…</button>
    </div>
  </div>
  <main class="layout" role="main">
    <div class="card">
      <h2>Branching Execution (63.43° / 1:2 Slope)</h2>
      <div class="dag-container">
        <svg id="dag-svg" class="dag" role="img" aria-label="Veyll branching timeline DAG"></svg>
      </div>
    </div>
    <div class="card">
      <h2>Tick &amp; BLAKE3 Inspector</h2>
      <div id="node-inspector" aria-live="polite"></div>
    </div>
  </main>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

export async function inspectAndPostTrace(
  webview: vscode.Webview,
  getToolchain: () => ToolchainDiscoveryResult,
  tracePath: string
): Promise<void> {
  const tc = getToolchain();
  if (!tc.veylTrace.path) {
    void vscode.window.showWarningMessage(
      '▲ `veyl-trace` is required to inspect .vyltrace files.'
    );
    return;
  }

  const hasIdx = fs.existsSync(`${tracePath}.idx`);
  const args = buildInspectArgs(tracePath, { indexed: hasIdx, verifyHash: hasIdx });
  const res = await runCli(tc.veylTrace.path, args);
  if (res.exitCode !== 0 && !res.stdout) {
    void vscode.window.showErrorMessage(`✕ Failed to inspect ${tracePath}: ${res.stderr}`);
    return;
  }

  const parsed = parseTraceInspectJson(res.stdout);
  if (!parsed) {
    void vscode.window.showErrorMessage(
      `✕ Could not parse veyl-trace JSON output for ${tracePath}.`
    );
    return;
  }

  const nodes: Array<{
    timelineId: number;
    tick: number;
    status: 'Active' | 'Converged' | 'Pruned' | 'Violation';
    hash: string;
    values: Record<string, unknown>;
  }> = [];

  const prunedSet = new Set(parsed.pruned);
  const convergedSet = new Set(parsed.converged);

  for (const tl of parsed.timelines) {
    const tlStatus =
      tl.status === 'Pruned' || prunedSet.has(tl.id)
        ? 'Pruned'
        : tl.status === 'Converged' || convergedSet.has(tl.id)
          ? 'Converged'
          : 'Active';
    for (let t = 0; t <= tl.maxTick; t++) {
      const isSnapshotTick = t === parsed.snapshotTick;
      nodes.push({
        timelineId: tl.id,
        tick: t,
        status: tlStatus,
        hash:
          (isSnapshotTick ? parsed.snapshotHash : tl.finalHash) ??
          '0x0000000000000000000000000000000000000000000000000000000000000000',
        values: isSnapshotTick ? parsed.snapshotValues : {},
      });
    }
  }

  await webview.postMessage({
    type: 'setTrace',
    payload: {
      sourceFile: parsed.sourceFile ?? tracePath,
      activeTimeline: parsed.activeTimeline,
      activeTick: parsed.activeTick,
      verified: parsed.verified,
      nodes,
      deltas: parsed.deltas,
      constraintPlanes: [{ tick: 0, label: 'Initial Constraint Plane' }],
    },
  });
}

export async function handleTimelineWebviewMessage(
  msg: { type?: string; timelineId?: number; tick?: number; hash?: string },
  onPickTrace: (filePath: string) => Promise<void>
): Promise<void> {
  if (msg.type === 'jumpToNode' && typeof msg.tick === 'number') {
    const session = vscode.debug.activeDebugSession;
    if (session?.type === 'veyltrace') {
      try {
        await session.customRequest('veyll/jumpToTick', {
          timelineId: msg.timelineId ?? 1,
          tick: msg.tick,
        });
      } catch {
        // Ignore if session does not support custom jump
      }
    }
  } else if (msg.type === 'copyHash' && msg.hash) {
    await vscode.env.clipboard.writeText(msg.hash);
    void vscode.window.showInformationMessage('● Copied BLAKE3 root hash to clipboard.');
  } else if (msg.type === 'pickTraceFile') {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { 'Veyll Trace': ['vyltrace', 'zst'] },
    });
    if (picked?.[0]) {
      await onPickTrace(picked[0].fsPath);
    }
  }
}

export class TimelineDagPanel {
  private panel: vscode.WebviewPanel | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getToolchain: () => ToolchainDiscoveryResult
  ) {}

  show(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside);
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'veyll.timelineDag',
      'Veyll Trace · 1:2 Timeline DAG',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview')],
      }
    );
    this.panel.iconPath = {
      light: vscode.Uri.joinPath(this.extensionUri, 'assets', 'activity-bar', 'trace-sidebar.svg'),
      dark: vscode.Uri.joinPath(this.extensionUri, 'assets', 'activity-bar', 'trace-sidebar.svg'),
    };

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    this.panel.webview.onDidReceiveMessage(
      async (msg: { type?: string; timelineId?: number; tick?: number; hash?: string }) => {
        await handleTimelineWebviewMessage(msg, (filePath) => this.loadTraceFile(filePath));
      }
    );

    this.panel.webview.html = buildTimelineDagHtml(this.extensionUri, this.panel.webview);
  }

  updateActivePosition(timelineId: number, tick: number): void {
    this.panel?.webview.postMessage({
      type: 'setActivePosition',
      timelineId,
      tick,
    });
  }

  postCausalityHighlight(variable: string, _result: unknown): void {
    this.panel?.webview.postMessage({
      type: 'setCausalityHighlight',
      variable,
    });
    void vscode.window.showInformationMessage(`● Causality slice highlighted for '${variable}'.`);
  }

  async loadTraceFile(tracePath: string): Promise<void> {
    this.show();
    if (!this.panel) {
      return;
    }
    await inspectAndPostTrace(this.panel.webview, this.getToolchain, tracePath);
  }
}
