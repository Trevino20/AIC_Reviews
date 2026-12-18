import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import pg from 'pg';

const __filenameResolved = typeof import.meta?.url === 'string' ? fileURLToPath(import.meta.url) : process.cwd();
const __dirname = path.dirname(__filenameResolved);

export type QueryParam = string | number | boolean | null;

export interface DBClient {
  engine: 'postgres' | 'sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: QueryParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: QueryParam[]): Promise<T | null>;
  execute(sql: string, params?: QueryParam[]): Promise<{ changes: number }>;
  withTransaction<T>(fn: (tx: DBClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY,
    role_name TEXT UNIQUE NOT NULL
);

INSERT OR REPLACE INTO roles (role_id, role_name) VALUES
    (1, 'SUPER_ADMIN'),
    (2, 'B2C_OWNER'),
    (3, 'B2C_STAFF'),
    (4, 'CUSTOMER'),
    (5, 'B2B_OWNER'),
    (6, 'B2B_STAFF');

CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
    reset_token_hash TEXT,
    reset_token_expires_at TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

CREATE TABLE IF NOT EXISTS accounts (
    account_id TEXT PRIMARY KEY,
    account_type TEXT NOT NULL CHECK (account_type IN ('SUPER_ADMIN', 'B2B', 'B2C')),
    account_name TEXT NOT NULL,
    account_slug TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts(account_type);
CREATE INDEX IF NOT EXISTS idx_accounts_slug ON accounts(account_slug);

CREATE TABLE IF NOT EXISTS account_members (
    member_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TEXT NOT NULL,
    UNIQUE (account_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_account_members_account ON account_members(account_id);
CREATE INDEX IF NOT EXISTS idx_account_members_user ON account_members(user_id);

CREATE TABLE IF NOT EXISTS b2b_accounts (
    b2b_id TEXT PRIMARY KEY,
    account_id TEXT UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    agency_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    category TEXT,
    logo_url TEXT,
    slug TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    activated_at TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_b2b_slug ON b2b_accounts(slug);

CREATE TABLE IF NOT EXISTS b2c_accounts (
    b2c_id TEXT PRIMARY KEY,
    account_id TEXT UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    ownership_type TEXT NOT NULL CHECK (ownership_type IN ('DIRECT', 'B2B_MANAGED')),
    parent_b2b_id TEXT REFERENCES b2b_accounts(b2b_id) ON DELETE RESTRICT,
    billing_mode TEXT NOT NULL DEFAULT 'INDEPENDENT' CHECK (billing_mode IN ('INHERITED', 'INDEPENDENT')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
        (ownership_type = 'DIRECT' AND parent_b2b_id IS NULL) OR
        (ownership_type = 'B2B_MANAGED' AND parent_b2b_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_b2c_parent_b2b ON b2c_accounts(parent_b2b_id);

CREATE TABLE IF NOT EXISTS businesses (
    business_id TEXT PRIMARY KEY,
    b2c_id TEXT UNIQUE REFERENCES b2c_accounts(b2c_id) ON DELETE CASCADE,
    business_name TEXT NOT NULL,
    business_slug TEXT UNIQUE NOT NULL,
    logo_url TEXT,
    description TEXT,
    category TEXT,
    address TEXT,
    contact_number TEXT,
    email TEXT,
    website_url TEXT,
    google_review_url TEXT NOT NULL,
    welcome_message TEXT,
    feedback_heading TEXT,
    allow_business_prompt_edit INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_businesses_slug ON businesses(business_slug);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status);

CREATE TABLE IF NOT EXISTS business_users (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    assigned_at TEXT NOT NULL,
    UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_users_business ON business_users(business_id);
CREATE INDEX IF NOT EXISTS idx_business_users_user ON business_users(user_id);

CREATE TABLE IF NOT EXISTS business_locations (
    location_id TEXT PRIMARY KEY,
    b2c_id TEXT UNIQUE REFERENCES b2c_accounts(b2c_id) ON DELETE CASCADE,
    business_id TEXT UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_name TEXT NOT NULL,
    address TEXT,
    city TEXT,
    state TEXT,
    postal_code TEXT,
    country TEXT,
    google_maps_url TEXT,
    google_review_url TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS qr_nfc_devices (
    device_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_id TEXT REFERENCES business_locations(location_id) ON DELETE CASCADE,
    device_type TEXT NOT NULL CHECK (device_type IN ('QR', 'NFC')),
    device_label TEXT NOT NULL,
    device_code TEXT UNIQUE NOT NULL,
    redirect_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    scan_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_qrnfc_business ON qr_nfc_devices(business_id);
CREATE INDEX IF NOT EXISTS idx_qrnfc_code ON qr_nfc_devices(device_code);
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_qr_per_business ON qr_nfc_devices(business_id) WHERE device_type = 'QR';

CREATE TABLE IF NOT EXISTS ai_providers (
    provider_id TEXT PRIMARY KEY,
    provider_key TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    default_endpoint TEXT,
    default_model TEXT NOT NULL,
    encrypted_platform_key TEXT,
    platform_key_hint TEXT,
    is_default INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO ai_providers (provider_id, provider_key, display_name, default_endpoint, default_model, is_default, is_active, created_at, updated_at) VALUES
    ('prov-gemini-001', 'gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com/v1beta/models', 'gemini-2.0-flash', 1, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-openai-002', 'openai', 'OpenAI API', 'https://api.openai.com/v1/chat/completions', 'gpt-4o-mini', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-anthropic-003', 'anthropic', 'Anthropic Claude API', 'https://api.anthropic.com/v1/messages', 'claude-3-5-haiku-latest', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-groq-004', 'groq', 'Groq Cloud API', 'https://api.groq.com/openai/v1/chat/completions', 'llama-3.1-8b-instant', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-openrouter-005', 'openrouter', 'OpenRouter API', 'https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-4o-mini', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-custom-006', 'custom_openai', 'Custom OpenAI-Compatible Endpoint', '', 'custom-model', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('prov-local-007', 'local_ai', 'Built-in Smart Fallback Engine', '', 'reviewpulse-smart-v1', 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS ai_configurations (
    configuration_id TEXT PRIMARY KEY,
    business_id TEXT UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    provider_id TEXT REFERENCES ai_providers(provider_id) ON DELETE SET NULL,
    provider TEXT NOT NULL DEFAULT 'gemini',
    api_id TEXT,
    api_endpoint TEXT,
    encrypted_api_key TEXT,
    api_key_hint TEXT,
    model_name TEXT NOT NULL DEFAULT 'gemini-2.0-flash',
    system_prompt TEXT NOT NULL,
    business_prompt TEXT NOT NULL,
    tone_of_voice TEXT DEFAULT 'Warm & Natural',
    response_style TEXT DEFAULT 'Balanced',
    temperature REAL NOT NULL DEFAULT 0.7,
    max_tokens INTEGER NOT NULL DEFAULT 600,
    language TEXT NOT NULL DEFAULT 'English',
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_configs_business ON ai_configurations(business_id);

CREATE TABLE IF NOT EXISTS ai_comments (
    comment_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    style_label TEXT NOT NULL,
    comment_text TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    provider_used TEXT,
    status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'COPIED')),
    created_at TEXT NOT NULL,
    copied_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_comments_business_status ON ai_comments(business_id, status, language, created_at ASC);

CREATE TABLE IF NOT EXISTS copied_comment_history (
    history_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_id TEXT REFERENCES business_locations(location_id) ON DELETE SET NULL,
    comment_id TEXT REFERENCES ai_comments(comment_id) ON DELETE SET NULL,
    style_label TEXT,
    original_comment TEXT NOT NULL,
    copied_comment TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'English',
    provider_used TEXT,
    session_id TEXT,
    device_code TEXT,
    copied_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_copied_history_business ON copied_comment_history(business_id, copied_at DESC);

CREATE TABLE IF NOT EXISTS review_generations (
    generation_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    customer_experience TEXT NOT NULL,
    generated_option_1 TEXT NOT NULL,
    generated_option_2 TEXT NOT NULL,
    generated_option_3 TEXT NOT NULL,
    selected_option INTEGER CHECK (selected_option IN (1, 2, 3)),
    edited_review_text TEXT,
    language TEXT NOT NULL DEFAULT 'English',
    provider_used TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_review_generations_business_created ON review_generations(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS engagement_analytics (
    analytics_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    parent_b2b_id TEXT REFERENCES b2b_accounts(b2b_id) ON DELETE SET NULL,
    location_id TEXT REFERENCES business_locations(location_id) ON DELETE SET NULL,
    device_id TEXT REFERENCES qr_nfc_devices(device_id) ON DELETE SET NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('PAGE_VISIT', 'QR_SCAN', 'NFC_SCAN', 'AI_GENERATION', 'REVIEW_COPIED', 'GOOGLE_REDIRECT')),
    session_id TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analytics_business_created ON engagement_analytics(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON engagement_analytics(event_type);

CREATE TABLE IF NOT EXISTS usage_logs (
    usage_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    business_id TEXT REFERENCES businesses(business_id) ON DELETE SET NULL,
    metric_type TEXT NOT NULL CHECK (metric_type IN ('AI_GENERATION', 'AI_TOKENS', 'SCAN', 'B2C_CREATED', 'NFC_CREATED')),
    quantity INTEGER NOT NULL DEFAULT 1,
    period_month TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_account_period ON usage_logs(account_id, metric_type, period_month);

CREATE TABLE IF NOT EXISTS audit_logs (
    log_id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
    account_id TEXT REFERENCES accounts(account_id) ON DELETE SET NULL,
    business_id TEXT REFERENCES businesses(business_id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON audit_logs(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);

CREATE TABLE IF NOT EXISTS subscription_plans (
    plan_id TEXT PRIMARY KEY,
    plan_name TEXT UNIQUE NOT NULL,
    target_account_type TEXT NOT NULL CHECK (target_account_type IN ('B2B', 'B2C')),
    price_monthly_inr INTEGER NOT NULL DEFAULT 0,
    price_yearly_inr INTEGER NOT NULL DEFAULT 0,
    max_b2c_businesses INTEGER NOT NULL DEFAULT 1,
    max_nfc_per_b2c INTEGER NOT NULL DEFAULT 5,
    max_ai_generations_month INTEGER NOT NULL DEFAULT 500,
    max_ai_tokens_month INTEGER NOT NULL DEFAULT 500000,
    max_scans_month INTEGER NOT NULL DEFAULT 5000,
    max_staff_users INTEGER NOT NULL DEFAULT 2,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO subscription_plans (
    plan_id, plan_name, target_account_type, price_monthly_inr, price_yearly_inr,
    max_b2c_businesses, max_nfc_per_b2c, max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users, is_active, created_at, updated_at
) VALUES
    ('plan-b2c-starter', 'B2C Starter', 'B2C', 499, 4990, 1, 5, 500, 300000, 2500, 2, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('plan-b2c-growth', 'B2C Growth', 'B2C', 999, 9990, 1, 20, 2000, 1000000, 10000, 5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('plan-b2b-agency', 'B2B Agency Partner', 'B2B', 4999, 49990, 50, 20, 5000, 5000000, 50000, 5, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ('plan-b2b-enterprise', 'B2B Enterprise', 'B2B', 14999, 149990, 250, 50, 25000, 20000000, 250000, 20, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS account_limits (
    limit_id TEXT PRIMARY KEY,
    account_id TEXT UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    max_b2c_businesses INTEGER NOT NULL DEFAULT 1,
    max_qr_per_b2c INTEGER NOT NULL DEFAULT 1 CHECK (max_qr_per_b2c = 1),
    max_locations_per_b2c INTEGER NOT NULL DEFAULT 1 CHECK (max_locations_per_b2c = 1),
    max_nfc_per_b2c INTEGER NOT NULL DEFAULT 5,
    max_ai_generations_month INTEGER NOT NULL DEFAULT 500,
    max_ai_tokens_month INTEGER NOT NULL DEFAULT 500000,
    max_scans_month INTEGER NOT NULL DEFAULT 5000,
    max_staff_users INTEGER NOT NULL DEFAULT 2,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
    subscription_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL REFERENCES subscription_plans(plan_id),
    billing_cycle TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (billing_cycle IN ('MONTHLY', 'YEARLY')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED', 'SUSPENDED')),
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
    payment_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    subscription_id TEXT REFERENCES subscriptions(subscription_id) ON DELETE SET NULL,
    razorpay_order_id TEXT UNIQUE NOT NULL,
    razorpay_payment_id TEXT,
    razorpay_signature TEXT,
    amount_paise INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
    webhook_id TEXT PRIMARY KEY,
    event_id TEXT UNIQUE NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    processed_at TEXT NOT NULL
);
`;

function convertParamsForSqlite(sql: string, params: QueryParam[]): { sql: string; params: (string | number | null)[] } {
  const ordered: (string | number | null)[] = [];
  const convertedSql = sql.replace(/\$(\d+)/g, (_, numStr) => {
    const idx = Number(numStr) - 1;
    const val = params[idx];
    if (typeof val === 'boolean') {
      ordered.push(val ? 1 : 0);
    } else if (val === undefined) {
      ordered.push(null);
    } else {
      ordered.push(val);
    }
    return '?';
  });
  return { sql: convertedSql, params: ordered };
}

class SqliteClient implements DBClient {
  engine: 'sqlite' = 'sqlite';
  private db: DatabaseSyncType;

  constructor(DatabaseSyncCtor: typeof DatabaseSyncType, dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSyncCtor(dbPath);
    this.db.exec(SQLITE_SCHEMA);

    const aiCols = this.db.prepare(`PRAGMA table_info(ai_configurations)`).all() as Array<{ name: string }>;
    if (!aiCols.some((c) => c.name === 'api_id')) {
      this.db.exec(`ALTER TABLE ai_configurations ADD COLUMN api_id TEXT`);
    }
    if (!aiCols.some((c) => c.name === 'provider_id')) {
      this.db.exec(`ALTER TABLE ai_configurations ADD COLUMN provider_id TEXT`);
    }
    if (!aiCols.some((c) => c.name === 'tone_of_voice')) {
      this.db.exec(`ALTER TABLE ai_configurations ADD COLUMN tone_of_voice TEXT DEFAULT 'Warm & Natural'`);
    }
    if (!aiCols.some((c) => c.name === 'response_style')) {
      this.db.exec(`ALTER TABLE ai_configurations ADD COLUMN response_style TEXT DEFAULT 'Balanced'`);
    }

    const bizCols = this.db.prepare(`PRAGMA table_info(businesses)`).all() as Array<{ name: string }>;
    if (!bizCols.some((c) => c.name === 'b2c_id')) {
      this.db.exec(`ALTER TABLE businesses ADD COLUMN b2c_id TEXT`);
    }
  }

  async query<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T[]> {
    const { sql: s, params: p } = convertParamsForSqlite(sql, params);
    const stmt = this.db.prepare(s);
    return stmt.all(...p) as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: QueryParam[] = []): Promise<{ changes: number }> {
    const { sql: s, params: p } = convertParamsForSqlite(sql, params);
    const stmt = this.db.prepare(s);
    const info = stmt.run(...p);
    return { changes: Number(info.changes ?? 0) };
  }

  async withTransaction<T>(fn: (tx: DBClient) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresTxClient implements DBClient {
  engine: 'postgres' = 'postgres';
  constructor(private client: pg.PoolClient) {}

  async query<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T[]> {
    const res = await this.client.query(sql, params);
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: QueryParam[] = []): Promise<{ changes: number }> {
    const res = await this.client.query(sql, params);
    return { changes: res.rowCount ?? 0 };
  }

  async withTransaction<T>(fn: (tx: DBClient) => Promise<T>): Promise<T> {
    return fn(this);
  }

  async close(): Promise<void> {
    // managed by outer pool
  }
}

class PostgresClient implements DBClient {
  engine: 'postgres' = 'postgres';
  private pool: pg.Pool;

  constructor(connectionString: string) {
    const needsSsl =
      process.env.PG_SSL === 'true' ||
      connectionString.includes('supabase.co') ||
      connectionString.includes('supabase.com') ||
      connectionString.includes('sslmode=require');

    this.pool = new pg.Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  async init(): Promise<void> {
    const check = await this.pool.query<{ reg: string | null }>(
      `SELECT to_regclass('public.b2b_accounts')::text as reg`,
    );
    if (check.rows[0]?.reg) {
      return;
    }

    const candidates = [
      path.join(__dirname, 'migrations', '002_3tier_saas.sql'),
      path.resolve(process.cwd(), 'server', 'src', 'db', 'migrations', '002_3tier_saas.sql'),
      path.resolve(process.cwd(), 'database', 'migrations', '001_3tier_saas_foundation.sql'),
      path.resolve(process.cwd(), 'src', 'db', 'migrations', '002_3tier_saas.sql'),
    ];
    const sqlPath = candidates.find((p) => fs.existsSync(p));
    if (!sqlPath) {
      throw new Error('Could not locate PostgreSQL migration 002_3tier_saas.sql');
    }
    const migrationSql = fs.readFileSync(sqlPath, 'utf8');
    await this.pool.query(migrationSql);
  }

  async query<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T[]> {
    const res = await this.pool.query(sql, params);
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: QueryParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: QueryParam[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(sql, params);
    return { changes: res.rowCount ?? 0 };
  }

  async withTransaction<T>(fn: (tx: DBClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new PostgresTxClient(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

let dbInstance: DBClient | null = null;

export async function initDatabase(overrideUrl?: string): Promise<DBClient> {
  if (dbInstance && !overrideUrl) {
    return dbInstance;
  }

  const dbUrl = overrideUrl ?? process.env.DATABASE_URL ?? 'sqlite:./data/reviewpulse.db';

  if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')) {
    const client = new PostgresClient(dbUrl);
    await client.init();
    dbInstance = client;
    return client;
  }

  const isServerless = Boolean(
    process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT,
  );
  if (isServerless && !overrideUrl) {
    throw new Error(
      'DATABASE_URL environment variable is missing on Netlify. Set DATABASE_URL (your Supabase connection string) and PG_SSL=true in Netlify Site configuration -> Environment variables.',
    );
  }

  const sqlitePath = dbUrl.startsWith('sqlite:') ? dbUrl.slice('sqlite:'.length) : dbUrl;
  const resolvedPath = sqlitePath === ':memory:' ? ':memory:' : path.resolve(process.cwd(), sqlitePath);
  const { DatabaseSync } = await import('node:sqlite');
  const client = new SqliteClient(DatabaseSync, resolvedPath);
  dbInstance = client;
  return client;
}

export function getDb(): DBClient {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

export function setDbForTesting(client: DBClient): void {
  dbInstance = client;
}
