import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Lock } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, type AIConfigRecord } from '../../lib/api';
import { useBusinessSelection } from './useBusinessSelection';

export function BusinessAIPrompt() {
  const { user } = useAuth();
  const { selectedBusinessId, setSelectedBusinessId } = useBusinessSelection();
  const [config, setConfig] = useState<AIConfigRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!selectedBusinessId) return;
    setMsg('');
    setErr('');
    apiFetch<{ ai_config: AIConfigRecord }>(`/api/businesses/${selectedBusinessId}/ai-config`)
      .then((res) => setConfig(res.ai_config))
      .catch((e) => setErr(e instanceof Error ? e.message : 'Failed to load AI prompt'));
  }, [selectedBusinessId]);

  const canEdit =
    (user?.role === 'B2C_OWNER' || user?.role === 'B2B_OWNER') &&
    Boolean(config?.allow_business_prompt_edit);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !canEdit) return;
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      await apiFetch(`/api/businesses/${selectedBusinessId}/ai-config`, {
        method: 'PUT',
        body: JSON.stringify({
          business_prompt: config.business_prompt,
          language: config.language,
        }),
      });
      setMsg('Business AI prompt & default language updated.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update prompt');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalLayout
      portalType="business"
      selectedBusinessId={selectedBusinessId}
      onSelectBusinessId={setSelectedBusinessId}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">AI Prompt Settings</h1>
          <p className="text-sm text-slate-500">
            Customize how the AI review assistant crafts feedback suggestions for your customers.
          </p>
        </div>

        {config && !canEdit && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {user?.role === 'B2C_STAFF' || user?.role === 'B2B_STAFF'
                ? 'Staff accounts can view AI prompt settings, while editing is restricted to Business Admins.'
                : 'AI prompt editing is currently locked by the Super Admin for this business.'}
            </span>
          </div>
        )}

        {msg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> {msg}
          </div>
        )}
        {err && <div className="rounded-xl bg-red-50 p-3.5 text-sm text-red-700">{err}</div>}

        {config && (
          <form
            onSubmit={handleSave}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 text-xs text-slate-500">
              <div className="flex items-center gap-2 font-semibold text-slate-700">
                <Bot className="h-4 w-4 text-indigo-600" />
                Configured Provider: <span className="font-mono">{config.provider}</span> ({config.model_name})
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold ${
                  config.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {config.is_active ? 'AI Active' : 'AI Paused'}
              </span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Default Review Language
              </label>
              <select
                disabled={!canEdit}
                value={config.language}
                onChange={(e) => setConfig({ ...config, language: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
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

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Business-Specific AI Prompt
              </label>
              <textarea
                disabled={!canEdit}
                rows={6}
                required
                value={config.business_prompt}
                onChange={(e) => setConfig({ ...config, business_prompt: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm leading-relaxed disabled:bg-slate-50"
              />
            </div>

            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {saving ? 'Saving...' : 'Save Prompt Settings'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </PortalLayout>
  );
}
