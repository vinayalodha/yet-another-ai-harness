import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyAgentEventToTurn,
  createLiveTurn,
  finalizeLiveTurn,
} from '../utils/chatTranscriptUtils';
import { cleanError, deriveChatTitle, makeRunId } from '../utils/formattingUtils';

function statusTextForEvent(event) {
  if (event.type === 'assistant_delta') return 'Writing response…';
  if (event.type === 'step_complete') return event.toolCallCount > 0 ? 'Preparing tools…' : 'Finishing…';
  if (event.type === 'tool_start') return 'Running tool…';
  if (event.type === 'tool_result') return 'Thinking…';
  if (event.type === 'context_compacted') return 'Compacting context…';
  if (event.type === 'model_fallback') return 'Switching models…';
  return '';
}

function validateProviderConfiguration(provider) {
  if (!provider) return 'Choose a provider in settings first.';
  if (provider.requiresApiKey && !provider.hasApiKey) {
    return `Add your ${provider.label} API key in settings first.`;
  }
  if (!provider.model || !provider.model.trim()) return 'Choose a model in settings first.';
  return '';
}

function applyOptimisticChatTitle({ chat, text, setActiveChat, setChats, activeChatRef }) {
  if ((chat.title !== 'New chat' && chat.title) || chat.messages.length > 0) return;
  const title = deriveChatTitle(text);
  const updatedChat = { ...chat, title };
  activeChatRef.current = updatedChat;
  setActiveChat(updatedChat);
  setChats((previous) => previous.map((item) => (item.id === chat.id ? { ...item, title } : item)));
}

export function useAgentRunner({
  activeChatIdRef,
  activeChatRef,
  settingsRef,
  draft,
  setDraft,
  setActiveChat,
  setChats,
  setScrollSignal,
  showToast,
  openSettings,
  busyAction,
}) {
  const [liveTurn, setLiveTurn] = useState(null);
  const [running, setRunning] = useState(null);
  const [runStatus, setRunStatus] = useState('');
  const [stopping, setStopping] = useState(false);
  const runningRef = useRef(null);

  const isAgentRunning = useCallback(() => Boolean(runningRef.current), []);
  const clearLiveTurn = useCallback(() => setLiveTurn(null), []);

  const finishRun = useCallback((info) => {
    if (runningRef.current === info) {
      runningRef.current = null;
      setRunning(null);
    }
    setStopping(false);
    setRunStatus('');
  }, []);

  const refreshCompletedChat = useCallback(
    async (info) => {
      try {
        const [chat, state] = await Promise.all([
          window.codingHarness.getChat(info.chatId),
          window.codingHarness.bootstrap(),
        ]);
        setChats(Array.isArray(state.chats) ? state.chats : []);
        if (activeChatIdRef.current === info.chatId && chat) {
          activeChatRef.current = chat;
          setActiveChat(chat);
        }
      } catch (err) {
        showToast(`Could not refresh the chat: ${cleanError(err)}`, true);
      }
    },
    [activeChatIdRef, activeChatRef, setActiveChat, setChats, showToast],
  );

  const completeTurn = useCallback(
    async (info, result) => {
      if (!info || info.completed) return;
      info.completed = true;
      const finalResult = result || { status: 'error', error: 'The agent returned no result.' };

      if (finalResult.status === 'complete') {
        await refreshCompletedChat(info);
        setLiveTurn((previous) => (previous && previous.runId === info.runId ? null : previous));
      } else {
        setLiveTurn((previous) =>
          previous && previous.runId === info.runId ? finalizeLiveTurn(previous, finalResult) : previous,
        );
      }
      finishRun(info);
    },
    [finishRun, refreshCompletedChat],
  );

  const handleAgentEvent = useCallback(
    (event) => {
      if (!event || !event.type) return;
      const info = runningRef.current;
      if (!info || event.runId !== info.runId) return;
      if (event.type === 'turn_complete') {
        completeTurn(info, event.result);
        return;
      }
      setLiveTurn((previous) =>
        previous && previous.runId === event.runId ? applyAgentEventToTurn(previous, event) : previous,
      );
      const nextStatus = statusTextForEvent(event);
      if (nextStatus) setRunStatus(nextStatus);
    },
    [completeTurn],
  );

  useEffect(() => window.codingHarness.onAgentEvent(handleAgentEvent), [handleAgentEvent]);

  const handleSendFailure = useCallback(
    (runId, info, err) => {
      if (info.completed) return;
      info.completed = true;
      setLiveTurn((previous) =>
        previous && previous.runId === runId
          ? finalizeLiveTurn(previous, { status: 'error', error: `Failed to send message: ${cleanError(err)}` })
          : previous,
      );
      finishRun(info);
    },
    [finishRun],
  );

  const handleSend = useCallback(
    (overrideText) => {
      if (runningRef.current || busyAction || !settingsRef.current) return false;
      const chat = activeChatRef.current;
      if (!chat) {
        showToast('Start a new chat and choose a folder first.', true);
        return false;
      }
      const text = (typeof overrideText === 'string' ? overrideText : draft).trim();
      if (!text) return false;

      const provider = settingsRef.current.providers[settingsRef.current.provider];
      const configurationError = validateProviderConfiguration(provider);
      if (configurationError) {
        showToast(configurationError, true);
        openSettings();
        return false;
      }

      const runId = makeRunId();
      const info = { runId, chatId: chat.id, completed: false };
      runningRef.current = info;
      setRunning(info);
      setStopping(false);
      setRunStatus('Working…');
      setLiveTurn(createLiveTurn({ chatId: chat.id, runId, userText: text }));
      setDraft('');
      setScrollSignal((value) => value + 1);
      applyOptimisticChatTitle({ chat, text, setActiveChat, setChats, activeChatRef });

      (async () => {
        let result;
        try {
          result = await window.codingHarness.sendMessage({ chatId: chat.id, runId, text });
        } catch (err) {
          handleSendFailure(runId, info, err);
          return;
        }
        if (!info.completed) {
          setTimeout(() => {
            if (!info.completed) completeTurn(info, result);
          }, 250);
        }
      })();
      return true;
    },
    [
      activeChatRef,
      busyAction,
      completeTurn,
      draft,
      handleSendFailure,
      openSettings,
      setActiveChat,
      setChats,
      setDraft,
      setScrollSignal,
      settingsRef,
      showToast,
    ],
  );

  const handleStop = useCallback(async () => {
    const info = runningRef.current;
    if (!info || stopping) return;
    setStopping(true);
    setRunStatus('Stopping…');
    try {
      await window.codingHarness.cancelRun(info.runId);
    } catch (err) {
      setStopping(false);
      showToast(cleanError(err), true);
    }
  }, [showToast, stopping]);

  return {
    liveTurn,
    running,
    runStatus,
    stopping,
    handleSend,
    handleStop,
    clearLiveTurn,
    showLocalTurn: setLiveTurn,
    isAgentRunning,
  };
}
