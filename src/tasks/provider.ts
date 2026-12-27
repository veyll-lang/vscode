import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
export {
  parseVeyllDiagnostics,
  VEYLL_DIAGNOSTIC_LINE1,
  VEYLL_DIAGNOSTIC_LINE2,
  type ParsedVeyllDiagnostic,
} from './diagnostics.js';

export type VeyllTaskCommand =
  | 'run'
  | 'check'
  | 'test'
  | 'fmt'
  | 'build'
  | 'bench'
  | 'doctor'
  | 'lock'
  | 'install'
  | 'verify'
  | 'pack';

export interface VeyllTaskDefinition extends vscode.TaskDefinition {
  type: 'veyll';
  command: VeyllTaskCommand;
  file?: string;
  args?: string[];
}

export class VeyllTaskProvider implements vscode.TaskProvider {
  public static readonly taskType = 'veyll';

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {}

  provideTasks(): vscode.Task[] {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return [];
    }

    const defs: Array<{ def: VeyllTaskDefinition; label: string; group?: vscode.TaskGroup }> = [
      { def: { type: 'veyll', command: 'run', file: '${file}' }, label: 'veyl: Run Active File' },
      {
        def: { type: 'veyll', command: 'check', file: '${file}', args: ['--verify'] },
        label: 'veyl: Check & Verify Active File',
        group: vscode.TaskGroup.Build,
      },
      {
        def: { type: 'veyll', command: 'test', file: '.' },
        label: 'veyl: Run All Tests',
        group: vscode.TaskGroup.Test,
      },
      {
        def: { type: 'veyll', command: 'fmt', file: '.', args: ['--check'] },
        label: 'veyl: Check Formatting',
      },
      {
        def: { type: 'veyll', command: 'build', file: '${file}' },
        label: 'veyl: Build Active File',
        group: vscode.TaskGroup.Build,
      },
      {
        def: { type: 'veyll', command: 'bench', file: '${file}' },
        label: 'veyl: Benchmark Active File',
      },
      {
        def: { type: 'veyll', command: 'doctor' },
        label: 'veyl: Run Toolchain Doctor',
      },
      { def: { type: 'veyll', command: 'lock' }, label: 'loom: Lock Dependencies' },
      { def: { type: 'veyll', command: 'install' }, label: 'loom: Install Dependencies' },
      {
        def: { type: 'veyll', command: 'verify', args: ['--proofs'] },
        label: 'loom: Verify Proofs & Checksums',
        group: vscode.TaskGroup.Test,
      },
      { def: { type: 'veyll', command: 'pack', args: ['--with-proofs'] }, label: 'loom: Pack .vylpkg' },
    ];

    const tasks: vscode.Task[] = [];
    for (const folder of folders) {
      for (const { def, label, group } of defs) {
        const task = this.buildTask(def, label, folder);
        if (group) {
          task.group = group;
        }
        tasks.push(task);
      }
    }
    return tasks;
  }

  resolveTask(task: vscode.Task): vscode.Task | undefined {
    const def = task.definition as Partial<VeyllTaskDefinition>;
    if (def.type !== 'veyll' || !def.command) {
      return undefined;
    }
    const scope = task.scope ?? vscode.TaskScope.Workspace;
    return this.buildTask(def as VeyllTaskDefinition, task.name || `veyll: ${def.command}`, scope);
  }

  private buildTask(
    def: VeyllTaskDefinition,
    label: string,
    scope: vscode.WorkspaceFolder | vscode.TaskScope
  ): vscode.Task {
    const tc = this.getToolchain();
    const isLoom = ['lock', 'install', 'verify', 'pack'].includes(def.command);
    const bin = isLoom ? tc.loom.path ?? 'loom' : tc.veyl.path ?? 'veyl';

    const args: string[] = [def.command];
    if (def.args?.length) {
      args.push(...def.args);
    }
    if (def.file && !isLoom) {
      args.push(def.file);
    }

    const cwd =
      typeof scope === 'object' && 'uri' in scope ? scope.uri.fsPath : undefined;
    const execution = new vscode.ProcessExecution(bin, args, cwd ? { cwd } : undefined);
    return new vscode.Task(def, scope, label, 'veyll', execution, ['$veyll']);
  }
}

export class VeyllDocumentFormattingProvider implements vscode.DocumentFormattingEditProvider {
  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {}

  async provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    _options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]> {
    const tc = this.getToolchain();
    if (!tc.veyl.path || token.isCancellationRequested) {
      return [];
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyll-fmt-'));
    const tmpFile = path.join(tmpDir, 'format.vyl');
    try {
      fs.writeFileSync(tmpFile, document.getText(), 'utf8');
      const res = await runCli(tc.veyl.path, ['fmt', tmpFile], tmpDir, 10_000);
      if (res.exitCode !== 0 || token.isCancellationRequested) {
        return [];
      }
      const formatted = fs.readFileSync(tmpFile, 'utf8');
      if (formatted === document.getText()) {
        return [];
      }
      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(document.getText().length)
      );
      return [vscode.TextEdit.replace(fullRange, formatted)];
    } catch {
      return [];
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore temp cleanup failure
      }
    }
  }
}
