import { stripAnsi } from '../tasks/diagnostics.js';

export type LoomPackageClass = 'knot' | 'strand' | 'weave';

export interface ParsedLoomPackageNode {
  name: string;
  baseName: string;
  version: string;
  pkgClass: LoomPackageClass | string;
  checksum?: string;
  dependencies: string[];
  isDiamond: boolean;
}

export interface ParsedLoomTree {
  rootPackage: string;
  rootChecksum?: string;
  packages: ParsedLoomPackageNode[];
  diamonds: string[];
}

export interface ParsedTomlConstraint {
  name: string;
  expr: string;
  line: number;
}

export interface ParsedVeylToml {
  name?: string;
  version?: string;
  edition?: string;
  pkgClass?: string;
  dependencies: Array<{ name: string; spec: string; line: number }>;
  constraints: ParsedTomlConstraint[];
  requiredConstraints: ParsedTomlConstraint[];
}

export interface ExtractedSourceConstraint {
  name: string;
  kind: 'constraint' | 'invariant';
  isPub: boolean;
  line: number;
  lineLength: number;
}

export interface ParsedLoomVerify {
  status: string;
  verified: boolean;
  rootChecksum?: string;
  verifiedPackages: number;
}

function basePkgName(key: string): string {
  const atIdx = key.lastIndexOf('@');
  if (atIdx > 0) {
    return key.slice(0, atIdx);
  }
  return key;
}

export function parseLoomTreeJson(raw: string): ParsedLoomTree | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as {
      root_package?: string;
      root_checksum?: string;
      packages?: Record<
        string,
        {
          version?: string;
          class?: string;
          checksum?: string;
          dependencies?: string[];
        }
      >;
    };
    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }

    const entries = Object.entries(parsed.packages ?? {});
    const nameCounts = new Map<string, number>();
    const dependentCounts = new Map<string, number>();

    for (const [key, info] of entries) {
      const base = basePkgName(key);
      nameCounts.set(base, (nameCounts.get(base) ?? 0) + 1);
      for (const dep of info.dependencies ?? []) {
        const depBase = basePkgName(dep);
        dependentCounts.set(depBase, (dependentCounts.get(depBase) ?? 0) + 1);
      }
    }

    const diamondsSet = new Set<string>();
    const packages: ParsedLoomPackageNode[] = entries.map(([key, info]) => {
      const base = basePkgName(key);
      const multiVersion = (nameCounts.get(base) ?? 0) > 1;
      const multiDependent = (dependentCounts.get(base) ?? 0) > 1;
      const isDiamond = multiVersion || multiDependent;
      if (isDiamond) {
        diamondsSet.add(base);
      }
      return {
        name: key,
        baseName: base,
        version: info.version ?? '?',
        pkgClass: info.class ?? 'weave',
        checksum: info.checksum,
        dependencies: info.dependencies ?? [],
        isDiamond,
      };
    });

    return {
      rootPackage: parsed.root_package ?? 'root',
      rootChecksum: parsed.root_checksum,
      packages,
      diamonds: Array.from(diamondsSet),
    };
  } catch {
    return undefined;
  }
}

function stripInlineTomlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && line[i - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i).trim();
    }
  }
  return line.trim();
}

export function parseVeylTomlMetadata(raw: string): ParsedVeylToml {
  const lines = raw.split(/\r?\n/);
  let currentSection = '';
  let name: string | undefined;
  let version: string | undefined;
  let edition: string | undefined;
  let pkgClass: string | undefined;
  const dependencies: Array<{ name: string; spec: string; line: number }> = [];
  const constraints: ParsedTomlConstraint[] = [];
  const requiredConstraints: ParsedTomlConstraint[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = stripInlineTomlComment(lines[i]);
    if (!line) {
      continue;
    }
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      currentSection = secMatch[1].trim();
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_./@-]+)\s*=\s*(.+)$/);
    if (!kvMatch) {
      continue;
    }
    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();
    let val = rawVal.replace(/^["']|["']$/g, '').trim();
    if (rawVal.startsWith('{')) {
      const verMatch = rawVal.match(/version\s*=\s*"([^"]+)"/);
      const pathMatch = rawVal.match(/path\s*=\s*"([^"]+)"/);
      val = verMatch?.[1] ?? (pathMatch ? `path:${pathMatch[1]}` : rawVal);
    }

    if (currentSection === 'package') {
      if (key === 'name') name = val;
      else if (key === 'version') version = val;
      else if (key === 'edition') edition = val;
      else if (key === 'class') pkgClass = val;
    } else if (currentSection === 'dependencies') {
      dependencies.push({ name: key, spec: val, line: i });
    } else if (currentSection === 'constraints') {
      constraints.push({ name: key, expr: val, line: i });
    } else if (currentSection === 'required_constraints') {
      requiredConstraints.push({ name: key, expr: val, line: i });
    }
  }

  return {
    name,
    version,
    edition,
    pkgClass,
    dependencies,
    constraints,
    requiredConstraints,
  };
}

export function extractConstraintsFromSource(text: string): ExtractedSourceConstraint[] {
  const lines = text.split(/\r?\n/);
  const results: ExtractedSourceConstraint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(
      /^\s*(?:(pub)\s+)?(constraint|invariant)\s+([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (!m) {
      continue;
    }
    results.push({
      isPub: Boolean(m[1]),
      kind: m[2] as 'constraint' | 'invariant',
      name: m[3],
      line: i,
      lineLength: lines[i].length,
    });
  }
  return results;
}

export function parseLoomVerifyJson(raw: string): ParsedLoomVerify | undefined {
  try {
    const parsed = JSON.parse(stripAnsi(raw)) as {
      status?: string;
      root_checksum?: string;
      verified_packages?: number;
    };
    if (typeof parsed.status !== 'string') {
      return undefined;
    }
    return {
      status: parsed.status,
      verified: parsed.status === 'verified',
      rootChecksum: parsed.root_checksum,
      verifiedPackages: typeof parsed.verified_packages === 'number' ? parsed.verified_packages : 0,
    };
  } catch {
    return undefined;
  }
}
