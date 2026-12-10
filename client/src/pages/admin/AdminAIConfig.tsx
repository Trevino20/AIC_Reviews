import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bot, CheckCircle2, KeyRound, Play, Sparkles } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, type AIConfigRecord, type BusinessRecord, type ReviewOption } from '../../lib/api';

const PROVIDERS = [
  { id: 'local_ai', label: 'Built-in Smart Engine (No API Key Required)', defaultModel: 'reviewpulse-smart-v1', defaultEndpoint: '' },
  { id: 'openai', label: 'OpenAI (ChatGPT API)', defaultModel: 'gpt-4o-mini', defaultEndpoint: 'https://api.openai.com/v1/chat/completions' },
  { id: 'anthropic', label: 'Anthropic (Claude API)', defaultModel: 'claude-3-5-haiku-latest', defaultEndpoint: 'https://api.anthropic.com/v1/messages' },
  { id: 'gemini', label: 'Google Gemini API', defaultModel: 'gemini-2.0-flash', defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models' },
  { id: 'groq', label: 'Groq Cloud API', defaultModel: 'llama-3.1-8b-instant', defaultEndpoint: 'https://api.groq.com/openai/v1/chat/completions' },
  { id: 'openrouter', label: 'OpenRouter API', defaultModel: 'openai/gpt-4o-mini', defaultEndpoint: 'https://openrouter.ai/api/v1/chat/completions' },
  { id: 'custom_openai', label: 'Custom OpenAI-Compatible Endpoint', defaultModel: 'custom-model', defaultEndpoint: '' },
] as const;

export function AdminAIConfig() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [selectedBizId, setSelectedBizId] = useState(searchParams.get('business') || '');
  const [config, setConfig] = useState<AIConfigRecord | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Live Prompt Sandbox
  const [testInput, setTestInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [testOptions, setTestOptions] = useState<ReviewOption[]>([]);

  useEffect(() => {
    apiFetch<{ businesses: BusinessRecord[] }>('/api/businesses').then((res) => {
      setBusinesses(res.businesses);
      if (!selectedBizId && res.businesses.length > 0) {
        setSelectedBizId(res.businesses[0].business_id);
      }
    });
  }, [selectedBizId]);

  useEffect(() => {
    if (!selectedBizId) return;
    setStatusMsg('');
    setErrorMsg('');
    setTestOptions([]);
    setApiKeyInput('');
    setClearKey(false);
    apiFetch<{ ai_config: AIConfigRecord }>(`/api/businesses/${selectedBizId}/ai-config`)
      .then((res) => setConfig(res.ai_config))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to load AI config'));
  }, [selectedBizId]);

  const handleBusinessSelect = (id: string) => {
    setSelectedBizId(id);
    setSearchParams({ business: id });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !selectedBizId) return;
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await apiFetch<{ message: string; has_api_key: boolean; api_key_hint: string }>(
        `/api/businesses/${selectedBizId}/ai-config`,
        {
          method: 'PUT',
          body: JSON.stringify({
            provider: config.provider,
            api_id: config.api_id,
            api_endpoint: config.api_endpoint,
            api_key: apiKeyInput.trim() || undefined,
            clear_api_key: clearKey,
            model_name: config.model_name,
            system_prompt: config.system_prompt,
            business_prompt: config.business_prompt,
            temperature: Number(config.temperature),
            max_tokens: Number(config.max_tokens),
            language: config.language,
            is_active: config.is_active,
          }),
        },
      );
      setConfig({
        ...config,
        has_api_key: res.has_api_key,
        api_key_hint: res.api_key_hint,
      });
      setApiKeyInput('');
      setClearKey(false);
      setStatusMsg('AI configuration & encrypted API key saved securely.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!selectedBizId) return;
    setTesting(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ options: ReviewOption[] }>(
        `/api/businesses/${selectedBizId}/ai-config/test`,
        {
          method: 'POST',
          body: JSON.stringify({
            experience: testInput,
            language: config?.language || 'English',
          }),
        },
      );
      setTestOptions(res.options);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTesting(false);
    }
  };

  return (
    <PortalLayout portalType="admin">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              AI Chatbot & Prompt Configuration
            </h1>
            <p className="text-sm text-slate-500">
              Configure independent chatbot API providers, encrypted keys, and business-specific prompts.
            </p>
          </div>
          <select
            value={selectedBizId}
            onChange={(e) => handleBusinessSelect(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs"
          >
            {businesses.map((b) => (
              <option key={b.business_id} value={b.business_id}>
                {b.business_name} (/{b.business_slug})
              </option>
            ))}
          </select>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        {config && (
          <div className="grid gap-6 lg:grid-cols-3">
            <form
              onSubmit={handleSave}
              className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-indigo-600" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Provider & Model Settings
                  </h2>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={config.is_active}
                    onChange={(e) => setConfig({ ...config, is_active: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  AI Generation Active
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">API Provider</label>
                  <select
                    value={config.provider}
                    onChange={(e) => {
                      const nextProv = e.target.value as AIConfigRecord['provider'];
                      const meta = PROVIDERS.find((p) => p.id === nextProv);
                      setConfig({
                        ...config,
                        provider: nextProv,
                        model_name: meta?.defaultModel || config.model_name,
                        api_endpoint: meta?.defaultEndpoint ?? config.api_endpoint,
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Model Name</label>
                  <input
                    required
                    value={config.model_name}
                    onChange={(e) => setConfig({ ...config, model_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Business API ID / Assistant Reference
                  </label>
                  <input
                    value={config.api_id || ''}
                    onChange={(e) => setConfig({ ...config, api_id: e.target.value })}
                    placeholder="e.g. api-taj-restaurant"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>
              </div>

              {config.provider !== 'local_ai' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      API Endpoint URL
                    </label>
                    <input
                      value={config.api_endpoint}
                      onChange={(e) => setConfig({ ...config, api_endpoint: e.target.value })}
                      placeholder="https://api.openai.com/v1/chat/completions"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                        API Key (Encrypted at Rest — Never Exposed to Browser)
                      </label>
                      {config.has_api_key && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                          Stored: {config.api_key_hint}
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={
                        config.has_api_key
                          ? 'Enter a new API key to replace the stored key...'
                          : 'Paste your provider API key (sk-...)'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                    {config.has_api_key && (
                      <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={clearKey}
                          onChange={(e) => setClearKey(e.target.checked)}
                        />
                        Clear existing stored API key
                      </label>
                    )}
                  </div>
                </>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Temperature ({config.temperature})
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.1"
                    value={config.temperature}
                    onChange={(e) => setConfig({ ...config, temperature: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Max Tokens</label>
                  <input
                    type="number"
                    min={150}
                    max={4000}
                    value={config.max_tokens}
                    onChange={(e) => setConfig({ ...config, max_tokens: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Default Language</label>
                  <select
                    value={config.language}
                    onChange={(e) => setConfig({ ...config, language: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {['English', 'Hindi', 'Spanish', 'French', 'German', 'Arabic', 'Marathi', 'Tamil', 'Portuguese'].map(
                      (lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  System Prompt (Global Guardrails)
                </label>
                <textarea
                  rows={3}
                  required
                  value={config.system_prompt}
                  onChange={(e) => setConfig({ ...config, system_prompt: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Business-Specific AI Prompt
                </label>
                <textarea
                  rows={4}
                  required
                  value={config.business_prompt}
                  onChange={(e) => setConfig({ ...config, business_prompt: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save AI Configuration'}
                </button>
              </div>
            </form>

            {/* Sandbox Preview */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4.5 w-4.5 text-indigo-600" />
                <h3 className="font-display text-base font-bold text-slate-900">Test Saved AI Prompt</h3>
              </div>
              <p className="text-xs text-slate-500">
                Leave blank to generate directly from the business description (same as the live customer page).
              </p>
              <textarea
                rows={3}
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                placeholder="Optional sample customer note (leave blank to test automatic description-based generation)"
                className="w-full rounded-xl border border-slate-300 p-3 text-xs"
              />
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {testing ? 'Generating...' : 'Run Prompt Test'}
              </button>

              <div className="space-y-3 pt-2">
                {testOptions.map((opt, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                      Option {idx + 1}: {opt.style}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">{opt.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
