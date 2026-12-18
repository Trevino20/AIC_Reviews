import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Download, Nfc, Plus, Printer, QrCode } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { QrPrintModal } from '../../components/QrPrintModal';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, downloadProtectedFile, type QRNFCDeviceRecord } from '../../lib/api';
import { useBusinessSelection } from './useBusinessSelection';

export function BusinessQrNfc() {
  const { user } = useAuth();
  const { selectedBusinessId, setSelectedBusinessId, assignedBusinesses } = useBusinessSelection();
  const [devices, setDevices] = useState<QRNFCDeviceRecord[]>([]);
  const [deviceType, setDeviceType] = useState<'QR' | 'NFC'>('QR');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [printDevice, setPrintDevice] = useState<QRNFCDeviceRecord | null>(null);

  const isStaff = user?.role === 'B2C_STAFF' || user?.role === 'B2B_STAFF';

  const loadDevices = useCallback(async () => {
    if (!selectedBusinessId) return;
    const res = await apiFetch<{ devices: QRNFCDeviceRecord[] }>(
      `/api/businesses/${selectedBusinessId}/devices`,
    );
    setDevices(res.devices);
  }, [selectedBusinessId]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBusinessId || isStaff || !deviceLabel.trim()) return;
    await apiFetch(`/api/businesses/${selectedBusinessId}/qr`, {
      method: 'POST',
      body: JSON.stringify({ device_type: deviceType, device_label: deviceLabel }),
    });
    setDeviceLabel('');
    await loadDevices();
  };

  const activeBiz = assignedBusinesses.find((b) => b.business_id === selectedBusinessId);

  return (
    <PortalLayout
      portalType="business"
      selectedBusinessId={selectedBusinessId}
      onSelectBusinessId={setSelectedBusinessId}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">QR Codes & NFC Tags</h1>
          <p className="text-sm text-slate-500">
            Download, print, and track your business’s QR stands and NFC tap URLs.
          </p>
        </div>

        {!isStaff && (
          <form
            onSubmit={handleCreate}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end"
          >
            <div className="sm:w-36">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Type</label>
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
              <label className="mb-1 block text-xs font-semibold text-slate-700">Label</label>
              <input
                required
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="e.g. Front Desk Stand"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Create {deviceType}
            </button>
          </form>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {devices.map((dev) => (
            <div
              key={dev.device_id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex gap-4">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                  {dev.device_type === 'QR' && dev.qr_data_url ? (
                    <img src={dev.qr_data_url} alt={dev.device_code} className="h-full w-full object-contain" />
                  ) : (
                    <Nfc className="h-10 w-10 text-amber-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700">
                      {dev.device_type === 'QR' ? <QrCode className="h-3.5 w-3.5" /> : <Nfc className="h-3.5 w-3.5" />}
                      {dev.device_type}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {dev.scan_count} scans
                    </span>
                  </div>
                  <h3 className="mt-1 truncate font-display text-base font-bold text-slate-900">
                    {dev.device_label}
                  </h3>
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      readOnly
                      value={dev.redirect_url}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(dev.redirect_url);
                        setCopiedId(dev.device_id);
                        setTimeout(() => setCopiedId(null), 1800);
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
                    >
                      {copiedId === dev.device_id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-slate-600" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {dev.device_type === 'QR' && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      void downloadProtectedFile(
                        `/api/devices/${dev.device_id}/download?format=png`,
                        `${dev.device_code}.png`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" /> SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintDevice(dev)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print Card
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {printDevice && (
        <QrPrintModal
          device={printDevice}
          businessName={activeBiz?.business_name || 'Business'}
          onClose={() => setPrintDevice(null)}
        />
      )}
    </PortalLayout>
  );
}
