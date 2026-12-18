import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/index.js';
import {
  authenticate,
  buildAuthenticatedUser,
  getRefreshSecret,
  signAuthToken,
  signRefreshToken,
  type UserRole,
} from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { resolvePublicBaseUrl } from '../utils/url.js';
import {
  directRegisterSchema,
  forgotPasswordSchema,
  isValidGoogleReviewUrl,
  isValidSlug,
  loginSchema,
  normalizeSlug,
  sanitizePlainText,
} from '../utils/validation.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { ip: false, trustProxy: false },
  keyGenerator: (req) =>
    (req.headers['x-nf-client-connection-ip'] as string) ||
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.ip ||
    'unknown',
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful review-writing assistant. Generate 3 distinct, natural, honest review options (1: Professional, 2: Friendly, 3: Short) grounded in the business description and instructions. Never invent customer purchases or unsupported claims.';

async function fetchAssignedBusinesses(userId: string, role: UserRole, b2bId: string | null, b2cId: string | null) {
  const db = getDb();
  if (role === 'SUPER_ADMIN') {
    return db.query<{
      business_id: string;
      business_name: string;
      business_slug: string;
      status: string;
    }>(`SELECT business_id, business_name, business_slug, status FROM businesses ORDER BY business_name ASC`);
  }
  if (role === 'B2B_OWNER' && b2bId) {
    return db.query<{
      business_id: string;
      business_name: string;
      business_slug: string;
      status: string;
    }>(
      `SELECT b.business_id, b.business_name, b.business_slug, b.status
       FROM businesses b
       JOIN b2c_accounts c ON b.b2c_id = c.b2c_id
       WHERE c.parent_b2b_id = $1
       ORDER BY b.business_name ASC`,
      [b2bId],
    );
  }
  if ((role === 'B2C_OWNER' || role === 'B2C_STAFF') && b2cId) {
    return db.query<{
      business_id: string;
      business_name: string;
      business_slug: string;
      status: string;
    }>(
      `SELECT DISTINCT b.business_id, b.business_name, b.business_slug, b.status
       FROM businesses b
       LEFT JOIN business_users bu ON b.business_id = bu.business_id
       WHERE b.b2c_id = $1 OR bu.user_id = $2
       ORDER BY b.business_name ASC`,
      [b2cId, userId],
    );
  }
  return db.query<{
    business_id: string;
    business_name: string;
    business_slug: string;
    status: string;
  }>(
    `SELECT b.business_id, b.business_name, b.business_slug, b.status
     FROM business_users bu
     JOIN businesses b ON bu.business_id = b.business_id
     WHERE bu.user_id = $1
     ORDER BY b.business_name ASC`,
    [userId],
  );
}

router.post('/login', loginLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials payload' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const db = getDb();

  const user = await db.queryOne<{
    user_id: string;
    password_hash: string;
    status: string;
  }>(
    `SELECT user_id, password_hash, status FROM users WHERE LOWER(email) = $1`,
    [email],
  );

  if (!user) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  if (user.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Your account is deactivated. Contact the administrator.' });
    return;
  }

  const passwordValid = await bcrypt.compare(parsed.data.password, user.password_hash);
  if (!passwordValid) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const now = new Date().toISOString();
  await db.execute(`UPDATE users SET last_login_at = $1 WHERE user_id = $2`, [now, user.user_id]);

  const authUser = await buildAuthenticatedUser(user.user_id);
  if (!authUser) {
    res.status(403).json({ error: 'Account membership is inactive' });
    return;
  }

  const businesses = await fetchAssignedBusinesses(
    authUser.userId,
    authUser.role,
    authUser.b2bId,
    authUser.b2cId,
  );

  const token = signAuthToken(authUser.userId, authUser.role);
  const refreshToken = signRefreshToken(authUser.userId, authUser.role);

  res.cookie('rp_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000,
  });

  await logAudit({
    userId: authUser.userId,
    accountId: authUser.accountId,
    action: 'USER_LOGIN',
    details: { role: authUser.role, accountType: authUser.accountType },
    ipAddress: req.ip,
  });

  res.json({
    token,
    refresh_token: refreshToken,
    user: {
      user_id: authUser.userId,
      full_name: authUser.fullName,
      email: authUser.email,
      role: authUser.role,
      account_id: authUser.accountId,
      account_type: authUser.accountType,
      b2b_id: authUser.b2bId,
      b2c_id: authUser.b2cId,
      assigned_businesses: businesses,
    },
  });
});

// Direct B2C Self-Registration (creates independent B2C account + 1 location + 1 QR + default AI config)
router.post('/register', loginLimiter, async (req, res) => {
  const parsed = directRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const d = parsed.data;
  const email = d.email.trim().toLowerCase();
  const businessName = sanitizePlainText(d.business_name);
  const slug = normalizeSlug(d.business_slug || businessName);

  if (!isValidSlug(slug)) {
    res.status(400).json({ error: 'Invalid or reserved business URL slug' });
    return;
  }
  if (!isValidGoogleReviewUrl(d.google_review_url)) {
    res.status(400).json({ error: 'Please provide a valid Google Review URL' });
    return;
  }

  const db = getDb();
  const emailExists = await db.queryOne<{ user_id: string }>(
    `SELECT user_id FROM users WHERE LOWER(email) = $1`,
    [email],
  );
  if (emailExists) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const slugExists = await db.queryOne<{ business_id: string }>(
    `SELECT business_id FROM businesses WHERE business_slug = $1`,
    [slug],
  );
  if (slugExists) {
    res.status(409).json({ error: `The business URL slug "${slug}" is already taken` });
    return;
  }

  const now = new Date().toISOString();
  const endsAt = new Date(Date.now() + 30 * 86400000).toISOString();
  const passwordHash = await bcrypt.hash(d.password, 10);
  const userId = crypto.randomUUID();
  const accountId = crypto.randomUUID();
  const b2cId = crypto.randomUUID();
  const businessId = crypto.randomUUID();
  const locationId = crypto.randomUUID();
  const baseUrl = resolvePublicBaseUrl(req);
  const qrCode = `QR-${slug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  await db.withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO users (user_id, full_name, email, password_hash, role_id, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,2,'ACTIVE',$5,$6)`,
      [userId, sanitizePlainText(d.full_name), email, passwordHash, now, now],
    );

    await tx.execute(
      `INSERT INTO accounts (account_id, account_type, account_name, account_slug, status, created_at, updated_at)
       VALUES ($1,'B2C',$2,$3,'ACTIVE',$4,$5)`,
      [accountId, businessName, slug, now, now],
    );

    await tx.execute(
      `INSERT INTO account_members (member_id, account_id, user_id, role_id, status, created_at)
       VALUES ($1,$2,$3,2,'ACTIVE',$4)`,
      [crypto.randomUUID(), accountId, userId, now],
    );

    await tx.execute(
      `INSERT INTO b2c_accounts (b2c_id, account_id, ownership_type, parent_b2b_id, billing_mode, status, created_at, updated_at)
       VALUES ($1,$2,'DIRECT',NULL,'INDEPENDENT','ACTIVE',$3,$4)`,
      [b2cId, accountId, now, now],
    );

    await tx.execute(
      `INSERT INTO businesses (
        business_id, b2c_id, business_name, business_slug, description, category, address, email,
        google_review_url, welcome_message, feedback_heading, allow_business_prompt_edit, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,'ACTIVE',$12,$13)`,
      [
        businessId,
        b2cId,
        businessName,
        slug,
        d.description ? sanitizePlainText(d.description) : null,
        d.category ? sanitizePlainText(d.category) : 'Local Business',
        d.address ? sanitizePlainText(d.address) : null,
        email,
        d.google_review_url.trim(),
        `Thank you for visiting ${businessName}! Choose a suggestion below, edit it to match your experience, and post your honest review on Google.`,
        'Share your review',
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO business_users (id, business_id, user_id, assigned_at) VALUES ($1,$2,$3,$4)`,
      [crypto.randomUUID(), businessId, userId, now],
    );

    await tx.execute(
      `INSERT INTO business_locations (
        location_id, b2c_id, business_id, location_name, address, city, state, postal_code, country, google_review_url, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        locationId,
        b2cId,
        businessId,
        d.location_name ? sanitizePlainText(d.location_name) : `${businessName} - Primary Location`,
        d.address ? sanitizePlainText(d.address) : null,
        d.city ? sanitizePlainText(d.city) : null,
        d.state ? sanitizePlainText(d.state) : null,
        d.postal_code ? sanitizePlainText(d.postal_code) : null,
        d.country ? sanitizePlainText(d.country) : null,
        d.google_review_url.trim(),
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO qr_nfc_devices (
        device_id, business_id, location_id, device_type, device_label, device_code, redirect_url, status, scan_count, created_at, updated_at
      ) VALUES ($1,$2,$3,'QR','Primary Business QR Code',$4,$5,'ACTIVE',0,$6,$7)`,
      [
        crypto.randomUUID(),
        businessId,
        locationId,
        qrCode,
        `${baseUrl}/${slug}?source=qr&device=${qrCode}`,
        now,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO ai_configurations (
        configuration_id, business_id, provider_id, provider, model_name, system_prompt, business_prompt,
        temperature, max_tokens, language, is_active, updated_at
      ) VALUES ($1,$2,'prov-local-007','local_ai','reviewpulse-smart-v1',$3,$4,0.7,600,'English',1,$5)`,
      [
        crypto.randomUUID(),
        businessId,
        DEFAULT_SYSTEM_PROMPT,
        `You are an AI review assistant for ${businessName}. Generate natural, honest review suggestions grounded strictly in the business profile.`,
        now,
      ],
    );

    await tx.execute(
      `INSERT INTO account_limits (
        limit_id, account_id, max_b2c_businesses, max_qr_per_b2c, max_locations_per_b2c, max_nfc_per_b2c,
        max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users, updated_at
      ) VALUES ($1,$2,1,1,1,5,500,300000,2500,2,$3)`,
      [crypto.randomUUID(), accountId, now],
    );

    await tx.execute(
      `INSERT INTO subscriptions (
        subscription_id, account_id, plan_id, billing_cycle, status, starts_at, ends_at, created_at, updated_at
      ) VALUES ($1,$2,'plan-b2c-starter','MONTHLY','ACTIVE',$3,$4,$5,$6)`,
      [crypto.randomUUID(), accountId, now, endsAt, now, now],
    );
  });

  const token = signAuthToken(userId, 'B2C_OWNER');
  const refreshToken = signRefreshToken(userId, 'B2C_OWNER');

  res.cookie('rp_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000,
  });

  await logAudit({
    userId,
    accountId,
    businessId,
    action: 'DIRECT_B2C_REGISTERED',
    details: { slug, ownership_type: 'DIRECT' },
    ipAddress: req.ip,
  });

  res.status(201).json({
    token,
    refresh_token: refreshToken,
    user: {
      user_id: userId,
      full_name: sanitizePlainText(d.full_name),
      email,
      role: 'B2C_OWNER',
      account_id: accountId,
      account_type: 'B2C',
      b2b_id: null,
      b2c_id: b2cId,
      assigned_businesses: [
        { business_id: businessId, business_name: businessName, business_slug: slug, status: 'ACTIVE' },
      ],
    },
  });
});

router.post('/refresh', async (req, res) => {
  const refreshToken = typeof req.body?.refresh_token === 'string' ? req.body.refresh_token.trim() : '';
  if (!refreshToken) {
    res.status(400).json({ error: 'Refresh token is required' });
    return;
  }

  try {
    const decoded = jwt.verify(refreshToken, getRefreshSecret()) as { sub: string; type?: string };
    if (decoded.type !== 'refresh') {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }

    const authUser = await buildAuthenticatedUser(decoded.sub);
    if (!authUser) {
      res.status(401).json({ error: 'Account is inactive or unavailable' });
      return;
    }

    const nextAccess = signAuthToken(authUser.userId, authUser.role);
    const nextRefresh = signRefreshToken(authUser.userId, authUser.role);
    res.json({ token: nextAccess, refresh_token: nextRefresh });
  } catch {
    res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
});

router.post('/forgot-password', loginLimiter, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email required' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const db = getDb();
  const user = await db.queryOne<{ user_id: string }>(`SELECT user_id FROM users WHERE LOWER(email) = $1`, [email]);

  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.execute(
      `UPDATE users SET reset_token_hash = $1, reset_token_expires_at = $2 WHERE user_id = $3`,
      [tokenHash, expiresAt, user.user_id],
    );
    await logAudit({
      userId: user.user_id,
      action: 'PASSWORD_RESET_REQUESTED',
      ipAddress: req.ip,
    });
  }

  // Always return neutral confirmation to prevent email enumeration
  res.json({
    message: 'If an account matches that email, password reset instructions have been initiated.',
  });
});

router.post('/logout', authenticate, async (req, res) => {
  await logAudit({
    userId: req.user?.userId,
    accountId: req.user?.accountId,
    action: 'USER_LOGOUT',
    ipAddress: req.ip,
  });

  res.clearCookie('rp_token');
  res.json({ message: 'Logged out successfully' });
});

router.get('/me', authenticate, async (req, res) => {
  const user = req.user!;
  const businesses = await fetchAssignedBusinesses(
    user.userId,
    user.role,
    user.b2bId,
    user.b2cId,
  );

  res.json({
    user: {
      user_id: user.userId,
      full_name: user.fullName,
      email: user.email,
      role: user.role,
      account_id: user.accountId,
      account_type: user.accountType,
      b2b_id: user.b2bId,
      b2c_id: user.b2cId,
      assigned_businesses: businesses,
    },
  });
});

export default router;
