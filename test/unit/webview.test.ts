import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildWebviewCsp } from '../../src/views/csp.js';
import { computeDagLayout } from '../../src/views/dagLayout.js';

describe('Webview CSP & 1:2-Slope DAG Geometry', () => {
  it('enforces default-src none, nonce scripts, and zero external CDNs', () => {
    const csp = buildWebviewCsp('vscode-webview://test', 'abc123nonce');
    assert.ok(csp.includes("default-src 'none'"));
    assert.ok(csp.includes('style-src vscode-webview://test'));
    assert.ok(csp.includes("script-src 'nonce-abc123nonce'"));
    assert.equal(csp.includes('unsafe-inline'), false);
    assert.equal(csp.includes('unsafe-eval'), false);
    assert.equal(csp.includes('https://'), false);
  });

  it('lays out edges strictly on a 1:2 slope (63.43 deg) and filters statuses', () => {
    const layout = computeDagLayout([
      { timelineId: 1, tick: 0, status: 'Active', hash: '0x1', values: {} },
      { timelineId: 1, tick: 1, status: 'Active', hash: '0x2', values: {} },
      { timelineId: 2, tick: 0, status: 'Converged', hash: '0x3', values: {} },
      { timelineId: 2, tick: 1, status: 'Pruned', hash: '0x4', values: {} },
    ]);

    assert.equal(layout.slopeDegrees, 63.43);
    const primaryEdges = layout.edges.filter((e) => !e.isFork);
    const forkEdges = layout.edges.filter((e) => e.isFork);
    assert.equal(primaryEdges.length, 2);
    assert.equal(forkEdges.length, 1);
    for (const edge of primaryEdges) {
      const dx = edge.x2 - edge.x1;
      const dy = edge.y2 - edge.y1;
      assert.equal(dy / dx, 2);
    }

    const prunedOnly = computeDagLayout(layout.nodes, { statusFilter: 'Pruned' });
    assert.equal(prunedOnly.nodes.length, 1);
    assert.equal(prunedOnly.nodes[0].status, 'Pruned');

    const empty = computeDagLayout([]);
    assert.equal(empty.nodes.length, 0);
    assert.ok(empty.width >= 540 && empty.height >= 300);
  });

  it('contains zero inline style attributes or external CDN URLs in webview templates', () => {
    for (const file of [
      'src/views/timelineDag.ts',
      'src/views/proofInspector.ts',
      'src/views/webviewAssets/timelineDag.ts',
      'src/views/webviewAssets/proofInspector.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(file), 'utf8');
      assert.equal(src.includes('style="'), false, `Unexpected inline style in ${file}`);
      assert.equal(src.includes('https://'), false, `Unexpected external URL in ${file}`);
    }
  });
});
