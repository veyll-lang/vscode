import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import {
  candidateSearchDirs,
  parseDoctorReport,
  parseVersionString,
} from '../../src/toolchain.js';
import { parseVeyllDiagnostics } from '../../src/tasks/diagnostics.js';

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

  it('parses multi-line veyl check diagnostics matching $veyll problemMatcher', () => {
    const output = [
      "error: Expected '('",
      '  --> C:\\tmp\\bad.vyl:1:8',
      '    1 | state x: Int = 1',
      '      |        ^',
      'warning[W012]: Unused constraint',
      '  --> C:\\tmp\\bad.vyl:4:1',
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
      file: 'C:\\tmp\\bad.vyl',
      line: 4,
      column: 1,
    });
  });
});
