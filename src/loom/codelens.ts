import * as vscode from 'vscode';
import { extractConstraintsFromSource } from './parser.js';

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
      const pkgRange = new vscode.Range(pkgLine, 0, pkgLine, 0);
      lenses.push(
        new vscode.CodeLens(pkgRange, {
          title: 'Lock',
          command: 'veyll.loom.lock',
          tooltip: 'Run loom lock',
        }),
        new vscode.CodeLens(pkgRange, {
          title: '● Verify Proofs',
          command: 'veyll.loom.verify',
          tooltip: 'Run loom verify --proofs --tlog',
        }),
        new vscode.CodeLens(pkgRange, {
          title: 'Dependency Tree',
          command: 'veyll.loom.tree',
          tooltip: 'Run loom tree --constraints',
        }),
        new vscode.CodeLens(pkgRange, {
          title: '◈ Proof Inspector',
          command: 'veyll.loom.openProofInspector',
          tooltip: 'Open Loom Proof & Dependency Inspector',
        }),
        new vscode.CodeLens(pkgRange, {
          title: 'Publish (Dry Run)',
          command: 'veyll.loom.publishDryRun',
          tooltip: 'Run loom publish --dry-run',
        })
      );

      const depsLine = this.findLine(document, /^\s*\[dependencies\]/, -1);
      if (depsLine >= 0) {
        const depsRange = new vscode.Range(depsLine, 0, depsLine, 0);
        lenses.push(
          new vscode.CodeLens(depsRange, {
            title: '+ Add Dependency',
            command: 'veyll.loom.add',
            tooltip: 'Add a dependency via loom add',
          }),
          new vscode.CodeLens(depsRange, {
            title: 'Install',
            command: 'veyll.loom.install',
            tooltip: 'Materialize locked dependencies via loom install',
          }),
          new vscode.CodeLens(depsRange, {
            title: 'Update',
            command: 'veyll.loom.update',
            tooltip: 'Update dependencies via loom update',
          })
        );
      }

      const wsLine = this.findLine(document, /^\s*\[workspace\]/, -1);
      if (wsLine >= 0) {
        const wsRange = new vscode.Range(wsLine, 0, wsLine, 0);
        lenses.push(
          new vscode.CodeLens(wsRange, {
            title: 'Lock Workspace',
            command: 'veyll.loom.lockWorkspace',
            tooltip: 'Run loom lock --workspace',
          }),
          new vscode.CodeLens(wsRange, {
            title: '● Verify Workspace',
            command: 'veyll.loom.verifyWorkspace',
            tooltip: 'Run loom verify --workspace --proofs --tlog',
          }),
          new vscode.CodeLens(wsRange, {
            title: 'Audit',
            command: 'veyll.loom.audit',
            tooltip: 'Run loom audit',
          }),
          new vscode.CodeLens(wsRange, {
            title: 'Export SBOM',
            command: 'veyll.loom.sbom',
            tooltip: 'Generate CycloneDX or SPDX SBOM',
          })
        );
      }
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

      for (const c of extractConstraintsFromSource(text)) {
        const cRange = new vscode.Range(c.line, 0, c.line, 0);
        if (c.line !== line) {
          lenses.push(
            new vscode.CodeLens(cRange, {
              title: '● Verify',
              command: 'veyll.checkVerify',
              arguments: [document.uri],
              tooltip: `Verify ${c.name} with veyl check --verify`,
            })
          );
        }
        lenses.push(
          new vscode.CodeLens(cRange, {
            title: '? Why',
            command: 'veyll.loom.why',
            arguments: [c.name],
            tooltip: `Trace ${c.name} in veyll.lock via loom why --constraint ${c.name}`,
          })
        );
      }
    }

    return lenses;
  }

  private findLine(doc: vscode.TextDocument, regex: RegExp, fallback = 0): number {
    for (let i = 0; i < doc.lineCount; i++) {
      if (regex.test(doc.lineAt(i).text)) {
        return i;
      }
    }
    return fallback;
  }
}
