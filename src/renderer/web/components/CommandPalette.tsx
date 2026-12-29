import React, { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, Input } from '@flowstack-ui/atom';

export function CommandPalette({ open, onClose, actions, chats, activeChatId, running, onActivateChat }: any) {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setHighlight(0);
    }
  }, [open]);

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matchedActions = actions
      .filter((action: any) => !needle || `${action.label} ${action.meta || ''}`.toLowerCase().includes(needle))
      .map((action: any) => ({ ...action, kind: 'action' }));
    const matchedChats = chats
      .filter((chat: any) => !needle || `${chat.title} ${chat.workspaceName}`.toLowerCase().includes(needle))
      .map((chat: any) => ({
        id: `chat-${chat.id}`,
        kind: 'chat',
        label: chat.title,
        meta: `${chat.pinned ? 'Pinned · ' : ''}${chat.workspaceName}`,
        chatId: chat.id,
        disabled: running || chat.id === activeChatId,
      }));
    return [...matchedActions, ...matchedChats];
  }, [actions, chats, query, running, activeChatId]);

  useEffect(() => {
    if (highlight >= items.length) setHighlight(0);
  }, [items.length, highlight]);

  const runItem = (item: any) => {
    if (!item || item.disabled) return;
    onClose();
    if (item.kind === 'chat') onActivateChat(item.chatId);
    else item.run();
  };

  const handleKeyDown = (event: any) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((value) => (items.length ? (value + 1) % items.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((value) => (items.length ? (value - 1 + items.length) % items.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runItem(items[highlight]);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Positioner className="modal-positioner command-palette-positioner">
          <Dialog.Content className="modal-card command-palette-card">
            <Dialog.Title className="sr-only">Command palette</Dialog.Title>
            <Dialog.Description className="sr-only">Search for actions and chats.</Dialog.Description>
            <Input.Root
              className="input palette-input"
              value={query}
              onValueChange={setQuery}
              onKeyDown={handleKeyDown}
              placeholder="Search chats and actions…"
              aria-label="Search chats and actions"
              autoFocus
              spellCheck={false}
              autoComplete="off"
            />
            <div className="palette-list" role="listbox">
              {items.length === 0 ? (
                <div className="palette-empty">No matching chats or actions.</div>
              ) : (
                items.map((item: any, index: number) => (
                  <Button.Root
                    key={item.id}
                    className="palette-item"
                    data-active={index === highlight ? 'true' : 'false'}
                    disabled={item.disabled}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => runItem(item)}
                  >
                    <span>{item.label}</span>
                    <span className="palette-item-meta">{item.meta}</span>
                  </Button.Root>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
