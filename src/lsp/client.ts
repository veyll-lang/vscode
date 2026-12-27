import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  Trace,
  TransportKind,
} from 'vscode-languageclient/node.js';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
import { parseVeyllDiagnostics } from '../tasks/provider.js';

export class VeyllLspManager implements vscode.Disposable {
  private client: LanguageClient | undefined;
  private readonly outputChannel: vscode.OutputChannel;
  private readonly manifestDiagnostics: vscode.DiagnosticCollection;
  private readonly checkDiagnostics: vscode.DiagnosticCollection;

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {
    this.outputChannel = vscode.window.createOutputChannel('Veyll Language Server');
    this.manifestDiagnostics = vscode.languages.createDiagnosticCollection('veyll-manifest');
    this.checkDiagnostics = vscode.languages.createDiagnosticCollection('veyll-check');
  }

  async start(): Promise<void> {
    const config = vscode.workspace.getConfiguration('veyll');
    const enabled = config.get<boolean>('lsp.enable', true);
    if (!enabled) {
      this.outputChannel.appendLine('Veyll LSP is disabled via veyll.lsp.enable.');
      return;
    }

    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      this.outputChannel.appendLine('veyl binary not found; LSP will not start.');
      void this.promptMissingToolchain();
      return;
    }

    await this.stop();

    const extraArgs = config.get<string[]>('lsp.extraArgs', []);
    const serverOptions: ServerOptions = {
      command: tc.veyl.path,
      args: ['lsp', '--stdio', ...extraArgs],
      transport: TransportKind.stdio,
    };

    const clientOptions: LanguageClientOptions = {
      documentSelector: [{ scheme: 'file', language: 'veyll' }],
      outputChannel: this.outputChannel,
      synchronize: {
        fileEvents: [
          vscode.workspace.createFileSystemWatcher('**/*.vyl'),
          vscode.workspace.createFileSystemWatcher('**/veyl.toml'),
        ],
      },
    };

    const client = new LanguageClient(
      'veyll',
      'Veyll Language Server',
      serverOptions,
      clientOptions
    );

    const traceSetting = config.get<string>('lsp.trace.server', 'off');
    await client.setTrace(
      traceSetting === 'verbose'
        ? Trace.Verbose
        : traceSetting === 'messages'
          ? Trace.Messages
          : Trace.Off
    );

    try {
      await client.start();
      this.client = client;
      this.outputChannel.appendLine(`● Veyll LSP started (${tc.veyl.path})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.outputChannel.appendLine(`✕ Failed to start Veyll LSP: ${msg}`);
      void vscode.window.showWarningMessage(
        `Veyll Language Server failed to start: ${msg}`,
        'Show Output'
      ).then((choice) => {
        if (choice === 'Show Output') {
          this.outputChannel.show(true);
        }
      });
    }
  }

  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  async stop(): Promise<void> {
    if (this.client) {
      const old = this.client;
      this.client = undefined;
      try {
        await old.stop();
      } catch {
        // Ignore shutdown errors
      }
    }
  }

  showOutput(): void {
    this.outputChannel.show(true);
  }

  async checkAndVerifyFile(uri?: vscode.Uri): Promise<void> {
    const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!targetUri || targetUri.scheme !== 'file') {
      void vscode.window.showInformationMessage('Open a .vyl file to run proof verification.');
      return;
    }

    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      await this.promptMissingToolchain();
      return;
    }

    const res = await runCli(tc.veyl.path, ['check', '--verify', targetUri.fsPath]);
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const parsed = parseVeyllDiagnostics(combined);

    if (parsed.length > 0) {
      const byFile = new Map<string, vscode.Diagnostic[]>();
      for (const item of parsed) {
        const line = Math.max(0, item.line - 1);
        const col = Math.max(0, item.column - 1);
        const diag = new vscode.Diagnostic(
          new vscode.Range(line, col, line, col + 1),
          item.message,
          item.severity === 'warning'
            ? vscode.DiagnosticSeverity.Warning
            : vscode.DiagnosticSeverity.Error
        );
        diag.source = 'veyl check --verify';
        if (item.code) {
          diag.code = item.code;
        }
        const list = byFile.get(item.file) ?? [];
        list.push(diag);
        byFile.set(item.file, list);
      }
      this.checkDiagnostics.clear();
      for (const [file, diags] of byFile) {
        this.checkDiagnostics.set(vscode.Uri.file(file), diags);
      }
      void vscode.window.showWarningMessage(
        `✕ Verification found ${parsed.length} issue(s) in ${vscode.workspace.asRelativePath(targetUri)}.`
      );
    } else if (res.exitCode === 0) {
      this.checkDiagnostics.delete(targetUri);
      void vscode.window.showInformationMessage(
        `● Verified ${vscode.workspace.asRelativePath(targetUri)} (all temporal constraints satisfied).`
      );
    } else {
      this.outputChannel.appendLine(combined);
      void vscode.window.showErrorMessage(`✕ Verification failed for ${vscode.workspace.asRelativePath(targetUri)}.`, 'Show Output')
        .then((c) => {
          if (c === 'Show Output') {
            this.outputChannel.show(true);
          }
        });
    }
  }

  validateManifestDocument(doc: vscode.TextDocument): void {
    if (doc.languageId !== 'veyl-toml' && !doc.fileName.endsWith('veyl.toml')) {
      return;
    }
    if (!doc.fileName.endsWith('veyl.toml')) {
      return;
    }

    const text = doc.getText();
    const diagnostics: vscode.Diagnostic[] = [];

    if (!/^\s*\[package\]\s*$/m.test(text)) {
      diagnostics.push(
        new vscode.Diagnostic(
          new vscode.Range(0, 0, 0, 1),
          'Missing required [package] table in veyl.toml.',
          vscode.DiagnosticSeverity.Error
        )
      );
    } else {
      for (const key of ['name', 'version', 'edition', 'class']) {
        const re = new RegExp(`^\\s*${key}\\s*=`, 'm');
        if (!re.test(text)) {
          diagnostics.push(
            new vscode.Diagnostic(
              new vscode.Range(0, 0, 0, 1),
              `Missing required [package] field '${key}'.`,
              vscode.DiagnosticSeverity.Warning
            )
          );
        }
      }
      const classMatch = text.match(/^\s*class\s*=\s*"([^"]*)"/m);
      if (classMatch && !['knot', 'strand', 'weave'].includes(classMatch[1])) {
        const idx = text.indexOf(classMatch[0]);
        const pos = doc.positionAt(idx);
        diagnostics.push(
          new vscode.Diagnostic(
            new vscode.Range(pos.line, 0, pos.line, classMatch[0].length),
            `Invalid Loom package class '${classMatch[1]}'. Expected "knot", "strand", or "weave".`,
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    }

    this.manifestDiagnostics.set(doc.uri, diagnostics);
  }

  private async promptMissingToolchain(): Promise<void> {
    const choice = await vscode.window.showWarningMessage(
      '▲ Veyll toolchain (`veyl`) was not found on PATH or in ~/.veyll/bin.',
      'Configure Path',
      'Install Instructions'
    );
    if (choice === 'Configure Path') {
      await vscode.commands.executeCommand('workbench.action.openSettings', 'veyll.toolchain.veylPath');
    } else if (choice === 'Install Instructions') {
      void vscode.env.openExternal(vscode.Uri.parse('https://docs.veyll.org'));
    }
  }

  dispose(): void {
    void this.stop();
    this.outputChannel.dispose();
    this.manifestDiagnostics.dispose();
    this.checkDiagnostics.dispose();
  }
}
