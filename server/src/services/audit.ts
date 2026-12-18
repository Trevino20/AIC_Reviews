import crypto from 'node:crypto';
import { getDb } from '../db/index.js';

export interface AuditEntry {
  userId?: string | null;
  accountId?: string | null;
  businessId?: string | null;
  action: string;
  details?: string | Record<string, unknown>;
  ipAddress?: string | null;
}

export async function logAudit(entry: AuditEntry): Promise<void> {
  try {
    const db = getDb();
    const detailsText =
      typeof entry.details === 'string'
        ? entry.details
        : entry.details
          ? JSON.stringify(entry.details)
          : null;

    await db.execute(
      `INSERT INTO audit_logs (log_id, user_id, account_id, business_id, action, details, ip_address, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        crypto.randomUUID(),
        entry.userId ?? null,
        entry.accountId ?? null,
        entry.businessId ?? null,
        entry.action,
        detailsText,
        entry.ipAddress ?? null,
        new Date().toISOString(),
      ],
    );
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}
