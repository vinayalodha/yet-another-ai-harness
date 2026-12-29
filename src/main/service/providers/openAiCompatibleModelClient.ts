'use strict';

const { readServerSentEventStream } = require('./serverSentEventStreamReader');

class ProviderError extends Error {
  status: any;
  code: any;
  body: any;
  provider: any;

  constructor(message: any, { status, code, body, provider }: any = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.code = code;
    this.body = body;
    this.provider = provider;
  }
}

function isAbortError(err) {
  return Boolean(err) && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
}

function extractErrorMessage(bodyText: any): string {
  if (!bodyText) return '';
  try {
    const parsed = JSON.parse(bodyText);
    const err = parsed && parsed.error;
    if (err && typeof err === 'object') {
      return typeof err.message === 'string' ? err.message : JSON.stringify(err);
    }
    if (typeof err === 'string') return err;
    if (parsed && typeof parsed.message === 'string') return parsed.message;
  } catch {
  }
  return bodyText.replace(/\s+/g, ' ').trim().slice(0, 1000);
}

function httpErrorPrefix(providerName: any, status: any): string {
  const name = providerName || 'Provider';
  if (status === 401) return `${name} authentication failed (HTTP 401)`;
  if (status === 402) return `${name} reported insufficient credits (HTTP 402)`;
  if (status === 429) return `${name} rate limit reached (HTTP 429)`;
  if (status === 404) return `${name} model or endpoint not found (HTTP 404)`;
  return `${name} request failed (HTTP ${status})`;
}

async function errorFromResponse(response: any, providerName: any): Promise<any> {
  let text = '';
  try {
    text = await response.text();
  } catch {
  }
  const detail = extractErrorMessage(text);
  const prefix = httpErrorPrefix(providerName, response.status);
  return new ProviderError(detail ? `${prefix}: ${detail}` : prefix, {
    status: response.status,
    body: text,
    provider: providerName,
  });
}

function buildChatRequestBody({ model, messages, tools, usageMode }: any): any {
  const body: any = { model, messages, stream: true };
  if (usageMode === 'openrouter') body.usage = { include: true };
  else if (usageMode === 'openai') body.stream_options = { include_usage: true };
  if (Array.isArray(tools) && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  return body;
}

function reasoningPieceFromDelta(delta: any): string {
  if (typeof delta.reasoning === 'string' && delta.reasoning.length > 0) return delta.reasoning;
  if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
    return delta.reasoning_content;
  }
  if (!Array.isArray(delta.reasoning_details)) return '';
  let piece = '';
  for (const detail of delta.reasoning_details) {
    if (detail && typeof detail.text === 'string' && detail.text) piece += detail.text;
  }
  return piece;
}

function accumulateToolCallDelta(toolCallMap: Map<any, any>, partial: any): void {
  if (!partial) return;
  const index = Number.isInteger(partial.index) ? partial.index : 0;
  let accumulator = toolCallMap.get(index);
  if (!accumulator) {
    accumulator = { id: '', name: '', arguments: '', type: '' };
    toolCallMap.set(index, accumulator);
  }
  if (typeof partial.id === 'string' && partial.id) accumulator.id = partial.id;
  if (partial.type && !accumulator.type) accumulator.type = partial.type;
  const fn = partial.function || {};
  if (typeof fn.name === 'string' && fn.name) accumulator.name += fn.name;
  if (typeof fn.arguments === 'string' && fn.arguments) accumulator.arguments += fn.arguments;
}

function collectToolCalls(toolCallMap: Map<any, any>): any[] {
  const usedIds = new Set();
  const toolCalls = [];
  const entries = Array.from(toolCallMap.entries()).sort((a, b) => a[0] - b[0]);
  for (const [index, call] of entries) {
    if (!call.name) continue;
    let id = call.id || `call_${index}_${Math.random().toString(36).slice(2, 10)}`;
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}_${suffix}`)) suffix += 1;
      id = `${id}_${suffix}`;
    }
    usedIds.add(id);
    toolCalls.push({ id, type: 'function', name: call.name, arguments: call.arguments || '{}' });
  }
  return toolCalls;
}

function createStreamAccumulator({ model, providerName, onDelta, onReasoningDelta }: any): any {
  const state: any = {
    content: '',
    reasoning: '',
    completionId: null,
    usedModel: model,
    finishReason: null,
    usage: null,
    sawDone: false,
    toolCallMap: new Map(),
  };

  const applyStreamError = (err: any) => {
    const message = typeof err === 'string' ? err : err.message || JSON.stringify(err);
    throw new ProviderError(`${providerName} stream error: ${message}`, {
      status: typeof err === 'object' ? err.code : undefined,
      code: typeof err === 'object' ? err.code : undefined,
      provider: providerName,
    });
  };

  const applyChoice = (choice: any) => {
    if (choice.finish_reason !== undefined && choice.finish_reason !== null) {
      state.finishReason = choice.finish_reason;
    }
    const delta = choice.delta || {};
    const reasoningPiece = reasoningPieceFromDelta(delta);
    if (reasoningPiece) {
      state.reasoning += reasoningPiece;
      if (onReasoningDelta) onReasoningDelta(reasoningPiece);
    }
    if (typeof delta.content === 'string' && delta.content.length > 0) {
      state.content += delta.content;
      if (onDelta) onDelta(delta.content);
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const partial of delta.tool_calls) accumulateToolCallDelta(state.toolCallMap, partial);
    }
  };

  const handleEventData = (rawData: any) => {
    const data = rawData.trim();
    if (!data) return;
    if (data === '[DONE]') {
      state.sawDone = true;
      return;
    }
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new ProviderError('Received a malformed streaming chunk.', {
        code: 'INVALID_STREAM',
        body: data.slice(0, 500),
        provider: providerName,
      });
    }
    if (payload && payload.error) applyStreamError(payload.error);
    if (payload && typeof payload.id === 'string') state.completionId = payload.id;
    if (payload && typeof payload.model === 'string') state.usedModel = payload.model;
    if (payload && payload.usage) state.usage = payload.usage;
    const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : null;
    if (choice) applyChoice(choice);
  };

  return { state, handleEventData };
}

function delay(ms: number, signal: any): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

class OpenAiCompatibleModelClient {
  apiKey: string;
  baseUrl: string;
  providerName: string;
  extraHeaders: any;
  usageMode: string;

  constructor({
    apiKey = '',
    baseUrl,
    providerName = 'Provider',
    extraHeaders = {},
    usageMode = 'none',
    defaultBaseUrl = 'https://api.openai.com/v1',
  }: any = {}) {
    this.apiKey = apiKey || '';
    this.baseUrl = String(baseUrl || defaultBaseUrl).replace(/\/+$/, '');
    this.providerName = providerName;
    this.extraHeaders = extraHeaders;
    this.usageMode = usageMode;
  }

  headers(extra: any = {}): any {
    const headers = { 'Content-Type': 'application/json', ...this.extraHeaders, ...extra };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    return headers;
  }

  async requestJson(pathname: string, options: any): Promise<any> {
    let response;
    try {
      response = await fetch(`${this.baseUrl}${pathname}`, options);
    } catch (err) {
      throw new ProviderError(`Could not reach ${this.providerName}: ${err.message}`, {
        code: 'NETWORK_ERROR',
        provider: this.providerName,
      });
    }
    if (!response.ok) throw await errorFromResponse(response, this.providerName);
    return response;
  }

  async listModels() {
    const response = await this.requestJson('/models', { method: 'GET', headers: this.headers() });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new ProviderError(`${this.providerName} returned an invalid models response.`, {
        code: 'INVALID_RESPONSE',
        provider: this.providerName,
      });
    }
    const models = Array.isArray(data && data.data) ? data.data : [];
    return models
      .filter((model) => model && typeof model.id === 'string')
      .map((model) => ({ id: model.id, name: typeof model.name === 'string' ? model.name : model.id }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async openChatStream(body: any, signal: any): Promise<any> {
    const serialized = JSON.stringify(body);
    const maxAttempts = 3;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let response;
      try {
        response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: this.headers(),
          body: serialized,
          signal,
        });
      } catch (err) {
        if (isAbortError(err) || (signal && signal.aborted)) throw err;
        if (attempt < maxAttempts - 1) {
          await delay(400 * 2 ** attempt, signal);
          continue;
        }
        throw new ProviderError(`Could not reach ${this.providerName}: ${err.message}`, {
          code: 'NETWORK_ERROR',
          provider: this.providerName,
        });
      }
      if (!response.ok) {
        if (isRetryableStatus(response.status) && attempt < maxAttempts - 1) {
          try {
            await response.body?.cancel();
          } catch {}
          await delay(400 * 2 ** attempt, signal);
          continue;
        }
        throw await errorFromResponse(response, this.providerName);
      }
      if (!response.body) {
        throw new ProviderError(`${this.providerName} returned an empty response stream.`, {
          code: 'EMPTY_STREAM',
          provider: this.providerName,
        });
      }
      return response.body;
    }
    throw new ProviderError(`Could not reach ${this.providerName}.`, { code: 'NETWORK_ERROR', provider: this.providerName });
  }

  async chatStream({ model, messages, tools, signal, onDelta, onReasoningDelta }: any): Promise<any> {
    if (!model) throw new ProviderError('No model selected.', { provider: this.providerName });
    const body = buildChatRequestBody({ model, messages, tools, usageMode: this.usageMode });
    const responseBody = await this.openChatStream(body, signal);
    const accumulator = createStreamAccumulator({
      model,
      providerName: this.providerName,
      onDelta,
      onReasoningDelta,
    });

    try {
      await readServerSentEventStream(responseBody, accumulator.handleEventData, { inactivityTimeoutMs: 90_000 });
    } catch (err) {
      if (isAbortError(err) || (signal && signal.aborted)) throw err;
      if (err instanceof ProviderError) throw err;
      if (/timed out due to inactivity/i.test(err.message)) {
        throw new ProviderError(`${this.providerName} stream timed out due to inactivity.`, {
          code: 'STREAM_TIMEOUT',
          provider: this.providerName,
        });
      }
      throw new ProviderError(`Lost connection to ${this.providerName} while streaming: ${err.message}`, {
        code: 'STREAM_ERROR',
        provider: this.providerName,
      });
    }

    const { state } = accumulator;
    return {
      id: state.completionId,
      model: state.usedModel,
      content: state.content,
      reasoning: state.reasoning,
      toolCalls: collectToolCalls(state.toolCallMap),
      finishReason: state.finishReason,
      usage: state.usage,
      sawDone: state.sawDone,
    };
  }
}

module.exports = {
  OpenAiCompatibleModelClient,
  ProviderError,
  isAbortError,
  buildChatRequestBody,
  reasoningPieceFromDelta,
  accumulateToolCallDelta,
  collectToolCalls,
};
