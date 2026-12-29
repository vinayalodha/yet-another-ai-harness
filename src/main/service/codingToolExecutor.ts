'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const READ_ONLY_TOOLS = new Set(['list_files', 'read_file', 'search_files']);

const IGNORED_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  '.idea',
  '.vscode',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '.parcel-cache',
  '.turbo',
  '.venv',
  'venv',
  'env',
  '__pycache__',
  'target',
]);

const MAX_READ_LINES = 400;
const MAX_READ_CHARS = 60_000;
const MAX_WRITE_BYTES = 2 * 1024 * 1024;
const MAX_SEARCH_FILE_BYTES = 1024 * 1024;
const MAX_SEARCH_FILES = 5_000;
const MAX_OUTPUT_CHARS = 20_000;

const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description:
        'List files and directories in the workspace. Use this to get oriented before reading files.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Directory to list, relative to the workspace root. Defaults to ".".',
          },
          max_depth: {
            type: 'integer',
            description: 'How many directory levels to show (1-5). Defaults to 3.',
          },
          limit: {
            type: 'integer',
            description: 'Maximum number of entries to return (1-1000). Defaults to 250.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description:
        'Read a UTF-8 text file from the workspace, returned with line numbers. Defaults to the first 400 lines; use start_line and end_line to read more.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'File path relative to the workspace root.',
          },
          start_line: {
            type: 'integer',
            description: 'First line to return (1-indexed). Defaults to 1.',
          },
          end_line: {
            type: 'integer',
            description: 'Last line to return (inclusive). Defaults to start_line + 399.',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        'Create a new file or completely overwrite an existing file with the given content. Parent directories are created automatically.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'File path relative to the workspace root.',
          },
          content: {
            type: 'string',
            description: 'Full file content to write.',
          },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description:
        'Edit an existing text file by replacing an exact substring. old_text must match exactly once unless replace_all is true. Read the file first so the match is accurate.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'File path relative to the workspace root.',
          },
          old_text: {
            type: 'string',
            description: 'Exact text to find and replace.',
          },
          new_text: {
            type: 'string',
            description: 'Replacement text.',
          },
          replace_all: {
            type: 'boolean',
            description: 'Replace every occurrence instead of requiring a unique match. Defaults to false.',
          },
        },
        required: ['path', 'old_text', 'new_text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_files',
      description:
        'Search text files in the workspace for a string or regular expression and return matching lines with file paths and line numbers. Common build and dependency folders are skipped.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Text or regular expression to search for.',
          },
          path: {
            type: 'string',
            description: 'File or directory to search, relative to the workspace root. Defaults to ".".',
          },
          regex: {
            type: 'boolean',
            description: 'Treat query as a JavaScript regular expression. Defaults to true.',
          },
          case_sensitive: {
            type: 'boolean',
            description: 'Match case sensitively. Defaults to false.',
          },
          max_results: {
            type: 'integer',
            description: 'Maximum matching lines to return (1-200). Defaults to 50.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description:
        'Run a non-interactive shell command in the workspace root and return its exit code, stdout, and stderr. Use for tests, builds, git, and other terminal tasks. Avoid interactive or long-running processes.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'Shell command to execute.',
          },
          timeout_ms: {
            type: 'integer',
            description: 'Timeout in milliseconds (1000-600000). Defaults to 120000.',
          },
        },
        required: ['command'],
      },
    },
  },
];

const TOOL_NAMES = new Set(TOOL_DEFINITIONS.map((tool) => tool.function.name));

class ToolError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ToolError';
  }
}

function isWithin(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function normalizeRelative(root, absPath) {
  const rel = path.relative(root, absPath);
  return (rel || '.').split(path.sep).join('/');
}

async function resolveSafe(workspace, inputPath) {
  if (typeof workspace !== 'string' || workspace.trim() === '') {
    throw new ToolError('No workspace folder is open.');
  }

  let rootReal;
  try {
    rootReal = await fs.realpath(workspace);
  } catch {
    throw new ToolError(`Workspace folder does not exist: ${workspace}`);
  }

  const rootStat = await fs.stat(rootReal);
  if (!rootStat.isDirectory()) {
    throw new ToolError(`Workspace path is not a directory: ${workspace}`);
  }

  const raw = inputPath === undefined || inputPath === null ? '.' : inputPath;
  if (typeof raw !== 'string') {
    throw new ToolError('Path must be a string.');
  }
  const cleaned = raw.trim() === '' ? '.' : raw.trim();
  if (cleaned.includes('\0')) {
    throw new ToolError('Path contains an invalid null byte.');
  }

  const candidate = path.resolve(rootReal, cleaned);
  if (!isWithin(rootReal, candidate)) {
    throw new ToolError(`Path "${cleaned}" is outside the workspace.`);
  }
  let existing = candidate;
  const tail = [];
  for (;;) {
    try {
      await fs.lstat(existing);
      break;
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      const parent = path.dirname(existing);
      if (parent === existing) break;
      tail.unshift(path.basename(existing));
      existing = parent;
    }
  }

  let realExisting;
  try {
    realExisting = await fs.realpath(existing);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new ToolError(`Cannot resolve path "${cleaned}" (it may be a broken symlink).`);
    }
    throw err;
  }

  const resolved = path.resolve(realExisting, ...tail);
  if (!isWithin(rootReal, resolved)) {
    throw new ToolError(`Path "${cleaned}" resolves outside the workspace.`);
  }

  return { root: rootReal, abs: resolved, display: normalizeRelative(rootReal, resolved) };
}

function requireString(value, name, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') {
    throw new ToolError(`${name} must be a string.`);
  }
  if (!allowEmpty && value.length === 0) {
    throw new ToolError(`${name} must not be empty.`);
  }
  return value;
}

function asInteger(value, name, { min, max, fallback }) {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value)) {
    throw new ToolError(`${name} must be an integer.`);
  }
  if (value < min || value > max) {
    throw new ToolError(`${name} must be between ${min} and ${max}.`);
  }
  return value;
}

function looksBinary(buffer) {
  const len = Math.min(buffer.length, 8192);
  for (let i = 0; i < len; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

async function listFiles(args, ctx) {
  const { abs, display } = await resolveSafe(ctx.workspace, args.path);
  const maxDepth = asInteger(args.max_depth, 'max_depth', { min: 1, max: 5, fallback: 3 });
  const limit = asInteger(args.limit, 'limit', { min: 1, max: 1000, fallback: 250 });

  const stat = await fs.stat(abs);
  if (!stat.isDirectory()) {
    throw new ToolError(`"${display}" is not a directory. Use read_file to read a file.`);
  }

  const lines = [];
  let count = 0;
  let truncated = false;

  async function walk(dirAbs, depth) {
    if (count >= limit) {
      truncated = true;
      return;
    }

    let entries;
    try {
      entries = await fs.readdir(dirAbs, { withFileTypes: true });
    } catch (err) {
      lines.push(`${'  '.repeat(depth)}[unreadable: ${err.code || err.message}]`);
      return;
    }

    entries.sort((a, b) => {
      const aDir = a.isDirectory() ? 0 : 1;
      const bDir = b.isDirectory() ? 0 : 1;
      if (aDir !== bDir) return aDir - bDir;
      return a.name.localeCompare(b.name);
    });

    for (const entry of entries) {
      if (count >= limit) {
        truncated = true;
        return;
      }
      if (entry.name === '.DS_Store') continue;
      if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;

      const indent = '  '.repeat(depth);
      if (entry.isSymbolicLink()) {
        lines.push(`${indent}${entry.name}@`);
        count += 1;
        continue;
      }
      if (entry.isDirectory()) {
        lines.push(`${indent}${entry.name}/`);
        count += 1;
        if (depth + 1 < maxDepth) {
          await walk(path.join(dirAbs, entry.name), depth + 1);
        }
      } else if (entry.isFile()) {
        lines.push(`${indent}${entry.name}`);
        count += 1;
      }
    }
  }

  await walk(abs, 0);

  const header = display === '.' ? 'Workspace files:' : `Files in ${display}:`;
  if (lines.length === 0) return `${header}\n(empty directory)`;
  const footer = truncated ? `\n[Results truncated at ${limit} entries. Narrow the path or raise limit.]` : '';
  return `${header}\n${lines.join('\n')}${footer}`;
}

async function readFile(args, ctx) {
  const { abs, display } = await resolveSafe(ctx.workspace, requireString(args.path, 'path'));
  const stat = await fs.stat(abs);
  if (stat.isDirectory()) {
    throw new ToolError(`"${display}" is a directory. Use list_files to inspect it.`);
  }
  if (!stat.isFile()) {
    throw new ToolError(`"${display}" is not a regular file.`);
  }
  if (stat.size > 5 * 1024 * 1024) {
    throw new ToolError(`"${display}" is too large to read (${stat.size} bytes).`);
  }

  const buffer = await fs.readFile(abs);
  if (looksBinary(buffer)) {
    throw new ToolError(`"${display}" appears to be a binary file.`);
  }

  const text = buffer.toString('utf8');
  if (text.length === 0) return `File: ${display}\n(empty file)`;

  const lines = text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const totalLines = lines.length;
  if (totalLines === 0) return `File: ${display}\n(empty file)`;

  const start = asInteger(args.start_line, 'start_line', { min: 1, max: 10_000_000, fallback: 1 });
  if (start > totalLines) {
    throw new ToolError(`start_line ${start} is past the end of "${display}" (${totalLines} lines).`);
  }
  const requestedEnd = asInteger(args.end_line, 'end_line', {
    min: 1,
    max: 10_000_000,
    fallback: start + MAX_READ_LINES - 1,
  });
  if (requestedEnd < start) {
    throw new ToolError('end_line must be greater than or equal to start_line.');
  }

  let end = Math.min(requestedEnd, totalLines, start + MAX_READ_LINES - 1);
  const width = String(end).length;
  const out = [];
  let chars = 0;
  let charTruncated = false;

  for (let i = start; i <= end; i += 1) {
    const line = `${String(i).padStart(width)} | ${lines[i - 1]}`;
    if (chars + line.length + 1 > MAX_READ_CHARS) {
      charTruncated = true;
      end = i - 1;
      break;
    }
    out.push(line);
    chars += line.length + 1;
  }

  if (out.length === 0) {
    throw new ToolError('The requested range produced no content.');
  }

  let result = `File: ${display} (showing lines ${start}-${end} of ${totalLines})\n${out.join('\n')}`;
  if (end < totalLines) {
    const next = end + 1;
    if (charTruncated) {
      result += `\n[Output truncated at ${MAX_READ_CHARS} characters. Continue with start_line=${next}.]`;
    } else {
      result += `\n[More lines available. Continue with start_line=${next}.]`;
    }
  }
  return result;
}

async function writeFile(args, ctx) {
  const { abs, display } = await resolveSafe(ctx.workspace, requireString(args.path, 'path'));
  const content = requireString(args.content, 'content', { allowEmpty: true });
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > MAX_WRITE_BYTES) {
    throw new ToolError(`Content is too large to write (${bytes} bytes; limit ${MAX_WRITE_BYTES}).`);
  }

  let existed = false;
  let existingStat = null;
  try {
    existingStat = await fs.stat(abs);
    existed = true;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (existingStat && existingStat.isDirectory()) {
    throw new ToolError(`"${display}" is a directory and cannot be overwritten.`);
  }

  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content, 'utf8');

  const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;
  return `${existed ? 'Overwrote' : 'Created'} ${display} (${lineCount} lines, ${bytes} bytes).`;
}

async function editFile(args, ctx) {
  const { abs, display } = await resolveSafe(ctx.workspace, requireString(args.path, 'path'));
  const oldText = requireString(args.old_text, 'old_text');
  const newText = requireString(args.new_text, 'new_text', { allowEmpty: true });
  const replaceAll = Boolean(args.replace_all);

  const stat = await fs.stat(abs);
  if (stat.isDirectory()) throw new ToolError(`"${display}" is a directory, not a file.`);
  if (stat.size > 5 * 1024 * 1024) throw new ToolError(`"${display}" is too large to edit.`);

  const buffer = await fs.readFile(abs);
  if (looksBinary(buffer)) throw new ToolError(`"${display}" appears to be a binary file.`);
  const text = buffer.toString('utf8');

  if (oldText === newText) {
    return `No changes made to ${display} (old_text and new_text are identical).`;
  }

  let occurrences = 0;
  let index = 0;
  while ((index = text.indexOf(oldText, index)) !== -1) {
    occurrences += 1;
    index += oldText.length;
  }

  if (occurrences === 0) {
    throw new ToolError(
      `old_text was not found in ${display}. Read the file again and copy the exact text, including whitespace.`,
    );
  }
  if (occurrences > 1 && !replaceAll) {
    throw new ToolError(
      `old_text matched ${occurrences} times in ${display}. Add more surrounding context to make the match unique, or set replace_all=true.`,
    );
  }

  const updated = replaceAll ? text.split(oldText).join(newText) : text.replace(oldText, newText);
  await fs.writeFile(abs, updated, 'utf8');
  const changed = replaceAll ? occurrences : 1;
  return `Edited ${display} (${changed} replacement${changed === 1 ? '' : 's'}).`;
}

function searchFilesWithRipgrep({ root, target, query, useRegex, caseSensitive, maxResults }: any): Promise<any> {
  return new Promise((resolve) => {
    const args = ['--line-number', '--no-heading', '--color', 'never', '--hidden', '--glob', '!.git/**', '--max-filesize', '1M'];
    args.push(caseSensitive ? '--case-sensitive' : '--ignore-case');
    if (!useRegex) args.push('--fixed-strings');
    args.push('--', query, target === '.' ? '.' : target);
    let child;
    try {
      child = spawn('rg', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      resolve(null);
      return;
    }
    const results: string[] = [];
    let buffer = '';
    let stderr = '';
    let truncated = false;
    let settled = false;
    const finish = (value: any) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const handleLine = (line: string) => {
      if (!line || results.length >= maxResults) return;
      const first = line.indexOf(':');
      const second = line.indexOf(':', first + 1);
      if (first <= 0 || second <= first) return;
      const filePath = line.slice(0, first).replace(/^\.\//, '');
      const lineNumber = line.slice(first + 1, second);
      if (!/^\d+$/.test(lineNumber)) return;
      const snippet = line.slice(second + 1).trim();
      results.push(`${filePath}:${lineNumber}: ${snippet.length > 400 ? `${snippet.slice(0, 400)}…` : snippet}`);
      if (results.length >= maxResults) {
        truncated = true;
        child.kill('SIGTERM');
      }
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        handleLine(buffer.slice(0, newline).replace(/\r$/, ''));
        buffer = buffer.slice(newline + 1);
      }
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', () => finish(null));
    child.on('close', (code: number | null) => {
      if (buffer) handleLine(buffer.replace(/\r$/, ''));
      if (truncated) {
        finish({ results, truncated: true });
        return;
      }
      if (code === 0 || code === 1) {
        finish({ results, truncated: false });
        return;
      }
      if (code === 2 && /unrecognized|unknown|invalid/i.test(stderr)) {
        finish(null);
        return;
      }
      finish(stderr.trim() ? null : { results, truncated: false });
    });
  });
}

async function searchFiles(args, ctx) {
  const { abs, display, root } = await resolveSafe(ctx.workspace, args.path === undefined ? '.' : args.path);
  const query = requireString(args.query, 'query');
  if (query.length > 1000) throw new ToolError('query is too long (max 1000 characters).');
  const useRegex = args.regex === undefined ? true : Boolean(args.regex);
  const caseSensitive = Boolean(args.case_sensitive);
  const maxResults = asInteger(args.max_results, 'max_results', { min: 1, max: 200, fallback: 50 });

  const ripgrepResult = await searchFilesWithRipgrep({
    root,
    target: display,
    query,
    useRegex,
    caseSensitive,
    maxResults,
  });
  if (ripgrepResult) {
    if (ripgrepResult.results.length === 0) {
      return `No matches found for "${query}" in ${display === '.' ? 'the workspace' : display}.`;
    }
    const notes = ripgrepResult.truncated
      ? [`[Stopped at ${ripgrepResult.results.length} matches. Narrow the search for more.]`]
      : [];
    return `${ripgrepResult.results.join('\n')}${notes.length ? `\n${notes.join('\n')}` : ''}`;
  }

  let matcher;
  if (useRegex) {
    try {
      const re = new RegExp(query, caseSensitive ? '' : 'i');
      matcher = (line) => re.test(line);
    } catch (err) {
      throw new ToolError(`Invalid regular expression: ${err.message}`);
    }
  } else {
    const needle = caseSensitive ? query : query.toLowerCase();
    matcher = (line) => (caseSensitive ? line : line.toLowerCase()).includes(needle);
  }

  const results = [];
  let filesScanned = 0;
  let filesSkipped = 0;
  let truncated = false;

  async function searchOne(fileAbs) {
    if (results.length >= maxResults || filesScanned >= MAX_SEARCH_FILES) {
      truncated = true;
      return;
    }
    let stat;
    try {
      stat = await fs.stat(fileAbs);
    } catch {
      filesSkipped += 1;
      return;
    }
    if (!stat.isFile()) return;
    if (stat.size > MAX_SEARCH_FILE_BYTES) {
      filesSkipped += 1;
      return;
    }
    filesScanned += 1;

    let buffer;
    try {
      buffer = await fs.readFile(fileAbs);
    } catch {
      filesSkipped += 1;
      return;
    }
    if (looksBinary(buffer)) return;

    const lines = buffer.toString('utf8').split(/\r?\n/);
    const rel = normalizeRelative(root, fileAbs);
    for (let i = 0; i < lines.length; i += 1) {
      if (matcher(lines[i])) {
        const snippet = lines[i].length > 400 ? `${lines[i].slice(0, 400)}…` : lines[i];
        results.push(`${rel}:${i + 1}: ${snippet.trim()}`);
        if (results.length >= maxResults) {
          truncated = true;
          return;
        }
      }
    }
  }

  async function walk(dirAbs) {
    if (results.length >= maxResults || filesScanned >= MAX_SEARCH_FILES) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= maxResults || filesScanned >= MAX_SEARCH_FILES) {
        truncated = true;
        return;
      }
      if (entry.name === '.DS_Store') continue;
      if (entry.isSymbolicLink()) continue;
      const entryAbs = path.join(dirAbs, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        await walk(entryAbs);
      } else if (entry.isFile()) {
        await searchOne(entryAbs);
      }
    }
  }

  const stat = await fs.stat(abs);
  if (stat.isDirectory()) {
    await walk(abs);
  } else {
    await searchOne(abs);
  }

  if (results.length === 0) {
    return `No matches found for "${query}" in ${display === '.' ? 'the workspace' : display} (${filesScanned} files scanned).`;
  }
  const notes = [];
  if (truncated) notes.push(`[Stopped at ${results.length} matches or ${MAX_SEARCH_FILES} files. Narrow the search for more.]`);
  if (filesSkipped > 0) notes.push(`[${filesSkipped} large or unreadable files skipped.]`);
  return `${results.join('\n')}${notes.length ? `\n${notes.join('\n')}` : ''}`;
}

function appendLimited(state, chunk) {
  if (state.text.length >= MAX_OUTPUT_CHARS) {
    state.truncated = true;
    return;
  }
  const remaining = MAX_OUTPUT_CHARS - state.text.length;
  if (chunk.length > remaining) {
    state.text += chunk.slice(0, remaining);
    state.truncated = true;
  } else {
    state.text += chunk;
  }
}

async function runCommand(args, ctx) {
  const command = requireString(args.command, 'command');
  const timeoutMs = asInteger(args.timeout_ms, 'timeout_ms', {
    min: 1000,
    max: 600_000,
    fallback: 120_000,
  });

  const { root } = await resolveSafe(ctx.workspace, '.');
  const signal = ctx.signal;

  if (signal && signal.aborted) {
    return 'Command cancelled before it started.';
  }

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const isWindows = process.platform === 'win32';
    const stdout = { text: '', truncated: false };
    const stderr = { text: '', truncated: false };
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let spawnError = null;
    let timer = null;
    let killTimer = null;

    let child;
    try {
      child = spawn(command, {
        cwd: root,
        shell: true,
        detached: !isWindows,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: process.env,
      });
    } catch (err) {
      resolve(`Failed to start command: ${err.message}`);
      return;
    }

    const killTree = () => {
      if (!child || !child.pid) return;
      if (isWindows) {
        try {
          const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore',
          });
          killer.on('error', () => {});
        } catch {
          try {
            child.kill();
          } catch {
          }
        }
        return;
      }
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {
        }
      }
      killTimer = setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
        }
      }, 2000);
      if (killTimer.unref) killTimer.unref();
    };

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const finish = (code, exitSignal) => {
      if (settled) return;
      settled = true;
      cleanup();

      const durationMs = Date.now() - startedAt;
      const parts = [];
      if (spawnError) {
        parts.push(`Failed to start command: ${spawnError.message}`);
      } else {
        parts.push(`Exit code: ${code === null || code === undefined ? 'none' : code}${exitSignal ? ` (signal ${exitSignal})` : ''}`);
      }
      if (timedOut) parts.push(`Timed out after ${timeoutMs}ms; the command was terminated.`);
      if (aborted) parts.push('Command was cancelled by the user.');
      parts.push(`Duration: ${(durationMs / 1000).toFixed(2)}s`);

      const outText = stdout.text + (stdout.truncated ? `\n[stdout truncated at ${MAX_OUTPUT_CHARS} characters]` : '');
      const errText = stderr.text + (stderr.truncated ? `\n[stderr truncated at ${MAX_OUTPUT_CHARS} characters]` : '');
      if (outText) parts.push(`Stdout:\n${outText}`);
      if (errText) parts.push(`Stderr:\n${errText}`);
      if (!outText && !errText) parts.push('(no output)');

      resolve(parts.join('\n'));
    };

    const onAbort = () => {
      aborted = true;
      killTree();
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => appendLimited(stdout, chunk));
    child.stderr.on('data', (chunk) => appendLimited(stderr, chunk));
    child.on('error', (err) => {
      spawnError = err;
      finish(null, null);
    });
    child.on('close', (code, exitSignal) => finish(code, exitSignal));
  });
}

async function executeTool(name, args, ctx) {
  if (!TOOL_NAMES.has(name)) {
    throw new ToolError(`Unknown tool: ${name}`);
  }
  const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  switch (name) {
    case 'list_files':
      return listFiles(input, ctx);
    case 'read_file':
      return readFile(input, ctx);
    case 'write_file':
      return writeFile(input, ctx);
    case 'edit_file':
      return editFile(input, ctx);
    case 'search_files':
      return searchFiles(input, ctx);
    case 'run_command':
      return runCommand(input, ctx);
    default:
      throw new ToolError(`Unknown tool: ${name}`);
  }
}

module.exports = {
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  READ_ONLY_TOOLS,
  ToolError,
  executeTool,
  resolveSafe,
};
