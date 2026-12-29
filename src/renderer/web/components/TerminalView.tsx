import React, { useEffect, useRef, useState } from 'react';
import { Button, Field, Input } from '@flowstack-ui/atom';
import { FolderIcon, PlusIcon, RefreshIcon, TerminalIcon, TrashIcon } from './Icons';
import { useTerminalSession } from '../hooks/useTerminalSession';
import { basename } from '../utils/formattingUtils';
import { shortcutLabel } from '../utils/shortcutUtils';
import { WorkspacePicker } from './WorkspacePicker';

function TerminalSidebar({ activeChatId, workspaceName, terminal, onRestart, onClear, chats, running, onSelectWorkspace }: any) {
  const stateLabel = terminal.error ? 'Disconnected' : terminal.sessionId ? 'Shell ready' : 'Connecting…';
  return (
    <aside className="side-panel terminal-side">
      <div className="git-side-head">
        <div className="git-side-title">
          <div className="git-heading">Terminal</div>
        </div>
      </div>

      <WorkspacePicker
        chats={chats}
        activeChatId={activeChatId}
        onSelect={onSelectWorkspace}
        disabled={Boolean(running)}
      />

      <div className="config-status-card">
        <span className={`key-dot${terminal.sessionId && !terminal.error ? ' ok' : ''}`} aria-hidden="true" />
        <div className="config-card-copy">
          <strong>{stateLabel}</strong>
          <span>Commands run in the active chat workspace.</span>
        </div>
      </div>

      <div className="terminal-side-actions">
        <Button.Root className="btn secondary" onClick={onRestart} disabled={!activeChatId || terminal.loading}>
          <RefreshIcon size={14} /> Restart
        </Button.Root>
        <Button.Root
          className="btn ghost"
          onClick={onClear}
          disabled={!terminal.sessionId || terminal.entries.length === 0}
          title={`Clear terminal (${shortcutLabel('L')})`}
        >
          <TrashIcon size={14} /> Clear
        </Button.Root>
      </div>

      <div className="side-spacer" />
      <div className="side-footer">
        <p className="hint">
          Shell state such as the working directory and environment persists while you switch views. Restart starts
          a fresh shell and cancels a running command.
        </p>
      </div>
    </aside>
  );
}

function TerminalEntry({ entry }) {
  return (
    <div className="terminal-entry">
      <div className="terminal-command-line">
        <span className="terminal-prompt" aria-hidden="true">$</span>
        <span className="terminal-command">{entry.command}</span>
        {entry.running && (
          <span className="terminal-running">
            <span className="spinner" aria-hidden="true" /> running
          </span>
        )}
      </div>
      {entry.output && <pre className="terminal-output-text">{entry.output}</pre>}
      {!entry.running && entry.exitCode !== null && entry.exitCode !== 0 && (
        <div className="terminal-exit">exit {entry.exitCode}</div>
      )}
    </div>
  );
}

function TerminalOutput({ terminal, outputRef, onScroll, workspaceName }) {
  if (terminal.entries.length === 0) {
    return (
      <div className="terminal-welcome">
        {terminal.loading ? 'Starting shell…' : `Terminal ready in ${workspaceName}. Type a command below and press Enter.`}
      </div>
    );
  }
  return terminal.entries.map((entry) => <TerminalEntry key={entry.id} entry={entry} />);
}

export function TerminalView({ activeChat, activeChatId, busyAction, onNewChat, chats, running, onSelectWorkspace, active = true }: any) {
  const terminal = useTerminalSession(activeChatId, active);
  const [commandInput, setCommandInput] = useState('');
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const outputRef = useRef(null);
  const inputRef = useRef(null);
  const stickRef = useRef(true);

  const { clearEntries } = terminal;
  const workspaceName = activeChat ? basename(activeChat.workspace) : '';
  const runningEntry = terminal.entries.find((entry) => entry.running) || null;
  const inputDisabled = !terminal.sessionId || Boolean(runningEntry);

  useEffect(() => {
    const element = outputRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  }, [terminal.entries]);

  useEffect(() => {
    if (active && activeChatId && terminal.sessionId && !runningEntry) inputRef.current?.focus();
  }, [active, activeChatId, terminal.sessionId, Boolean(runningEntry)]);

  useEffect(() => {
    if (!active) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() !== 'l') return;
      event.preventDefault();
      clearEntries();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearEntries, active]);

  const handleScroll = () => {
    const element = outputRef.current;
    if (!element) return;
    stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120;
  };

  const submitCommand = async () => {
    const command = commandInput.trim();
    if (!command || inputDisabled) return;
    setCommandInput('');
    setHistory((previous) => [...previous.slice(-49), command]);
    setHistoryIndex(-1);
    stickRef.current = true;
    await terminal.runCommand(command);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitCommand();
      return;
    }
    if (event.key === 'ArrowUp' && history.length > 0) {
      event.preventDefault();
      const nextIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(nextIndex);
      setCommandInput(history[nextIndex]);
      return;
    }
    if (event.key === 'ArrowDown' && historyIndex !== -1) {
      event.preventDefault();
      const nextIndex = historyIndex + 1;
      if (nextIndex >= history.length) {
        setHistoryIndex(-1);
        setCommandInput('');
      } else {
        setHistoryIndex(nextIndex);
        setCommandInput(history[nextIndex]);
      }
    }
  };

  return (
    <div className="view-panel" data-testid="terminal-view">
      <TerminalSidebar
        activeChatId={activeChatId}
        workspaceName={workspaceName}
        terminal={terminal}
        onRestart={terminal.restartTerminal}
        onClear={clearEntries}
        chats={chats}
        running={running}
        onSelectWorkspace={onSelectWorkspace}
      />

      <main className="main-panel terminal-main">
        <header className="topbar">
          <div className="topbar-title">
            <h1>Terminal</h1>
            <div className="topbar-sub">
              {activeChat && (
                <>
                  <span className="meta-chip">
                    <FolderIcon size={12} />
                    {workspaceName}
                  </span>
                  <span className="meta-dot">·</span>
                </>
              )}
              <span>{terminal.entries.length} command{terminal.entries.length === 1 ? '' : 's'}</span>
            </div>
          </div>
          <div className="topbar-actions">
            {runningEntry && (
              <span className="run-status">
                <span className="spinner" aria-hidden="true" />
                <span>Command running…</span>
              </span>
            )}
          </div>
        </header>

        <section className="terminal-content">
          {!activeChatId ? (
            <div className="empty-state git-empty">
              <div className="empty-glow" aria-hidden="true" />
              <div className="empty-mark" aria-hidden="true">
                <TerminalIcon size={28} />
              </div>
              <h2>No workspace yet</h2>
              <p className="empty-copy">
                The terminal runs inside the active chat’s folder. Start a new chat and choose a workspace to open a
                shell here.
              </p>
              <div className="empty-actions">
                <Button.Root className="btn primary btn-large" onClick={onNewChat} disabled={Boolean(busyAction)}>
                  <PlusIcon size={16} />
                  New chat
                </Button.Root>
              </div>
            </div>
          ) : (
            <div className="terminal-card">
              {terminal.error && <div className="terminal-error notice error">{terminal.error}</div>}
              <div className="terminal-output" ref={outputRef} onScroll={handleScroll} tabIndex={0}>
                <TerminalOutput
                  terminal={terminal}
                  outputRef={outputRef}
                  onScroll={handleScroll}
                  workspaceName={workspaceName}
                />
              </div>
              <div className="terminal-input-row">
                <span className="terminal-prompt" aria-hidden="true">$</span>
                <Field.Root id="terminal-command-field" className="terminal-input-field">
                  <Field.Label className="sr-only">Terminal command</Field.Label>
                  <Input.Root
                    ref={inputRef}
                    className="input mono-input terminal-input"
                    value={commandInput}
                    onValueChange={setCommandInput}
                    onKeyDown={handleKeyDown}
                    placeholder={runningEntry ? 'Command running…' : 'Type a command and press Enter'}
                    disabled={inputDisabled}
                    spellCheck={false}
                    autoComplete="off"
                  />
                </Field.Root>
                <Button.Root
                  className="btn primary terminal-run-btn"
                  disabled={inputDisabled || !commandInput.trim()}
                  onClick={submitCommand}
                >
                  Run
                </Button.Root>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
