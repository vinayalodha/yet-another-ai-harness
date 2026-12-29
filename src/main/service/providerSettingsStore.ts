'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { providerRegistry } = require('./providers/modelProviderRegistry');

const DEFAULT_PROVIDER = 'openrouter';
const THEME_OPTIONS = new Set(['system', 'light', 'dark']);

function safeTrim(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isStoredKey(value) {
  return Boolean(value && typeof value === 'object' && typeof value.value === 'string');
}

function defaultProviderEntry(def) {
  return {
    apiKey: null,
    model: def.defaultModel || '',
    baseUrl: def.defaultBaseUrl || '',
  };
}

function normalizeBaseUrl(value, { allowEmpty = false } = {}) {
  const trimmed = safeTrim(value).replace(/\/+$/, '');
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new Error('Base URL must not be empty.');
  }
  if (trimmed.length > 500) throw new Error('Base URL is too long.');
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Base URL must be a valid URL (for example https://api.openai.com/v1).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Base URL must start with http:// or https://.');
  }
  return trimmed;
}

function normalizeProviderEntry(def: any, incoming: any, parsed: any, hasProviders: boolean): any {
  const base = defaultProviderEntry(def);
  let model = safeTrim(incoming.model) || base.model;
  let baseUrl = safeTrim(incoming.baseUrl) || base.baseUrl;
  let apiKey = isStoredKey(incoming.apiKey) ? { scheme: incoming.apiKey.scheme, value: incoming.apiKey.value } : null;

  if (!hasProviders && def.id === DEFAULT_PROVIDER) {
    if (isStoredKey(parsed && parsed.apiKey)) {
      apiKey = { scheme: parsed.apiKey.scheme, value: parsed.apiKey.value };
    }
    if (safeTrim(parsed && parsed.model)) model = safeTrim(parsed.model);
  }

  try {
    baseUrl = normalizeBaseUrl(baseUrl);
  } catch {
    baseUrl = base.baseUrl;
  }
  return { apiKey, model, baseUrl };
}

function applyGlobalPreferences(next: any, patch: any): void {
  if (Object.prototype.hasOwnProperty.call(patch, 'provider')) {
    if (typeof patch.provider !== 'string' || !next.providers[patch.provider]) {
      throw new Error(`Unknown provider: ${String(patch.provider)}`);
    }
    next.provider = patch.provider;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'theme')) {
    if (!THEME_OPTIONS.has(patch.theme)) throw new Error('Theme must be "system", "light", or "dark".');
    next.theme = patch.theme;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'showReasoning')) {
    next.showReasoning = Boolean(patch.showReasoning);
  }
}

function normalizedModel(value: any): string {
  if (typeof value !== 'string') throw new Error('Model must be a string.');
  const model = value.trim();
  if (!model) throw new Error('Model must not be empty.');
  if (model.length > 200) throw new Error('Model ID is too long.');
  return model;
}

function validatedApiKey(value: any): string {
  if (typeof value !== 'string') throw new Error('API key must be a string.');
  const key = value.trim();
  if (key.length === 0) throw new Error('API key must not be empty. Use remove to clear the saved key.');
  if (key.length > 500 || /\s/.test(key)) throw new Error('That does not look like a valid API key.');
  return key;
}

function applyProviderPatch(target: any, patch: any, store: any): boolean {
  let changed = false;
  if (Object.prototype.hasOwnProperty.call(patch, 'model')) {
    target.model = normalizedModel(patch.model);
    changed = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'baseUrl')) {
    if (typeof patch.baseUrl !== 'string') throw new Error('Base URL must be a string.');
    target.baseUrl = normalizeBaseUrl(patch.baseUrl);
    changed = true;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'clearApiKey') && patch.clearApiKey) {
    target.apiKey = null;
    changed = true;
  } else if (Object.prototype.hasOwnProperty.call(patch, 'apiKey')) {
    const key = validatedApiKey(patch.apiKey);
    target.apiKey = store._encryptionAvailable()
      ? { scheme: 'safeStorage', value: store.safeStorage.encryptString(key).toString('base64') }
      : { scheme: 'plain', value: key };
    changed = true;
  }
  return changed;
}

class ProviderSettingsStore {
  dir: string;
  file: string;
  safeStorage: any;
  registry: any;
  legacyWorkspace: string | null;
  config: any;
  _writeChain: Promise<any>;

  constructor(userDataDir: string, safeStorage: any = null, registry: any = providerRegistry) {
    this.dir = userDataDir;
    this.file = path.join(userDataDir, 'config.json');
    this.safeStorage = safeStorage;
    this.registry = registry;
    this.legacyWorkspace = null;
    this.config = this._defaultConfig();
    this._writeChain = Promise.resolve();
  }

  _defaultConfig() {
    const providers = {};
    for (const def of this.registry.list()) {
      providers[def.id] = defaultProviderEntry(def);
    }
    return {
      provider: this.registry.has(DEFAULT_PROVIDER) ? DEFAULT_PROVIDER : this.registry.ids()[0],
      theme: 'system',
      showReasoning: true,
      providers,
      mcpServers: {},
    };
  }

  _normalizeConfig(parsed: any): any {
    const defaults = this._defaultConfig();
    const legacyWorkspace = safeTrim(parsed && parsed.workspace) || null;
    const hasProviders = Boolean(parsed && parsed.providers && typeof parsed.providers === 'object');
    const migratedFromLegacy = !hasProviders && Boolean(parsed && (parsed.apiKey || parsed.model || parsed.workspace));

    const next = {
      provider: this.registry.has(parsed && parsed.provider) ? parsed.provider : defaults.provider,
      theme: parsed && THEME_OPTIONS.has(parsed.theme) ? parsed.theme : 'system',
      showReasoning: parsed && parsed.showReasoning !== undefined ? Boolean(parsed.showReasoning) : true,
      providers: {},
      mcpServers: parsed && parsed.mcpServers && typeof parsed.mcpServers === 'object' ? parsed.mcpServers : {},
    };

    for (const def of this.registry.list()) {
      const incoming = hasProviders && parsed.providers[def.id] && typeof parsed.providers[def.id] === 'object'
        ? parsed.providers[def.id]
        : {};
      next.providers[def.id] = normalizeProviderEntry(def, incoming, parsed, hasProviders);
    }

    if (!hasProviders && legacyWorkspace) this.legacyWorkspace = legacyWorkspace;
    return { config: next, migrated: migratedFromLegacy || (hasProviders && parsed && parsed.provider && parsed.workspace) };
  }

  async load() {
    let raw;
    try {
      raw = await fs.readFile(this.file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.config = this._defaultConfig();
        return this.getPublic();
      }
      throw err;
    }

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object') {
      this.config = this._defaultConfig();
      return this.getPublic();
    }

    const { config, migrated } = this._normalizeConfig(parsed);
    this.config = config;
    if (migrated) {
      await this.persist().catch(() => {});
    }
    return this.getPublic();
  }

  async persist() {
    const snapshot = JSON.stringify(this.config, null, 2);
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

  _encryptionAvailable(): boolean {
    try {
      return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  _getSavedApiKey(providerId: string): any {
    const entry = this.config.providers[providerId];
    const stored = entry && entry.apiKey;
    if (!isStoredKey(stored)) return null;
    if (stored.scheme === 'safeStorage') {
      if (!this._encryptionAvailable()) return null;
      try {
        return this.safeStorage.decryptString(Buffer.from(stored.value, 'base64'));
      } catch {
        return null;
      }
    }
    if (stored.scheme === 'plain') return stored.value;
    return null;
  }

  _getEnvApiKey(providerId: string): any {
    const def = this.registry.get(providerId);
    const name = def.envApiKey;
    if (!name) return null;
    return safeTrim(process.env[name]) || null;
  }

  getApiKey(providerId = this.config.provider): any {
    const saved = this._getSavedApiKey(providerId);
    if (saved) return saved;
    return this._getEnvApiKey(providerId) || null;
  }

  _getKeyMeta(providerId: string): any {
    const saved = this._getSavedApiKey(providerId);
    if (saved) {
      const stored = this.config.providers[providerId].apiKey;
      return {
        source: 'saved',
        storage: stored.scheme === 'safeStorage' ? 'encrypted' : 'plain',
        key: saved,
      };
    }
    const envKey = this._getEnvApiKey(providerId);
    if (envKey) return { source: 'env', storage: 'environment', key: envKey };
    return { source: 'none', storage: null, key: null };
  }

  getLegacyWorkspace() {
    return this.legacyWorkspace;
  }

  getRawConfigText(): string {
    return JSON.stringify(this.config, null, 2);
  }

  async saveRawConfigText(rawText: string): Promise<any> {
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ''));
    } catch (err: any) {
      throw new Error(`Config is not valid JSON: ${err.message}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Config must be a JSON object.');
    }
    if (parsed.mcpServers !== undefined && (typeof parsed.mcpServers !== 'object' || Array.isArray(parsed.mcpServers))) {
      throw new Error('mcpServers must be an object keyed by server name.');
    }
    const { config } = this._normalizeConfig(parsed);
    const previous = this.config;
    this.config = config;
    try {
      await this.persist();
    } catch (err: any) {
      this.config = previous;
      throw new Error(`Could not save config: ${err.message}`);
    }
    return this.getPublic();
  }

  _publicProvider(def: any): any {
    const entry = this.config.providers[def.id] || defaultProviderEntry(def);
    const meta = this._getKeyMeta(def.id);
    return {
      ...def,
      model: entry.model || def.defaultModel,
      baseUrl: entry.baseUrl || def.defaultBaseUrl,
      hasApiKey: Boolean(meta.key),
      apiKeySource: meta.source,
      apiKeyStorage: meta.storage,
      apiKeyHint: meta.key ? meta.key.slice(-4) : null,
    };
  }

  getPublic() {
    const providers = {};
    for (const def of this.registry.list()) {
      providers[def.id] = this._publicProvider(def);
    }
    return {
      provider: this.config.provider,
      theme: this.config.theme,
      showReasoning: this.config.showReasoning,
      providers,
      mcpServers: Object.entries(this.config.mcpServers || {}).map(([name, entry]: any) => ({ name, command: entry.command, args: Array.isArray(entry.args) ? entry.args : [] })),
      mcpServersConfig: this.config.mcpServers || {},
      configFilePath: this.file,
    };
  }

  getMcpServers() {
    return this.config.mcpServers || {};
  }

  getProviderRuntime(providerId = this.config.provider): any {
    const def = this.registry.get(providerId);
    const entry = this.config.providers[providerId] || defaultProviderEntry(def);
    const envBase = def.envBaseUrl ? safeTrim(process.env[def.envBaseUrl]) : '';
    return {
      provider: providerId,
      providerLabel: def.label,
      model: entry.model || def.defaultModel,
      baseUrl: envBase || entry.baseUrl || def.defaultBaseUrl,
      configuredBaseUrl: entry.baseUrl || def.defaultBaseUrl,
      apiKey: this.getApiKey(providerId),
      showReasoning: this.config.showReasoning,
      requiresApiKey: Boolean(def.requiresApiKey),
      envApiKey: def.envApiKey || null,
    };
  }

  getRuntime() {
    return this.getProviderRuntime(this.config.provider);
  }

  async update(patch: any): Promise<any> {
    if (!patch || typeof patch !== 'object') throw new Error('Invalid settings update.');
    const next: any = {
      provider: this.config.provider,
      theme: this.config.theme,
      showReasoning: this.config.showReasoning,
      providers: {},
      mcpServers: { ...(this.config.mcpServers || {}) },
    };
    for (const [id, entry] of Object.entries(this.config.providers as Record<string, any>)) {
      next.providers[id] = { ...(entry as any) };
    }

    applyGlobalPreferences(next, patch);
    if (Object.prototype.hasOwnProperty.call(patch, 'mcpServers')) {
      if (!patch.mcpServers || typeof patch.mcpServers !== 'object' || Array.isArray(patch.mcpServers)) {
        throw new Error('mcpServers must be an object keyed by server name.');
      }
      next.mcpServers = patch.mcpServers;
    }
    const targetId = Object.prototype.hasOwnProperty.call(patch, 'providerId') ? patch.providerId : next.provider;
    if (typeof targetId !== 'string' || !this.registry.has(targetId)) {
      throw new Error(`Unknown provider: ${String(targetId)}`);
    }
    const target = { ...(next.providers[targetId] || defaultProviderEntry(this.registry.get(targetId))) };
    if (applyProviderPatch(target, patch, this)) next.providers[targetId] = target;

    const previous = this.config;
    this.config = next;
    try {
      await this.persist();
    } catch (err) {
      this.config = previous;
      throw new Error(`Could not save settings: ${err.message}`);
    }
    return this.getPublic();
  }
}

module.exports = { ProviderSettingsStore, normalizeBaseUrl };
