'use strict';

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { TOOL_DEFINITIONS, TOOL_NAMES, executeTool } = require('./codingToolExecutor');
const { isAbortError } = require('./providers/openAiCompatibleModelClient');
const { deriveTitle, DEFAULT_TITLE } = require('./chatHistoryStore');
const { redactSecrets } = require('./secretRedactor');
const { validatePrompt } = require('./promptGuard');

const MAX_ITERATIONS = 30;
const MAX_HISTORY_MESSAGES = 240;
const MAX_STORED_REASONING_CHARS = 50_000;

function makeAbortError() {
  const err = new Error('Cancelled');
  err.name = 'AbortError';
  return err;
}

function buildSystemPrompt(workspace) {
  return [
    'You are Yet Another AI Harness (YAAH), an autonomous coding agent working inside a local project folder.',
    '',
    'Environment:',
    `- Workspace root: ${workspace}`,
    `- Platform: ${process.platform}`,
    '- Paths passed to tools are relative to the workspace root (or absolute only if they stay inside it).',
    '',
    'How to work:',
    '- Use the provided tools to explore the codebase, read files, make changes, and run commands.',
    '- Never claim you read, changed, or ran something unless a tool result confirms it.',
    '- Before editing an existing file, read the relevant part first. Prefer edit_file for targeted changes and write_file for new files or full rewrites.',
    '- After making changes, run the most relevant tests or checks when practical.',
    '- Commands are non-interactive: stdin is closed, so avoid interactive tools and long-running servers.',
    '- Tool calls run automatically. If a call fails, adapt or explain instead of retrying blindly.',
    '- Keep the final answer concise: summarize what changed, which files were touched, and what tests or commands were run.',
    '- If the request is ambiguous, make a reasonable assumption and state it briefly rather than stalling.',
  ].join('\n');
}

function parseToolArguments(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`arguments are not valid JSON (${err.message})`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('arguments must be a JSON object');
  }
  return parsed;
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const result = {};
  for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens', 'cost', 'prompt_tokens_details', 'completion_tokens_details']) {
    if (usage[key] !== undefined) result[key] = usage[key];
  }
  return Object.keys(result).length > 0 ? result : null;
}

function createFooter() {
  return { model: null, totalTokens: 0, cost: 0, hasCost: false };
}

function addUsageToFooter(footer, usage) {
  if (!usage) return;
  const total = Number(usage.total_tokens);
  if (Number.isFinite(total) && total > 0) {
    footer.totalTokens += total;
  } else {
    footer.totalTokens += (Number(usage.prompt_tokens) || 0) + (Number(usage.completion_tokens) || 0);
  }
  const cost = Number(usage.cost);
  if (Number.isFinite(cost)) {
    footer.cost += cost;
    footer.hasCost = true;
  }
}

function toApiMessage(message: any): any {
  if (!message || typeof message !== 'object') return null;
  if (message.role === 'assistant') {
    const out: any = { role: 'assistant', content: typeof message.content === 'string' ? message.content : null };
    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) out.tool_calls = message.tool_calls;
    return out;
  }
  if (message.role === 'tool') {
    return {
      role: 'tool',
      tool_call_id: message.tool_call_id,
      content: typeof message.content === 'string' ? message.content : String(message.content ?? ''),
    };
  }
  if (message.role === 'user') {
    return { role: 'user', content: typeof message.content === 'string' ? message.content : String(message.content ?? '') };
  }
  return null;
}

function trimHistory(messages) {
  let trimmed = messages.slice(-MAX_HISTORY_MESSAGES);
  while (trimmed.length > 0 && trimmed[0].role === 'tool') trimmed = trimmed.slice(1);
  return trimmed;
}

function storedReasoningText(reasoningText) {
  if (!reasoningText) return '';
  return reasoningText.length > MAX_STORED_REASONING_CHARS
    ? `${reasoningText.slice(0, MAX_STORED_REASONING_CHARS)}\n… [reasoning truncated]`
    : reasoningText;
}

function assistantToolCallsMessage(response, toolCalls) {
  return {
    role: 'assistant',
    content: response.content ? response.content : null,
    tool_calls: toolCalls.map((call) => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: call.arguments || '{}' },
    })),
  };
}

const DEFAULT_CONTEXT_TOKEN_BUDGET = Number(process.env.YAAH_CONTEXT_TOKEN_BUDGET) || 60_000;

function estimateTokens(value: any): number {
  return Math.ceil(String(value ?? '').length / 4);
}

function messageTokenCost(message: any): number {
  let cost = 8 + estimateTokens(message.content);
  if (Array.isArray(message.tool_calls)) cost += estimateTokens(JSON.stringify(message.tool_calls));
  if (typeof message.tool_call_id === 'string') cost += 4;
  return cost;
}

function summarizeOmittedMessages(messages: any[]): string {
  const lines: string[] = [];
  for (const message of messages) {
    if (message.role === 'user' && typeof message.content === 'string' && message.content.trim()) {
      lines.push(`User: ${message.content.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
    } else if (message.role === 'assistant' && typeof message.content === 'string' && message.content.trim()) {
      lines.push(`Assistant: ${message.content.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
    }
    if (lines.length >= 12) break;
  }
  const summary = lines.join('\n');
  return `[Context compaction: ${messages.length} earlier messages omitted to fit the model context window.\n${summary}\nEnd of compaction summary.]`;
}

function compactMessagesForBudget(messages: any[], budgetTokens: number): { messages: any[]; omittedCount: number } {
  const total = messages.reduce((sum, message) => sum + messageTokenCost(message), 0);
  if (total <= budgetTokens) return { messages, omittedCount: 0 };
  let keepFrom = messages.length;
  let used = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const cost = messageTokenCost(messages[index]);
    if (keepFrom < messages.length && used + cost > Math.max(1000, Math.floor(budgetTokens * 0.85))) break;
    used += cost;
    keepFrom = index;
  }
  while (keepFrom < messages.length && messages[keepFrom].role === 'tool') keepFrom += 1;
  if (keepFrom <= 0) return { messages, omittedCount: 0 };
  const omitted = messages.slice(0, keepFrom);
  const kept = messages.slice(keepFrom);
  return {
    messages: [{ role: 'user', content: summarizeOmittedMessages(omitted) }, ...kept],
    omittedCount: omitted.length,
  };
}

function isFallbackWorthyError(error: any): boolean {
  const status = Number(error && error.status);
  if ([404, 429, 500, 502, 503, 504].includes(status)) return true;
  const message = String((error && error.message) || '');
  return /no endpoints|not support tools|rate limit|overloaded|unavailable|timed out/i.test(message);
}

class CodingAgentSession {
  configStore: any;
  chatStore: any;
  providerRegistry: any;
  emitSink: (event: any) => void;
  maxIterations: number;
  current: any;

  checkpointService: any;
  mcpClientManager: any;

  constructor({ configStore, chatStore, providerRegistry, checkpointService = null, mcpClientManager = null, emit = () => {}, maxIterations = MAX_ITERATIONS }: any) {
    this.checkpointService = checkpointService;
    this.mcpClientManager = mcpClientManager;
    this.configStore = configStore;
    this.chatStore = chatStore;
    this.providerRegistry = providerRegistry;
    this.emitSink = emit;
    this.maxIterations = maxIterations;
    this.current = null;
  }

  isRunning() {
    return Boolean(this.current);
  }

  _validateRequest(chatId, text) {
    if (this.current) return { error: 'A turn is already running. Wait for it to finish or stop it first.' };
    if (typeof text !== 'string' || text.trim() === '') return { error: 'Message must not be empty.' };
    if (text.length > 200_000) return { error: 'Message is too long.' };
    const promptCheck = validatePrompt(text);
    if (!promptCheck.allowed) return { error: `Prompt blocked by safety filter: ${promptCheck.reason}.` };
    const chat = this.chatStore.get(chatId);
    if (!chat) return { error: 'Chat not found. Start a new chat to choose a folder.' };
    return { chat };
  }

  _resolveRuntime(chat) {
    let runtime;
    let providerDef;
    try {
      runtime = this.configStore.getRuntime();
      providerDef = this.providerRegistry.get(runtime.provider);
    } catch (err) {
      return { error: err.message || String(err) };
    }
    if (providerDef.requiresApiKey && !runtime.apiKey) {
      return {
        error: `No API key configured for ${providerDef.label}. Open Settings to add one, or set ${providerDef.envApiKey || 'the provider API key'} in the environment.`,
      };
    }
    if (!runtime.model) return { error: 'No model selected. Open Settings to choose a model.' };
    if (!chat.workspace) return { error: 'This chat has no workspace folder. Start a new chat to choose one.' };
    runtime.fallbackModels = Array.isArray(providerDef.fallbackModels) ? providerDef.fallbackModels : [];
    return { runtime };
  }

  _reserveActiveRun(chat, runId) {
    const rid = typeof runId === 'string' && runId.length > 0 && runId.length <= 128 ? runId : `run-${crypto.randomUUID()}`;
    const controller = new AbortController();
    let resolveDone;
    const done = new Promise((resolve) => {
      resolveDone = resolve;
    });
    const active = { runId: rid, chatId: chat.id, controller, done };
    this.current = active;
    const emit = (event) => {
      try {
        this.emitSink({ runId: rid, chatId: chat.id, ...event });
      } catch {
      }
    };
    return { active, rid, emit, resolveDone };
  }

  async _workspaceExists(workspace) {
    try {
      const stat = await fs.stat(workspace);
      return stat.isDirectory();
    } catch {
      return false;
    }
  }

  async _commitCompletedTurn(chat, workingMessages, text) {
    const finalMessages = trimHistory(workingMessages);
    const title = chat.title === DEFAULT_TITLE || !chat.title ? deriveTitle(text) : undefined;
    try {
      await this.chatStore.commitTurn(chat.id, finalMessages, { title });
    } catch (err) {
      console.error('[yaah] failed to persist chat turn:', err);
    }
  }

  async send({ chatId, runId, text }) {
    const request = this._validateRequest(chatId, text);
    if (request.error) return { status: 'error', error: request.error };
    const { chat } = request;

    const runtimeCheck = this._resolveRuntime(chat);
    if (runtimeCheck.error) return { status: 'error', error: runtimeCheck.error };
    const { runtime } = runtimeCheck;

    const { active, emit, resolveDone } = this._reserveActiveRun(chat, runId);
    try {
      if (!(await this._workspaceExists(chat.workspace))) {
        return { status: 'error', error: `Workspace folder does not exist: ${chat.workspace}` };
      }
      if (active.controller.signal.aborted) return { status: 'cancelled' };

      const workingMessages = chat.messages.slice();
      workingMessages.push({ role: 'user', content: text });

      try {
        const client = this.providerRegistry.createClient(runtime.provider, {
          apiKey: runtime.apiKey,
          baseUrl: runtime.baseUrl,
        });
        await this._runAgentLoop({
          active,
          workspace: chat.workspace,
          runtime,
          client,
          emit,
          signal: active.controller.signal,
          messages: workingMessages,
        });
        await this._commitCompletedTurn(chat, workingMessages, text);
        return { status: 'complete' };
      } catch (err) {
        if (isAbortError(err) || active.controller.signal.aborted) return { status: 'cancelled' };
        console.error('[yaah] agent error:', err);
        return { status: 'error', error: err && err.message ? err.message : String(err) };
      }
    } finally {
      if (this.current === active) this.current = null;
      resolveDone();
    }
  }

  async _runModelStep({ client, runtime, systemPrompt, messages, emit, signal, mcpTools = [] }: any): Promise<any> {
    const budget = Math.max(4000, DEFAULT_CONTEXT_TOKEN_BUDGET - estimateTokens(systemPrompt) - 2500);
    const compacted = compactMessagesForBudget(messages, budget);
    if (compacted.omittedCount > 0) {
      emit({ type: 'context_compacted', omitted: compacted.omittedCount });
    }
    const candidates = [runtime.model, ...(runtime.fallbackModels || [])].filter(
      (model: any, index: number, all: any[]) => model && all.indexOf(model) === index,
    );
    let lastError: any = null;
    for (let index = 0; index < candidates.length; index += 1) {
      let stepReasoning = '';
      let emitted = false;
      try {
        const response = await client.chatStream({
          model: candidates[index],
          messages: [{ role: 'system', content: systemPrompt }, ...compacted.messages.map(toApiMessage).filter(Boolean)],
          tools: [...TOOL_DEFINITIONS, ...mcpTools],
          signal,
          onDelta: (delta: any) => {
            emitted = true;
            emit({ type: 'assistant_delta', delta });
          },
          onReasoningDelta: (delta: any) => {
            if (typeof delta !== 'string' || delta.length === 0) return;
            stepReasoning += delta;
            emit({ type: 'reasoning_delta', delta });
          },
        });
        if (signal.aborted) throw makeAbortError();
        if (stepReasoning.length === 0 && typeof response.reasoning === 'string' && response.reasoning.length > 0) {
          stepReasoning = response.reasoning;
          emit({ type: 'reasoning_delta', delta: response.reasoning });
        }
        return { response, stepReasoning };
      } catch (err) {
        lastError = err;
        if (isAbortError(err) || signal.aborted) throw err;
        if (index < candidates.length - 1 && !emitted && isFallbackWorthyError(err)) {
          emit({ type: 'model_fallback', from: candidates[index], to: candidates[index + 1] });
          continue;
        }
        throw err;
      }
    }
    throw lastError || new Error('No fallback model available.');
  }

  _finishWithAssistantMessage({ messages, response, footer, reasoningText, emit }) {
    let finalContent = typeof response.content === 'string' ? response.content : '';
    if (finalContent.trim() === '') {
      finalContent = '(No response content.)';
      emit({ type: 'assistant_delta', delta: finalContent });
    }
    const meta: any = { footer: { ...footer } };
    const storedReasoning = storedReasoningText(reasoningText);
    if (storedReasoning) meta.reasoning = storedReasoning;
    messages.push({ role: 'assistant', content: finalContent, meta });
  }

  _prepareToolCall(call: any, mcpToolNames?: Set<string>) {
    let args;
    let argumentError = null;
    try {
      args = parseToolArguments(call.arguments);
    } catch (err) {
      argumentError = err.message;
      args = {};
    }
    if (!argumentError && !TOOL_NAMES.has(call.name) && !(mcpToolNames && mcpToolNames.has(call.name))) {
      argumentError = `unknown tool "${call.name}"`;
    }
    return { id: call.id, name: call.name, args, argumentError };
  }

  async _processSingleToolCall({ active, workspace, call, messages, emit, signal, mcpToolNames }: any) {
    if (signal.aborted) throw makeAbortError();
    const prepared = this._prepareToolCall(call, mcpToolNames);
    const { id, name, args } = prepared;

    if (prepared.argumentError) {
      emit({ type: 'tool_start', id, name, args: {} });
      const output = `Error: ${prepared.argumentError}.`;
      emit({ type: 'tool_result', id, name, ok: false, output, durationMs: 0 });
      messages.push({ role: 'tool', tool_call_id: id, content: redactSecrets(output) });
      return;
    }

    emit({ type: 'tool_start', id, name, args });
    if (this.checkpointService && active) {
      try {
        await this.checkpointService.captureBeforeTool({
          chatId: active.chatId,
          runId: active.runId,
          tool: name,
          args,
          workspace,
        });
      } catch (err) {
        console.error('[yaah] checkpoint failed:', err);
      }
    }
    const startedAt = Date.now();
    let ok = true;
    let output;
    try {
      if (this.mcpClientManager && this.mcpClientManager.isMcpTool(name)) {
        output = await this.mcpClientManager.callTool(name, args);
      } else {
        output = await executeTool(name, args, { workspace, signal });
      }
    } catch (err) {
      ok = false;
      output = `Error: ${err && err.message ? err.message : String(err)}`;
    }
    emit({ type: 'tool_result', id, name, ok, output, durationMs: Date.now() - startedAt });
    messages.push({ role: 'tool', tool_call_id: id, content: redactSecrets(output) });
    if (signal.aborted) throw makeAbortError();
  }

  async _processToolCalls({ active, workspace, toolCalls, messages, emit, signal, mcpToolNames }: any) {
    for (const call of toolCalls) {
      await this._processSingleToolCall({ active, workspace, call, messages, emit, signal, mcpToolNames });
    }
  }

  async _runAgentLoop({ active, workspace, runtime, client, emit, signal, messages }: any) {
    const systemPrompt = buildSystemPrompt(workspace);
    const footer = createFooter();
    let reasoningText = '';

    for (let iteration = 0; iteration < this.maxIterations; iteration += 1) {
      if (signal.aborted) throw makeAbortError();
      let mcpTools: any[] = [];
      if (this.mcpClientManager) {
        try {
          mcpTools = await this.mcpClientManager.getToolDefinitions();
        } catch {}
      }
      const mcpToolNames = new Set<string>(mcpTools.map((tool: any) => tool.function.name));
      const { response, stepReasoning } = await this._runModelStep({
        client,
        runtime,
        systemPrompt,
        messages,
        emit,
        signal,
        mcpTools,
      });
      reasoningText += stepReasoning;

      const toolCalls = Array.isArray(response.toolCalls) ? response.toolCalls : [];
      const usage = normalizeUsage(response.usage);
      const stepModel = response.model || runtime.model;
      footer.model = stepModel;
      addUsageToFooter(footer, usage);
      emit({
        type: 'step_complete',
        model: stepModel,
        finishReason: response.finishReason || null,
        toolCallCount: toolCalls.length,
        usage,
      });

      if (toolCalls.length === 0) {
        this._finishWithAssistantMessage({ messages, response, footer, reasoningText, emit });
        return;
      }

      messages.push(assistantToolCallsMessage(response, toolCalls));
      await this._processToolCalls({ active, workspace, toolCalls, messages, emit, signal, mcpToolNames });
    }

    throw new Error(`Stopped after ${this.maxIterations} steps to avoid an endless loop.`);
  }

  cancel(runId) {
    const active = this.current;
    if (!active) return Promise.resolve({ cancelled: false });
    if (runId && active.runId !== runId) return Promise.resolve({ cancelled: false });
    active.controller.abort();
    return active.done.then(() => ({ cancelled: true }));
  }
}

module.exports = {
  CodingAgentSession,
  buildSystemPrompt,
  parseToolArguments,
  trimHistory,
  toApiMessage,
};
