import React, { useState } from 'react';
import { Button, Input } from '@flowstack-ui/atom';
import { EditIcon, FolderIcon, LogoIcon, PinIcon, PlusIcon, SlidersIcon, TrashIcon } from './Icons';
import { formatRelativeTime } from '../utils/formattingUtils';
import { shortcutLabel } from '../utils/shortcutUtils';

function HistoryListItem({
  chat,
  isActive,
  disabled,
  editing,
  editingTitle,
  onStartRename,
  onChangeTitle,
  onCommitRename,
  onCancelRename,
  onActivate,
  onDelete,
  onTogglePin,
}: any) {
  const pinLabel = chat.pinned ? `Unpin chat ${chat.title}` : `Pin chat ${chat.title}`;
  return (
    <div
      role="listitem"
      className={`history-item-wrap${isActive ? ' active' : ''}${chat.pinned ? ' pinned' : ''}`}
    >
      {editing ? (
        <div className="history-rename-wrap">
          <Input.Root
            className="input history-rename-input"
            value={editingTitle}
            onValueChange={onChangeTitle}
            aria-label="Chat title"
            autoFocus
            onFocus={(event: any) => event.target.select()}
            onKeyDown={(event: any) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onCommitRename();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancelRename();
              }
            }}
            onBlur={onCommitRename}
          />
        </div>
      ) : (
        <>
          <Button.Root
            className="history-item"
            disabled={disabled}
            onClick={() => onActivate(chat.id)}
            title={chat.title}
          >
            <span className="history-title">
              {chat.pinned && <PinIcon size={11} />}
              <span className="history-title-text">{chat.title}</span>
            </span>
            <span className="history-meta">
              <FolderIcon size={11} />
              <span className="history-workspace">{chat.workspaceName}</span>
              <span className="meta-dot">·</span>
              <span>{formatRelativeTime(chat.updatedAt)}</span>
            </span>
          </Button.Root>
          <div className="history-actions">
            <Button.Root
              className={`history-action history-pin${chat.pinned ? ' active' : ''}`}
              aria-label={pinLabel}
              title={pinLabel}
              disabled={disabled}
              onClick={() => onTogglePin(chat)}
            >
              <PinIcon size={13} />
            </Button.Root>
            <Button.Root
              className="history-action history-rename"
              aria-label={`Rename chat ${chat.title}`}
              title="Rename chat"
              disabled={disabled}
              onClick={() => onStartRename(chat)}
            >
              <EditIcon size={13} />
            </Button.Root>
            <Button.Root
              className="history-action history-delete"
              aria-label={`Delete chat ${chat.title}`}
              title="Delete chat"
              disabled={disabled}
              onClick={() => onDelete(chat)}
            >
              <TrashIcon size={13} />
            </Button.Root>
          </div>
        </>
      )}
    </div>
  );
}

export function ChatHistorySidebar({
  chats,
  activeChatId,
  providerState,
  providerLabel,
  isRunning,
  busyAction,
  onNewChat,
  onActivateChat,
  onDeleteRequest,
  onRenameChat,
  onTogglePinChat,
  onOpenSettings,
}: any) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const disabled = isRunning || Boolean(busyAction);
  const needsKey = Boolean(providerState && providerState.requiresApiKey && !providerState.hasApiKey);
  const keyLabel =
    providerState && providerState.hasApiKey
      ? `••••${providerState.apiKeyHint || ''}`
      : needsKey
        ? 'No API key'
        : 'No key needed';

  const startRename = (chat: any) => {
    setEditingId(chat.id);
    setEditingTitle(chat.title);
  };

  const commitRename = async () => {
    if (!editingId) return;
    const id = editingId;
    const title = editingTitle.trim();
    setEditingId(null);
    if (!title) return;
    await onRenameChat(id, title);
  };

  return (
    <aside className="side-panel chat-side">
      <div className="side-brand">
        <div className="brand-mark" aria-hidden="true">
          <LogoIcon size={21} />
        </div>
        <div>
          <div className="brand-name">Yet Another AI Harness</div>
          <div className="brand-sub">AI coding agent harness</div>
        </div>
      </div>

      <Button.Root
        className="btn primary new-chat-btn"
        onClick={onNewChat}
        disabled={disabled}
        title={`New chat (${shortcutLabel('N')})`}
      >
        <PlusIcon size={15} />
        {busyAction === 'new-chat' ? 'Choosing folder…' : 'New chat'}
      </Button.Root>

      <div className="side-section-head">
        <span className="label">Chats</span>
        <span className="side-count">{chats.length}</span>
      </div>

      <div className="history-list" role="list">
        {chats.length === 0 ? (
          <div className="side-empty">
            No chats yet.
            <br />
            Start one and choose a folder.
          </div>
        ) : (
          chats.map((chat: any) => (
            <HistoryListItem
              key={chat.id}
              chat={chat}
              isActive={chat.id === activeChatId}
              disabled={disabled}
              editing={editingId === chat.id}
              editingTitle={editingTitle}
              onStartRename={startRename}
              onChangeTitle={setEditingTitle}
              onCommitRename={commitRename}
              onCancelRename={() => setEditingId(null)}
              onActivate={onActivateChat}
              onDelete={onDeleteRequest}
              onTogglePin={onTogglePinChat}
            />
          ))
        )}
      </div>

      <div className="side-footer">
        <div className="side-key-row">
          <span className={`key-dot${providerState && providerState.hasApiKey ? ' ok' : ''}`} aria-hidden="true" />
          <span className="side-key-text" title={providerLabel}>
            {providerLabel} · {keyLabel}
          </span>
        </div>

        <Button.Root
          className="btn secondary full"
          onClick={onOpenSettings}
          title={`Settings (${shortcutLabel(',')})`}
        >
          <SlidersIcon size={14} />
          Settings
        </Button.Root>
      </div>
    </aside>
  );
}
