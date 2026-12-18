import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/index.js';

export type AccountType = 'SUPER_ADMIN' | 'B2B' | 'B2C';
export type UserRole =
  | 'SUPER_ADMIN'
  | 'B2B_OWNER'
  | 'B2B_STAFF'
  | 'B2C_OWNER'
  | 'B2C_STAFF'
  | 'CUSTOMER';

export interface AuthenticatedUser {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  accountId: string | null;
  accountType: AccountType | null;
  b2bId: string | null;
  b2cId: string | null;
  assignedBusinessIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function normalizeRole(rawRole: string): UserRole {
  if (rawRole === 'BUSINESS_ADMIN') return 'B2C_OWNER';
  if (rawRole === 'BUSINESS_STAFF') return 'B2C_STAFF';
  return rawRole as UserRole;
}

export function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'dev-super-secret-jwt-key-change-in-production-32chars';
}

export function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET || `${getJwtSecret()}-refresh`;
}

export function signAuthToken(userId: string, role: UserRole): string {
  return jwt.sign({ sub: userId, role, type: 'access' }, getJwtSecret(), { expiresIn: '12h' });
}

export function signRefreshToken(userId: string, role: UserRole): string {
  return jwt.sign({ sub: userId, role, type: 'refresh' }, getRefreshSecret(), { expiresIn: '7d' });
}

interface JwtPayload {
  sub: string;
  role: string;
  type?: string;
}

export async function buildAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null> {
  const db = getDb();

  const userRow = await db.queryOne<{
    user_id: string;
    full_name: string;
    email: string;
    role_name: string;
    status: string;
  }>(
    `SELECT u.user_id, u.full_name, u.email, r.role_name, u.status
     FROM users u
     JOIN roles r ON u.role_id = r.role_id
     WHERE u.user_id = $1`,
    [userId],
  );

  if (!userRow || userRow.status !== 'ACTIVE') {
    return null;
  }

  const role = normalizeRole(userRow.role_name);

  const membership = await db.queryOne<{
    account_id: string;
    account_type: AccountType;
    account_status: string;
  }>(
    `SELECT a.account_id, a.account_type, a.status as account_status
     FROM account_members am
     JOIN accounts a ON am.account_id = a.account_id
     WHERE am.user_id = $1 AND am.status = 'ACTIVE'
     ORDER BY am.created_at ASC
     LIMIT 1`,
    [userId],
  );

  let b2bId: string | null = null;
  let b2cId: string | null = null;

  if (membership) {
    if (membership.account_type === 'B2B') {
      const b2bRow = await db.queryOne<{ b2b_id: string }>(
        `SELECT b2b_id FROM b2b_accounts WHERE account_id = $1`,
        [membership.account_id],
      );
      b2bId = b2bRow?.b2b_id ?? null;
    } else if (membership.account_type === 'B2C') {
      const b2cRow = await db.queryOne<{ b2c_id: string }>(
        `SELECT b2c_id FROM b2c_accounts WHERE account_id = $1`,
        [membership.account_id],
      );
      b2cId = b2cRow?.b2c_id ?? null;
    }
  }

  let assignedBusinessIds: string[] = [];
  if (role === 'B2B_OWNER' && b2bId) {
    const b2bBusinesses = await db.query<{ business_id: string }>(
      `SELECT b.business_id
       FROM businesses b
       JOIN b2c_accounts c ON b.b2c_id = c.b2c_id
       WHERE c.parent_b2b_id = $1`,
      [b2bId],
    );
    assignedBusinessIds = b2bBusinesses.map((b) => b.business_id);
  } else {
    const directAssignments = await db.query<{ business_id: string }>(
      `SELECT business_id FROM business_users WHERE user_id = $1`,
      [userId],
    );
    const set = new Set(directAssignments.map((a) => a.business_id));
    if (b2cId && (role === 'B2C_OWNER' || role === 'B2C_STAFF')) {
      const ownBiz = await db.queryOne<{ business_id: string }>(
        `SELECT business_id FROM businesses WHERE b2c_id = $1`,
        [b2cId],
      );
      if (ownBiz) set.add(ownBiz.business_id);
    }
    assignedBusinessIds = Array.from(set);
  }

  return {
    userId: userRow.user_id,
    fullName: userRow.full_name,
    email: userRow.email,
    role,
    accountId: membership?.account_id ?? null,
    accountType: membership?.account_type ?? (role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : null),
    b2bId,
    b2cId,
    assignedBusinessIds,
  };
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookieToken = (req.cookies?.rp_token as string | undefined) || null;
    const token = bearerToken || cookieToken;

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload;
    const user = await buildAuthenticatedUser(decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'Invalid or deactivated account' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

/**
 * Enforces B2B-level isolation:
 * - SUPER_ADMIN can access any B2B account.
 * - B2B_OWNER / B2B_STAFF can access only their own B2B account.
 */
export function requireB2BAccess(options: { allowStaff?: boolean; paramName?: string } = {}) {
  const allowStaff = options.allowStaff ?? true;
  const paramName = options.paramName;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role === 'SUPER_ADMIN') {
      next();
      return;
    }
    if (req.user.role !== 'B2B_OWNER' && req.user.role !== 'B2B_STAFF') {
      res.status(403).json({ error: 'B2B account permissions required' });
      return;
    }
    if (req.user.role === 'B2B_STAFF' && !allowStaff) {
      res.status(403).json({ error: 'B2B staff cannot perform this action' });
      return;
    }
    if (!req.user.b2bId) {
      res.status(403).json({ error: 'No active B2B account membership found' });
      return;
    }
    if (paramName && req.params[paramName] && req.params[paramName] !== req.user.b2bId) {
      res.status(403).json({ error: 'Access denied: cross-B2B access is forbidden' });
      return;
    }
    next();
  };
}

/**
 * Enforces multi-tenant isolation across SUPER_ADMIN -> B2B -> B2C:
 * - SUPER_ADMIN has access to all businesses.
 * - B2B_OWNER has access to all B2C businesses owned by their parent_b2b_id.
 * - B2B_STAFF has read access to assigned B2C businesses within their B2B.
 * - B2C_OWNER / B2C_STAFF only have access to their assigned business.
 * - CUSTOMER has no access to internal business management endpoints.
 */
export function requireBusinessAccess(options: { paramName?: string; allowStaff?: boolean } = {}) {
  const paramName = options.paramName ?? 'id';
  const allowStaff = options.allowStaff ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (req.user.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    if (req.user.role === 'CUSTOMER') {
      res.status(403).json({ error: 'Customers cannot access business management resources' });
      return;
    }

    if ((req.user.role === 'B2C_STAFF' || req.user.role === 'B2B_STAFF') && !allowStaff) {
      res.status(403).json({ error: 'Staff role does not have permission for this action' });
      return;
    }

    const businessId = req.params[paramName] as string | undefined;
    if (!businessId || !req.user.assignedBusinessIds.includes(businessId)) {
      res.status(403).json({ error: 'Access denied: you are not assigned to this business' });
      return;
    }

    next();
  };
}
