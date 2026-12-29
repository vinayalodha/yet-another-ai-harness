'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codingHarness', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  listModels: (options) => ipcRenderer.invoke('models:list', options || {}),

  bootstrap: () => ipcRenderer.invoke('chats:bootstrap'),
  createChat: () => ipcRenderer.invoke('chats:create'),
  activateChat: (id) => ipcRenderer.invoke('chats:activate', { id }),
  deleteChat: (id) => ipcRenderer.invoke('chats:delete', { id }),
  getChat: (id) => ipcRenderer.invoke('chats:get', { id }),
  renameChat: (id, title) => ipcRenderer.invoke('chats:rename', { id, title }),
  pinChat: (id, pinned) => ipcRenderer.invoke('chats:pin', { id, pinned }),

  gitStatus: (chatId) => ipcRenderer.invoke('git:status', { chatId }),
  gitDiff: (chatId, filePath) => ipcRenderer.invoke('git:diff', { chatId, path: filePath }),
  gitStage: (chatId, filePath) => ipcRenderer.invoke('git:stage', { chatId, path: filePath }),
  gitUnstage: (chatId, filePath) => ipcRenderer.invoke('git:unstage', { chatId, path: filePath }),
  gitRevert: (chatId, filePath) => ipcRenderer.invoke('git:revert', { chatId, path: filePath }),
  gitCommit: (chatId, message) => ipcRenderer.invoke('git:commit', { chatId, message }),
  gitCreateBranch: (chatId, name) => ipcRenderer.invoke('git:createBranch', { chatId, name }),

  sendMessage: (payload) => ipcRenderer.invoke('agent:send', payload),
  cancelRun: (runId) => ipcRenderer.invoke('agent:cancel', { runId }),

  attachTerminal: (chatId) => ipcRenderer.invoke('terminal:attach', { chatId }),
  restartTerminal: (chatId) => ipcRenderer.invoke('terminal:restart', { chatId }),
  runTerminalCommand: (sessionId, commandId, command) =>
    ipcRenderer.invoke('terminal:run', { sessionId, commandId, command }),
  clearTerminal: (sessionId) => ipcRenderer.invoke('terminal:clear', { sessionId }),
  stopTerminal: (sessionId) => ipcRenderer.invoke('terminal:stop', { sessionId }),
  listCheckpoints: (chatId) => ipcRenderer.invoke('checkpoints:list', { chatId }),
  restoreCheckpoint: (id) => ipcRenderer.invoke('checkpoints:restore', { id }),
  mcpStatus: () => ipcRenderer.invoke('mcp:status'),
  mcpRefresh: () => ipcRenderer.invoke('mcp:refresh'),
  getRawConfig: () => ipcRenderer.invoke('config:getRaw'),
  saveRawConfig: (rawText) => ipcRenderer.invoke('config:saveRaw', { rawText }),

  onAgentEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('agent:event', listener);
    return () => ipcRenderer.removeListener('agent:event', listener);
  },
  onTerminalEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('terminal:event', listener);
    return () => ipcRenderer.removeListener('terminal:event', listener);
  },
});
