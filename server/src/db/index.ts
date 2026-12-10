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
  close(): Promise<void>;
}

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY,
    role_name TEXT UNIQUE NOT NULL
);

INSERT OR IGNORE INTO roles (role_id, role_name) VALUES
    (1, 'SUPER_ADMIN'),
    (2, 'BUSINESS_ADMIN'),
    (3, 'BUSINESS_STAFF'),
    (4, 'CUSTOMER');

CREATE TABLE IF NOT EXISTS businesses (
    business_id TEXT PRIMARY KEY,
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
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_businesses_slug ON businesses(business_slug);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status);

CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

CREATE TABLE IF NOT EXISTS business_users (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    assigned_at TEXT NOT NULL,
    UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_users_business ON business_users(business_id);
CREATE INDEX IF NOT EXISTS idx_business_users_user ON business_users(user_id);

CREATE TABLE IF NOT EXISTS ai_configurations (
    configuration_id TEXT PRIMARY KEY,
    business_id TEXT UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'local_ai',
    api_id TEXT,
    api_endpoint TEXT,
    encrypted_api_key TEXT,
    api_key_hint TEXT,
    model_name TEXT NOT NULL DEFAULT 'gpt-4o-mini',
    system_prompt TEXT NOT NULL,
    business_prompt TEXT NOT NULL,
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

CREATE TABLE IF NOT EXISTS qr_nfc_devices (
    device_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS engagement_analytics (
    analytics_id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    device_id TEXT REFERENCES qr_nfc_devices(device_id) ON DELETE SET NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('PAGE_VISIT', 'QR_SCAN', 'NFC_SCAN', 'AI_GENERATION', 'REVIEW_COPIED', 'GOOGLE_REDIRECT')),
    session_id TEXT NOT NULL,
    metadata TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analytics_business_created ON engagement_analytics(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON engagement_analytics(event_type);

CREATE TABLE IF NOT EXISTS audit_logs (
    log_id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
    business_id TEXT REFERENCES businesses(business_id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON audit_logs(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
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
    // Safe migration for existing SQLite databases created before api_id column existed
    const cols = this.db.prepare(`PRAGMA table_info(ai_configurations)`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'api_id')) {
      this.db.exec(`ALTER TABLE ai_configurations ADD COLUMN api_id TEXT`);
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

  async close(): Promise<void> {
    this.db.close();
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
      `SELECT to_regclass('public.businesses')::text as reg`,
    );
    if (check.rows[0]?.reg) {
      return;
    }

    const candidates = [
      path.join(__dirname, 'migrations', '001_init.sql'),
      path.resolve(process.cwd(), 'server', 'src', 'db', 'migrations', '001_init.sql'),
      path.resolve(process.cwd(), 'src', 'db', 'migrations', '001_init.sql'),
    ];
    const sqlPath = candidates.find((p) => fs.existsSync(p));
    if (!sqlPath) {
      throw new Error('Could not locate PostgreSQL migration 001_init.sql');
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
