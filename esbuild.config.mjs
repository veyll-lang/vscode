import * as esbuild from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const webviewOutDir = path.resolve('dist', 'webview');

function copyWebviewCss() {
  fs.mkdirSync(webviewOutDir, { recursive: true });
  const cssSrc = path.resolve('src', 'views', 'webviewAssets', 'webview.css');
  if (fs.existsSync(cssSrc)) {
    const raw = fs.readFileSync(cssSrc, 'utf8');
    const out = production
      ? esbuild.transformSync(raw, { loader: 'css', minify: true }).code
      : raw;
    fs.writeFileSync(path.join(webviewOutDir, 'webview.css'), out, 'utf8');
  }
}

/** @type {import('esbuild').Plugin} */
const copyCssPlugin = {
  name: 'copy-webview-css',
  setup(build) {
    build.onEnd(() => {
      copyWebviewCss();
    });
  },
};

async function main() {
  const extCtx = await esbuild.context({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    format: 'cjs',
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: 'node',
    target: 'node18',
    outfile: 'dist/extension.js',
    external: ['vscode'],
    logLevel: 'info',
  });

  const webviewCtx = await esbuild.context({
    entryPoints: [
      'src/views/webviewAssets/timelineDag.ts',
      'src/views/webviewAssets/proofInspector.ts',
    ],
    bundle: true,
    format: 'iife',
    minify: production,
    sourcemap: !production,
    platform: 'browser',
    target: 'es2022',
    outdir: 'dist/webview',
    logLevel: 'info',
    plugins: [copyCssPlugin],
  });

  if (watch) {
    await Promise.all([extCtx.watch(), webviewCtx.watch()]);
  } else {
    await Promise.all([extCtx.rebuild(), webviewCtx.rebuild()]);
    await Promise.all([extCtx.dispose(), webviewCtx.dispose()]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
