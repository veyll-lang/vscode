import * as crypto from 'node:crypto';
import * as vscode from 'vscode';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';

interface InspectJson {
  active_tick?: number;
  active_timeline?: number;
  source_file?: string;
  snapshot?: {
    tick?: number;
    root_hash?: string;
    values?: Record<string, unknown>;
  };
  timelines?: Array<{
    id: number;
    max_tick: number;
    final_hash?: string;
    status?: string;
  }>;
  verification?: {
    valid?: boolean;
  };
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

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    this.panel.webview.onDidReceiveMessage(async (msg: { type?: string; timelineId?: number; tick?: number }) => {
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
      } else if (msg.type === 'pickTraceFile') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Veyll Trace': ['vyltrace'] },
        });
        if (picked?.[0]) {
          await this.loadTraceFile(picked[0].fsPath);
        }
      }
    });

    this.panel.webview.html = this.getHtml(this.panel.webview);
  }

  updateActivePosition(timelineId: number, tick: number): void {
    this.panel?.webview.postMessage({
      type: 'setActivePosition',
      timelineId,
      tick,
    });
  }

  postCausalityHighlight(variable: string, _result: unknown): void {
    void vscode.window.showInformationMessage(`● Causality slice highlighted for '${variable}'.`);
  }

  async loadTraceFile(tracePath: string): Promise<void> {
    this.show();
    const tc = this.getToolchain();
    if (!tc.veylTrace.path) {
      void vscode.window.showWarningMessage('▲ `veyl-trace` is required to inspect .vyltrace files.');
      return;
    }

    const res = await runCli(tc.veylTrace.path, ['inspect', '--json', tracePath]);
    if (res.exitCode !== 0 && !res.stdout) {
      void vscode.window.showErrorMessage(`✕ Failed to inspect ${tracePath}: ${res.stderr}`);
      return;
    }

    try {
      const parsed = JSON.parse(res.stdout) as InspectJson;
      const nodes: Array<{
        timelineId: number;
        tick: number;
        status: 'Active' | 'Converged' | 'Pruned' | 'Violation';
        hash: string;
        values: Record<string, unknown>;
      }> = [];

      const timelines = parsed.timelines ?? [{ id: parsed.active_timeline ?? 1, max_tick: parsed.active_tick ?? 0 }];
      for (const tl of timelines) {
        const maxT = tl.max_tick ?? 0;
        for (let t = 0; t <= maxT; t++) {
          const isSnapshotTick = t === (parsed.snapshot?.tick ?? parsed.active_tick ?? 0);
          nodes.push({
            timelineId: tl.id,
            tick: t,
            status:
              tl.status === 'Pruned'
                ? 'Pruned'
                : tl.status === 'Converged'
                  ? 'Converged'
                  : 'Active',
            hash:
              (isSnapshotTick ? parsed.snapshot?.root_hash : tl.final_hash) ??
              '0x0000000000000000000000000000000000000000000000000000000000000000',
            values: isSnapshotTick ? (parsed.snapshot?.values ?? {}) : {},
          });
        }
      }

      this.panel?.webview.postMessage({
        type: 'setTrace',
        payload: {
          sourceFile: parsed.source_file ?? tracePath,
          activeTimeline: parsed.active_timeline ?? 1,
          activeTick: parsed.active_tick ?? 0,
          verified: parsed.verification?.valid ?? true,
          nodes,
          constraintPlanes: [{ tick: 0, label: 'Initial Constraint Plane' }],
        },
      });
    } catch (err) {
      void vscode.window.showErrorMessage(
        `✕ Could not parse veyl-trace JSON output: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'webview.css')
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'timelineDag.js')
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Veyll Trace · 1:2 Timeline DAG</title>
</head>
<body>
  <div class="header">
    <div class="title-group">
      <strong>Veyll Trace · 1:2-Slope Timeline DAG</strong>
      <span id="trace-status" class="badge badge-cyan">● Ready</span>
      <span id="trace-source" class="mono"></span>
    </div>
    <div class="toolbar">
      <button id="btn-open-trace" class="secondary">Open .vyltrace…</button>
    </div>
  </div>
  <div class="layout">
    <div class="card">
      <h2>Branching Execution (63.43° / 1:2 Slope)</h2>
      <div class="dag-container">
        <svg id="dag-svg" class="dag" role="img" aria-label="Veyll branching timeline DAG"></svg>
      </div>
    </div>
    <div class="card">
      <h2>Tick &amp; BLAKE3 Inspector</h2>
      <div id="node-inspector"></div>
    </div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
