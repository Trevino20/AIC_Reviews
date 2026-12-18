-- ReviewPulse AI: Phase 1 Three-Tier Multi-Tenant SaaS Foundation Schema (23 Tables)
-- Supports: SUPER_ADMIN -> B2B -> B2C (DIRECT and B2B_MANAGED)
-- Enforces: 1 Location per B2C, 1 QR Code per B2C, Multiple NFC Tags -> Same Location

-- 1. roles
CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY,
    role_name VARCHAR(50) UNIQUE NOT NULL
);

INSERT INTO roles (role_id, role_name) VALUES
    (1, 'SUPER_ADMIN'),
    (2, 'B2C_OWNER'),
    (3, 'B2C_STAFF'),
    (4, 'CUSTOMER'),
    (5, 'B2B_OWNER'),
    (6, 'B2B_STAFF')
ON CONFLICT (role_id) DO UPDATE SET role_name = EXCLUDED.role_name;

-- 2. users
CREATE TABLE IF NOT EXISTS users (
    user_id VARCHAR(36) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(180) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
    reset_token_hash TEXT,
    reset_token_expires_at TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

-- 3. accounts (top-level multi-tenant boundary: SUPER_ADMIN, B2B, B2C)
CREATE TABLE IF NOT EXISTS accounts (
    account_id VARCHAR(36) PRIMARY KEY,
    account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('SUPER_ADMIN', 'B2B', 'B2C')),
    account_name VARCHAR(180) NOT NULL,
    account_slug VARCHAR(120) UNIQUE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts(account_type);
CREATE INDEX IF NOT EXISTS idx_accounts_slug ON accounts(account_slug);

-- 4. account_members (user <-> account membership & role)
CREATE TABLE IF NOT EXISTS account_members (
    member_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (account_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_account_members_account ON account_members(account_id);
CREATE INDEX IF NOT EXISTS idx_account_members_user ON account_members(user_id);

-- 5. b2b_accounts (Agencies / Franchises / Resellers)
CREATE TABLE IF NOT EXISTS b2b_accounts (
    b2b_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    agency_name VARCHAR(180) NOT NULL,
    owner_name VARCHAR(150) NOT NULL,
    email VARCHAR(180) NOT NULL,
    phone VARCHAR(40),
    address TEXT,
    category VARCHAR(100),
    logo_url TEXT,
    slug VARCHAR(120) UNIQUE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    activated_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_b2b_slug ON b2b_accounts(slug);
CREATE INDEX IF NOT EXISTS idx_b2b_status ON b2b_accounts(status);

-- 6. b2c_accounts (Individual Shops — either DIRECT or B2B_MANAGED)
CREATE TABLE IF NOT EXISTS b2c_accounts (
    b2c_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    ownership_type VARCHAR(20) NOT NULL CHECK (ownership_type IN ('DIRECT', 'B2B_MANAGED')),
    parent_b2b_id VARCHAR(36) REFERENCES b2b_accounts(b2b_id) ON DELETE RESTRICT,
    billing_mode VARCHAR(20) NOT NULL DEFAULT 'INDEPENDENT' CHECK (billing_mode IN ('INHERITED', 'INDEPENDENT')),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_b2c_ownership_parent CHECK (
        (ownership_type = 'DIRECT' AND parent_b2b_id IS NULL) OR
        (ownership_type = 'B2B_MANAGED' AND parent_b2b_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_b2c_parent_b2b ON b2c_accounts(parent_b2b_id);
CREATE INDEX IF NOT EXISTS idx_b2c_ownership ON b2c_accounts(ownership_type);

-- 7. businesses
CREATE TABLE IF NOT EXISTS businesses (
    business_id VARCHAR(36) PRIMARY KEY,
    b2c_id VARCHAR(36) UNIQUE REFERENCES b2c_accounts(b2c_id) ON DELETE CASCADE,
    business_name VARCHAR(180) NOT NULL,
    business_slug VARCHAR(120) UNIQUE NOT NULL,
    logo_url TEXT,
    description TEXT,
    category VARCHAR(100),
    address TEXT,
    contact_number VARCHAR(40),
    email VARCHAR(180),
    website_url TEXT,
    google_review_url TEXT NOT NULL,
    welcome_message TEXT,
    feedback_heading VARCHAR(255),
    allow_business_prompt_edit BOOLEAN NOT NULL DEFAULT TRUE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE businesses ADD COLUMN IF NOT EXISTS b2c_id VARCHAR(36) UNIQUE REFERENCES b2c_accounts(b2c_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_businesses_slug ON businesses(business_slug);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status);
CREATE INDEX IF NOT EXISTS idx_businesses_b2c ON businesses(b2c_id);

-- 8. business_users
CREATE TABLE IF NOT EXISTS business_users (
    id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_users_business ON business_users(business_id);
CREATE INDEX IF NOT EXISTS idx_business_users_user ON business_users(user_id);

-- 9. business_locations (STRICTLY ONE location per B2C business)
CREATE TABLE IF NOT EXISTS business_locations (
    location_id VARCHAR(36) PRIMARY KEY,
    b2c_id VARCHAR(36) UNIQUE REFERENCES b2c_accounts(b2c_id) ON DELETE CASCADE,
    business_id VARCHAR(36) UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_name VARCHAR(180) NOT NULL,
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(100),
    postal_code VARCHAR(20),
    country VARCHAR(100),
    google_maps_url TEXT,
    google_review_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_locations_business ON business_locations(business_id);

-- 10. qr_nfc_devices (STRICTLY 1 QR + Multiple NFC tags per B2C, ALL mapped to the single location)
CREATE TABLE IF NOT EXISTS qr_nfc_devices (
    device_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE CASCADE,
    device_type VARCHAR(10) NOT NULL CHECK (device_type IN ('QR', 'NFC')),
    device_label VARCHAR(150) NOT NULL,
    device_code VARCHAR(64) UNIQUE NOT NULL,
    redirect_url TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    scan_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE qr_nfc_devices ADD COLUMN IF NOT EXISTS location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_qrnfc_business ON qr_nfc_devices(business_id);
CREATE INDEX IF NOT EXISTS idx_qrnfc_location ON qr_nfc_devices(location_id);
CREATE INDEX IF NOT EXISTS idx_qrnfc_code ON qr_nfc_devices(device_code);

-- Enforce max 1 QR code per B2C business at the database level
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_qr_per_business ON qr_nfc_devices(business_id) WHERE device_type = 'QR';

-- Trigger: enforce every QR/NFC device references the owning business's single location
CREATE OR REPLACE FUNCTION enforce_device_single_location() RETURNS TRIGGER AS $$
DECLARE
    loc_biz_id VARCHAR(36);
BEGIN
    IF NEW.location_id IS NOT NULL THEN
        SELECT business_id INTO loc_biz_id FROM business_locations WHERE location_id = NEW.location_id;
        IF loc_biz_id IS NULL OR loc_biz_id <> NEW.business_id THEN
            RAISE EXCEPTION 'Device location_id (%) does not belong to business_id (%)', NEW.location_id, NEW.business_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_device_location ON qr_nfc_devices;
CREATE TRIGGER trg_enforce_device_location
BEFORE INSERT OR UPDATE ON qr_nfc_devices
FOR EACH ROW EXECUTE FUNCTION enforce_device_single_location();

-- 11. ai_providers (Centralized AI provider registry, Gemini default)
CREATE TABLE IF NOT EXISTS ai_providers (
    provider_id VARCHAR(36) PRIMARY KEY,
    provider_key VARCHAR(60) UNIQUE NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    default_endpoint TEXT,
    default_model VARCHAR(120) NOT NULL,
    encrypted_platform_key TEXT,
    platform_key_hint VARCHAR(32),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ai_providers (provider_id, provider_key, display_name, default_endpoint, default_model, is_default, is_active) VALUES
    ('prov-gemini-001', 'gemini', 'Google Gemini API', 'https://generativelanguage.googleapis.com/v1beta/models', 'gemini-2.0-flash', TRUE, TRUE),
    ('prov-openai-002', 'openai', 'OpenAI API', 'https://api.openai.com/v1/chat/completions', 'gpt-4o-mini', FALSE, TRUE),
    ('prov-anthropic-003', 'anthropic', 'Anthropic Claude API', 'https://api.anthropic.com/v1/messages', 'claude-3-5-haiku-latest', FALSE, TRUE),
    ('prov-groq-004', 'groq', 'Groq Cloud API', 'https://api.groq.com/openai/v1/chat/completions', 'llama-3.1-8b-instant', FALSE, TRUE),
    ('prov-openrouter-005', 'openrouter', 'OpenRouter API', 'https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-4o-mini', FALSE, TRUE),
    ('prov-custom-006', 'custom_openai', 'Custom OpenAI-Compatible Endpoint', '', 'custom-model', FALSE, TRUE),
    ('prov-local-007', 'local_ai', 'Built-in Smart Fallback Engine', '', 'reviewpulse-smart-v1', FALSE, TRUE)
ON CONFLICT (provider_key) DO NOTHING;

-- 12. ai_configurations
CREATE TABLE IF NOT EXISTS ai_configurations (
    configuration_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    provider_id VARCHAR(36) REFERENCES ai_providers(provider_id) ON DELETE SET NULL,
    provider VARCHAR(60) NOT NULL DEFAULT 'gemini',
    api_id VARCHAR(180),
    api_endpoint TEXT,
    encrypted_api_key TEXT,
    api_key_hint VARCHAR(32),
    model_name VARCHAR(120) NOT NULL DEFAULT 'gemini-2.0-flash',
    system_prompt TEXT NOT NULL,
    business_prompt TEXT NOT NULL,
    tone_of_voice VARCHAR(80) DEFAULT 'Warm & Natural',
    response_style VARCHAR(80) DEFAULT 'Balanced',
    temperature DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    max_tokens INTEGER NOT NULL DEFAULT 600,
    language VARCHAR(50) NOT NULL DEFAULT 'English',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ai_configurations ADD COLUMN IF NOT EXISTS provider_id VARCHAR(36) REFERENCES ai_providers(provider_id) ON DELETE SET NULL;
ALTER TABLE ai_configurations ADD COLUMN IF NOT EXISTS api_id VARCHAR(180);
ALTER TABLE ai_configurations ADD COLUMN IF NOT EXISTS tone_of_voice VARCHAR(80) DEFAULT 'Warm & Natural';
ALTER TABLE ai_configurations ADD COLUMN IF NOT EXISTS response_style VARCHAR(80) DEFAULT 'Balanced';

CREATE INDEX IF NOT EXISTS idx_ai_configs_business ON ai_configurations(business_id);

-- 13. ai_comments
CREATE TABLE IF NOT EXISTS ai_comments (
    comment_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    style_label VARCHAR(80) NOT NULL,
    comment_text TEXT NOT NULL,
    language VARCHAR(50) NOT NULL DEFAULT 'English',
    provider_used VARCHAR(60),
    status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'COPIED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    copied_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_comments_business_status ON ai_comments(business_id, status, language, created_at ASC);

-- 14. review_generations
CREATE TABLE IF NOT EXISTS review_generations (
    generation_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    customer_experience TEXT NOT NULL,
    generated_option_1 TEXT NOT NULL,
    generated_option_2 TEXT NOT NULL,
    generated_option_3 TEXT NOT NULL,
    selected_option INTEGER CHECK (selected_option IN (1, 2, 3)),
    edited_review_text TEXT,
    language VARCHAR(50) NOT NULL DEFAULT 'English',
    provider_used VARCHAR(60),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_review_generations_business_created ON review_generations(business_id, created_at DESC);

-- 15. copied_comment_history
CREATE TABLE IF NOT EXISTS copied_comment_history (
    history_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE SET NULL,
    comment_id VARCHAR(36) REFERENCES ai_comments(comment_id) ON DELETE SET NULL,
    style_label VARCHAR(80),
    original_comment TEXT NOT NULL,
    copied_comment TEXT NOT NULL,
    language VARCHAR(50) NOT NULL DEFAULT 'English',
    provider_used VARCHAR(60),
    session_id VARCHAR(100),
    device_code VARCHAR(64),
    copied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE copied_comment_history ADD COLUMN IF NOT EXISTS location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_copied_history_business ON copied_comment_history(business_id, copied_at DESC);

-- 16. engagement_analytics
CREATE TABLE IF NOT EXISTS engagement_analytics (
    analytics_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    parent_b2b_id VARCHAR(36) REFERENCES b2b_accounts(b2b_id) ON DELETE SET NULL,
    location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE SET NULL,
    device_id VARCHAR(36) REFERENCES qr_nfc_devices(device_id) ON DELETE SET NULL,
    event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('PAGE_VISIT', 'QR_SCAN', 'NFC_SCAN', 'AI_GENERATION', 'REVIEW_COPIED', 'GOOGLE_REDIRECT')),
    session_id VARCHAR(100) NOT NULL,
    metadata TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE engagement_analytics ADD COLUMN IF NOT EXISTS parent_b2b_id VARCHAR(36) REFERENCES b2b_accounts(b2b_id) ON DELETE SET NULL;
ALTER TABLE engagement_analytics ADD COLUMN IF NOT EXISTS location_id VARCHAR(36) REFERENCES business_locations(location_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_analytics_business_created ON engagement_analytics(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_b2b ON engagement_analytics(parent_b2b_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON engagement_analytics(event_type);

-- 17. usage_logs
CREATE TABLE IF NOT EXISTS usage_logs (
    usage_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    business_id VARCHAR(36) REFERENCES businesses(business_id) ON DELETE SET NULL,
    metric_type VARCHAR(40) NOT NULL CHECK (metric_type IN ('AI_GENERATION', 'AI_TOKENS', 'SCAN', 'B2C_CREATED', 'NFC_CREATED')),
    quantity INTEGER NOT NULL DEFAULT 1,
    period_month VARCHAR(7) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_account_period ON usage_logs(account_id, metric_type, period_month);

-- 18. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
    log_id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(user_id) ON DELETE SET NULL,
    account_id VARCHAR(36) REFERENCES accounts(account_id) ON DELETE SET NULL,
    business_id VARCHAR(36) REFERENCES businesses(business_id) ON DELETE SET NULL,
    action VARCHAR(120) NOT NULL,
    details TEXT,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS account_id VARCHAR(36) REFERENCES accounts(account_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON audit_logs(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);

-- 19. subscription_plans
CREATE TABLE IF NOT EXISTS subscription_plans (
    plan_id VARCHAR(36) PRIMARY KEY,
    plan_name VARCHAR(120) UNIQUE NOT NULL,
    target_account_type VARCHAR(20) NOT NULL CHECK (target_account_type IN ('B2B', 'B2C')),
    price_monthly_inr INTEGER NOT NULL DEFAULT 0,
    price_yearly_inr INTEGER NOT NULL DEFAULT 0,
    max_b2c_businesses INTEGER NOT NULL DEFAULT 1,
    max_nfc_per_b2c INTEGER NOT NULL DEFAULT 5,
    max_ai_generations_month INTEGER NOT NULL DEFAULT 500,
    max_ai_tokens_month INTEGER NOT NULL DEFAULT 500000,
    max_scans_month INTEGER NOT NULL DEFAULT 5000,
    max_staff_users INTEGER NOT NULL DEFAULT 2,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO subscription_plans (
    plan_id, plan_name, target_account_type, price_monthly_inr, price_yearly_inr,
    max_b2c_businesses, max_nfc_per_b2c, max_ai_generations_month, max_ai_tokens_month, max_scans_month, max_staff_users
) VALUES
    ('plan-b2c-starter', 'B2C Starter', 'B2C', 499, 4990, 1, 5, 500, 300000, 2500, 2),
    ('plan-b2c-growth', 'B2C Growth', 'B2C', 999, 9990, 1, 20, 2000, 1000000, 10000, 5),
    ('plan-b2b-agency', 'B2B Agency Partner', 'B2B', 4999, 49990, 50, 20, 5000, 5000000, 50000, 5),
    ('plan-b2b-enterprise', 'B2B Enterprise', 'B2B', 14999, 149990, 250, 50, 25000, 20000000, 250000, 20)
ON CONFLICT (plan_name) DO NOTHING;

-- 20. account_limits
CREATE TABLE IF NOT EXISTS account_limits (
    limit_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) UNIQUE NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    max_b2c_businesses INTEGER NOT NULL DEFAULT 1,
    max_qr_per_b2c INTEGER NOT NULL DEFAULT 1 CHECK (max_qr_per_b2c = 1),
    max_locations_per_b2c INTEGER NOT NULL DEFAULT 1 CHECK (max_locations_per_b2c = 1),
    max_nfc_per_b2c INTEGER NOT NULL DEFAULT 5,
    max_ai_generations_month INTEGER NOT NULL DEFAULT 500,
    max_ai_tokens_month INTEGER NOT NULL DEFAULT 500000,
    max_scans_month INTEGER NOT NULL DEFAULT 5000,
    max_staff_users INTEGER NOT NULL DEFAULT 2,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. subscriptions
CREATE TABLE IF NOT EXISTS subscriptions (
    subscription_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    plan_id VARCHAR(36) NOT NULL REFERENCES subscription_plans(plan_id),
    billing_cycle VARCHAR(20) NOT NULL DEFAULT 'MONTHLY' CHECK (billing_cycle IN ('MONTHLY', 'YEARLY')),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED', 'SUSPENDED')),
    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_account ON subscriptions(account_id, status);

-- 22. payments (Razorpay orders & verified settlements — never store card/CVV/UPI PIN)
CREATE TABLE IF NOT EXISTS payments (
    payment_id VARCHAR(36) PRIMARY KEY,
    account_id VARCHAR(36) NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    subscription_id VARCHAR(36) REFERENCES subscriptions(subscription_id) ON DELETE SET NULL,
    razorpay_order_id VARCHAR(120) UNIQUE NOT NULL,
    razorpay_payment_id VARCHAR(120),
    razorpay_signature VARCHAR(255),
    amount_paise INTEGER NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_account ON payments(account_id);

-- 23. payment_webhook_events (Idempotency guard against duplicate webhook replays)
CREATE TABLE IF NOT EXISTS payment_webhook_events (
    webhook_id VARCHAR(36) PRIMARY KEY,
    event_id VARCHAR(150) UNIQUE NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload_json TEXT NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe backfill for any existing pre-3tier businesses so no live tenant data is lost
DO $$
DECLARE
    rec RECORD;
    acc_id VARCHAR(36);
    b2c_row_id VARCHAR(36);
    loc_id VARCHAR(36);
BEGIN
    FOR rec IN SELECT * FROM businesses WHERE b2c_id IS NULL LOOP
        acc_id := gen_random_uuid()::text;
        b2c_row_id := gen_random_uuid()::text;
        loc_id := gen_random_uuid()::text;

        INSERT INTO accounts (account_id, account_type, account_name, account_slug, status)
        VALUES (acc_id, 'B2C', rec.business_name, rec.business_slug, rec.status)
        ON CONFLICT (account_slug) DO NOTHING;

        INSERT INTO b2c_accounts (b2c_id, account_id, ownership_type, parent_b2b_id, billing_mode, status)
        VALUES (b2c_row_id, acc_id, 'DIRECT', NULL, 'INDEPENDENT', rec.status)
        ON CONFLICT (b2c_id) DO NOTHING;

        UPDATE businesses SET b2c_id = b2c_row_id WHERE business_id = rec.business_id;

        INSERT INTO business_locations (location_id, b2c_id, business_id, location_name, address, google_review_url)
        VALUES (loc_id, b2c_row_id, rec.business_id, rec.business_name || ' - Primary Location', rec.address, rec.google_review_url)
        ON CONFLICT (business_id) DO NOTHING;

        UPDATE qr_nfc_devices SET location_id = loc_id WHERE business_id = rec.business_id AND location_id IS NULL;

        INSERT INTO account_limits (limit_id, account_id, max_b2c_businesses, max_qr_per_b2c, max_locations_per_b2c, max_nfc_per_b2c, max_ai_generations_month, max_scans_month, max_staff_users)
        VALUES (gen_random_uuid()::text, acc_id, 1, 1, 1, 10, 1000, 5000, 3)
        ON CONFLICT (account_id) DO NOTHING;
    END LOOP;
END $$;
