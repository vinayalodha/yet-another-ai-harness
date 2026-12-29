import React from 'react';
import { Field, PasswordToggleField } from '@flowstack-ui/atom';
import { KeyIcon } from './Icons';

function keyStatusText(provider) {
  if (provider.apiKeySource === 'saved') {
    const storage =
      provider.apiKeyStorage === 'encrypted'
        ? 'encrypted with the OS keychain'
        : 'stored unencrypted (OS keychain unavailable)';
    return `Saved key ending in ••••${provider.apiKeyHint || ''} — ${storage}. Enter a new key to replace it.`;
  }
  if (provider.apiKeySource === 'env') {
    return `Using ${provider.envApiKey || 'an environment variable'} from the environment. Saving a key here overrides it.`;
  }
  return provider.requiresApiKey
    ? 'No API key configured yet.'
    : 'No API key configured (optional for local or unauthenticated endpoints).';
}

export function ApiKeyField({ provider, apiKey, onApiKeyChange }) {
  return (
    <Field.Root id="settings-api-key" className="field-block">
      <Field.Label className="field-label">
        <span className="label-with-icon">
          <KeyIcon size={14} /> API key
        </span>
      </Field.Label>
      <div className="key-input-row">
        <PasswordToggleField.Root showLabel="Show API key" hideLabel="Hide API key">
          <PasswordToggleField.Input
            className="input mono-input key-input"
            value={apiKey}
            onChange={(event) => onApiKeyChange(event.target.value)}
            placeholder={provider.apiKeyPlaceholder || 'API key'}
            autoComplete="off"
            spellCheck={false}
          />
          <PasswordToggleField.Toggle className="btn secondary key-toggle">
            <PasswordToggleField.Icon visible="Hide" hidden="Show" />
          </PasswordToggleField.Toggle>
        </PasswordToggleField.Root>
      </div>
      <div className="key-status-line">
        <span className={`key-dot${provider.hasApiKey ? ' ok' : ''}`} aria-hidden="true" />
        <span>{keyStatusText(provider)}</span>
      </div>
      {provider.apiKeyUrl && !provider.hasApiKey && (
        <Field.Description className="field-desc">
          Create a key at{' '}
          <a href={provider.apiKeyUrl} target="_blank" rel="noopener noreferrer">
            {provider.apiKeyUrl.replace(/^https?:\/\//, '')}
          </a>
          .
        </Field.Description>
      )}
    </Field.Root>
  );
}
