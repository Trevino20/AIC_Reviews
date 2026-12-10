import { Router } from 'express';
import { getDb } from '../db/index.js';
import { authenticate, requireBusinessAccess, requireRoles } from '../middleware/auth.js';

const router = Router();

interface AnalyticsEventRow {
  business_id: string;
  event_type: string;
  created_at: string | Date;
}

function toIsoDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildTimeSeries(events: AnalyticsEventRow[], period: 'daily' | 'weekly' | 'monthly') {
  const now = new Date();
  const buckets = new Map<
    string,
    { label: string; visits: number; qr_scans: number; nfc_scans: number; ai_generations: number; copies: number }
  >();

  if (period === 'daily') {
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(now);
      dt.setUTCDate(dt.getUTCDate() - i);
      const key = toIsoDateKey(dt);
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      buckets.set(key, { label, visits: 0, qr_scans: 0, nfc_scans: 0, ai_generations: 0, copies: 0 });
    }
    for (const ev of events) {
      const key = toIsoDateKey(new Date(ev.created_at));
      const b = buckets.get(key);
      if (!b) continue;
      if (ev.event_type === 'PAGE_VISIT') b.visits++;
      else if (ev.event_type === 'QR_SCAN') b.qr_scans++;
      else if (ev.event_type === 'NFC_SCAN') b.nfc_scans++;
      else if (ev.event_type === 'AI_GENERATION') b.ai_generations++;
      else if (ev.event_type === 'REVIEW_COPIED') b.copies++;
    }
  } else if (period === 'weekly') {
    for (let w = 7; w >= 0; w--) {
      const start = new Date(now);
      start.setUTCDate(start.getUTCDate() - w * 7 - 6);
      const key = `W-${w}`;
      const label = `Wk ${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
      buckets.set(key, { label, visits: 0, qr_scans: 0, nfc_scans: 0, ai_generations: 0, copies: 0 });
    }
    for (const ev of events) {
      const diffDays = Math.floor((now.getTime() - new Date(ev.created_at).getTime()) / 86400000);
      const weekIdx = Math.floor(diffDays / 7);
      if (weekIdx < 0 || weekIdx > 7) continue;
      const b = buckets.get(`W-${weekIdx}`);
      if (!b) continue;
      if (ev.event_type === 'PAGE_VISIT') b.visits++;
      else if (ev.event_type === 'QR_SCAN') b.qr_scans++;
      else if (ev.event_type === 'NFC_SCAN') b.nfc_scans++;
      else if (ev.event_type === 'AI_GENERATION') b.ai_generations++;
      else if (ev.event_type === 'REVIEW_COPIED') b.copies++;
    }
  } else {
    for (let m = 5; m >= 0; m--) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      buckets.set(key, { label, visits: 0, qr_scans: 0, nfc_scans: 0, ai_generations: 0, copies: 0 });
    }
    for (const ev of events) {
      const dt = new Date(ev.created_at);
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const b = buckets.get(key);
      if (!b) continue;
      if (ev.event_type === 'PAGE_VISIT') b.visits++;
      else if (ev.event_type === 'QR_SCAN') b.qr_scans++;
      else if (ev.event_type === 'NFC_SCAN') b.nfc_scans++;
      else if (ev.event_type === 'AI_GENERATION') b.ai_generations++;
      else if (ev.event_type === 'REVIEW_COPIED') b.copies++;
    }
  }

  return Array.from(buckets.values());
}

router.use(authenticate);

// Super Admin global analytics dashboard
router.get('/dashboard', requireRoles('SUPER_ADMIN'), async (req, res) => {
  const db = getDb();
  const period =
    req.query.period === 'weekly' || req.query.period === 'monthly' ? req.query.period : 'daily';

  const businesses = await db.query<{
    business_id: string;
    business_name: string;
    business_slug: string;
    category: string | null;
    status: string;
    created_at: string;
  }>(`SELECT business_id, business_name, business_slug, category, status, created_at FROM businesses`);

  const userCountRow = await db.queryOne<{ cnt: number | string }>(`SELECT COUNT(*) as cnt FROM users`);
  const qrCountRow = await db.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) as cnt FROM qr_nfc_devices WHERE device_type = 'QR'`,
  );
  const nfcDeviceRow = await db.queryOne<{ cnt: number | string }>(
    `SELECT COUNT(*) as cnt FROM qr_nfc_devices WHERE device_type = 'NFC'`,
  );

  const events = await db.query<AnalyticsEventRow>(
    `SELECT business_id, event_type, created_at FROM engagement_analytics`,
  );

  let totalNfcScans = 0;
  let totalQrScans = 0;
  let totalPageVisits = 0;
  let totalAiGenerations = 0;
  let totalReviewCopies = 0;

  const byBusiness = new Map<
    string,
    { visits: number; qr_scans: number; nfc_scans: number; ai_generations: number; copies: number }
  >();

  for (const b of businesses) {
    byBusiness.set(b.business_id, {
      visits: 0,
      qr_scans: 0,
      nfc_scans: 0,
      ai_generations: 0,
      copies: 0,
    });
  }

  for (const ev of events) {
    const bStats = byBusiness.get(ev.business_id);
    if (ev.event_type === 'NFC_SCAN') {
      totalNfcScans++;
      if (bStats) bStats.nfc_scans++;
    } else if (ev.event_type === 'QR_SCAN') {
      totalQrScans++;
      if (bStats) bStats.qr_scans++;
    } else if (ev.event_type === 'PAGE_VISIT') {
      totalPageVisits++;
      if (bStats) bStats.visits++;
    } else if (ev.event_type === 'AI_GENERATION') {
      totalAiGenerations++;
      if (bStats) bStats.ai_generations++;
    } else if (ev.event_type === 'REVIEW_COPIED') {
      totalReviewCopies++;
      if (bStats) bStats.copies++;
    }
  }

  const businessBreakdown = businesses.map((b) => {
    const s = byBusiness.get(b.business_id)!;
    const conversionRate =
      s.visits > 0 ? Math.round((s.copies / s.visits) * 100) : 0;
    return {
      business_id: b.business_id,
      business_name: b.business_name,
      business_slug: b.business_slug,
      category: b.category,
      status: b.status,
      ...s,
      conversion_rate: conversionRate,
    };
  });

  const recentLogs = await db.query(
    `SELECT a.log_id, a.action, a.details, a.created_at, u.full_name as user_name, b.business_name
     FROM audit_logs a
     LEFT JOIN users u ON a.user_id = u.user_id
     LEFT JOIN businesses b ON a.business_id = b.business_id
     ORDER BY a.created_at DESC
     LIMIT 12`,
  );

  res.json({
    summary: {
      total_businesses: businesses.length,
      active_businesses: businesses.filter((b) => b.status === 'ACTIVE').length,
      total_users: Number(userCountRow?.cnt ?? 0),
      total_qr_codes: Number(qrCountRow?.cnt ?? 0),
      total_nfc_tags: Number(nfcDeviceRow?.cnt ?? 0),
      total_nfc_scans: totalNfcScans,
      total_qr_scans: totalQrScans,
      total_page_visits: totalPageVisits,
      total_ai_generations: totalAiGenerations,
      total_review_copies: totalReviewCopies,
    },
    time_series: buildTimeSeries(events, period),
    business_breakdown: businessBreakdown,
    recent_audit_logs: recentLogs,
  });
});

// Business-scoped analytics
router.get(
  '/business/:id',
  requireBusinessAccess({ paramName: 'id', allowStaff: true }),
  async (req, res) => {
    const businessId = req.params.id;
    const period =
      req.query.period === 'weekly' || req.query.period === 'monthly' ? req.query.period : 'daily';

    const db = getDb();
    const events = await db.query<AnalyticsEventRow>(
      `SELECT business_id, event_type, created_at FROM engagement_analytics WHERE business_id = $1`,
      [businessId],
    );

    let qrScans = 0;
    let nfcScans = 0;
    let pageVisits = 0;
    let aiGenerations = 0;
    let reviewCopies = 0;

    for (const ev of events) {
      if (ev.event_type === 'QR_SCAN') qrScans++;
      else if (ev.event_type === 'NFC_SCAN') nfcScans++;
      else if (ev.event_type === 'PAGE_VISIT') pageVisits++;
      else if (ev.event_type === 'AI_GENERATION') aiGenerations++;
      else if (ev.event_type === 'REVIEW_COPIED') reviewCopies++;
    }

    const devices = await db.query(
      `SELECT device_id, device_type, device_label, device_code, status, scan_count
       FROM qr_nfc_devices
       WHERE business_id = $1
       ORDER BY scan_count DESC`,
      [businessId],
    );

    res.json({
      summary: {
        page_visits: pageVisits,
        qr_scans: qrScans,
        nfc_scans: nfcScans,
        ai_generations: aiGenerations,
        review_copies: reviewCopies,
        copy_rate: pageVisits > 0 ? Math.round((reviewCopies / pageVisits) * 100) : 0,
      },
      time_series: buildTimeSeries(events, period),
      devices,
    });
  },
);

export default router;
