import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

suite('Veyll Extension Integration', () => {
  test('activates and registers Veyll & Loom commands', async () => {
    const ext = vscode.extensions.getExtension('veyll-lang.veyll');
    assert.ok(ext, 'Extension veyll-lang.veyll should be installed');
    await ext.activate();

    const commands = await vscode.commands.getCommands(true);
    for (const expected of [
      'veyll.lsp.restart',
      'veyll.checkVerify',
      'veyll.trace.stepBackward',
      'veyll.trace.openTimelineDag',
      'veyll.loom.verify',
      'veyll.loom.openProofInspector',
      'veyll.bench',
      'veyll.audit',
      'veyll.docPreview',
      'veyll.trace.whatIf',
      'veyll.trace.diff',
    ]) {
      assert.ok(commands.includes(expected), `Missing command: ${expected}`);
    }
  });
});
