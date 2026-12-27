import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { runCli, runLoomDoctor, type ToolchainDiscoveryResult } from '../toolchain.js';
import type { ProofInspectorPanel } from '../views/proofInspector.js';
import {
  buildAuditArgs,
  buildSbomArgs,
  parseLoomAuditJson,
  parseLoomCompatJson,
  parseVeylTomlMetadata,
  type LoomSbomFormat,
} from './parser.js';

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

interface TreeItemTarget {
  pkgBaseName?: string;
  constraintName?: string;
}

export function registerLoomCommands(
  context: vscode.ExtensionContext,
  getToolchain: () => ToolchainDiscoveryResult,
  getProofInspector: () => ProofInspectorPanel,
  refreshViews: () => void
): void {
  const output = vscode.window.createOutputChannel('Veyll Loom');
  const auditDiagnostics = vscode.languages.createDiagnosticCollection('veyll-loom-audit');
  context.subscriptions.push(output, auditDiagnostics);

  const requireLoom = (): string | undefined => {
    const tc = getToolchain();
    if (!tc.loom.path) {
      void vscode.window
        .showWarningMessage('▲ `loom` was not found on PATH or in ~/.veyll/bin.', 'Configure Path')
        .then((choice) => {
          if (choice === 'Configure Path') {
            void vscode.commands.executeCommand(
              'workbench.action.openSettings',
              'veyll.toolchain.loomPath'
            );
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

    const res = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${title}…`,
        cancellable: false,
      },
      () => runCli(loom, ['--manifest-dir', manifestDir, ...args], manifestDir, 60_000)
    );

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
        validateInput: (val) =>
          /^(@[a-z0-9-]+\/)?[a-z][a-z0-9_-]*$/.test(val.trim())
            ? null
            : 'Use lowercase letters, digits, _ or - (optional @org/ prefix)',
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

      await runLoomAndReport(
        `Loom init (${pkgClass.label})`,
        ['init', '--name', name, '--class', pkgClass.label],
        dir
      );
    }),

    vscode.commands.registerCommand('veyll.loom.add', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }

      const spec = await vscode.window.showInputBox({
        prompt: 'Package spec to add (<name> or <name>@<version-req>)',
        placeHolder: 'core_math@^1.0.0',
        validateInput: (val) =>
          /^(@[a-z0-9-]+\/)?[a-z][a-z0-9_-]*(@[^\s]+)?$/.test(val.trim())
            ? null
            : 'Enter <name> or <name>@<version-req>',
      });
      if (!spec?.trim()) {
        return;
      }

      const reqConstraint = await vscode.window.showInputBox({
        prompt: 'Optional required temporal constraint (leave empty to skip)',
        placeHolder: 'NonNeg',
      });

      const args = ['add', spec.trim()];
      if (reqConstraint?.trim()) {
        args.push('--require-constraint', reqConstraint.trim());
      }
      await runLoomAndReport(`Loom add (${spec.trim()})`, args, dir);
    }),

    vscode.commands.registerCommand('veyll.loom.remove', async (target?: TreeItemTarget) => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }

      let depName = target?.pkgBaseName;
      if (!depName) {
        const tomlPath = path.join(dir, 'veyl.toml');
        let depNames: string[] = [];
        if (fs.existsSync(tomlPath)) {
          const meta = parseVeylTomlMetadata(fs.readFileSync(tomlPath, 'utf8'));
          depNames = meta.dependencies.map((d) => d.name);
        }

        if (depNames.length > 0) {
          depName = await vscode.window.showQuickPick(depNames, {
            placeHolder: 'Select dependency to remove from veyl.toml',
          });
        } else {
          depName = await vscode.window.showInputBox({
            prompt: 'Dependency name to remove',
            placeHolder: 'core_math',
          });
        }
      }

      if (!depName?.trim()) {
        return;
      }
      await runLoomAndReport(`Loom remove (${depName.trim()})`, ['remove', depName.trim()], dir);
    }),

    vscode.commands.registerCommand('veyll.loom.update', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom update', ['update'], dir);
      }
    }),

    vscode.commands.registerCommand(
      'veyll.loom.why',
      async (target?: TreeItemTarget | string) => {
        const loom = requireLoom();
        const dir = getWorkspaceManifestDir();
        if (!loom || !dir) {
          return;
        }

        let args: string[] = [];
        if (typeof target === 'string' && target.trim()) {
          args = ['why', '--constraint', target.trim()];
        } else if (target && typeof target === 'object' && target.constraintName) {
          args = ['why', '--constraint', target.constraintName];
        } else if (target && typeof target === 'object' && target.pkgBaseName) {
          args = ['why', target.pkgBaseName];
        } else {
          const query = await vscode.window.showInputBox({
            prompt: 'Enter package name or `constraint:<name>` to trace in veyl.lock',
            placeHolder: 'core_math or constraint:NonNeg',
          });
          if (!query?.trim()) {
            return;
          }
          const trimmed = query.trim();
          args = trimmed.startsWith('constraint:')
            ? ['why', '--constraint', trimmed.slice('constraint:'.length)]
            : ['why', trimmed];
        }

        output.show(true);
        await runLoomAndReport('Loom why', args, dir);
      }
    ),

    vscode.commands.registerCommand('veyll.loom.search', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }
      const query = await vscode.window.showInputBox({
        prompt: 'Search Loom registry by package name or constraint',
        placeHolder: 'ledger',
      });
      if (!query?.trim()) {
        return;
      }
      output.show(true);
      await runLoomAndReport(`Loom search (${query.trim()})`, ['search', query.trim()], dir);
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
      const res = await runLoomAndReport(
        'Loom compat',
        ['compat', '--json', oldTarget, newTarget],
        dir
      );
      if (res) {
        const compat = parseLoomCompatJson(res.stdout);
        if (compat) {
          void vscode.window.showInformationMessage(`${compat.marker} ${compat.summary}`);
        }
      }
    }),

    vscode.commands.registerCommand('veyll.loom.audit', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }

      const res = await runCli(loom, buildAuditArgs(dir, true), dir, 30_000);
      const parsed = parseLoomAuditJson(res.stdout);
      const lockUri = vscode.Uri.file(path.join(dir, 'veyl.lock'));

      if (parsed && parsed.findings.length > 0) {
        const diags = parsed.findings.map((f) => {
          const sev =
            f.severity === 'critical' || f.severity === 'high'
              ? vscode.DiagnosticSeverity.Error
              : vscode.DiagnosticSeverity.Warning;
          const diag = new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            `${f.packageName}: ${f.title}`,
            sev
          );
          diag.source = 'loom audit';
          if (f.advisoryId) {
            diag.code = f.advisoryId;
          }
          return diag;
        });
        auditDiagnostics.set(lockUri, diags);
        void vscode.window.showWarningMessage(
          `▲ Loom audit found ${parsed.findings.length} advisory/issue(s) in veyl.lock.`
        );
      } else if (res.exitCode === 0) {
        auditDiagnostics.delete(lockUri);
        void vscode.window.showInformationMessage('● Loom security audit clean (0 advisories).');
      } else {
        output.appendLine(res.stdout || res.stderr);
        output.show(true);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.sbom', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }

      const picked = await vscode.window.showQuickPick(
        [
          { label: 'cyclonedx', description: 'CycloneDX 1.5 JSON' },
          { label: 'spdx', description: 'SPDX 2.3 JSON' },
        ],
        { placeHolder: 'Select SBOM format' }
      );
      if (!picked) {
        return;
      }

      const format = picked.label as LoomSbomFormat;
      const res = await runCli(loom, buildSbomArgs(dir, format), dir, 30_000);
      if (res.exitCode !== 0 && !res.stdout.trim()) {
        void vscode.window.showErrorMessage(`✕ SBOM generation failed: ${res.stderr}`);
        return;
      }

      const doc = await vscode.workspace.openTextDocument({
        language: 'json',
        content: res.stdout || res.stderr,
      });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
    }),

    vscode.commands.registerCommand('veyll.loom.tlog', async () => {
      const loom = requireLoom();
      const dir = getWorkspaceManifestDir();
      if (!loom || !dir) {
        return;
      }
      const sub = await vscode.window.showQuickPick(
        [
          { label: 'checkpoint', description: 'Query latest signed BLAKE3 Merkle checkpoint' },
          { label: 'entries', description: 'List transparency log entries' },
        ],
        { placeHolder: 'Select loom-tlog action' }
      );
      if (!sub) {
        return;
      }
      output.show(true);
      await runLoomAndReport(`Loom tlog ${sub.label}`, ['tlog', sub.label], dir);
    }),

    vscode.commands.registerCommand('veyll.loom.lockWorkspace', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport('Loom lock (workspace)', ['lock', '--workspace'], dir);
      }
    }),

    vscode.commands.registerCommand('veyll.loom.verifyWorkspace', async () => {
      const dir = getWorkspaceManifestDir();
      if (dir) {
        await runLoomAndReport(
          'Loom verify (workspace)',
          ['verify', '--workspace', '--proofs', '--tlog'],
          dir
        );
      }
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
          void vscode.window.showInformationMessage(
            `● Loom ${report.loom_version ?? ''} toolchain healthy.`
          );
        } else {
          void vscode.window.showWarningMessage(
            '▲ Loom doctor reported issues. See Veyll Loom output.'
          );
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
      const task = new vscode.Task(
        { type: 'veyll', task: 'run' },
        vscode.TaskScope.Workspace,
        'Veyll Run',
        'veyll',
        new vscode.ShellExecution(tc.veyl.path, ['run', target.fsPath])
      );
      await vscode.tasks.executeTask(task);
    })
  );
}
