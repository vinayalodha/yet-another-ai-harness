import React from 'react';
import { Switch } from '@flowstack-ui/atom';
import { SettingsSelect } from './SettingsSelect';

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function AppearanceSettingsSection({ theme, onThemeChange, showReasoning, onShowReasoningChange }) {
  return (
    <>
      <div className="settings-divider" />
      <div className="settings-section-title">Appearance &amp; output</div>
      <SettingsSelect
        id="settings-theme"
        label="Theme"
        value={theme}
        onChange={onThemeChange}
        items={THEME_OPTIONS}
        description="System follows your operating system's light or dark appearance."
      />
      <div className="settings-toggle-row">
        <div className="switch-copy">
          <span className="switch-label">Show reasoning in output</span>
          <span className="hint">
            Display reasoning blocks when a model returns them. Turn off to keep answers compact.
          </span>
        </div>
        <Switch.Root
          checked={showReasoning}
          onCheckedChange={onShowReasoningChange}
          aria-label="Show reasoning in output"
          className="switch"
        >
          <Switch.Thumb className="switch-thumb" />
        </Switch.Root>
      </div>
    </>
  );
}
