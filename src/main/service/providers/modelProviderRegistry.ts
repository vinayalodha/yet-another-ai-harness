'use strict';

const { OpenRouterModelClient } = require('./openRouterModelClient');
const { OpenAiCompatibleModelClient } = require('./openAiCompatibleModelClient');

const DEFAULT_OPENAI_COMPATIBLE_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_COMPATIBLE_MODEL = 'gpt-4.1-mini';
const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:7b';
const BUILTIN_PROVIDERS = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Use models from many providers through one OpenRouter API key.',
    requiresApiKey: true,
    apiKeyUrl: 'https://openrouter.ai/keys',
    apiKeyPlaceholder: 'sk-or-v1-…',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/auto',
    baseUrlEditable: false,
    envApiKey: 'OPENROUTER_API_KEY',
    envBaseUrl: 'OPENROUTER_BASE_URL',
    fallbackModels: ['openrouter/auto'],
    createClient({ apiKey, baseUrl }) {
      return new OpenRouterModelClient({ apiKey, baseUrl });
    },
  },
  {
    id: 'ollama',
    label: 'Ollama',
    description: 'Run local models with Ollama through its OpenAI-compatible API.',
    requiresApiKey: false,
    apiKeyUrl: null,
    apiKeyPlaceholder: 'Optional (Ollama usually needs no key)',
    defaultBaseUrl: DEFAULT_OLLAMA_BASE_URL,
    defaultModel: DEFAULT_OLLAMA_MODEL,
    baseUrlEditable: true,
    envApiKey: 'OLLAMA_API_KEY',
    envBaseUrl: 'OLLAMA_BASE_URL',
    createClient({ apiKey, baseUrl }) {
      return new OpenAiCompatibleModelClient({
        apiKey,
        baseUrl: baseUrl || DEFAULT_OLLAMA_BASE_URL,
        defaultBaseUrl: DEFAULT_OLLAMA_BASE_URL,
        providerName: 'Ollama API',
        usageMode: 'none',
      });
    },
  },
  {
    id: 'openai-compatible',
    label: 'OpenAI-compatible',
    description: 'OpenAI, local servers such as Ollama or LM Studio, and gateways that implement /chat/completions.',
    requiresApiKey: false,
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    apiKeyPlaceholder: 'sk-… (optional for local servers)',
    defaultBaseUrl: DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
    defaultModel: DEFAULT_OPENAI_COMPATIBLE_MODEL,
    baseUrlEditable: true,
    envApiKey: 'OPENAI_API_KEY',
    envBaseUrl: 'OPENAI_BASE_URL',
    createClient({ apiKey, baseUrl }) {
      return new OpenAiCompatibleModelClient({
        apiKey,
        baseUrl: baseUrl || DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
        defaultBaseUrl: DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
        providerName: 'OpenAI-compatible API',
        usageMode: 'openai',
      });
    },
  },
];

function publicProviderInfo(def: any): any {
  return {
    id: def.id,
    label: def.label,
    description: def.description,
    requiresApiKey: Boolean(def.requiresApiKey),
    apiKeyUrl: def.apiKeyUrl || null,
    apiKeyPlaceholder: def.apiKeyPlaceholder || '',
    defaultBaseUrl: def.defaultBaseUrl || '',
    defaultModel: def.defaultModel || '',
    baseUrlEditable: Boolean(def.baseUrlEditable),
    envApiKey: def.envApiKey || null,
    envBaseUrl: def.envBaseUrl || null,
    fallbackModels: Array.isArray(def.fallbackModels) ? def.fallbackModels : [],
  };
}

class ModelProviderRegistry {
  providers: Map<string, any>;

  constructor(providers: any[] = BUILTIN_PROVIDERS) {
    this.providers = new Map();
    for (const def of providers) this.register(def);
  }

  register(def: any): this {
    if (!def || typeof def.id !== 'string' || !def.id) throw new Error('Provider definition needs an id.');
    if (typeof def.createClient !== 'function') throw new Error(`Provider "${def.id}" needs a createClient() function.`);
    this.providers.set(def.id, def);
    return this;
  }

  has(id: any): boolean {
    return this.providers.has(id);
  }

  get(id: any): any {
    const def = this.providers.get(id);
    if (!def) throw new Error(`Unknown provider: ${id}`);
    return def;
  }

  list() {
    return Array.from(this.providers.values()).map(publicProviderInfo);
  }

  ids() {
    return Array.from(this.providers.keys());
  }

  getDefaultBaseUrl(id) {
    return this.get(id).defaultBaseUrl || '';
  }

  getDefaultModel(id) {
    return this.get(id).defaultModel || '';
  }

  getEnvApiKeyName(id) {
    return this.get(id).envApiKey || null;
  }

  getEnvBaseUrlName(id) {
    return this.get(id).envBaseUrl || null;
  }

  createClient(id: any, config: any = {}): any {
    return this.get(id).createClient(config);
  }
}

const providerRegistry = new ModelProviderRegistry();

module.exports = {
  BUILTIN_PROVIDERS,
  DEFAULT_OPENAI_COMPATIBLE_BASE_URL,
  DEFAULT_OPENAI_COMPATIBLE_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  ModelProviderRegistry,
  providerRegistry,
  publicProviderInfo,
};
