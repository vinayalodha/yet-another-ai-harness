import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Tabs, Tooltip } from '@flowstack-ui/atom';
import { ChatIcon, GitIcon, LogoIcon, SettingsIcon, TerminalIcon } from './components/Icons';
import { ChatWorkspaceView } from './components/ChatWorkspaceView';
import { CommandPalette } from './components/CommandPalette';
import { ConfigurationView } from './components/ConfigurationView';
import { TerminalView } from './components/TerminalView';
import { GitChangesView } from './components/GitChangesView';
import { useAgentRunner } from './hooks/useAgentRunner';
import { useThemePreference } from './hooks/useThemePreference';
import { useToast } from './hooks/useToast';
import { cleanError } from './utils/formattingUtils';
import { shortcutLabel } from './utils/shortcutUtils';

function applyBootstrapState(state, setters, refs) {
  setters.setChats(Array.isArray(state.chats) ? state.chats : []);
  const nextId = state.activeChatId || null;
  refs.activeChatIdRef.current = nextId;
  setters.setActiveChatId(nextId);
  const nextChat = state.activeChat || null;
  refs.activeChatRef.current = nextChat;
  setters.setActiveChat(nextChat);
}

function RailNavigation() {
  return (
    <nav className="rail" aria-label="Primary navigation">
      <div className="rail-brand" aria-hidden="true">
        <LogoIcon size={22} />
      </div>
      <Tooltip.Provider openDelay={300}>
        <Tabs.List className="rail-tabs" ariaLabel="Views">
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <Tabs.Trigger value="chat" className="rail-btn" aria-label="Chat">
                <ChatIcon size={20} />
              </Tabs.Trigger>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="tooltip-content" side="right" sideOffset={8}>
                {`Chat (${shortcutLabel('1')})`}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <Tabs.Trigger value="git" className="rail-btn" aria-label="Git">
                <GitIcon size={20} />
              </Tabs.Trigger>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="tooltip-content" side="right" sideOffset={8}>
                {`Git changes (${shortcutLabel('2')})`}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <Tabs.Trigger value="terminal" className="rail-btn" aria-label="Terminal">
                <TerminalIcon size={20} />
              </Tabs.Trigger>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="tooltip-content" side="right" sideOffset={8}>
                {`Terminal (${shortcutLabel('3')})`}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <Tabs.Trigger value="config" className="rail-btn" aria-label="Config">
                <SettingsIcon size={19} />
              </Tabs.Trigger>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="tooltip-content" side="right" sideOffset={8}>
                {`Configuration (${shortcutLabel('4')})`}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tabs.List>
      </Tooltip.Provider>
    </nav>
  );
}

function LoadingScreen() {
  return (
    <div className="app-loading">
      <div className="brand-mark" aria-hidden="true">
        <LogoIcon size={24} />
      </div>
      <div className="loading-block">
        <span className="spinner" aria-hidden="true" /> Loading Yet Another AI Harness…
      </div>
    </div>
  );
}

function LoadErrorScreen({ message }) {
  return (
    <div className="app-error">
      <div className="brand-mark" aria-hidden="true">
        <LogoIcon size={24} />
      </div>
      <h1>Could not start the app</h1>
      <p>{message || 'Settings are unavailable.'}</p>
      <button type="button" className="btn primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}

export default function CodingHarnessApp() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [activeChat, setActiveChat] = useState(null);
  const [busyAction, setBusyAction] = useState(null);
  const [draft, setDraft] = useState('');
  const [view, setView] = useState('chat');
  const [scrollSignal, setScrollSignal] = useState(0);
  const [focusComposerSignal, setFocusComposerSignal] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const activeChatIdRef = useRef(null);
  const activeChatRef = useRef(null);
  const settingsRef = useRef(null);

  const { toast, showToast } = useToast();
  const { liveTurn, running, runStatus, stopping, handleSend, handleStop, clearLiveTurn, showLocalTurn, isAgentRunning } =
    useAgentRunner({
      activeChatIdRef,
      activeChatRef,
      settingsRef,
      draft,
      setDraft,
      setActiveChat,
      setChats,
      setScrollSignal,
      showToast,
      openSettings: useCallback(() => setView('config'), []),
      busyAction,
    });
  useThemePreference(settings ? settings.theme : 'system');

  const applyChatState = useCallback(
    (state) => {
      if (!state) return;
      setChats(Array.isArray(state.chats) ? state.chats : []);
      const nextId = state.activeChatId || null;
      activeChatIdRef.current = nextId;
      setActiveChatId(nextId);
      const nextChat = state.activeChat || null;
      activeChatRef.current = nextChat;
      setActiveChat(nextChat);
      clearLiveTurn();
      setScrollSignal((value) => value + 1);
    },
    [clearLiveTurn],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [initialSettings, state] = await Promise.all([
          window.codingHarness.getSettings(),
          window.codingHarness.bootstrap(),
        ]);
        if (cancelled) return;
        settingsRef.current = initialSettings;
        setSettings(initialSettings);
        applyBootstrapState(
          state,
          { setChats, setActiveChatId, setActiveChat },
          { activeChatIdRef, activeChatRef },
        );
      } catch (err) {
        if (!cancelled) setLoadError(cleanError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleNewChat = useCallback(async () => {
    if (isAgentRunning() || busyAction) return;
    setBusyAction('new-chat');
    try {
      const state = await window.codingHarness.createChat();
      if (!state) return;
      applyChatState(state);
      setView('chat');
    } catch (err) {
      showToast(cleanError(err), true);
    } finally {
      setBusyAction(null);
    }
  }, [applyChatState, busyAction, isAgentRunning, showToast]);

  const handleActivateChat = useCallback(
    async (id) => {
      if (!id || id === activeChatIdRef.current || isAgentRunning() || busyAction) return;
      setBusyAction('switch');
      try {
        applyChatState(await window.codingHarness.activateChat(id));
      } catch (err) {
        showToast(cleanError(err), true);
      } finally {
        setBusyAction(null);
      }
    },
    [applyChatState, busyAction, isAgentRunning, showToast],
  );


  const handleCycleChat = useCallback(
    async (direction: number) => {
      if (chats.length < 2) return;
      if (isAgentRunning() || busyAction) {
        showToast('Stop the current run before switching chats.', true);
        return;
      }
      const currentIndex = chats.findIndex((chat: any) => chat.id === activeChatIdRef.current);
      const baseIndex = currentIndex === -1 ? (direction > 0 ? -1 : 0) : currentIndex;
      const nextIndex = (baseIndex + direction + chats.length) % chats.length;
      const target = chats[nextIndex];
      if (!target || target.id === activeChatIdRef.current) return;
      await handleActivateChat(target.id);
      setView('chat');
    },
    [activeChatIdRef, busyAction, chats, handleActivateChat, isAgentRunning, showToast],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey)) return;
      if (document.querySelector('[data-slot="alert-dialog-content"]')) return;
      if (event.altKey) {
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          handleCycleChat(-1);
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          handleCycleChat(1);
        }
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'p' && event.shiftKey) {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (key === '1') {
        event.preventDefault();
        setView('chat');
      } else if (key === '2') {
        event.preventDefault();
        setView('git');
      } else if (key === '3') {
        event.preventDefault();
        setView('terminal');
      } else if (key === '4' || key === ',') {
        event.preventDefault();
        setView('config');
      } else if (key === 'k' && !event.shiftKey) {
        event.preventDefault();
        setView('chat');
        setFocusComposerSignal((value) => value + 1);
      } else if (key === 'n' && !event.shiftKey) {
        event.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewChat, handleCycleChat]);

  const handleDeleteChat = useCallback(
    async (id) => {
      if (!id || isAgentRunning() || busyAction) return;
      setBusyAction('delete');
      try {
        applyChatState(await window.codingHarness.deleteChat(id));
      } catch (err) {
        showToast(cleanError(err), true);
      } finally {
        setBusyAction(null);
      }
    },
    [applyChatState, busyAction, isAgentRunning, showToast],
  );

  const handleRenameChat = useCallback(
    async (id: any, title: string) => {
      if (!id || isAgentRunning() || busyAction) return;
      setBusyAction('rename');
      try {
        applyChatState(await window.codingHarness.renameChat(id, title));
      } catch (err) {
        showToast(cleanError(err), true);
      } finally {
        setBusyAction(null);
      }
    },
    [applyChatState, busyAction, isAgentRunning, showToast],
  );

  const handleTogglePinChat = useCallback(
    async (chat: any) => {
      if (!chat || isAgentRunning() || busyAction) return;
      setBusyAction('pin');
      try {
        applyChatState(await window.codingHarness.pinChat(chat.id, !chat.pinned));
      } catch (err) {
        showToast(cleanError(err), true);
      } finally {
        setBusyAction(null);
      }
    },
    [applyChatState, busyAction, isAgentRunning, showToast],
  );

  const handleSettingsSaved = useCallback((next) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const openConfiguration = useCallback(() => setView('config'), []);

  const showLocalAssistantResponse = useCallback(
    (text: string) => {
      const chat = activeChatRef.current;
      if (!chat) return;
      showLocalTurn({
        chatId: chat.id,
        runId: `local-${Date.now().toString(36)}`,
        userText: '',
        blocks: [{ type: 'text', text, open: false }],
        footer: { model: null, totalTokens: 0, cost: 0, hasCost: false },
        status: 'complete',
        live: false,
      });
    },
    [activeChatRef, showLocalTurn],
  );

  const formatMcpStatus = useCallback((servers: any[]) => {
    if (!servers || servers.length === 0) {
      return 'No MCP servers configured.\n\nAdd an "mcpServers" object to config.json to connect stdio MCP servers, then run /mcp refresh.';
    }
    const lines = servers.map((server: any) => {
      if (server.connected) {
        const toolNames = (server.tools || []).map((tool: any) => tool.name).join(', ');
        return `● ${server.name} — connected (${(server.tools || []).length} tools)${toolNames ? `\n  ${toolNames}` : ''}`;
      }
      return `○ ${server.name} — not connected${server.error ? `: ${server.error}` : ''}`;
    });
    return `MCP servers:\n${lines.join('\n')}\n\nRun /mcp refresh to reconnect.`;
  }, []);

  const handleComposerSend = useCallback(
    async (overrideText: any) => {
      const text = (typeof overrideText === 'string' ? overrideText : draft).trim();
      if (!text) return false;
      if (!text.startsWith('/')) return handleSend(overrideText);
      const tokens = text.split(/\s+/);
      const command = tokens[0].toLowerCase();
      if (command === '/help') {
        setDraft('');
        showLocalAssistantResponse(
          'Available commands:\n/new — start a new chat (asks for a folder)\n/mcp — show MCP servers and their tools\n/mcp refresh — reconnect configured MCP servers\n/help — show this help',
        );
        return true;
      }
      if (command === '/new') {
        if (isAgentRunning() || busyAction) {
          showToast('Stop the current run before starting a new chat.', true);
          return true;
        }
        setDraft('');
        await handleNewChat();
        return true;
      }
      if (command === '/mcp') {
        const subcommand = (tokens[1] || '').toLowerCase();
        if (subcommand && subcommand !== 'refresh') {
          setDraft('');
          showLocalAssistantResponse('Usage: /mcp or /mcp refresh');
          return true;
        }
        setDraft('');
        try {
          const servers = subcommand === 'refresh' ? await window.codingHarness.mcpRefresh() : await window.codingHarness.mcpStatus();
          showLocalAssistantResponse(formatMcpStatus(servers));
        } catch (err) {
          showLocalAssistantResponse(`MCP command failed: ${cleanError(err)}`);
        }
        return true;
      }
      setDraft('');
      showLocalAssistantResponse(`Unknown command "${tokens[0]}".\n\nType /help to see available commands.`);
      return true;
    },
    [
      busyAction,
      draft,
      formatMcpStatus,
      handleNewChat,
      handleSend,
      isAgentRunning,
      setDraft,
      showLocalAssistantResponse,
      showToast,
    ],
  );

  const paletteActions = useMemo(
    () => [
      { id: 'view-chat', label: 'Open Chat', meta: shortcutLabel('1'), run: () => setView('chat') },
      { id: 'view-git', label: 'Open Git changes', meta: shortcutLabel('2'), run: () => setView('git') },
      { id: 'view-terminal', label: 'Open Terminal', meta: shortcutLabel('3'), run: () => setView('terminal') },
      { id: 'view-config', label: 'Open Configuration', meta: shortcutLabel('4'), run: () => setView('config') },
      { id: 'new-chat', label: 'New chat', meta: shortcutLabel('N'), run: () => handleNewChat() },
      {
        id: 'focus-composer',
        label: 'Focus chat composer',
        meta: shortcutLabel('K'),
        run: () => {
          setView('chat');
          setFocusComposerSignal((value) => value + 1);
        },
      },
    ],
    [handleNewChat],
  );

  const activateChatFromPalette = useCallback(
    async (id: string) => {
      await handleActivateChat(id);
      setView('chat');
    },
    [handleActivateChat],
  );

  if (loading) return <LoadingScreen />;
  if (loadError || !settings) return <LoadErrorScreen message={loadError} />;

  return (
    <Tabs.Root value={view} onValueChange={setView} orientation="vertical" className="app-shell">
      <RailNavigation />
      <Tabs.Content value="chat" className="view-content">
        <ChatWorkspaceView
          settings={settings}
          chats={chats}
          activeChat={activeChat}
          activeChatId={activeChatId}
          liveTurn={liveTurn}
          running={running}
          stopping={stopping}
          runStatus={runStatus}
          busyAction={busyAction}
          draft={draft}
          onDraftChange={setDraft}
          onSend={handleComposerSend}
          onStop={handleStop}
          onNewChat={handleNewChat}
          onActivateChat={handleActivateChat}
          onDeleteChat={handleDeleteChat}
          onRenameChat={handleRenameChat}
          onTogglePinChat={handleTogglePinChat}
          onOpenSettings={openConfiguration}
          showToast={showToast}
          scrollSignal={scrollSignal}
          focusSignal={focusComposerSignal}
        />
      </Tabs.Content>
      <Tabs.Content value="git" className="view-content">
        <GitChangesView
          activeChat={activeChat}
          activeChatId={activeChatId}
          busyAction={busyAction}
          onNewChat={handleNewChat}
          chats={chats}
          running={Boolean(running)}
          onSelectWorkspace={handleActivateChat}
          showToast={showToast}
          active={view === 'git'}
        />
      </Tabs.Content>
      <Tabs.Content value="terminal" className="view-content">
        <TerminalView
          activeChat={activeChat}
          activeChatId={activeChatId}
          busyAction={busyAction}
          onNewChat={handleNewChat}
          chats={chats}
          running={Boolean(running)}
          onSelectWorkspace={handleActivateChat}
          active={view === 'terminal'}
        />
      </Tabs.Content>
      <Tabs.Content value="config" className="view-content">
        <ConfigurationView
          settings={settings}
          activeChat={activeChat}
          activeChatId={activeChatId}
          chats={chats}
          running={Boolean(running)}
          busyAction={busyAction}
          onSelectWorkspace={handleActivateChat}
          onSaved={handleSettingsSaved}
          showToast={showToast}
        />
      </Tabs.Content>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={paletteActions}
        chats={chats}
        activeChatId={activeChatId}
        running={Boolean(running)}
        onActivateChat={activateChatFromPalette}
      />
      {toast && (
        <div className={`toast${toast.isError ? ' error' : ''}`} role="status" key={toast.id}>
          {toast.message}
        </div>
      )}
    </Tabs.Root>
  );
}
