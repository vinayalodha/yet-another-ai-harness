import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanError } from '../utils/formattingUtils';

function emptyRepositoryState() {
  return {
    status: null,
    statusError: '',
    selectedPath: null,
    diffResult: null,
    diffError: '',
  };
}

export function useGitRepositoryData(activeChatId: any, active = true) {
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [selectedPath, setSelectedPath] = useState(null);
  const [diffResult, setDiffResult] = useState(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diffError, setDiffError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const lastChatRef = useRef(undefined);

  const clearRepositoryState = () => {
    const empty = emptyRepositoryState();
    setStatus(empty.status);
    setStatusError(empty.statusError);
    setSelectedPath(empty.selectedPath);
    setDiffResult(empty.diffResult);
    setDiffError(empty.diffError);
  };

  useEffect(() => {
    let cancelled = false;
    if (!active) {
      setLoadingStatus(false);
      return undefined;
    }
    const sameChat = lastChatRef.current === activeChatId;
    lastChatRef.current = activeChatId;

    if (!activeChatId) {
      clearRepositoryState();
      setLoadingStatus(false);
      return undefined;
    }
    if (!sameChat) clearRepositoryState();
    setLoadingStatus(true);

    (async () => {
      try {
        const result = await window.codingHarness.gitStatus(activeChatId);
        if (cancelled) return;
        setStatus(result);
        setStatusError('');
        setSelectedPath((previous) => {
          const files = Array.isArray(result.files) ? result.files : [];
          if (sameChat && previous && files.some((file) => file.path === previous)) return previous;
          return files[0] ? files[0].path : null;
        });
      } catch (err) {
        if (cancelled) return;
        setStatus(null);
        setSelectedPath(null);
        setStatusError(cleanError(err));
      } finally {
        if (!cancelled) setLoadingStatus(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeChatId, refreshTick, active]);

  useEffect(() => {
    if (!active || !activeChatId || !selectedPath || !status || !status.isRepo) {
      setDiffResult(null);
      setDiffError('');
      setLoadingDiff(false);
      return undefined;
    }
    let cancelled = false;
    setLoadingDiff(true);
    setDiffError('');
    setDiffResult(null);

    (async () => {
      try {
        const result = await window.codingHarness.gitDiff(activeChatId, selectedPath);
        if (cancelled) return;
        setDiffResult(result);
        if (result && result.error) setDiffError(result.error);
      } catch (err) {
        if (cancelled) return;
        setDiffResult(null);
        setDiffError(cleanError(err));
      } finally {
        if (!cancelled) setLoadingDiff(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeChatId, selectedPath, status, refreshTick, active]);

  const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);
  const files = status && Array.isArray(status.files) ? status.files : [];
  const selectedFile = files.find((file) => file.path === selectedPath) || null;
  const hasFiles = files.length > 0;

  return {
    status,
    loadingStatus,
    statusError,
    selectedPath,
    setSelectedPath,
    diffResult,
    loadingDiff,
    diffError,
    files,
    selectedFile,
    hasFiles,
    refresh,
  };
}
