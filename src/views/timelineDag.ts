import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as vscode from 'vscode';
import {
  buildExplainArgs,
  buildInspectArgs,
  parseTraceInspectJson,
  parseTraceVerifyJson,
} from '../debug/traceParser.js';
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
  <title>Veyll Trace — Temporal Inspector</title>
</head>
<body class="trace-body">
  <header class="trace-header">
    <div class="title-group">
      <strong class="brand-title">VEYLL TRACE</strong>
      <span class="tagline">Rewind the timeline.</span>
    </div>
    <div class="toolbar">
      <button id="btn-open-trace" class="secondary">Open .vyltrace…</button>
    </div>
  </header>

  <section class="telemetry-strip" aria-label="Trace Telemetry Summary">
    <div class="tele-card">
      <span class="tele-label">Surviving Timelines</span>
      <span id="stat-timelines" class="tele-val">—</span>
    </div>
    <div class="tele-card">
      <span class="tele-label">Verified Ticks</span>
      <span id="stat-ticks" class="tele-val">—</span>
    </div>
    <div class="tele-card">
      <span class="tele-label">Pruned Branches (✕)</span>
      <span id="stat-pruned" class="tele-val status-err">—</span>
    </div>
    <div class="tele-card">
      <span class="tele-label">Convergences (▲)</span>
      <span id="stat-converged" class="tele-val badge-cyan">—</span>
    </div>
    <div class="tele-card">
      <span class="tele-label">Active State Hash</span>
      <span id="stat-hash" class="tele-val status-warn">—</span>
    </div>
  </section>

  <div class="subbar">
    <div class="tabs" role="tablist" aria-label="Inspector Views">
      <button id="tab-dag" role="tab" aria-selected="true" class="active-tab">[1] Graph</button>
      <button id="tab-heatmap" role="tab" aria-selected="false" class="secondary">[2] Mutations</button>
      <button id="tab-diff" role="tab" aria-selected="false" class="secondary">[3] Diff</button>
      <button id="tab-explain" role="tab" aria-selected="false" class="secondary">[4] Explain</button>
      <button id="tab-inspector" role="tab" aria-selected="false" class="secondary">[5] Inspector</button>
    </div>
    <span class="mono hint-text">←/→ tick · ↑/↓ timeline · Space play · 1–5 views</span>
  </div>

  <main class="workbench" role="main">
    <aside class="rail-pane" aria-label="Timeline Navigator">
      <h2 class="panel-title">Timelines</h2>
      <input id="rail-filter" class="filter-input" aria-label="Filter timeline rail" placeholder="Filter #id or constraint…" />
      <div id="timeline-rail" class="rail-list"></div>
    </aside>

    <section class="center-pane">
      <div class="scrubber-bar">
        <button id="btn-first-tick" class="secondary" aria-label="Jump to first tick">⏮</button>
        <button id="btn-prev-tick" class="secondary" aria-label="Step back one tick">← Back</button>
        <button id="btn-play" class="secondary" aria-label="Play or pause timeline">▶ Play</button>
        <input id="tick-slider" type="range" min="0" max="0" value="0" aria-label="Timeline tick scrubber" />
        <button id="btn-next-tick" class="secondary" aria-label="Step forward one tick">Fwd →</button>
        <button id="btn-last-tick" class="secondary" aria-label="Jump to final tick">⏭</button>
        <span id="cursor-label" class="mono status-warn" aria-live="polite"></span>
      </div>

      <div id="view-dag" class="tab-view">
        <div class="toolbar dag-toolbar">
          <span class="panel-title">Bifurcation &amp; Convergence DAG</span>
          <button id="btn-zoom-in" class="secondary" aria-label="Zoom in">+</button>
          <button id="btn-zoom-reset" class="secondary" aria-label="Reset zoom"><span id="zoom-label">100%</span></button>
          <button id="btn-zoom-out" class="secondary" aria-label="Zoom out">−</button>
          <button id="btn-toggle-pruned" class="secondary toggled-on">Pruned</button>
          <select id="filter-status" class="filter-input" aria-label="Filter timeline nodes by status">
            <option value="all">All Statuses</option>
            <option value="Active">● Active</option>
            <option value="Converged">▲ Converged</option>
            <option value="Pruned">✕ Pruned</option>
          </select>
        </div>
        <div class="dag-container">
          <svg id="dag-svg" class="dag" role="img" aria-label="Veyll branching timeline DAG"></svg>
          <div class="dag-legend">
            <span><span class="status-valid">●</span> Verified Tick</span>
            <span><span class="status-warn">◆</span> Active Cursor</span>
            <span><span class="badge-cyan">▲</span> Convergence Merge</span>
            <span><span class="status-err">✕</span> Pruned Trajectory</span>
          </div>
        </div>
      </div>

      <div id="view-heatmap" class="tab-view hidden">
        <div class="toolbar dag-toolbar">
          <span class="panel-title">State Mutations Matrix (Timeline × Tick)</span>
        </div>
        <div id="heatmap-container" class="heatmap-wrap"></div>
        <div id="heatmap-detail" class="callout">Click a cell to jump to that timeline and tick.</div>
      </div>

      <div id="view-diff" class="tab-view hidden">
        <div class="toolbar dag-toolbar">
          <span class="panel-title">Cross-Timeline Diff</span>
          <select id="diff-left" class="filter-input" aria-label="Left timeline"></select>
          <button id="btn-swap-diff" class="secondary" aria-label="Swap diff timelines">⇄</button>
          <select id="diff-right" class="filter-input" aria-label="Right timeline"></select>
          <input id="diff-key-filter" class="filter-input" aria-label="Filter diff keys" placeholder="Filter key…" />
        </div>
        <div id="diff-kpis" class="kpi-row"></div>
        <div class="diff-table-wrap">
          <table class="kv-table">
            <thead>
              <tr><th>Tick · Key</th><th>Left</th><th>Right</th><th>Status</th></tr>
            </thead>
            <tbody id="diff-body"></tbody>
          </table>
        </div>
      </div>

      <div id="view-explain" class="tab-view hidden">
        <div class="toolbar dag-toolbar">
          <span class="panel-title">Constraint Causality &amp; What-If</span>
          <select id="explain-timeline" class="filter-input" aria-label="Pruned timeline to explain"></select>
          <input id="explain-whatif" class="filter-input" aria-label="What-if override" placeholder="What-if (e.g. Reserve=600@0)" />
          <input id="explain-constraint" class="filter-input" aria-label="Constraint filter" placeholder="Constraint (optional)" />
          <button id="btn-run-explain">Run Explain</button>
        </div>
        <div id="explain-output" class="callout">Select a pruned timeline and click Run Explain to inspect causality and counterfactuals.</div>
      </div>

      <div id="view-inspector" class="tab-view hidden">
        <div class="toolbar dag-toolbar">
          <span class="panel-title">Tick &amp; BLAKE3 Inspector</span>
        </div>
        <div id="node-inspector" aria-live="polite"></div>
      </div>
    </section>
  </main>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

interface RawVyltraceTick {
  tick: number;
  root_hash?: string;
  values?: Record<string, unknown>;
  branch_event?: { branch_name?: string; arm_kind?: string } | null;
}

interface RawVyltraceTimeline {
  id: number;
  max_tick?: number;
  final_hash?: string;
  ticks?: RawVyltraceTick[];
}

interface RawVyltracePruned {
  timeline_id: number;
  constraint_name?: string;
  violation_tick?: number;
  violation_value?: string;
}

interface RawVyltraceConverged {
  from: number;
  into: number;
  at_tick: number;
  state_hash?: string;
}

interface RawVyltraceBundle {
  source_file?: string;
  timelines?: RawVyltraceTimeline[];
  pruned?: RawVyltracePruned[];
  converged?: RawVyltraceConverged[];
}

export interface TimelineWebviewNode {
  timelineId: number;
  tick: number;
  status: 'Active' | 'Converged' | 'Pruned' | 'Violation';
  hash: string;
  values: Record<string, unknown>;
  branchEvent?: { branchName?: string; armKind?: string };
}

export async function inspectAndPostTrace(
  webview: vscode.Webview,
  getToolchain: () => ToolchainDiscoveryResult,
  tracePath: string
): Promise<void> {
  const tc = getToolchain();

  let verified = true;
  if (tc.veylTrace.path) {
    const verifyRes = await runCli(tc.veylTrace.path, ['verify', '--json', tracePath]);
    const verifyParsed = parseTraceVerifyJson(verifyRes.stdout);
    if (verifyParsed) {
      verified = verifyParsed.valid;
    }
  }

  if (!tracePath.endsWith('.zst') && fs.existsSync(tracePath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(tracePath, 'utf8')) as RawVyltraceBundle;
      if (Array.isArray(raw.timelines) && raw.timelines.length > 0) {
        const prunedList = raw.pruned ?? [];
        const convergedList = raw.converged ?? [];
        const prunedIds = new Set(prunedList.map((p) => p.timeline_id));
        const convergedIds = new Set(convergedList.map((c) => c.from));

        const nodes: TimelineWebviewNode[] = [];
        for (const tl of raw.timelines) {
          const tlStatus: TimelineWebviewNode['status'] = prunedIds.has(tl.id)
            ? 'Pruned'
            : convergedIds.has(tl.id)
              ? 'Converged'
              : 'Active';
          const ticks = tl.ticks ?? [];
          if (ticks.length > 0) {
            for (const tk of ticks) {
              nodes.push({
                timelineId: tl.id,
                tick: tk.tick,
                status: tlStatus,
                hash: tk.root_hash ?? tl.final_hash ?? '',
                values: tk.values ?? {},
                branchEvent: tk.branch_event
                  ? {
                      branchName: tk.branch_event.branch_name,
                      armKind: tk.branch_event.arm_kind,
                    }
                  : undefined,
              });
            }
          } else {
            const maxTick = tl.max_tick ?? 0;
            for (let t = 0; t <= maxTick; t++) {
              nodes.push({
                timelineId: tl.id,
                tick: t,
                status: tlStatus,
                hash: tl.final_hash ?? '',
                values: {},
              });
            }
          }
        }

        const firstActive =
          raw.timelines.find((t) => !prunedIds.has(t.id)) ?? raw.timelines[0];
        const firstTick = firstActive.ticks?.[0]?.tick ?? 0;

        await webview.postMessage({
          type: 'setTrace',
          payload: {
            sourceFile: raw.source_file ?? tracePath,
            tracePath,
            activeTimeline: firstActive.id,
            activeTick: firstTick,
            verified,
            nodes,
            pruned: prunedList.map((p) => ({
              timelineId: p.timeline_id,
              constraintName: p.constraint_name ?? 'Constraint',
              violationTick: p.violation_tick ?? 0,
              violationValue: p.violation_value ?? '',
            })),
            converged: convergedList.map((c) => ({
              from: c.from,
              into: c.into,
              atTick: c.at_tick,
              stateHash: c.state_hash ?? '',
            })),
            deltas: [],
            constraintPlanes: [{ tick: 0, label: 'Initial Constraint Plane' }],
          },
        });
        return;
      }
    } catch {
      // Fall back to veyl-trace inspect --json
    }
  }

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

  const nodes: TimelineWebviewNode[] = [];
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
      tracePath,
      activeTimeline: parsed.activeTimeline,
      activeTick: parsed.activeTick,
      verified: parsed.verified,
      nodes,
      pruned: parsed.pruned.map((id) => ({
        timelineId: id,
        constraintName: 'Constraint',
        violationTick: 0,
        violationValue: '',
      })),
      converged: [],
      deltas: parsed.deltas,
      constraintPlanes: [{ tick: 0, label: 'Initial Constraint Plane' }],
    },
  });
}

export interface TimelineWebviewMessage {
  type?: string;
  timelineId?: number;
  tick?: number;
  hash?: string;
  whatIf?: string;
  constraint?: string;
}

export async function handleTimelineWebviewMessage(
  msg: TimelineWebviewMessage,
  onPickTrace: (filePath: string) => Promise<void>,
  explainContext?: {
    webview: vscode.Webview;
    getToolchain: () => ToolchainDiscoveryResult;
    getTracePath: () => string | undefined;
  }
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
  } else if (msg.type === 'runExplain' && explainContext) {
    const tracePath = explainContext.getTracePath();
    const tc = explainContext.getToolchain();
    if (!tracePath || !tc.veylTrace.path) {
      await explainContext.webview.postMessage({
        type: 'explainResult',
        payload: { error: 'Load a .vyltrace bundle and ensure veyl-trace is installed.' },
      });
      return;
    }
    const args = buildExplainArgs(tracePath, {
      timeline: msg.timelineId,
      whatIf: msg.whatIf || undefined,
      constraint: msg.constraint || undefined,
    });
    try {
      const res = await runCli(tc.veylTrace.path, args);
      await explainContext.webview.postMessage({
        type: 'explainResult',
        payload: {
          ok: res.exitCode === 0 || Boolean(res.stdout),
          raw:
            res.stdout ||
            res.stderr ||
            `veyl-trace explain exited with code ${res.exitCode}.`,
        },
      });
    } catch (err) {
      await explainContext.webview.postMessage({
        type: 'explainResult',
        payload: {
          error: `Failed to run veyl-trace explain: ${err instanceof Error ? err.message : String(err)}`,
        },
      });
    }
  }
}

export class TimelineDagPanel {
  private panel: vscode.WebviewPanel | undefined;
  private currentTracePath: string | undefined;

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
      'Veyll Trace — Temporal Inspector',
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

    this.panel.webview.onDidReceiveMessage(async (msg: TimelineWebviewMessage) => {
      await handleTimelineWebviewMessage(
        msg,
        (filePath) => this.loadTraceFile(filePath),
        this.panel
          ? {
              webview: this.panel.webview,
              getToolchain: this.getToolchain,
              getTracePath: () => this.currentTracePath,
            }
          : undefined
      );
    });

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
    this.currentTracePath = tracePath;
    if (!this.panel) {
      this.show();
    }
    if (!this.panel) {
      return;
    }
    await inspectAndPostTrace(this.panel.webview, this.getToolchain, tracePath);
  }
}
