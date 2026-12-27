import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vsctm from 'vscode-textmate';
import * as oniguruma from 'vscode-oniguruma';

async function createRegistry(): Promise<vsctm.Registry> {
  const wasmPath = require.resolve('vscode-oniguruma/release/onig.wasm');
  const wasmBin = fs.readFileSync(wasmPath).buffer;
  await oniguruma.loadWASM(wasmBin);

  return new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (patterns: string[]) => new oniguruma.OnigScanner(patterns),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scopeName: string) => {
      if (scopeName === 'source.veyll') {
        const raw = fs.readFileSync(path.resolve('syntaxes/veyll.tmLanguage.json'), 'utf8');
        return vsctm.parseRawGrammar(raw, 'syntaxes/veyll.tmLanguage.json');
      }
      if (scopeName === 'source.veyl-toml') {
        const raw = fs.readFileSync(path.resolve('syntaxes/veyl-toml.tmLanguage.json'), 'utf8');
        return vsctm.parseRawGrammar(raw, 'syntaxes/veyl-toml.tmLanguage.json');
      }
      return null;
    },
  });
}

describe('TextMate Grammars', () => {
  it('tokenizes .vyl temporal keywords, operators, and types', async () => {
    const registry = await createRegistry();
    const grammar = await registry.loadGrammar('source.veyll');
    assert.ok(grammar, 'Expected source.veyll grammar to load');

    const lines = [
      '/// Doc comment',
      'state Counter(t) : Int = Counter(t-1) ~> 1',
      'pub constraint NonNeg {',
      '  forall t: Counter(@t) >= 0',
      '}',
    ];

    let ruleStack = vsctm.INITIAL;
    const allScopes: string[] = [];
    for (const line of lines) {
      const res = grammar.tokenizeLine(line, ruleStack);
      ruleStack = res.ruleStack;
      for (const tok of res.tokens) {
        allScopes.push(...tok.scopes);
      }
    }

    assert.ok(allScopes.includes('comment.line.documentation.veyll'));
    assert.ok(allScopes.includes('keyword.declaration.veyll'));
    assert.ok(allScopes.includes('keyword.operator.temporal.transition.veyll'));
    assert.ok(allScopes.includes('support.type.primitive.veyll'));
    assert.ok(allScopes.includes('storage.modifier.veyll'));
    assert.ok(allScopes.includes('keyword.control.temporal.veyll'));
    assert.ok(allScopes.includes('variable.language.temporal.tick.veyll'));
  });

  it('tokenizes veyl.toml sections and Loom package classes', async () => {
    const registry = await createRegistry();
    const grammar = await registry.loadGrammar('source.veyl-toml');
    assert.ok(grammar, 'Expected source.veyl-toml grammar to load');

    const res = grammar.tokenizeLine('class = "weave"', vsctm.INITIAL);
    const scopes = res.tokens.flatMap((t) => t.scopes);
    assert.ok(scopes.includes('support.type.property-name.veyl-toml'));
    assert.ok(scopes.includes('constant.other.class.veyl-toml'));

    const hashLine = grammar.tokenizeLine(
      'root_checksum = "0x3c4ae2fe645eaff1943a36cab296254dd837eb2c9bfd364bf77121c7a9548acb"',
      vsctm.INITIAL
    );
    const hashScopes = hashLine.tokens.flatMap((t) => t.scopes);
    assert.ok(hashScopes.includes('constant.numeric.hash.veyl-toml'));
  });

  it('tokenizes attributes, nested block comments, stdlib types, and numeric literals', async () => {
    const registry = await createRegistry();
    const grammar = await registry.loadGrammar('source.veyll');
    assert.ok(grammar);

    const lines = [
      '#![no_prelude]',
      '/* outer /* nested */ still comment */',
      '@intrinsic("veyl.list.push")',
      'let x: IntSet = 0xFF',
      'let ratio: Decimal = 3.14',
    ];

    let ruleStack = vsctm.INITIAL;
    const scopes: string[] = [];
    for (const line of lines) {
      const res = grammar.tokenizeLine(line, ruleStack);
      ruleStack = res.ruleStack;
      for (const tok of res.tokens) {
        scopes.push(...tok.scopes);
      }
    }

    assert.ok(scopes.includes('entity.name.tag.attribute.veyll'));
    assert.ok(scopes.includes('comment.block.veyll'));
    assert.ok(scopes.includes('storage.modifier.attribute.veyll'));
    assert.ok(scopes.includes('support.type.primitive.veyll'));
    assert.ok(scopes.includes('constant.numeric.hex.veyll'));
    assert.ok(scopes.includes('constant.numeric.float.veyll'));
  });
});
