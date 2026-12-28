import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  runCli,
  runLoomDoctor,
  type ToolchainDiscoveryResult,
} from '../toolchain.js';
import { getWorkspaceManifestDir } from './commands.js';
import {
  extractConstraintsFromSource,
  parseLoomTreeJson,
  parseVeylTomlMetadata,
} from './parser.js';

export class VeyllTreeItem extends vscode.TreeItem {
  public pkgBaseName?: string;
  public constraintName?: string;

  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly children: VeyllTreeItem[] = []
  ) {
    super(label, collapsibleState);
  }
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

    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return [new VeyllTreeItem('No workspace folder open', vscode.TreeItemCollapsibleState.None)];
    }

    const roots: VeyllTreeItem[] = [];
    for (const folder of folders) {
      const rootItem = await this.buildRootItem(folder.uri.fsPath, folder.name);
      if (rootItem) {
        roots.push(rootItem);
      }
    }

    if (roots.length === 0) {
      return [new VeyllTreeItem('No veyl.toml found in workspace', vscode.TreeItemCollapsibleState.None)];
    }
    return roots;
  }

  private async buildRootItem(dir: string, folderName: string): Promise<VeyllTreeItem | undefined> {
    const manifestPath = path.join(dir, 'veyl.toml');
    if (!fs.existsSync(manifestPath)) {
      return undefined;
    }

    const tc = this.getToolchain();
    if (tc.loom.path) {
      const res = await runCli(
        tc.loom.path,
        ['--manifest-dir', dir, 'tree', '--format', 'json'],
        dir,
        10_000
      );
      if (res.exitCode === 0 && res.stdout.trim()) {
        const tree = parseLoomTreeJson(res.stdout);
        if (tree) {
          const depItems = tree.packages.map((pkg) => {
            const marker = pkg.isDiamond ? '▲' : '●';
            const item = new VeyllTreeItem(
              `${marker} ${pkg.name}@${pkg.version}`,
              vscode.TreeItemCollapsibleState.None
            );
            item.contextValue = 'loomDependency';
            item.pkgBaseName = pkg.baseName;
            item.description = `[${pkg.pkgClass}]${pkg.isDiamond ? ' · diamond' : ''}`;
            item.tooltip = `BLAKE3: ${pkg.checksum ?? 'unverified'}\nDeps: ${pkg.dependencies.length}`;
            return item;
          });

          const rootMarker = tree.diamonds.length > 0 ? '▲' : '●';
          const root = new VeyllTreeItem(
            `${rootMarker} ${tree.rootPackage}`,
            depItems.length > 0
              ? vscode.TreeItemCollapsibleState.Expanded
              : vscode.TreeItemCollapsibleState.None,
            depItems
          );
          root.description =
            depItems.length === 0
              ? `${folderName} · 0 deps`
              : `${folderName} · ${depItems.length} deps${tree.diamonds.length > 0 ? ` (${tree.diamonds.length} diamond)` : ''}`;
          root.tooltip = `Root BLAKE3: ${tree.rootChecksum ?? 'n/a'}`;
          root.command = {
            command: 'vscode.open',
            title: 'Open veyl.toml',
            arguments: [vscode.Uri.file(manifestPath)],
          };
          return root;
        }
      }
    }

    const meta = parseVeylTomlMetadata(fs.readFileSync(manifestPath, 'utf8'));
    const depItems = meta.dependencies.map((d) => {
      const item = new VeyllTreeItem(`● ${d.name}`, vscode.TreeItemCollapsibleState.None);
      item.description = d.spec;
      item.contextValue = 'loomDependency';
      item.pkgBaseName = d.name;
      item.command = {
        command: 'vscode.open',
        title: 'Open veyl.toml',
        arguments: [
          vscode.Uri.file(manifestPath),
          { selection: new vscode.Range(d.line, 0, d.line, d.name.length) },
        ],
      };
      return item;
    });

    for (const member of meta.workspaceMembers) {
      const memberItem = new VeyllTreeItem(`● ${member}`, vscode.TreeItemCollapsibleState.None);
      memberItem.description = 'workspace member';
      const memberManifest = path.join(dir, member, 'veyl.toml');
      if (fs.existsSync(memberManifest)) {
        memberItem.command = {
          command: 'vscode.open',
          title: 'Open Member veyl.toml',
          arguments: [vscode.Uri.file(memberManifest)],
        };
      }
      depItems.push(memberItem);
    }

    const root = new VeyllTreeItem(
      `● ${meta.name ?? folderName}@${meta.version ?? '0.1.0'}`,
      depItems.length > 0
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.None,
      depItems
    );
    root.description = `[${meta.pkgClass ?? 'weave'}]`;
    root.command = {
      command: 'vscode.open',
      title: 'Open veyl.toml',
      arguments: [vscode.Uri.file(manifestPath)],
    };
    return root;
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

    const items: VeyllTreeItem[] = [];
    const files = await vscode.workspace.findFiles('**/*.vyl', '**/node_modules/**', 50);

    for (const uri of files) {
      let text: string;
      try {
        text = fs.readFileSync(uri.fsPath, 'utf8');
      } catch {
        continue;
      }

      for (const c of extractConstraintsFromSource(text)) {
        const item = new VeyllTreeItem(
          `${c.isPub ? '●' : '▲'} ${c.name}`,
          vscode.TreeItemCollapsibleState.None
        );
        item.constraintName = c.name;
        item.description = `${c.kind}${c.isPub ? ' (pub)' : ''} · ${vscode.workspace.asRelativePath(uri)}:${c.line + 1}`;
        item.command = {
          command: 'vscode.open',
          title: 'Go to Constraint',
          arguments: [
            uri,
            { selection: new vscode.Range(c.line, 0, c.line, c.lineLength) },
          ],
        };
        items.push(item);
      }
    }

    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const tomlPath = path.join(folder.uri.fsPath, 'veyl.toml');
      if (!fs.existsSync(tomlPath)) {
        continue;
      }
      const meta = parseVeylTomlMetadata(fs.readFileSync(tomlPath, 'utf8'));
      for (const c of meta.constraints) {
        const item = new VeyllTreeItem(`● ${c.name}`, vscode.TreeItemCollapsibleState.None);
        item.constraintName = c.name;
        item.description = `${folder.name} [constraints] · ${c.expr}`;
        item.command = {
          command: 'vscode.open',
          title: 'Go to Constraint in veyl.toml',
          arguments: [
            vscode.Uri.file(tomlPath),
            { selection: new vscode.Range(c.line, 0, c.line, c.name.length) },
          ],
        };
        items.push(item);
      }
      for (const c of meta.requiredConstraints) {
        const item = new VeyllTreeItem(`▲ ${c.name}`, vscode.TreeItemCollapsibleState.None);
        item.constraintName = c.name;
        item.description = `${folder.name} required · ${c.expr}`;
        item.command = {
          command: 'vscode.open',
          title: 'Go to Required Constraint in veyl.toml',
          arguments: [
            vscode.Uri.file(tomlPath),
            { selection: new vscode.Range(c.line, 0, c.line, c.name.length) },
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

    return [tc.veyl, tc.veylc, tc.veylTrace, tc.loom].map((tool) => {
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
