import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Bundle & Activation Budgets', () => {
  it('keeps dist/extension.js under 600 KB and webview assets under 30 KB with zero CDNs', () => {
    const extBundle = path.resolve('dist/extension.js');
    assert.ok(fs.existsSync(extBundle), 'dist/extension.js must exist (run npm run build)');
    const extSize = fs.statSync(extBundle).size;
    assert.ok(extSize < 600 * 1024, `dist/extension.js (${extSize} B) exceeds 600 KB budget`);

    const webviewFiles = [
      'dist/webview/timelineDag.js',
      'dist/webview/proofInspector.js',
      'dist/webview/webview.css',
    ];
    let totalWebviewBytes = 0;
    for (const rel of webviewFiles) {
      const full = path.resolve(rel);
      assert.ok(fs.existsSync(full), `Missing webview asset: ${rel}`);
      totalWebviewBytes += fs.statSync(full).size;
      const content = fs.readFileSync(full, 'utf8');
      assert.equal(content.includes('https://'), false, `External URL found in ${rel}`);
    }
    assert.ok(
      totalWebviewBytes < 30 * 1024,
      `Webview assets (${totalWebviewBytes} B) exceed 30 KB budget`
    );
  });

  it('uses lazy activationEvents (never *) and defines default keybindings', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    assert.ok(Array.isArray(pkg.activationEvents));
    assert.equal(pkg.activationEvents.includes('*'), false);
    assert.ok(pkg.contributes.keybindings.length >= 3);
  });
});
