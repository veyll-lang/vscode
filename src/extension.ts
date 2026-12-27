import * as vscode from 'vscode';
import {
  discoverToolchain,
  runCli,
  runLoomDoctor,
  runVeylDoctor,
  type ToolchainDiscoveryResult,
} from './toolchain.js';
import { VeyllLspManager } from './lsp/client.js';
import { VeyllTestController } from './testing/controller.js';
import { parseVeylAuditJson } from './testing/testParser.js';
import {
  VEYLL_SEMANTIC_TOKEN_LEGEND,
  VeyllDocumentSymbolProvider,
  VeyllEnhancedCodeActionProvider,
  VeyllHoverProvider,
  VeyllInlayHintsProvider,
  VeyllSemanticTokensProvider,
} from './language/providers.js';
import { VeyllDocumentFormattingProvider, VeyllTaskProvider } from './tasks/provider.js';
import {
  VeyllDebugAdapterDescriptorFactory,
  VeyllDebugAdapterTrackerFactory,
  VeyllDebugConfigurationProvider,
} from './debug/adapter.js';
import { registerTraceDebugCommands } from './debug/commands.js';
import { TimelineDagPanel } from './views/timelineDag.js';
import { VeyllTraceEditorProvider } from './views/traceEditor.js';
import { ProofInspectorPanel } from './views/proofInspector.js';
import { getWorkspaceManifestDir, registerLoomCommands } from './loom/commands.js';
import { VeyllCodeLensProvider } from './loom/codelens.js';
import {
  ExportedConstraintsProvider,
  ToolchainStatusProvider,
  WorkspacePackagesProvider,
} from './loom/treeView.js';

let lspManager: VeyllLspManager | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const readToolchainConfig = () => {
    const cfg = vscode.workspace.getConfiguration('veyll');
    return {
      veylPath: cfg.get<string>('toolchain.veylPath', ''),
      veyltracePath: cfg.get<string>('toolchain.veyltracePath', ''),
      loomPath: cfg.get<string>('toolchain.loomPath', ''),
    };
  };

  let toolchain: ToolchainDiscoveryResult = await discoverToolchain(readToolchainConfig());
  const getToolchain = () => toolchain;

  // LSP Manager
  lspManager = new VeyllLspManager(getToolchain);
  context.subscriptions.push(lspManager);

  // Status bar item
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'veyll.statusMenu';
  const updateStatusBar = () => {
    const lspState = lspManager?.getState() ?? 'stopped';
    if (toolchain.veyl.available && toolchain.loom.available) {
      const vVer = toolchain.veyl.version ?? 'ok';
      const lVer = toolchain.loom.version ?? 'ok';
      const lspSuffix =
        lspState === 'running'
          ? 'LSP'
          : lspState === 'starting'
            ? 'LSP…'
            : lspState === 'error'
              ? 'LSP error'
              : 'LSP off';
      const marker = lspState === 'error' ? '✕' : lspState === 'running' ? '●' : '▲';
      statusBar.text = `${marker} Veyll ${vVer} · Loom ${lVer} · ${lspSuffix}`;
      statusBar.tooltip = [
        `veyl: ${toolchain.veyl.path} (${toolchain.veyl.source ?? 'path'})`,
        `veylc: ${toolchain.veylc.path ?? 'missing'}`,
        `veyl-trace: ${toolchain.veylTrace.path ?? 'missing'}`,
        `loom: ${toolchain.loom.path} (${toolchain.loom.source ?? 'path'})`,
        `LSP state: ${lspState}`,
      ].join('\n');
      statusBar.backgroundColor =
        lspState === 'error' ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
    } else {
      statusBar.text = '▲ Veyll Toolchain';
      statusBar.tooltip = 'One or more Veyll toolchain binaries are missing. Click for options.';
      statusBar.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    }
  };
  updateStatusBar();
  statusBar.show();
  context.subscriptions.push(
    statusBar,
    lspManager.onDidChangeState(() => updateStatusBar())
  );

  // Webview panels
  const timelineDag = new TimelineDagPanel(context.extensionUri, getToolchain);
  const proofInspector = new ProofInspectorPanel(context.extensionUri, getToolchain);

  // TreeViews
  const packagesProvider = new WorkspacePackagesProvider(getToolchain);
  const constraintsProvider = new ExportedConstraintsProvider();
  const toolchainProvider = new ToolchainStatusProvider(getToolchain);
  const codeLensProvider = new VeyllCodeLensProvider();

  const refreshAllViews = () => {
    packagesProvider.refresh();
    constraintsProvider.refresh();
    toolchainProvider.refresh();
    codeLensProvider.refresh();
  };

  const doctorChannel = vscode.window.createOutputChannel('Veyll Toolchain Doctor');
  const testController = new VeyllTestController(getToolchain);

  const formattingProvider = new VeyllDocumentFormattingProvider(getToolchain);

  context.subscriptions.push(
    doctorChannel,
    testController,
    vscode.window.registerTreeDataProvider('veyll.workspacePackages', packagesProvider),
    vscode.window.registerTreeDataProvider('veyll.exportedConstraints', constraintsProvider),
    vscode.window.registerTreeDataProvider('veyll.toolchainStatus', toolchainProvider),
    vscode.languages.registerCodeLensProvider(
      [{ language: 'veyll' }, { pattern: '**/veyl.toml' }],
      codeLensProvider
    ),
    vscode.languages.registerCodeActionsProvider(
      [{ language: 'veyll' }, { pattern: '**/veyl.toml' }],
      new VeyllEnhancedCodeActionProvider(),
      {
        providedCodeActionKinds: [
          vscode.CodeActionKind.QuickFix,
          vscode.CodeActionKind.RefactorRewrite,
        ],
      }
    ),
    vscode.languages.registerDocumentSemanticTokensProvider(
      { language: 'veyll' },
      new VeyllSemanticTokensProvider(),
      VEYLL_SEMANTIC_TOKEN_LEGEND
    ),
    vscode.languages.registerDocumentSymbolProvider(
      { language: 'veyll' },
      new VeyllDocumentSymbolProvider()
    ),
    vscode.languages.registerInlayHintsProvider(
      { language: 'veyll' },
      new VeyllInlayHintsProvider()
    ),
    vscode.languages.registerHoverProvider(
      { language: 'veyll' },
      new VeyllHoverProvider()
    ),
    vscode.languages.registerDocumentFormattingEditProvider(
      { language: 'veyll' },
      formattingProvider
    ),
    vscode.tasks.registerTaskProvider(
      VeyllTaskProvider.taskType,
      new VeyllTaskProvider(getToolchain)
    ),
    vscode.debug.registerDebugAdapterDescriptorFactory(
      'veyltrace',
      new VeyllDebugAdapterDescriptorFactory(getToolchain)
    ),
    vscode.debug.registerDebugConfigurationProvider(
      'veyltrace',
      new VeyllDebugConfigurationProvider()
    ),
    vscode.debug.registerDebugAdapterTrackerFactory(
      'veyltrace',
      new VeyllDebugAdapterTrackerFactory(() => timelineDag)
    ),
    vscode.window.registerCustomEditorProvider(
      VeyllTraceEditorProvider.viewType,
      new VeyllTraceEditorProvider(context.extensionUri, getToolchain),
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('veyll.lsp.restart', async () => {
      toolchain = await discoverToolchain(readToolchainConfig());
      updateStatusBar();
      await lspManager?.restart();
      refreshAllViews();
    }),
    vscode.commands.registerCommand('veyll.lsp.stop', async () => {
      await lspManager?.stop();
      updateStatusBar();
    }),
    vscode.commands.registerCommand('veyll.lsp.showOutput', () => {
      lspManager?.showOutput();
    }),
    vscode.commands.registerCommand('veyll.checkVerify', async (uri?: vscode.Uri) => {
      await lspManager?.checkAndVerifyFile(uri);
    }),
    vscode.commands.registerCommand('veyll.emitSmt2', async (uri?: vscode.Uri) => {
      await lspManager?.emitSmt2(uri);
    }),
    vscode.commands.registerCommand('veyll.explainDiagnostic', async (code?: string) => {
      await lspManager?.explainDiagnostic(code);
    }),
    vscode.commands.registerCommand('veyll.formatDocument', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== 'veyll') {
        return;
      }
      await vscode.commands.executeCommand('editor.action.formatDocument');
    }),
    vscode.commands.registerCommand('veyll.doctor', async () => {
      toolchain = await discoverToolchain(readToolchainConfig());
      updateStatusBar();
      doctorChannel.clear();
      doctorChannel.appendLine('=== Veyll Toolchain Doctor ===');
      if (toolchain.veyl.path) {
        const vReport = await runVeylDoctor(toolchain.veyl.path);
        if (vReport) {
          for (const c of vReport.checks) {
            const mark = c.status === 'ok' ? '●' : c.status === 'warning' ? '▲' : '✕';
            doctorChannel.appendLine(`  ${mark} ${c.name} (${c.version ?? c.status}) ${c.path ?? ''}`);
          }
        }
      } else {
        doctorChannel.appendLine('  ✕ veyl binary not found');
      }
      doctorChannel.appendLine('');
      doctorChannel.appendLine('=== Loom Package Manager Doctor ===');
      if (toolchain.loom.path) {
        const lReport = await runLoomDoctor(toolchain.loom.path, getWorkspaceManifestDir());
        if (lReport) {
          for (const c of lReport.checks) {
            const mark = c.status === 'ok' ? '●' : '✕';
            doctorChannel.appendLine(`  ${mark} ${c.name} (${c.version ?? c.status}) ${c.path ?? ''}`);
          }
        }
      } else {
        doctorChannel.appendLine('  ✕ loom binary not found');
      }
      doctorChannel.show(true);
      refreshAllViews();
    }),
    vscode.commands.registerCommand('veyll.bench', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!toolchain.veyl.path || !target || target.scheme !== 'file') {
        void vscode.window.showInformationMessage('Open a .vyl file to run benchmarks.');
        return;
      }
      const veylBin = toolchain.veyl.path;
      const res = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Veyll: Benchmarking ${vscode.workspace.asRelativePath(target)}…`,
          cancellable: false,
        },
        () => runCli(veylBin, ['bench', target.fsPath], undefined, 60_000)
      );
      doctorChannel.clear();
      doctorChannel.appendLine(`=== Veyll Benchmark (${target.fsPath}) ===`);
      doctorChannel.appendLine((res.stdout || res.stderr).trim());
      doctorChannel.show(true);
    }),
    vscode.commands.registerCommand('veyll.audit', async () => {
      if (!toolchain.veyl.path) {
        void vscode.window.showWarningMessage('▲ `veyl` binary is required for WCAG & determinism audit.');
        return;
      }
      const dir = getWorkspaceManifestDir();
      if (!dir) {
        return;
      }
      const res = await runCli(toolchain.veyl.path, ['audit', '--json', dir], dir, 30_000);
      const parsed = parseVeylAuditJson(res.stdout);
      doctorChannel.clear();
      doctorChannel.appendLine(`=== Veyll WCAG 2.1 AA & Determinism Audit (${dir}) ===`);
      if (parsed) {
        for (const c of parsed.checks) {
          const mark = c.status === 'ok' || c.status === 'pass' ? '●' : '▲';
          doctorChannel.appendLine(`  ${mark} ${c.name}: ${c.status}${c.details ? ` — ${c.details}` : ''}`);
        }
        void vscode.window.showInformationMessage(
          parsed.passed ? '● Veyll WCAG 2.1 AA & determinism audit passed.' : '▲ Veyll audit reported warnings.'
        );
      } else {
        doctorChannel.appendLine((res.stdout || res.stderr).trim());
      }
      doctorChannel.show(true);
    }),
    vscode.commands.registerCommand('veyll.docPreview', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!toolchain.veyl.path || !target || target.scheme !== 'file') {
        void vscode.window.showInformationMessage('Open a .vyl file to generate documentation.');
        return;
      }
      const res = await runCli(toolchain.veyl.path, ['doc', '--format', 'md', target.fsPath]);
      if (res.exitCode !== 0 && !res.stdout.trim()) {
        void vscode.window.showErrorMessage(`✕ Documentation generation failed: ${res.stderr}`);
        return;
      }
      const doc = await vscode.workspace.openTextDocument({
        language: 'markdown',
        content: res.stdout || res.stderr,
      });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
    }),
    vscode.commands.registerCommand('veyll.views.refresh', async () => {
      toolchain = await discoverToolchain(readToolchainConfig());
      updateStatusBar();
      refreshAllViews();
    }),
    vscode.commands.registerCommand('veyll.statusMenu', async () => {
      const picked = await vscode.window.showQuickPick(
        [
          { label: '$(pulse) Run Toolchain Doctor', command: 'veyll.doctor' },
          { label: '$(refresh) Restart Language Server', command: 'veyll.lsp.restart' },
          { label: '$(debug-stop) Stop Language Server', command: 'veyll.lsp.stop' },
          { label: '$(verified) Check & Verify Proofs', command: 'veyll.checkVerify' },
          { label: '$(question) Explain Diagnostic Code...', command: 'veyll.explainDiagnostic' },
          { label: '$(file-code) Emit SMT-LIB2 Script', command: 'veyll.emitSmt2' },
          { label: '$(type-hierarchy-sub) Open 1:2-Slope Timeline DAG', command: 'veyll.trace.openTimelineDag' },
          { label: '$(shield) Open Proof & Dependency Inspector', command: 'veyll.loom.openProofInspector' },
        ],
        { placeHolder: 'Veyll & Loom Quick Actions' }
      );
      if (picked) {
        await vscode.commands.executeCommand(picked.command);
      }
    })
  );

  registerTraceDebugCommands(context, getToolchain, () => timelineDag);
  registerLoomCommands(context, getToolchain, () => proofInspector, refreshAllViews);

  // Manifest validation & verify-on-save
  for (const doc of vscode.workspace.textDocuments) {
    lspManager.validateManifestDocument(doc);
  }
  const vylWatcher = vscode.workspace.createFileSystemWatcher('**/*.vyl');
  const manifestWatcher = vscode.workspace.createFileSystemWatcher('**/veyl.{toml,lock}');
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleTreeRefresh = (kind: 'constraints' | 'packages') => {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }
    refreshTimer = setTimeout(() => {
      if (kind === 'constraints') {
        constraintsProvider.refresh();
      } else {
        packagesProvider.refresh();
      }
    }, 250);
  };

  context.subscriptions.push(
    vylWatcher,
    manifestWatcher,
    {
      dispose: () => {
        if (refreshTimer) {
          clearTimeout(refreshTimer);
        }
      },
    },
    vylWatcher.onDidCreate(() => scheduleTreeRefresh('constraints')),
    vylWatcher.onDidDelete(() => scheduleTreeRefresh('constraints')),
    manifestWatcher.onDidCreate(() => scheduleTreeRefresh('packages')),
    manifestWatcher.onDidDelete(() => scheduleTreeRefresh('packages')),
    vscode.workspace.onDidOpenTextDocument((doc) => lspManager?.validateManifestDocument(doc)),
    vscode.workspace.onDidChangeTextDocument((e) => lspManager?.validateManifestDocument(e.document)),
    vscode.workspace.onWillSaveTextDocument((e) => {
      if (e.document.languageId !== 'veyll') {
        return;
      }
      const formatOnSave = vscode.workspace
        .getConfiguration('veyll')
        .get<boolean>('editor.formatOnSave', false);
      if (formatOnSave) {
        e.waitUntil(
          formattingProvider.provideDocumentFormattingEdits(
            e.document,
            { tabSize: 2, insertSpaces: true },
            new vscode.CancellationTokenSource().token
          )
        );
      }
    }),
    vscode.workspace.onDidSaveTextDocument(async (doc) => {
      lspManager?.validateManifestDocument(doc);
      if (doc.languageId === 'veyll') {
        constraintsProvider.refresh();
        const verifyOnSave = vscode.workspace
          .getConfiguration('veyll')
          .get<boolean>('loom.verifyOnSave', false);
        if (verifyOnSave) {
          await lspManager?.checkAndVerifyFile(doc.uri);
        }
      } else if (doc.fileName.endsWith('veyl.toml') || doc.fileName.endsWith('veyl.lock')) {
        packagesProvider.refresh();
      }
    }),
    vscode.workspace.onDidChangeConfiguration(async (e) => {
      if (e.affectsConfiguration('veyll')) {
        toolchain = await discoverToolchain(readToolchainConfig());
        updateStatusBar();
        refreshAllViews();
        if (e.affectsConfiguration('veyll.lsp') || e.affectsConfiguration('veyll.toolchain.veylPath')) {
          await lspManager?.restart();
        }
      }
    })
  );

  await lspManager.start();
}

export async function deactivate(): Promise<void> {
  await lspManager?.stop();
  lspManager = undefined;
}
