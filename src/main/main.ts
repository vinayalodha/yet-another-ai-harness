'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu, nativeTheme, session } = require('electron');
const path = require('node:path');
const fsSync = require('node:fs');
const { ProviderSettingsStore } = require('./service/providerSettingsStore');
const { ChatHistoryStore } = require('./service/chatHistoryStore');
const { CodingAgentSession } = require('./service/codingAgentSession');
const { TerminalSessionManager } = require('./service/terminalSessionManager');
const { CheckpointService } = require('./service/checkpointService');
const { McpClientManager } = require('./service/mcpClientManager');
const { providerRegistry } = require('./service/providers/modelProviderRegistry');
const gitRepositoryService = require('./service/gitRepositoryService');
const { registerApplicationIpcHandlers } = require('./ipc/registerApplicationIpcHandlers');

let mainWindow = null;
let configStore = null;
let chatStore = null;
let agentSession = null;
let terminalManager = null;
let checkpointService = null;
let mcpClientManager = null;

function sendAgentEvent(event) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:event', event);
  }
}

function sendTerminalEvent(event) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('terminal:event', event);
  }
}

function rendererHtmlPath() {
  return path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html');
}

function applicationIconPath() {
  return path.join(__dirname, '..', '..', 'build', 'icon.png');
}

function applyApplicationIcon() {
  const iconPath = applicationIconPath();
  if (!fsSync.existsSync(iconPath)) return;
  if (process.platform === 'darwin' && app.dock) app.dock.setIcon(iconPath);
}

function createWindow({ showOnReady = true } = {}) {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#0b0d12',
    title: 'Yet Another AI Harness',
    icon: applicationIconPath(),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (showOnReady) mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (agentSession) agentSession.cancel().catch(() => {});
    if (terminalManager) terminalManager.stopAll();
    if (mcpClientManager) mcpClientManager.stopAll();
  });

  const htmlPath = rendererHtmlPath();
  if (!fsSync.existsSync(htmlPath)) {
    dialog.showErrorBox(
      'Yet Another AI Harness renderer is not built',
      `Missing ${htmlPath}.\n\nRun "npm run build" (or "npm start") before launching.`,
    );
    app.quit();
    return;
  }
  mainWindow.loadFile(htmlPath);
}

function createMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  registerApplicationIpcHandlers({
    ipcMain,
    app,
    dialog,
    nativeTheme,
    getMainWindow: () => mainWindow,
    sendAgentEvent,
    configStore,
    chatStore,
    agentSession,
    terminalManager,
    checkpointService,
    mcpClientManager,
    providerRegistry,
    gitRepositoryService,
  });
}

if (process.env.YAAH_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.YAAH_USER_DATA_DIR));
}

function configureMediaPermissions() {
  const allowed = new Set(['media', 'microphone', 'audioCapture', 'speechRecognition']);
  session.defaultSession.setPermissionRequestHandler((_webContents: any, permission: string, callback: any) => {
    callback(allowed.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_webContents: any, permission: string) => allowed.has(permission));
}

async function initServices() {
  configureMediaPermissions();
  configStore = new ProviderSettingsStore(app.getPath('userData'), safeStorage);
  await configStore.load();
  const initialSettings = configStore.getPublic();
  nativeTheme.themeSource =
    initialSettings.theme === 'light' || initialSettings.theme === 'dark' ? initialSettings.theme : 'system';
  chatStore = new ChatHistoryStore(app.getPath('userData'));
  await chatStore.load({ legacyWorkspace: configStore.getLegacyWorkspace() });
  checkpointService = new CheckpointService(app.getPath('userData'));
  mcpClientManager = new McpClientManager({ configStore });
  agentSession = new CodingAgentSession({
    configStore,
    chatStore,
    providerRegistry,
    checkpointService,
    mcpClientManager,
    emit: sendAgentEvent,
  });
  terminalManager = new TerminalSessionManager({ emit: sendTerminalEvent });
}

if (process.env.YAAH_SMOKE_TEST === '1') {
  app.whenReady().then(async () => {
    let exitCode = 0;
    const consoleErrors = [];
    try {
      await initServices();
      applyApplicationIcon();
      registerIpc();
      createWindow({ showOnReady: false });
      mainWindow.webContents.on('console-message', (details) => {
        const lvl = details && details.level;
        const msg = details && details.message;
        if (lvl === 'error' || lvl === 3) consoleErrors.push(String(msg));
      });
      await new Promise((resolve, reject) => {
        mainWindow.webContents.once('did-finish-load', resolve);
        mainWindow.webContents.once('did-fail-load', (_event, code, description) => {
          reject(new Error(`Renderer failed to load (${code}): ${description}`));
        });
        setTimeout(() => reject(new Error('Timed out waiting for renderer to load.')), 15000);
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      const checks = await mainWindow.webContents.executeJavaScript(`(async () => {
        const bridge = window.codingHarness;
        const settings = bridge ? await bridge.getSettings() : null;
        return {
          bridgeReady: Boolean(bridge && typeof bridge.bootstrap === 'function' && typeof bridge.sendMessage === 'function' && typeof bridge.gitStatus === 'function'),
          settingsOk: Boolean(settings && typeof settings.provider === 'string' && settings.providers && settings.providers.openrouter),
          appShellReady: Boolean(document.querySelector('.app-shell')),
          chatViewReady: Boolean(document.querySelector('[data-testid="chat-view"]')),
          title: document.title,
        };
      })()`);
      console.log('[yaah] smoke checks:', JSON.stringify(checks));
      if (!checks.bridgeReady || !checks.settingsOk || !checks.appShellReady || !checks.chatViewReady) {
        throw new Error('One or more renderer smoke checks failed.');
      }
      if (consoleErrors.length > 0) {
        throw new Error(`Renderer console errors: ${consoleErrors.join(' | ')}`);
      }
      const screenshotPath = process.env.YAAH_SMOKE_SCREENSHOT;
      if (screenshotPath) {
        const image = await mainWindow.webContents.capturePage();
        fsSync.writeFileSync(screenshotPath, image.toPNG());
        console.log(`[yaah] screenshot saved: ${screenshotPath}`);
      }
      console.log('[yaah] smoke test ok');
    } catch (err) {
      exitCode = 1;
      console.error('[yaah] smoke test failed:', err);
    }
    app.exit(exitCode);
  });
} else {
  app.whenReady().then(async () => {
    await initServices();
    applyApplicationIcon();
    registerIpc();
    createMenu();
    createWindow({ showOnReady: process.env.YAAH_HIDE_WINDOW !== '1' });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (agentSession) {
    agentSession.cancel().catch(() => {});
  }
  if (terminalManager) terminalManager.stopAll();
  if (mcpClientManager) mcpClientManager.stopAll();
});
