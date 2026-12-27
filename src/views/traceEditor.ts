import * as vscode from 'vscode';
import type { ToolchainDiscoveryResult } from '../toolchain.js';
import { buildTimelineDagHtml, inspectAndPostTrace } from './timelineDag.js';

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
      async (msg: { type?: string; hash?: string }) => {
        if (msg.type === 'copyHash' && msg.hash) {
          await vscode.env.clipboard.writeText(msg.hash);
          void vscode.window.showInformationMessage('● Copied BLAKE3 root hash to clipboard.');
        } else if (msg.type === 'pickTraceFile') {
          const picked = await vscode.window.showOpenDialog({
            canSelectMany: false,
            filters: { 'Veyll Trace': ['vyltrace', 'zst'] },
          });
          if (picked?.[0]) {
            await inspectAndPostTrace(webviewPanel.webview, this.getToolchain, picked[0].fsPath);
          }
        }
      }
    );

    await inspectAndPostTrace(webviewPanel.webview, this.getToolchain, document.uri.fsPath);
  }
}
