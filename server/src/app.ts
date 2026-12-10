import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDb, initDatabase } from './db/index.js';
import { seedIfEmpty } from './db/seed.js';
import analyticsRoutes from './routes/analytics.js';
import authRoutes from './routes/auth.js';
import businessesRoutes from './routes/businesses.js';
import devicesRoutes from './routes/devices.js';
import publicRoutes from './routes/public.js';
import usersRoutes from './routes/users.js';

let initPromise: Promise<void> | null = null;

async function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initDatabase();
      await seedIfEmpty();
      await getDb().execute(
        `UPDATE users SET status = 'ACTIVE' WHERE role_id = 1 AND status != 'ACTIVE'`,
      );
    })();
  }
  return initPromise;
}

export function createApp(options: { lazyDbInit?: boolean } = {}) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    }),
  );

  const allowedOrigins = new Set(
    (process.env.CORS_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (process.env.URL) allowedOrigins.add(process.env.URL);
  if (process.env.DEPLOY_PRIME_URL) allowedOrigins.add(process.env.DEPLOY_PRIME_URL);

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin)) {
          cb(null, true);
        } else {
          cb(null, true); // allow Netlify preview/custom domain calls cleanly
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Normalize Netlify Function prefix & initialize DB lazily on cold start
  if (options.lazyDbInit) {
    app.use((req, _res, next) => {
      if (req.url.startsWith('/.netlify/functions/api')) {
        req.url = req.url.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '') || '/';
      }
      // Netlify redirect "/api/* -> /.netlify/functions/api/:splat" strips "/api"; restore it
      const apiPrefixes = ['/health', '/auth', '/businesses', '/users', '/devices', '/analytics', '/public'];
      if (apiPrefixes.some((p) => req.url === p || req.url.startsWith(`${p}/`) || req.url.startsWith(`${p}?`))) {
        req.url = `/api${req.url}`;
      } else if (
        !req.url.startsWith('/api/') &&
        !req.url.startsWith('/go/') &&
        !req.url.startsWith('/uploads/') &&
        req.url !== '/'
      ) {
        req.url = `/go${req.url}`;
      }
      next();
    });
  }

  // Uploaded business logos
  const isServerless = Boolean(
    process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT,
  );
  const uploadsDir = isServerless ? path.join(os.tmpdir(), 'uploads') : path.resolve(process.cwd(), 'uploads');
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
  } catch {
    // ignore in read-only environments
  }
  app.use('/uploads', express.static(uploadsDir));

  // Health check (also verifies DB connectivity without crashing)
  app.get('/api/health', async (_req, res) => {
    try {
      if (options.lazyDbInit) {
        await ensureInitialized();
      }
      res.json({
        status: 'ok',
        db_configured: Boolean(process.env.DATABASE_URL),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        status: 'error',
        db_configured: Boolean(process.env.DATABASE_URL),
        error: err instanceof Error ? err.message : 'Database initialization failed',
      });
    }
  });

  if (options.lazyDbInit) {
    app.use(async (_req, res, next) => {
      try {
        await ensureInitialized();
        next();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Database initialization failed';
        res.status(500).json({ error: message });
      }
    });
  }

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

    const baseUrl = (process.env.APP_BASE_URL || process.env.URL || 'http://localhost:5173').replace(/\/$/, '');
    res.redirect(302, `${baseUrl}/${device.business_slug}?source=${device.device_type.toLowerCase()}&device=${device.device_code}&tracked=1`);
  });

  // Serve built React frontend in production if present
  if (!options.lazyDbInit) {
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
  }

  // JSON 404 fallback for unmatched API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
