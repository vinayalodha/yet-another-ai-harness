import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanError } from '../utils/formattingUtils';

function makeCommandId() {
  return `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useTerminalSession(activeChatId: any, active = true) {
  const [sessionId, setSessionId] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sessionIdRef = useRef(null);
  const activeChatIdRef = useRef(activeChatId);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId, active]);

  useEffect(() => {
    return window.codingHarness.onTerminalEvent((event) => {
      if (!event || !sessionIdRef.current || event.sessionId !== sessionIdRef.current) return;
      if (event.type === 'command_started') {
        setEntries((previous) =>
          previous.some((entry) => entry.id === event.entry.id) ? previous : [...previous, event.entry],
        );
        return;
      }
      if (event.type === 'output') {
        setEntries((previous) =>
          previous.map((entry) =>
            entry.id === event.commandId ? { ...entry, output: entry.output + event.data } : entry,
          ),
        );
        return;
      }
      if (event.type === 'command_complete') {
        setEntries((previous) =>
          previous.map((entry) =>
            entry.id === event.commandId ? { ...entry, running: false, exitCode: event.exitCode } : entry,
          ),
        );
        return;
      }
      if (event.type === 'cleared') {
        setEntries([]);
        return;
      }
      if (event.type === 'exit') {
        setError('Terminal session ended. Restart to continue.');
      }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!active) {
      setLoading(false);
      return undefined;
    }
    sessionIdRef.current = null;
    setSessionId(null);
    setEntries([]);
    setError('');
    if (!activeChatId) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    window.codingHarness
      .attachTerminal(activeChatId)
      .then((snapshot) => {
        if (cancelled) return;
        sessionIdRef.current = snapshot.sessionId;
        setSessionId(snapshot.sessionId);
        setEntries(snapshot.entries || []);
        if (!snapshot.alive) setError('Terminal session ended. Restart to continue.');
      })
      .catch((err) => {
        if (!cancelled) setError(cleanError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChatId]);

  const runCommand = useCallback(async (command) => {
    const activeSessionId = sessionIdRef.current;
    if (!activeSessionId) return false;
    const text = command.trim();
    if (!text) return false;
    setError('');
    try {
      await window.codingHarness.runTerminalCommand(activeSessionId, makeCommandId(), text);
      return true;
    } catch (err) {
      setError(cleanError(err));
      return false;
    }
  }, []);

  const clearEntries = useCallback(async () => {
    const activeSessionId = sessionIdRef.current;
    if (!activeSessionId) return;
    try {
      const snapshot = await window.codingHarness.clearTerminal(activeSessionId);
      setEntries(snapshot.entries || []);
      setError('');
    } catch (err) {
      setError(cleanError(err));
    }
  }, []);

  const restartTerminal = useCallback(async () => {
    if (!activeChatIdRef.current) return;
    setLoading(true);
    setError('');
    try {
      const snapshot = await window.codingHarness.restartTerminal(activeChatIdRef.current);
      sessionIdRef.current = snapshot.sessionId;
      setSessionId(snapshot.sessionId);
      setEntries(snapshot.entries || []);
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  return { sessionId, entries, loading, error, runCommand, clearEntries, restartTerminal };
}
