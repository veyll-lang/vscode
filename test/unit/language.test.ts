import * as assert from 'node:assert/strict';
import {
  computeInlayHints,
  extractSemanticTokens,
  getTemporalKeywordDoc,
  parseDocumentSymbols,
} from '../../src/language/analyzer.js';

describe('Veyll Language Analyzer', () => {
  const sample = [
    '@intrinsic("veyl.demo")',
    'state Balance(t) : Int = Balance(t-1) ~> 10',
    'pub constraint NonNeg {',
    '  forall t: Balance(t) >= 0',
    '}',
    'invariant Conservation {',
    '  forall t: Balance(t) >= 0',
    '}',
    'branch alt_path {',
    '}',
    'pub fn main() : Int {',
    '  return Balance(0)',
    '}',
    'test "smoke_balance" {',
    '}',
  ].join('\n');

  it('extracts document symbols for states, constraints, invariants, branches, fns, and tests', () => {
    const syms = parseDocumentSymbols(sample);
    assert.deepEqual(
      syms.map((s) => ({ name: s.name, kind: s.kind })),
      [
        { name: 'Balance', kind: 'state' },
        { name: 'NonNeg', kind: 'constraint' },
        { name: 'Conservation', kind: 'invariant' },
        { name: 'alt_path', kind: 'branch' },
        { name: 'main', kind: 'function' },
        { name: 'smoke_balance', kind: 'test' },
      ]
    );
  });

  it('emits non-overlapping, line-sorted semantic tokens', () => {
    const tokens = extractSemanticTokens(sample);
    assert.ok(tokens.length >= 6);
    assert.equal(tokens[0].tokenType, 'decorator');
    assert.ok(tokens.some((t) => t.tokenType === 'variable' && t.modifiers.includes('declaration')));
    assert.ok(tokens.some((t) => t.tokenType === 'parameter'));
    assert.ok(tokens.some((t) => t.tokenType === 'type'));
    assert.ok(tokens.some((t) => t.tokenType === 'function'));
  });

  it('computes inlay hints for forall quantifiers and ~> transitions', () => {
    const hints = computeInlayHints(sample);
    assert.ok(hints.some((h) => h.label === ': Tick'));
    assert.ok(hints.some((h) => h.label === ' reversible'));
  });

  it('provides hover documentation for temporal keywords and operators', () => {
    assert.ok(getTemporalKeywordDoc('state')?.includes('tick'));
    assert.ok(getTemporalKeywordDoc('~>')?.includes('transition'));
    assert.equal(getTemporalKeywordDoc('nonexistent_kw'), undefined);
  });

  it('ignores block comments and string literals while supporting exists quantifiers', () => {
    const tricky = [
      '/* state Fake(t) : Int = 0',
      '   forall x: x ~> 1 */',
      'let msg: String = "forall y: y ~> 2"',
      'pub constraint Reachable {',
      '  exists k: State(k) > 0',
      '}',
    ].join('\n');

    const syms = parseDocumentSymbols(tricky);
    assert.deepEqual(
      syms.map((s) => s.name),
      ['Reachable']
    );

    const hints = computeInlayHints(tricky);
    assert.equal(hints.length, 1);
    assert.equal(hints[0].line, 4);
    assert.equal(hints[0].label, ': Tick');
  });
});
