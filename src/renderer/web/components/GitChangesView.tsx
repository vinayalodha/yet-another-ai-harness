import React, { useCallback, useEffect, useState } from 'react';
import { GitMainPanel } from './GitMainPanel';
import { GitSidebar } from './GitSidebar';
import { useGitRepositoryData } from '../hooks/useGitRepositoryData';
import { basename, cleanError } from '../utils/formattingUtils';

function changeSummary(files, status) {
  if (files.length === 0) return 'No changes';
  const truncated = Boolean(status && status.truncated);
  const plural = files.length !== 1 || truncated;
  return `${files.length}${truncated ? '+' : ''} change${plural ? 's' : ''}`;
}

export function GitChangesView({ activeChat, activeChatId, busyAction, onNewChat, chats, running, onSelectWorkspace, showToast, active = true }: any) {
  const repository = useGitRepositoryData(activeChatId, active);
  const [checkpoints, setCheckpoints] = useState<any[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [gitBusy, setGitBusy] = useState(false);
  const workspaceName = activeChat ? basename(activeChat.workspace) : '';

  const loadCheckpoints = useCallback(async () => {
    if (!active || !activeChatId) return;
    try {
      setCheckpoints(await window.codingHarness.listCheckpoints(activeChatId));
    } catch {
      setCheckpoints([]);
    }
  }, [active, activeChatId]);

  useEffect(() => {
    loadCheckpoints();
  }, [loadCheckpoints, repository.status]);

  const handleRestoreCheckpoint = useCallback(
    async (checkpoint: any) => {
      if (!checkpoint || !checkpoint.id || restoringId) return;
      setRestoringId(checkpoint.id);
      try {
        await window.codingHarness.restoreCheckpoint(checkpoint.id);
        showToast('Workspace restored from checkpoint.');
        repository.refresh();
        await loadCheckpoints();
      } catch (err) {
        showToast(cleanError(err), true);
      } finally {
        setRestoringId(null);
      }
    },
    [loadCheckpoints, repository, restoringId, showToast],
  );

  useEffect(() => {
    if (!active) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() !== 'r') return;
      event.preventDefault();
      repository.refresh();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [repository.refresh, active]);

  const runGitAction = useCallback(
    async (action: () => Promise<any>, message: string) => {
      if (!activeChatId || gitBusy) return false;
      setGitBusy(true);
      try {
        await action();
        showToast(message);
        repository.refresh();
        return true;
      } catch (err) {
        showToast(cleanError(err), true);
        return false;
      } finally {
        setGitBusy(false);
      }
    },
    [activeChatId, gitBusy, repository, showToast],
  );

  const handleStage = useCallback(
    (filePath: string) => runGitAction(() => window.codingHarness.gitStage(activeChatId, filePath), 'File staged.'),
    [activeChatId, runGitAction],
  );
  const handleUnstage = useCallback(
    (filePath: string) => runGitAction(() => window.codingHarness.gitUnstage(activeChatId, filePath), 'File unstaged.'),
    [activeChatId, runGitAction],
  );
  const handleRevert = useCallback(
    (filePath: string) => runGitAction(() => window.codingHarness.gitRevert(activeChatId, filePath), 'File changes discarded.'),
    [activeChatId, runGitAction],
  );
  const handleCommit = useCallback(
    (message: string) => runGitAction(() => window.codingHarness.gitCommit(activeChatId, message), 'Changes committed.'),
    [activeChatId, runGitAction],
  );
  const handleCreateBranch = useCallback(
    (name: string) => runGitAction(() => window.codingHarness.gitCreateBranch(activeChatId, name), `Switched to new branch ${name}.`),
    [activeChatId, runGitAction],
  );

  return (
    <div className="view-panel" data-testid="git-view">
      <GitSidebar
        activeChatId={activeChatId}
        workspaceName={workspaceName}
        status={repository.status}
        loadingStatus={repository.loadingStatus}
        statusError={repository.statusError}
        hasFiles={repository.hasFiles}
        files={repository.files}
        selectedPath={repository.selectedPath}
        changeLabel={changeSummary(repository.files, repository.status)}
        onSelectPath={repository.setSelectedPath}
        onRefresh={repository.refresh}
        chats={chats}
        running={running}
        onSelectWorkspace={onSelectWorkspace}
        onCommit={handleCommit}
        onCreateBranch={handleCreateBranch}
        gitBusy={gitBusy}
        checkpoints={checkpoints}
        restoringId={restoringId}
        onRestoreCheckpoint={handleRestoreCheckpoint}
      />
      <GitMainPanel
        activeChat={activeChat}
        activeChatId={activeChatId}
        workspaceName={workspaceName}
        busyAction={busyAction}
        onNewChat={onNewChat}
        onRetry={repository.refresh}
        status={repository.status}
        statusError={repository.statusError}
        loadingStatus={repository.loadingStatus}
        hasFiles={repository.hasFiles}
        selectedPath={repository.selectedPath}
        selectedFile={repository.selectedFile}
        diffResult={repository.diffResult}
        loadingDiff={repository.loadingDiff}
        diffError={repository.diffError}
        onStage={handleStage}
        onUnstage={handleUnstage}
        onRevert={handleRevert}
        gitBusy={gitBusy}
      />
    </div>
  );
}
