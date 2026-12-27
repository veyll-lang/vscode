import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  Trace,
  TransportKind,
} from 'vscode-languageclient/node.js';
import {
  buildCheckVerifyArgs,
  runCli,
  type SmtBackend,
  type SmtTheory,
  type ToolchainDiscoveryResult,
} from '../toolchain.js';
import { parseVeyllDiagnostics } from '../tasks/diagnostics.js';

export type LspState = 'stopped' | 'starting' | 'running' | 'error';

export class VeyllDiagnosticCodeActionProvider implements vscode.CodeActionProvider {
  provideCodeActions(
    _document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    for (const diag of context.diagnostics) {
      const code =
        typeof diag.code === 'string'
          ? diag.code
          : typeof diag.code === 'number'
            ? String(diag.code)
            : typeof diag.code === 'object' && diag.code !== null
              ? String(diag.code.value)
              : undefined;
      if (!code || !/^[A-Z]\d{3,}$/.test(code)) {
        continue;
      }
      const action = new vscode.CodeAction(
        `Explain Veyll diagnostic ${code}`,
        vscode.CodeActionKind.QuickFix
      );
      action.command = {
        command: 'veyll.explainDiagnostic',
        title: `Explain Veyll diagnostic ${code}`,
        arguments: [code],
      };
      action.diagnostics = [diag];
      actions.push(action);
    }
    return actions;
  }
}

export class VeyllLspManager implements vscode.Disposable {
  private client: LanguageClient | undefined;
  private state: LspState = 'stopped';
  private recentStartTimes: number[] = [];
  private readonly stateEmitter = new vscode.EventEmitter<LspState>();
  public readonly onDidChangeState = this.stateEmitter.event;
  private readonly outputChannel: vscode.OutputChannel;
  private readonly explainChannel: vscode.OutputChannel;
  private readonly manifestDiagnostics: vscode.DiagnosticCollection;
  private readonly checkDiagnostics: vscode.DiagnosticCollection;

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {
    this.outputChannel = vscode.window.createOutputChannel('Veyll Language Server');
    this.explainChannel = vscode.window.createOutputChannel('Veyll Diagnostic Explain');
    this.manifestDiagnostics = vscode.languages.createDiagnosticCollection('veyll-manifest');
    this.checkDiagnostics = vscode.languages.createDiagnosticCollection('veyll-check');
  }

  getState(): LspState {
    return this.state;
  }

  private setState(next: LspState): void {
    if (this.state !== next) {
      this.state = next;
      this.stateEmitter.fire(next);
    }
  }

  async start(): Promise<void> {
    const config = vscode.workspace.getConfiguration('veyll');
    const enabled = config.get<boolean>('lsp.enable', true);
    if (!enabled) {
      this.outputChannel.appendLine('Veyll LSP is disabled via veyll.lsp.enable.');
      this.setState('stopped');
      return;
    }

    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      this.outputChannel.appendLine('veyl binary not found; LSP will not start.');
      this.setState('stopped');
      void this.promptMissingToolchain();
      return;
    }

    const now = Date.now();
    this.recentStartTimes = this.recentStartTimes.filter((t) => now - t < 30_000);
    if (this.recentStartTimes.length >= 4) {
      this.setState('error');
      this.outputChannel.appendLine(
        '✕ Veyll LSP restart limit reached (4 starts in 30s). Use "Veyll: Restart Language Server" after fixing the issue.'
      );
      return;
    }
    this.recentStartTimes.push(now);

    await this.stop();
    this.setState('starting');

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
      this.setState('running');
      this.outputChannel.appendLine(`● Veyll LSP started (${tc.veyl.path})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setState('error');
      this.outputChannel.appendLine(`✕ Failed to start Veyll LSP: ${msg}`);
      void vscode.window
        .showWarningMessage(`Veyll Language Server failed to start: ${msg}`, 'Show Output')
        .then((choice) => {
          if (choice === 'Show Output') {
            this.outputChannel.show(true);
          }
        });
    }
  }

  async restart(): Promise<void> {
    this.recentStartTimes = [];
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
    this.setState('stopped');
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
    const veylBin = tc.veyl.path;

    const cfg = vscode.workspace.getConfiguration('veyll');
    const args = buildCheckVerifyArgs(targetUri.fsPath, {
      verify: true,
      smtBackend: cfg.get<SmtBackend>('check.smtBackend', 'auto'),
      theory: cfg.get<SmtTheory>('check.theory', 'standard'),
      cegar: cfg.get<boolean>('check.cegar', false),
    });

    const relPath = vscode.workspace.asRelativePath(targetUri);

    const res = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Veyll: Verifying ${relPath}…`,
        cancellable: false,
      },
      () => runCli(veylBin, args)
    );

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
        `✕ Verification found ${parsed.length} issue(s) in ${relPath}.`
      );
    } else if (res.exitCode === 0) {
      this.checkDiagnostics.delete(targetUri);
      void vscode.window.showInformationMessage(
        `● Verified ${relPath} (all temporal constraints satisfied).`
      );
    } else {
      this.outputChannel.appendLine(combined);
      void vscode.window
        .showErrorMessage(`✕ Verification failed for ${relPath}.`, 'Show Output')
        .then((c) => {
          if (c === 'Show Output') {
            this.outputChannel.show(true);
          }
        });
    }
  }

  async emitSmt2(uri?: vscode.Uri): Promise<void> {
    const targetUri = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!targetUri || targetUri.scheme !== 'file') {
      void vscode.window.showInformationMessage('Open a .vyl file to emit SMT-LIB2.');
      return;
    }

    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      await this.promptMissingToolchain();
      return;
    }

    const cfg = vscode.workspace.getConfiguration('veyll');
    const args = buildCheckVerifyArgs(targetUri.fsPath, {
      emitSmt2: true,
      theory: cfg.get<SmtTheory>('check.theory', 'standard'),
    });

    const res = await runCli(tc.veyl.path, args);
    if (res.exitCode !== 0 && !res.stdout.trim()) {
      void vscode.window.showErrorMessage(
        `✕ Failed to emit SMT-LIB2: ${res.stderr.trim() || 'unknown error'}`
      );
      return;
    }

    const doc = await vscode.workspace.openTextDocument({
      language: 'lisp',
      content: res.stdout || res.stderr,
    });
    await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
  }

  async explainDiagnostic(codeArg?: string): Promise<void> {
    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      await this.promptMissingToolchain();
      return;
    }

    let code = codeArg?.trim();
    if (!code) {
      const editor = vscode.window.activeTextEditor;
      if (editor) {
        const diags = vscode.languages.getDiagnostics(editor.document.uri);
        const atCursor = diags.find((d) => d.range.contains(editor.selection.active));
        const rawCode = atCursor?.code;
        if (typeof rawCode === 'string') {
          code = rawCode;
        } else if (typeof rawCode === 'object' && rawCode !== null) {
          code = String(rawCode.value);
        }
      }
    }

    if (!code) {
      code = await vscode.window.showInputBox({
        prompt: 'Enter Veyll diagnostic code (e.g. E001, E003)',
        placeHolder: 'E001',
        validateInput: (val) =>
          /^[A-Za-z]\d{3,}$/.test(val.trim()) ? null : 'Enter a code like E001',
      });
    }

    if (!code) {
      return;
    }

    const res = await runCli(tc.veyl.path, ['explain', code.toUpperCase()]);
    const text = (res.stdout || res.stderr).trim();
    if (!text) {
      void vscode.window.showWarningMessage(`No explanation returned for ${code}.`);
      return;
    }

    this.explainChannel.clear();
    this.explainChannel.appendLine(text);
    this.explainChannel.show(true);
  }

  validateManifestDocument(doc: vscode.TextDocument): void {
    const isToml = doc.fileName.endsWith('veyl.toml');
    const isLock = doc.fileName.endsWith('veyl.lock');
    if (!isToml && !isLock) {
      return;
    }

    const text = doc.getText();
    const diagnostics: vscode.Diagnostic[] = [];

    if (isToml) {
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
    } else if (isLock) {
      if (!/^\s*version\s*=\s*1\b/m.test(text)) {
        diagnostics.push(
          new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            'Expected `version = 1` in veyl.lock.',
            vscode.DiagnosticSeverity.Error
          )
        );
      }
      if (!/^\s*root_package\s*=/m.test(text)) {
        diagnostics.push(
          new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            'Missing `root_package` in veyl.lock.',
            vscode.DiagnosticSeverity.Warning
          )
        );
      }
      const checksumMatch = text.match(/^\s*root_checksum\s*=\s*"([^"]*)"/m);
      if (checksumMatch && !/^0x[0-9a-fA-F]{64}$/.test(checksumMatch[1])) {
        const idx = text.indexOf(checksumMatch[0]);
        const pos = doc.positionAt(idx);
        diagnostics.push(
          new vscode.Diagnostic(
            new vscode.Range(pos.line, 0, pos.line, checksumMatch[0].length),
            'Invalid `root_checksum` in veyl.lock (expected 64-hex-digit BLAKE3 digest prefixed with 0x).',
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
      await vscode.commands.executeCommand(
        'workbench.action.openSettings',
        'veyll.toolchain.veylPath'
      );
    } else if (choice === 'Install Instructions') {
      void vscode.env.openExternal(vscode.Uri.parse('https://docs.veyll.org'));
    }
  }

  dispose(): void {
    void this.stop();
    this.stateEmitter.dispose();
    this.outputChannel.dispose();
    this.explainChannel.dispose();
    this.manifestDiagnostics.dispose();
    this.checkDiagnostics.dispose();
  }
}
