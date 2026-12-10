import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDb } from './db/index.js';
import analyticsRoutes from './routes/analytics.js';
import authRoutes from './routes/auth.js';
import businessesRoutes from './routes/businesses.js';
import devicesRoutes from './routes/devices.js';
import publicRoutes from './routes/public.js';
import usersRoutes from './routes/users.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    }),
  );

  const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
  app.use(
    cors({
      origin: corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Uploaded business logos
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/businesses', businessesRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api', devicesRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/public', publicRoutes);

  // Server-side QR / NFC short redirector: /go/:deviceCode
  app.get('/go/:deviceCode', async (req, res) => {
    const db = getDb();
    const deviceCode = req.params.deviceCode.trim();
    const device = await db.queryOne<{
      device_id: string;
      business_id: string;
      device_type: 'QR' | 'NFC';
      device_code: string;
      status: string;
      business_slug: string;
      business_status: string;
    }>(
      `SELECT d.device_id, d.business_id, d.device_type, d.device_code, d.status,
              b.business_slug, b.status as business_status
       FROM qr_nfc_devices d
       JOIN businesses b ON d.business_id = b.business_id
       WHERE d.device_code = $1`,
      [deviceCode],
    );

    if (!device || device.status !== 'ACTIVE' || device.business_status !== 'ACTIVE') {
      res.status(404).send('This QR code or NFC tag is inactive or no longer valid.');
      return;
    }

    await db.execute(`UPDATE qr_nfc_devices SET scan_count = scan_count + 1 WHERE device_id = $1`, [
      device.device_id,
    ]);
    await db.execute(
      `INSERT INTO engagement_analytics (analytics_id, business_id, device_id, event_type, session_id, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        crypto.randomUUID(),
        device.business_id,
        device.device_id,
        device.device_type === 'NFC' ? 'NFC_SCAN' : 'QR_SCAN',
        `go-${crypto.randomUUID()}`,
        null,
        new Date().toISOString(),
      ],
    );

    const baseUrl = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
    res.redirect(302, `${baseUrl}/${device.business_slug}?source=${device.device_type.toLowerCase()}&device=${device.device_code}&tracked=1`);
  });

  // Serve built React frontend in production if present
  const clientDist = path.resolve(process.cwd(), '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/go/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
