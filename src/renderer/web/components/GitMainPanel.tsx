import React, { useMemo } from 'react';
import { Button } from '@flowstack-ui/atom';
import { FolderIcon, GitIcon, LogoIcon, PlusIcon, RefreshIcon } from './Icons';
import { parseUnifiedDiff } from '../utils/unifiedDiffParser';

function DiffRows({ diff }: any) {
  const rows = useMemo(() => parseUnifiedDiff(diff), [diff]);
  return (
    <div className="diff-view" role="region" aria-label="File diff" tabIndex={0}>
      {rows.map((row, index) => {
        const isChange = row.type === 'add' || row.type === 'del' || row.type === 'ctx';
        const sign = row.type === 'add' ? '+' : row.type === 'del' ? '-' : row.type === 'ctx' ? ' ' : '';
        return (
          <div key={index} className={`diff-row diff-${row.type}`}>
            <span className="diff-gutter">{isChange && row.oldNo !== null ? row.oldNo : ''}</span>
            <span className="diff-gutter">{isChange && row.newNo !== null ? row.newNo : ''}</span>
            <span className="diff-sign" aria-hidden="true">
              {sign}
            </span>
            <span className="diff-code">{row.text || ' '}</span>
          </div>
        );
      })}
    </div>
  );
}

function GitEmptyState({ icon, title, children, footnote, action }: any) {
  return (
    <div className="empty-state git-empty">
      {icon === 'glow' && <div className="empty-glow" aria-hidden="true" />}
      <div className="empty-mark" aria-hidden="true">
        {icon === 'logo' ? <LogoIcon size={26} /> : <GitIcon size={28} />}
      </div>
      <h2>{title}</h2>
      {children}
      {footnote && <p className="empty-footnote">{footnote}</p>}
      {action && <div className="empty-actions">{action}</div>}
    </div>
  );
}

function GitTopBar({ activeChat, workspaceName, selectedFile, status, loadingStatus }: any) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{selectedFile ? selectedFile.path : 'Git diff'}</h1>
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
          <span>{status && status.isRepo ? `branch ${status.branch || 'HEAD'}` : 'Git changes'}</span>
        </div>
      </div>
      <div className="topbar-actions">
        {loadingStatus && status && (
          <span className="tiny-loading">
            <span className="spinner" aria-hidden="true" /> Refreshing…
          </span>
        )}
      </div>
    </header>
  );
}

function GitDiffContent({ loadingDiff, diffError, diffResult, selectedPath, selectedFile, onStage, onUnstage, onRevert, gitBusy }: any) {
  if (loadingDiff) {
    return (
      <div className="empty-state git-empty">
        <div className="loading-block">
          <span className="spinner" aria-hidden="true" /> Loading diff…
        </div>
      </div>
    );
  }
  if (diffError) {
    return (
      <div className="git-diff-message">
        <div className="notice error">{diffError}</div>
      </div>
    );
  }
  if (!diffResult && !selectedPath) {
    return (
      <GitEmptyState icon="logo" title="Select a changed file">
        <p className="empty-copy">Choose a file on the left to view its diff.</p>
      </GitEmptyState>
    );
  }
  if (!diffResult) return null;
  return (
    <div className="diff-card">
      <div className="diff-card-head">
        {selectedFile && <span className={`git-badge status-${selectedFile.status}`}>{selectedFile.badge}</span>}
        <span className="diff-path">{selectedFile ? selectedFile.path : diffResult.path}</span>
        {selectedFile && selectedFile.origPath && <span className="diff-orig">from {selectedFile.origPath}</span>}
        <span className="diff-kind">{diffResult.untracked ? 'Untracked' : 'Tracked'}</span>
        {selectedFile && (
          <div className="git-file-actions">
            {selectedFile.index !== ' ' && selectedFile.index !== '?' && (
              <Button.Root
                className="btn small secondary"
                disabled={Boolean(gitBusy)}
                onClick={() => onUnstage(selectedFile.path)}
              >
                Unstage
              </Button.Root>
            )}
            {(selectedFile.index === '?' || selectedFile.worktree !== ' ') && (
              <Button.Root
                className="btn small secondary"
                disabled={Boolean(gitBusy)}
                onClick={() => onStage(selectedFile.path)}
              >
                Stage
              </Button.Root>
            )}
            <Button.Root
              className="btn small ghost danger-text"
              disabled={Boolean(gitBusy)}
              onClick={() => onRevert(selectedFile.path)}
            >
              Discard
            </Button.Root>
          </div>
        )}
      </div>
      {diffResult.diff ? (
        <DiffRows diff={diffResult.diff} />
      ) : (
        <div className="diff-empty-note">{diffResult.note || 'No diff to show.'}</div>
      )}
      {diffResult.diff && diffResult.note && <div className="diff-bottom-note">{diffResult.note}</div>}
    </div>
  );
}

function GitContent({
  activeChatId,
  workspaceName,
  busyAction,
  onNewChat,
  onRetry,
  status,
  statusError,
  loadingStatus,
  hasFiles,
  selectedPath,
  selectedFile,
  diffResult,
  loadingDiff,
  diffError,
  onStage,
  onUnstage,
  onRevert,
  gitBusy,
}: any) {
  if (!activeChatId) {
    return (
      <GitEmptyState
        icon="glow"
        title="No workspace yet"
        footnote={null}
        action={
          <Button.Root className="btn primary btn-large" onClick={onNewChat} disabled={Boolean(busyAction)}>
            <PlusIcon size={16} />
            New chat
          </Button.Root>
        }
      >
        <p className="empty-copy">
          Git changes are scoped to the active chat’s folder. Start a new chat and choose a repository to see its
          changes and diffs here.
        </p>
      </GitEmptyState>
    );
  }
  if (statusError) {
    return (
      <GitEmptyState
        title="Could not read git status"
        action={
          <Button.Root className="btn secondary" onClick={onRetry}>
            <RefreshIcon size={15} /> Try again
          </Button.Root>
        }
      >
        <p className="empty-copy">{statusError}</p>
      </GitEmptyState>
    );
  }
  if (loadingStatus && !status) {
    return (
      <div className="empty-state git-empty">
        <div className="loading-block">
          <span className="spinner" aria-hidden="true" /> Checking git status…
        </div>
      </div>
    );
  }
  if (status && !status.isRepo) {
    return (
      <GitEmptyState
        title="Not a git repository"
        footnote="Run “git init” in the folder or start a new chat with a repository folder."
      >
        <p className="empty-copy">{status.reason}</p>
      </GitEmptyState>
    );
  }
  if (status && status.isRepo && !hasFiles) {
    return (
      <GitEmptyState title="Working tree clean" footnote="Use the refresh button after making changes outside the app.">
        <p className="empty-copy">
          No modified, staged, or untracked files in <strong>{workspaceName}</strong>.
        </p>
      </GitEmptyState>
    );
  }
  if (status && status.isRepo && hasFiles) {
    return (
      <GitDiffContent
        loadingDiff={loadingDiff}
        diffError={diffError}
        diffResult={diffResult}
        selectedPath={selectedPath}
        selectedFile={selectedFile}
        onStage={onStage}
        onUnstage={onUnstage}
        onRevert={onRevert}
        gitBusy={gitBusy}
      />
    );
  }
  return null;
}

export function GitMainPanel({
  activeChat,
  activeChatId,
  workspaceName,
  busyAction,
  onNewChat,
  onRetry,
  status,
  statusError,
  loadingStatus,
  hasFiles,
  selectedPath,
  selectedFile,
  diffResult,
  loadingDiff,
  diffError,
  onStage,
  onUnstage,
  onRevert,
  gitBusy,
}: any) {
  return (
    <main className="main-panel git-main">
      <GitTopBar
        activeChat={activeChat}
        workspaceName={workspaceName}
        selectedFile={selectedFile}
        status={status}
        loadingStatus={loadingStatus}
      />
      <section className="git-content">
        <GitContent
          activeChatId={activeChatId}
          workspaceName={workspaceName}
          busyAction={busyAction}
          onNewChat={onNewChat}
          onRetry={onRetry}
          status={status}
          statusError={statusError}
          loadingStatus={loadingStatus}
          hasFiles={hasFiles}
          selectedPath={selectedPath}
          selectedFile={selectedFile}
          diffResult={diffResult}
          loadingDiff={loadingDiff}
          diffError={diffError}
          onStage={onStage}
          onUnstage={onUnstage}
          onRevert={onRevert}
          gitBusy={gitBusy}
        />
      </section>
    </main>
  );
}
