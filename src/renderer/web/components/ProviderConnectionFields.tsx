import React, { useCallback, useRef, useState } from 'react';
import { Combobox, Field, Input, useComboboxContext } from '@flowstack-ui/atom';
import { ChevronDownIcon } from './Icons';
import { SettingsSelect } from './SettingsSelect';

function BaseUrlField({ provider, value, onChange }) {
  if (!provider.baseUrlEditable) return null;
  return (
    <Field.Root id="settings-base-url" className="field-block">
      <Field.Label className="field-label">Base URL</Field.Label>
      <Input.Root
        className="input"
        value={value}
        onValueChange={onChange}
        placeholder={provider.defaultBaseUrl}
        spellCheck={false}
        autoComplete="off"
      />
      <Field.Description className="field-desc">
        An OpenAI-compatible endpoint ending in /v1, for example https://api.openai.com/v1 or
        http://localhost:11434/v1.
      </Field.Description>
    </Field.Root>
  );
}

function ModelOptions() {
  const { filteredOptions } = useComboboxContext();
  return filteredOptions.map((option: any) => (
    <Combobox.Item key={option.value} value={option.value} label={option.value} className="model-option">
      <span className="model-option-id">{option.value}</span>
      {option.name && option.name !== option.value && <span className="model-option-name">{option.name}</span>}
    </Combobox.Item>
  ));
}

function ModelField({
  provider,
  model,
  onModelChange,
  models,
  modelsLoading,
  modelsNote,
  modelsError,
  onRefreshModels,
  onModelFocus,
}: any) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const filterWhileTypingRef = useRef(false);
  const comboboxOptions = models.map((item: any) => ({
    value: item.id,
    label: item.id,
    name: item.name || item.id,
  }));

  const filterOptions = useCallback((options: any[], inputValue: string) => {
    if (!filterWhileTypingRef.current) return options;
    const query = inputValue.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option: any) => `${option.value} ${option.name || ''}`.toLowerCase().includes(query));
  }, []);

  const handleOpenChange = (nextOpen) => {
    setOptionsOpen(nextOpen);
    if (!nextOpen) filterWhileTypingRef.current = false;
  };

  const handleInputValueChange = (value) => {
    filterWhileTypingRef.current = true;
    onModelChange(value);
  };

  return (
    <Field.Root id="settings-model" className="field-block">
      <div className="label-row">
        <Field.Label className="field-label">Model</Field.Label>
        <button type="button" className="link-btn" disabled={modelsLoading} onClick={() => onRefreshModels(true)}>
          {modelsLoading ? 'Loading…' : 'Refresh list'}
        </button>
      </div>
      <Combobox.Root
        options={comboboxOptions}
        value={model || null}
        onValueChange={(value) => onModelChange(value || '')}
        inputValue={model}
        onInputValueChange={handleInputValueChange}
        open={optionsOpen}
        onOpenChange={handleOpenChange}
        filterOptions={filterOptions}
        freeSolo
        loading={modelsLoading}
        loadingText="Loading models…"
        noOptionsText="No models match."
      >
        <Combobox.Control className="combobox-control">
          <Combobox.Input
            className="input mono-input combobox-input"
            placeholder={provider.defaultModel || 'provider/model-id'}
            spellCheck={false}
            autoComplete="off"
            onFocus={onModelFocus}
          />
          <Combobox.Trigger className="combobox-trigger" aria-label="Show model list" title="Show model list">
            <ChevronDownIcon size={14} />
          </Combobox.Trigger>
        </Combobox.Control>
        <Combobox.Portal>
          <Combobox.Content className="combobox-content">
            <Combobox.Listbox className="combobox-listbox">
              <ModelOptions />
              <Combobox.Empty className="combobox-empty">No models match.</Combobox.Empty>
              <Combobox.Loading className="combobox-empty">Loading models…</Combobox.Loading>
            </Combobox.Listbox>
          </Combobox.Content>
        </Combobox.Portal>
      </Combobox.Root>
      {modelsNote ? (
        <Field.Description className={`field-desc${modelsError ? ' error' : ''}`}>{modelsNote}</Field.Description>
      ) : (
        <Field.Description className="field-desc">
          Enter any model ID supported by {provider.label}, or refresh the list.
        </Field.Description>
      )}
    </Field.Root>
  );
}

export function ProviderConnectionFields({
  provider,
  providerOptions,
  providerId,
  onProviderChange,
  baseUrl,
  onBaseUrlChange,
  model,
  onModelChange,
  models,
  modelsLoading,
  modelsNote,
  modelsError,
  onRefreshModels,
  onModelFocus,
}: any) {
  return (
    <>
      <SettingsSelect
        id="settings-provider"
        label="Provider"
        value={providerId}
        onChange={onProviderChange}
        items={providerOptions}
        description={provider.description}
      />
      <BaseUrlField provider={provider} value={baseUrl} onChange={onBaseUrlChange} />
      <ModelField
        provider={provider}
        model={model}
        onModelChange={onModelChange}
        models={models}
        modelsLoading={modelsLoading}
        modelsNote={modelsNote}
        modelsError={modelsError}
        onRefreshModels={onRefreshModels}
        onModelFocus={onModelFocus}
      />
    </>
  );
}
