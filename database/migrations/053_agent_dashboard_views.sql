-- MASTER21: Agent Dashboard Summary Views
-- Database views for Agent Dashboard overview cards with database-derived values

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
        iw.total_withdrawn
    FROM incentive_wallets iw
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
    -- Wallet data
    COALESCE(wd.lifetime_earnings, 0) AS total_incentive_earned,
    COALESCE(wd.direct_member_earnings, 0) AS direct_member_incentives,
    COALESCE(wd.network_earnings, 0) AS network_incentives,
    COALESCE(wd.pending_balance, 0) AS pending_incentive_balance,
    COALESCE(wd.approved_balance, 0) AS approved_incentive_balance,
    COALESCE(wd.available_balance, 0) AS available_incentive_balance,
    COALESCE(wd.reserved_withdrawal_amount, 0) AS reserved_withdrawal_amount,
    COALESCE(wd.total_withdrawn, 0) AS total_withdrawn,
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

-- View: Member directory for agent (direct and indirect)
CREATE OR REPLACE VIEW agent_member_directory AS
SELECT 
    mp.user_id AS member_id,
    u.full_name AS member_name,
    u.email AS member_email,
    u.active AS member_active,
    mp.membership_number,
    mp.phone,
    mp.date_of_birth,
    mp.address,
    mp.district,
    mp.state,
    mp.postal_code,
    mp.registered_via_agent_id,
    ra.full_name AS registering_agent_name,
    mp.registered_via_sub_agent_id,
    sa.full_name AS registering_sub_agent_name,
    ap.parent_agent_id AS parent_agent_id,
    pa.full_name AS parent_agent_name,
    mp.created_at AS registration_date,
    mv.status AS kyc_status,
    mp.incentive_calculated,
    mp.incentive_calculation_version,
    mp.first_month_boundary,
    -- Collection history summary
    COALESCE(fc.collection_count, 0) AS total_collections,
    COALESCE(fc.approved_amount, 0) AS approved_collection_amount,
    COALESCE(fc.pending_amount, 0) AS pending_collection_amount,
    COALESCE(fc.rejected_amount, 0) AS rejected_collection_amount,
    -- Donation history summary
    COALESCE(fd.donation_count, 0) AS total_donations,
    COALESCE(fd.approved_amount, 0) AS approved_donation_amount,
    -- Incentive contribution for registering agent/sub-agent
    COALESCE(il.total_incentive, 0) AS incentive_contribution
FROM member_profiles mp
JOIN users u ON u.id = mp.user_id
LEFT JOIN users ra ON ra.id = mp.registered_via_agent_id
LEFT JOIN users sa ON sa.id = mp.registered_via_sub_agent_id
LEFT JOIN agent_profiles ap ON ap.user_id = mp.registered_via_agent_id
LEFT JOIN users pa ON pa.id = ap.parent_agent_id
LEFT JOIN member_verifications mv ON mv.user_id = mp.user_id
LEFT JOIN (
    SELECT 
        c.payer_id,
        COUNT(*) AS collection_count,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'APPROVED'), 0) AS approved_amount,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'PENDING'), 0) AS pending_amount,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'REJECTED'), 0) AS rejected_amount
    FROM financial_collections c
    WHERE c.status <> 'CANCELLED'
    GROUP BY c.payer_id
) fc ON fc.payer_id = mp.user_id
LEFT JOIN (
    SELECT 
        d.donor_user_id,
        COUNT(*) AS donation_count,
        COALESCE(SUM(d.amount) FILTER (WHERE d.status = 'APPROVED'), 0) AS approved_amount
    FROM financial_donations d
    WHERE d.status <> 'CANCELLED'
    GROUP BY d.donor_user_id
) fd ON fd.donor_user_id = mp.user_id
LEFT JOIN (
    SELECT 
        related_member_id,
        SUM(amount) AS total_incentive
    FROM incentive_ledger
    WHERE related_member_id IS NOT NULL
      AND status = 'APPROVED'
    GROUP BY related_member_id
) il ON il.related_member_id = mp.user_id;

-- View: Sub-Agent directory for parent agent
CREATE OR REPLACE VIEW agent_sub_agent_directory AS
SELECT 
    sap.user_id AS sub_agent_id,
    u.full_name AS sub_agent_name,
    u.email AS sub_agent_email,
    u.active AS sub_agent_active,
    sap.agent_number,
    sap.phone,
    sap.address,
    sap.created_at AS joining_date,
    ap.user_id AS parent_agent_id,
    pa.full_name AS parent_agent_name,
    pa.email AS parent_agent_email,
    mv.status AS kyc_status,
    -- Registered members count
    COALESCE(mem.member_count, 0) AS registered_members,
    -- Collection history
    COALESCE(col.collection_count, 0) AS total_collections,
    COALESCE(col.approved_amount, 0) AS approved_collection_amount,
    -- Incentive earnings
    COALESCE(wd.lifetime_earnings, 0) AS total_incentive_earned,
    COALESCE(wd.direct_member_earnings, 0) AS direct_member_incentives,
    COALESCE(wd.network_earnings, 0) AS network_incentives,
    COALESCE(wd.pending_balance, 0) AS pending_incentive_balance,
    COALESCE(wd.approved_balance, 0) AS approved_incentive_balance,
    COALESCE(wd.available_balance, 0) AS available_incentive_balance,
    COALESCE(wd.reserved_withdrawal_amount, 0) AS reserved_withdrawal_amount,
    COALESCE(wd.total_withdrawn, 0) AS total_withdrawn,
    -- Current incentive rate (from rules)
    COALESCE(ir.rules_json->'ruleC'->>'subAgentPercentFirst20', '9')::INTEGER AS current_incentive_rate_first_month,
    COALESCE(ir.rules_json->'ruleC'->>'subAgentPercentAfter20', '5')::INTEGER AS current_incentive_rate_after_month,
    -- First month progress
    ap.first_month_end,
    ap.sub_agent_member_count_first_month,
    ap.total_sub_agent_member_count,
    -- Pending withdrawals
    COALESCE(wd_pending.pending_count, 0) AS pending_withdrawals,
    COALESCE(wd_pending.pending_amount, 0) AS pending_withdrawal_amount,
    -- Approved withdrawals
    COALESCE(wd_approved.approved_count, 0) AS approved_withdrawals,
    COALESCE(wd_approved.approved_amount, 0) AS approved_withdrawal_amount,
    -- Parent agent's 1% earnings from this sub-agent
    COALESCE(parent_1pct.total_1pct, 0) AS parent_agent_1pct_earnings
FROM agent_profiles sap
JOIN users u ON u.id = sap.user_id
LEFT JOIN agent_profiles ap ON ap.user_id = sap.parent_agent_id
LEFT JOIN users pa ON pa.id = ap.user_id
LEFT JOIN member_verifications mv ON mv.user_id = sap.user_id
LEFT JOIN (
    SELECT registered_via_sub_agent_id, COUNT(*) AS member_count
    FROM member_profiles
    WHERE registered_via_sub_agent_id IS NOT NULL
    GROUP BY registered_via_sub_agent_id
) mem ON mem.registered_via_sub_agent_id = sap.user_id
LEFT JOIN (
    SELECT 
        COALESCE(c.cash_custody_agent_id, sap2.parent_agent_id, c.collector_id) AS sub_agent_id,
        COUNT(*) AS collection_count,
        COALESCE(SUM(c.amount) FILTER (WHERE c.status = 'APPROVED'), 0) AS approved_amount
    FROM financial_collections c
    LEFT JOIN agent_profiles sap2 ON sap2.user_id = c.collector_id
    WHERE c.status <> 'CANCELLED'
      AND c.collector_id IN (SELECT id FROM users WHERE role_code = 'SUB_AGENT')
    GROUP BY COALESCE(c.cash_custody_agent_id, sap2.parent_agent_id, c.collector_id)
) col ON col.sub_agent_id = sap.user_id
LEFT JOIN incentive_wallets wd ON wd.user_id = sap.user_id
LEFT JOIN incentive_rules ir ON ir.version = (SELECT MAX(version) FROM incentive_rules WHERE activated_at IS NOT NULL)
LEFT JOIN (
    SELECT sub_agent_id, COUNT(*) AS pending_count, SUM(requested_amount) AS pending_amount
    FROM withdrawal_requests
    WHERE status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW', 'ADMIN_APPROVED', 'PARENT_FINAL_APPROVAL')
    GROUP BY sub_agent_id
) wd_pending ON wd_pending.sub_agent_id = sap.user_id
LEFT JOIN (
    SELECT sub_agent_id, COUNT(*) AS approved_count, SUM(requested_amount) AS approved_amount
    FROM withdrawal_requests
    WHERE status IN ('APPROVED_FOR_PAYMENT', 'PAID')
    GROUP BY sub_agent_id
) wd_approved ON wd_approved.sub_agent_id = sap.user_id
LEFT JOIN (
    SELECT 
        il.related_sub_agent_id,
        SUM(il.amount) AS total_1pct
    FROM incentive_ledger il
    WHERE il.entry_type = 'PARENT_AGENT_NETWORK'
      AND il.status = 'APPROVED'
    GROUP BY il.related_sub_agent_id
) parent_1pct ON parent_1pct.related_sub_agent_id = sap.user_id;

COMMIT;