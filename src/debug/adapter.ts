import * as vscode from 'vscode';
import type { ToolchainDiscoveryResult } from '../toolchain.js';
import type { TimelineDagPanel } from '../views/timelineDag.js';
import { resolveDapExecutableArgs } from './traceParser.js';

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

    return new vscode.DebugAdapterExecutable(bin, resolveDapExecutableArgs(bin));
  }
}

export class VeyllDebugConfigurationProvider implements vscode.DebugConfigurationProvider {
  provideDebugConfigurations(
    _folder: vscode.WorkspaceFolder | undefined
  ): vscode.ProviderResult<vscode.DebugConfiguration[]> {
    return [
      {
        type: 'veyltrace',
        request: 'launch',
        name: 'Debug Current Veyll File',
        program: '${file}',
        stopOnEntry: true,
      },
      {
        type: 'veyltrace',
        request: 'launch',
        name: 'Replay .vyltrace Bundle',
        program: '${workspaceFolder}/out.vyltrace',
        replayMode: 'timeline',
      },
    ];
  }

  resolveDebugConfiguration(
    _folder: vscode.WorkspaceFolder | undefined,
    config: vscode.DebugConfiguration
  ): vscode.ProviderResult<vscode.DebugConfiguration> {
    if (!config.type && !config.request && !config.name) {
      const editor = vscode.window.activeTextEditor;
      if (
        editor &&
        (editor.document.languageId === 'veyll' ||
          editor.document.fileName.endsWith('.vyltrace'))
      ) {
        config.type = 'veyltrace';
        config.name = editor.document.fileName.endsWith('.vyltrace')
          ? 'Replay .vyltrace Bundle'
          : 'Debug Current Veyll File';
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

export class VeyllDebugAdapterTrackerFactory
  implements vscode.DebugAdapterTrackerFactory, vscode.Disposable
{
  private readonly outputChannel: vscode.OutputChannel;

  constructor(private readonly getTimelinePanel: () => TimelineDagPanel) {
    this.outputChannel = vscode.window.createOutputChannel('Veyll Trace DAP');
  }

  createDebugAdapterTracker(
    session: vscode.DebugSession
  ): vscode.ProviderResult<vscode.DebugAdapterTracker> {
    this.outputChannel.appendLine(`● DAP session started: ${session.name}`);
    const timeline = this.getTimelinePanel();

    return {
      onDidSendMessage: (message: {
        type?: string;
        event?: string;
        body?: { tick?: number; timelineId?: number; reason?: string };
      }) => {
        if (
          message.type === 'event' &&
          (message.event === 'stopped' || message.event === 'veyll/timelineUpdate')
        ) {
          const tick = typeof message.body?.tick === 'number' ? message.body.tick : 0;
          const tl = typeof message.body?.timelineId === 'number' ? message.body.timelineId : 1;
          timeline.updateActivePosition(tl, tick);
        }
      },
      onError: (err: Error) => {
        this.outputChannel.appendLine(`✕ DAP error: ${err.message}`);
      },
      onExit: (code: number | undefined, signal: string | undefined) => {
        this.outputChannel.appendLine(
          `● DAP session ended (code=${code ?? 'none'}, signal=${signal ?? 'none'})`
        );
      },
    };
  }

  dispose(): void {
    this.outputChannel.dispose();
  }
}
