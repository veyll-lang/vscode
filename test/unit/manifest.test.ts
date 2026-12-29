import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Extension Manifest (package.json)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));

  it('references existing asset files for grammars, schemas, icons, and snippets', () => {
    assert.ok(fs.existsSync(path.resolve(pkg.icon)), `Missing icon: ${pkg.icon}`);
    assert.ok(fs.existsSync(path.resolve(pkg.contributes.snippets[0].path)));
    assert.ok(fs.existsSync(path.resolve(pkg.contributes.iconThemes[0].path)));

    for (const lang of pkg.contributes.languages) {
      if (lang.configuration) {
        assert.ok(fs.existsSync(path.resolve(lang.configuration)), `Missing ${lang.configuration}`);
      }
      assert.ok(lang.icon?.light && fs.existsSync(path.resolve(lang.icon.light)), `Missing light icon for ${lang.id}`);
      assert.ok(lang.icon?.dark && fs.existsSync(path.resolve(lang.icon.dark)), `Missing dark icon for ${lang.id}`);
    }
    for (const gram of pkg.contributes.grammars) {
      assert.ok(fs.existsSync(path.resolve(gram.path)), `Missing ${gram.path}`);
    }
    for (const val of pkg.contributes.jsonValidation) {
      assert.ok(fs.existsSync(path.resolve(val.url)), `Missing ${val.url}`);
    }
    for (const container of pkg.contributes.viewsContainers.activitybar) {
      assert.ok(fs.existsSync(path.resolve(container.icon)), `Missing ${container.icon}`);
    }
    for (const view of Object.values(pkg.contributes.views as Record<string, Array<{ icon: string }>>).flat()) {
      assert.ok(fs.existsSync(path.resolve(view.icon)), `Missing ${view.icon}`);
    }

    const iconThemePath = path.resolve(pkg.contributes.iconThemes[0].path);
    const iconThemeDir = path.dirname(iconThemePath);
    const iconTheme = JSON.parse(fs.readFileSync(iconThemePath, 'utf8'));
    for (const [key, def] of Object.entries(iconTheme.iconDefinitions as Record<string, { iconPath: string }>)) {
      assert.ok(fs.existsSync(path.resolve(iconThemeDir, def.iconPath)), `Missing icon for ${key}: ${def.iconPath}`);
    }

    const registeredLangIds = new Set((pkg.contributes.languages as Array<{ id: string }>).map((l) => l.id));
    for (const expectedId of [
      'veyll',
      'veyll-test',
      'veyll-spec',
      'veyll-trace',
      'veyll-bytecode',
      'veyll-pkg',
      'veyll-idx',
      'veyll-proof',
      'veyl-toml',
      'veyl-lock',
      'loom-toml',
      'veyll-fmt',
    ]) {
      assert.ok(registeredLangIds.has(expectedId), `Missing language icon registration for ${expectedId}`);
      assert.ok(iconTheme.languageIds?.[expectedId], `Missing languageIds mapping for ${expectedId} in file-icons-theme.json`);
    }
  });

  it('defines all required configuration keys and veyltrace debugger', () => {
    const props = Object.keys(pkg.contributes.configuration.properties);
    for (const key of [
      'veyll.toolchain.veylPath',
      'veyll.toolchain.veyltracePath',
      'veyll.toolchain.loomPath',
      'veyll.lsp.enable',
      'veyll.lsp.trace.server',
      'veyll.loom.codeLens.enable',
      'veyll.loom.verifyOnSave',
      'veyll.trace.defaultReplayMode',
      'veyll.check.smtBackend',
      'veyll.check.theory',
      'veyll.check.cegar',
      'veyll.editor.semanticTokens.enable',
      'veyll.editor.inlayHints.enable',
      'veyll.editor.formatOnSave',
    ]) {
      assert.ok(props.includes(key), `Missing setting ${key}`);
    }

    const commandIds = (pkg.contributes.commands as Array<{ command: string }>).map(
      (c) => c.command
    );
    for (const cmd of [
      'veyll.lsp.restart',
      'veyll.lsp.stop',
      'veyll.checkVerify',
      'veyll.emitSmt2',
      'veyll.explainDiagnostic',
      'veyll.doctor',
      'veyll.bench',
      'veyll.audit',
      'veyll.docPreview',
      'veyll.formatDocument',
      'veyll.loom.init',
      'veyll.loom.add',
      'veyll.loom.remove',
      'veyll.loom.update',
      'veyll.loom.why',
      'veyll.loom.search',
      'veyll.loom.lock',
      'veyll.loom.install',
      'veyll.loom.verify',
      'veyll.loom.audit',
      'veyll.loom.sbom',
      'veyll.loom.tlog',
      'veyll.loom.lockWorkspace',
      'veyll.loom.verifyWorkspace',
      'veyll.trace.stepBackward',
      'veyll.trace.jumpToTick',
      'veyll.trace.switchBranch',
      'veyll.trace.sliceCausality',
      'veyll.trace.openTimelineDag',
      'veyll.trace.recordAndOpen',
      'veyll.trace.verifyBundle',
      'veyll.trace.query',
      'veyll.trace.export',
      'veyll.trace.whatIf',
      'veyll.trace.diff',
      'veyll.trace.buildIndex',
    ]) {
      assert.ok(commandIds.includes(cmd), `Missing command ${cmd}`);
    }

    assert.equal(pkg.contributes.debuggers[0].type, 'veyltrace');
    assert.equal(pkg.contributes.problemMatchers[0].name, 'veyll');
    assert.equal(pkg.contributes.customEditors[0].viewType, 'veyll.traceEditor');
  });
});
