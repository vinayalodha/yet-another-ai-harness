import { useEffect, useState } from 'react';
import { cleanError } from '../utils/formattingUtils';

function initialProviderSetup(settings) {
  const providerId = settings ? settings.provider : '';
  const provider = settings && providerId ? settings.providers[providerId] : null;
  return {
    providerId,
    model: (provider && provider.model) || '',
    baseUrl: (provider && provider.baseUrl) || '',
    theme: (settings && settings.theme) || 'system',
    showReasoning: !settings || settings.showReasoning !== false,
    mcpServersText: JSON.stringify((settings && settings.mcpServersConfig) || {}, null, 2),
  };
}

function validateBaseUrl(baseUrl) {
  const trimmed = baseUrl.trim();
  if (!trimmed) return { value: '', error: 'Base URL must not be empty.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    return { value: trimmed, error: 'Base URL must be a valid http:// or https:// URL.' };
  }
  return { value: trimmed, error: '' };
}

export function useModelProviderSettingsForm({ settings, open, onSaved, onClose, showToast }: any): any {
  const initial = initialProviderSetup(settings);
  const [providerId, setProviderId] = useState(initial.providerId);
  const [model, setModel] = useState(initial.model);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [theme, setTheme] = useState(initial.theme);
  const [showReasoning, setShowReasoning] = useState(initial.showReasoning);
  const [mcpServersText, setMcpServersText] = useState(initial.mcpServersText);
  const [models, setModels] = useState([]);
  const [modelsFor, setModelsFor] = useState(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsNote, setModelsNote] = useState('');
  const [modelsError, setModelsError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [formError, setFormError] = useState('');

  const resetModelList = () => {
    setModels([]);
    setModelsFor(null);
    setModelsNote('');
    setModelsError(false);
    setModelsLoading(false);
  };

  const resetForm = () => {
    if (!settings) return;
    const setup = initialProviderSetup(settings);
    setProviderId(setup.providerId);
    setModel(setup.model);
    setBaseUrl(setup.baseUrl);
    setTheme(setup.theme);
    setShowReasoning(setup.showReasoning);
    setMcpServersText(setup.mcpServersText);
    setApiKey('');
    resetModelList();
    setFormError('');
  };

  useEffect(() => {
    if (open && settings) resetForm();
  }, [open, settings]);

  const providerList: any[] = settings ? Object.values(settings.providers || {}) : [];
  const provider: any = providerList.find((item: any) => item.id === providerId) || providerList[0] || null;
  const providerOptions = providerList.map((item: any) => ({ value: item.id, label: item.label }));

  const handleProviderChange = (value) => {
    const next = settings.providers[value];
    setProviderId(value);
    setModel((next && next.model) || '');
    setBaseUrl((next && next.baseUrl) || '');
    setApiKey('');
    resetModelList();
    setFormError('');
  };

  const refreshModels = async (force = true) => {
    setModelsLoading(true);
    setModelsError(false);
    setModelsNote('Loading models…');
    try {
      const options: any = { providerId, force };
      if (provider.baseUrlEditable && baseUrl.trim()) options.baseUrl = baseUrl.trim();
      if (apiKey.trim()) options.apiKey = apiKey.trim();
      const list = await window.codingHarness.listModels(options);
      const safeList = Array.isArray(list) ? list : [];
      setModels(safeList);
      setModelsFor(providerId);
      setModelsNote(`${safeList.length} models loaded. Type to filter, or enter any model ID.`);
    } catch (err) {
      setModelsError(true);
      setModelsNote(`Couldn't load model list: ${cleanError(err)}`);
    } finally {
      setModelsLoading(false);
    }
  };

  const validateForm = () => {
    if (!model.trim()) return { error: 'Model must not be empty.' };
    let mcpServers;
    try {
      mcpServers = JSON.parse(mcpServersText.trim() || '{}');
      if (!mcpServers || typeof mcpServers !== 'object' || Array.isArray(mcpServers)) {
        throw new Error('expected a JSON object keyed by server name');
      }
      if (
        mcpServers.mcpServers &&
        typeof mcpServers.mcpServers === 'object' &&
        !Array.isArray(mcpServers.mcpServers) &&
        Object.keys(mcpServers).length === 1
      ) {
        mcpServers = mcpServers.mcpServers;
      }
    } catch (err) {
      return { error: `MCP servers must be valid JSON: ${cleanError(err)}` };
    }
    if (!provider.baseUrlEditable) return { error: '', baseUrlValue: '', mcpServers };
    const base = validateBaseUrl(baseUrl);
    return { error: base.error, baseUrlValue: base.value, mcpServers };
  };

  const buildSettingsPatch = (baseUrlValue, mcpServers) => {
    const patch: any = { provider: providerId, providerId, model: model.trim(), theme, showReasoning, mcpServers };
    if (provider.baseUrlEditable) patch.baseUrl = baseUrlValue;
    if (apiKey.trim()) patch.apiKey = apiKey.trim();
    return patch;
  };

  const handleSave = async () => {
    setFormError('');
    const validation = validateForm();
    if (validation.error) {
      setFormError(validation.error);
      return;
    }
    setSaving(true);
    try {
      const next = await window.codingHarness.updateSettings(buildSettingsPatch(validation.baseUrlValue, validation.mcpServers));
      onSaved(next);
      showToast('Settings saved.');
      if (onClose) onClose();
    } catch (err) {
      setFormError(cleanError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    setFormError('');
    setRemoving(true);
    try {
      const next = await window.codingHarness.updateSettings({ providerId, clearApiKey: true });
      onSaved(next);
      setApiKey('');
      showToast(`Saved API key removed for ${provider.label}.`);
    } catch (err) {
      setFormError(cleanError(err));
    } finally {
      setRemoving(false);
    }
  };

  return {
    providerId,
    provider,
    providerList,
    providerOptions,
    model,
    setModel,
    baseUrl,
    setBaseUrl,
    apiKey,
    setApiKey,
    theme,
    setTheme,
    showReasoning,
    mcpServersText,
    setMcpServersText,
    setShowReasoning,
    models,
    modelsFor,
    modelsLoading,
    modelsNote,
    modelsError,
    saving,
    removing,
    formError,
    handleProviderChange,
    refreshModels,
    handleSave,
    handleRemoveKey,
    resetForm,
  };
}
