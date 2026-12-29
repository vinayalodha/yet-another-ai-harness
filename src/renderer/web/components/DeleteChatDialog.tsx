import React from 'react';
import { AlertDialog } from '@flowstack-ui/atom';

export function DeleteChatDialog({ target, onClose, onConfirm }) {
  return (
    <AlertDialog.Root
      open={Boolean(target)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="modal-overlay" />
        <AlertDialog.Content className="modal-card alert-card">
          <AlertDialog.Title className="modal-title">Delete chat?</AlertDialog.Title>
          <AlertDialog.Description className="modal-sub alert-desc">
            “{target ? target.title : ''}” will be removed from this device, including its conversation history.
            Files in {target ? target.workspaceName : 'the workspace'} are not affected.
          </AlertDialog.Description>
          <div className="modal-footer alert-footer">
            <AlertDialog.Cancel className="btn secondary">Cancel</AlertDialog.Cancel>
            <AlertDialog.Action
              className="btn danger"
              onClick={() => {
                const chat = target;
                onClose();
                if (chat) onConfirm(chat.id);
              }}
            >
              Delete chat
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
