import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildDiffArgs,
  buildExplainArgs,
  buildExportArgs,
  buildIndexArgs,
  buildInspectArgs,
  isTraceFile,
  parseTraceDiffJson,
  parseTraceInspectJson,
  parseTraceVerifyJson,
  resolveDapExecutableArgs,
} from '../../src/debug/traceParser.js';
import { discoverToolchain, runCli } from '../../src/toolchain.js';

describe('Veyll Trace & DAP Helpers', () => {
  it('resolves DAP stdio arguments for veyl-trace vs veyl-trace-dap', () => {
    assert.deepEqual(resolveDapExecutableArgs('C:\\bin\\veyl-trace.exe'), ['dap', '--stdio']);
    assert.deepEqual(resolveDapExecutableArgs('/usr/local/bin/veyl-trace-dap'), ['--stdio']);
  });

  it('parses veyl-trace inspect --json output (including ANSI)', () => {
    const sample =
      '\x1B[36m' +
      JSON.stringify({
        active_tick: 2,
        active_timeline: 1,
        source_file: 'main.vyl',
        snapshot: {
          tick: 2,
          root_hash: '0x' + 'a'.repeat(64),
          values: { State: { Int: 42 } },
        },
        timelines: [
          {
            id: 1,
            max_tick: 2,
            final_hash: '0x' + 'a'.repeat(64),
            has_snapshots: true,
            status: 'Active',
          },
        ],
        verification: { valid: true },
      }) +
      '\x1B[0m';

    const parsed = parseTraceInspectJson(sample);
    assert.ok(parsed);
    assert.equal(parsed.activeTimeline, 1);
    assert.equal(parsed.activeTick, 2);
    assert.equal(parsed.verified, true);
    assert.equal(parsed.timelines[0].maxTick, 2);
    assert.deepEqual(parsed.snapshotValues, { State: { Int: 42 } });
  });

  it('parses veyl-trace verify --json output', () => {
    const parsed = parseTraceVerifyJson(
      JSON.stringify({
        valid: true,
        schema_version: '1.0.0',
        total_ticks: 3,
        verified_ticks: 3,
        mismatches: [],
      })
    );
    assert.ok(parsed);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.verifiedTicks, 3);
    assert.equal(parsed.mismatches, 0);
    assert.equal(parseTraceVerifyJson('invalid'), undefined);
  });

  it('builds explain and export CLI arguments', () => {
    assert.deepEqual(
      buildExplainArgs('out.vyltrace', {
        timeline: 2,
        tick: 5,
        predicate: 'Balance',
        whatIf: 'Balance=100@0',
        constraint: 'Balance >= 0',
      }),
      [
        'explain',
        '--json',
        '--timeline',
        '2',
        '--tick',
        '5',
        '--predicate',
        'Balance',
        '--what-if',
        'Balance=100@0',
        '--constraint',
        'Balance >= 0',
        'out.vyltrace',
      ]
    );
    assert.deepEqual(buildExportArgs('out.vyltrace', 'mermaid', 'graph.mmd'), [
      'export',
      '--format',
      'mermaid',
      '--out',
      'graph.mmd',
      'out.vyltrace',
    ]);
  });

  it('records, verifies, inspects, and exports a live .vyltrace bundle when installed', async function () {
    this.timeout(10_000);
    const tc = await discoverToolchain();
    if (!tc.veyl.path || !tc.veylTrace.path) {
      this.skip();
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyll-trace-test-'));
    try {
      const sampleFile = path.resolve('test/fixtures/sample-pkg/src/main.vyl');
      const tracePath = path.join(tmpDir, 'out.vyltrace');

      const runRes = await runCli(tc.veyl.path, ['run', '--save-trace', tracePath, sampleFile]);
      assert.equal(runRes.exitCode, 0, runRes.stderr);
      assert.ok(fs.existsSync(tracePath));

      const verifyRes = await runCli(tc.veylTrace.path, ['verify', '--json', tracePath]);
      assert.equal(verifyRes.exitCode, 0, verifyRes.stderr);
      const verified = parseTraceVerifyJson(verifyRes.stdout);
      assert.ok(verified);
      assert.equal(verified.valid, true);

      const inspectRes = await runCli(tc.veylTrace.path, ['inspect', '--json', tracePath]);
      assert.equal(inspectRes.exitCode, 0, inspectRes.stderr);
      const inspected = parseTraceInspectJson(inspectRes.stdout);
      assert.ok(inspected);
      assert.equal(inspected.verified, true);

      const exportRes = await runCli(
        tc.veylTrace.path,
        buildExportArgs(tracePath, 'mermaid')
      );
      assert.equal(exportRes.exitCode, 0, exportRes.stderr);
      assert.ok(exportRes.stdout.trim().length > 0);

      const indexRes = await runCli(tc.veylTrace.path, buildIndexArgs(tracePath));
      assert.equal(indexRes.exitCode, 0, indexRes.stderr);
      assert.ok(fs.existsSync(`${tracePath}.idx`));

      const indexedInspect = await runCli(
        tc.veylTrace.path,
        buildInspectArgs(tracePath, { indexed: true })
      );
      assert.equal(indexedInspect.exitCode, 0, indexedInspect.stderr);
      assert.ok(parseTraceInspectJson(indexedInspect.stdout)?.verified);

      const diffRes = await runCli(
        tc.veylTrace.path,
        buildDiffArgs(tracePath, { rightFile: tracePath, json: true })
      );
      assert.equal(diffRes.exitCode, 0, diffRes.stderr);
      const parsedDiff = parseTraceDiffJson(diffRes.stdout);
      assert.ok(parsedDiff);
      assert.equal(parsedDiff.identical, true);

      const whatIfRes = await runCli(
        tc.veylTrace.path,
        buildExplainArgs(tracePath, { whatIf: 'State=5@0', constraint: 'State >= 0' })
      );
      assert.equal(whatIfRes.exitCode, 0, whatIfRes.stderr);
      assert.ok(whatIfRes.stdout.trim().length > 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('builds diff, index, and indexed inspect CLI arguments', () => {
    assert.deepEqual(
      buildDiffArgs('a.vyltrace', {
        rightFile: 'b.vyltrace',
        structural: true,
        allTicks: true,
        unified: true,
      }),
      ['diff', '--structural', '--all-ticks', '--unified', 'a.vyltrace', 'b.vyltrace']
    );
    assert.deepEqual(buildDiffArgs('a.vyltrace', { timelines: [1, 2], json: true }), [
      'diff',
      '--json',
      '--timelines',
      '1,2',
      'a.vyltrace',
    ]);
    assert.deepEqual(buildIndexArgs('a.vyltrace', 'a.idx'), ['index', '--json', '--out', 'a.idx', 'a.vyltrace']);
    assert.deepEqual(buildInspectArgs('a.vyltrace', { indexed: true, verifyHash: true }), [
      'inspect',
      '--json',
      '--indexed',
      '--verify-hash',
      'a.vyltrace',
    ]);
  });

  it('recognizes .vyltrace / .vyltrace.zst and parses deltas, pruned, and converged arrays', () => {
    assert.equal(isTraceFile('out.vyltrace'), true);
    assert.equal(isTraceFile('archive.VYLTRACE.ZST'), true);
    assert.equal(isTraceFile('main.vyl'), false);

    const parsed = parseTraceInspectJson(
      JSON.stringify({
        active_tick: 1,
        active_timeline: 1,
        deltas: [{ state: 'Balance', before: { Int: 10 }, after: { Int: 20 } }],
        converged: [2],
        pruned: [3],
      })
    );
    assert.ok(parsed);
    assert.equal(parsed.deltas.length, 1);
    assert.equal(parsed.deltas[0].state, 'Balance');
    assert.deepEqual(parsed.converged, [2]);
    assert.deepEqual(parsed.pruned, [3]);
  });
});
