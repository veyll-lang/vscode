import * as vscode from 'vscode';
import type { TimelineDagPanel } from '../views/timelineDag.js';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';

export function registerTraceDebugCommands(
  context: vscode.ExtensionContext,
  getToolchain: () => ToolchainDiscoveryResult,
  getTimelinePanel: () => TimelineDagPanel
): void {
  const getActiveVeylSession = (): vscode.DebugSession | undefined => {
    const active = vscode.debug.activeDebugSession;
    return active?.type === 'veyltrace' ? active : undefined;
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
        await vscode.commands.executeCommand('workbench.action.debug.stepBack');
      }
    }),

    vscode.commands.registerCommand('veyll.trace.jumpToTick', async () => {
      const session = getActiveVeylSession();
      const input = await vscode.window.showInputBox({
        prompt: 'Enter target logical tick (t >= 0)',
        placeHolder: '0',
        validateInput: (val) => (/^\d+$/.test(val.trim()) ? null : 'Tick must be a non-negative integer'),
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

      const traceFiles = await vscode.workspace.findFiles('**/*.vyltrace', '**/node_modules/**', 5);
      if (traceFiles.length === 0) {
        void vscode.window.showInformationMessage(
          `No .vyltrace bundle found in workspace. Run \`veyl run --save-trace out.vyltrace\` first.`
        );
        return;
      }

      const res = await runCli(tc.veylTrace.path, [
        'explain',
        '--json',
        '--predicate',
        variable,
        traceFiles[0].fsPath,
      ]);
      const out = vscode.window.createOutputChannel('Veyll Trace Causality');
      out.clear();
      out.appendLine(`Causality Slice for '${variable}' (${traceFiles[0].fsPath}):`);
      out.appendLine(res.stdout || res.stderr);
      out.show(true);
    }),

    vscode.commands.registerCommand('veyll.trace.openTimelineDag', async (uri?: vscode.Uri) => {
      const panel = getTimelinePanel();
      panel.show();

      const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (targetUri && targetUri.fsPath.endsWith('.vyltrace')) {
        await panel.loadTraceFile(targetUri.fsPath);
        return;
      }

      const traceFiles = await vscode.workspace.findFiles('**/*.vyltrace', '**/node_modules/**', 5);
      if (traceFiles.length > 0) {
        await panel.loadTraceFile(traceFiles[0].fsPath);
      }
    })
  );
}
