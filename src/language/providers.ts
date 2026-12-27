import * as vscode from 'vscode';
import {
  computeInlayHints,
  extractSemanticTokens,
  getTemporalKeywordDoc,
  parseDocumentSymbols,
  type VeyllSymbolKind,
} from './analyzer.js';

const TOKEN_TYPES = ['variable', 'parameter', 'type', 'function', 'decorator', 'keyword'] as const;
const TOKEN_MODIFIERS = ['declaration', 'readonly'] as const;

export const VEYLL_SEMANTIC_TOKEN_LEGEND = new vscode.SemanticTokensLegend(
  [...TOKEN_TYPES],
  [...TOKEN_MODIFIERS]
);

export class VeyllSemanticTokensProvider implements vscode.DocumentSemanticTokensProvider {
  provideDocumentSemanticTokens(
    document: vscode.TextDocument,
    token: vscode.CancellationToken
  ): vscode.SemanticTokens | undefined {
    const enabled = vscode.workspace
      .getConfiguration('veyll')
      .get<boolean>('editor.semanticTokens.enable', true);
    if (!enabled || token.isCancellationRequested) {
      return undefined;
    }

    const builder = new vscode.SemanticTokensBuilder(VEYLL_SEMANTIC_TOKEN_LEGEND);
    for (const tok of extractSemanticTokens(document.getText())) {
      const typeIdx = TOKEN_TYPES.indexOf(tok.tokenType);
      if (typeIdx < 0) {
        continue;
      }
      let modMask = 0;
      for (const mod of tok.modifiers) {
        const modIdx = TOKEN_MODIFIERS.indexOf(mod);
        if (modIdx >= 0) {
          modMask |= 1 << modIdx;
        }
      }
      builder.push(tok.line, tok.char, tok.length, typeIdx, modMask);
    }
    return builder.build();
  }
}

function mapSymbolKind(kind: VeyllSymbolKind): vscode.SymbolKind {
  switch (kind) {
    case 'state':
      return vscode.SymbolKind.Variable;
    case 'constraint':
    case 'invariant':
      return vscode.SymbolKind.Interface;
    case 'branch':
      return vscode.SymbolKind.Namespace;
    case 'function':
      return vscode.SymbolKind.Function;
    case 'test':
      return vscode.SymbolKind.Method;
    case 'struct':
      return vscode.SymbolKind.Struct;
    case 'enum':
      return vscode.SymbolKind.Enum;
  }
}

export class VeyllDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] {
    const analyzed = parseDocumentSymbols(document.getText());
    return analyzed.map((sym) => {
      const lineRange = document.lineAt(sym.line).range;
      const selRange = new vscode.Range(sym.line, sym.startChar, sym.line, sym.endChar);
      return new vscode.DocumentSymbol(
        sym.name,
        sym.detail,
        mapSymbolKind(sym.kind),
        lineRange,
        selRange
      );
    });
  }
}

export class VeyllInlayHintsProvider implements vscode.InlayHintsProvider {
  provideInlayHints(
    document: vscode.TextDocument,
    range: vscode.Range,
    token: vscode.CancellationToken
  ): vscode.InlayHint[] {
    const enabled = vscode.workspace
      .getConfiguration('veyll')
      .get<boolean>('editor.inlayHints.enable', true);
    if (!enabled || token.isCancellationRequested) {
      return [];
    }

    return computeInlayHints(document.getText())
      .filter((h) => h.line >= range.start.line && h.line <= range.end.line)
      .map((h) => {
        const hint = new vscode.InlayHint(
          new vscode.Position(h.line, h.char),
          h.label,
          h.kind === 'type' ? vscode.InlayHintKind.Type : vscode.InlayHintKind.Parameter
        );
        hint.tooltip = h.tooltip;
        return hint;
      });
  }
}

export class VeyllHoverProvider implements vscode.HoverProvider {
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.Hover | undefined {
    const markdown = new vscode.MarkdownString();
    markdown.isTrusted = true;

    const wordRange = document.getWordRangeAtPosition(position, /[A-Za-z_][A-Za-z0-9_]*|~>|<-/);
    const word = wordRange ? document.getText(wordRange) : undefined;
    const doc = word ? getTemporalKeywordDoc(word) : undefined;
    if (doc) {
      markdown.appendMarkdown(doc);
    }

    const diags = vscode.languages.getDiagnostics(document.uri);
    const matchingDiag = diags.find((d) => d.range.contains(position));
    if (matchingDiag?.code) {
      const code =
        typeof matchingDiag.code === 'string'
          ? matchingDiag.code
          : typeof matchingDiag.code === 'number'
            ? String(matchingDiag.code)
            : String(matchingDiag.code.value);
      if (/^[A-Z]\d{3,}$/.test(code)) {
        if (doc) {
          markdown.appendMarkdown('\n\n---\n\n');
        }
        const cmdUri = vscode.Uri.parse(
          `command:veyll.explainDiagnostic?${encodeURIComponent(JSON.stringify([code]))}`
        );
        markdown.appendMarkdown(`[Explain diagnostic \`${code}\`](${cmdUri})`);
      }
    }

    if (!markdown.value) {
      return undefined;
    }
    return new vscode.Hover(markdown, wordRange);
  }
}

export class VeyllEnhancedCodeActionProvider implements vscode.CodeActionProvider {
  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];

    if (document.fileName.endsWith('veyl.toml')) {
      for (const diag of context.diagnostics) {
        if (diag.message.includes('Invalid Loom package class')) {
          const fix = new vscode.CodeAction(
            'Set Loom class to "weave"',
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, diag.range, 'class = "weave"');
          fix.diagnostics = [diag];
          actions.push(fix);
        } else if (diag.message.includes("field 'edition'")) {
          const fix = new vscode.CodeAction(
            'Insert edition = "2026"',
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.insert(document.uri, new vscode.Position(diag.range.start.line + 1, 0), 'edition = "2026"\n');
          fix.diagnostics = [diag];
          actions.push(fix);
        }
      }
      return actions;
    }

    for (const diag of context.diagnostics) {
      const code =
        typeof diag.code === 'string'
          ? diag.code
          : typeof diag.code === 'number'
            ? String(diag.code)
            : typeof diag.code === 'object' && diag.code !== null
              ? String(diag.code.value)
              : undefined;
      if (code && /^[A-Z]\d{3,}$/.test(code)) {
        const explain = new vscode.CodeAction(
          `Explain Veyll diagnostic ${code}`,
          vscode.CodeActionKind.QuickFix
        );
        explain.command = {
          command: 'veyll.explainDiagnostic',
          title: `Explain Veyll diagnostic ${code}`,
          arguments: [code],
        };
        explain.diagnostics = [diag];
        actions.push(explain);
      }
    }

    if (range.start.line < 0 || range.start.line >= document.lineCount) {
      return actions;
    }

    const line = document.lineAt(range.start.line);
    if (/^\s*constraint\s+/.test(line.text)) {
      const exportFix = new vscode.CodeAction(
        'Export as `pub constraint`',
        vscode.CodeActionKind.RefactorRewrite
      );
      const indent = line.text.match(/^\s*/)?.[0] ?? '';
      exportFix.edit = new vscode.WorkspaceEdit();
      exportFix.edit.replace(
        document.uri,
        new vscode.Range(range.start.line, indent.length, range.start.line, indent.length),
        'pub '
      );
      actions.push(exportFix);
    }

    return actions;
  }
}
