import * as vscode from 'vscode';
import type { ToolchainDiscoveryResult } from '../toolchain.js';
import {
  buildTimelineDagHtml,
  handleTimelineWebviewMessage,
  inspectAndPostTrace,
} from './timelineDag.js';

class VeyllTraceDocument implements vscode.CustomDocument {
  constructor(public readonly uri: vscode.Uri) {}
  dispose(): void {
    // Nothing to release
  }
}

export class VeyllTraceEditorProvider
  implements vscode.CustomReadonlyEditorProvider<VeyllTraceDocument>
{
  public static readonly viewType = 'veyll.traceEditor';

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getToolchain: () => ToolchainDiscoveryResult
  ) {}

  openCustomDocument(uri: vscode.Uri): VeyllTraceDocument {
    return new VeyllTraceDocument(uri);
  }

  async resolveCustomEditor(
    document: VeyllTraceDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview')],
    };
    webviewPanel.webview.html = buildTimelineDagHtml(this.extensionUri, webviewPanel.webview);

    webviewPanel.webview.onDidReceiveMessage(
      async (msg: {
        type?: string;
        timelineId?: number;
        tick?: number;
        hash?: string;
        whatIf?: string;
        constraint?: string;
      }) => {
        await handleTimelineWebviewMessage(
          msg,
          (filePath) => inspectAndPostTrace(webviewPanel.webview, this.getToolchain, filePath),
          {
            webview: webviewPanel.webview,
            getToolchain: this.getToolchain,
            getTracePath: () => document.uri.fsPath,
          }
        );
      }
    );

    await inspectAndPostTrace(webviewPanel.webview, this.getToolchain, document.uri.fsPath);
  }
}
