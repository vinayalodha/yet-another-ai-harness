import React from 'react';
import { Button } from '@flowstack-ui/atom';
import { ApiKeyField } from './ApiKeyField';
import { AppearanceSettingsSection } from './AppearanceSettingsSection';
import { ProviderConnectionFields } from './ProviderConnectionFields';
import { FolderIcon, LogoIcon } from './Icons';
import { useModelProviderSettingsForm } from '../hooks/useModelProviderSettingsForm';
import { basename } from '../utils/formattingUtils';
import { shortcutLabel } from '../utils/shortcutUtils';
import { WorkspacePicker } from './WorkspacePicker';

function activeWorkspaceLabel(activeChat) {
  return activeChat ? basename(activeChat.workspace) : 'No workspace selected';
}

function configStatusDetail(provider) {
  if (provider.apiKeySource === 'saved') return `API key saved · ••••${provider.apiKeyHint || ''}`;
  if (provider.apiKeySource === 'env') return `API key from ${provider.envApiKey || 'environment'}`;
  return provider.requiresApiKey ? 'No API key configured' : 'API key not required';
}

function ConfigurationSidebar({ activeChat, activeChatId, chats, running, onSelectWorkspace, form }: any) {
  return (
    <aside className="side-panel config-side">
      <div className="side-brand">
        <div className="brand-mark" aria-hidden="true">
          <LogoIcon size={21} />
        </div>
        <div>
          <div className="brand-name">Configuration</div>
          <div className="brand-sub">Model, appearance &amp; output</div>
        </div>
      </div>

      <div className="config-side-section">
        <div className="label">Active workspace</div>
        <WorkspacePicker
          chats={chats}
          activeChatId={activeChatId}
          onSelect={onSelectWorkspace}
          disabled={Boolean(running)}
        />
        <div className="config-card-copy">
          <span>Choose an existing chat/workspace. Use New chat to add a folder.</span>
        </div>
      </div>

      <div className="config-side-section">
        <div className="label">Current connection</div>
        <div className="config-status-card">
          <span className={`key-dot${form.provider.hasApiKey ? ' ok' : ''}`} aria-hidden="true" />
          <div className="config-card-copy">
            <strong>{form.provider.label}</strong>
            <span className="config-status-model">{form.provider.model}</span>
            <span>{configStatusDetail(form.provider)}</span>
          </div>
        </div>
      </div>

      <div className="side-spacer" />
      <div className="side-footer">
        <p className="hint">Settings are saved locally and applied when you press Save.</p>
      </div>
    </aside>
  );
}

const SHORTCUTS = [
  ['Chat', '1'],
  ['Git changes', '2'],
  ['Terminal', '3'],
  ['Configuration', '4'],
  ['New chat', 'N'],
  ['Focus composer', 'K'],
  ['Clear terminal', 'L'],
  ['Refresh git status', 'R'],
  ['Command palette', '⇧P'],
  ['Previous chat', '⌥↑'],
  ['Next chat', '⌥↓'],
];

function KeyboardShortcuts() {
  return (
    <div className="config-shortcuts">
      <div className="config-section-heading">Keyboard shortcuts</div>
      <div className="shortcut-grid">
        {SHORTCUTS.map(([label, key]) => (
          <div key={label} className="shortcut-item">
            <span>{label}</span>
            <kbd>{shortcutLabel(key)}</kbd>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConfigurationView({ settings, activeChat, activeChatId, chats, running, onSelectWorkspace, onSaved, showToast }: any) {
  const form: any = useModelProviderSettingsForm({ settings, open: true, onSaved, showToast });
  if (!form.provider) return null;

  return (
    <div className="view-panel" data-testid="config-view">
      <ConfigurationSidebar
        activeChat={activeChat}
        activeChatId={activeChatId}
        chats={chats}
        running={running}
        onSelectWorkspace={onSelectWorkspace}
        form={form}
      />
      <main className="main-panel config-main">
        <header className="topbar">
          <div className="topbar-title">
            <h1>Configuration</h1>
            <div className="topbar-sub">Provider, model, appearance, and reasoning output</div>
          </div>
        </header>

        <section className="config-content">
          <div className="config-form-card">
            <div className="config-form-section">
              <h2 className="config-section-heading">Provider &amp; model</h2>
              <ProviderConnectionFields
                provider={form.provider}
                providerOptions={form.providerOptions}
                providerId={form.providerId}
                onProviderChange={form.handleProviderChange}
                baseUrl={form.baseUrl}
                onBaseUrlChange={form.setBaseUrl}
                model={form.model}
                onModelChange={form.setModel}
                models={form.models}
                modelsLoading={form.modelsLoading}
                modelsNote={form.modelsNote}
                modelsError={form.modelsError}
                onRefreshModels={form.refreshModels}
                onModelFocus={() => {
                  if (form.modelsFor !== form.providerId && !form.modelsLoading) form.refreshModels(false);
                }}
              />
              <ApiKeyField provider={form.provider} apiKey={form.apiKey} onApiKeyChange={form.setApiKey} />
            </div>

            <AppearanceSettingsSection
              theme={form.theme}
              onThemeChange={form.setTheme}
              showReasoning={form.showReasoning}
              onShowReasoningChange={form.setShowReasoning}
            />

            <KeyboardShortcuts />

            {form.formError && (
              <div className="notice error" role="alert">
                {form.formError}
              </div>
            )}

            <div className="config-form-actions">
              {form.provider.apiKeySource === 'saved' ? (
                <Button.Root
                  className="btn ghost danger-text"
                  disabled={form.removing || form.saving}
                  onClick={form.handleRemoveKey}
                >
                  {form.removing ? 'Removing…' : 'Remove saved key'}
                </Button.Root>
              ) : (
                <span />
              )}
              <div className="config-form-actions-right">
                <Button.Root className="btn secondary" disabled={form.saving || form.removing} onClick={form.resetForm}>
                  Discard
                </Button.Root>
                <Button.Root className="btn primary" disabled={form.saving || form.removing} onClick={form.handleSave}>
                  {form.saving ? 'Saving…' : 'Save'}
                </Button.Root>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
