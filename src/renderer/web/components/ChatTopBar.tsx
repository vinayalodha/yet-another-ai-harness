import React from 'react';
import { Button } from '@flowstack-ui/atom';
import { FolderIcon, SlidersIcon } from './Icons';

export function ChatTopBar({
  activeChat,
  workspaceName,
  providerLabel,
  model,
  providerState,
  isRunning,
  runStatus,
  onOpenSettings,
}) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{activeChat ? activeChat.title : 'New chat'}</h1>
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
          <span>
            {providerLabel}
            {model ? ` · ${model}` : ''}
          </span>
        </div>
      </div>
      <div className="topbar-actions">
        {isRunning && (
          <span className="run-status">
            <span className="spinner" aria-hidden="true" />
            <span>{runStatus || 'Working…'}</span>
          </span>
        )}
        {providerState && (
          <Button.Root className="btn ghost model-pill" onClick={onOpenSettings} title="Change provider or model">
            <SlidersIcon size={14} />
            <span className="model-pill-text">{model || 'Choose model'}</span>
          </Button.Root>
        )}
      </div>
    </header>
  );
}
