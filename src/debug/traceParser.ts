import * as path from 'node:path';
import { stripAnsi } from '../tasks/diagnostics.js';

export type TraceExportFormat = 'dot' | 'mermaid' | 'ndjson' | 'csv' | 'markdown' | 'json-diff' | 'html';

export interface TraceTimelineSummary {
  id: number;
  maxTick: number;
  finalHash?: string;
  hasSnapshots: boolean;
  status: string;
}

export interface TraceDeltaItem {
  state: string;
  before: unknown;
  after: unknown;
}

export interface ParsedTraceSummary {
  sourceFile?: string;
  activeTimeline: number;
  activeTick: number;
  verified: boolean;
  snapshotTick: number;
  snapshotHash?: string;
  snapshotValues: Record<string, unknown>;
  deltas: TraceDeltaItem[];
  converged: number[];
  pruned: number[];
  timelines: TraceTimelineSummary[];
}

export interface ParsedTraceVerify {
  valid: boolean;
  schemaVersion?: string;
  totalTicks?: number;
  verifiedTicks?: number;
  mismatches: number;
}

export interface ExplainOptions {
  timeline?: number;
  tick?: number;
  predicate?: string;
  whatIf?: string;
  constraint?: string;
}

export interface InspectOptions {
  timeline?: number;
  tick?: number;
  indexed?: boolean;
  verifyHash?: boolean;
}

export interface DiffOptions {
  rightFile?: string;
  timelines?: [number, number];
  structural?: boolean;
  allTicks?: boolean;
  unified?: boolean;
  json?: boolean;
}

export interface ParsedTraceDiff {
  identical: boolean;
  divergenceCount: number;
  raw: Record<string, unknown>;
}

export function isTraceFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith('.vyltrace') || lower.endsWith('.vyltrace.zst');
}

export function resolveDapExecutableArgs(binaryPath: string): string[] {
  const base = path.basename(binaryPath).toLowerCase();
  return base.includes('dap') ? ['--stdio'] : ['dap', '--stdio'];
}

export function parseTraceInspectJson(raw: string): ParsedTraceSummary | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as {
      active_tick?: number;
      active_timeline?: number;
      source_file?: string;
      converged?: number[];
      pruned?: number[];
      deltas?: Array<{ state?: string; before?: unknown; after?: unknown }>;
      snapshot?: {
        tick?: number;
        root_hash?: string;
        values?: Record<string, unknown>;
      };
      timelines?: Array<{
        id: number;
        max_tick: number;
        final_hash?: string;
        has_snapshots?: boolean;
        status?: string;
      }>;
      verification?: {
        valid?: boolean;
      };
    };

    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }

    const activeTimeline = typeof parsed.active_timeline === 'number' ? parsed.active_timeline : 1;
    const activeTick = typeof parsed.active_tick === 'number' ? parsed.active_tick : 0;
    const timelines: TraceTimelineSummary[] = (
      parsed.timelines ?? [{ id: activeTimeline, max_tick: activeTick }]
    ).map((tl) => ({
      id: tl.id,
      maxTick: typeof tl.max_tick === 'number' ? tl.max_tick : 0,
      finalHash: tl.final_hash,
      hasSnapshots: Boolean(tl.has_snapshots),
      status: tl.status ?? 'Active',
    }));

    return {
      sourceFile: parsed.source_file,
      activeTimeline,
      activeTick,
      verified: parsed.verification?.valid ?? true,
      snapshotTick: parsed.snapshot?.tick ?? activeTick,
      snapshotHash: parsed.snapshot?.root_hash,
      snapshotValues: parsed.snapshot?.values ?? {},
      deltas: Array.isArray(parsed.deltas)
        ? parsed.deltas.map((d) => ({
            state: String(d.state ?? 'unknown'),
            before: d.before ?? null,
            after: d.after ?? null,
          }))
        : [],
      converged: Array.isArray(parsed.converged) ? parsed.converged : [],
      pruned: Array.isArray(parsed.pruned) ? parsed.pruned : [],
      timelines,
    };
  } catch {
    return undefined;
  }
}

export function parseTraceVerifyJson(raw: string): ParsedTraceVerify | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as {
      valid?: boolean;
      schema_version?: string;
      total_ticks?: number;
      verified_ticks?: number;
      mismatches?: unknown[];
    };
    if (typeof parsed.valid !== 'boolean') {
      return undefined;
    }
    return {
      valid: parsed.valid,
      schemaVersion: parsed.schema_version,
      totalTicks: parsed.total_ticks,
      verifiedTicks: parsed.verified_ticks,
      mismatches: Array.isArray(parsed.mismatches) ? parsed.mismatches.length : 0,
    };
  } catch {
    return undefined;
  }
}

export function buildExplainArgs(traceFile: string, options: ExplainOptions = {}): string[] {
  const args = ['explain', '--json'];
  if (typeof options.timeline === 'number') {
    args.push('--timeline', String(options.timeline));
  }
  if (typeof options.tick === 'number') {
    args.push('--tick', String(options.tick));
  }
  if (options.predicate) {
    args.push('--predicate', options.predicate);
  }
  if (options.whatIf) {
    args.push('--what-if', options.whatIf);
  }
  if (options.constraint) {
    args.push('--constraint', options.constraint);
  }
  args.push(traceFile);
  return args;
}

export function buildExportArgs(
  traceFile: string,
  format: TraceExportFormat,
  outFile?: string
): string[] {
  const args = ['export', '--format', format];
  if (outFile) {
    args.push('--out', outFile);
  }
  args.push(traceFile);
  return args;
}

export function buildInspectArgs(traceFile: string, options: InspectOptions = {}): string[] {
  const args = ['inspect', '--json'];
  if (typeof options.timeline === 'number') {
    args.push('--timeline', String(options.timeline));
  }
  if (typeof options.tick === 'number') {
    args.push('--tick', String(options.tick));
  }
  if (options.indexed) {
    args.push('--indexed');
  }
  if (options.verifyHash) {
    args.push('--verify-hash');
  }
  args.push(traceFile);
  return args;
}

export function buildIndexArgs(traceFile: string, outFile?: string): string[] {
  const args = ['index', '--json'];
  if (outFile) {
    args.push('--out', outFile);
  }
  args.push(traceFile);
  return args;
}

export function buildDiffArgs(leftFile: string, options: DiffOptions = {}): string[] {
  const args = ['diff'];
  if (options.json) {
    args.push('--json');
  }
  if (options.timelines) {
    args.push('--timelines', `${options.timelines[0]},${options.timelines[1]}`);
  }
  if (options.structural) {
    args.push('--structural');
  }
  if (options.allTicks) {
    args.push('--all-ticks');
  }
  if (options.unified) {
    args.push('--unified');
  }
  args.push(leftFile);
  if (options.rightFile) {
    args.push(options.rightFile);
  }
  return args;
}

export function parseTraceDiffJson(raw: string): ParsedTraceDiff | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }
    const divergences = Array.isArray(parsed.divergences)
      ? parsed.divergences.length
      : Array.isArray(parsed.diffs)
        ? parsed.diffs.length
        : 0;
    const identical =
      typeof parsed.identical === 'boolean' ? parsed.identical : divergences === 0;
    return {
      identical,
      divergenceCount: divergences,
      raw: parsed,
    };
  } catch {
    return undefined;
  }
}
