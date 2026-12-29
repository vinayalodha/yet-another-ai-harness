import React from 'react';
import { Select } from '@flowstack-ui/atom';
import { ChevronDownIcon, FolderIcon } from './Icons';

export function WorkspacePicker({ chats, activeChatId, onSelect, disabled = false, className = '' }: any) {
  const options = chats.map((chat: any) => ({
    value: chat.id,
    label: `${chat.title} — ${chat.workspaceName}`,
  }));
  return (
    <Select.Root
      value={activeChatId || ''}
      onValueChange={onSelect}
      items={options}
      disabled={disabled || chats.length === 0}
    >
      <Select.Trigger className={`select-trigger workspace-select-trigger ${className}`} aria-label="Select active workspace">
        <span className="workspace-select-copy">
          <FolderIcon size={13} />
          <Select.Value placeholder="Choose existing workspace" />
        </span>
        <Select.Icon className="select-icon">
          <ChevronDownIcon size={14} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="select-content">
          <Select.Viewport className="select-viewport">
            {chats.map((chat: any) => (
              <Select.Item key={chat.id} value={chat.id} className="select-item">
                <Select.ItemText>{`${chat.title} — ${chat.workspaceName}`}</Select.ItemText>
                <Select.ItemIndicator className="select-indicator">✓</Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
