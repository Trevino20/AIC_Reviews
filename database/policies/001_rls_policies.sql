-- Supabase Row Level Security (RLS) Policies for Multi-Tenant Isolation
-- Note: Express backend connects using service/postgres role with server-side RBAC,
-- while RLS prevents any direct Supabase client query from crossing tenant boundaries.

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE b2b_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE b2c_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_nfc_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE copied_comment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- Helper: current authenticated user's account IDs from account_members
CREATE OR REPLACE FUNCTION current_user_account_ids() RETURNS SETOF VARCHAR AS $$
    SELECT account_id FROM account_members WHERE user_id = auth.uid()::text AND status = 'ACTIVE';
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Helper: current authenticated user is Super Admin
CREATE OR REPLACE FUNCTION is_super_admin() RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM users WHERE user_id = auth.uid()::text AND role_id = 1 AND status = 'ACTIVE'
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

DROP POLICY IF EXISTS p_accounts_isolation ON accounts;
CREATE POLICY p_accounts_isolation ON accounts
    FOR ALL USING (is_super_admin() OR account_id IN (SELECT current_user_account_ids()));

DROP POLICY IF EXISTS p_b2b_isolation ON b2b_accounts;
CREATE POLICY p_b2b_isolation ON b2b_accounts
    FOR ALL USING (is_super_admin() OR account_id IN (SELECT current_user_account_ids()));

DROP POLICY IF EXISTS p_b2c_isolation ON b2c_accounts;
CREATE POLICY p_b2c_isolation ON b2c_accounts
    FOR ALL USING (
        is_super_admin()
        OR account_id IN (SELECT current_user_account_ids())
        OR parent_b2b_id IN (
            SELECT b2b_id FROM b2b_accounts WHERE account_id IN (SELECT current_user_account_ids())
        )
    );

DROP POLICY IF EXISTS p_businesses_isolation ON businesses;
CREATE POLICY p_businesses_isolation ON businesses
    FOR ALL USING (
        is_super_admin()
        OR b2c_id IN (
            SELECT b2c_id FROM b2c_accounts
            WHERE account_id IN (SELECT current_user_account_ids())
               OR parent_b2b_id IN (
                   SELECT b2b_id FROM b2b_accounts WHERE account_id IN (SELECT current_user_account_ids())
               )
        )
    );

DROP POLICY IF EXISTS p_locations_isolation ON business_locations;
CREATE POLICY p_locations_isolation ON business_locations
    FOR ALL USING (
        is_super_admin()
        OR business_id IN (SELECT business_id FROM businesses)
    );

DROP POLICY IF EXISTS p_devices_isolation ON qr_nfc_devices;
CREATE POLICY p_devices_isolation ON qr_nfc_devices
    FOR ALL USING (
        is_super_admin()
        OR business_id IN (SELECT business_id FROM businesses)
    );

DROP POLICY IF EXISTS p_ai_configs_isolation ON ai_configurations;
CREATE POLICY p_ai_configs_isolation ON ai_configurations
    FOR ALL USING (
        is_super_admin()
        OR business_id IN (SELECT business_id FROM businesses)
    );

DROP POLICY IF EXISTS p_copied_history_isolation ON copied_comment_history;
CREATE POLICY p_copied_history_isolation ON copied_comment_history
    FOR ALL USING (
        is_super_admin()
        OR business_id IN (SELECT business_id FROM businesses)
    );

DROP POLICY IF EXISTS p_analytics_isolation ON engagement_analytics;
CREATE POLICY p_analytics_isolation ON engagement_analytics
    FOR ALL USING (
        is_super_admin()
        OR business_id IN (SELECT business_id FROM businesses)
    );

DROP POLICY IF EXISTS p_limits_isolation ON account_limits;
CREATE POLICY p_limits_isolation ON account_limits
    FOR ALL USING (is_super_admin() OR account_id IN (SELECT current_user_account_ids()));

DROP POLICY IF EXISTS p_subscriptions_isolation ON subscriptions;
CREATE POLICY p_subscriptions_isolation ON subscriptions
    FOR ALL USING (is_super_admin() OR account_id IN (SELECT current_user_account_ids()));

DROP POLICY IF EXISTS p_payments_isolation ON payments;
CREATE POLICY p_payments_isolation ON payments
    FOR ALL USING (is_super_admin() OR account_id IN (SELECT current_user_account_ids()));
