import * as fs from 'node:fs';
import * as vscode from 'vscode';
import { runCli, type ToolchainDiscoveryResult } from '../toolchain.js';
import { discoverVeyllTestBlocks, parseVeylTestOutput } from './testParser.js';

export class VeyllTestController implements vscode.Disposable {
  private readonly controller: vscode.TestController;
  private readonly watcher: vscode.FileSystemWatcher;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {
    this.controller = vscode.tests.createTestController('veyll-tests', 'Veyll Tests');
    this.controller.resolveHandler = async (item) => {
      if (!item) {
        await this.discoverAllWorkspaceTests();
      } else if (item.uri) {
        this.parseFileTests(item.uri);
      }
    };

    this.controller.createRunProfile(
      'Run Veyll Tests',
      vscode.TestRunProfileKind.Run,
      (request, token) => this.runTests(request, token),
      true
    );

    this.watcher = vscode.workspace.createFileSystemWatcher('**/*.vyl');
    this.disposables.push(
      this.controller,
      this.watcher,
      this.watcher.onDidCreate((uri) => this.parseFileTests(uri)),
      this.watcher.onDidChange((uri) => this.parseFileTests(uri)),
      this.watcher.onDidDelete((uri) => this.controller.items.delete(uri.toString())),
      vscode.workspace.onDidOpenTextDocument((doc) => {
        if (doc.languageId === 'veyll') {
          this.parseDocumentTests(doc.uri, doc.getText());
        }
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.languageId === 'veyll') {
          this.parseDocumentTests(e.document.uri, e.document.getText());
        }
      })
    );

    void this.discoverAllWorkspaceTests();
  }

  private async discoverAllWorkspaceTests(): Promise<void> {
    const files = await vscode.workspace.findFiles('**/*.vyl', '**/node_modules/**', 100);
    for (const uri of files) {
      this.parseFileTests(uri);
    }
  }

  private parseFileTests(uri: vscode.Uri): void {
    if (uri.scheme !== 'file') {
      return;
    }
    try {
      const text = fs.readFileSync(uri.fsPath, 'utf8');
      this.parseDocumentTests(uri, text);
    } catch {
      // Ignore unreadable files
    }
  }

  private parseDocumentTests(uri: vscode.Uri, text: string): void {
    const blocks = discoverVeyllTestBlocks(text);
    const fileId = uri.toString();

    if (blocks.length === 0) {
      this.controller.items.delete(fileId);
      return;
    }

    const fileItem =
      this.controller.items.get(fileId) ??
      this.controller.createTestItem(fileId, vscode.workspace.asRelativePath(uri), uri);
    fileItem.canResolveChildren = false;

    const children: vscode.TestItem[] = [];
    for (const blk of blocks) {
      const childId = `${fileId}#${blk.name}@${blk.line}`;
      const child = this.controller.createTestItem(childId, blk.name, uri);
      child.range = new vscode.Range(blk.line, blk.startChar, blk.line, blk.endChar);
      children.push(child);
    }

    fileItem.children.replace(children);
    this.controller.items.add(fileItem);
  }

  private async runTests(
    request: vscode.TestRunRequest,
    token: vscode.CancellationToken
  ): Promise<void> {
    const run = this.controller.createTestRun(request);
    const tc = this.getToolchain();
    if (!tc.veyl.path) {
      run.appendOutput('▲ `veyl` binary not found.\r\n');
      run.end();
      return;
    }

    const fileItems = new Map<string, vscode.TestItem[]>();
    const collect = (item: vscode.TestItem) => {
      if (item.children.size > 0) {
        item.children.forEach((c) => collect(c));
      } else if (item.uri) {
        const key = item.uri.fsPath;
        const list = fileItems.get(key) ?? [];
        list.push(item);
        fileItems.set(key, list);
      }
    };

    if (request.include?.length) {
      request.include.forEach(collect);
    } else {
      this.controller.items.forEach(collect);
    }

    for (const [filePath, items] of fileItems) {
      if (token.isCancellationRequested) {
        items.forEach((i) => run.skipped(i));
        continue;
      }

      items.forEach((i) => run.started(i));
      const start = Date.now();
      const res = await runCli(tc.veyl.path, ['test', filePath]);
      const duration = Date.now() - start;
      const combined = `${res.stdout}\n${res.stderr}`;
      run.appendOutput(combined.replace(/\r?\n/g, '\r\n'));

      const parsed = parseVeylTestOutput(combined);
      for (const item of items) {
        const match = parsed.cases.find((c) => c.name === item.label);
        if (match) {
          if (match.passed) {
            run.passed(item, duration);
          } else {
            run.failed(
              item,
              new vscode.TestMessage(match.message ?? 'Test failed'),
              duration
            );
          }
        } else if (res.exitCode === 0) {
          run.passed(item, duration);
        } else {
          run.failed(
            item,
            new vscode.TestMessage(res.stderr.trim() || 'veyl test exited with non-zero status'),
            duration
          );
        }
      }
    }

    run.end();
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
