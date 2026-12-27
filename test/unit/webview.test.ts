import * as assert from 'node:assert/strict';
import { buildWebviewCsp } from '../../src/views/csp.js';

describe('Webview CSP Security', () => {
  it('enforces default-src none, nonce scripts, and zero external CDNs', () => {
    const csp = buildWebviewCsp('vscode-webview://test', 'abc123nonce');
    assert.ok(csp.includes("default-src 'none'"));
    assert.ok(csp.includes("style-src vscode-webview://test"));
    assert.ok(csp.includes("script-src 'nonce-abc123nonce'"));
    assert.equal(csp.includes('unsafe-inline'), false);
    assert.equal(csp.includes('unsafe-eval'), false);
    assert.equal(csp.includes('https://'), false);
  });
});
