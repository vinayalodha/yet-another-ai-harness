'use strict';

const { OpenAiCompatibleModelClient, ProviderError, isAbortError } = require('./openAiCompatibleModelClient');

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';

class OpenRouterModelClient extends OpenAiCompatibleModelClient {
  constructor({ apiKey = '', baseUrl }: any = {}) {
    const extraHeaders = { 'X-Title': 'Yet Another AI Harness' };
    if (process.env.OPENROUTER_REFERER) extraHeaders['HTTP-Referer'] = process.env.OPENROUTER_REFERER;
    super({
      apiKey,
      baseUrl: baseUrl || process.env.OPENROUTER_BASE_URL || DEFAULT_BASE_URL,
      defaultBaseUrl: DEFAULT_BASE_URL,
      providerName: 'OpenRouter',
      usageMode: 'openrouter',
      extraHeaders,
    });
  }
}
const OpenRouterError = ProviderError;

module.exports = {
  DEFAULT_BASE_URL,
  OpenRouterModelClient,
  OpenRouterError,
  isAbortError,
};
