import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  Nfc,
  Plus,
  Power,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { QrPrintModal } from '../../components/QrPrintModal';
import {
  apiFetch,
  downloadProtectedFile,
  type BusinessRecord,
  type QRNFCDeviceRecord,
} from '../../lib/api';

export function AdminQrNfc() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [selectedBizId, setSelectedBizId] = useState(searchParams.get('business') || '');
  const [devices, setDevices] = useState<QRNFCDeviceRecord[]>([]);
  const [deviceType, setDeviceType] = useState<'QR' | 'NFC'>('QR');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [printDevice, setPrintDevice] = useState<QRNFCDeviceRecord | null>(null);

  useEffect(() => {
    apiFetch<{ businesses: BusinessRecord[] }>('/api/businesses').then((res) => {
      setBusinesses(res.businesses);
      if (!selectedBizId && res.businesses.length > 0) {
        setSelectedBizId(res.businesses[0].business_id);
      }
    });
  }, [selectedBizId]);

  const loadDevices = useCallback(async () => {
    if (!selectedBizId) return;
    const res = await apiFetch<{ devices: QRNFCDeviceRecord[] }>(
      `/api/businesses/${selectedBizId}/devices`,
    );
    setDevices(res.devices);
  }, [selectedBizId]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBizId || !deviceLabel.trim()) return;
    setCreating(true);
    try {
      await apiFetch(`/api/businesses/${selectedBizId}/qr`, {
        method: 'POST',
        body: JSON.stringify({ device_type: deviceType, device_label: deviceLabel }),
      });
      setDeviceLabel('');
      await loadDevices();
    } finally {
      setCreating(false);
    }
  };

  const toggleStatus = async (dev: QRNFCDeviceRecord) => {
    await apiFetch(`/api/devices/${dev.device_id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: dev.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
    });
    await loadDevices();
  };

  const regenerate = async (dev: QRNFCDeviceRecord) => {
    if (!window.confirm('Regenerating will issue a new device code & URL. Continue?')) return;
    await apiFetch(`/api/devices/${dev.device_id}/regenerate`, { method: 'POST' });
    await loadDevices();
  };

  const removeDevice = async (dev: QRNFCDeviceRecord) => {
    if (!window.confirm(`Delete "${dev.device_label}"?`)) return;
    await apiFetch(`/api/devices/${dev.device_id}`, { method: 'DELETE' });
    await loadDevices();
  };

  const copyUrl = async (id: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const activeBusiness = businesses.find((b) => b.business_id === selectedBizId);

  return (
    <PortalLayout portalType="admin">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">QR & NFC Management</h1>
            <p className="text-sm text-slate-500">
              Generate printable QR stands (PNG/SVG) and program NFC redirect tags per business.
            </p>
          </div>
          <select
            value={selectedBizId}
            onChange={(e) => {
              setSelectedBizId(e.target.value);
              setSearchParams({ business: e.target.value });
            }}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800"
          >
            {businesses.map((b) => (
              <option key={b.business_id} value={b.business_id}>
                {b.business_name}
              </option>
            ))}
          </select>
        </div>

        {/* Create Device Form */}
        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-end"
        >
          <div className="sm:w-40">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Tag Type</label>
            <select
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value as 'QR' | 'NFC')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="QR">QR Code</option>
              <option value="NFC">NFC Tag</option>
            </select>
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Location / Stand Label
            </label>
            <input
              required
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="e.g. Table 5 Tent Card or Billing Counter NFC Stand"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {creating ? 'Generating...' : `Generate ${deviceType}`}
          </button>
        </form>

        {/* Device Grid */}
        <div className="grid gap-4 md:grid-cols-2">
          {devices.map((dev) => (
            <div
              key={dev.device_id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex gap-4">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {dev.device_type === 'QR' && dev.qr_data_url ? (
                    <img src={dev.qr_data_url} alt={dev.device_code} className="h-full w-full object-contain" />
                  ) : (
                    <Nfc className="h-10 w-10 text-amber-600" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        dev.device_type === 'QR'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {dev.device_type === 'QR' ? <QrCode className="h-3 w-3" /> : <Nfc className="h-3 w-3" />}
                      {dev.device_type}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        dev.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {dev.status}
                    </span>
                  </div>

                  <h3 className="mt-1.5 truncate font-display text-base font-bold text-slate-900">
                    {dev.device_label}
                  </h3>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {dev.device_code} · <strong className="text-slate-800">{dev.scan_count}</strong> scans
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <input
                      readOnly
                      value={dev.redirect_url}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600"
                    />
                    <button
                      type="button"
                      onClick={() => void copyUrl(dev.device_id, dev.redirect_url)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                      title="Copy Redirect URL"
                    >
                      {copiedId === dev.device_id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {dev.device_type === 'QR' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadProtectedFile(
                            `/api/devices/${dev.device_id}/download?format=png`,
                            `${dev.device_code}.png`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" /> PNG
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadProtectedFile(
                            `/api/devices/${dev.device_id}/download?format=svg`,
                            `${dev.device_code}.svg`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" /> SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintDevice(dev)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        <Printer className="h-3.5 w-3.5" /> Print Card
                      </button>
                    </>
                  )}
                  {dev.device_type === 'NFC' && (
                    <span className="inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                      Program URL onto NTAG215 / NFC sticker
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void regenerate(dev)}
                    title="Regenerate code"
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleStatus(dev)}
                    title={dev.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                  >
                    <Power className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeDevice(dev)}
                    title="Delete device"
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

      {printDevice && (
        <QrPrintModal
          device={printDevice}
          businessName={activeBusiness?.business_name || 'Business'}
          onClose={() => setPrintDevice(null)}
        />
      )}
    </PortalLayout>
  );
}
