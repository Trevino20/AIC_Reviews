import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/index.js';

export type UserRole = 'SUPER_ADMIN' | 'BUSINESS_ADMIN' | 'BUSINESS_STAFF' | 'CUSTOMER';

export interface AuthenticatedUser {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  assignedBusinessIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'dev-super-secret-jwt-key-change-in-production-32chars';
}

export function signAuthToken(userId: string, role: UserRole): string {
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn: '12h' });
}

interface JwtPayload {
  sub: string;
  role: UserRole;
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
    const db = getDb();

    const userRow = await db.queryOne<{
      user_id: string;
      full_name: string;
      email: string;
      role_name: UserRole;
      status: string;
    }>(
      `SELECT u.user_id, u.full_name, u.email, r.role_name, u.status
       FROM users u
       JOIN roles r ON u.role_id = r.role_id
       WHERE u.user_id = $1`,
      [decoded.sub],
    );

    if (!userRow || userRow.status !== 'ACTIVE') {
      res.status(401).json({ error: 'Invalid or deactivated account' });
      return;
    }

    const assignments = await db.query<{ business_id: string }>(
      `SELECT business_id FROM business_users WHERE user_id = $1`,
      [userRow.user_id],
    );

    req.user = {
      userId: userRow.user_id,
      fullName: userRow.full_name,
      email: userRow.email,
      role: userRow.role_name,
      assignedBusinessIds: assignments.map((a) => a.business_id),
    };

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
 * Enforces multi-tenant isolation:
 * - SUPER_ADMIN has access to all businesses.
 * - BUSINESS_ADMIN (and optionally BUSINESS_STAFF) only have access to assigned businesses.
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

    if (req.user.role === 'BUSINESS_STAFF' && !allowStaff) {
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
