import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { getDb } from '../db/index.js';
import { authenticate, requireBusinessAccess, requireRoles } from '../middleware/auth.js';
import {
  generateCommentsFromBusinessDescription,
  generateThreeReviews,
} from '../services/ai.js';
import { logAudit } from '../services/audit.js';
import { encryptSecret, maskApiKey } from '../utils/crypto.js';
import { resolvePublicBaseUrl } from '../utils/url.js';
import {
  aiConfigSchema,
  businessCreateSchema,
  businessUpdateSchema,
  isValidGoogleReviewUrl,
  isValidHttpUrl,
  isValidSlug,
  normalizeSlug,
  sanitizePlainText,
} from '../utils/validation.js';

const router = Router();

interface BusinessRow {
  business_id: string;
  business_name: string;
  business_slug: string;
  logo_url: string | null;
  description: string | null;
  category: string | null;
  address: string | null;
  contact_number: string | null;
  email: string | null;
  website_url: string | null;
  google_review_url: string;
  welcome_message: string | null;
  feedback_heading: string | null;
  allow_business_prompt_edit: number | boolean;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

const isServerless = Boolean(
  process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT,
);
const uploadsDir = isServerless ? path.join(os.tmpdir(), 'uploads') : path.resolve(process.cwd(), 'uploads');
try {
  fs.mkdirSync(uploadsDir, { recursive: true });
} catch {
  // ignore in read-only environments
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `logo-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPEG, WebP, and SVG logos are allowed'));
    }
  },
});

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful review-writing assistant. Based strictly on the customer\'s stated experience and the business details provided, craft 3 distinct, genuine, human-sounding review options (1: Natural and Simple, 2: Detailed Experience, 3: Short and Professional). Never invent facts, products, services, or claims not mentioned by the customer.';

router.use(authenticate);

// List businesses (Super Admin sees all; Business Admin/Staff see assigned only)
router.get('/', async (req, res) => {
  const user = req.user!;
  if (user.role === 'CUSTOMER') {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const db = getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';

  let businesses: Array<Record<string, unknown>> = [];
  if (user.role === 'SUPER_ADMIN') {
    businesses = await db.query(`SELECT * FROM businesses ORDER BY created_at DESC`);
  } else {
    if (user.assignedBusinessIds.length === 0) {
      res.json({ businesses: [] });
      return;
    }
    const placeholders = user.assignedBusinessIds.map((_, i) => `$${i + 1}`).join(',');
    businesses = await db.query(
      `SELECT * FROM businesses WHERE business_id IN (${placeholders}) ORDER BY created_at DESC`,
      user.assignedBusinessIds,
    );
  }

  // Enrich with stats and AI status
  const aiRows = await db.query<{ business_id: string; provider: string; is_active: number | boolean }>(
    `SELECT business_id, provider, is_active FROM ai_configurations`,
  );
  const aiByBiz = new Map(aiRows.map((a) => [a.business_id, a]));

  const statRows = await db.query<{ business_id: string; event_type: string; cnt: number | string }>(
    `SELECT business_id, event_type, COUNT(*) as cnt FROM engagement_analytics GROUP BY business_id, event_type`,
  );
  const statsByBiz = new Map<string, Record<string, number>>();
  for (const row of statRows) {
    const map = statsByBiz.get(row.business_id) || {};
    map[row.event_type] = Number(row.cnt);
    statsByBiz.set(row.business_id, map);
  }

  const devCounts = await db.query<{ business_id: string; cnt: number | string }>(
    `SELECT business_id, COUNT(*) as cnt FROM qr_nfc_devices GROUP BY business_id`,
  );
  const devByBiz = new Map(devCounts.map((d) => [d.business_id, Number(d.cnt)]));

  const filtered = businesses
    .map((b) => {
      const id = String(b.business_id);
      const ai = aiByBiz.get(id);
      const s = statsByBiz.get(id) || {};
      return {
        ...b,
        allow_business_prompt_edit: Boolean(b.allow_business_prompt_edit),
        ai_provider: ai?.provider || 'local_ai',
        ai_active: ai ? Boolean(ai.is_active) : true,
        device_count: devByBiz.get(id) || 0,
        metrics: {
          page_visits: s.PAGE_VISIT || 0,
          qr_scans: s.QR_SCAN || 0,
          nfc_scans: s.NFC_SCAN || 0,
          ai_generations: s.AI_GENERATION || 0,
          reviews_copied: s.REVIEW_COPIED || 0,
        },
      };
    })
    .filter((b: Record<string, unknown>) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (categoryFilter && String(b.category || '').toLowerCase() !== categoryFilter) return false;
      if (search) {
        const hay = `${b.business_name} ${b.business_slug} ${b.category || ''} ${b.email || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  res.json({ businesses: filtered });
});

// Get single business details
router.get('/:id', requireBusinessAccess({ paramName: 'id', allowStaff: true }), async (req, res) => {
  const db = getDb();
  const business = await db.queryOne<Record<string, unknown>>(
    `SELECT * FROM businesses WHERE business_id = $1`,
    [req.params.id],
  );
  if (!business) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  const assignedUsers = await db.query<{
    user_id: string;
    full_name: string;
    email: string;
    role_name: string;
    status: string;
  }>(
    `SELECT u.user_id, u.full_name, u.email, r.role_name, u.status
     FROM business_users bu
     JOIN users u ON bu.user_id = u.user_id
     JOIN roles r ON u.role_id = r.role_id
     WHERE bu.business_id = $1`,
    [req.params.id],
  );

  res.json({
    business: {
      ...business,
      allow_business_prompt_edit: Boolean(business.allow_business_prompt_edit),
    },
    assigned_users: assignedUsers,
  });
});

// Create new business (Super Admin only)
router.post('/', requireRoles('SUPER_ADMIN'), async (req, res) => {
  const parsed = businessCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business payload' });
    return;
  }

  const data = parsed.data;
  const businessName = sanitizePlainText(data.business_name);
  const slug = normalizeSlug(data.business_slug || businessName);

  if (!isValidSlug(slug)) {
    res.status(400).json({
      error: 'Invalid or reserved business slug. Use lowercase letters, numbers, and hyphens (2-100 chars).',
    });
    return;
  }

  if (!isValidGoogleReviewUrl(data.google_review_url)) {
    res.status(400).json({
      error: 'Please enter a valid Google Review URL (e.g. https://g.page/r/... or https://share.google/...).',
    });
    return;
  }

  if (data.website_url && !isValidHttpUrl(data.website_url)) {
    res.status(400).json({ error: 'Website URL must start with http:// or https://' });
    return;
  }

  const db = getDb();
  const slugExists = await db.queryOne<{ business_id: string }>(
    `SELECT business_id FROM businesses WHERE business_slug = $1`,
    [slug],
  );
  if (slugExists) {
    res.status(409).json({ error: `The URL slug "${slug}" is already taken by another business.` });
    return;
  }

  const businessId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const b2cId = crypto.randomUUID();
  const locationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const endsAt = new Date(Date.now() + 30 * 86400000).toISOString();
  const baseUrl = resolvePublicBaseUrl(req);
  const welcomeMessage =
    data.welcome_message?.trim() ||
    `Thank you for visiting ${businessName}! We would love to hear about your experience.`;
  const feedbackHeading = data.feedback_heading?.trim() || 'Share your review';
  const initProvider = data.provider || 'local_ai';
  const initApiId = data.api_id ? sanitizePlainText(data.api_id) : null;
  const initEncryptedKey =
    data.api_key && data.api_key.trim().length > 0 ? encryptSecret(data.api_key.trim()) : null;
  const initKeyHint =
    data.api_key && data.api_key.trim().length > 0 ? maskApiKey(data.api_key.trim()) : null;
  const defaultBusinessPrompt = `You are an AI review-writing assistant for ${businessName}. Generate natural, conversational review suggestions based on the business description. Use simple language and avoid exaggerated marketing statements. Generate three different review options with different writing styles.`;
  const qrCode = `QR-${slug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  await db.withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO accounts (account_id, account_type, account_name, account_slug, status, created_at, updated_at)
       VALUES ($1,'B2C',$2,$3,$4,$5,$6)`,
      [accountId, businessName, slug, data.status || 'ACTIVE', now, now],
    );

    await tx.execute(
      `INSERT INTO b2c_accounts (b2c_id, account_id, ownership_type, parent_b2b_id, billing_mode, status, created_at, updated_at)
       VALUES ($1,$2,'DIRECT',NULL,'INDEPENDENT',$3,$4,$5)`,
      [b2cId, accountId, data.status || 'ACTIVE', now, now],
    );

    await tx.execute(
      `INSERT INTO businesses (
        business_id, b2c_id, business_name, business_slug, logo_url, description, category,
        address, contact_number, email, website_url, google_review_url,
        welcome_message, feedback_heading, allow_business_prompt_edit, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [
        businessId,
        b2cId,
        businessName,
        slug,
        data.logo_url?.trim() || null,
        data.description ? sanitizePlainText(data.description) : null,
        data.category ? sanitizePlainText(data.category) : 'General Business',
        data.address ? sanitizePlainText(data.address) : null,
        data.contact_number ? sanitizePlainText(data.contact_number) : null,
        data.email?.trim() || null,
        data.website_url?.trim() || null,
        data.google_review_url.trim(),
        sanitizePlainText(welcomeMessage),
        sanitizePlainText(feedbackHeading),
        data.allow_business_prompt_edit ?? true,
        data.status || 'ACTIVE',
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO business_locations (
        location_id, b2c_id, business_id, location_name, address, google_review_url, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        locationId,
        b2cId,
        businessId,
        `${businessName} - Primary Location`,
        data.address ? sanitizePlainText(data.address) : null,
        data.google_review_url.trim(),
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO ai_configurations (
        configuration_id, business_id, provider, api_id, api_endpoint, encrypted_api_key, api_key_hint,
        model_name, system_prompt, business_prompt, temperature, max_tokens, language, is_active, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        crypto.randomUUID(),
        businessId,
        initProvider,
        initApiId,
        '',
        initEncryptedKey,
        initKeyHint,
        initProvider === 'openai'
          ? 'gpt-4o-mini'
          : initProvider === 'gemini'
            ? 'gemini-2.0-flash'
            : initProvider === 'anthropic'
              ? 'claude-3-5-haiku-latest'
              : 'reviewpulse-smart-v1',
        DEFAULT_SYSTEM_PROMPT,
        defaultBusinessPrompt,
        0.7,
        600,
        'English',
        true,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO qr_nfc_devices (
        device_id, business_id, location_id, device_type, device_label, device_code, redirect_url, status, scan_count, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        crypto.randomUUID(),
        businessId,
        locationId,
        'QR',
        'Primary Counter QR Code',
        qrCode,
        `${baseUrl}/${slug}?source=qr&device=${qrCode}`,
        'ACTIVE',
        0,
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO account_limits (
        limit_id, account_id, max_b2c_businesses, max_qr_per_b2c, max_locations_per_b2c, max_nfc_per_b2c,
        max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users, updated_at
      ) VALUES ($1,$2,1,1,1,10,1000,500000,5000,3,$3)`,
      [crypto.randomUUID(), accountId, now],
    );

    await tx.execute(
      `INSERT INTO subscriptions (
        subscription_id, account_id, plan_id, billing_cycle, status, starts_at, ends_at, created_at, updated_at
      ) VALUES ($1,$2,'plan-b2c-starter','MONTHLY','ACTIVE',$3,$4,$5,$6)`,
      [crypto.randomUUID(), accountId, now, endsAt, now, now],
    );
  });

  await logAudit({
    userId: req.user!.userId,
    businessId,
    action: 'BUSINESS_CREATED',
    details: { businessName, slug },
    ipAddress: req.ip,
  });

  const created = await db.queryOne(`SELECT * FROM businesses WHERE business_id = $1`, [businessId]);
  res.status(201).json({ business: created });
});

// Update business (Super Admin or assigned Business Admin)
router.put(
  '/:id',
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  async (req, res) => {
    const businessId = req.params.id;
    const parsed = businessUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
      return;
    }

    const db = getDb();
    const existing = await db.queryOne<BusinessRow>(
      `SELECT * FROM businesses WHERE business_id = $1`,
      [businessId],
    );
    if (!existing) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    const data = parsed.data;
    const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';

    let nextSlug = String(existing.business_slug);
    if (data.business_slug !== undefined) {
      if (!isSuperAdmin && data.business_slug !== existing.business_slug) {
        res.status(403).json({ error: 'Only Super Admin can change the business URL slug' });
        return;
      }
      const normalized = normalizeSlug(data.business_slug);
      if (!isValidSlug(normalized)) {
        res.status(400).json({ error: 'Invalid or reserved business slug' });
        return;
      }
      const conflict = await db.queryOne<{ business_id: string }>(
        `SELECT business_id FROM businesses WHERE business_slug = $1 AND business_id != $2`,
        [normalized, businessId],
      );
      if (conflict) {
        res.status(409).json({ error: 'That slug is already used by another business' });
        return;
      }
      nextSlug = normalized;
    }

    const nextGoogleUrl = data.google_review_url?.trim() ?? String(existing.google_review_url);
    if (!isValidGoogleReviewUrl(nextGoogleUrl)) {
      res.status(400).json({
        error: 'Please enter a valid Google Review URL (e.g. https://g.page/r/... or https://share.google/...).',
      });
      return;
    }

    const nextWebsite =
      data.website_url !== undefined ? (data.website_url?.trim() || null) : (existing.website_url as string | null);
    if (nextWebsite && !isValidHttpUrl(nextWebsite)) {
      res.status(400).json({ error: 'Website URL must start with http:// or https://' });
      return;
    }

    const now = new Date().toISOString();
    await db.execute(
      `UPDATE businesses SET
        business_name = $1,
        business_slug = $2,
        logo_url = $3,
        description = $4,
        category = $5,
        address = $6,
        contact_number = $7,
        email = $8,
        website_url = $9,
        google_review_url = $10,
        welcome_message = $11,
        feedback_heading = $12,
        allow_business_prompt_edit = $13,
        status = $14,
        updated_at = $15
      WHERE business_id = $16`,
      [
        data.business_name ? sanitizePlainText(data.business_name) : existing.business_name,
        nextSlug,
        data.logo_url !== undefined ? data.logo_url?.trim() || null : existing.logo_url,
        data.description !== undefined
          ? data.description
            ? sanitizePlainText(data.description)
            : null
          : existing.description,
        data.category !== undefined
          ? data.category
            ? sanitizePlainText(data.category)
            : null
          : existing.category,
        data.address !== undefined
          ? data.address
            ? sanitizePlainText(data.address)
            : null
          : existing.address,
        data.contact_number !== undefined
          ? data.contact_number
            ? sanitizePlainText(data.contact_number)
            : null
          : existing.contact_number,
        data.email !== undefined ? data.email?.trim() || null : existing.email,
        nextWebsite,
        nextGoogleUrl,
        data.welcome_message !== undefined
          ? data.welcome_message
            ? sanitizePlainText(data.welcome_message)
            : null
          : existing.welcome_message,
        data.feedback_heading !== undefined
          ? data.feedback_heading
            ? sanitizePlainText(data.feedback_heading)
            : null
          : existing.feedback_heading,
        isSuperAdmin && data.allow_business_prompt_edit !== undefined
          ? data.allow_business_prompt_edit
          : Boolean(existing.allow_business_prompt_edit),
        isSuperAdmin && data.status ? data.status : existing.status,
        now,
        businessId,
      ],
    );

    // Keep device redirect URLs in sync if slug changed
    if (nextSlug !== existing.business_slug) {
      const baseUrl = resolvePublicBaseUrl(req);
      const devices = await db.query<{ device_id: string; device_type: string; device_code: string }>(
        `SELECT device_id, device_type, device_code FROM qr_nfc_devices WHERE business_id = $1`,
        [businessId],
      );
      for (const dev of devices) {
        await db.execute(
          `UPDATE qr_nfc_devices SET redirect_url = $1, updated_at = $2 WHERE device_id = $3`,
          [
            `${baseUrl}/${nextSlug}?source=${dev.device_type.toLowerCase()}&device=${dev.device_code}`,
            now,
            dev.device_id,
          ],
        );
      }
    }

    // If business description changed, refresh uncopied AI comment pool (never touching copied history)
    if (data.description !== undefined && data.description !== existing.description) {
      await db.execute(
        `DELETE FROM ai_comments WHERE business_id = $1 AND status = 'AVAILABLE'`,
        [businessId],
      );
    }

    await logAudit({
      userId: req.user!.userId,
      businessId,
      action: 'BUSINESS_UPDATED',
      details: { slug: nextSlug },
      ipAddress: req.ip,
    });

    const updated = await db.queryOne(`SELECT * FROM businesses WHERE business_id = $1`, [businessId]);
    res.json({ business: updated });
  },
);

// Upload business logo
router.post(
  '/:id/logo',
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  upload.single('logo'),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Logo image file is required' });
      return;
    }

    const db = getDb();
    const logoUrl = `/uploads/${req.file.filename}`;
    await db.execute(`UPDATE businesses SET logo_url = $1, updated_at = $2 WHERE business_id = $3`, [
      logoUrl,
      new Date().toISOString(),
      req.params.id,
    ]);

    await logAudit({
      userId: req.user!.userId,
      businessId: req.params.id,
      action: 'BUSINESS_LOGO_UPDATED',
      details: { logoUrl },
      ipAddress: req.ip,
    });

    res.json({ logo_url: logoUrl });
  },
);

// Delete or deactivate business (Super Admin only)
router.delete('/:id', requireRoles('SUPER_ADMIN'), async (req, res) => {
  const businessId = req.params.id;
  const mode = req.query.mode === 'deactivate' ? 'deactivate' : 'delete';
  const db = getDb();

  const existing = await db.queryOne<{ business_name: string }>(
    `SELECT business_name FROM businesses WHERE business_id = $1`,
    [businessId],
  );
  if (!existing) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  if (mode === 'deactivate') {
    await db.execute(`UPDATE businesses SET status = 'INACTIVE', updated_at = $1 WHERE business_id = $2`, [
      new Date().toISOString(),
      businessId,
    ]);

    await logAudit({
      userId: req.user!.userId,
      businessId,
      action: 'BUSINESS_DEACTIVATED',
      details: { businessName: existing.business_name },
      ipAddress: req.ip,
    });
    res.json({ message: 'Business deactivated' });
    return;
  }

  await db.execute(`DELETE FROM businesses WHERE business_id = $1`, [businessId]);
  await logAudit({
    userId: req.user!.userId,
    action: 'BUSINESS_DELETED',
    details: { deletedBusinessId: businessId, businessName: existing.business_name },
    ipAddress: req.ip,
  });
  res.json({ message: 'Business deleted permanently' });
});

// Get AI config (NEVER returns encrypted_api_key or plaintext key!)
router.get(
  '/:id/ai-config',
  requireBusinessAccess({ paramName: 'id', allowStaff: true }),
  async (req, res) => {
    const db = getDb();
    const config = await db.queryOne<{
      configuration_id: string;
      business_id: string;
      provider: string;
      api_id: string | null;
      api_endpoint: string | null;
      encrypted_api_key: string | null;
      api_key_hint: string | null;
      model_name: string;
      system_prompt: string;
      business_prompt: string;
      temperature: number;
      max_tokens: number;
      language: string;
      is_active: number | boolean;
      updated_at: string;
    }>(`SELECT * FROM ai_configurations WHERE business_id = $1`, [req.params.id]);

    const biz = await db.queryOne<{ allow_business_prompt_edit: number | boolean }>(
      `SELECT allow_business_prompt_edit FROM businesses WHERE business_id = $1`,
      [req.params.id],
    );

    if (!config) {
      res.status(404).json({ error: 'AI configuration not found for this business' });
      return;
    }

    res.json({
      ai_config: {
        configuration_id: config.configuration_id,
        business_id: config.business_id,
        provider: config.provider,
        api_id: config.api_id || '',
        api_endpoint: config.api_endpoint || '',
        has_api_key: Boolean(config.encrypted_api_key),
        api_key_hint: config.api_key_hint || '',
        model_name: config.model_name,
        system_prompt: config.system_prompt,
        business_prompt: config.business_prompt,
        temperature: Number(config.temperature),
        max_tokens: Number(config.max_tokens),
        language: config.language,
        is_active: Boolean(config.is_active),
        updated_at: config.updated_at,
        allow_business_prompt_edit: biz ? Boolean(biz.allow_business_prompt_edit) : false,
      },
    });
  },
);

async function upsertAIConfigHandler(req: any, res: any) {
  const businessId = req.params.id;
  const db = getDb();
  const user = req.user!;

  const biz = await db.queryOne<{ business_id: string; allow_business_prompt_edit: number | boolean }>(
    `SELECT business_id, allow_business_prompt_edit FROM businesses WHERE business_id = $1`,
    [businessId],
  );
  if (!biz) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  const existing = await db.queryOne<{
    configuration_id: string;
    provider: string;
    api_endpoint: string | null;
    encrypted_api_key: string | null;
    api_key_hint: string | null;
    model_name: string;
    system_prompt: string;
    business_prompt: string;
    temperature: number;
    max_tokens: number;
    language: string;
    is_active: number | boolean;
  }>(`SELECT * FROM ai_configurations WHERE business_id = $1`, [businessId]);

  // B2C/B2B Owners can only update business_prompt and language (and only if permitted by Super Admin)
  if (user.role === 'B2C_OWNER' || user.role === 'B2B_OWNER') {
    if (!Boolean(biz.allow_business_prompt_edit)) {
      res.status(403).json({
        error: 'Super Admin has locked AI prompt editing for this business.',
      });
      return;
    }

    const nextPrompt =
      typeof req.body.business_prompt === 'string' && req.body.business_prompt.trim().length >= 10
        ? sanitizePlainText(req.body.business_prompt)
        : existing?.business_prompt;
    const nextLang =
      typeof req.body.language === 'string' && req.body.language.trim().length >= 2
        ? sanitizePlainText(req.body.language)
        : existing?.language || 'English';

    if (!nextPrompt) {
      res.status(400).json({ error: 'Business prompt must be at least 10 characters' });
      return;
    }

    const now = new Date().toISOString();
    await db.execute(
      `UPDATE ai_configurations SET business_prompt = $1, language = $2, updated_at = $3 WHERE business_id = $4`,
      [nextPrompt, nextLang, now, businessId],
    );
    await db.execute(
      `DELETE FROM ai_comments WHERE business_id = $1 AND status = 'AVAILABLE'`,
      [businessId],
    );

    await logAudit({
      userId: user.userId,
      businessId,
      action: 'AI_PROMPT_UPDATED_BY_BUSINESS',
      ipAddress: req.ip,
    });

    res.json({ message: 'Business AI prompt updated successfully' });
    return;
  }

  // Super Admin full AI configuration update
  const parsed = aiConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI configuration' });
    return;
  }

  const d = parsed.data;
  if (d.api_endpoint && !isValidHttpUrl(d.api_endpoint)) {
    res.status(400).json({ error: 'API Endpoint must be a valid HTTP/HTTPS URL' });
    return;
  }

  let encryptedKey = existing?.encrypted_api_key ?? null;
  let keyHint = existing?.api_key_hint ?? null;

  if (d.clear_api_key) {
    encryptedKey = null;
    keyHint = null;
  } else if (d.api_key && d.api_key.trim().length > 0) {
    encryptedKey = encryptSecret(d.api_key.trim());
    keyHint = maskApiKey(d.api_key.trim());
  }

  const now = new Date().toISOString();
  const nextApiId = d.api_id !== undefined ? (d.api_id ? sanitizePlainText(d.api_id) : null) : (existing as any)?.api_id ?? null;

  if (existing) {
    await db.execute(
      `UPDATE ai_configurations SET
        provider = $1,
        api_id = $2,
        api_endpoint = $3,
        encrypted_api_key = $4,
        api_key_hint = $5,
        model_name = $6,
        system_prompt = $7,
        business_prompt = $8,
        temperature = $9,
        max_tokens = $10,
        language = $11,
        is_active = $12,
        updated_at = $13
      WHERE business_id = $14`,
      [
        d.provider,
        nextApiId,
        d.api_endpoint?.trim() || '',
        encryptedKey,
        keyHint,
        sanitizePlainText(d.model_name),
        d.system_prompt.trim(),
        d.business_prompt.trim(),
        d.temperature,
        d.max_tokens,
        sanitizePlainText(d.language),
        d.is_active,
        now,
        businessId,
      ],
    );
  } else {
    await db.execute(
      `INSERT INTO ai_configurations (
        configuration_id, business_id, provider, api_id, api_endpoint, encrypted_api_key, api_key_hint,
        model_name, system_prompt, business_prompt, temperature, max_tokens, language, is_active, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        crypto.randomUUID(),
        businessId,
        d.provider,
        nextApiId,
        d.api_endpoint?.trim() || '',
        encryptedKey,
        keyHint,
        sanitizePlainText(d.model_name),
        d.system_prompt.trim(),
        d.business_prompt.trim(),
        d.temperature,
        d.max_tokens,
        sanitizePlainText(d.language),
        d.is_active,
        now,
      ],
    );
  }

  // Refresh uncopied pool on config update
  await db.execute(
    `DELETE FROM ai_comments WHERE business_id = $1 AND status = 'AVAILABLE'`,
    [businessId],
  );

  await logAudit({
    userId: user.userId,
    businessId,
    action: 'AI_CONFIG_UPDATED',
    details: { provider: d.provider, model: d.model_name, isActive: d.is_active },
    ipAddress: req.ip,
  });

  res.json({
    message: 'AI configuration saved securely',
    has_api_key: Boolean(encryptedKey),
    api_key_hint: keyHint || '',
  });
}

router.post(
  '/:id/ai-config',
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  upsertAIConfigHandler,
);
router.put(
  '/:id/ai-config',
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  upsertAIConfigHandler,
);

// Admin preview/test AI generation
router.post(
  '/:id/ai-config/test',
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  async (req, res) => {
    const sampleExperience =
      typeof req.body.experience === 'string' && req.body.experience.trim().length >= 5
        ? sanitizePlainText(req.body.experience)
        : 'The staff was welcoming, everything was clean, and service was prompt.';

    const db = getDb();
    const business = await db.queryOne<{
      business_name: string;
      category: string | null;
      description: string | null;
    }>(`SELECT business_name, category, description FROM businesses WHERE business_id = $1`, [
      req.params.id,
    ]);

    const config = await db.queryOne<any>(`SELECT * FROM ai_configurations WHERE business_id = $1`, [
      req.params.id,
    ]);

    if (!business || !config) {
      res.status(404).json({ error: 'Business or AI configuration not found' });
      return;
    }

    try {
      const result =
        typeof req.body.experience === 'string' && req.body.experience.trim().length >= 5
          ? await generateThreeReviews(business, config, sanitizePlainText(req.body.experience), req.body.language)
          : await generateCommentsFromBusinessDescription(business, config, req.body.language);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI provider test call failed',
      });
    }
  },
);

// Review generation history for a business
router.get(
  '/:id/review-history',
  requireBusinessAccess({ paramName: 'id', allowStaff: true }),
  async (req, res) => {
    const db = getDb();
    const history = await db.query(
      `SELECT generation_id, customer_experience, generated_option_1, generated_option_2, generated_option_3,
              selected_option, edited_review_text, language, provider_used, created_at
       FROM review_generations
       WHERE business_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.params.id],
    );
    res.json({ history });
  },
);

// Permanent history of all copied comments for a business (never shown to customers again)
router.get(
  '/:id/copied-history',
  requireBusinessAccess({ paramName: 'id', allowStaff: true }),
  async (req, res) => {
    const db = getDb();
    const copiedHistory = await db.query(
      `SELECT history_id, comment_id, style_label, original_comment, copied_comment,
              language, provider_used, session_id, device_code, copied_at
       FROM copied_comment_history
       WHERE business_id = $1
       ORDER BY copied_at DESC
       LIMIT 200`,
      [req.params.id],
    );
    res.json({ copied_history: copiedHistory });
  },
);

export default router;
