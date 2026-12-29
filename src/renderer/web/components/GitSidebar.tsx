import React, { useState } from 'react';
import { Button, Input } from '@flowstack-ui/atom';
import { BranchIcon, FolderIcon, RefreshIcon } from './Icons';
import { shortcutLabel } from '../utils/shortcutUtils';
import { formatRelativeTime } from '../utils/formattingUtils';
import { WorkspacePicker } from './WorkspacePicker';

function GitFileList({ activeChatId, status, statusError, loadingStatus, hasFiles, files, selectedPath, onSelectPath }) {
  if (!activeChatId) {
    return <div className="side-empty">Start a chat and choose a folder to inspect its git changes.</div>;
  }
  if (statusError) return <div className="side-empty error-text">{statusError}</div>;
  if (loadingStatus && !status) {
    return (
      <div className="side-empty">
        <span className="spinner" aria-hidden="true" /> Checking git status…
      </div>
    );
  }
  if (status && !status.isRepo) return <div className="side-empty">{status.reason}</div>;
  if (status && !hasFiles) return <div className="side-empty">Working tree clean.</div>;
  return files.map((file) => (
    <div key={file.path} role="listitem">
      <Button.Root
        className={`git-file-item${file.path === selectedPath ? ' active' : ''}`}
        onClick={() => onSelectPath(file.path)}
        title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}
      >
        <span className={`git-badge status-${file.status}`}>{file.badge}</span>
        <span className="git-file-copy">
          <span className="git-file-path">{file.path}</span>
          {file.origPath && <span className="git-file-orig">from {file.origPath}</span>}
        </span>
      </Button.Root>
    </div>
  ));
}

function GitWriteActions({ onCommit, onCreateBranch, disabled }: any) {
  const [commitMessage, setCommitMessage] = useState('');
  const [branchName, setBranchName] = useState('');
  return (
    <div className="git-write-actions">
      <div className="git-action-row">
        <Input.Root
          className="input git-action-input"
          value={commitMessage}
          onValueChange={setCommitMessage}
          placeholder="Commit message"
          aria-label="Commit message"
        />
        <Button.Root
          className="btn small primary"
          disabled={disabled || !commitMessage.trim()}
          onClick={async () => {
            if (await onCommit(commitMessage)) setCommitMessage('');
          }}
        >
          Commit
        </Button.Root>
      </div>
      <div className="git-action-row">
        <Input.Root
          className="input git-action-input"
          value={branchName}
          onValueChange={setBranchName}
          placeholder="New branch"
          aria-label="New branch name"
        />
        <Button.Root
          className="btn small secondary"
          disabled={disabled || !branchName.trim()}
          onClick={async () => {
            if (await onCreateBranch(branchName)) setBranchName('');
          }}
        >
          Branch
        </Button.Root>
      </div>
    </div>
  );
}

function CheckpointList({ checkpoints, restoringId, onRestore }) {
  return (
    <div className="checkpoint-section">
      <div className="checkpoint-heading">Checkpoints</div>
      {checkpoints.length === 0 ? (
        <div className="side-empty checkpoint-empty">No checkpoints yet for this chat.</div>
      ) : (
        <div className="checkpoint-list">
          {checkpoints.slice(0, 8).map((checkpoint: any) => (
            <div key={checkpoint.id || checkpoint.createdAt} className="checkpoint-item">
              <div className="checkpoint-copy">
                <span className="checkpoint-label">{checkpoint.label}</span>
                <span className="checkpoint-time">{formatRelativeTime(checkpoint.createdAt)}</span>
              </div>
              {checkpoint.id && checkpoint.restorable && (
                <Button.Root
                  className="btn small secondary checkpoint-restore"
                  disabled={restoringId === checkpoint.id}
                  onClick={() => onRestore(checkpoint)}
                >
                  {restoringId === checkpoint.id ? 'Restoring…' : 'Restore'}
                </Button.Root>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GitSidebar({
  activeChatId,
  workspaceName,
  status,
  loadingStatus,
  statusError,
  hasFiles,
  files,
  selectedPath,
  changeLabel,
  onSelectPath,
  onRefresh,
  chats,
  running,
  onSelectWorkspace,
  onCommit,
  onCreateBranch,
  gitBusy,
  checkpoints,
  restoringId,
  onRestoreCheckpoint,
}: any) {
  return (
    <aside className="side-panel git-side">
      <div className="git-side-head">
        <div className="git-side-title">
          <div className="git-heading">Git changes</div>
        </div>
        <Button.Root
          className="icon-btn"
          aria-label="Refresh git status"
          title={`Refresh git status (${shortcutLabel('R')})`}
          disabled={!activeChatId || loadingStatus}
          onClick={onRefresh}
        >
          <RefreshIcon size={16} className={loadingStatus ? 'spin-icon' : ''} />
        </Button.Root>
      </div>

      <WorkspacePicker
        chats={chats}
        activeChatId={activeChatId}
        onSelect={onSelectWorkspace}
        disabled={Boolean(running)}
      />

      {status && status.isRepo && (
        <div className="git-branch-row">
          <BranchIcon size={14} />
          <span className="git-branch" title={status.branch || ''}>
            {status.branch || 'HEAD'}
          </span>
          <span className="branch-count">{changeLabel}</span>
        </div>
      )}

      <div className="git-file-list" role="list">
        <GitFileList
          activeChatId={activeChatId}
          status={status}
          statusError={statusError}
          loadingStatus={loadingStatus}
          hasFiles={hasFiles}
          files={files}
          selectedPath={selectedPath}
          onSelectPath={onSelectPath}
        />
      </div>

      {status && status.isRepo && (
        <GitWriteActions onCommit={onCommit} onCreateBranch={onCreateBranch} disabled={Boolean(gitBusy)} />
      )}

      {activeChatId && (
        <CheckpointList checkpoints={checkpoints} restoringId={restoringId} onRestore={onRestoreCheckpoint} />
      )}

      {status && status.isRepo && status.truncated && (
        <div className="git-side-footer hint">Showing the first {files.length} changed files.</div>
      )}
      {status && status.isRepo && !status.truncated && (
        <div className="git-side-footer hint">Repository changes for the active chat workspace.</div>
      )}
    </aside>
  );
}
