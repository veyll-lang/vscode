import * as vscode from 'vscode';
import {
  discoverToolchain,
  type ToolchainDiscoveryResult,
} from './toolchain.js';
import { VeyllLspManager } from './lsp/client.js';
import { VeyllTaskProvider } from './tasks/provider.js';
import {
  VeyllDebugAdapterDescriptorFactory,
  VeyllDebugConfigurationProvider,
} from './debug/adapter.js';
import { registerTraceDebugCommands } from './debug/commands.js';
import { TimelineDagPanel } from './views/timelineDag.js';
import { ProofInspectorPanel } from './views/proofInspector.js';
import { registerLoomCommands } from './loom/commands.js';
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

  // Status bar item
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'veyll.statusMenu';
  const updateStatusBar = () => {
    if (toolchain.veyl.available && toolchain.loom.available) {
      const vVer = toolchain.veyl.version ?? 'ok';
      const lVer = toolchain.loom.version ?? 'ok';
      statusBar.text = `● Veyll ${vVer} · Loom ${lVer}`;
      statusBar.tooltip = `veyl: ${toolchain.veyl.path}\nveyl-trace: ${toolchain.veylTrace.path ?? 'missing'}\nloom: ${toolchain.loom.path}`;
      statusBar.backgroundColor = undefined;
    } else {
      statusBar.text = '▲ Veyll Toolchain';
      statusBar.tooltip = 'One or more Veyll toolchain binaries are missing. Click for options.';
      statusBar.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    }
  };
  updateStatusBar();
  statusBar.show();
  context.subscriptions.push(statusBar);

  // LSP Manager
  lspManager = new VeyllLspManager(getToolchain);
  context.subscriptions.push(lspManager);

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

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('veyll.workspacePackages', packagesProvider),
    vscode.window.registerTreeDataProvider('veyll.exportedConstraints', constraintsProvider),
    vscode.window.registerTreeDataProvider('veyll.toolchainStatus', toolchainProvider),
    vscode.languages.registerCodeLensProvider(
      [{ language: 'veyll' }, { pattern: '**/veyl.toml' }],
      codeLensProvider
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
    vscode.commands.registerCommand('veyll.lsp.showOutput', () => {
      lspManager?.showOutput();
    }),
    vscode.commands.registerCommand('veyll.checkVerify', async (uri?: vscode.Uri) => {
      await lspManager?.checkAndVerifyFile(uri);
    }),
    vscode.commands.registerCommand('veyll.views.refresh', async () => {
      toolchain = await discoverToolchain(readToolchainConfig());
      updateStatusBar();
      refreshAllViews();
    }),
    vscode.commands.registerCommand('veyll.statusMenu', async () => {
      const picked = await vscode.window.showQuickPick(
        [
          { label: '$(pulse) Run Loom Doctor', command: 'veyll.loom.doctor' },
          { label: '$(refresh) Restart Language Server', command: 'veyll.lsp.restart' },
          { label: '$(type-hierarchy-sub) Open 1:2-Slope Timeline DAG', command: 'veyll.trace.openTimelineDag' },
          { label: '$(verified-filled) Verify Proofs & Tlog', command: 'veyll.loom.verify' },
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
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => lspManager?.validateManifestDocument(doc)),
    vscode.workspace.onDidChangeTextDocument((e) => lspManager?.validateManifestDocument(e.document)),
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
