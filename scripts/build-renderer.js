'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');

const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'dist', 'renderer');

async function main() {
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  await esbuild.build({
    absWorkingDir: projectRoot,
    entryPoints: ['src/renderer/main.tsx'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
    outfile: 'dist/renderer/app.js',
    loader: { '.ttf': 'file' },
    assetNames: 'assets/[name]-[hash]',
    jsx: 'automatic',
    minify: process.env.YAAH_NO_MINIFY !== '1',
    legalComments: 'none',
    logLevel: 'warning',
    define: {
      'process.env.NODE_ENV': '"production"',
    },
  });

  await fs.copyFile(
    path.join(projectRoot, 'src', 'renderer', 'index.html'),
    path.join(outDir, 'index.html'),
  );
  const iconSource = path.join(projectRoot, 'build', 'icon-256.png');
  if (await fs.stat(iconSource).then(() => true).catch(() => false)) {
    await fs.copyFile(iconSource, path.join(outDir, 'icon.png'));
  }

  const jsStat = await fs.stat(path.join(outDir, 'app.js'));
  const cssStat = await fs.stat(path.join(outDir, 'app.css')).catch(() => null);
  console.log(
    `[build] renderer built: app.js ${(jsStat.size / 1024).toFixed(0)} KB` +
      (cssStat ? `, app.css ${(cssStat.size / 1024).toFixed(0)} KB` : ''),
  );
}

main().catch((err) => {
  console.error('[build] renderer build failed:', err);
  process.exit(1);
});
