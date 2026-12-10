import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Building2,
  Edit3,
  ExternalLink,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, getStoredToken, type BusinessRecord } from '../../lib/api';

interface BusinessFormState {
  business_name: string;
  business_slug: string;
  logo_url: string;
  description: string;
  category: string;
  address: string;
  contact_number: string;
  email: string;
  website_url: string;
  google_review_url: string;
  welcome_message: string;
  feedback_heading: string;
  allow_business_prompt_edit: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  provider: 'local_ai' | 'openai' | 'anthropic' | 'gemini' | 'groq' | 'openrouter' | 'custom_openai';
  api_id: string;
  api_key: string;
}

const EMPTY_FORM: BusinessFormState = {
  business_name: '',
  business_slug: '',
  logo_url: '',
  description: '',
  category: 'Restaurant & Dining',
  address: '',
  contact_number: '',
  email: '',
  website_url: '',
  google_review_url: '',
  welcome_message: '',
  feedback_heading: 'What did you like about our service?',
  allow_business_prompt_edit: true,
  status: 'ACTIVE',
  provider: 'local_ai',
  api_id: '',
  api_key: '',
};

export function AdminBusinesses() {
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<BusinessFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const loadBusinesses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      const data = await apiFetch<{ businesses: BusinessRecord[] }>(
        `/api/businesses?${params.toString()}`,
      );
      setBusinesses(data.businesses);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load businesses');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadBusinesses();
  }, [loadBusinesses]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (b: BusinessRecord) => {
    setEditingId(b.business_id);
    setForm({
      business_name: b.business_name,
      business_slug: b.business_slug,
      logo_url: b.logo_url || '',
      description: b.description || '',
      category: b.category || '',
      address: b.address || '',
      contact_number: b.contact_number || '',
      email: b.email || '',
      website_url: b.website_url || '',
      google_review_url: b.google_review_url,
      welcome_message: b.welcome_message || '',
      feedback_heading: b.feedback_heading || '',
      allow_business_prompt_edit: b.allow_business_prompt_edit,
      status: b.status,
      provider: (b.ai_provider as BusinessFormState['provider']) || 'local_ai',
      api_id: '',
      api_key: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editingId) {
        await apiFetch(`/api/businesses/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/businesses', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      await loadBusinesses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save business');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingId) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const token = getStoredToken();
      const res = await fetch(`/api/businesses/${editingId}/logo`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Logo upload failed');
      setForm((prev) => ({ ...prev, logo_url: json.logo_url }));
      await loadBusinesses();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Logo upload failed');
    } finally {
      setUploadingLogo(false);
    }
  };

  const toggleStatus = async (b: BusinessRecord) => {
    const nextStatus = b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await apiFetch(`/api/businesses/${b.business_id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadBusinesses();
  };

  const handleDelete = async (b: BusinessRecord) => {
    if (!window.confirm(`Delete "${b.business_name}" permanently? All its QR codes and analytics will be removed.`)) {
      return;
    }
    await apiFetch(`/api/businesses/${b.business_id}`, { method: 'DELETE' });
    await loadBusinesses();
  };

  return (
    <PortalLayout portalType="admin">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Business Management</h1>
            <p className="text-sm text-slate-500">
              Register businesses, configure unique URL slugs, Google Review destinations, and branding.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Add New Business
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by business name, slug, category, or email..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-10 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        {error && <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {/* Business Cards / Table */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {!loading && businesses.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No businesses match your current filters.
            </div>
          )}
          {businesses.map((b) => (
            <div
              key={b.business_id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {b.logo_url ? (
                      <img
                        src={b.logo_url}
                        alt={b.business_name}
                        className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Building2 className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {b.business_name}
                      </h3>
                      <span className="text-xs text-slate-500">{b.category || 'General'}</span>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      b.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>

                <p className="mt-3 line-clamp-2 text-xs text-slate-600">
                  {b.description || 'No description added.'}
                </p>

                <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Public Slug:</span>
                    <a
                      href={`/${b.business_slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono font-semibold text-indigo-600 hover:underline"
                    >
                      /{b.business_slug} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">AI Provider:</span>
                    <span className="font-mono text-slate-800">{b.ai_provider || 'local_ai'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Visits / Copies:</span>
                    <span className="font-semibold text-slate-800">
                      {b.metrics?.page_visits ?? 0} visits · {b.metrics?.reviews_copied ?? 0} copied
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-1.5">
                  <Link
                    to={`/admin/ai-config?business=${b.business_id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Bot className="h-3.5 w-3.5 text-indigo-600" /> AI
                  </Link>
                  <Link
                    to={`/admin/qr-nfc?business=${b.business_id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <QrCode className="h-3.5 w-3.5 text-indigo-600" /> QR/NFC
                  </Link>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    title="Edit business"
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleStatus(b)}
                    title={b.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    <Power className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(b)}
                    title="Delete business"
                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Edit Business' : 'Register New Business'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{formError}</div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Business Name *</label>
                  <input
                    required
                    value={form.business_name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        business_name: val,
                        business_slug:
                          !editingId
                            ? val
                                .toLowerCase()
                                .replace(/[^a-z0-9\s-]/g, '')
                                .replace(/\s+/g, '-')
                            : prev.business_slug,
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Unique URL Slug *</label>
                  <input
                    required
                    value={form.business_slug}
                    onChange={(e) => setForm({ ...form, business_slug: e.target.value })}
                    placeholder="taj-restaurant"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as 'ACTIVE' | 'INACTIVE' })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Google Review URL * (validated Google link)
                </label>
                <input
                  required
                  type="url"
                  value={form.google_review_url}
                  onChange={(e) => setForm({ ...form, google_review_url: e.target.value })}
                  placeholder="https://share.google/uJwiTd91XutJcNlrJ"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Logo URL</label>
                  <input
                    value={form.logo_url}
                    onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {editingId && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Or Upload Logo File
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-4 w-4" />
                      {uploadingLogo ? 'Uploading...' : 'Upload PNG/JPG/SVG'}
                      <input type="file" accept="image/*" className="hidden" onChange={handleLogoFile} />
                    </label>
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Number</label>
                  <input
                    value={form.contact_number}
                    onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Business Website</label>
                  <input
                    type="url"
                    value={form.website_url}
                    onChange={(e) => setForm({ ...form, website_url: e.target.value })}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Address</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Business Description (Used by AI to generate review comments)
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Describe your specialties, services, atmosphere, and strengths..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {!editingId && (
                <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">AI Provider</label>
                    <select
                      value={form.provider}
                      onChange={(e) =>
                        setForm({ ...form, provider: e.target.value as BusinessFormState['provider'] })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value="local_ai">Built-in Smart Engine</option>
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="groq">Groq</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Business API ID</label>
                    <input
                      value={form.api_id}
                      onChange={(e) => setForm({ ...form, api_id: e.target.value })}
                      placeholder="api-biz-001"
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">AI API Key (Encrypted)</label>
                    <input
                      type="password"
                      value={form.api_key}
                      onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                      placeholder="sk-..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Customer Welcome Message</label>
                <textarea
                  rows={2}
                  value={form.welcome_message}
                  onChange={(e) => setForm({ ...form, welcome_message: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-3 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.allow_business_prompt_edit}
                  onChange={(e) =>
                    setForm({ ...form, allow_business_prompt_edit: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                Allow Business Admin to edit their own business-specific AI prompt
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
