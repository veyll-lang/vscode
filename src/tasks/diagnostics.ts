export interface ParsedVeyllDiagnostic {
  severity: 'error' | 'warning';
  code?: string;
  message: string;
  file: string;
  line: number;
  column: number;
}

export const VEYLL_DIAGNOSTIC_LINE1 = /^(error|warning)(?:\[([A-Z0-9]+)\])?:\s*(.+)$/;
export const VEYLL_DIAGNOSTIC_LINE2 = /^\s*-->\s+(.+):(\d+):(\d+)\s*$/;

export function parseVeyllDiagnostics(output: string): ParsedVeyllDiagnostic[] {
  const lines = output.split(/\r?\n/);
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
