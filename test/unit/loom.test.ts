import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  buildAuditArgs,
  buildSbomArgs,
  extractConstraintsFromSource,
  parseLoomAuditJson,
  parseLoomCompatJson,
  parseLoomTreeJson,
  parseLoomVerifyJson,
  parseVeylTomlMetadata,
} from '../../src/loom/parser.js';
import { discoverToolchain, runCli } from '../../src/toolchain.js';

describe('Loom Parsers & CLI Integration', () => {
  it('parses loom tree --format json and detects diamond dependencies', () => {
    const json = JSON.stringify({
      root_package: 'app@0.1.0',
      root_checksum: '0x' + 'a'.repeat(64),
      packages: {
        'core@1.0.0': {
          version: '1.0.0',
          class: 'knot',
          checksum: '0x' + 'b'.repeat(64),
          dependencies: [],
        },
        'core@1.1.0': {
          version: '1.1.0',
          class: 'knot',
          checksum: '0x' + 'c'.repeat(64),
          dependencies: [],
        },
        'helper@0.2.0': {
          version: '0.2.0',
          class: 'strand',
          dependencies: ['core@1.0.0'],
        },
      },
    });

    const parsed = parseLoomTreeJson(json);
    assert.ok(parsed);
    assert.equal(parsed.rootPackage, 'app@0.1.0');
    assert.equal(parsed.packages.length, 3);
    assert.deepEqual(parsed.diamonds, ['core']);
    assert.equal(parsed.packages[0].isDiamond, true);
    assert.equal(parsed.packages[2].isDiamond, false);
  });

  it('parses veyl.toml package metadata, dependencies, and constraints', () => {
    const raw = [
      '[package]',
      'name = "ledger"',
      'version = "0.2.0"',
      'edition = "2026"',
      'class = "strand"',
      '',
      '[dependencies]',
      'math_knot = "^1.0.0"',
      '',
      '[constraints]',
      'NonNeg = "forall t: Balance(t) >= 0"',
      '',
      '[required_constraints]',
      'Monotonic = "forall t: Seq(t) >= Seq(t-1)"',
    ].join('\n');

    const meta = parseVeylTomlMetadata(raw);
    assert.equal(meta.name, 'ledger');
    assert.equal(meta.version, '0.2.0');
    assert.equal(meta.edition, '2026');
    assert.equal(meta.pkgClass, 'strand');
    assert.equal(meta.dependencies.length, 1);
    assert.equal(meta.dependencies[0].name, 'math_knot');
    assert.equal(meta.constraints.length, 1);
    assert.equal(meta.constraints[0].name, 'NonNeg');
    assert.equal(meta.requiredConstraints.length, 1);
    assert.equal(meta.requiredConstraints[0].name, 'Monotonic');
  });

  it('extracts pub/private constraints and invariants with line numbers', () => {
    const src = [
      'state Balance(t) : Int = 0',
      'pub constraint NonNeg {',
      '  forall t: Balance(t) >= 0',
      '}',
      'invariant Conservation {',
      '  forall t: Balance(t) == Balance(t-1)',
      '}',
    ].join('\n');

    const extracted = extractConstraintsFromSource(src);
    assert.equal(extracted.length, 2);
    assert.deepEqual(extracted[0], {
      isPub: true,
      kind: 'constraint',
      name: 'NonNeg',
      line: 1,
      lineLength: 23,
    });
    assert.deepEqual(extracted[1], {
      isPub: false,
      kind: 'invariant',
      name: 'Conservation',
      line: 4,
      lineLength: 24,
    });
  });

  it('parses loom verify --proofs --json output', () => {
    const parsed = parseLoomVerifyJson(
      JSON.stringify({
        root_checksum: '0x' + 'f'.repeat(64),
        status: 'verified',
        verified_packages: 2,
      })
    );
    assert.ok(parsed);
    assert.equal(parsed.verified, true);
    assert.equal(parsed.verifiedPackages, 2);
    assert.equal(parseLoomVerifyJson('bad'), undefined);
  });

  it('runs live loom doctor, lock, tree, and verify against a temp package when installed', async function () {
    this.timeout(10_000);
    const tc = await discoverToolchain();
    if (!tc.loom.path) {
      this.skip();
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyll-loom-test-'));
    try {
      const initRes = await runCli(
        tc.loom.path,
        ['init', '--manifest-dir', tmpDir, '--name', 'test_weave', '--class', 'weave'],
        tmpDir,
        15_000
      );
      assert.equal(initRes.exitCode, 0, initRes.stderr);

      const lockRes = await runCli(
        tc.loom.path,
        ['--manifest-dir', tmpDir, 'lock', '--json'],
        tmpDir,
        15_000
      );
      assert.equal(lockRes.exitCode, 0, lockRes.stderr);

      const treeRes = await runCli(
        tc.loom.path,
        ['--manifest-dir', tmpDir, 'tree', '--format', 'json'],
        tmpDir,
        15_000
      );
      assert.equal(treeRes.exitCode, 0, treeRes.stderr);
      const tree = parseLoomTreeJson(treeRes.stdout);
      assert.ok(tree);
      assert.equal(tree.rootPackage, 'test_weave@0.1.0');

      const verifyRes = await runCli(
        tc.loom.path,
        ['--manifest-dir', tmpDir, 'verify', '--proofs', '--json'],
        tmpDir,
        15_000
      );
      assert.equal(verifyRes.exitCode, 0, verifyRes.stderr);
      const verified = parseLoomVerifyJson(verifyRes.stdout);
      assert.ok(verified);
      assert.equal(verified.verified, true);

      const auditRes = await runCli(
        tc.loom.path,
        buildAuditArgs(tmpDir, true),
        tmpDir,
        15_000
      );
      assert.equal(auditRes.exitCode, 0, auditRes.stderr);

      const sbomRes = await runCli(
        tc.loom.path,
        buildSbomArgs(tmpDir, 'cyclonedx'),
        tmpDir,
        15_000
      );
      assert.equal(sbomRes.exitCode, 0, sbomRes.stderr);
      assert.ok(sbomRes.stdout.includes('CycloneDX') || sbomRes.stdout.includes('bomFormat'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses workspace members, audit findings, and compat verdicts', () => {
    const wsToml = '[workspace]\nmembers = ["crates/knot", "crates/weave"]\n';
    const meta = parseVeylTomlMetadata(wsToml);
    assert.deepEqual(meta.workspaceMembers, ['crates/knot', 'crates/weave']);

    const multiWsToml = '[workspace]\nmembers = [\n  "packages/a",\n  "packages/b",\n]\n';
    assert.deepEqual(parseVeylTomlMetadata(multiWsToml).workspaceMembers, [
      'packages/a',
      'packages/b',
    ]);

    const audit = parseLoomAuditJson(
      JSON.stringify({
        advisories: [{ package: 'old_knot', severity: 'high', title: 'Unsound bound', id: 'VY-001' }],
      })
    );
    assert.ok(audit);
    assert.equal(audit.clean, false);
    assert.equal(audit.findings[0].advisoryId, 'VY-001');

    const preserving = parseLoomCompatJson(JSON.stringify({ compatibility: 'preserving' }));
    const strengthening = parseLoomCompatJson(JSON.stringify({ compatibility: 'strengthening' }));
    const breaking = parseLoomCompatJson(JSON.stringify({ compatibility: 'breaking' }));
    assert.equal(preserving?.marker, '●');
    assert.equal(strengthening?.marker, '▲');
    assert.equal(breaking?.marker, '✕');
  });

  it('handles scoped packages, inline TOML tables, trailing comments, and ANSI JSON', () => {
    const rawToml = [
      '[package]',
      'name = "@org/ledger" # inline comment',
      'version = "1.0.0"',
      'edition = "2026"',
      'class = "strand"',
      '',
      '[dependencies]',
      'local_knot = { path = "../knot", version = "^0.4.0" } # local dep',
    ].join('\n');

    const meta = parseVeylTomlMetadata(rawToml);
    assert.equal(meta.name, '@org/ledger');
    assert.equal(meta.dependencies[0].name, 'local_knot');
    assert.equal(meta.dependencies[0].spec, '^0.4.0');

    const ansiTree = '\x1B[32m' + JSON.stringify({ root_package: '@org/ledger@1.0.0', packages: {} }) + '\x1B[0m';
    const tree = parseLoomTreeJson(ansiTree);
    assert.ok(tree);
    assert.equal(tree.rootPackage, '@org/ledger@1.0.0');
  });
});
