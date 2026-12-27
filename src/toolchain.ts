import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { stripAnsi } from './tasks/diagnostics.js';

const execFileAsync = promisify(execFile);

export type ToolSource = 'setting' | 'veyll_home' | 'path';
export type SmtBackend = 'auto' | 'z3' | 'cvc5' | 'builtin';
export type SmtTheory = 'standard' | 'bv64' | 'nra';

export interface ToolchainConfig {
  veylPath?: string;
  veylcPath?: string;
  veyltracePath?: string;
  loomPath?: string;
}

export interface DiscoveredTool {
  name: 'veyl' | 'veylc' | 'veyl-trace' | 'loom';
  path: string | undefined;
  version: string | undefined;
  available: boolean;
  source?: ToolSource;
}

export interface ToolchainDiscoveryResult {
  veyl: DiscoveredTool;
  veylc: DiscoveredTool;
  veylTrace: DiscoveredTool;
  loom: DiscoveredTool;
}

export interface DoctorCheckItem {
  name: string;
  path?: string;
  status: string;
  version?: string;
}

export interface DoctorReport {
  checks: DoctorCheckItem[];
  healthy: boolean;
  loom_version?: string;
}

export interface VeylDoctorReport {
  checks: DoctorCheckItem[];
  healthy: boolean;
  veyl_version?: string;
}

export interface CheckVerifyOptions {
  verify?: boolean;
  smtBackend?: SmtBackend;
  theory?: SmtTheory;
  cegar?: boolean;
  emitSmt2?: boolean;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export function candidateSearchDirs(
  envPath = process.env.PATH ?? '',
  homeDir = os.homedir(),
  platform: NodeJS.Platform = process.platform
): string[] {
  const sep = platform === 'win32' ? ';' : ':';
  const pathDirs = envPath
    .split(sep)
    .map((d) => d.trim())
    .filter(Boolean);

  const wellKnown = [
    path.join(homeDir, '.veyll', 'bin'),
    path.join(homeDir, '.veyl', 'bin'),
    path.join(homeDir, '.loom', 'bin'),
    path.join(homeDir, '.cargo', 'bin'),
  ];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const dir of [...wellKnown, ...pathDirs]) {
    const normalized = platform === 'win32' ? dir.toLowerCase() : dir;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(dir);
    }
  }
  return result;
}

export function findExecutableWithSource(
  names: string[],
  configuredPath?: string,
  searchDirs: string[] = candidateSearchDirs(),
  platform: NodeJS.Platform = process.platform,
  homeDir = os.homedir()
): { path: string; source: ToolSource } | undefined {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    if (fs.existsSync(trimmed)) {
      return { path: trimmed, source: 'setting' };
    }
    return undefined;
  }

  const veyllHomeDirs = new Set(
    [
      path.join(homeDir, '.veyll', 'bin'),
      path.join(homeDir, '.veyl', 'bin'),
      path.join(homeDir, '.loom', 'bin'),
    ].map((d) => (platform === 'win32' ? d.toLowerCase() : d))
  );

  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of searchDirs) {
    const normDir = platform === 'win32' ? dir.toLowerCase() : dir;
    const source: ToolSource = veyllHomeDirs.has(normDir) ? 'veyll_home' : 'path';
    for (const name of names) {
      for (const ext of exts) {
        const candidate = path.join(dir, name.endsWith(ext) ? name : `${name}${ext}`);
        try {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return { path: candidate, source };
          }
        } catch {
          // Ignore unreadable entries
        }
      }
    }
  }
  return undefined;
}

export function findExecutable(
  names: string[],
  configuredPath?: string,
  searchDirs: string[] = candidateSearchDirs(),
  platform: NodeJS.Platform = process.platform
): string | undefined {
  return findExecutableWithSource(names, configuredPath, searchDirs, platform)?.path;
}

export function parseVersionString(raw: string): string | undefined {
  const match = stripAnsi(raw).match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
  return match ? match[1] : undefined;
}

export function parseDoctorReport(rawJson: string): DoctorReport | undefined {
  try {
    const parsed = JSON.parse(rawJson) as Partial<DoctorReport>;
    if (typeof parsed.healthy !== 'boolean' || !Array.isArray(parsed.checks)) {
      return undefined;
    }
    return {
      healthy: parsed.healthy,
      loom_version: typeof parsed.loom_version === 'string' ? parsed.loom_version : undefined,
      checks: parsed.checks.map((c) => ({
        name: String(c.name ?? 'unknown'),
        path: typeof c.path === 'string' ? c.path : undefined,
        status: String(c.status ?? 'unknown'),
        version: typeof c.version === 'string' ? c.version : undefined,
      })),
    };
  } catch {
    return undefined;
  }
}

export function parseVeylDoctorReport(raw: string): VeylDoctorReport | undefined {
  const clean = stripAnsi(raw);
  try {
    const parsed = JSON.parse(clean) as Partial<VeylDoctorReport>;
    if (typeof parsed.healthy === 'boolean' && Array.isArray(parsed.checks)) {
      return {
        healthy: parsed.healthy,
        veyl_version: typeof parsed.veyl_version === 'string' ? parsed.veyl_version : undefined,
        checks: parsed.checks.map((c) => ({
          name: String(c.name ?? 'unknown'),
          path: typeof c.path === 'string' ? c.path : undefined,
          status: String(c.status ?? 'unknown'),
          version: typeof c.version === 'string' ? c.version : undefined,
        })),
      };
    }
  } catch {
    // Fallback to text parsing if older veyl binary does not emit JSON
  }

  const lines = clean.split(/\r?\n/);
  const checks: DoctorCheckItem[] = [];
  for (const line of lines) {
    const m = line.match(/[├└]─\s*([●▲✕])\s+([^\s]+)\s*(.*)$/);
    if (m) {
      checks.push({
        name: m[2].trim(),
        status: m[1] === '●' ? 'ok' : m[1] === '▲' ? 'warning' : 'error',
        version: m[3].trim() || undefined,
      });
    }
  }
  if (checks.length === 0) {
    return undefined;
  }
  return {
    checks,
    healthy: checks.every((c) => c.status === 'ok'),
    veyl_version: parseVersionString(raw),
  };
}

export function buildCheckVerifyArgs(filePath: string, options: CheckVerifyOptions = {}): string[] {
  const args: string[] = ['check'];
  if (options.emitSmt2) {
    args.push('--emit-smt2');
  } else if (options.verify !== false) {
    args.push('--verify');
  }
  if (options.smtBackend && options.smtBackend !== 'auto') {
    args.push('--smt', options.smtBackend);
  }
  if (options.theory && options.theory !== 'standard') {
    args.push('--theory', options.theory);
  }
  if (options.cegar && !options.emitSmt2) {
    args.push('--cegar');
  }
  args.push(filePath);
  return args;
}

export async function runCli(
  binary: string,
  args: string[],
  cwd?: string,
  timeoutMs = 30_000
): Promise<ExecResult> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    return { stdout: stdout ?? '', stderr: stderr ?? '', exitCode: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; code?: number | string };
    return {
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? (err instanceof Error ? err.message : String(err)),
      exitCode: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

export async function probeToolVersion(binaryPath: string | undefined): Promise<string | undefined> {
  if (!binaryPath) {
    return undefined;
  }
  const res = await runCli(binaryPath, ['--version'], undefined, 5_000);
  if (res.exitCode !== 0 && !res.stdout) {
    return undefined;
  }
  return parseVersionString(`${res.stdout}\n${res.stderr}`);
}

export async function discoverToolchain(config: ToolchainConfig = {}): Promise<ToolchainDiscoveryResult> {
  const dirs = candidateSearchDirs();
  const veylFound = findExecutableWithSource(['veyl'], config.veylPath, dirs);
  const veylcFound = findExecutableWithSource(['veylc'], config.veylcPath, dirs);
  const veylTraceFound = findExecutableWithSource(
    ['veyl-trace', 'veyltrace', 'veyl-trace-dap'],
    config.veyltracePath,
    dirs
  );
  const loomFound = findExecutableWithSource(['loom'], config.loomPath, dirs);

  const [veylVer, veylcVer, veylTraceVer, loomVer] = await Promise.all([
    probeToolVersion(veylFound?.path),
    probeToolVersion(veylcFound?.path),
    probeToolVersion(veylTraceFound?.path),
    probeToolVersion(loomFound?.path),
  ]);

  return {
    veyl: {
      name: 'veyl',
      path: veylFound?.path,
      version: veylVer,
      available: Boolean(veylFound),
      source: veylFound?.source,
    },
    veylc: {
      name: 'veylc',
      path: veylcFound?.path,
      version: veylcVer,
      available: Boolean(veylcFound),
      source: veylcFound?.source,
    },
    veylTrace: {
      name: 'veyl-trace',
      path: veylTraceFound?.path,
      version: veylTraceVer,
      available: Boolean(veylTraceFound),
      source: veylTraceFound?.source,
    },
    loom: {
      name: 'loom',
      path: loomFound?.path,
      version: loomVer,
      available: Boolean(loomFound),
      source: loomFound?.source,
    },
  };
}

export async function runLoomDoctor(
  loomPath: string,
  manifestDir?: string
): Promise<DoctorReport | undefined> {
  const args = ['doctor', '--json'];
  if (manifestDir) {
    args.push('--manifest-dir', manifestDir);
  }
  const res = await runCli(loomPath, args, manifestDir, 10_000);
  return parseDoctorReport(res.stdout);
}

export async function runVeylDoctor(veylPath: string): Promise<VeylDoctorReport | undefined> {
  const res = await runCli(veylPath, ['doctor', '--json'], undefined, 10_000);
  return parseVeylDoctorReport(res.stdout || res.stderr);
}

export function buildLspArgs(extraArgs: string[] = []): string[] {
  return ['lsp', ...extraArgs.filter((arg) => arg !== '--stdio')];
}
