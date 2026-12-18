import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { getDb } from '../db/index.js';
import { authenticate, requireRoles, type UserRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import {
  resetPasswordSchema,
  sanitizePlainText,
  userCreateSchema,
  userUpdateSchema,
} from '../utils/validation.js';

const router = Router();

const ROLE_TO_ID: Record<UserRole, number> = {
  SUPER_ADMIN: 1,
  B2C_OWNER: 2,
  B2C_STAFF: 3,
  CUSTOMER: 4,
  B2B_OWNER: 5,
  B2B_STAFF: 6,
};

router.use(authenticate, requireRoles('SUPER_ADMIN'));

router.get('/', async (req, res) => {
  const db = getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const users = await db.query<{
    user_id: string;
    full_name: string;
    email: string;
    role_name: UserRole;
    status: string;
    last_login_at: string | null;
    created_at: string;
  }>(
    `SELECT u.user_id, u.full_name, u.email, r.role_name, u.status, u.last_login_at, u.created_at
     FROM users u
     JOIN roles r ON u.role_id = r.role_id
     ORDER BY u.created_at DESC`,
  );

  const assignments = await db.query<{
    user_id: string;
    business_id: string;
    business_name: string;
    business_slug: string;
  }>(
    `SELECT bu.user_id, b.business_id, b.business_name, b.business_slug
     FROM business_users bu
     JOIN businesses b ON bu.business_id = b.business_id`,
  );

  const byUser = new Map<string, Array<{ business_id: string; business_name: string; business_slug: string }>>();
  for (const row of assignments) {
    const list = byUser.get(row.user_id) || [];
    list.push({
      business_id: row.business_id,
      business_name: row.business_name,
      business_slug: row.business_slug,
    });
    byUser.set(row.user_id, list);
  }

  const enriched = users
    .map((u) => ({
      user_id: u.user_id,
      full_name: u.full_name,
      email: u.email,
      role: u.role_name,
      status: u.status,
      last_login_at: u.last_login_at,
      created_at: u.created_at,
      assigned_businesses: byUser.get(u.user_id) || [],
    }))
    .filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (
        search &&
        !u.full_name.toLowerCase().includes(search) &&
        !u.email.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

  res.json({ users: enriched });
});

router.post('/', async (req, res) => {
  const parsed = userCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user data' });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.trim().toLowerCase();
  const existing = await db.queryOne<{ user_id: string }>(
    `SELECT user_id FROM users WHERE LOWER(email) = $1`,
    [email],
  );
  if (existing) {
    res.status(409).json({ error: 'A user with this email already exists' });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const fullName = sanitizePlainText(parsed.data.full_name);
  const status = parsed.data.status || 'ACTIVE';

  await db.execute(
    `INSERT INTO users (user_id, full_name, email, password_hash, role_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [userId, fullName, email, passwordHash, ROLE_TO_ID[parsed.data.role], status, now, now],
  );

  const businessIds = parsed.data.business_ids || [];
  for (const bId of businessIds) {
    const bizExists = await db.queryOne<{ business_id: string }>(
      `SELECT business_id FROM businesses WHERE business_id = $1`,
      [bId],
    );
    if (bizExists) {
      await db.execute(
        `INSERT INTO business_users (id, business_id, user_id, assigned_at) VALUES ($1, $2, $3, $4)`,
        [crypto.randomUUID(), bId, userId, now],
      );
    }
  }

  await logAudit({
    userId: req.user!.userId,
    action: 'USER_CREATED',
    details: { createdUserId: userId, role: parsed.data.role, businessIds },
    ipAddress: req.ip,
  });

  res.status(201).json({
    user: {
      user_id: userId,
      full_name: fullName,
      email,
      role: parsed.data.role,
      status,
      created_at: now,
    },
  });
});

router.put('/:id', async (req, res) => {
  const userId = req.params.id;
  const parsed = userUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
    return;
  }

  const db = getDb();
  const existing = await db.queryOne<{
    user_id: string;
    full_name: string;
    email: string;
    role_id: number;
    status: string;
  }>(`SELECT user_id, full_name, email, role_id, status FROM users WHERE user_id = $1`, [userId]);

  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const nextEmail = parsed.data.email ? parsed.data.email.trim().toLowerCase() : existing.email;
  if (nextEmail !== existing.email.toLowerCase()) {
    const emailConflict = await db.queryOne<{ user_id: string }>(
      `SELECT user_id FROM users WHERE LOWER(email) = $1 AND user_id != $2`,
      [nextEmail, userId],
    );
    if (emailConflict) {
      res.status(409).json({ error: 'Another user already uses this email' });
      return;
    }
  }

  const nextName = parsed.data.full_name ? sanitizePlainText(parsed.data.full_name) : existing.full_name;
  const nextRoleId = parsed.data.role ? ROLE_TO_ID[parsed.data.role] : existing.role_id;
  const nextStatus = parsed.data.status ?? existing.status;

  // Protect Super Admin accounts from ever being deactivated or downgraded
  if (existing.role_id === 1) {
    if (nextStatus !== 'ACTIVE') {
      res.status(400).json({ error: 'Super Admin accounts cannot be deactivated' });
      return;
    }
    if (nextRoleId !== 1) {
      res.status(400).json({ error: 'Super Admin role cannot be downgraded' });
      return;
    }
  }

  const now = new Date().toISOString();

  await db.execute(
    `UPDATE users SET full_name = $1, email = $2, role_id = $3, status = $4, updated_at = $5 WHERE user_id = $6`,
    [nextName, nextEmail, nextRoleId, nextStatus, now, userId],
  );

  if (parsed.data.business_ids !== undefined) {
    await db.execute(`DELETE FROM business_users WHERE user_id = $1`, [userId]);
    for (const bId of parsed.data.business_ids) {
      const bizExists = await db.queryOne<{ business_id: string }>(
        `SELECT business_id FROM businesses WHERE business_id = $1`,
        [bId],
      );
      if (bizExists) {
        await db.execute(
          `INSERT INTO business_users (id, business_id, user_id, assigned_at) VALUES ($1, $2, $3, $4)`,
          [crypto.randomUUID(), bId, userId, now],
        );
      }
    }
  }

  await logAudit({
    userId: req.user!.userId,
    action: 'USER_UPDATED',
    details: { targetUserId: userId, status: nextStatus, role: parsed.data.role },
    ipAddress: req.ip,
  });

  res.json({ message: 'User updated successfully' });
});

router.post('/:id/reset-password', async (req, res) => {
  const userId = req.params.id;
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
    return;
  }

  const db = getDb();
  const existing = await db.queryOne<{ user_id: string }>(`SELECT user_id FROM users WHERE user_id = $1`, [userId]);
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const hash = await bcrypt.hash(parsed.data.new_password, 10);
  await db.execute(`UPDATE users SET password_hash = $1, updated_at = $2 WHERE user_id = $3`, [
    hash,
    new Date().toISOString(),
    userId,
  ]);

  await logAudit({
    userId: req.user!.userId,
    action: 'USER_PASSWORD_RESET',
    details: { targetUserId: userId },
    ipAddress: req.ip,
  });

  res.json({ message: 'Password reset successfully' });
});

router.delete('/:id', async (req, res) => {
  const userId = req.params.id;
  if (userId === req.user!.userId) {
    res.status(400).json({ error: 'You cannot delete your own active Super Admin account' });
    return;
  }

  const db = getDb();
  const target = await db.queryOne<{ user_id: string; role_id: number }>(
    `SELECT user_id, role_id FROM users WHERE user_id = $1`,
    [userId],
  );
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (target.role_id === 1) {
    res.status(400).json({ error: 'Super Admin accounts cannot be deleted' });
    return;
  }

  const result = await db.execute(`DELETE FROM users WHERE user_id = $1`, [userId]);
  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  await logAudit({
    userId: req.user!.userId,
    action: 'USER_DELETED',
    details: { deletedUserId: userId },
    ipAddress: req.ip,
  });

  res.json({ message: 'User deleted successfully' });
});

router.get('/:id/activity', async (req, res) => {
  const userId = req.params.id;
  const db = getDb();
  const logs = await db.query<{
    log_id: string;
    business_id: string | null;
    action: string;
    details: string | null;
    ip_address: string | null;
    created_at: string;
  }>(
    `SELECT log_id, business_id, action, details, ip_address, created_at
     FROM audit_logs
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [userId],
  );
  res.json({ activity: logs });
});

export default router;
