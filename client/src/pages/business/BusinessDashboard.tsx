import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bot, Copy, Eye, Nfc, QrCode, TrendingUp } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, type TimeSeriesPoint } from '../../lib/api';
import { useBusinessSelection } from './useBusinessSelection';

interface BusinessAnalyticsResponse {
  summary: {
    page_visits: number;
    qr_scans: number;
    nfc_scans: number;
    ai_generations: number;
    review_copies: number;
    copy_rate: number;
  };
  time_series: TimeSeriesPoint[];
  devices: Array<{
    device_id: string;
    device_type: 'QR' | 'NFC';
    device_label: string;
    device_code: string;
    status: string;
    scan_count: number;
  }>;
}

export function BusinessDashboard() {
  const { selectedBusinessId, setSelectedBusinessId } = useBusinessSelection();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [data, setData] = useState<BusinessAnalyticsResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedBusinessId) return;
    apiFetch<BusinessAnalyticsResponse>(
      `/api/analytics/business/${selectedBusinessId}?period=${period}`,
    )
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'));
  }, [selectedBusinessId, period]);

  const s = data?.summary;
  const kpis = [
    { label: 'Page Visits', value: s?.page_visits ?? 0, icon: Eye, color: 'bg-indigo-50 text-indigo-600' },
    { label: 'QR Scans', value: s?.qr_scans ?? 0, icon: QrCode, color: 'bg-violet-50 text-violet-600' },
    { label: 'NFC Scans', value: s?.nfc_scans ?? 0, icon: Nfc, color: 'bg-amber-50 text-amber-600' },
    { label: 'AI Reviews Generated', value: s?.ai_generations ?? 0, icon: Bot, color: 'bg-cyan-50 text-cyan-600' },
    { label: 'Reviews Copied', value: s?.review_copies ?? 0, icon: Copy, color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Copy Conversion', value: `${s?.copy_rate ?? 0}%`, icon: TrendingUp, color: 'bg-rose-50 text-rose-600' },
  ];

  return (
    <PortalLayout
      portalType="business"
      selectedBusinessId={selectedBusinessId}
      onSelectBusinessId={setSelectedBusinessId}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Business Analytics</h1>
            <p className="text-sm text-slate-500">
              Customer engagement, QR/NFC scan performance, and AI review conversion metrics.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                  period === p ? 'bg-indigo-600 text-white' : 'text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${kpi.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="mt-2.5 font-display text-xl font-extrabold text-slate-900">
                  {kpi.value}
                </div>
                <div className="text-xs text-slate-500">{kpi.label}</div>
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="font-display text-base font-bold text-slate-900">
            Activity Trend ({period})
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.time_series || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="visits" name="Visits" stroke="#4f46e5" fill="#e0e7ff" />
                <Area type="monotone" dataKey="ai_generations" name="AI Generated" stroke="#06b6d4" fill="#cffafe" />
                <Area type="monotone" dataKey="copies" name="Copied" stroke="#10b981" fill="#d1fae5" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Active QR & NFC Performance
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Device Label</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Scans</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.devices || []).map((d) => (
                  <tr key={d.device_id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{d.device_label}</td>
                    <td className="px-5 py-3">{d.device_type}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">{d.device_code}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          d.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-bold">{d.scan_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}
