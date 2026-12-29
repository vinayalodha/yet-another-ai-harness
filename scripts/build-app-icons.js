'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { app, BrowserWindow } = require('electron');

const projectRoot = path.resolve(__dirname, '..');
const buildDir = path.join(projectRoot, 'build');
const svgPath = path.join(buildDir, 'icon.svg');

async function renderPng(win, svgDataUrl, size) {
  const dataUrl = await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = ${size};
      canvas.height = ${size};
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, ${size}, ${size});
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = () => reject(new Error('Could not render SVG icon'));
    image.src = ${JSON.stringify(svgDataUrl)};
  })`);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

async function main() {
  const svg = await fs.readFile(svgPath, 'utf8');
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const win = new BrowserWindow({ show: false, width: 64, height: 64 });
  await win.loadURL('data:text/html,<html><body></body></html>');

  const sizes = [16, 32, 64, 128, 256, 512, 1024];
  const pngs = new Map();
  for (const size of sizes) {
    const png = await renderPng(win, svgDataUrl, size);
    pngs.set(size, png);
    if (size === 1024) await fs.writeFile(path.join(buildDir, 'icon.png'), png);
    if (size === 512) await fs.writeFile(path.join(buildDir, 'icon-512.png'), png);
    if (size === 256) await fs.writeFile(path.join(buildDir, 'icon-256.png'), png);
  }
  if (process.platform === 'darwin') {
    const iconsetDir = path.join(buildDir, 'icon.iconset');
    await fs.rm(iconsetDir, { recursive: true, force: true });
    await fs.mkdir(iconsetDir, { recursive: true });
    const iconSetFiles = [
      ['icon_16x16.png', 16],
      ['icon_16x16@2x.png', 32],
      ['icon_32x32.png', 32],
      ['icon_32x32@2x.png', 64],
      ['icon_128x128.png', 128],
      ['icon_128x128@2x.png', 256],
      ['icon_256x256.png', 256],
      ['icon_256x256@2x.png', 512],
      ['icon_512x512.png', 512],
      ['icon_512x512@2x.png', 1024],
    ];
    for (const [name, size] of iconSetFiles) {
      await fs.writeFile(path.join(iconsetDir, name), pngs.get(size));
    }
    if (fsSync.existsSync('/usr/bin/iconutil')) {
      execFileSync('/usr/bin/iconutil', ['-c', 'icns', iconsetDir, '-o', path.join(buildDir, 'icon.icns')]);
    }
    await fs.rm(iconsetDir, { recursive: true, force: true });
  }

  win.destroy();
  console.log('[icons] built build/icon.png, icon-512.png, icon-256.png' + (process.platform === 'darwin' ? ', icon.icns' : ''));
  app.exit(0);
}

app.on('window-all-closed', () => {});

app.whenReady().then(main).catch((err) => {
  console.error('[icons] build failed:', err);
  app.exit(1);
});
