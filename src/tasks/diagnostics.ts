export interface ParsedVeyllDiagnostic {
  severity: 'error' | 'warning';
  code?: string;
  message: string;
  file: string;
  line: number;
  column: number;
}

export interface ManifestValidationIssue {
  severity: 'error' | 'warning';
  message: string;
  line: number;
  length: number;
}

export const VEYLL_DIAGNOSTIC_LINE1 = /^(error|warning)(?:\[([A-Z0-9]+)\])?:\s*(.+)$/;
export const VEYLL_DIAGNOSTIC_LINE2 = /^\s*-->\s+(.+):(\d+):(\d+)\s*$/;

// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\x1B\[[0-9;]*[A-Za-z]/g;

export function stripAnsi(input: string): string {
  return input.replace(ANSI_ESCAPE_RE, '');
}

export function parseVeyllDiagnostics(output: string): ParsedVeyllDiagnostic[] {
  const lines = stripAnsi(output).split(/\r?\n/);
  const results: ParsedVeyllDiagnostic[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const m1 = lines[i].match(VEYLL_DIAGNOSTIC_LINE1);
    if (!m1) {
      continue;
    }
    const m2 = lines[i + 1].match(VEYLL_DIAGNOSTIC_LINE2);
    if (!m2) {
      continue;
    }
    results.push({
      severity: m1[1] as 'error' | 'warning',
      code: m1[2] || undefined,
      message: m1[3].trim(),
      file: m2[1].trim(),
      line: Number.parseInt(m2[2], 10),
      column: Number.parseInt(m2[3], 10),
    });
  }
  return results;
}

export function validateVeylTomlText(text: string): ManifestValidationIssue[] {
  const issues: ManifestValidationIssue[] = [];
  const lines = text.split(/\r?\n/);

  const findLine = (re: RegExp): { line: number; text: string } | undefined => {
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        return { line: i, text: lines[i] };
      }
    }
    return undefined;
  };

  if (!findLine(/^\s*\[package\]\s*$/)) {
    issues.push({
      severity: 'error',
      message: 'Missing required [package] table in veyl.toml.',
      line: 0,
      length: 1,
    });
    return issues;
  }

  for (const key of ['name', 'version', 'edition', 'class']) {
    if (!findLine(new RegExp(`^\\s*${key}\\s*=`))) {
      issues.push({
        severity: 'warning',
        message: `Missing required [package] field '${key}'.`,
        line: 0,
        length: 1,
      });
    }
  }

  const classLine = findLine(/^\s*class\s*=\s*"([^"]*)"/);
  if (classLine) {
    const m = classLine.text.match(/^\s*class\s*=\s*"([^"]*)"/);
    if (m && !['knot', 'strand', 'weave'].includes(m[1])) {
      issues.push({
        severity: 'error',
        message: `Invalid Loom package class '${m[1]}'. Expected "knot", "strand", or "weave".`,
        line: classLine.line,
        length: classLine.text.length,
      });
    }
  }

  const editionLine = findLine(/^\s*edition\s*=\s*"([^"]*)"/);
  if (editionLine) {
    const m = editionLine.text.match(/^\s*edition\s*=\s*"([^"]*)"/);
    if (m && m[1] !== '2026') {
      issues.push({
        severity: 'warning',
        message: `Unsupported Veyll edition '${m[1]}'. Expected "2026".`,
        line: editionLine.line,
        length: editionLine.text.length,
      });
    }
  }

  const versionLine = findLine(/^\s*version\s*=\s*"([^"]*)"/);
  if (versionLine) {
    const m = versionLine.text.match(/^\s*version\s*=\s*"([^"]*)"/);
    if (m && !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(m[1])) {
      issues.push({
        severity: 'error',
        message: `Invalid SemVer version '${m[1]}'.`,
        line: versionLine.line,
        length: versionLine.text.length,
      });
    }
  }

  return issues;
}

export function validateVeylLockText(text: string): ManifestValidationIssue[] {
  const issues: ManifestValidationIssue[] = [];
  const lines = text.split(/\r?\n/);

  if (!/^\s*version\s*=\s*1\b/m.test(text)) {
    issues.push({
      severity: 'error',
      message: 'Expected `version = 1` in veyl.lock.',
      line: 0,
      length: 1,
    });
  }
  if (!/^\s*root_package\s*=/m.test(text)) {
    issues.push({
      severity: 'warning',
      message: 'Missing `root_package` in veyl.lock.',
      line: 0,
      length: 1,
    });
  }

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*root_checksum\s*=\s*"([^"]*)"/);
    if (m && !/^0x[0-9a-fA-F]{64}$/.test(m[1])) {
      issues.push({
        severity: 'error',
        message:
          'Invalid `root_checksum` in veyl.lock (expected 64-hex-digit BLAKE3 digest prefixed with 0x).',
        line: i,
        length: lines[i].length,
      });
    }
  }

  return issues;
}
