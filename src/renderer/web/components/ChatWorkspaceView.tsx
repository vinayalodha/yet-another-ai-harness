import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChatComposer } from './ChatComposer';
import { EmptyChatState, NoChatEmptyState } from './ChatEmptyState';
import { ChatHistorySidebar } from './ChatHistorySidebar';
import { ChatTopBar } from './ChatTopBar';
import { ChatTranscript } from './ChatTranscript';
import { DeleteChatDialog } from './DeleteChatDialog';
import { buildTranscript } from '../utils/chatTranscriptUtils';
import { basename } from '../utils/formattingUtils';

function buildDisplayTurns(historyTurns, liveActive) {
  const turns = historyTurns.slice();
  if (!liveActive) return turns;
  if (liveActive.userText) turns.push({ id: `live-user-${liveActive.runId}`, role: 'user', text: liveActive.userText });
  turns.push({
    id: `live-assistant-${liveActive.runId}`,
    role: 'assistant',
    blocks: liveActive.blocks,
    footer: liveActive.footer,
    status: liveActive.status,
    live: liveActive.status === 'running',
  });
  return turns;
}

export function ChatWorkspaceView({
  settings,
  chats,
  activeChat,
  activeChatId,
  liveTurn,
  running,
  stopping,
  runStatus,
  busyAction,
  draft,
  onDraftChange,
  onSend,
  onStop,
  onNewChat,
  onActivateChat,
  onDeleteChat,
  onRenameChat,
  onTogglePinChat,
  onOpenSettings,
  showToast,
  scrollSignal,
  focusSignal,
}: any) {
  const [deleteTarget, setDeleteTarget] = useState(null);
  const messagesRef = useRef(null);
  const composerRef = useRef(null);
  const stickRef = useRef(true);
  const prevSignalRef = useRef(scrollSignal);
  const prevChatRef = useRef(activeChatId);

  const isRunning = Boolean(running);
  const providerState = settings && settings.providers ? settings.providers[settings.provider] : null;
  const providerLabel = (providerState && providerState.label) || (settings && settings.provider) || '';
  const model = (providerState && providerState.model) || '';
  const needsKey = Boolean(providerState && providerState.requiresApiKey && !providerState.hasApiKey);
  const showReasoning = Boolean(settings && settings.showReasoning);
  const workspaceName = activeChat ? basename(activeChat.workspace) : '';

  const historyTurns = useMemo(() => (activeChat ? buildTranscript(activeChat.messages) : []), [activeChat]);
  const liveActive = liveTurn && activeChat && liveTurn.chatId === activeChat.id ? liveTurn : null;
  const displayTurns = useMemo(() => buildDisplayTurns(historyTurns, liveActive), [historyTurns, liveActive]);

  useLayoutEffect(() => {
    if (prevChatRef.current !== activeChatId) {
      prevChatRef.current = activeChatId;
      stickRef.current = true;
    }
    if (prevSignalRef.current !== scrollSignal) {
      prevSignalRef.current = scrollSignal;
      stickRef.current = true;
    }
    const element = messagesRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  }, [displayTurns, liveActive, scrollSignal, activeChatId]);

  useEffect(() => {
    if (!activeChatId || isRunning) return undefined;
    const timer = setTimeout(() => {
      if (composerRef.current) composerRef.current.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [activeChatId]);

  useEffect(() => {
    if (!focusSignal) return undefined;
    const timer = setTimeout(() => {
      if (composerRef.current) composerRef.current.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [focusSignal]);

  useEffect(() => {
    if (isRunning) setDeleteTarget(null);
  }, [isRunning]);

  const handleScroll = () => {
    const element = messagesRef.current;
    if (!element) return;
    stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 140;
  };

  const handleSuggestion = (prompt) => {
    if (needsKey) {
      onDraftChange(prompt);
      showToast(`Add your ${providerLabel} API key in settings first.`, true);
      onOpenSettings();
      return;
    }
    onSend(prompt);
  };

  const handleCopyClick = async (event) => {
    const button = event.target.closest ? event.target.closest('.copy-code') : null;
    if (!button) return;
    const block = button.closest('.code-block');
    const code = block ? block.querySelector('code') : null;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent || '');
      const previous = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => {
        if (button.isConnected) button.textContent = previous;
      }, 1200);
    } catch {
      showToast('Could not copy code to clipboard.', true);
    }
  };

  const showEmptyChat = Boolean(activeChat && historyTurns.length === 0 && !liveActive);
  const showNoChat = !activeChat;

  return (
    <div className="view-panel" data-testid="chat-view">
      <ChatHistorySidebar
        chats={chats}
        activeChatId={activeChatId}
        providerState={providerState}
        providerLabel={providerLabel}
        isRunning={isRunning}
        busyAction={busyAction}
        onNewChat={onNewChat}
        onActivateChat={onActivateChat}
        onDeleteRequest={setDeleteTarget}
        onRenameChat={onRenameChat}
        onTogglePinChat={onTogglePinChat}
        onOpenSettings={onOpenSettings}
      />

      <main className="main-panel">
        <ChatTopBar
          activeChat={activeChat}
          workspaceName={workspaceName}
          providerLabel={providerLabel}
          model={model}
          providerState={providerState}
          isRunning={isRunning}
          runStatus={runStatus}
          onOpenSettings={onOpenSettings}
        />

        <section
          className="messages"
          ref={messagesRef}
          onScroll={handleScroll}
          onClick={handleCopyClick}
          aria-live="polite"
        >
          <div className="messages-inner">
            {showNoChat && <NoChatEmptyState busyAction={busyAction} onNewChat={onNewChat} />}
            {showEmptyChat && (
              <EmptyChatState
                workspaceName={workspaceName}
                needsKey={needsKey}
                providerLabel={providerLabel}
                onOpenSettings={onOpenSettings}
                onSuggestion={handleSuggestion}
              />
            )}
            {!showNoChat && !showEmptyChat && (
              <ChatTranscript turns={displayTurns} showReasoning={showReasoning} />
            )}
          </div>
        </section>

        {activeChat && (
          <ChatComposer
            draft={draft}
            onDraftChange={onDraftChange}
            onSend={onSend}
            isRunning={isRunning}
            stopping={stopping}
            onStop={onStop}
            busyAction={busyAction}
            composerRef={composerRef}
            showToast={showToast}
          />
        )}
      </main>

      <DeleteChatDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={onDeleteChat} />
    </div>
  );
}
