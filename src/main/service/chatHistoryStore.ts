'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_TITLE = 'New chat';
const MAX_TITLE_LENGTH = 64;
const MAX_PREVIEW_LENGTH = 100;

function deriveTitle(text) {
  const oneLine = String(text || '').replace(/\s+/g, ' ').trim();
  if (!oneLine) return DEFAULT_TITLE;
  if (oneLine.length <= MAX_TITLE_LENGTH) return oneLine;
  return `${oneLine.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

function previewOf(messages: any[]): string {
  if (!Array.isArray(messages)) return '';
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message || (message.role !== 'assistant' && message.role !== 'user')) continue;
    const text = typeof message.content === 'string' ? message.content.replace(/\s+/g, ' ').trim() : '';
    if (!text) continue;
    return text.length > MAX_PREVIEW_LENGTH ? `${text.slice(0, MAX_PREVIEW_LENGTH - 1)}…` : text;
  }
  return '';
}

function isValidMessage(message: any): boolean {
  return Boolean(
    message &&
      typeof message === 'object' &&
      typeof message.role === 'string' &&
      ['user', 'assistant', 'tool'].includes(message.role),
  );
}

function normalizeChat(raw: any): any {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (typeof raw.workspace !== 'string' || !raw.workspace) return null;
  const now = new Date().toISOString();
  const messages = Array.isArray(raw.messages) ? raw.messages.filter(isValidMessage) : [];
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : DEFAULT_TITLE,
    workspace: raw.workspace,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    pinned: Boolean(raw.pinned),
    messages,
  };
}

class ChatHistoryStore {
  dir: string;
  file: string;
  chats: any[];
  activeChatId: string | null;
  _writeChain: Promise<any>;

  constructor(userDataDir: string) {
    this.dir = userDataDir;
    this.file = path.join(userDataDir, 'chats.json');
    this.chats = [];
    this.activeChatId = null;
    this._writeChain = Promise.resolve();
  }

  async load({ legacyWorkspace = null }: any = {}) {
    let parsed = null;
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }

    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.chats)) {
      const seen = new Set();
      this.chats = [];
      for (const rawChat of parsed.chats) {
        const chat = normalizeChat(rawChat);
        if (!chat || seen.has(chat.id)) continue;
        seen.add(chat.id);
        this.chats.push(chat);
      }
      this.activeChatId =
        typeof parsed.activeChatId === 'string' && seen.has(parsed.activeChatId)
          ? parsed.activeChatId
          : this._sorted()[0]?.id || null;
    }

    if (this.chats.length === 0 && legacyWorkspace) {
      try {
        const stat = await fs.stat(legacyWorkspace);
        if (stat.isDirectory()) {
          const chat = this._buildChat(await fs.realpath(legacyWorkspace));
          this.chats.push(chat);
          this.activeChatId = chat.id;
          await this.persist();
        }
      } catch {
      }
    }

    if (this.activeChatId && !this.get(this.activeChatId)) {
      this.activeChatId = this._sorted()[0]?.id || null;
    }
    return this.getState();
  }

  _buildChat(workspace: string, title = DEFAULT_TITLE) {
    const now = new Date().toISOString();
    return {
      id: crypto.randomUUID(),
      title,
      workspace,
      createdAt: now,
      updatedAt: now,
      pinned: false,
      messages: [],
    };
  }

  async persist() {
    const snapshot = JSON.stringify(
      {
        version: 1,
        activeChatId: this.activeChatId,
        chats: this.chats,
      },
      null,
      2,
    );
    const run = this._writeChain.catch(() => {}).then(async () => {
      await fs.mkdir(this.dir, { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, snapshot, { mode: 0o600 });
      await fs.rename(tmp, this.file);
      if (process.platform !== 'win32') {
        await fs.chmod(this.file, 0o600).catch(() => {});
      }
    });
    this._writeChain = run;
    return run;
  }

  _sorted() {
    return this.chats.slice().sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      if (diff !== 0) return diff;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }

  _summary(chat: any) {
    return {
      id: chat.id,
      title: chat.title,
      workspace: chat.workspace,
      workspaceName: path.basename(chat.workspace),
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
      pinned: Boolean(chat.pinned),
      messageCount: chat.messages.length,
      preview: previewOf(chat.messages),
    };
  }

  listSummaries() {
    return this._sorted().map((chat) => this._summary(chat));
  }

  list() {
    return this._sorted();
  }

  get(id: any) {
    if (!id) return null;
    return this.chats.find((chat) => chat.id === id) || null;
  }

  getActive() {
    return this.get(this.activeChatId);
  }

  getState() {
    const activeChat = this.getActive();
    return {
      chats: this.listSummaries(),
      activeChatId: this.activeChatId,
      activeChat: activeChat || null,
    };
  }

  async create({ workspace, title = DEFAULT_TITLE }: any = {}) {
    if (typeof workspace !== 'string' || !workspace.trim()) {
      throw new Error('A workspace folder is required to start a new chat.');
    }
    let realWorkspace;
    try {
      realWorkspace = await fs.realpath(workspace.trim());
    } catch {
      throw new Error(`Workspace folder does not exist: ${workspace}`);
    }
    const stat = await fs.stat(realWorkspace);
    if (!stat.isDirectory()) throw new Error(`Workspace path is not a folder: ${workspace}`);

    const chat = this._buildChat(realWorkspace, title);
    this.chats.push(chat);
    this.activeChatId = chat.id;
    await this.persist();
    return chat;
  }

  async activate(id: any) {
    if (id === null || id === undefined) {
      this.activeChatId = null;
      await this.persist();
      return null;
    }
    const chat = this.get(id);
    if (!chat) throw new Error('Chat not found.');
    this.activeChatId = id;
    await this.persist();
    return chat;
  }

  async delete(id: any) {
    const index = this.chats.findIndex((chat) => chat.id === id);
    if (index === -1) throw new Error('Chat not found.');
    this.chats.splice(index, 1);
    if (this.activeChatId === id) {
      this.activeChatId = this._sorted()[0]?.id || null;
    }
    await this.persist();
    return this.getState();
  }

  async rename(id: any, title: any): Promise<any> {
    const chat = this.get(id);
    if (!chat) throw new Error('Chat not found.');
    if (typeof title !== 'string' || !title.trim()) throw new Error('Chat title must not be empty.');
    const trimmed = title.trim().slice(0, 120);
    chat.title = trimmed;
    await this.persist();
    return this.getState();
  }

  async setPinned(id: any, pinned: any): Promise<any> {
    const chat = this.get(id);
    if (!chat) throw new Error('Chat not found.');
    chat.pinned = Boolean(pinned);
    await this.persist();
    return this.getState();
  }

  async commitTurn(id: any, messages: any[], { title }: any = {}) {
    const chat = this.get(id);
    if (!chat) throw new Error('Chat not found.');
    chat.messages = Array.isArray(messages) ? messages : [];
    if (title && title.trim() && (chat.title === DEFAULT_TITLE || !chat.title)) {
      chat.title = title.trim();
    }
    chat.updatedAt = new Date().toISOString();
    await this.persist();
    return chat;
  }
}

module.exports = { ChatHistoryStore, DEFAULT_TITLE, deriveTitle, previewOf };
