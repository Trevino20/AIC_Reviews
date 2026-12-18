import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Upload } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, getStoredToken, type BusinessRecord } from '../../lib/api';
import { useBusinessSelection } from './useBusinessSelection';

export function BusinessProfile() {
  const { user } = useAuth();
  const { selectedBusinessId, setSelectedBusinessId } = useBusinessSelection();
  const [business, setBusiness] = useState<BusinessRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const isStaff = user?.role === 'B2C_STAFF' || user?.role === 'B2B_STAFF';

  useEffect(() => {
    if (!selectedBusinessId) return;
    apiFetch<{ business: BusinessRecord }>(`/api/businesses/${selectedBusinessId}`)
      .then((res) => setBusiness(res.business))
      .catch((e) => setErr(e instanceof Error ? e.message : 'Failed to load profile'));
  }, [selectedBusinessId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || isStaff) return;
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ business: BusinessRecord }>(
        `/api/businesses/${business.business_id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            business_name: business.business_name,
            logo_url: business.logo_url,
            description: business.description,
            category: business.category,
            address: business.address,
            contact_number: business.contact_number,
            email: business.email,
            website_url: business.website_url,
            google_review_url: business.google_review_url,
            welcome_message: business.welcome_message,
            feedback_heading: business.feedback_heading,
          }),
        },
      );
      setBusiness(res.business);
      setMsg('Business profile & Google Review URL updated.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !business || isStaff) return;
    const fd = new FormData();
    fd.append('logo', file);
    const token = getStoredToken();
    const res = await fetch(`/api/businesses/${business.business_id}/logo`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
      credentials: 'include',
    });
    const json = await res.json();
    if (res.ok) {
      setBusiness({ ...business, logo_url: json.logo_url });
      setMsg('Logo updated.');
    } else {
      setErr(json.error || 'Failed to upload logo');
    }
  };

  return (
    <PortalLayout
      portalType="business"
      selectedBusinessId={selectedBusinessId}
      onSelectBusinessId={setSelectedBusinessId}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Business Profile & Google Link</h1>
          <p className="text-sm text-slate-500">
            Update your public branding, contact details, and Google Review destination link.
          </p>
        </div>

        {isStaff && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
            <Lock className="h-4 w-4 shrink-0" />
            Business Staff accounts have read-only access to business profile settings.
          </div>
        )}

        {msg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> {msg}
          </div>
        )}
        {err && <div className="rounded-xl bg-red-50 p-3.5 text-sm text-red-700">{err}</div>}

        {business && (
          <form
            onSubmit={handleSave}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-4">
              {business.logo_url && (
                <img
                  src={business.logo_url}
                  alt={business.business_name}
                  className="h-16 w-16 rounded-2xl border border-slate-200 object-cover"
                />
              )}
              <div className="flex-1">
                <div className="text-sm font-bold text-slate-900">{business.business_name}</div>
                <div className="font-mono text-xs text-indigo-600">/{business.business_slug}</div>
              </div>
              {!isStaff && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-4 w-4" /> Upload Logo
                  <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                </label>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Business Name</label>
                <input
                  disabled={isStaff}
                  required
                  value={business.business_name}
                  onChange={(e) => setBusiness({ ...business, business_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                <input
                  disabled={isStaff}
                  value={business.category || ''}
                  onChange={(e) => setBusiness({ ...business, category: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Google Review URL * (validated Google link)
              </label>
              <input
                disabled={isStaff}
                required
                type="url"
                value={business.google_review_url}
                onChange={(e) => setBusiness({ ...business, google_review_url: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Number</label>
                <input
                  disabled={isStaff}
                  value={business.contact_number || ''}
                  onChange={(e) => setBusiness({ ...business, contact_number: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  disabled={isStaff}
                  type="email"
                  value={business.email || ''}
                  onChange={(e) => setBusiness({ ...business, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Website URL</label>
                <input
                  disabled={isStaff}
                  type="url"
                  value={business.website_url || ''}
                  onChange={(e) => setBusiness({ ...business, website_url: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Address</label>
              <input
                disabled={isStaff}
                value={business.address || ''}
                onChange={(e) => setBusiness({ ...business, address: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
              <textarea
                disabled={isStaff}
                rows={2}
                value={business.description || ''}
                onChange={(e) => setBusiness({ ...business, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Customer Welcome Message</label>
              <textarea
                disabled={isStaff}
                rows={2}
                value={business.welcome_message || ''}
                onChange={(e) => setBusiness({ ...business, welcome_message: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Customer Feedback Heading</label>
              <input
                disabled={isStaff}
                value={business.feedback_heading || ''}
                onChange={(e) => setBusiness({ ...business, feedback_heading: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            {!isStaff && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {saving ? 'Saving...' : 'Save Business Profile'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </PortalLayout>
  );
}
