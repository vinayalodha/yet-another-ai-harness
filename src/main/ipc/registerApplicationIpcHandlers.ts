'use strict';

const MODELS_CACHE_TTL_MS = 10 * 60 * 1000;

function readString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function themeSourceFor(theme) {
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function registerSettingsHandlers({ ipcMain, configStore, nativeTheme, modelsCache }) {
  ipcMain.handle('settings:get', () => configStore.getPublic());

  ipcMain.handle('settings:update', async (_event, patch) => {
    const settings = await configStore.update(patch);
    nativeTheme.themeSource = themeSourceFor(settings.theme);
    modelsCache.clear();
    return settings;
  });
}

function registerRawConfigHandlers({ ipcMain, configStore, nativeTheme }: any) {
  ipcMain.handle('config:getRaw', () => configStore.getRawConfigText());
  ipcMain.handle('config:saveRaw', async (_event, payload) => {
    const settings = await configStore.saveRawConfigText(readString(payload && payload.rawText));
    nativeTheme.themeSource = themeSourceFor(settings.theme);
    return settings;
  });
}

function registerModelProviderHandlers({ ipcMain, configStore, providerRegistry, modelsCache }) {
  ipcMain.handle('models:list', async (_event, options: any = {}) => {
    const providerId = readString(options.providerId) || configStore.getPublic().provider;
    const runtime = configStore.getProviderRuntime(providerId);
    const draftBaseUrl = readString(options.baseUrl).trim().replace(/\/+$/, '') || runtime.baseUrl;
    const draftApiKey = readString(options.apiKey).trim() || runtime.apiKey;
    const cacheKey = `${providerId}|${draftBaseUrl}|${draftApiKey ? draftApiKey.slice(-6) : ''}`;
    const cached = modelsCache.get(cacheKey);
    if (!options.force && cached && Date.now() - cached.at < MODELS_CACHE_TTL_MS) return cached.data;

    const client = providerRegistry.createClient(providerId, { apiKey: draftApiKey, baseUrl: draftBaseUrl });
    const models = await client.listModels();
    modelsCache.set(cacheKey, { at: Date.now(), data: models });
    return models;
  });
}

async function chooseNewChatFolder({ dialog, app, getMainWindow, chatStore }) {
  const active = chatStore.getActive();
  const result = await dialog.showOpenDialog(getMainWindow(), {
    title: 'Choose a folder for the new chat',
    properties: ['openDirectory', 'createDirectory'],
    buttonLabel: 'Start Chat',
    defaultPath: (active && active.workspace) || app.getPath('documents'),
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

function registerChatHistoryHandlers({ ipcMain, app, dialog, getMainWindow, chatStore, agentSession }) {
  const requireIdleAgent = () => {
    if (agentSession.isRunning()) throw new Error('Stop the current run before changing chats.');
  };

  ipcMain.handle('chats:bootstrap', () => chatStore.getState());

  ipcMain.handle('chats:create', async () => {
    requireIdleAgent();
    const folder = await chooseNewChatFolder({ dialog, app, getMainWindow, chatStore });
    if (!folder) return null;
    await chatStore.create({ workspace: folder });
    return chatStore.getState();
  });

  ipcMain.handle('chats:activate', async (_event, payload) => {
    requireIdleAgent();
    await chatStore.activate(readString(payload && payload.id));
    return chatStore.getState();
  });

  ipcMain.handle('chats:delete', async (_event, payload) => {
    requireIdleAgent();
    await chatStore.delete(readString(payload && payload.id));
    return chatStore.getState();
  });

  ipcMain.handle('chats:get', (_event, payload) => chatStore.get(readString(payload && payload.id)));

  ipcMain.handle('chats:rename', async (_event, payload) => {
    requireIdleAgent();
    await chatStore.rename(readString(payload && payload.id), readString(payload && payload.title));
    return chatStore.getState();
  });

  ipcMain.handle('chats:pin', async (_event, payload) => {
    requireIdleAgent();
    await chatStore.setPinned(readString(payload && payload.id), Boolean(payload && payload.pinned));
    return chatStore.getState();
  });
}

function registerGitHandlers({ ipcMain, chatStore, gitRepositoryService }) {
  const noWorkspaceResult = (extra = {}) => ({
    isRepo: false,
    reason: 'No workspace selected. Start a new chat to choose a folder.',
    files: [],
    branch: null,
    root: null,
    truncated: false,
    ...extra,
  });

  ipcMain.handle('git:status', async (_event, payload) => {
    const chat = chatStore.get(readString(payload && payload.chatId));
    if (!chat) return noWorkspaceResult();
    return gitRepositoryService.getRepositoryStatus(chat.workspace);
  });

  ipcMain.handle('git:diff', async (_event, payload) => {
    const chat = chatStore.get(readString(payload && payload.chatId));
    const filePath = readString(payload && payload.path);
    if (!chat) return noWorkspaceResult({ path: filePath, diff: '' });
    return gitRepositoryService.getFileDiff(chat.workspace, filePath);
  });

  const workspaceForPayload = (payload: any) => {
    const chat = chatStore.get(readString(payload && payload.chatId));
    if (!chat) throw new Error('No workspace selected. Start a new chat to choose a folder.');
    return chat.workspace;
  };

  ipcMain.handle('git:stage', async (_event, payload) => {
    return gitRepositoryService.stageFile(workspaceForPayload(payload), readString(payload && payload.path));
  });

  ipcMain.handle('git:unstage', async (_event, payload) => {
    return gitRepositoryService.unstageFile(workspaceForPayload(payload), readString(payload && payload.path));
  });

  ipcMain.handle('git:revert', async (_event, payload) => {
    return gitRepositoryService.revertFile(workspaceForPayload(payload), readString(payload && payload.path));
  });

  ipcMain.handle('git:commit', async (_event, payload) => {
    return gitRepositoryService.commitChanges(workspaceForPayload(payload), readString(payload && payload.message));
  });

  ipcMain.handle('git:createBranch', async (_event, payload) => {
    return gitRepositoryService.createBranch(workspaceForPayload(payload), readString(payload && payload.name));
  });
}

function registerAgentHandlers({ ipcMain, agentSession, sendAgentEvent }) {
  ipcMain.handle('agent:send', async (_event, payload) => {
    const chatId = readString(payload && payload.chatId);
    const runId = readString(payload && payload.runId);
    const text = readString(payload && payload.text);
    const result = await agentSession.send({ chatId, runId, text });
    if (runId) sendAgentEvent({ runId, chatId, type: 'turn_complete', result });
    return result;
  });

  ipcMain.handle('agent:cancel', async (_event, payload) => {
    return agentSession.cancel(readString(payload && payload.runId));
  });
}

function registerMcpHandlers({ ipcMain, mcpClientManager }) {
  ipcMain.handle('mcp:status', () => mcpClientManager.status());
  ipcMain.handle('mcp:refresh', () => mcpClientManager.refresh());
}

function registerCheckpointHandlers({ ipcMain, checkpointService }) {
  ipcMain.handle('checkpoints:list', async (_event, payload) => {
    return checkpointService.list(readString(payload && payload.chatId) || undefined);
  });

  ipcMain.handle('checkpoints:restore', async (_event, payload) => {
    return checkpointService.restore(readString(payload && payload.id));
  });
}

function registerTerminalHandlers({ ipcMain, chatStore, terminalManager }) {
  const workspaceForChat = (chatId) => {
    const chat = chatStore.get(readString(chatId));
    if (!chat) throw new Error('Start a new chat and choose a folder first.');
    return chat.workspace;
  };

  ipcMain.handle('terminal:attach', async (_event, payload) => {
    return terminalManager.attach(workspaceForChat(payload && payload.chatId));
  });

  ipcMain.handle('terminal:restart', async (_event, payload) => {
    return terminalManager.restart(workspaceForChat(payload && payload.chatId));
  });

  ipcMain.handle('terminal:run', async (_event, payload) => {
    return terminalManager.run(readString(payload && payload.sessionId), {
      commandId: readString(payload && payload.commandId),
      command: readString(payload && payload.command),
    });
  });

  ipcMain.handle('terminal:clear', async (_event, payload) => {
    return terminalManager.clear(readString(payload && payload.sessionId));
  });

  ipcMain.handle('terminal:stop', async (_event, payload) => {
    return terminalManager.stop(readString(payload && payload.sessionId));
  });
}

function registerApplicationIpcHandlers(dependencies) {
  const modelsCache = new Map();
  registerSettingsHandlers({ ...dependencies, modelsCache });
  registerRawConfigHandlers(dependencies);
  registerModelProviderHandlers({ ...dependencies, modelsCache });
  registerChatHistoryHandlers(dependencies);
  registerGitHandlers(dependencies);
  registerAgentHandlers(dependencies);
  registerTerminalHandlers(dependencies);
  registerCheckpointHandlers(dependencies);
  registerMcpHandlers(dependencies);
}

module.exports = { registerApplicationIpcHandlers };
