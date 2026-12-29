import React from 'react';
import { Button } from '@flowstack-ui/atom';
import { LogoIcon, PlusIcon, SparkIcon } from './Icons';

const SUGGESTIONS = [
  'Explore this codebase and give me a concise overview of its structure, stack, and how to run it.',
  'Find and fix the most likely bug in this project. Run the tests afterward.',
  'Add tests for the core logic in this project, then run them.',
];

export function NoChatEmptyState({ busyAction, onNewChat }) {
  return (
    <div className="empty-state">
      <div className="empty-glow" aria-hidden="true" />
      <div className="empty-mark" aria-hidden="true">
        <LogoIcon size={30} />
      </div>
      <h2>Start a new chat</h2>
      <p className="empty-copy">
        Choose a project folder and the agent can explore it, edit files, and run commands in its workspace.
      </p>
      <div className="empty-actions">
        <Button.Root className="btn primary btn-large" onClick={onNewChat} disabled={Boolean(busyAction)}>
          <PlusIcon size={16} />
          New chat
        </Button.Root>
      </div>
      <p className="empty-footnote">Every new chat starts by asking you for a workspace folder.</p>
    </div>
  );
}

export function EmptyChatState({ workspaceName, needsKey, providerLabel, onOpenSettings, onSuggestion }) {
  return (
    <div className="empty-state">
      <div className="empty-glow" aria-hidden="true" />
      <div className="empty-mark" aria-hidden="true">
        <LogoIcon size={30} />
      </div>
      <h2>What are we building?</h2>
      <p className="empty-copy">
        Working in <strong>{workspaceName}</strong>. Describe a task, ask a question, or pick a starting point
        below.
      </p>

      {needsKey && (
        <div className="req-card">
          <span className="req-dot" aria-hidden="true" />
          <div className="req-text">
            <strong>API key needed</strong>
            <span>Add a key for {providerLabel} in provider settings to start.</span>
          </div>
          <Button.Root className="btn small secondary" onClick={onOpenSettings}>
            Open settings
          </Button.Root>
        </div>
      )}

      <div className="prompt-suggestions">
        {SUGGESTIONS.map((prompt) => (
          <Button.Root key={prompt} className="suggestion" onClick={() => onSuggestion(prompt)}>
            <SparkIcon size={13} />
            {prompt.split('.')[0]}
          </Button.Root>
        ))}
      </div>
    </div>
  );
}
