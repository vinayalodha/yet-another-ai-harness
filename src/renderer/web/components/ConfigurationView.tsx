import React, { useEffect, useState } from 'react';
import { Button, Field, Input, Textarea } from '@flowstack-ui/atom';
import { ApiKeyField } from './ApiKeyField';
import { AppearanceSettingsSection } from './AppearanceSettingsSection';
import { ProviderConnectionFields } from './ProviderConnectionFields';
import { LogoIcon } from './Icons';
import { useModelProviderSettingsForm } from '../hooks/useModelProviderSettingsForm';
import { shortcutLabel } from '../utils/shortcutUtils';
import { cleanError } from '../utils/formattingUtils';

function configStatusDetail(provider) {
  if (provider.apiKeySource === 'saved') return `API key saved · ••••${provider.apiKeyHint || ''}`;
  if (provider.apiKeySource === 'env') return `API key from ${provider.envApiKey || 'environment'}`;
  return provider.requiresApiKey ? 'No API key configured' : 'API key not required';
}

function ConfigurationSidebar({ form }: any) {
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

function RawConfigTab({ settings, onSaved, showToast }: any) {
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadRaw = async () => {
    setLoading(true);
    setError('');
    try {
      setRawText(await window.codingHarness.getRawConfig());
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRaw();
  }, []);

  const saveRaw = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await window.codingHarness.saveRawConfig(rawText);
      onSaved(next);
      setRawText(await window.codingHarness.getRawConfig());
      showToast('Config saved.');
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="config-raw-wrap">
      <div className="config-raw-head">
        <div>
          <div className="config-section-heading">Config file</div>
          <div className="config-path-value">{settings.configFilePath}</div>
        </div>
        <div className="config-raw-actions">
          <Button.Root className="btn secondary small" disabled={loading || saving} onClick={loadRaw}>
            {loading ? 'Reloading…' : 'Reload'}
          </Button.Root>
          <Button.Root className="btn primary small" disabled={loading || saving} onClick={saveRaw}>
            {saving ? 'Saving…' : 'Save config'}
          </Button.Root>
        </div>
      </div>
      <div className="hint">
        Edit the full JSON config. Provider API keys remain stored in their encrypted format; use the Settings tab to change keys.
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <Textarea.Root
        className="input config-raw-editor"
        value={rawText}
        onValueChange={setRawText}
        placeholder="Loading config…"
        spellCheck={false}
        autoComplete="off"
      />
    </div>
  );
}

export function ConfigurationView({ settings, onSaved, showToast }: any) {
  const form: any = useModelProviderSettingsForm({ settings, open: true, onSaved, showToast });
  const [configTab, setConfigTab] = useState<'settings' | 'raw'>('settings');
  const [githubToken, setGithubToken] = useState('');
  if (!form.provider) return null;

  const addGithubMcp = () => {
    let current: any = {};
    try {
      current = JSON.parse(form.mcpServersText.trim() || '{}');
      if (current && current.mcpServers && typeof current.mcpServers === 'object') current = current.mcpServers;
      if (!current || typeof current !== 'object' || Array.isArray(current)) current = {};
    } catch {
      current = {};
    }
    current.github = {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      env: { GITHUB_PERSONAL_ACCESS_TOKEN: githubToken.trim() || 'ghp_your_token_here' },
    };
    form.setMcpServersText(JSON.stringify(current, null, 2));
    showToast('GitHub MCP added. Press Save, then run /mcp refresh in chat.');
  };

  return (
    <div className="view-panel" data-testid="config-view">
      <ConfigurationSidebar form={form} />
      <main className="main-panel config-main">
        <header className="topbar">
          <div className="topbar-title">
            <h1>Configuration</h1>
            <div className="topbar-sub">Provider, model, appearance, and reasoning output</div>
          </div>
        </header>

        <div className="config-tabs" role="tablist" aria-label="Configuration tabs">
          <button
            type="button"
            role="tab"
            aria-selected={configTab === 'settings'}
            className={`config-tab${configTab === 'settings' ? ' active' : ''}`}
            onClick={() => setConfigTab('settings')}
          >
            Settings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={configTab === 'raw'}
            className={`config-tab${configTab === 'raw' ? ' active' : ''}`}
            onClick={() => setConfigTab('raw')}
          >
            Config file
          </button>
        </div>
        <section className="config-content">
          <div className="config-form-card" hidden={configTab !== 'settings'}>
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

            <div className="config-mcp-section">
              <div className="config-mcp-head">
                <div className="config-section-heading">MCP servers</div>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    let current: any = {};
                    try {
                      current = JSON.parse(form.mcpServersText.trim() || '{}');
                      if (current && current.mcpServers && typeof current.mcpServers === 'object') current = current.mcpServers;
                      if (!current || typeof current !== 'object' || Array.isArray(current)) current = {};
                    } catch {
                      current = {};
                    }
                    current.github = {
                      command: 'npx',
                      args: ['-y', '@modelcontextprotocol/server-github'],
                      env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_your_token_here' },
                    };
                    form.setMcpServersText(JSON.stringify(current, null, 2));
                  }}
                >
                  Use GitHub example
                </button>
              </div>
              <div className="github-mcp-box">
                <div className="label-row">
                  <span className="field-label">GitHub MCP quick setup</span>
                </div>
                <div className="git-action-row">
                  <Input.Root
                    className="input mono-input"
                    type="password"
                    value={githubToken}
                    onValueChange={setGithubToken}
                    placeholder="GitHub personal access token (ghp_…)"
                    aria-label="GitHub personal access token"
                    autoComplete="off"
                  />
                  <Button.Root className="btn secondary small" type="button" onClick={addGithubMcp}>
                    Add GitHub MCP
                  </Button.Root>
                </div>
                <span className="hint">Adds the stdio GitHub MCP server to the JSON below with this token.</span>
              </div>
              <Field.Root id="settings-mcp" className="field-block">
                <Field.Label className="field-label">MCP server configuration (JSON)</Field.Label>
                <Textarea.Root
                  className="input mcp-json-input"
                  value={form.mcpServersText}
                  onValueChange={form.setMcpServersText}
                  autoResize
                  minRows={4}
                  maxRows={12}
                  spellCheck={false}
                  placeholder={'{\n  "github": {\n    "command": "npx",\n    "args": ["-y", "@modelcontextprotocol/server-github"],\n    "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "ghp_your_token_here" }\n  }\n}'}
                />
                <Field.Description className="field-desc">
                  Stdio MCP servers keyed by name; either this map or a full <code>{'{ "mcpServers": { ... } }'}</code> object is accepted. After saving, run <code>/mcp</code> or <code>/mcp refresh</code> in chat to connect.
                </Field.Description>
              </Field.Root>
              <div className="config-path-row">
                <span className="label">Config file</span>
                <code className="config-path-value">{settings.configFilePath}</code>
              </div>
            </div>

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
          {configTab === 'raw' && (
            <div className="config-form-card config-raw-card">
              <RawConfigTab settings={settings} onSaved={onSaved} showToast={showToast} />
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
