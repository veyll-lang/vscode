import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  discoverVeyllTestBlocks,
  parseVeylAuditJson,
  parseVeylTestOutput,
} from '../../src/testing/testParser.js';
import { discoverToolchain, runCli } from '../../src/toolchain.js';

describe('Veyll TestController & Audit Helpers', () => {
  it('discovers quoted and unquoted test blocks with exact line numbers', () => {
    const src = [
      '// test "ignored" {',
      'test "balance_nonneg" {',
      '  assert true',
      '}',
      'test smoke_fast {',
      '}',
    ].join('\n');

    const blocks = discoverVeyllTestBlocks(src);
    assert.equal(blocks.length, 2);
    assert.deepEqual(blocks[0], { name: 'balance_nonneg', line: 1, startChar: 6, endChar: 20 });
    assert.deepEqual(blocks[1], { name: 'smoke_fast', line: 4, startChar: 5, endChar: 15 });
  });

  it('parses veyl test output with ANSI codes', () => {
    const out = [
      '\x1B[32m●\x1B[0m balance_nonneg (2ms)',
      '\x1B[31m✕\x1B[0m overflow_case: Expected State >= 0',
    ].join('\n');

    const parsed = parseVeylTestOutput(out);
    assert.equal(parsed.passed, 1);
    assert.equal(parsed.failed, 1);
    assert.equal(parsed.cases[1].message, 'Expected State >= 0');
  });

  it('parses veyl audit --json output', () => {
    const parsed = parseVeylAuditJson(
      JSON.stringify({
        passed: true,
        checks: [
          { name: 'wcag_21_aa', status: 'ok' },
          { name: 'determinism', status: 'ok' },
        ],
      })
    );
    assert.ok(parsed);
    assert.equal(parsed.passed, true);
    assert.equal(parsed.checks.length, 2);
  });

  it('runs live veyl bench, audit, and doc commands when installed', async function () {
    this.timeout(10_000);
    const tc = await discoverToolchain();
    if (!tc.veyl.path) {
      this.skip();
      return;
    }

    const sampleFile = path.resolve('test/fixtures/sample-pkg/src/main.vyl');
    const benchRes = await runCli(tc.veyl.path, ['bench', '--iterations', '1', sampleFile]);
    assert.equal(benchRes.exitCode, 0, benchRes.stderr);

    const auditRes = await runCli(
      tc.veyl.path,
      ['audit', '--json', path.resolve('test/fixtures/sample-pkg')]
    );
    assert.equal(auditRes.exitCode, 0, auditRes.stderr);

    const tmpDoc = path.join(os.tmpdir(), `veyll-doc-${Date.now()}.md`);
    try {
      const docRes = await runCli(tc.veyl.path, ['doc', '--format', 'md', '--out', tmpDoc, sampleFile]);
      assert.equal(docRes.exitCode, 0, docRes.stderr);
    } finally {
      fs.rmSync(tmpDoc, { force: true });
    }
  });
});
