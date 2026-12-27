import * as path from 'node:path';
import * as vscode from 'vscode';
import { runCli, runLoomDoctor, type ToolchainDiscoveryResult } from '../toolchain.js';
import type { ProofInspectorPanel } from '../views/proofInspector.js';

export function getWorkspaceManifestDir(): string | undefined {
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active && active.scheme === 'file') {
    const folder = vscode.workspace.getWorkspaceFolder(active);
    if (folder) {
      return folder.uri.fsPath;
    }
    return path.dirname(active.fsPath);
  }
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

export function registerLoomCommands(
  context: vscode.ExtensionContext,
  getToolchain: () => ToolchainDiscoveryResult,
  getProofInspector: () => ProofInspectorPanel,
  refreshViews: () => void
): void {
  const output = vscode.window.createOutputChannel('Veyll Loom');
  context.subscriptions.push(output);

  const requireLoom = (): string | undefined => {
    const tc = getToolchain();
    if (!tc.loom.path) {
      void vscode.window.showWarningMessage(
        '▲ `loom` was not found on PATH or in ~/.veyll/bin.',
        'Configure Path'
      ).then((choice) => {
        if (choice === 'Configure Path') {
          void vscode.commands.executeCommand('workbench.action.openSettings', 'veyll.toolchain.loomPath');
        }
      });
      return undefined;
    }
    return tc.loom.path;
  };

  const runLoomAndReport = async (
    title: string,
    args: string[],
    manifestDir: string
  ): Promise<{ exitCode: number; stdout: string; stderr: string } | undefined> => {
    const loom = requireLoom();
    if (!loom) {
      return undefined;
    }
    output.appendLine(`> loom --manifest-dir "${manifestDir}" ${args.join(' ')}`);
    const res = await runCli(loom, ['--manifest-dir', manifestDir, ...args], manifestDir, 60_000);
    if (res.stdout) {
      output.appendLine(res.stdout.trimEnd());
    }
    if (res.stderr) {
      output.appendLine(res.stderr.trimEnd());
    }

    if (res.exitCode === 0) {
      void vscode.window.showInformationMessage(`● ${title} succeeded.`);
    } else {
      void vscode.window.showErrorMessage(`✕ ${title} failed.`, 'Show Output').then((c) => {
        if (c === 'Show Output') {
          output.show(true);
        }
      });
    }
    refreshViews();
    return res;
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('veyll.loom.init', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }

      const name = await vscode.window.showInputBox({
        prompt: 'Package name',
        value: path.basename(dir).toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
      });
      if (!name) {
        return;
      }

      const pkgClass = await vscode.window.showQuickPick(
        [
          { label: 'knot', description: 'Foundation module with zero external dependencies' },
          { label: 'strand', description: 'Composable library module' },
          { label: 'weave', description: 'Verified domain module or application' },
        ],
        { placeHolder: 'Select Loom package class' }
      );
      if (!pkgClass) {
        return;
      }

      await runLoomAndReport(`Loom init (${pkgClass.label})`, ['init', '--name', name, '--class', pkgClass.label], dir);
    }),

    vscode.commands.registerCommand('veyll.loom.lock', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom lock', ['lock'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.install', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom install', ['install'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.check', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom check', ['check'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.compat', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }
      const oldTarget = await vscode.window.showInputBox({
        prompt: 'Baseline version or path (<pkg>@<ver> or dir)',
        placeHolder: '0.1.0 or ./prev',
      });
      if (!oldTarget) {
        return;
      }
      const newTarget = await vscode.window.showInputBox({
        prompt: 'Candidate version or path (<pkg>@<ver> or dir)',
        value: '.',
      });
      if (!newTarget) {
        return;
      }
      output.show(true);
      await runLoomAndReport('Loom compat', ['compat', oldTarget, newTarget], dir);
    }),

    vscode.commands.registerCommand('veyll.loom.verify', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom verify (proofs + tlog)', ['verify', '--proofs', '--tlog'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.publishDryRun', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        output.show(true);
        await runLoomAndReport('Loom publish --dry-run', ['publish', '--dry-run'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.tree', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        output.show(true);
        await runLoomAndReport('Loom dependency tree', ['tree', '--constraints'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.doctor', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom) {
        return;
      }
      const report = await runLoomDoctor(loom, dir);
      output.clear();
      output.appendLine('Loom Toolchain Doctor:');
      if (report) {
        for (const item of report.checks) {
          const mark = item.status === 'ok' ? '●' : '✕';
          output.appendLine(`  ${mark} ${item.name} (${item.version ?? item.status}) ${item.path ?? ''}`);
        }
        output.show(true);
        if (report.healthy) {
          void vscode.window.showInformationMessage(`● Loom ${report.loom_version ?? ''} toolchain healthy.`);
        } else {
          void vscode.window.showWarningMessage('▲ Loom doctor reported issues. See Veyll Loom output.');
        }
      } else {
        output.show(true);
      }
      refreshViews();
    }),

    vscode.commands.registerCommand('veyll.loom.openProofInspector', async () => {
      const dir = getWorkspaceManifestDir();
      const inspector = getProofInspector();
      await inspector.open(dir);
    }),

    vscode.commands.registerCommand('veyll.runFile', async (uri?: vscode.Uri) => {
      const tc = getToolchain();
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!tc.veyl.path || !target || target.scheme !== 'file') {
        return;
      }
      const term = vscode.window.createTerminal('Veyll Run');
      term.show();
      term.sendText(`"${tc.veyl.path}" run "${target.fsPath}"`);
    })
  );
}
