import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Bot,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Nfc,
  QrCode,
  Users,
} from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, type AdminDashboardData } from '../../lib/api';

export function AdminDashboard() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<AdminDashboardData>(`/api/analytics/dashboard?period=${period}`)
      .then((res) => {
        if (active) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  const s = data?.summary;

  const kpis = [
    { label: 'Total Businesses', value: s?.total_businesses ?? 0, icon: Building2, color: 'bg-indigo-50 text-indigo-600' },
    { label: 'Active Businesses', value: s?.active_businesses ?? 0, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Registered Users', value: s?.total_users ?? 0, icon: Users, color: 'bg-sky-50 text-sky-600' },
    { label: 'QR Codes Generated', value: s?.total_qr_codes ?? 0, icon: QrCode, color: 'bg-violet-50 text-violet-600' },
    { label: 'Total NFC Scans', value: s?.total_nfc_scans ?? 0, icon: Nfc, color: 'bg-amber-50 text-amber-600' },
    { label: 'Review Page Visits', value: s?.total_page_visits ?? 0, icon: Eye, color: 'bg-cyan-50 text-cyan-600' },
    { label: 'AI Suggestions', value: s?.total_ai_generations ?? 0, icon: Bot, color: 'bg-fuchsia-50 text-fuchsia-600' },
    { label: 'Review Copy Actions', value: s?.total_review_copies ?? 0, icon: Copy, color: 'bg-rose-50 text-rose-600' },
  ];

  return (
    <PortalLayout portalType="admin">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Super Admin Dashboard</h1>
            <p className="text-sm text-slate-500">
              Platform-wide multi-tenant overview, QR & NFC telemetry, and AI review analytics.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                  period === p ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                  <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${kpi.color}`}>
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                </div>
                <div className="mt-2 font-display text-2xl font-extrabold text-slate-900">
                  {loading && !data ? '—' : kpi.value.toLocaleString()}
                </div>
              </div>
            );
          })}
        </div>

        {/* Charts Row */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Customer Engagement Trend ({period})
            </h2>
            <p className="mb-4 text-xs text-slate-500">Page visits, AI generations, and review copies</p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.time_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="visits" name="Page Visits" stroke="#4f46e5" fill="#e0e7ff" strokeWidth={2} />
                  <Area type="monotone" dataKey="ai_generations" name="AI Generations" stroke="#06b6d4" fill="#cffafe" strokeWidth={2} />
                  <Area type="monotone" dataKey="copies" name="Reviews Copied" stroke="#10b981" fill="#d1fae5" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Business-Wise QR vs NFC Engagement
            </h2>
            <p className="mb-4 text-xs text-slate-500">Total scans and review copies per tenant</p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.business_breakdown || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="business_name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="qr_scans" name="QR Scans" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="nfc_scans" name="NFC Scans" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="copies" name="Reviews Copied" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Business Engagement Table */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Business-Wise Engagement Analytics
              </h2>
              <p className="text-xs text-slate-500">Scan, AI generation, and copy conversion rates</p>
            </div>
            <Link
              to="/admin/businesses"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Manage Businesses →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Business</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">QR Scans</th>
                  <th className="px-5 py-3 text-right">NFC Scans</th>
                  <th className="px-5 py-3 text-right">Page Visits</th>
                  <th className="px-5 py-3 text-right">AI Generated</th>
                  <th className="px-5 py-3 text-right">Copied</th>
                  <th className="px-5 py-3 text-right">Copy Rate</th>
                  <th className="px-5 py-3 text-right">Public URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.business_breakdown || []).map((row) => (
                  <tr key={row.business_id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{row.business_name}</div>
                      <div className="text-xs text-slate-500">{row.category}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          row.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono">{row.qr_scans}</td>
                    <td className="px-5 py-3.5 text-right font-mono">{row.nfc_scans}</td>
                    <td className="px-5 py-3.5 text-right font-mono">{row.visits}</td>
                    <td className="px-5 py-3.5 text-right font-mono">{row.ai_generations}</td>
                    <td className="px-5 py-3.5 text-right font-mono font-semibold text-emerald-700">
                      {row.copies}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono">{row.conversion_rate}%</td>
                    <td className="px-5 py-3.5 text-right">
                      <a
                        href={`/${row.business_slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        /{row.business_slug} <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Audit Logs */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4.5 w-4.5 text-indigo-600" />
            <h2 className="font-display text-base font-bold text-slate-900">Recent Platform Audit Logs</h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(data?.recent_audit_logs || []).map((log) => (
              <div key={log.log_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                    {log.action}
                  </span>
                  <span className="text-slate-700">
                    {log.user_name ? `by ${log.user_name}` : 'System'}
                    {log.business_name ? ` · ${log.business_name}` : ''}
                  </span>
                </div>
                <span className="text-slate-400">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PortalLayout>
  );
}
