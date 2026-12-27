import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import {
  buildCheckVerifyArgs,
  buildLspArgs,
  candidateSearchDirs,
  discoverToolchain,
  parseDoctorReport,
  parseVersionString,
  parseVeylDoctorReport,
  runCli,
} from '../../src/toolchain.js';
import {
  parseVeyllDiagnostics,
  stripAnsi,
  validateVeylLockText,
  validateVeylTomlText,
} from '../../src/tasks/diagnostics.js';

describe('Toolchain & Diagnostics Helpers', () => {
  it('parses semantic versions from CLI output', () => {
    assert.equal(parseVersionString('veyl 1.0.1'), '1.0.1');
    assert.equal(parseVersionString('veyl-trace 1.0.0\n'), '1.0.0');
    assert.equal(parseVersionString('loom 1.0.0-rc.1'), '1.0.0-rc.1');
    assert.equal(parseVersionString('no version here'), undefined);
  });

  it('includes ~/.veyll/bin before PATH in candidateSearchDirs', () => {
    const dirs = candidateSearchDirs('/usr/bin:/usr/local/bin', '/home/dev', 'linux');
    assert.equal(dirs[0], path.join('/home/dev', '.veyll', 'bin'));
    assert.ok(dirs.includes('/usr/bin'));
  });

  it('parses loom doctor --json output', () => {
    const sample = JSON.stringify({
      checks: [
        { name: 'loom', path: 'C:\\Users\\dev\\.veyll\\bin\\loom.exe', status: 'ok', version: '1.0.0' },
        { name: 'veyl', path: 'C:\\Users\\dev\\.veyll\\bin\\veyl.exe', status: 'ok', version: 'veyl 1.0.1' },
      ],
      healthy: true,
      loom_version: '1.0.0',
    });

    const parsed = parseDoctorReport(sample);
    assert.ok(parsed);
    assert.equal(parsed.healthy, true);
    assert.equal(parsed.checks.length, 2);
    assert.equal(parsed.checks[0].name, 'loom');
  });

  it('parses veyl doctor --json output and rejects garbage', () => {
    const sample = JSON.stringify({
      checks: [
        { name: 'veyl', path: 'C:\\Users\\dev\\.veyll\\bin\\veyl.exe', status: 'ok', version: '1.0.1' },
        { name: 'veylc', path: 'C:\\Users\\dev\\.veyll\\bin\\veylc.exe', status: 'ok', version: 'veylc 1.0.1' },
      ],
      healthy: true,
      veyl_version: '1.0.1',
    });

    const parsed = parseVeylDoctorReport(sample);
    assert.ok(parsed);
    assert.equal(parsed.healthy, true);
    assert.equal(parsed.veyl_version, '1.0.1');
    assert.equal(parseVeylDoctorReport('not json or tree'), undefined);
  });

  it('builds check/verify/emit-smt2 CLI argument lists', () => {
    assert.deepEqual(buildCheckVerifyArgs('main.vyl'), ['check', '--verify', 'main.vyl']);
    assert.deepEqual(
      buildCheckVerifyArgs('main.vyl', {
        verify: true,
        smtBackend: 'z3',
        theory: 'bv64',
        cegar: true,
      }),
      ['check', '--verify', '--smt', 'z3', '--theory', 'bv64', '--cegar', 'main.vyl']
    );
    assert.deepEqual(
      buildCheckVerifyArgs('main.vyl', {
        emitSmt2: true,
        theory: 'nra',
        cegar: true,
      }),
      ['check', '--emit-smt2', '--theory', 'nra', 'main.vyl']
    );
  });

  it('parses multi-line veyl check diagnostics matching $veyll problemMatcher', () => {
    const output = [
      "error: Expected '('",
      '  --> C:\\tmp\\bad.vyl:1:8',
      '    1 | state x: Int = 1',
      '      |        ^',
      'warning[W012]: Unused constraint',
      '  --> /tmp/sample.vyl:4:1',
    ].join('\n');

    const diags = parseVeyllDiagnostics(output);
    assert.equal(diags.length, 2);
    assert.deepEqual(diags[0], {
      severity: 'error',
      code: undefined,
      message: "Expected '('",
      file: 'C:\\tmp\\bad.vyl',
      line: 1,
      column: 8,
    });
    assert.deepEqual(diags[1], {
      severity: 'warning',
      code: 'W012',
      message: 'Unused constraint',
      file: '/tmp/sample.vyl',
      line: 4,
      column: 1,
    });
  });

  it('discovers local veyl & loom binaries and runs live CLI smoke checks when installed', async function () {
    this.timeout(10_000);
    const tc = await discoverToolchain();
    if (!tc.veyl.path) {
      this.skip();
      return;
    }

    assert.ok(tc.veyl.version, 'Expected veyl --version to resolve');
    const explainRes = await runCli(tc.veyl.path, ['explain', 'E001']);
    assert.equal(explainRes.exitCode, 0);
    assert.ok(explainRes.stdout.includes('E001'));

    const sampleFile = path.resolve('test/fixtures/sample-pkg/src/main.vyl');
    const checkRes = await runCli(tc.veyl.path, ['check', '--verify', sampleFile]);
    assert.equal(checkRes.exitCode, 0);
  });

  it('strips ANSI codes and parses paths with spaces in diagnostics', () => {
    const colored = [
      '\x1B[31merror[E003]\x1B[0m: Constraint violated',
      '  --> C:\\Users\\Dev User\\my project\\main.vyl:12:4',
    ].join('\n');

    assert.equal(stripAnsi('\x1B[32mok\x1B[0m'), 'ok');
    const diags = parseVeyllDiagnostics(colored);
    assert.equal(diags.length, 1);
    assert.deepEqual(diags[0], {
      severity: 'error',
      code: 'E003',
      message: 'Constraint violated',
      file: 'C:\\Users\\Dev User\\my project\\main.vyl',
      line: 12,
      column: 4,
    });
  });

  it('validates veyl.toml and veyl.lock text accurately', () => {
    const validToml = '[package]\nname = "demo"\nversion = "0.1.0"\nedition = "2026"\nclass = "knot"\n';
    assert.equal(validateVeylTomlText(validToml).length, 0);

    const badToml = '[package]\nname = "demo"\nversion = "bad"\nedition = "2025"\nclass = "rope"\n';
    const tomlIssues = validateVeylTomlText(badToml);
    assert.equal(tomlIssues.length, 3);

    const badLock = 'version = 2\nroot_checksum = "0x1234"\n';
    const lockIssues = validateVeylLockText(badLock);
    assert.equal(lockIssues.length, 3);
  });

  it('sanitizes ANSI output in version and doctor text fallback parsers', () => {
    assert.equal(parseVersionString('\x1B[36mveyl 1.0.1\x1B[0m'), '1.0.1');

    const textDoctor = [
      '  VEYLL 1.0.1 · toolchain installation check',
      '  ├─ \x1B[32m●\x1B[0m veyl        1.0.1',
      '  └─ \x1B[31m✕\x1B[0m veyl-trace  missing',
    ].join('\n');
    const parsed = parseVeylDoctorReport(textDoctor);
    assert.ok(parsed);
    assert.equal(parsed.healthy, false);
    assert.equal(parsed.veyl_version, '1.0.1');
    assert.equal(parsed.checks.length, 2);
    assert.equal(parsed.checks[0].status, 'ok');
    assert.equal(parsed.checks[1].status, 'error');
  });

  it('builds LSP args without duplicating --stdio', () => {
    assert.deepEqual(buildLspArgs([]), ['lsp']);
    assert.deepEqual(buildLspArgs(['--stdio', '--log-level=debug']), ['lsp', '--log-level=debug']);
  });
});
