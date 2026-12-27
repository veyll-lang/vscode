import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ToolchainDiscoveryResult } from '../toolchain.js';

export class VeyllDebugAdapterDescriptorFactory
  implements vscode.DebugAdapterDescriptorFactory
{
  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {}

  createDebugAdapterDescriptor(
    session: vscode.DebugSession
  ): vscode.ProviderResult<vscode.DebugAdapterDescriptor> {
    const config = session.configuration;
    if (config.request === 'attach' && typeof config.port === 'number') {
      const host = typeof config.host === 'string' ? config.host : '127.0.0.1';
      return new vscode.DebugAdapterServer(config.port, host);
    }

    const tc = this.getToolchain();
    const bin = tc.veylTrace.path;
    if (!bin) {
      void vscode.window.showErrorMessage(
        '▲ `veyl-trace` (or `veyl-trace-dap`) was not found. Configure `veyll.toolchain.veyltracePath` in Settings.'
      );
      return undefined;
    }

    const base = path.basename(bin).toLowerCase();
    const args = base.includes('dap') ? ['--stdio'] : ['dap', '--stdio'];
    return new vscode.DebugAdapterExecutable(bin, args);
  }
}

export class VeyllDebugConfigurationProvider implements vscode.DebugConfigurationProvider {
  resolveDebugConfiguration(
    _folder: vscode.WorkspaceFolder | undefined,
    config: vscode.DebugConfiguration
  ): vscode.ProviderResult<vscode.DebugConfiguration> {
    if (!config.type && !config.request && !config.name) {
      const editor = vscode.window.activeTextEditor;
      if (editor && editor.document.languageId === 'veyll') {
        config.type = 'veyltrace';
        config.name = 'Debug Current Veyll File';
        config.request = 'launch';
        config.program = '${file}';
        config.stopOnEntry = true;
      }
    }

    if (config.request === 'launch' && !config.program) {
      void vscode.window.showInformationMessage('Select a .vyl or .vyltrace file to debug.');
      return undefined;
    }

    if (!config.replayMode) {
      const defaultMode = vscode.workspace
        .getConfiguration('veyll')
        .get<'timeline' | 'text'>('trace.defaultReplayMode', 'timeline');
      config.replayMode = defaultMode;
    }

    return config;
  }
}
