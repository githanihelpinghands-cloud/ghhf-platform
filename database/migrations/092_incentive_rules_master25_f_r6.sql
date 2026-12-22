-- MASTER25-F-R6: Updated Incentive Rules per Owner-Approved Financial Policy
-- Corrects registration incentives and adds regular collection incentives
-- Supersedes all conflicting previous incentive policies

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF to_regclass('public.incentive_rules') IS NULL THEN
        RAISE EXCEPTION 'Incentive rules prerequisite missing (migration 050)';
    END IF;
END
$guard$;

-- Update incentive rules to version 2 with corrected policy
INSERT INTO incentive_rules(version, name, description, rules_json, effective_from, created_by)
VALUES (
    2,
    'MASTER25-F-R6 Owner-Approved Incentive Rules',
    'Corrected registration incentives + new regular collection incentives per MASTER25-F-R6. Registration: Direct Agent 10%/5%, Sub-Agent 9%/4% with 20-member threshold. Collection: Direct Agent 5%/2.5%, Sub-Agent 5%/2.5% + Parent 1%.',
    '{
        "ruleA": {
            "description": "Direct Agent Member registration incentive",
            "firstMonthPercent": 10,
            "afterFirstMonthPercent": 5,
            "foundationFirstMonthPercent": 90,
            "foundationAfterFirstMonthPercent": 95,
            "memberLimit": null
        },
        "ruleB": {
            "description": "Initial Sub-Agent registration incentive (one-time)",
            "parentAgentPercent": 1,
            "subAgentPercent": 9,
            "foundationPercent": 90,
            "oneTimeOnly": true
        },
        "ruleC": {
            "description": "Sub-Agent Member registrations during first 30 days",
            "parentAgentPercent": 1,
            "subAgentPercentFirst20": 9,
            "subAgentPercentAfter20": 4,
            "foundationFirst20Percent": 90,
            "foundationAfter20Percent": 95,
            "threshold": 20,
            "firstMonthOnly": true
        },
        "ruleD": {
            "description": "Sub-Agent Member registrations after first 30 days",
            "parentAgentPercent": 1,
            "subAgentPercent": 4,
            "foundationPercent": 95
        },
        "ruleE": {
            "description": "Direct Agent regular collection incentive",
            "firstMonthPercent": 5,
            "afterFirstMonthPercent": 2.5,
            "foundationFirstMonthPercent": 95,
            "foundationAfterFirstMonthPercent": 97.5
        },
        "ruleF": {
            "description": "Sub-Agent regular collection incentive",
            "firstMonthPercent": 5,
            "afterFirstMonthPercent": 2.5,
            "parentAgentPercent": 1,
            "foundationFirstMonthPercent": 94,
            "foundationAfterFirstMonthPercent": 96.5
        },
        "paymentClassification": {
            "initialRegistration": "REGISTRATION_INCENTIVE",
            "regularCollection": "COLLECTION_INCENTIVE",
            "memberLinkedDonation": "COLLECTION_INCENTIVE",
            "annualRenewal": "COLLECTION_INCENTIVE",
            "nonMemberDonation": "NO_INCENTIVE"
        },
        "unresolved": []
    }'::jsonb,
    CURRENT_DATE,
    NULL
) ON CONFLICT (version) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    rules_json = EXCLUDED.rules_json,
    effective_from = EXCLUDED.effective_from,
    created_by = EXCLUDED.created_by;

-- Record version history
INSERT INTO incentive_rule_versions(version, previous_version, change_summary, changed_by)
VALUES (
    2, 1,
    'MASTER25-F-R6: Corrected registration incentives (Sub-Agent 4% after 20 members/30 days, Foundation 95%) and added regular collection incentives (Rule E: Direct Agent 5%/2.5%, Rule F: Sub-Agent 5%/2.5% + Parent 1%). Payment classification rules added.',
    NULL
) ON CONFLICT DO NOTHING;

-- Add payment classification tracking to member_profiles
ALTER TABLE member_profiles
ADD COLUMN IF NOT EXISTS initial_registration_amount NUMERIC(14,2),
ADD COLUMN IF NOT EXISTS registration_incentive_calculated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS registration_incentive_version INTEGER;

-- Add collection incentive tracking
ALTER TABLE financial_collections
ADD COLUMN IF NOT EXISTS incentive_classification TEXT CHECK (incentive_classification IN (
    'REGISTRATION_INCENTIVE',
    'COLLECTION_INCENTIVE',
    'NO_INCENTIVE'
)),
ADD COLUMN IF NOT EXISTS incentive_calculated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS incentive_calculation_version INTEGER,
ADD COLUMN IF NOT EXISTS agent_activation_date DATE,
ADD COLUMN IF NOT EXISTS sub_agent_activation_date DATE;

-- Add indexes for incentive queries
CREATE INDEX IF NOT EXISTS financial_collections_incentive_class_idx ON financial_collections(incentive_classification);
CREATE INDEX IF NOT EXISTS financial_collections_incentive_calc_idx ON financial_collections(incentive_calculated);
CREATE INDEX IF NOT EXISTS member_profiles_reg_incentive_idx ON member_profiles(registration_incentive_calculated);

COMMIT;
