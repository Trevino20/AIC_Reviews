-- PostgreSQL Production Schema for ReviewPulse AI Multi-Tenant Platform

CREATE TABLE IF NOT EXISTS roles (
    role_id INTEGER PRIMARY KEY,
    role_name VARCHAR(50) UNIQUE NOT NULL
);

INSERT INTO roles (role_id, role_name) VALUES
    (1, 'SUPER_ADMIN'),
    (2, 'BUSINESS_ADMIN'),
    (3, 'BUSINESS_STAFF'),
    (4, 'CUSTOMER')
ON CONFLICT (role_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS businesses (
    business_id VARCHAR(36) PRIMARY KEY,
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
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_businesses_slug ON businesses(business_slug);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status);

CREATE TABLE IF NOT EXISTS users (
    user_id VARCHAR(36) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(180) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(role_id),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);

CREATE TABLE IF NOT EXISTS business_users (
    id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_users_business ON business_users(business_id);
CREATE INDEX IF NOT EXISTS idx_business_users_user ON business_users(user_id);

CREATE TABLE IF NOT EXISTS ai_configurations (
    configuration_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) UNIQUE NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    provider VARCHAR(60) NOT NULL DEFAULT 'local_ai',
    api_id VARCHAR(180),
    api_endpoint TEXT,
    encrypted_api_key TEXT,
    api_key_hint VARCHAR(32),
    model_name VARCHAR(120) NOT NULL DEFAULT 'gpt-4o-mini',
    system_prompt TEXT NOT NULL,
    business_prompt TEXT NOT NULL,
    temperature DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    max_tokens INTEGER NOT NULL DEFAULT 600,
    language VARCHAR(50) NOT NULL DEFAULT 'English',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ai_configurations ADD COLUMN IF NOT EXISTS api_id VARCHAR(180);

CREATE INDEX IF NOT EXISTS idx_ai_configs_business ON ai_configurations(business_id);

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

CREATE TABLE IF NOT EXISTS copied_comment_history (
    history_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_copied_history_business ON copied_comment_history(business_id, copied_at DESC);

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

CREATE TABLE IF NOT EXISTS qr_nfc_devices (
    device_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    device_type VARCHAR(10) NOT NULL CHECK (device_type IN ('QR', 'NFC')),
    device_label VARCHAR(150) NOT NULL,
    device_code VARCHAR(64) UNIQUE NOT NULL,
    redirect_url TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
    scan_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qrnfc_business ON qr_nfc_devices(business_id);
CREATE INDEX IF NOT EXISTS idx_qrnfc_code ON qr_nfc_devices(device_code);

CREATE TABLE IF NOT EXISTS engagement_analytics (
    analytics_id VARCHAR(36) PRIMARY KEY,
    business_id VARCHAR(36) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    device_id VARCHAR(36) REFERENCES qr_nfc_devices(device_id) ON DELETE SET NULL,
    event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('PAGE_VISIT', 'QR_SCAN', 'NFC_SCAN', 'AI_GENERATION', 'REVIEW_COPIED', 'GOOGLE_REDIRECT')),
    session_id VARCHAR(100) NOT NULL,
    metadata TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_business_created ON engagement_analytics(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON engagement_analytics(event_type);

CREATE TABLE IF NOT EXISTS audit_logs (
    log_id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(user_id) ON DELETE SET NULL,
    business_id VARCHAR(36) REFERENCES businesses(business_id) ON DELETE SET NULL,
    action VARCHAR(120) NOT NULL,
    details TEXT,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON audit_logs(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
