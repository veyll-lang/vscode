import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  runCli,
  runLoomDoctor,
  type ToolchainDiscoveryResult,
} from '../toolchain.js';
import { getWorkspaceManifestDir } from './commands.js';

export class VeyllTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly children: VeyllTreeItem[] = []
  ) {
    super(label, collapsibleState);
  }
}

interface LoomTreeJson {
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
}

export class WorkspacePackagesProvider implements vscode.TreeDataProvider<VeyllTreeItem> {
  private readonly emitter = new vscode.EventEmitter<VeyllTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this.emitter.event;

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {}

  refresh(): void {
    this.emitter.fire();
  }

  getTreeItem(element: VeyllTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: VeyllTreeItem): Promise<VeyllTreeItem[]> {
    if (element) {
      return element.children;
    }

    const dir = getWorkspaceManifestDir();
    if (!dir) {
      return [new VeyllTreeItem('No workspace folder open', vscode.TreeItemCollapsibleState.None)];
    }

    const manifestPath = path.join(dir, 'veyl.toml');
    if (!fs.existsSync(manifestPath)) {
      return [new VeyllTreeItem('No veyl.toml found in workspace', vscode.TreeItemCollapsibleState.None)];
    }

    const tc = this.getToolchain();
    if (tc.loom.path) {
      const res = await runCli(tc.loom.path, ['--manifest-dir', dir, 'tree', '--format', 'json'], dir, 10_000);
      if (res.exitCode === 0 && res.stdout.trim()) {
        try {
          const tree = JSON.parse(res.stdout) as LoomTreeJson;
          const pkgEntries = Object.entries(tree.packages ?? {});
          const depItems = pkgEntries.map(([name, info]) => {
            const cls = info.class ?? 'weave';
            const item = new VeyllTreeItem(
              `● ${name}@${info.version ?? '?'}`,
              vscode.TreeItemCollapsibleState.None
            );
            item.description = `[${cls}]`;
            item.tooltip = `Checksum: ${info.checksum ?? 'unverified'}`;
            return item;
          });

          const root = new VeyllTreeItem(
            `● ${tree.root_package ?? 'root'}`,
            depItems.length > 0
              ? vscode.TreeItemCollapsibleState.Expanded
              : vscode.TreeItemCollapsibleState.None,
            depItems
          );
          root.description = depItems.length === 0 ? '0 dependencies' : `${depItems.length} deps`;
          root.tooltip = `Root BLAKE3: ${tree.root_checksum ?? 'n/a'}`;
          root.command = {
            command: 'vscode.open',
            title: 'Open veyl.toml',
            arguments: [vscode.Uri.file(manifestPath)],
          };
          return [root];
        } catch {
          // Fall back to manifest parsing below
        }
      }
    }

    const raw = fs.readFileSync(manifestPath, 'utf8');
    const nameMatch = raw.match(/^\s*name\s*=\s*"([^"]+)"/m);
    const verMatch = raw.match(/^\s*version\s*=\s*"([^"]+)"/m);
    const clsMatch = raw.match(/^\s*class\s*=\s*"([^"]+)"/m);
    const root = new VeyllTreeItem(
      `● ${nameMatch?.[1] ?? 'package'}@${verMatch?.[1] ?? '0.1.0'}`,
      vscode.TreeItemCollapsibleState.None
    );
    root.description = `[${clsMatch?.[1] ?? 'weave'}]`;
    root.command = {
      command: 'vscode.open',
      title: 'Open veyl.toml',
      arguments: [vscode.Uri.file(manifestPath)],
    };
    return [root];
  }
}

export class ExportedConstraintsProvider implements vscode.TreeDataProvider<VeyllTreeItem> {
  private readonly emitter = new vscode.EventEmitter<VeyllTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this.emitter.event;

  refresh(): void {
    this.emitter.fire();
  }

  getTreeItem(element: VeyllTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: VeyllTreeItem): Promise<VeyllTreeItem[]> {
    if (element) {
      return element.children;
    }

    const files = await vscode.workspace.findFiles('**/*.vyl', '**/node_modules/**', 50);
    const items: VeyllTreeItem[] = [];

    for (const uri of files) {
      let text = '';
      try {
        text = fs.readFileSync(uri.fsPath, 'utf8');
      } catch {
        continue;
      }

      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*(?:(pub)\s+)?(constraint|invariant)\s+([A-Za-z_][A-Za-z0-9_]*)/);
        if (!m) {
          continue;
        }
        const isPub = Boolean(m[1]);
        const kind = m[2];
        const name = m[3];
        const item = new VeyllTreeItem(
          `${isPub ? '●' : '▲'} ${name}`,
          vscode.TreeItemCollapsibleState.None
        );
        item.description = `${kind}${isPub ? ' (pub)' : ''} · ${vscode.workspace.asRelativePath(uri)}:${i + 1}`;
        item.command = {
          command: 'vscode.open',
          title: 'Go to Constraint',
          arguments: [
            uri,
            { selection: new vscode.Range(i, 0, i, lines[i].length) },
          ],
        };
        items.push(item);
      }
    }

    if (items.length === 0) {
      return [new VeyllTreeItem('No constraints found in workspace', vscode.TreeItemCollapsibleState.None)];
    }
    return items;
  }
}

export class ToolchainStatusProvider implements vscode.TreeDataProvider<VeyllTreeItem> {
  private readonly emitter = new vscode.EventEmitter<VeyllTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this.emitter.event;

  constructor(private readonly getToolchain: () => ToolchainDiscoveryResult) {}

  refresh(): void {
    this.emitter.fire();
  }

  getTreeItem(element: VeyllTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: VeyllTreeItem): Promise<VeyllTreeItem[]> {
    if (element) {
      return element.children;
    }

    const tc = this.getToolchain();
    if (tc.loom.path) {
      const report = await runLoomDoctor(tc.loom.path, getWorkspaceManifestDir());
      if (report) {
        return report.checks.map((c) => {
          const ok = c.status === 'ok';
          const item = new VeyllTreeItem(
            `${ok ? '●' : '✕'} ${c.name}`,
            vscode.TreeItemCollapsibleState.None
          );
          item.description = c.version ?? c.status;
          item.tooltip = c.path ?? c.status;
          return item;
        });
      }
    }

    return [tc.veyl, tc.veylTrace, tc.loom].map((tool) => {
      const item = new VeyllTreeItem(
        `${tool.available ? '●' : '▲'} ${tool.name}`,
        vscode.TreeItemCollapsibleState.None
      );
      item.description = tool.available ? (tool.version ?? 'installed') : 'not found';
      item.tooltip = tool.path ?? 'Configure in Settings -> veyll.toolchain';
      return item;
    });
  }
}
