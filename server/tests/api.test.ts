import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { initDatabase, type DBClient } from '../src/db/index.js';
import { seedIfEmpty } from '../src/db/seed.js';
import { decryptSecret } from '../src/utils/crypto.js';

let db: DBClient;
let server: http.Server;
let baseUrl: string;

async function req(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; data: any; raw: string }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
  });

  const raw = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = raw;
  }

  const resHeaders: http.IncomingHttpHeaders = {};
  res.headers.forEach((v, k) => {
    resHeaders[k] = v;
  });

  return { status: res.status, headers: resHeaders, data, raw };
}

describe('ReviewPulse AI Multi-Tenant API & Security Suite', () => {
  let superToken = '';
  let tajAdminToken = '';
  let tajStaffToken = '';
  let customerToken = '';

  const tajId = 'biz-taj-restaurant-001';
  const horizonId = 'biz-horizon-dental-002';

  before(async () => {
    db = await initDatabase('sqlite::memory:');
    await seedIfEmpty();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const superLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@reviewpulse.ai', password: 'Admin@123456' },
    });
    assert.equal(superLogin.status, 200);
    superToken = superLogin.data.token;

    const tajLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'rajesh@tajrestaurant.com', password: 'Business@123' },
    });
    assert.equal(tajLogin.status, 200);
    tajAdminToken = tajLogin.data.token;

    const staffLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@tajrestaurant.com', password: 'Staff@123' },
    });
    assert.equal(staffLogin.status, 200);
    tajStaffToken = staffLogin.data.token;

    const custLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'ananya@example.com', password: 'Customer@123' },
    });
    assert.equal(custLogin.status, 200);
    customerToken = custLogin.data.token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('rejects invalid login credentials', async () => {
    const res = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@reviewpulse.ai', password: 'WrongPassword!' },
    });
    assert.equal(res.status, 401);
  });

  it('prevents deactivating or deleting Super Admin accounts', async () => {
    const deactivateRes = await req('/api/users/usr-super-admin-001', {
      method: 'PUT',
      token: superToken,
      body: { status: 'INACTIVE' },
    });
    assert.equal(deactivateRes.status, 400);

    const deleteRes = await req('/api/users/usr-super-admin-001', {
      method: 'DELETE',
      token: superToken,
    });
    assert.equal(deleteRes.status, 400);

    const meRes = await req('/api/auth/me', { token: superToken });
    assert.equal(meRes.status, 200);
  });

  it('enforces multi-tenant isolation and RBAC', async () => {
    // Taj Business Admin only sees Taj in GET /api/businesses
    const listRes = await req('/api/businesses', { token: tajAdminToken });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.businesses.length, 1);
    assert.equal(listRes.data.businesses[0].business_id, tajId);

    // Taj Business Admin cannot access Horizon Dental resources
    const horizonDetails = await req(`/api/businesses/${horizonId}`, { token: tajAdminToken });
    assert.equal(horizonDetails.status, 403);

    const horizonAi = await req(`/api/businesses/${horizonId}/ai-config`, { token: tajAdminToken });
    assert.equal(horizonAi.status, 403);

    const horizonAnalytics = await req(`/api/analytics/business/${horizonId}`, { token: tajAdminToken });
    assert.equal(horizonAnalytics.status, 403);

    // Business Admin cannot access Super Admin dashboard or users list
    const adminDash = await req('/api/analytics/dashboard', { token: tajAdminToken });
    assert.equal(adminDash.status, 403);

    const usersList = await req('/api/users', { token: tajAdminToken });
    assert.equal(usersList.status, 403);

    // Business Staff can view analytics but cannot mutate profile or devices
    const staffAnalytics = await req(`/api/analytics/business/${tajId}`, { token: tajStaffToken });
    assert.equal(staffAnalytics.status, 200);

    const staffEdit = await req(`/api/businesses/${tajId}`, {
      method: 'PUT',
      token: tajStaffToken,
      body: { business_name: 'Hacked Name' },
    });
    assert.equal(staffEdit.status, 403);

    // Customer cannot access business management routes
    const custBiz = await req('/api/businesses', { token: customerToken });
    assert.equal(custBiz.status, 403);
  });

  it('encrypts AI API keys at rest and never exposes them to frontend', async () => {
    const secretKey = 'sk-test-super-secret-987654';
    const saveRes = await req(`/api/businesses/${horizonId}/ai-config`, {
      method: 'PUT',
      token: superToken,
      body: {
        provider: 'openai',
        api_endpoint: 'https://api.openai.com/v1/chat/completions',
        api_key: secretKey,
        model_name: 'gpt-4o-mini',
        system_prompt: 'You are a genuine review assistant.',
        business_prompt: 'Help patients write honest feedback for Horizon Dental Studio.',
        temperature: 0.6,
        max_tokens: 500,
        language: 'English',
        is_active: true,
      },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.has_api_key, true);
    assert.equal(saveRes.data.api_key_hint, '••••••••7654');

    const getRes = await req(`/api/businesses/${horizonId}/ai-config`, { token: superToken });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.ai_config.has_api_key, true);
    assert.equal(getRes.data.ai_config.api_key_hint, '••••••••7654');
    assert.equal(getRes.data.ai_config.encrypted_api_key, undefined);
    assert.ok(!getRes.raw.includes(secretKey), 'Raw API key must never appear in API response');

    const dbRow = await db.queryOne<{ encrypted_api_key: string }>(
      `SELECT encrypted_api_key FROM ai_configurations WHERE business_id = $1`,
      [horizonId],
    );
    assert.ok(dbRow?.encrypted_api_key);
    assert.notEqual(dbRow.encrypted_api_key, secretKey);
    assert.equal(decryptSecret(dbRow.encrypted_api_key), secretKey);
  });

  it('validates slugs and Google Review URLs on business creation', async () => {
    const badSlug = await req('/api/businesses', {
      method: 'POST',
      token: superToken,
      body: {
        business_name: 'Admin',
        business_slug: 'admin',
        google_review_url: 'https://g.page/r/test/review',
      },
    });
    assert.equal(badSlug.status, 400);

    const badGoogleUrl = await req('/api/businesses', {
      method: 'POST',
      token: superToken,
      body: {
        business_name: 'Cafe Aroma',
        business_slug: 'cafe-aroma',
        google_review_url: 'https://evil-phishing.example.com/review',
      },
    });
    assert.equal(badGoogleUrl.status, 400);

    const created = await req('/api/businesses', {
      method: 'POST',
      token: superToken,
      body: {
        business_name: 'Cafe Aroma',
        business_slug: 'cafe-aroma',
        google_review_url: 'https://g.page/r/cafe-aroma/review',
        category: 'Cafe & Bakery',
        description: 'Artisan espresso bar, fresh croissants, and cozy workspace seating.',
        provider: 'local_ai',
        api_id: 'api-cafe-aroma-01',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.business.business_slug, 'cafe-aroma');

    const cafeAi = await req(`/api/businesses/${created.data.business.business_id}/ai-config`, {
      token: superToken,
    });
    assert.equal(cafeAi.status, 200);
    assert.equal(cafeAi.data.ai_config.api_id, 'api-cafe-aroma-01');

    // Public visit to Cafe Aroma auto-generates 3 comments based on its description
    const cafePublic = await req('/api/public/cafe-aroma');
    assert.equal(cafePublic.status, 200);
    assert.equal(cafePublic.data.comments.length, 3);
  });

  it('auto-shows uncopied AI comments, retires copied comment permanently, and records copied history', async () => {
    const tajPublic = await req('/api/public/taj-restaurant');
    assert.equal(tajPublic.status, 200);
    assert.equal(tajPublic.data.business.business_name, 'Taj Restaurant');
    assert.equal(
      tajPublic.data.business.google_review_url,
      'https://search.google.com/local/writereview?placeid=ChIJT-diiHkrODoRL9WRnRUDhzU',
    );
    assert.equal(tajPublic.data.comments.length, 3);

    const firstComment = tajPublic.data.comments[0];
    assert.ok(firstComment.comment_id);
    assert.ok(firstComment.comment_text.length > 15);

    const horizonUrl = await req('/api/public/horizon-dental/google-review-url');
    assert.equal(horizonUrl.status, 200);
    assert.equal(horizonUrl.data.google_review_url, 'https://g.page/r/horizon-dental-studio/review');

    // Customer copies the first comment
    const copyRes = await req(
      `/api/public/taj-restaurant/comments/${firstComment.comment_id}/copy`,
      {
        method: 'POST',
        body: {
          edited_text: firstComment.comment_text,
          session_id: 'test-sess-copy-1',
          device_code: 'QR-TAJ-01',
          open_google: true,
        },
      },
    );
    assert.equal(copyRes.status, 200);
    assert.equal(copyRes.data.copied, true);
    assert.equal(
      copyRes.data.google_review_url,
      'https://search.google.com/local/writereview?placeid=ChIJT-diiHkrODoRL9WRnRUDhzU',
    );

    // Copying the same comment a second time must be rejected
    const duplicateCopy = await req(
      `/api/public/taj-restaurant/comments/${firstComment.comment_id}/copy`,
      {
        method: 'POST',
        body: { session_id: 'test-sess-copy-2' },
      },
    );
    assert.equal(duplicateCopy.status, 409);

    // Subsequent visitors NEVER see the copied comment again and still receive 3 fresh comments
    const tajNextVisit = await req('/api/public/taj-restaurant');
    assert.equal(tajNextVisit.status, 200);
    assert.equal(tajNextVisit.data.comments.length, 3);
    const nextIds = tajNextVisit.data.comments.map((c: any) => c.comment_id);
    const nextTexts = tajNextVisit.data.comments.map((c: any) => c.comment_text);
    assert.ok(!nextIds.includes(firstComment.comment_id), 'Copied comment ID must never show again');
    assert.ok(!nextTexts.includes(firstComment.comment_text), 'Copied comment text must never show again');

    // Backend maintains permanent copied comment history
    const copiedHistoryRes = await req(`/api/businesses/${tajId}/copied-history`, {
      token: tajAdminToken,
    });
    assert.equal(copiedHistoryRes.status, 200);
    const found = copiedHistoryRes.data.copied_history.find(
      (h: any) => h.comment_id === firstComment.comment_id,
    );
    assert.ok(found, 'Copied comment must be persisted in copied_comment_history');
    assert.equal(found.copied_comment, firstComment.comment_text);
    assert.equal(found.device_code, 'QR-TAJ-01');
  });

  it('enforces 1 QR code per B2C, allows multiple NFC tags mapped to single location, and supports PNG/SVG + /go redirects', async () => {
    // Attempting to create a 2nd QR code for Taj (which already has 1) must be rejected with 409
    const duplicateQr = await req(`/api/businesses/${tajId}/qr`, {
      method: 'POST',
      token: tajAdminToken,
      body: { device_type: 'QR', device_label: 'Extra QR' },
    });
    assert.equal(duplicateQr.status, 409);

    // Creating an additional NFC tag succeeds and links to Taj's single location
    const createNfc = await req(`/api/businesses/${tajId}/qr`, {
      method: 'POST',
      token: tajAdminToken,
      body: { device_type: 'NFC', device_label: 'Patio Table 9 NFC' },
    });
    assert.equal(createNfc.status, 201);
    const nfcDev = createNfc.data.device;
    assert.equal(nfcDev.device_type, 'NFC');

    const svgDownload = await req(`/api/devices/dev-taj-qr-1/download?format=svg`, {
      token: tajAdminToken,
    });
    assert.equal(svgDownload.status, 200);
    assert.ok(svgDownload.raw.includes('<svg'));

    const pngDownload = await req(`/api/devices/dev-taj-qr-1/download?format=png`, {
      token: tajAdminToken,
    });
    assert.equal(pngDownload.status, 200);
    assert.equal(pngDownload.headers['content-type'], 'image/png');

    const redirectRes = await req(`/go/${nfcDev.device_code}`);
    assert.equal(redirectRes.status, 302);
    assert.ok(redirectRes.headers.location?.includes('/taj-restaurant'));
    assert.ok(redirectRes.headers.location?.includes(`device=${nfcDev.device_code}`));
  });

  it('supports Direct B2C registration, refresh tokens, forgot-password, and B2B -> B2C tenant isolation', async () => {
    const regRes = await req('/api/auth/register', {
      method: 'POST',
      body: {
        full_name: 'Kiran Patel',
        email: 'kiran@patelbakers.com',
        password: 'Password@123',
        business_name: 'Patel Bakers',
        business_slug: 'patel-bakers',
        category: 'Bakery',
        google_review_url: 'https://g.page/r/patel-bakers/review',
        city: 'Ahmedabad',
      },
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.user.role, 'B2C_OWNER');
    assert.equal(regRes.data.user.account_type, 'B2C');
    assert.equal(regRes.data.user.b2b_id, null);

    // Refresh token issues a new access token
    const refreshRes = await req('/api/auth/refresh', {
      method: 'POST',
      body: { refresh_token: regRes.data.refresh_token },
    });
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.data.token);

    // Forgot password responds neutrally
    const forgotRes = await req('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'kiran@patelbakers.com' },
    });
    assert.equal(forgotRes.status, 200);

    // DB constraint prevents creating a 2nd location for the same B2C business
    const newBizId = regRes.data.user.assigned_businesses[0].business_id;
    await assert.rejects(async () => {
      await db.execute(
        `INSERT INTO business_locations (location_id, b2c_id, business_id, location_name, google_review_url, created_at, updated_at)
         VALUES ('loc-dup-test', $1, $2, 'Second Branch', 'https://g.page/r/patel-bakers/review', '2026-01-01', '2026-01-01')`,
        [regRes.data.user.b2c_id, newBizId],
      );
    });

    // B2B Owner (ABC Marketing Agency) can access managed Taj Restaurant but NOT Direct Horizon Dental
    const b2bLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'b2b@abcagency.com', password: 'B2B@123456' },
    });
    assert.equal(b2bLogin.status, 200);
    assert.equal(b2bLogin.data.user.role, 'B2B_OWNER');
    assert.equal(b2bLogin.data.user.account_type, 'B2B');

    const b2bTaj = await req(`/api/businesses/${tajId}`, { token: b2bLogin.data.token });
    assert.equal(b2bTaj.status, 200);

    const b2bHorizon = await req(`/api/businesses/${horizonId}`, { token: b2bLogin.data.token });
    assert.equal(b2bHorizon.status, 403);
  });
});
