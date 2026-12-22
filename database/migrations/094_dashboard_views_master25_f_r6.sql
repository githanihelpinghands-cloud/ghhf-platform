-- MASTER25-F-R6: Updated Agent Dashboard Views with Separated Incentive Breakdowns
-- Adds registration vs collection incentive separation to dashboard views

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF to_regclass('public.incentive_wallets') IS NULL THEN
        RAISE EXCEPTION 'Incentive wallets prerequisite missing (migration 050)';
    END IF;

    IF to_regclass('public.financial_collections') IS NULL THEN
        RAISE EXCEPTION 'Financial collections prerequisite missing';
    END IF;
END
$guard$;

-- Drop and recreate the view to allow column changes
DROP VIEW IF EXISTS agent_dashboard_summary;

-- View: Agent Dashboard Summary for a specific agent
CREATE OR REPLACE VIEW agent_dashboard_summary AS
WITH agent_data AS (
    SELECT 
        u.id AS agent_id,
        u.full_name AS agent_name,
        u.email AS agent_email,
        ap.agent_number,
        ap.parent_agent_id,
        ap.area_id,
        ap.level_id,
        ap.created_at AS joining_date,
        u.active AS account_active,
        al.code AS agent_level_code,
        al.name AS agent_level_name,
        a.name AS area_name,
        a.area_type AS area_type,
        a.parent_id AS area_parent_id
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    LEFT JOIN agent_levels al ON al.id = ap.level_id
    LEFT JOIN areas a ON a.id = ap.area_id
    WHERE u.role_code IN ('AGENT', 'SUB_AGENT')
),
direct_members AS (
    SELECT 
        mp.registered_via_agent_id AS agent_id,
        COUNT(*) AS direct_member_count,
        COUNT(*) FILTER (WHERE mp.incentive_calculated) AS direct_member_incentive_calculated
    FROM member_profiles mp
    WHERE mp.registered_via_agent_id IS NOT NULL
    GROUP BY mp.registered_via_agent_id
),
indirect_members AS (
    SELECT 
        ap.parent_agent_id AS agent_id,
        COUNT(DISTINCT mp.user_id) AS indirect_member_count
    FROM member_profiles mp
    JOIN agent_profiles sap ON sap.user_id = mp.registered_via_agent_id
    JOIN agent_profiles ap ON ap.user_id = sap.parent_agent_id
    WHERE mp.registered_via_agent_id IS NOT NULL
      AND sap.parent_agent_id IS NOT NULL
    GROUP BY ap.parent_agent_id
),
sub_agents AS (
    SELECT 
        ap.parent_agent_id AS agent_id,
        COUNT(*) AS total_sub_agents,
        COUNT(*) FILTER (WHERE u.active) AS active_sub_agents
    FROM agent_profiles ap
    JOIN users u ON u.id = ap.user_id
    WHERE ap.parent_agent_id IS NOT NULL
    GROUP BY ap.parent_agent_id
),
agent_collections AS (
    SELECT 
        COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id) AS agent_id,
        COUNT(*) AS total_collections,
        COUNT(*) FILTER (WHERE c.status = 'PENDING') AS pending_collections,
        COUNT(*) FILTER (WHERE c.status = 'VERIFIED') AS verified_collections,
        COUNT(*) FILTER (WHERE c.status = 'APPROVED') AS approved_collections,
        COUNT(*) FILTER (WHERE c.status = 'REJECTED') AS rejected_collections,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status IN ('VERIFIED', 'APPROVED')), 0) AS total_collection_amount,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'PENDING'), 0) AS pending_collection_amount,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'APPROVED'), 0) AS approved_collection_amount,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'REJECTED'), 0) AS rejected_collection_amount
    FROM financial_collections c
    LEFT JOIN agent_profiles ap ON ap.user_id = c.collector_id
    WHERE c.status <> 'CANCELLED'
      AND (c.collector_id IN (SELECT id FROM users WHERE role_code IN ('AGENT', 'SUB_AGENT'))
           OR COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) IS NOT NULL)
    GROUP BY COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id)
),
agent_donations AS (
    SELECT 
        COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id) AS agent_id,
        COALESCE(SUM(c.amount) FILTER (WHERE c.category = 'DEATH_DONATION' AND c.status = 'APPROVED'), 0) AS total_death_donation,
        COALESCE(SUM(c.amount) FILTER (WHERE c.category = 'KANYA_DONATION' AND c.status = 'APPROVED'), 0) AS total_kanya_donation
    FROM financial_collections c
    LEFT JOIN agent_profiles ap ON ap.user_id = c.collector_id
    WHERE c.status = 'APPROVED'
      AND c.category IN ('DEATH_DONATION', 'KANYA_DONATION')
      AND (c.collector_id IN (SELECT id FROM users WHERE role_code IN ('AGENT', 'SUB_AGENT'))
           OR COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) IS NOT NULL)
    GROUP BY COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id)
),
wallet_data AS (
    SELECT 
        iw.user_id AS agent_id,
        iw.lifetime_earnings,
        iw.direct_member_earnings,
        iw.network_earnings,
        iw.pending_balance,
        iw.approved_balance,
        iw.available_balance,
        iw.reserved_withdrawal_amount,
        iw.total_withdrawn,
        -- Registration incentive breakdowns (from approved ledger entries)
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'DIRECT_MEMBER_REGISTRATION' AND il.status = 'APPROVED'), 0) AS registration_direct_member_earnings,
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type IN ('SUB_AGENT_MEMBER_REGISTRATION', 'PARENT_AGENT_NETWORK_REGISTRATION') AND il.status = 'APPROVED'), 0) AS registration_network_earnings,
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_REGISTRATION' AND il.source_entity_type = 'SUB_AGENT' AND il.wallet_user_id = iw.user_id AND il.status = 'APPROVED'), 0) AS registration_sub_agent_registration_earnings,
        -- Collection incentive breakdowns (from approved ledger entries)
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'DIRECT_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_direct_agent_earnings,
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_sub_agent_earnings,
        COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'PARENT_AGENT_NETWORK_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_parent_agent_earnings
    FROM incentive_wallets iw
    LEFT JOIN incentive_ledger il ON il.wallet_user_id = iw.user_id
    GROUP BY iw.user_id, iw.lifetime_earnings, iw.direct_member_earnings, iw.network_earnings, iw.pending_balance, iw.approved_balance, iw.available_balance, iw.reserved_withdrawal_amount, iw.total_withdrawn
),
pending_incentive_requests AS (
    SELECT 
        wr.parent_agent_id AS agent_id,
        COUNT(*) AS pending_requests
    FROM withdrawal_requests wr
    WHERE wr.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW', 'ADMIN_APPROVED', 'PARENT_FINAL_APPROVAL')
    GROUP BY wr.parent_agent_id
)
SELECT 
    ad.agent_id,
    ad.agent_name,
    ad.agent_email,
    ad.agent_number,
    ad.joining_date,
    ad.account_active,
    ad.agent_level_code,
    ad.agent_level_name,
    ad.area_name,
    ad.area_type,
    -- Team counts
    COALESCE(dm.direct_member_count, 0) + COALESCE(im.indirect_member_count, 0) AS total_team,
    COALESCE(dm.direct_member_count, 0) AS fixed_team,  -- Direct members = Fixed Team
    COALESCE(im.indirect_member_count, 0) AS regular_team,  -- Indirect members = Regular Team
    COALESCE(sa.total_sub_agents, 0) AS total_sub_agents,
    COALESCE(sa.active_sub_agents, 0) AS active_sub_agents,
    COALESCE(dm.direct_member_count, 0) AS direct_members,
    COALESCE(im.indirect_member_count, 0) AS indirect_members,
    -- Fund/Collection data
    COALESCE(ac.total_collection_amount, 0) AS total_fund,
    COALESCE(ac.total_collections, 0) AS total_collection,
    COALESCE(ac.pending_collections, 0) AS pending_collection,
    COALESCE(ac.approved_collections, 0) AS approved_collection,
    COALESCE(ac.rejected_collections, 0) AS rejected_collection,
    -- Donation data
    COALESCE(adn.total_death_donation, 0) AS total_death_donation,
    COALESCE(adn.total_kanya_donation, 0) AS total_kanya_donation,
    -- Wallet data (legacy combined)
    COALESCE(wd.lifetime_earnings, 0) AS total_incentive_earned,
    COALESCE(wd.direct_member_earnings, 0) AS direct_member_incentives,
    COALESCE(wd.network_earnings, 0) AS network_incentives,
    COALESCE(wd.pending_balance, 0) AS pending_incentive_balance,
    COALESCE(wd.approved_balance, 0) AS approved_incentive_balance,
    COALESCE(wd.available_balance, 0) AS available_incentive_balance,
    COALESCE(wd.reserved_withdrawal_amount, 0) AS reserved_withdrawal_amount,
    COALESCE(wd.total_withdrawn, 0) AS total_withdrawn,
    -- Separated Registration Incentive Breakdowns
    COALESCE(wd.registration_direct_member_earnings, 0) AS registration_direct_member_earnings,
    COALESCE(wd.registration_network_earnings, 0) AS registration_network_earnings,
    COALESCE(wd.registration_sub_agent_registration_earnings, 0) AS registration_sub_agent_registration_earnings,
    -- Separated Collection Incentive Breakdowns
    COALESCE(wd.collection_direct_agent_earnings, 0) AS collection_direct_agent_earnings,
    COALESCE(wd.collection_sub_agent_earnings, 0) AS collection_sub_agent_earnings,
    COALESCE(wd.collection_parent_agent_earnings, 0) AS collection_parent_agent_earnings,
    -- Parent agent network incentive (for sub-agents, this is their parent's 1%)
    COALESCE(wd.network_earnings, 0) AS parent_agent_network_incentive,
    -- Pending incentive approval requests
    COALESCE(pir.pending_requests, 0) AS pending_incentive_approval_requests
FROM agent_data ad
LEFT JOIN direct_members dm ON dm.agent_id = ad.agent_id
LEFT JOIN indirect_members im ON im.agent_id = ad.agent_id
LEFT JOIN sub_agents sa ON sa.agent_id = ad.agent_id
LEFT JOIN agent_collections ac ON ac.agent_id = ad.agent_id
LEFT JOIN agent_donations adn ON adn.agent_id = ad.agent_id
LEFT JOIN wallet_data wd ON wd.agent_id = ad.agent_id
LEFT JOIN pending_incentive_requests pir ON pir.agent_id = ad.agent_id;

COMMIT;
