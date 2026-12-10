import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, MessageSquareText } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, type CopiedHistoryRecord } from '../../lib/api';
import { useBusinessSelection } from './useBusinessSelection';

export function BusinessHistory() {
  const { selectedBusinessId, setSelectedBusinessId } = useBusinessSelection();
  const [copiedHistory, setCopiedHistory] = useState<CopiedHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!selectedBusinessId) return;
    setLoading(true);
    apiFetch<{ copied_history: CopiedHistoryRecord[] }>(
      `/api/businesses/${selectedBusinessId}/copied-history`,
    )
      .then((res) => setCopiedHistory(res.copied_history))
      .catch(() => setCopiedHistory([]))
      .finally(() => setLoading(false));
  }, [selectedBusinessId]);

  return (
    <PortalLayout
      portalType="business"
      selectedBusinessId={selectedBusinessId}
      onSelectBusinessId={setSelectedBusinessId}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Copied Comment History</h1>
            <p className="text-sm text-slate-500">
              Complete log of every AI-generated comment copied by customers. Copied comments are
              permanently retired and never shown again.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800">
            <Copy className="h-4 w-4" />
            {copiedHistory.length} Total Copied
          </div>
        </div>

        <div className="space-y-3">
          {!loading && copiedHistory.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No comments have been copied yet for this business.
            </div>
          )}

          {copiedHistory.map((item) => {
            const wasEdited = item.copied_comment.trim() !== item.original_comment.trim();
            return (
              <div
                key={item.history_id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Copied & Retired
                    </span>
                    {item.style_label && (
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        {item.style_label}
                      </span>
                    )}
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {item.language}
                    </span>
                    {item.device_code && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-amber-800">
                        {item.device_code}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-400">
                    {new Date(item.copied_at).toLocaleString()}
                  </span>
                </div>

                <div className="mt-3 flex items-start gap-2.5">
                  <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                  <div className="flex-1 space-y-2">
                    <p className="text-sm leading-relaxed text-slate-900">"{item.copied_comment}"</p>
                    {wasEdited && (
                      <div className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-500">
                        <span className="font-semibold">Original AI suggestion: </span>
                        {item.original_comment}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PortalLayout>
  );
}
