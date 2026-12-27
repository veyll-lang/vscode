import * as crypto from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { TimelineDagPanel } from '../views/timelineDag.js';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
import {
  buildDiffArgs,
  buildExplainArgs,
  buildExportArgs,
  buildIndexArgs,
  isTraceFile,
  parseTraceVerifyJson,
  type TraceExportFormat,
} from './traceParser.js';

export function registerTraceDebugCommands(
  context: vscode.ExtensionContext,
  getToolchain: () => ToolchainDiscoveryResult,
  getTimelinePanel: () => TimelineDagPanel
): void {
  const traceOutput = vscode.window.createOutputChannel('Veyll Trace');
  context.subscriptions.push(traceOutput);

  const getActiveVeylSession = (): vscode.DebugSession | undefined => {
    const active = vscode.debug.activeDebugSession;
    return active?.type === 'veyltrace' ? active : undefined;
  };

  const resolveTraceBundle = async (uri?: vscode.Uri): Promise<string | undefined> => {
    const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (targetUri && isTraceFile(targetUri.fsPath)) {
      return targetUri.fsPath;
    }
    const found = await vscode.workspace.findFiles(
      '**/*.{vyltrace,vyltrace.zst}',
      '**/node_modules/**',
      10
    );
    if (found.length === 0) {
      void vscode.window.showInformationMessage(
        'No .vyltrace bundle found in workspace. Run "Veyll Trace: Record .vyltrace & Open DAG" first.'
      );
      return undefined;
    }
    if (found.length === 1) {
      return found[0].fsPath;
    }
    const picked = await vscode.window.showQuickPick(
      found.map((f) => ({ label: vscode.workspace.asRelativePath(f), path: f.fsPath })),
      { placeHolder: 'Select .vyltrace bundle' }
    );
    return picked?.path;
  };

  context.subscriptions.push(
    vscode.debug.onDidReceiveDebugSessionCustomEvent((event) => {
      if (event.session.type !== 'veyltrace') {
        return;
      }
      if (event.event === 'veyll/timelineUpdate' || event.event === 'stopped') {
        const body = (event.body ?? {}) as { tick?: number; timelineId?: number };
        getTimelinePanel().updateActivePosition(body.timelineId ?? 1, body.tick ?? 0);
      }
    }),

    vscode.commands.registerCommand('veyll.trace.stepBackward', async () => {
      const session = getActiveVeylSession();
      if (!session) {
        void vscode.window.showInformationMessage('No active Veyll Trace debug session.');
        return;
      }
      try {
        await session.customRequest('stepBack', { threadId: 1 });
      } catch {
        try {
          await session.customRequest('reverseContinue', { threadId: 1 });
        } catch {
          await vscode.commands.executeCommand('workbench.action.debug.stepBack');
        }
      }
    }),

    vscode.commands.registerCommand('veyll.trace.jumpToTick', async () => {
      const session = getActiveVeylSession();
      const input = await vscode.window.showInputBox({
        prompt: 'Enter target logical tick (t >= 0)',
        placeHolder: '0',
        validateInput: (val) =>
          /^\d+$/.test(val.trim()) ? null : 'Tick must be a non-negative integer',
      });
      if (input === undefined) {
        return;
      }
      const tick = Number.parseInt(input.trim(), 10);
      if (session) {
        try {
          await session.customRequest('veyll/jumpToTick', { tick });
          getTimelinePanel().updateActivePosition(1, tick);
        } catch (err) {
          void vscode.window.showWarningMessage(
            `Jump to tick ${tick} failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      } else {
        getTimelinePanel().updateActivePosition(1, tick);
      }
    }),

    vscode.commands.registerCommand('veyll.trace.switchBranch', async () => {
      const session = getActiveVeylSession();
      if (!session) {
        void vscode.window.showInformationMessage('No active Veyll Trace debug session.');
        return;
      }
      let branches: Array<{ label: string; id: number; description?: string }> = [
        { label: 'timeline #1 (main)', id: 1, description: 'Primary timeline' },
      ];
      try {
        const resp = (await session.customRequest('veyll/listBranches')) as
          | { branches?: Array<{ id: number; name?: string; status?: string }> }
          | undefined;
        if (resp?.branches?.length) {
          branches = resp.branches.map((b) => ({
            label: b.name ? `timeline #${b.id} (${b.name})` : `timeline #${b.id}`,
            id: b.id,
            description: b.status,
          }));
        }
      } catch {
        // Use fallback list
      }

      const picked = await vscode.window.showQuickPick(branches, {
        placeHolder: 'Select timeline branch to inspect',
      });
      if (!picked) {
        return;
      }
      try {
        await session.customRequest('veyll/switchBranch', { timelineId: picked.id });
        getTimelinePanel().updateActivePosition(picked.id, 0);
      } catch (err) {
        void vscode.window.showWarningMessage(
          `Switch branch failed: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }),

    vscode.commands.registerCommand('veyll.trace.sliceCausality', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        return;
      }
      const wordRange = editor.document.getWordRangeAtPosition(editor.selection.active);
      const symbol = wordRange ? editor.document.getText(wordRange) : '';
      const variable =
        symbol ||
        (await vscode.window.showInputBox({
          prompt: 'Variable or state name to slice causality for',
          placeHolder: 'State',
        })) ||
        '';
      if (!variable) {
        return;
      }

      const session = getActiveVeylSession();
      if (session) {
        try {
          const result = await session.customRequest('veyll/sliceCausality', { variable });
          const panel = getTimelinePanel();
          panel.show();
          panel.postCausalityHighlight(variable, result);
          return;
        } catch {
          // Fall through to CLI explain if available
        }
      }

      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showInformationMessage(
          `Causality slice for '${variable}' requires an active veyl-trace session or .vyltrace bundle.`
        );
        return;
      }

      const bundlePath = await resolveTraceBundle();
      if (!bundlePath) {
        return;
      }

      const res = await runCli(
        tc.veylTrace.path,
        buildExplainArgs(bundlePath, { predicate: variable })
      );
      traceOutput.clear();
      traceOutput.appendLine(`Causality Slice for '${variable}' (${bundlePath}):`);
      traceOutput.appendLine(res.stdout || res.stderr);
      traceOutput.show(true);
    }),

    vscode.commands.registerCommand('veyll.trace.openTimelineDag', async (uri?: vscode.Uri) => {
      const panel = getTimelinePanel();
      const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;

      if (targetUri && isTraceFile(targetUri.fsPath)) {
        panel.show();
        await panel.loadTraceFile(targetUri.fsPath);
        return;
      }

      if (targetUri && targetUri.scheme === 'file' && targetUri.fsPath.endsWith('.vyl')) {
        const tc = getToolchain();
        if (tc.veyl.path) {
          const veylBin = tc.veyl.path;
          const hash = crypto.createHash('sha1').update(targetUri.fsPath).digest('hex').slice(0, 8);
          const outPath = path.join(os.tmpdir(), `veyll-trace-${hash}.vyltrace`);
          const res = await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Notification,
              title: 'Veyll Trace: Recording execution trace…',
              cancellable: false,
            },
            () => runCli(veylBin, ['run', '--save-trace', outPath, targetUri.fsPath])
          );
          if (res.exitCode === 0) {
            panel.show();
            await panel.loadTraceFile(outPath);
            return;
          }
          traceOutput.clear();
          traceOutput.appendLine(res.stdout || res.stderr);
          void vscode.window
            .showWarningMessage('▲ Could not record .vyltrace from .vyl file.', 'Show Output')
            .then((c) => {
              if (c === 'Show Output') {
                traceOutput.show(true);
              }
            });
        }
      }

      panel.show();
      const traceFiles = await vscode.workspace.findFiles(
        '**/*.{vyltrace,vyltrace.zst}',
        '**/node_modules/**',
        5
      );
      if (traceFiles.length > 0) {
        await panel.loadTraceFile(traceFiles[0].fsPath);
      }
    }),

    vscode.commands.registerCommand('veyll.trace.recordAndOpen', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!tc.veyl.path || !target || target.scheme !== 'file' || !target.fsPath.endsWith('.vyl')) {
        void vscode.window.showInformationMessage('Open a .vyl file to record a .vyltrace bundle.');
        return;
      }

      const outPath = path.join(path.dirname(target.fsPath), 'out.vyltrace');
      const veylBin = tc.veyl.path;
      const res = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Veyll Trace: Recording deterministic .vyltrace…',
          cancellable: false,
        },
        () => runCli(veylBin, ['run', '--save-trace', outPath, target.fsPath])
      );

      if (res.exitCode !== 0) {
        traceOutput.clear();
        traceOutput.appendLine(res.stdout || res.stderr);
        void vscode.window.showErrorMessage('✕ Failed to record .vyltrace.', 'Show Output').then((c) => {
          if (c === 'Show Output') {
            traceOutput.show(true);
          }
        });
        return;
      }

      await getTimelinePanel().loadTraceFile(outPath);
    }),

    vscode.commands.registerCommand('veyll.trace.verifyBundle', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage('▲ `veyl-trace` is required to verify .vyltrace bundles.');
        return;
      }
      const bundlePath = await resolveTraceBundle(uri);
      if (!bundlePath) {
        return;
      }

      const res = await runCli(tc.veylTrace.path, ['verify', '--json', bundlePath]);
      const parsed = parseTraceVerifyJson(res.stdout);
      if (parsed?.valid) {
        void vscode.window.showInformationMessage(
          `● Verified ${path.basename(bundlePath)} (${parsed.verifiedTicks ?? 0} ticks, schema ${parsed.schemaVersion ?? '1.0.0'}).`
        );
      } else {
        traceOutput.clear();
        traceOutput.appendLine(res.stdout || res.stderr);
        void vscode.window
          .showErrorMessage(`✕ Verification failed for ${path.basename(bundlePath)}.`, 'Show Output')
          .then((c) => {
            if (c === 'Show Output') {
              traceOutput.show(true);
            }
          });
      }
    }),

    vscode.commands.registerCommand('veyll.trace.query', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage('▲ `veyl-trace` is required to query traces.');
        return;
      }
      const bundlePath = await resolveTraceBundle(uri);
      if (!bundlePath) {
        return;
      }
      const expr = await vscode.window.showInputBox({
        prompt: 'Enter trace predicate or state query expression',
        placeHolder: 'State >= 0',
      });
      if (!expr?.trim()) {
        return;
      }

      const res = await runCli(tc.veylTrace.path, ['query', '--json', expr.trim(), bundlePath]);
      traceOutput.clear();
      traceOutput.appendLine(`Query: ${expr.trim()} (${bundlePath})`);
      traceOutput.appendLine(res.stdout || res.stderr);
      traceOutput.show(true);
    }),

    vscode.commands.registerCommand('veyll.trace.export', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage('▲ `veyl-trace` is required to export traces.');
        return;
      }
      const bundlePath = await resolveTraceBundle(uri);
      if (!bundlePath) {
        return;
      }

      const formatPick = await vscode.window.showQuickPick(
        [
          { label: 'mermaid', description: 'Mermaid diagram' },
          { label: 'dot', description: 'Graphviz DOT graph' },
          { label: 'markdown', description: 'Markdown summary' },
          { label: 'csv', description: 'Comma-separated tick table' },
          { label: 'ndjson', description: 'Newline-delimited JSON events' },
        ],
        { placeHolder: 'Select trace export format' }
      );
      if (!formatPick) {
        return;
      }

      const format = formatPick.label as TraceExportFormat;
      const res = await runCli(tc.veylTrace.path, buildExportArgs(bundlePath, format));
      if (res.exitCode !== 0 && !res.stdout.trim()) {
        void vscode.window.showErrorMessage(`✕ Export failed: ${res.stderr}`);
        return;
      }

      const doc = await vscode.workspace.openTextDocument({
        language: format === 'markdown' ? 'markdown' : 'plaintext',
        content: res.stdout,
      });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
    }),

    vscode.commands.registerCommand('veyll.trace.whatIf', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage(
          '▲ `veyl-trace` is required for counterfactual what-if analysis.'
        );
        return;
      }
      const bundlePath = await resolveTraceBundle(uri);
      if (!bundlePath) {
        return;
      }

      const whatIf = await vscode.window.showInputBox({
        prompt: 'Counterfactual mutation (<KEY>=<VALUE>@<TICK>)',
        placeHolder: 'Balance=1500@0',
        validateInput: (val) =>
          /^[^=@\s]+=[^@\s]+@\d+$/.test(val.trim())
            ? null
            : 'Use format <KEY>=<VALUE>@<TICK> (e.g. Balance=1500@0)',
      });
      if (!whatIf?.trim()) {
        return;
      }

      const constraint = await vscode.window.showInputBox({
        prompt: 'Optional constraint expression to evaluate (leave empty to skip)',
        placeHolder: 'Balance >= 0',
      });

      const res = await runCli(
        tc.veylTrace.path,
        buildExplainArgs(bundlePath, {
          whatIf: whatIf.trim(),
          constraint: constraint?.trim() || undefined,
        })
      );
      traceOutput.clear();
      traceOutput.appendLine(`What-If Counterfactual (${whatIf.trim()}) on ${bundlePath}:`);
      traceOutput.appendLine(res.stdout || res.stderr);
      traceOutput.show(true);
    }),

    vscode.commands.registerCommand('veyll.trace.diff', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage('▲ `veyl-trace` is required to diff traces.');
        return;
      }
      const leftPath = await resolveTraceBundle(uri);
      if (!leftPath) {
        return;
      }

      const mode = await vscode.window.showQuickPick(
        [
          { label: 'Compare against another .vyltrace file', id: 'file' },
          { label: 'Compare two timelines within this bundle', id: 'timelines' },
        ],
        { placeHolder: 'Select trace diff mode' }
      );
      if (!mode) {
        return;
      }

      let args: string[];
      if (mode.id === 'timelines') {
        const pair = await vscode.window.showInputBox({
          prompt: 'Enter two timeline IDs separated by comma',
          value: '1,2',
          validateInput: (val) =>
            /^\d+\s*,\s*\d+$/.test(val.trim()) ? null : 'Enter two numbers like 1,2',
        });
        if (!pair) {
          return;
        }
        const [a, b] = pair.split(',').map((s) => Number.parseInt(s.trim(), 10));
        args = buildDiffArgs(leftPath, {
          timelines: [a, b],
          allTicks: true,
          unified: true,
        });
      } else {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          openLabel: 'Select Right .vyltrace Bundle',
          filters: { 'Veyll Trace': ['vyltrace', 'zst'] },
        });
        if (!picked?.[0]) {
          return;
        }
        args = buildDiffArgs(leftPath, {
          rightFile: picked[0].fsPath,
          allTicks: true,
          unified: true,
        });
      }

      const res = await runCli(tc.veylTrace.path, args);
      const doc = await vscode.workspace.openTextDocument({
        language: 'diff',
        content: res.stdout || res.stderr || 'No differences found.',
      });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
    }),

    vscode.commands.registerCommand('veyll.trace.buildIndex', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      if (!tc.veylTrace.path) {
        void vscode.window.showWarningMessage(
          '▲ `veyl-trace` is required to build checkpoint indexes.'
        );
        return;
      }
      const bundlePath = await resolveTraceBundle(uri);
      if (!bundlePath) {
        return;
      }

      const res = await runCli(tc.veylTrace.path, buildIndexArgs(bundlePath));
      if (res.exitCode === 0) {
        void vscode.window.showInformationMessage(
          `● Built checkpoint index ${path.basename(bundlePath)}.idx for O(log T) seeking.`
        );
      } else {
        traceOutput.clear();
        traceOutput.appendLine(res.stdout || res.stderr);
        void vscode.window
          .showErrorMessage(`✕ Failed to build index for ${path.basename(bundlePath)}.`, 'Show Output')
          .then((c) => {
            if (c === 'Show Output') {
              traceOutput.show(true);
            }
          });
      }
    })
  );
}
