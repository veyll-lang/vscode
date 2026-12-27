import * as vscode from 'vscode';

export class VeyllCodeLensProvider implements vscode.CodeLensProvider {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
  public readonly onDidChangeCodeLenses = this.onDidChangeEmitter.event;

  refresh(): void {
    this.onDidChangeEmitter.fire();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const enabled = vscode.workspace
      .getConfiguration('veyll')
      .get<boolean>('loom.codeLens.enable', true);
    if (!enabled) {
      return [];
    }

    const lenses: vscode.CodeLens[] = [];

    if (document.fileName.endsWith('veyl.toml')) {
      const pkgLine = this.findLine(document, /^\s*\[package\]/);
      const range = new vscode.Range(pkgLine, 0, pkgLine, 0);
      lenses.push(
        new vscode.CodeLens(range, {
          title: 'Lock',
          command: 'veyll.loom.lock',
          tooltip: 'Run loom lock',
        }),
        new vscode.CodeLens(range, {
          title: '● Verify Proofs',
          command: 'veyll.loom.verify',
          tooltip: 'Run loom verify --proofs --tlog',
        }),
        new vscode.CodeLens(range, {
          title: 'Dependency Tree',
          command: 'veyll.loom.tree',
          tooltip: 'Run loom tree --constraints',
        }),
        new vscode.CodeLens(range, {
          title: 'Publish (Dry Run)',
          command: 'veyll.loom.publishDryRun',
          tooltip: 'Run loom publish --dry-run',
        })
      );
      return lenses;
    }

    if (document.languageId === 'veyll') {
      const text = document.getText();
      const entryMatch = text.match(/^(?:pub\s+)?fn\s+main\s*\(/m);
      const line = entryMatch
        ? document.positionAt(text.indexOf(entryMatch[0])).line
        : 0;
      const range = new vscode.Range(line, 0, line, 0);

      lenses.push(
        new vscode.CodeLens(range, {
          title: '▶ Run',
          command: 'veyll.runFile',
          arguments: [document.uri],
          tooltip: 'Execute with veyl run',
        }),
        new vscode.CodeLens(range, {
          title: '● Verify',
          command: 'veyll.checkVerify',
          arguments: [document.uri],
          tooltip: 'Verify temporal constraints with veyl check --verify',
        }),
        new vscode.CodeLens(range, {
          title: '◈ Trace',
          command: 'veyll.trace.openTimelineDag',
          arguments: [document.uri],
          tooltip: 'Open 1:2-Slope Timeline DAG',
        })
      );
    }

    return lenses;
  }

  private findLine(doc: vscode.TextDocument, regex: RegExp): number {
    for (let i = 0; i < doc.lineCount; i++) {
      if (regex.test(doc.lineAt(i).text)) {
        return i;
      }
    }
    return 0;
  }
}
