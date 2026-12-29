'use strict';

const path = require('node:path');
const esbuild = require('esbuild');

const projectRoot = path.resolve(__dirname, '..');

async function buildEntry(entry, outfile) {
  await esbuild.build({
    absWorkingDir: projectRoot,
    entryPoints: [entry],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node22'],
    outfile,
    external: ['electron'],
    logLevel: 'warning',
  });
}

async function main() {
  await buildEntry('src/main/main.ts', 'dist/main/main.js');
  await buildEntry('src/preload/preload.ts', 'dist/preload/preload.js');
  console.log('[build] electron main + preload built');
}

main().catch((err) => {
  console.error('[build] electron build failed:', err);
  process.exit(1);
});
