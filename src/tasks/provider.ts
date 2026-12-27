import * as vscode from 'vscode';
import type { ToolchainDiscoveryResult } from '../toolchain.js';
export {
  parseVeyllDiagnostics,
  VEYLL_DIAGNOSTIC_LINE1,
  VEYLL_DIAGNOSTIC_LINE2,
  type ParsedVeyllDiagnostic,
} from './diagnostics.js';

export type VeyllTaskCommand = 'run' | 'check' | 'test' | 'lock' | 'install' | 'verify' | 'pack';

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
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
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
      { def: { type: 'veyll', command: 'lock' }, label: 'loom: Lock Dependencies' },
      { def: { type: 'veyll', command: 'install' }, label: 'loom: Install Dependencies' },
      {
        def: { type: 'veyll', command: 'verify', args: ['--proofs'] },
        label: 'loom: Verify Proofs & Checksums',
        group: vscode.TaskGroup.Test,
      },
      { def: { type: 'veyll', command: 'pack', args: ['--with-proofs'] }, label: 'loom: Pack .vylpkg' },
    ];

    return defs.map(({ def, label, group }) => {
      const task = this.buildTask(def, label, folder);
      if (group) {
        task.group = group;
      }
      return task;
    });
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

    const execution = new vscode.ProcessExecution(bin, args);
    return new vscode.Task(def, scope, label, 'veyll', execution, ['$veyll']);
  }
}
