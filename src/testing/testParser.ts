import { stripAnsi } from '../tasks/diagnostics.js';

export interface DiscoveredTestBlock {
  name: string;
  line: number;
  startChar: number;
  endChar: number;
}

export interface ParsedTestCaseResult {
  name: string;
  passed: boolean;
  message?: string;
}

export interface ParsedVeylTestRun {
  passed: number;
  failed: number;
  cases: ParsedTestCaseResult[];
}

export interface ParsedVeylAudit {
  passed: boolean;
  checks: Array<{ name: string; status: string; details?: string }>;
}

export function discoverVeyllTestBlocks(text: string): DiscoveredTestBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: DiscoveredTestBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//')) {
      continue;
    }
    const m = line.match(/^\s*test\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s*\{/);
    if (!m) {
      continue;
    }
    const name = m[1] ?? m[2];
    const idx = line.indexOf(name);
    blocks.push({
      name,
      line: i,
      startChar: Math.max(0, idx),
      endChar: Math.max(0, idx) + name.length,
    });
  }
  return blocks;
}

export function parseVeylTestOutput(raw: string): ParsedVeylTestRun {
  const clean = stripAnsi(raw);
  const lines = clean.split(/\r?\n/);
  const cases: ParsedTestCaseResult[] = [];
  let passed = 0;
  let failed = 0;

  for (const line of lines) {
    const passMatch = line.match(/^\s*(?:●|✓|PASS)\s+(.+?)(?:\s+\(\d+.*\))?$/);
    if (passMatch) {
      passed++;
      cases.push({ name: passMatch[1].trim(), passed: true });
      continue;
    }
    const failMatch = line.match(/^\s*(?:✕|✗|FAIL)\s+(.+?)(?::\s*(.+))?$/);
    if (failMatch) {
      failed++;
      cases.push({
        name: failMatch[1].trim(),
        passed: false,
        message: failMatch[2]?.trim(),
      });
    }
  }

  return { passed, failed, cases };
}

export function parseVeylAuditJson(raw: string): ParsedVeylAudit | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as {
      passed?: boolean;
      healthy?: boolean;
      checks?: Array<{ name?: string; status?: string; details?: string; message?: string }>;
    };
    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }
    const checks = Array.isArray(parsed.checks)
      ? parsed.checks.map((c) => ({
          name: String(c.name ?? 'audit'),
          status: String(c.status ?? 'ok'),
          details: c.details ?? c.message,
        }))
      : [];
    const passed =
      typeof parsed.passed === 'boolean'
        ? parsed.passed
        : typeof parsed.healthy === 'boolean'
          ? parsed.healthy
          : checks.every((c) => c.status === 'ok' || c.status === 'pass');
    return { passed, checks };
  } catch {
    return undefined;
  }
}
