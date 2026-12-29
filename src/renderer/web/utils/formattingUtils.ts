export function basename(p) {
  if (!p) return '';
  const parts = String(p).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

export function cleanError(err) {
  let message = err && err.message ? err.message : String(err);
  message = message.replace(/^Error invoking remote method '[^']+':\s*/, '');
  message = message.replace(/^Error:\s*/, '');
  return message;
}

export function makeRunId() {
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

export function formatCost(cost) {
  if (!Number.isFinite(cost)) return '';
  if (cost === 0) return '$0.00';
  if (cost < 0.01) {
    return `$${cost.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`;
  }
  return `$${cost.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function truncateText(text, max) {
  const value = String(text ?? '');
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n… [${value.length.toLocaleString()} characters total]`;
}

export function formatRelativeTime(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const diff = Date.now() - time;
  if (diff < 0) return 'just now';
  const seconds = Math.floor(diff / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  try {
    return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function deriveChatTitle(text) {
  const oneLine = String(text || '').replace(/\s+/g, ' ').trim();
  if (!oneLine) return 'New chat';
  if (oneLine.length <= 64) return oneLine;
  return `${oneLine.slice(0, 63).trimEnd()}…`;
}

export function toolSummary(name, args) {
  if (!args || typeof args !== 'object') return '';
  if (name === 'run_command' && typeof args.command === 'string') {
    return args.command.replace(/\s+/g, ' ').slice(0, 100);
  }
  if (typeof args.path === 'string' && typeof args.query === 'string') {
    return `${args.path} · ${JSON.stringify(args.query)}`;
  }
  if (typeof args.query === 'string') return JSON.stringify(args.query);
  if (typeof args.path === 'string') return args.path;
  if (typeof args.url === 'string') return args.url;
  return '';
}

export function formatArgsForDisplay(name, args) {
  if (!args || typeof args !== 'object') return '';
  try {
    let display = args;
    if (name === 'write_file' && typeof args.content === 'string' && args.content.length > 1800) {
      display = {
        ...args,
        content: `${args.content.slice(0, 1800)}\n… [${args.content.length.toLocaleString()} characters total]`,
      };
    } else if (name === 'edit_file') {
      display = { ...args };
      if (typeof args.old_text === 'string' && args.old_text.length > 1400) {
        display.old_text = `${args.old_text.slice(0, 1400)}\n… [${args.old_text.length.toLocaleString()} characters total]`;
      }
      if (typeof args.new_text === 'string' && args.new_text.length > 1400) {
        display.new_text = `${args.new_text.slice(0, 1400)}\n… [${args.new_text.length.toLocaleString()} characters total]`;
      }
    }
    return JSON.stringify(display, null, 2);
  } catch {
    return String(args);
  }
}
