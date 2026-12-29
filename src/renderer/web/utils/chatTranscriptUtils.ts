function parseArgs(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function inferToolOutcome(name, output) {
  const text = typeof output === 'string' ? output : '';
  const denied = /denied by the user/i.test(text);
  const error = !denied && (/^Error:/i.test(text) || (name === 'run_command' && /Exit code:\s*(?!0\b)/.test(text)));
  if (denied) return { state: 'error', label: 'Denied' };
  if (error) return { state: 'error', label: name === 'run_command' ? 'Failed' : 'Error' };
  return { state: 'done', label: 'Done' };
}
export function buildTranscript(messages) {
  const turns = [];
  let currentAssistant = null;
  const toolsById = new Map();

  const ensureAssistant = (index) => {
    if (!currentAssistant) {
      currentAssistant = {
        id: `assistant-${index}`,
        role: 'assistant',
        blocks: [],
        footer: null,
        live: false,
        status: 'complete',
      };
      turns.push(currentAssistant);
      toolsById.clear();
    }
    return currentAssistant;
  };

  (Array.isArray(messages) ? messages : []).forEach((message, index) => {
    if (!message || typeof message !== 'object') return;
    if (message.role === 'user') {
      turns.push({
        id: `user-${index}`,
        role: 'user',
        text: typeof message.content === 'string' ? message.content : '',
      });
      currentAssistant = null;
      toolsById.clear();
      return;
    }

    if (message.role === 'assistant') {
      const assistant = ensureAssistant(index);
      if (message.meta && message.meta.footer) {
        assistant.footer = { ...message.meta.footer };
      }
      if (message.meta && typeof message.meta.reasoning === 'string' && message.meta.reasoning) {
        assistant.reasoning = message.meta.reasoning;
      }
      if (typeof message.content === 'string' && message.content.trim()) {
        assistant.blocks.push({ type: 'text', text: message.content, open: false });
      }
      if (Array.isArray(message.tool_calls)) {
        for (const call of message.tool_calls) {
          if (!call || !call.function) continue;
          const id = call.id || `tool-${index}-${assistant.blocks.length}`;
          const name = call.function.name || 'tool';
          const block = {
            type: 'tool',
            id,
            name,
            args: parseArgs(call.function.arguments),
            state: 'running',
            output: '',
            durationMs: null,
            label: 'Running…',
          };
          assistant.blocks.push(block);
          toolsById.set(id, block);
        }
      }
      return;
    }

    if (message.role === 'tool') {
      const block = toolsById.get(message.tool_call_id);
      if (!block) return;
      const output = typeof message.content === 'string' ? message.content : '';
      const outcome = inferToolOutcome(block.name, output);
      block.output = output;
      block.state = outcome.state;
      block.label = outcome.label;
    }
  });

  return turns.filter((turn) => turn.role === 'user' || turn.blocks.length > 0);
}

export function createLiveTurn({ chatId, runId, userText }) {
  return {
    chatId,
    runId,
    userText,
    blocks: [],
    footer: { model: null, totalTokens: 0, cost: 0, hasCost: false },
    status: 'running',
    live: true,
  };
}

function ensureToolBlock(turn, id, name, args) {
  let block = turn.blocks.find((item) => item.type === 'tool' && item.id === id);
  if (!block) {
    block = {
      type: 'tool',
      id,
      name: name || 'tool',
      args: args && typeof args === 'object' ? args : {},
      state: 'running',
      output: '',
      durationMs: null,
      label: 'Running…',
    };
    turn.blocks.push(block);
  } else if (args && typeof args === 'object' && Object.keys(args).length > 0) {
    block.args = args;
  }
  return block;
}
export function applyAgentEventToTurn(turn, event) {
  const next = {
    ...turn,
    blocks: turn.blocks.map((block) => ({ ...block })),
    footer: { ...turn.footer },
  };
  const last = next.blocks[next.blocks.length - 1];

  if (event.type === 'reasoning_delta') {
    if (typeof event.delta !== 'string' || event.delta.length === 0) return next;
    if (!last || last.type !== 'reasoning' || !last.open) {
      next.blocks.push({ type: 'reasoning', text: event.delta, open: true });
    } else {
      last.text += event.delta;
    }
    return next;
  }

  if (event.type === 'assistant_delta') {
    if (typeof event.delta !== 'string' || event.delta.length === 0) return next;
    if (last && last.type === 'reasoning' && last.open) last.open = false;
    if (!last || last.type !== 'text' || !last.open) {
      next.blocks.push({ type: 'text', text: event.delta, open: true });
    } else {
      last.text += event.delta;
    }
    return next;
  }

  if (event.type === 'step_complete') {
    for (const block of next.blocks) {
      if (block.open) block.open = false;
    }
    if (event.model) next.footer.model = event.model;
    if (event.usage) {
      const total = Number(event.usage.total_tokens);
      if (Number.isFinite(total) && total > 0) {
        next.footer.totalTokens += total;
      } else {
        next.footer.totalTokens += (Number(event.usage.prompt_tokens) || 0) + (Number(event.usage.completion_tokens) || 0);
      }
      const cost = Number(event.usage.cost);
      if (Number.isFinite(cost)) {
        next.footer.cost += cost;
        next.footer.hasCost = true;
      }
    }
    return next;
  }

  if (event.type === 'tool_start') {
    const block = ensureToolBlock(next, event.id, event.name, event.args);
    block.state = 'running';
    block.label = 'Running…';
    return next;
  }

  if (event.type === 'tool_result') {
    const block = ensureToolBlock(next, event.id, event.name, {});
    const ok = Boolean(event.ok);
    block.output = typeof event.output === 'string' ? event.output : String(event.output ?? '');
    block.durationMs = Number.isFinite(event.durationMs) ? event.durationMs : null;
    block.state = ok ? 'done' : 'error';
    block.label = ok ? 'Done' : event.name === 'run_command' ? 'Failed' : 'Error';
    return next;
  }

  return next;
}

export function finalizeLiveTurn(turn, result) {
  const status = result && result.status === 'cancelled' ? 'cancelled' : 'error';
  const next = {
    ...turn,
    blocks: turn.blocks.map((block) => ({ ...block })),
    footer: { ...turn.footer },
    status,
    live: false,
  };

  for (const block of next.blocks) {
    if (block.open) block.open = false;
    if (block.type !== 'tool' || block.state !== 'running') continue;
    block.state = 'error';
    block.label = status === 'cancelled' ? 'Stopped' : 'Failed';
    if (!block.output) {
      block.output =
        status === 'cancelled'
          ? 'The run was stopped before this tool finished.'
          : 'The run ended before this tool produced a result.';
    }
  }

  if (status === 'cancelled') {
    next.blocks.push({ type: 'notice', kind: 'info', text: 'Run stopped.' });
  } else {
    next.blocks.push({
      type: 'notice',
      kind: 'error',
      text: (result && result.error) || 'The agent returned an unknown error.',
    });
  }
  return next;
}

