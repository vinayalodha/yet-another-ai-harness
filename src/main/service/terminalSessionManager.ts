'use strict';

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const MARKER_PREFIX = '__YAAH_CMD_DONE__';
const MAX_ENTRIES = 100;
const MAX_OUTPUT_CHARS = 200_000;
const MAX_COMMAND_CHARS = 10_000;
const COMMAND_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const MARKER_PATTERN = /__YAAH_CMD_DONE__([A-Za-z0-9_-]+)__(-?\d+)\r?\n/g;

function killProcessTree(child: any): void {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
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
  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
    }
  }, 1500);
  if (timer.unref) timer.unref();
}

function shellDefinition() {
  if (process.platform === 'win32') {
    return {
      command: 'powershell.exe',
      args: ['-NoLogo', '-NoProfile', '-Command', '-'],
      marker: (commandId) =>
        `Write-Output ("${MARKER_PREFIX}${commandId}__" + $(if ($?) { 0 } else { 1 }))`,
    };
  }
  return {
    command: '/bin/sh',
    args: ['-s'],
    marker: (commandId) => `printf '%s%s__%s\\n' '${MARKER_PREFIX}' '${commandId}' "$?"`,
  };
}

function snapshotEntry(entry: any): any {
  return {
    id: entry.id,
    command: entry.command,
    output: entry.output,
    exitCode: entry.exitCode,
    running: entry.running,
    startedAt: entry.startedAt,
  };
}

function snapshotSession(session: any): any {
  return {
    sessionId: session.id,
    workspace: session.workspace,
    alive: session.alive,
    entries: session.entries.map(snapshotEntry),
  };
}

class TerminalSessionManager {
  emitSink: (event: any) => void;
  session: any;

  constructor({ emit = () => {} }: any = {}) {
    this.emitSink = emit;
    this.session = null;
  }

  _emit(event: any): void {
    try {
      this.emitSink(event);
    } catch {
    }
  }

  _newSessionId(): string {
    return `terminal-${crypto.randomUUID()}`;
  }

  _appendOutput(session: any, entry: any, data: string): void {
    if (!entry || !data) return;
    if (entry.truncated) return;
    const remaining = MAX_OUTPUT_CHARS - entry.output.length;
    if (remaining <= 0) {
      entry.truncated = true;
      entry.output += '\n… [terminal output truncated]';
      return;
    }
    if (data.length > remaining) {
      entry.output += `${data.slice(0, remaining)}\n… [terminal output truncated]`;
      entry.truncated = true;
    } else {
      entry.output += data;
    }
    this._emit({ type: 'output', sessionId: session.id, commandId: entry.id, data });
  }

  _completeRunningCommand(session: any, commandId: string, exitCode: number): void {
    const entry = session.runningCommand;
    if (!entry || entry.id !== commandId) return;
    entry.running = false;
    entry.exitCode = exitCode;
    session.runningCommand = null;
    this._emit({
      type: 'command_complete',
      sessionId: session.id,
      commandId: entry.id,
      exitCode,
    });
  }

  _consumeStdoutBuffer(session: any): void {
    const buffer = session.stdoutBuffer;
    let lastIndex = 0;
    let match;
    MARKER_PATTERN.lastIndex = 0;
    while ((match = MARKER_PATTERN.exec(buffer)) !== null) {
      const before = buffer.slice(lastIndex, match.index);
      if (before && session.runningCommand) this._appendOutput(session, session.runningCommand, before);
      this._completeRunningCommand(session, match[1], Number(match[2]));
      lastIndex = match.index + match[0].length;
    }
    let remainder = buffer.slice(lastIndex);
    const markerStart = remainder.lastIndexOf(MARKER_PREFIX);
    if (markerStart !== -1) {
      const candidate = remainder.slice(markerStart);
      if (!candidate.includes('\n')) {
        const safe = remainder.slice(0, markerStart);
        if (safe && session.runningCommand) this._appendOutput(session, session.runningCommand, safe);
        session.stdoutBuffer = candidate;
        return;
      }
    }
    if (remainder && session.runningCommand) this._appendOutput(session, session.runningCommand, remainder);
    session.stdoutBuffer = '';
  }

  _handleStdout(session: any, chunk: string): void {
    session.stdoutBuffer += chunk;
    this._consumeStdoutBuffer(session);
  }

  _handleStderr(session: any, chunk: string): void {
    if (session.runningCommand) this._appendOutput(session, session.runningCommand, chunk);
  }

  _handleShellExit(session: any, code: any, signal: any): void {
    session.alive = false;
    const running = session.runningCommand;
    if (running) {
      running.running = false;
      running.exitCode = typeof code === 'number' ? code : -1;
      session.runningCommand = null;
      const note = `\n[terminal exited${signal ? ` (${signal})` : ''}]\n`;
      if (!running.truncated) running.output += note;
      this._emit({ type: 'command_complete', sessionId: session.id, commandId: running.id, exitCode: running.exitCode });
    }
    this._emit({ type: 'exit', sessionId: session.id, exitCode: code, signal });
  }

  async _spawnSession(workspace: string): Promise<any> {
    const definition = shellDefinition();
    const child = spawn(definition.command, definition.args, {
      cwd: workspace,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PS1: '',
        TERM: 'dumb',
        NO_COLOR: '1',
      },
    });

    const session = {
      id: this._newSessionId(),
      workspace,
      child,
      alive: true,
      entries: [],
      runningCommand: null,
      stdoutBuffer: '',
      definition,
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => this._handleStdout(session, chunk));
    child.stderr.on('data', (chunk) => this._handleStderr(session, chunk));
    child.on('error', (err) => {
      session.alive = false;
      if (session.runningCommand) {
        const entry = session.runningCommand;
        entry.running = false;
        entry.exitCode = -1;
        entry.output += `\n[terminal error: ${err.message}]\n`;
        session.runningCommand = null;
        this._emit({ type: 'command_complete', sessionId: session.id, commandId: entry.id, exitCode: -1 });
      }
      this._emit({ type: 'exit', sessionId: session.id, error: err.message });
    });
    child.on('exit', (code, signal) => this._handleShellExit(session, code, signal));
    child.stdin.on('error', () => {});

    return session;
  }

  _stopCurrent(): void {
    if (!this.session) return;
    const session = this.session;
    this.session = null;
    session.alive = false;
    killProcessTree(session.child);
  }

  async attach(workspace: string): Promise<any> {
    if (typeof workspace !== 'string' || !workspace) throw new Error('No workspace folder selected.');
    let stat;
    try {
      stat = await fs.stat(workspace);
    } catch {
      throw new Error(`Workspace folder does not exist: ${workspace}`);
    }
    if (!stat.isDirectory()) throw new Error('Workspace path is not a folder.');

    if (this.session && this.session.alive && this.session.workspace === workspace) {
      return snapshotSession(this.session);
    }
    this._stopCurrent();
    this.session = await this._spawnSession(workspace);
    return snapshotSession(this.session);
  }

  async restart(workspace: string): Promise<any> {
    this._stopCurrent();
    return this.attach(workspace);
  }

  run(sessionId: any, { commandId, command }: any = {}): any {
    const session = this.session;
    if (!session || !session.alive) throw new Error('Terminal session is not active. Restart the terminal.');
    if (sessionId !== session.id) throw new Error('Terminal session is no longer active.');
    if (session.runningCommand) throw new Error('A command is still running. Wait or restart the terminal.');
    if (typeof command !== 'string' || !command.trim()) throw new Error('Command must not be empty.');
    if (command.length > MAX_COMMAND_CHARS) throw new Error('Command is too long.');

    let id = typeof commandId === 'string' && COMMAND_ID_PATTERN.test(commandId) ? commandId : `cmd-${crypto.randomUUID()}`;
    if (session.entries.some((entry) => entry.id === id)) id = `cmd-${crypto.randomUUID()}`;

    const entry = {
      id,
      command: command.trim(),
      output: '',
      exitCode: null,
      running: true,
      startedAt: Date.now(),
      truncated: false,
    };
    session.entries.push(entry);
    if (session.entries.length > MAX_ENTRIES) session.entries.splice(0, session.entries.length - MAX_ENTRIES);
    session.runningCommand = entry;
    session.stdoutBuffer = '';

    this._emit({ type: 'command_started', sessionId: session.id, entry: snapshotEntry(entry) });

    const normalizedCommand = entry.command.replace(/\r\n?/g, '\n');
    session.child.stdin.write(`${normalizedCommand}\n${session.definition.marker(id)}\n`);
    return { sessionId: session.id, entry: snapshotEntry(entry) };
  }

  clear(sessionId: any): any {
    const session = this.session;
    if (!session || sessionId !== session.id) throw new Error('Terminal session is not active.');
    session.entries = [];
    this._emit({ type: 'cleared', sessionId: session.id });
    return snapshotSession(session);
  }

  stop(sessionId: any): any {
    const session = this.session;
    if (!session) return { stopped: false };
    if (sessionId && sessionId !== session.id) return { stopped: false };
    this._stopCurrent();
    this._emit({ type: 'exit', sessionId: session.id, exitCode: null, signal: 'stopped' });
    return { stopped: true };
  }

  stopAll(): void {
    this._stopCurrent();
  }
}

module.exports = { TerminalSessionManager, MARKER_PREFIX };
