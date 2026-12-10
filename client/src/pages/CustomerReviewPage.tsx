import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { apiFetch, type PublicCommentRecord } from '../lib/api';

interface PublicBusiness {
  business_id: string;
  business_name: string;
  business_slug: string;
  logo_url: string | null;
  description: string | null;
  category: string | null;
  address: string | null;
  website_url: string | null;
  welcome_message: string | null;
  feedback_heading: string | null;
  google_review_url: string;
  default_language: string;
  ai_enabled: boolean;
}

const LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Marathi',
  'Tamil',
  'Gujarati',
  'Portuguese',
];

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

export function CustomerReviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const sessionId = useMemo(
    () => `cust-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`,
    [],
  );
  const trackedRef = useRef(false);

  const [business, setBusiness] = useState<PublicBusiness | null>(null);
  const [loadingPage, setLoadingPage] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');

  const [language, setLanguage] = useState('English');
  const [comments, setComments] = useState<PublicCommentRecord[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsError, setCommentsError] = useState('');

  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);

  const [copiedSuccessBanner, setCopiedSuccessBanner] = useState(false);
  const [lastCopiedText, setLastCopiedText] = useState('');

  useEffect(() => {
    if (!slug) return;
    setLoadingPage(true);
    setNotFoundError('');
    apiFetch<{
      business: PublicBusiness;
      comments: PublicCommentRecord[];
      language: string;
      ai_error: string | null;
    }>(`/api/public/${encodeURIComponent(slug)}`)
      .then((res) => {
        setBusiness(res.business);
        setLanguage(res.language || res.business.default_language || 'English');
        setComments(res.comments || []);
        setCommentsError(res.ai_error || '');
        const initialEdits: Record<string, string> = {};
        for (const c of res.comments || []) {
          initialEdits[c.comment_id] = c.comment_text;
        }
        setEditedTexts(initialEdits);
      })
      .catch((err) => {
        setNotFoundError(err instanceof Error ? err.message : 'Business page not found');
      })
      .finally(() => setLoadingPage(false));
  }, [slug]);

  // Track PAGE_VISIT and QR/NFC scan once on load
  useEffect(() => {
    if (!business || trackedRef.current) return;
    trackedRef.current = true;

    const source = searchParams.get('source')?.toLowerCase();
    const deviceCode = searchParams.get('device') || undefined;
    const alreadyTracked = searchParams.get('tracked') === '1';

    void apiFetch(`/api/public/${encodeURIComponent(business.business_slug)}/track`, {
      method: 'POST',
      body: JSON.stringify({
        event_type: 'PAGE_VISIT',
        session_id: sessionId,
        device_code: deviceCode,
      }),
    }).catch(() => undefined);

    if (!alreadyTracked && (source === 'qr' || source === 'nfc')) {
      void apiFetch(`/api/public/${encodeURIComponent(business.business_slug)}/track`, {
        method: 'POST',
        body: JSON.stringify({
          event_type: source === 'nfc' ? 'NFC_SCAN' : 'QR_SCAN',
          session_id: sessionId,
          device_code: deviceCode,
        }),
      }).catch(() => undefined);
    }
  }, [business, searchParams, sessionId]);

  const fetchComments = async (targetLang: string, refresh = false) => {
    if (!business) return;
    setLoadingComments(true);
    setCommentsError('');
    setEditingId(null);
    try {
      const params = new URLSearchParams({ language: targetLang });
      if (refresh) params.set('refresh', '1');
      const res = await apiFetch<{ comments: PublicCommentRecord[]; language: string }>(
        `/api/public/${encodeURIComponent(business.business_slug)}/comments?${params.toString()}`,
      );
      setComments(res.comments);
      const nextEdits: Record<string, string> = {};
      for (const c of res.comments) {
        nextEdits[c.comment_id] = c.comment_text;
      }
      setEditedTexts(nextEdits);
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : 'Unable to load review comments');
    } finally {
      setLoadingComments(false);
    }
  };

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    void fetchComments(nextLang, false);
  };

  const handleCopyComment = async (comment: PublicCommentRecord, openGoogleTab: boolean) => {
    if (!business) return;
    const finalText = (editedTexts[comment.comment_id] ?? comment.comment_text).trim();
    if (!finalText) return;

    setCopyingId(comment.comment_id);
    setCommentsError('');

    try {
      await copyTextToClipboard(finalText);
      const deviceCode = searchParams.get('device') || undefined;

      const res = await apiFetch<{ copied: boolean; google_review_url: string }>(
        `/api/public/${encodeURIComponent(business.business_slug)}/comments/${encodeURIComponent(
          comment.comment_id,
        )}/copy`,
        {
          method: 'POST',
          body: JSON.stringify({
            edited_text: finalText,
            session_id: sessionId,
            device_code: deviceCode,
            open_google: openGoogleTab,
          }),
        },
      );

      // Remove the copied comment immediately so it is never shown again
      setComments((prev) => prev.filter((c) => c.comment_id !== comment.comment_id));
      setLastCopiedText(finalText);
      setCopiedSuccessBanner(true);

      if (openGoogleTab) {
        window.open(res.google_review_url || business.google_review_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCommentsError(
        err instanceof Error ? err.message : 'Could not copy this comment. Please try another.',
      );
      // If another visitor already copied it, remove it from view and refresh
      void fetchComments(language, false);
    } finally {
      setCopyingId(null);
    }
  };

  if (loadingPage) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Loading AI review suggestions...</span>
        </div>
      </div>
    );
  }

  if (notFoundError || !business) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-xl font-bold text-slate-900">Page Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">
            {notFoundError || 'We could not find an active business review page at this link.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-white to-slate-50 px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Business Branding Card */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-xl shadow-slate-200/50 sm:p-8">
          <div className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-sm">
            {business.logo_url ? (
              <img
                src={business.logo_url}
                alt={business.business_name}
                className="h-full w-full object-cover"
              />
            ) : (
              <Building2 className="h-9 w-9 text-indigo-600" />
            )}
          </div>

          {business.category && (
            <span className="mt-4 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {business.category}
            </span>
          )}

          <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {business.business_name}
          </h1>

          {business.description && (
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">{business.description}</p>
          )}

          <div className="mt-5 rounded-2xl bg-indigo-50/60 p-4 text-sm leading-relaxed text-slate-700">
            {business.welcome_message ||
              `Thank you for visiting ${business.business_name}! Choose one of the ready-to-use review suggestions below, copy it, and post it on Google.`}
          </div>
        </section>

        {/* Copied Confirmation Banner + Direct Google Link */}
        {copiedSuccessBanner && (
          <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 shadow-md">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="flex-1">
                <div className="font-display text-sm font-bold text-emerald-900">
                  Review copied successfully!
                </div>
                <p className="mt-0.5 text-xs text-emerald-800">
                  This comment has been reserved for you and removed from future suggestions. Paste
                  it into Google’s review form and tap Post.
                </p>
                {lastCopiedText && (
                  <div className="mt-2 rounded-xl bg-white/80 p-2.5 text-xs italic text-slate-700">
                    "{lastCopiedText}"
                  </div>
                )}
                <a
                  href={business.google_review_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  Open Google Review Page <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Pre-Generated AI Comments Section */}
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  AI-Generated Review Suggestions
                </h2>
                <p className="text-xs text-slate-500">
                  Pick a comment below to copy—once copied, it will never be shown again.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-slate-400" />
                <select
                  aria-label="Review Language"
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => void fetchComments(language, true)}
                disabled={loadingComments || !business.ai_enabled}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingComments ? 'animate-spin' : ''}`} />
                New Options
              </button>
            </div>
          </div>

          {commentsError && (
            <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{commentsError}</span>
            </div>
          )}

          {loadingComments ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-10 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
              <span className="text-xs font-medium">Generating fresh review comments...</span>
            </div>
          ) : comments.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
              <p className="text-sm text-slate-600">
                {business.ai_enabled
                  ? 'All shown comments have been copied! Click below to load fresh AI-generated suggestions.'
                  : 'AI review suggestions are currently paused for this business.'}
              </p>
              {business.ai_enabled && (
                <button
                  type="button"
                  onClick={() => void fetchComments(language, true)}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-4 w-4" /> Load Fresh Comments
                </button>
              )}
            </div>
          ) : (
            comments.map((comment, idx) => {
              const isEditing = editingId === comment.comment_id;
              const isCopying = copyingId === comment.comment_id;
              const currentText = editedTexts[comment.comment_id] ?? comment.comment_text;

              return (
                <div
                  key={comment.comment_id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-md transition hover:border-indigo-200"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                      Suggestion {idx + 1}: {comment.style_label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingId(isEditing ? null : comment.comment_id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {isEditing ? 'Done Editing' : 'Edit'}
                    </button>
                  </div>

                  {isEditing ? (
                    <textarea
                      rows={4}
                      value={currentText}
                      onChange={(e) =>
                        setEditedTexts((prev) => ({
                          ...prev,
                          [comment.comment_id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-2xl border border-indigo-300 p-3 text-sm leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  ) : (
                    <p className="text-sm leading-relaxed text-slate-800">{currentText}</p>
                  )}

                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                    <button
                      type="button"
                      disabled={isCopying}
                      onClick={() => void handleCopyComment(comment, true)}
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
                    >
                      {isCopying ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Copying...
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copy & Go to Google Review
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isCopying}
                      onClick={() => void handleCopyComment(comment, false)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy Only
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>

        {/* Direct Google Link & Privacy Notice */}
        <footer className="space-y-3 pb-6 text-center">
          <a
            href={business.google_review_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
          >
            Prefer to write directly on Google? Open {business.business_name} on Google{' '}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <div className="mx-auto flex max-w-lg items-start gap-2 rounded-2xl border border-slate-200 bg-white/80 p-3.5 text-left text-[11px] leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <span>
              <strong>Privacy & Authenticity Notice:</strong> Each copied suggestion is retired
              immediately so reviews stay unique. Reviews are never posted automatically—you choose,
              copy, and submit your review directly on Google.
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
