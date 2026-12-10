import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import { authenticate, signAuthToken, type UserRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { loginSchema } from '../utils/validation.js';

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
  message: { error: 'Too many login attempts. Please try again later.' },
});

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
    full_name: string;
    email: string;
    password_hash: string;
    role_name: UserRole;
    status: string;
  }>(
    `SELECT u.user_id, u.full_name, u.email, u.password_hash, r.role_name, u.status
     FROM users u
     JOIN roles r ON u.role_id = r.role_id
     WHERE LOWER(u.email) = $1`,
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

  const businesses = await db.query<{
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
    [user.user_id],
  );

  const token = signAuthToken(user.user_id, user.role_name);

  res.cookie('rp_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 60 * 60 * 1000,
  });

  await logAudit({
    userId: user.user_id,
    action: 'USER_LOGIN',
    details: { role: user.role_name },
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: {
      user_id: user.user_id,
      full_name: user.full_name,
      email: user.email,
      role: user.role_name,
      assigned_businesses: businesses,
    },
  });
});

router.post('/logout', authenticate, async (req, res) => {
  await logAudit({
    userId: req.user?.userId,
    action: 'USER_LOGOUT',
    ipAddress: req.ip,
  });

  res.clearCookie('rp_token');
  res.json({ message: 'Logged out successfully' });
});

router.get('/me', authenticate, async (req, res) => {
  const db = getDb();
  const user = req.user!;

  const businesses =
    user.role === 'SUPER_ADMIN'
      ? await db.query<{
          business_id: string;
          business_name: string;
          business_slug: string;
          status: string;
        }>(`SELECT business_id, business_name, business_slug, status FROM businesses ORDER BY business_name ASC`)
      : await db.query<{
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
          [user.userId],
        );

  res.json({
    user: {
      user_id: user.userId,
      full_name: user.fullName,
      email: user.email,
      role: user.role,
      assigned_businesses: businesses,
    },
  });
});

export default router;
