import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import {
  generateCommentsFromBusinessDescription,
  generateThreeReviews,
} from '../services/ai.js';
import { generateReviewSchema, sanitizePlainText } from '../utils/validation.js';

const router = Router();

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { ip: false, trustProxy: false },
  keyGenerator: (req) =>
    (req.headers['x-nf-client-connection-ip'] as string) ||
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.ip ||
    'unknown',
  message: { error: 'Too many review generation requests. Please wait a moment and try again.' },
});

interface BusinessPublicRow {
  business_id: string;
  business_name: string;
  business_slug: string;
  logo_url: string | null;
  description: string | null;
  category: string | null;
  address: string | null;
  website_url: string | null;
  google_review_url: string;
  welcome_message: string | null;
  feedback_heading: string | null;
  status: string;
}

interface PoolCommentRow {
  comment_id: string;
  style_label: string;
  comment_text: string;
  language: string;
  provider_used: string | null;
  created_at: string;
}

/**
 * Ensures at least 3 AVAILABLE (uncopied) AI comments exist for the business + language.
 * Previously copied comments are NEVER returned again and are passed as exclusions to AI.
 */
async function getOrTopUpAvailableComments(
  business: BusinessPublicRow,
  config: any,
  language: string,
  sessionId: string,
  forceFresh = false,
): Promise<PoolCommentRow[]> {
  const db = getDb();

  if (!forceFresh) {
    const available = await db.query<PoolCommentRow>(
      `SELECT comment_id, style_label, comment_text, language, provider_used, created_at
       FROM ai_comments
       WHERE business_id = $1 AND status = 'AVAILABLE' AND language = $2
       ORDER BY created_at DESC
       LIMIT 3`,
      [business.business_id, language],
    );
    if (available.length >= 3) {
      return available;
    }
  }

  // Collect every previously generated or copied comment so AI never repeats them
  const previousRows = await db.query<{ txt: string }>(
    `SELECT comment_text as txt FROM ai_comments WHERE business_id = $1
     UNION
     SELECT copied_comment as txt FROM copied_comment_history WHERE business_id = $1
     UNION
     SELECT original_comment as txt FROM copied_comment_history WHERE business_id = $1`,
    [business.business_id],
  );
  const excludeComments = previousRows.map((r) => r.txt);

  const result = await generateCommentsFromBusinessDescription(
    business,
    config,
    language,
    excludeComments,
  );

  const now = new Date().toISOString();
  const inserted: PoolCommentRow[] = [];

  for (let i = 0; i < result.options.length; i++) {
    const opt = result.options[i];
    const commentId = crypto.randomUUID();
    const createdAt = new Date(Date.now() + i).toISOString();
    await db.execute(
      `INSERT INTO ai_comments (
        comment_id, business_id, style_label, comment_text, language, provider_used, status, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,'AVAILABLE',$7)`,
      [commentId, business.business_id, opt.style, opt.text, language, result.providerUsed, createdAt],
    );
    inserted.push({
      comment_id: commentId,
      style_label: opt.style,
      comment_text: opt.text,
      language,
      provider_used: result.providerUsed,
      created_at: createdAt,
    });
  }

  await db.execute(
    `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      crypto.randomUUID(),
      business.business_id,
      null,
      'AI_GENERATION',
      sessionId,
      JSON.stringify({ mode: 'auto_description', language }),
      now,
    ],
  );

  return inserted;
}

// Public business landing info by slug + immediately ready uncopied AI comments
router.get('/:slug', async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const db = getDb();

  const business = await db.queryOne<BusinessPublicRow>(
    `SELECT business_id, business_name, business_slug, logo_url, description, category,
            address, website_url, google_review_url, welcome_message, feedback_heading, status
     FROM businesses WHERE business_slug = $1`,
    [slug],
  );

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business review page not found or currently inactive' });
    return;
  }

  const aiConfig = await db.queryOne<any>(
    `SELECT * FROM ai_configurations WHERE business_id = $1`,
    [business.business_id],
  );

  const defaultLang = aiConfig?.language || 'English';
  const requestedLang =
    typeof req.query.language === 'string' && req.query.language.trim()
      ? sanitizePlainText(req.query.language)
      : defaultLang;
  const aiEnabled = aiConfig ? Boolean(aiConfig.is_active) : false;

  let comments: PoolCommentRow[] = [];
  let aiError: string | null = null;

  if (aiEnabled && aiConfig) {
    try {
      comments = await getOrTopUpAvailableComments(
        business,
        aiConfig,
        requestedLang,
        `visit-${crypto.randomUUID()}`,
        false,
      );
    } catch (err) {
      aiError = err instanceof Error ? err.message : 'Unable to generate AI comments right now';
    }
  }

  res.json({
    business: {
      business_id: business.business_id,
      business_name: business.business_name,
      business_slug: business.business_slug,
      logo_url: business.logo_url,
      description: business.description,
      category: business.category,
      address: business.address,
      website_url: business.website_url,
      welcome_message: business.welcome_message,
      feedback_heading: business.feedback_heading,
      google_review_url: business.google_review_url,
      default_language: defaultLang,
      ai_enabled: aiEnabled,
    },
    comments,
    language: requestedLang,
    ai_error: aiError,
  });
});

// Fetch or generate uncopied AI comments (e.g. when changing language or refreshing)
router.get('/:slug/comments', aiRateLimiter, async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const db = getDb();

  const business = await db.queryOne<BusinessPublicRow>(
    `SELECT business_id, business_name, business_slug, logo_url, description, category,
            address, website_url, google_review_url, welcome_message, feedback_heading, status
     FROM businesses WHERE business_slug = $1`,
    [slug],
  );

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business not found or inactive' });
    return;
  }

  const aiConfig = await db.queryOne<any>(
    `SELECT * FROM ai_configurations WHERE business_id = $1`,
    [business.business_id],
  );

  if (!aiConfig || !Boolean(aiConfig.is_active)) {
    res.status(503).json({ error: 'AI comments are currently paused for this business.' });
    return;
  }

  const language =
    typeof req.query.language === 'string' && req.query.language.trim()
      ? sanitizePlainText(req.query.language)
      : aiConfig.language || 'English';
  const forceFresh = req.query.refresh === '1';

  try {
    const comments = await getOrTopUpAvailableComments(
      business,
      aiConfig,
      language,
      `sess-${crypto.randomUUID()}`,
      forceFresh,
    );
    res.json({ comments, language });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load AI comments',
    });
  }
});

// Mark a comment as COPIED so it NEVER shows again and store it permanently in copied_comment_history
router.post('/:slug/comments/:commentId/copy', async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const commentId = req.params.commentId;
  const db = getDb();

  const business = await db.queryOne<{
    business_id: string;
    google_review_url: string;
    status: string;
  }>(`SELECT business_id, google_review_url, status FROM businesses WHERE business_slug = $1`, [slug]);

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business not found or inactive' });
    return;
  }

  const comment = await db.queryOne<{
    comment_id: string;
    business_id: string;
    style_label: string;
    comment_text: string;
    language: string;
    provider_used: string | null;
    status: string;
  }>(
    `SELECT * FROM ai_comments WHERE comment_id = $1 AND business_id = $2`,
    [commentId, business.business_id],
  );

  if (!comment) {
    res.status(404).json({ error: 'Comment not found' });
    return;
  }

  const now = new Date().toISOString();
  const editedText =
    typeof req.body.edited_text === 'string' && req.body.edited_text.trim().length > 0
      ? sanitizePlainText(req.body.edited_text)
      : comment.comment_text;
  const sessionId =
    typeof req.body.session_id === 'string' && req.body.session_id.trim()
      ? req.body.session_id.trim().slice(0, 100)
      : `sess-${crypto.randomUUID()}`;
  const deviceCode =
    typeof req.body.device_code === 'string' && req.body.device_code.trim()
      ? req.body.device_code.trim().slice(0, 64)
      : null;

  // Atomically mark comment as COPIED so it will never be served again
  const updateResult = await db.execute(
    `UPDATE ai_comments SET status = 'COPIED', copied_at = $1
     WHERE comment_id = $2 AND business_id = $3 AND status = 'AVAILABLE'`,
    [now, commentId, business.business_id],
  );

  if (updateResult.changes === 0) {
    res.status(409).json({
      error: 'This comment has already been copied by another visitor. Please choose another suggestion.',
    });
    return;
  }

  // Record permanent history in copied_comment_history
  const historyId = crypto.randomUUID();
  await db.execute(
    `INSERT INTO copied_comment_history (
      history_id, business_id, comment_id, style_label, original_comment, copied_comment,
      language, provider_used, session_id, device_code, copied_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      historyId,
      business.business_id,
      comment.comment_id,
      comment.style_label,
      comment.comment_text,
      editedText,
      comment.language,
      comment.provider_used,
      sessionId,
      deviceCode,
      now,
    ],
  );

  // Track REVIEW_COPIED and optional GOOGLE_REDIRECT
  await db.execute(
    `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      crypto.randomUUID(),
      business.business_id,
      null,
      'REVIEW_COPIED',
      sessionId,
      JSON.stringify({ historyId, commentId }),
      now,
    ],
  );

  if (req.body.open_google) {
    await db.execute(
      `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [crypto.randomUUID(), business.business_id, null, 'GOOGLE_REDIRECT', sessionId, null, now],
    );
  }

  res.json({
    copied: true,
    history_id: historyId,
    google_review_url: business.google_review_url,
  });
});

// Dedicated endpoint returning the business-specific Google Review URL
router.get('/:slug/google-review-url', async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const db = getDb();
  const business = await db.queryOne<{ google_review_url: string; status: string }>(
    `SELECT google_review_url, status FROM businesses WHERE business_slug = $1`,
    [slug],
  );

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business not found or inactive' });
    return;
  }

  res.json({ google_review_url: business.google_review_url });
});

// Optional endpoint to generate 3 reviews from explicit customer input if needed via API
router.post('/:slug/generate-reviews', aiRateLimiter, async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const parsed = generateReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please describe your experience.' });
    return;
  }

  const db = getDb();
  const business = await db.queryOne<BusinessPublicRow>(
    `SELECT business_id, business_name, business_slug, logo_url, description, category,
            address, website_url, google_review_url, welcome_message, feedback_heading, status
     FROM businesses WHERE business_slug = $1`,
    [slug],
  );

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business not found or currently inactive' });
    return;
  }

  const config = await db.queryOne<any>(
    `SELECT * FROM ai_configurations WHERE business_id = $1`,
    [business.business_id],
  );

  if (!config || !Boolean(config.is_active)) {
    res.status(503).json({
      error: 'AI review assistant is currently paused for this business.',
    });
    return;
  }

  const cleanExperience = sanitizePlainText(parsed.data.experience);
  const language = parsed.data.language ? sanitizePlainText(parsed.data.language) : config.language || 'English';
  const sessionId = parsed.data.session_id || `sess-${crypto.randomUUID()}`;

  try {
    const result = await generateThreeReviews(business, config, cleanExperience, language);
    const generationId = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.execute(
      `INSERT INTO review_generations (
        generation_id, business_id, customer_experience, generated_option_1, generated_option_2, generated_option_3,
        language, provider_used, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        generationId,
        business.business_id,
        cleanExperience,
        result.options[0].text,
        result.options[1].text,
        result.options[2].text,
        language,
        result.providerUsed,
        now,
      ],
    );

    await db.execute(
      `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        crypto.randomUUID(),
        business.business_id,
        null,
        'AI_GENERATION',
        sessionId,
        JSON.stringify({ generationId, language }),
        now,
      ],
    );

    res.json({
      generation_id: generationId,
      language,
      options: result.options,
    });
  } catch (err) {
    console.error('AI generation error:', err);
    res.status(502).json({
      error:
        err instanceof Error
          ? `Unable to generate review suggestions right now: ${err.message}`
          : 'AI service temporarily unavailable. Please try again.',
    });
  }
});

// Track visits, QR scans, NFC scans, review copies, and Google redirects
router.post('/:slug/track', async (req, res) => {
  const slug = req.params.slug.trim().toLowerCase();
  const db = getDb();
  const business = await db.queryOne<{ business_id: string; status: string }>(
    `SELECT business_id, status FROM businesses WHERE business_slug = $1`,
    [slug],
  );

  if (!business || business.status !== 'ACTIVE') {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  const allowedEvents = new Set([
    'PAGE_VISIT',
    'QR_SCAN',
    'NFC_SCAN',
    'REVIEW_COPIED',
    'GOOGLE_REDIRECT',
  ]);

  const eventType = String(req.body.event_type || '');
  if (!allowedEvents.has(eventType)) {
    res.status(400).json({ error: 'Invalid analytics event type' });
    return;
  }

  const sessionId =
    typeof req.body.session_id === 'string' && req.body.session_id.trim()
      ? req.body.session_id.trim().slice(0, 100)
      : `sess-${crypto.randomUUID()}`;

  let deviceId: string | null = null;
  if (typeof req.body.device_code === 'string' && req.body.device_code.trim()) {
    const dev = await db.queryOne<{ device_id: string; status: string }>(
      `SELECT device_id, status FROM qr_nfc_devices WHERE device_code = $1 AND business_id = $2`,
      [req.body.device_code.trim(), business.business_id],
    );
    if (dev && dev.status === 'ACTIVE') {
      deviceId = dev.device_id;
      if (eventType === 'QR_SCAN' || eventType === 'NFC_SCAN') {
        await db.execute(
          `UPDATE qr_nfc_devices SET scan_count = scan_count + 1 WHERE device_id = $1`,
          [dev.device_id],
        );
      }
    }
  }

  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [crypto.randomUUID(), business.business_id, deviceId, eventType, sessionId, null, now],
  );

  res.json({ ok: true });
});

export default router;
