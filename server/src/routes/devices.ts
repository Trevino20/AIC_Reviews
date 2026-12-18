import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { getDb } from '../db/index.js';
import { authenticate, requireBusinessAccess } from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { resolvePublicBaseUrl } from '../utils/url.js';
import { deviceCreateSchema, sanitizePlainText } from '../utils/validation.js';

const router = Router();

function buildDeviceRedirectUrl(slug: string, type: 'QR' | 'NFC', code: string, req?: any): string {
  const baseUrl = resolvePublicBaseUrl(req);
  return `${baseUrl}/${slug}?source=${type.toLowerCase()}&device=${code}`;
}

// List QR & NFC devices for a business
router.get(
  '/businesses/:id/devices',
  authenticate,
  requireBusinessAccess({ paramName: 'id', allowStaff: true }),
  async (req, res) => {
    const db = getDb();
    const biz = await db.queryOne<{ business_slug: string }>(
      `SELECT business_slug FROM businesses WHERE business_id = $1`,
      [req.params.id],
    );

    const devices = await db.query<{
      device_id: string;
      business_id: string;
      device_type: 'QR' | 'NFC';
      device_label: string;
      device_code: string;
      redirect_url: string;
      status: 'ACTIVE' | 'INACTIVE';
      scan_count: number;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT * FROM qr_nfc_devices WHERE business_id = $1 ORDER BY created_at DESC`,
      [req.params.id],
    );

    const enriched = await Promise.all(
      devices.map(async (d) => {
        const liveUrl = biz
          ? buildDeviceRedirectUrl(biz.business_slug, d.device_type, d.device_code, req)
          : d.redirect_url;

        if (liveUrl !== d.redirect_url) {
          await db.execute(
            `UPDATE qr_nfc_devices SET redirect_url = $1, updated_at = $2 WHERE device_id = $3`,
            [liveUrl, new Date().toISOString(), d.device_id],
          );
        }

        const qrDataUrl =
          d.device_type === 'QR'
            ? await QRCode.toDataURL(liveUrl, {
                width: 400,
                margin: 2,
                color: { dark: '#0f172a', light: '#ffffff' },
              })
            : null;
        return { ...d, redirect_url: liveUrl, qr_data_url: qrDataUrl };
      }),
    );

    res.json({ devices: enriched });
  },
);

// Create a new QR or NFC device for a business
router.post(
  '/businesses/:id/qr',
  authenticate,
  requireBusinessAccess({ paramName: 'id', allowStaff: false }),
  async (req, res) => {
    const parsed = deviceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid device data' });
      return;
    }

    const db = getDb();
    const business = await db.queryOne<{ business_id: string; business_slug: string; b2c_id: string | null }>(
      `SELECT business_id, business_slug, b2c_id FROM businesses WHERE business_id = $1`,
      [req.params.id],
    );
    if (!business) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }

    const prefix = parsed.data.device_type;

    const location = await db.queryOne<{ location_id: string }>(
      `SELECT location_id FROM business_locations WHERE business_id = $1`,
      [business.business_id],
    );

    const deviceId = crypto.randomUUID();
    const slugPart = business.business_slug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
    const code = `${prefix}-${slugPart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const redirectUrl = buildDeviceRedirectUrl(business.business_slug, prefix, code, req);
    const now = new Date().toISOString();

    try {
      await db.withTransaction(async (tx) => {
        if (prefix === 'QR') {
          const existingQr = await tx.queryOne<{ device_id: string }>(
            `SELECT device_id FROM qr_nfc_devices WHERE business_id = $1 AND device_type = 'QR'`,
            [business.business_id],
          );
          if (existingQr) {
            throw Object.assign(
              new Error('Every B2C business is limited to exactly ONE QR code. Use regenerate to rotate your existing QR code.'),
              { statusCode: 409 },
            );
          }
        } else {
          // Enforce NFC quota from owning account (parent B2B if B2B_MANAGED, otherwise B2C's own account)
          let quotaAccountId: string | null = null;
          if (business.b2c_id) {
            const b2c = await tx.queryOne<{
              account_id: string;
              ownership_type: string;
              parent_b2b_id: string | null;
            }>(`SELECT account_id, ownership_type, parent_b2b_id FROM b2c_accounts WHERE b2c_id = $1`, [
              business.b2c_id,
            ]);
            if (b2c?.ownership_type === 'B2B_MANAGED' && b2c.parent_b2b_id) {
              const parentB2b = await tx.queryOne<{ account_id: string }>(
                `SELECT account_id FROM b2b_accounts WHERE b2b_id = $1`,
                [b2c.parent_b2b_id],
              );
              quotaAccountId = parentB2b?.account_id ?? null;
            } else {
              quotaAccountId = b2c?.account_id ?? null;
            }
          }

          if (quotaAccountId) {
            const limits = await tx.queryOne<{ max_nfc_per_b2c: number }>(
              `SELECT max_nfc_per_b2c FROM account_limits WHERE account_id = $1`,
              [quotaAccountId],
            );
            const nfcCountRow = await tx.queryOne<{ cnt: number | string }>(
              `SELECT COUNT(*) as cnt FROM qr_nfc_devices WHERE business_id = $1 AND device_type = 'NFC'`,
              [business.business_id],
            );
            const currentNfc = Number(nfcCountRow?.cnt ?? 0);
            if (limits && currentNfc >= Number(limits.max_nfc_per_b2c)) {
              throw Object.assign(
                new Error(
                  `NFC tag limit reached (${currentNfc}/${limits.max_nfc_per_b2c}). Contact your administrator to increase the limit.`,
                ),
                { statusCode: 403 },
              );
            }
          }
        }

        await tx.execute(
          `INSERT INTO qr_nfc_devices (
            device_id, business_id, location_id, device_type, device_label, device_code, redirect_url, status, scan_count, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            deviceId,
            business.business_id,
            location?.location_id ?? null,
            prefix,
            sanitizePlainText(parsed.data.device_label),
            code,
            redirectUrl,
            'ACTIVE',
            0,
            now,
            now,
          ],
        );
      });
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
      res.status(status).json({ error: err?.message || 'Failed to create device' });
      return;
    }

    const qrDataUrl =
      prefix === 'QR'
        ? await QRCode.toDataURL(redirectUrl, {
            width: 512,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' },
          })
        : null;

    await logAudit({
      userId: req.user!.userId,
      businessId: business.business_id,
      action: `${prefix}_DEVICE_CREATED`,
      details: { deviceCode: code, label: parsed.data.device_label },
      ipAddress: req.ip,
    });

    res.status(201).json({
      device: {
        device_id: deviceId,
        business_id: business.business_id,
        device_type: prefix,
        device_label: sanitizePlainText(parsed.data.device_label),
        device_code: code,
        redirect_url: redirectUrl,
        status: 'ACTIVE',
        scan_count: 0,
        created_at: now,
        qr_data_url: qrDataUrl,
      },
    });
  },
);

async function getAuthorizedDevice(deviceId: string, req: any, res: any) {
  const db = getDb();
  const device = await db.queryOne<{
    device_id: string;
    business_id: string;
    device_type: 'QR' | 'NFC';
    device_label: string;
    device_code: string;
    redirect_url: string;
    status: 'ACTIVE' | 'INACTIVE';
  }>(`SELECT * FROM qr_nfc_devices WHERE device_id = $1`, [deviceId]);

  if (!device) {
    res.status(404).json({ error: 'Device not found' });
    return null;
  }

  if (
    req.user!.role !== 'SUPER_ADMIN' &&
    !req.user!.assignedBusinessIds.includes(device.business_id)
  ) {
    res.status(403).json({ error: 'Access denied for this business device' });
    return null;
  }

  return device;
}

// Download QR code as PNG or SVG
router.get('/devices/:deviceId/download', authenticate, async (req, res) => {
  const device = await getAuthorizedDevice(req.params.deviceId, req, res);
  if (!device) return;

  const db = getDb();
  const biz = await db.queryOne<{ business_slug: string }>(
    `SELECT business_slug FROM businesses WHERE business_id = $1`,
    [device.business_id],
  );
  const targetUrl = biz
    ? buildDeviceRedirectUrl(biz.business_slug, device.device_type, device.device_code, req)
    : device.redirect_url;

  const format = req.query.format === 'svg' ? 'svg' : 'png';
  if (format === 'svg') {
    const svg = await QRCode.toString(targetUrl, {
      type: 'svg',
      width: 600,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `attachment; filename="${device.device_code}.svg"`);
    res.send(svg);
    return;
  }

  const pngBuffer = await QRCode.toBuffer(targetUrl, {
    type: 'png',
    width: 800,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="${device.device_code}.png"`);
  res.send(pngBuffer);
});

// Activate or deactivate a QR/NFC device
router.patch('/devices/:deviceId/status', authenticate, async (req, res) => {
  if (req.user!.role === 'B2C_STAFF' || req.user!.role === 'B2B_STAFF' || req.user!.role === 'CUSTOMER') {
    res.status(403).json({ error: 'Insufficient permissions' });
    return;
  }

  const device = await getAuthorizedDevice(req.params.deviceId, req, res);
  if (!device) return;

  const nextStatus = req.body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
  const db = getDb();
  await db.execute(`UPDATE qr_nfc_devices SET status = $1, updated_at = $2 WHERE device_id = $3`, [
    nextStatus,
    new Date().toISOString(),
    device.device_id,
  ]);

  await logAudit({
    userId: req.user!.userId,
    businessId: device.business_id,
    action: 'DEVICE_STATUS_CHANGED',
    details: { deviceId: device.device_id, status: nextStatus },
    ipAddress: req.ip,
  });

  res.json({ message: `Device ${nextStatus.toLowerCase()}`, status: nextStatus });
});

// Regenerate QR/NFC device code and redirect URL
router.post('/devices/:deviceId/regenerate', authenticate, async (req, res) => {
  if (req.user!.role === 'B2C_STAFF' || req.user!.role === 'B2B_STAFF' || req.user!.role === 'CUSTOMER') {
    res.status(403).json({ error: 'Insufficient permissions' });
    return;
  }

  const device = await getAuthorizedDevice(req.params.deviceId, req, res);
  if (!device) return;

  const db = getDb();
  const biz = await db.queryOne<{ business_slug: string }>(
    `SELECT business_slug FROM businesses WHERE business_id = $1`,
    [device.business_id],
  );
  if (!biz) {
    res.status(404).json({ error: 'Business not found' });
    return;
  }

  const slugPart = biz.business_slug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  const nextCode = `${device.device_type}-${slugPart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const nextUrl = buildDeviceRedirectUrl(biz.business_slug, device.device_type, nextCode, req);
  const now = new Date().toISOString();

  await db.execute(
    `UPDATE qr_nfc_devices SET device_code = $1, redirect_url = $2, updated_at = $3 WHERE device_id = $4`,
    [nextCode, nextUrl, now, device.device_id],
  );

  const qrDataUrl =
    device.device_type === 'QR'
      ? await QRCode.toDataURL(nextUrl, {
          width: 400,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        })
      : null;

  await logAudit({
    userId: req.user!.userId,
    businessId: device.business_id,
    action: 'DEVICE_REGENERATED',
    details: { deviceId: device.device_id, newCode: nextCode },
    ipAddress: req.ip,
  });

  res.json({
    device_code: nextCode,
    redirect_url: nextUrl,
    qr_data_url: qrDataUrl,
  });
});

// Delete a device
router.delete('/devices/:deviceId', authenticate, async (req, res) => {
  if (req.user!.role === 'B2C_STAFF' || req.user!.role === 'B2B_STAFF' || req.user!.role === 'CUSTOMER') {
    res.status(403).json({ error: 'Insufficient permissions' });
    return;
  }

  const device = await getAuthorizedDevice(req.params.deviceId, req, res);
  if (!device) return;

  const db = getDb();
  await db.execute(`DELETE FROM qr_nfc_devices WHERE device_id = $1`, [device.device_id]);

  await logAudit({
    userId: req.user!.userId,
    businessId: device.business_id,
    action: 'DEVICE_DELETED',
    details: { deviceCode: device.device_code },
    ipAddress: req.ip,
  });

  res.json({ message: 'Device deleted' });
});

export default router;
