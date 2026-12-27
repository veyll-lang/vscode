export type VeyllSymbolKind =
  | 'state'
  | 'constraint'
  | 'invariant'
  | 'branch'
  | 'function'
  | 'test'
  | 'struct'
  | 'enum';

export interface AnalyzedSymbol {
  name: string;
  kind: VeyllSymbolKind;
  detail: string;
  line: number;
  startChar: number;
  endChar: number;
}

export type VeyllSemanticTokenType =
  | 'variable'
  | 'parameter'
  | 'type'
  | 'function'
  | 'decorator'
  | 'keyword';

export type VeyllSemanticModifier = 'declaration' | 'readonly';

export interface AnalyzedSemanticToken {
  line: number;
  char: number;
  length: number;
  tokenType: VeyllSemanticTokenType;
  modifiers: VeyllSemanticModifier[];
}

export interface AnalyzedInlayHint {
  line: number;
  char: number;
  label: string;
  kind: 'type' | 'parameter';
  tooltip: string;
}

const TEMPORAL_DOCS: Record<string, string> = {
  state:
    '**`state Name(t) : Type = init`** — Declares a deterministic temporal state variable indexed by logical tick `t`.',
  constraint:
    '**`constraint Name { ... }`** — Declares a mathematical temporal constraint enforced across timelines by the solver (`pub constraint` exports it via Loom).',
  invariant:
    '**`invariant Name { ... }`** — Declares an unbreakable temporal invariant that must hold at every reachable tick `t`.',
  branch:
    '**`branch name { ... }`** — Forks a speculative execution timeline from the current state.',
  forall:
    '**`forall t: <expr>`** — Universal temporal quantifier asserting `<expr>` holds across all valid ticks.',
  exists:
    '**`exists t: <expr>`** — Existential temporal quantifier asserting `<expr>` holds for at least one tick.',
  rewind:
    '**`rewind`** — Deterministically reverses execution to an earlier tick or BLAKE3 state hash.',
  commit:
    '**`commit`** — Finalizes a speculative branch into the active timeline.',
  fork:
    '**`fork`** — Splits the current timeline into parallel deterministic branches.',
  '~>':
    '**`~>`** — Reversible temporal transition operator linking `t-1` state to `t`.',
  '<-':
    '**`<-`** — Reverse temporal binding / backward dependency operator.',
};

export function getTemporalKeywordDoc(word: string): string | undefined {
  return TEMPORAL_DOCS[word];
}

export function parseDocumentSymbols(text: string): AnalyzedSymbol[] {
  const lines = text.split(/\r?\n/);
  const symbols: AnalyzedSymbol[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) {
      continue;
    }

    let m = line.match(/^\s*(?:pub\s+)?state\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*:\s*([^=]+)/);
    if (m) {
      const idx = line.indexOf(m[1]);
      symbols.push({
        name: m[1],
        kind: 'state',
        detail: `state : ${m[2].trim()}`,
        line: i,
        startChar: idx,
        endChar: idx + m[1].length,
      });
      continue;
    }

    m = line.match(/^\s*(?:(pub)\s+)?(constraint|invariant)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (m) {
      const idx = line.indexOf(m[3]);
      symbols.push({
        name: m[3],
        kind: m[2] as 'constraint' | 'invariant',
        detail: `${m[1] ? 'pub ' : ''}${m[2]}`,
        line: i,
        startChar: idx,
        endChar: idx + m[3].length,
      });
      continue;
    }

    m = line.match(/^\s*branch\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (m) {
      const idx = line.indexOf(m[1]);
      symbols.push({
        name: m[1],
        kind: 'branch',
        detail: 'timeline branch',
        line: i,
        startChar: idx,
        endChar: idx + m[1].length,
      });
      continue;
    }

    m = line.match(/^\s*(?:pub\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:<[^>]+>)?\s*\(([^)]*)\)/);
    if (m) {
      const idx = line.indexOf(m[1]);
      symbols.push({
        name: m[1],
        kind: 'function',
        detail: `fn(${m[2].trim()})`,
        line: i,
        startChar: idx,
        endChar: idx + m[1].length,
      });
      continue;
    }

    m = line.match(/^\s*test\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))/);
    if (m) {
      const name = m[1] ?? m[2];
      const idx = line.indexOf(name);
      symbols.push({
        name,
        kind: 'test',
        detail: 'test block',
        line: i,
        startChar: Math.max(0, idx),
        endChar: Math.max(0, idx) + name.length,
      });
      continue;
    }

    m = line.match(/^\s*(?:pub\s+)?(struct|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (m) {
      const idx = line.indexOf(m[2]);
      symbols.push({
        name: m[2],
        kind: m[1] as 'struct' | 'enum',
        detail: m[1],
        line: i,
        startChar: idx,
        endChar: idx + m[2].length,
      });
    }
  }

  return symbols;
}

export function extractSemanticTokens(text: string): AnalyzedSemanticToken[] {
  const lines = text.split(/\r?\n/);
  const tokens: AnalyzedSemanticToken[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//')) {
      continue;
    }

    const lineTokens: AnalyzedSemanticToken[] = [];
    const pushIfFree = (tok: AnalyzedSemanticToken) => {
      const overlaps = lineTokens.some(
        (t) => tok.char < t.char + t.length && t.char < tok.char + tok.length
      );
      if (!overlaps && tok.length > 0) {
        lineTokens.push(tok);
      }
    };

    const attrRe = /@[A-Za-z_][A-Za-z0-9_]*/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(line)) !== null) {
      pushIfFree({
        line: i,
        char: m.index,
        length: m[0].length,
        tokenType: m[0] === '@t' ? 'parameter' : 'decorator',
        modifiers: m[0] === '@t' ? ['readonly'] : [],
      });
    }

    const stateDecl = line.match(/^\s*(?:pub\s+)?state\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)/);
    if (stateDecl) {
      const sIdx = line.indexOf(stateDecl[1]);
      pushIfFree({
        line: i,
        char: sIdx,
        length: stateDecl[1].length,
        tokenType: 'variable',
        modifiers: ['declaration'],
      });
      const tIdx = line.indexOf(stateDecl[2], sIdx + stateDecl[1].length);
      if (tIdx >= 0) {
        pushIfFree({
          line: i,
          char: tIdx,
          length: stateDecl[2].length,
          tokenType: 'parameter',
          modifiers: ['declaration', 'readonly'],
        });
      }
    }

    const conDecl = line.match(/^\s*(?:pub\s+)?(?:constraint|invariant)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (conDecl) {
      const cIdx = line.indexOf(conDecl[1]);
      pushIfFree({
        line: i,
        char: cIdx,
        length: conDecl[1].length,
        tokenType: 'type',
        modifiers: ['declaration'],
      });
    }

    const fnDecl = line.match(/^\s*(?:pub\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (fnDecl) {
      const fIdx = line.indexOf(fnDecl[1]);
      pushIfFree({
        line: i,
        char: fIdx,
        length: fnDecl[1].length,
        tokenType: 'function',
        modifiers: ['declaration'],
      });
    }

    const tickRe = /\bt\s*[+-]\s*(?:\d+|[A-Za-z_][A-Za-z0-9_]*)\b/g;
    while ((m = tickRe.exec(line)) !== null) {
      pushIfFree({
        line: i,
        char: m.index,
        length: m[0].length,
        tokenType: 'parameter',
        modifiers: ['readonly'],
      });
    }

    lineTokens.sort((a, b) => a.char - b.char);
    tokens.push(...lineTokens);
  }

  return tokens;
}

export function computeInlayHints(text: string): AnalyzedInlayHint[] {
  const lines = text.split(/\r?\n/);
  const hints: AnalyzedInlayHint[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//')) {
      continue;
    }

    const forallRe = /\bforall\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/g;
    let m: RegExpExecArray | null;
    while ((m = forallRe.exec(line)) !== null) {
      const varEnd = m.index + m[0].length - 1;
      hints.push({
        line: i,
        char: varEnd,
        label: ': Tick',
        kind: 'type',
        tooltip: 'Universal temporal quantifier variable over logical ticks',
      });
    }

    const transitionIdx = line.indexOf('~>');
    if (transitionIdx >= 0) {
      hints.push({
        line: i,
        char: transitionIdx + 2,
        label: ' reversible',
        kind: 'parameter',
        tooltip: 'Deterministic reversible state transition',
      });
    }
  }

  return hints;
}
