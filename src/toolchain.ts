import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ToolchainConfig {
  veylPath?: string;
  veyltracePath?: string;
  loomPath?: string;
}

export interface DiscoveredTool {
  name: 'veyl' | 'veyl-trace' | 'loom';
  path: string | undefined;
  version: string | undefined;
  available: boolean;
}

export interface ToolchainDiscoveryResult {
  veyl: DiscoveredTool;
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

export function findExecutable(
  names: string[],
  configuredPath?: string,
  searchDirs: string[] = candidateSearchDirs(),
  platform: NodeJS.Platform = process.platform
): string | undefined {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    if (fs.existsSync(trimmed)) {
      return trimmed;
    }
    return undefined;
  }

  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of searchDirs) {
    for (const name of names) {
      for (const ext of exts) {
        const candidate = path.join(dir, name.endsWith(ext) ? name : `${name}${ext}`);
        try {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
          }
        } catch {
          // Ignore unreadable entries
        }
      }
    }
  }
  return undefined;
}

export function parseVersionString(raw: string): string | undefined {
  const match = raw.match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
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
  const veylBin = findExecutable(['veyl'], config.veylPath, dirs);
  const veylTraceBin = findExecutable(
    ['veyl-trace', 'veyltrace', 'veyl-trace-dap'],
    config.veyltracePath,
    dirs
  );
  const loomBin = findExecutable(['loom'], config.loomPath, dirs);

  const [veylVer, veylTraceVer, loomVer] = await Promise.all([
    probeToolVersion(veylBin),
    probeToolVersion(veylTraceBin),
    probeToolVersion(loomBin),
  ]);

  return {
    veyl: {
      name: 'veyl',
      path: veylBin,
      version: veylVer,
      available: Boolean(veylBin),
    },
    veylTrace: {
      name: 'veyl-trace',
      path: veylTraceBin,
      version: veylTraceVer,
      available: Boolean(veylTraceBin),
    },
    loom: {
      name: 'loom',
      path: loomBin,
      version: loomVer,
      available: Boolean(loomBin),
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
