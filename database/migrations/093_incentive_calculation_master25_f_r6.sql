-- MASTER25-F-R6: Updated Incentive Calculation Functions
-- Implements corrected registration incentives and new regular collection incentives
-- Connects collection approval to automatic incentive processing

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
    
    IF to_regclass('public.incentive_calculation_queue') IS NULL THEN
        RAISE EXCEPTION 'Incentive calculation queue prerequisite missing (migration 051)';
    END IF;
END
$guard$;

-- Add source_entity_id and incentive_classification columns to queue table
ALTER TABLE incentive_calculation_queue 
ADD COLUMN IF NOT EXISTS source_entity_id UUID,
ADD COLUMN IF NOT EXISTS incentive_classification TEXT;

-- Update trigger_type check constraint to include COLLECTION_APPROVAL
ALTER TABLE incentive_calculation_queue 
DROP CONSTRAINT IF EXISTS incentive_calculation_queue_trigger_type_check,
ADD CONSTRAINT incentive_calculation_queue_trigger_type_check 
CHECK (trigger_type = ANY (ARRAY[
    'MEMBER_REGISTRATION', 
    'SUB_AGENT_REGISTRATION', 
    'COLLECTION_APPROVAL',
    'MEMBER_RENEWAL', 
    'DONATION_RECEIVED', 
    'MANUAL_RECALCULATION'
]));

-- Update entry_type check constraint on incentive_ledger
ALTER TABLE incentive_ledger 
DROP CONSTRAINT IF EXISTS incentive_ledger_entry_type_check,
ADD CONSTRAINT incentive_ledger_entry_type_check 
CHECK (entry_type = ANY (ARRAY[
    'DIRECT_MEMBER_REGISTRATION',
    'SUB_AGENT_REGISTRATION', 
    'SUB_AGENT_MEMBER_REGISTRATION',
    'PARENT_AGENT_NETWORK',
    'PARENT_AGENT_NETWORK_REGISTRATION',
    'PARENT_AGENT_NETWORK_COLLECTION',
    'DIRECT_AGENT_COLLECTION',
    'SUB_AGENT_COLLECTION',
    'WITHDRAWAL_RESERVATION',
    'WITHDRAWAL_RELEASE',
    'WITHDRAWAL_COMPLETION',
    'ADJUSTMENT'
]));

-- Update source_entity_type check constraint on incentive_ledger
ALTER TABLE incentive_ledger 
DROP CONSTRAINT IF EXISTS incentive_ledger_source_entity_type_check,
ADD CONSTRAINT incentive_ledger_source_entity_type_check 
CHECK (source_entity_type = ANY (ARRAY[
    'MEMBER', 'SUB_AGENT', 'AGENT', 'COLLECTION', 'WITHDRAWAL_REQUEST', 'MANUAL'
]));

-- Drop triggers first, then functions with changed signatures
DROP TRIGGER IF EXISTS trg_queue_member_incentive ON member_profiles;
DROP TRIGGER IF EXISTS trg_queue_sub_agent_incentive ON agent_profiles;
DROP TRIGGER IF EXISTS trg_queue_collection_incentive ON financial_collections;

DROP FUNCTION IF EXISTS calculate_sub_agent_registration_incentive(UUID, UUID, NUMERIC, INTEGER);
DROP FUNCTION IF EXISTS calculate_direct_member_incentive(UUID, UUID, NUMERIC, INTEGER);
DROP FUNCTION IF EXISTS calculate_sub_agent_member_incentive(UUID, UUID, UUID, NUMERIC, INTEGER);
DROP FUNCTION IF EXISTS process_incentive_calculation(UUID);
DROP FUNCTION IF EXISTS queue_member_registration_incentive();
DROP FUNCTION IF EXISTS queue_sub_agent_registration_incentive();

-- ============================================================
-- RULE A: Direct Agent Member Registration Incentive (Updated)
-- First 30 days: Agent 10%, Foundation 90%
-- After 30 days: Agent 5%, Foundation 95%
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_direct_member_registration_incentive(
    p_agent_id UUID,
    p_member_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 2
) RETURNS TABLE(
    agent_incentive NUMERIC,
    foundation_incentive NUMERIC,
    agent_percent NUMERIC,
    foundation_percent NUMERIC,
    rule_applied TEXT
) LANGUAGE plpgsql AS $$
DECLARE
    v_agent RECORD;
    v_rules JSONB;
    v_within_first_month BOOLEAN;
    v_agent_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_agent_amt NUMERIC;
    v_foundation_amt NUMERIC;
BEGIN
    -- Get agent profile with joining date
    SELECT u.id, u.created_at AS agent_joining_date
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_agent_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    -- Get active rules
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Determine if within first 30 days from agent activation
    v_within_first_month := CURRENT_DATE <= (v_agent.agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_agent_pct := COALESCE((v_rules->'ruleA'->>'firstMonthPercent')::NUMERIC, 10);
        v_foundation_pct := COALESCE((v_rules->'ruleA'->>'foundationFirstMonthPercent')::NUMERIC, 90);
    ELSE
        v_agent_pct := COALESCE((v_rules->'ruleA'->>'afterFirstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleA'->>'foundationAfterFirstMonthPercent')::NUMERIC, 95);
    END IF;
    
    v_agent_amt := (p_registration_amount * v_agent_pct / 100)::NUMERIC(14,2);
    v_foundation_amt := (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2);
    
    RETURN QUERY SELECT 
        v_agent_amt, 
        v_foundation_amt, 
        v_agent_pct, 
        v_foundation_pct,
        CASE WHEN v_within_first_month THEN 'RULE_A_FIRST_MONTH' ELSE 'RULE_A_AFTER_FIRST_MONTH' END;
END $$;

-- ============================================================
-- RULE B: Initial Sub-Agent Registration Incentive (Unchanged)
-- Parent Agent 1%, Sub-Agent 9%, Foundation 90% (one-time)
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_sub_agent_registration_incentive(
    p_parent_agent_id UUID,
    p_sub_agent_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 2
) RETURNS TABLE(
    parent_agent_incentive NUMERIC,
    sub_agent_incentive NUMERIC,
    foundation_incentive NUMERIC,
    parent_percent NUMERIC,
    sub_percent NUMERIC,
    foundation_percent NUMERIC
) LANGUAGE plpgsql AS $$
DECLARE
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
BEGIN
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleB'->>'parentAgentPercent')::NUMERIC, 1);
    v_sub_pct := COALESCE((v_rules->'ruleB'->>'subAgentPercent')::NUMERIC, 9);
    v_foundation_pct := COALESCE((v_rules->'ruleB'->>'foundationPercent')::NUMERIC, 90);
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct;
END $$;

-- ============================================================
-- RULE C & D: Sub-Agent Member Registration Incentive (Updated)
-- First 30 days: 
--   Members 1-20: Sub-Agent 9%, Parent 1%, Foundation 90%
--   Members 21+: Sub-Agent 4%, Parent 1%, Foundation 95%
-- After 30 days: Sub-Agent 4%, Parent 1%, Foundation 95%
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_sub_agent_member_registration_incentive(
    p_parent_agent_id UUID,
    p_sub_agent_id UUID,
    p_member_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 2
) RETURNS TABLE(
    parent_agent_incentive NUMERIC,
    sub_agent_incentive NUMERIC,
    foundation_incentive NUMERIC,
    parent_percent NUMERIC,
    sub_percent NUMERIC,
    foundation_percent NUMERIC,
    rule_applied TEXT,
    member_rank INTEGER
) LANGUAGE plpgsql AS $$
DECLARE
    v_sub_agent RECORD;
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_threshold INTEGER;
    v_within_first_month BOOLEAN;
    v_member_count INTEGER;
    v_rule_name TEXT;
BEGIN
    -- Get sub-agent profile with first month tracking
    SELECT 
        u.id,
        u.created_at AS sub_agent_joining_date,
        ap.first_month_end,
        ap.sub_agent_member_count_first_month
    INTO v_sub_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_sub_agent_id AND u.role_code = 'SUB_AGENT';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'NOT_FOUND', 0;
        RETURN;
    END IF;
    
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'RULES_INACTIVE', 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleC'->>'parentAgentPercent')::NUMERIC, 1);
    v_threshold := COALESCE((v_rules->'ruleC'->>'threshold')::INTEGER, 20);
    
    -- Determine first month boundary (use stored first_month_end or calculate from joining date)
    v_within_first_month := CURRENT_DATE <= COALESCE(v_sub_agent.first_month_end, (v_sub_agent.sub_agent_joining_date + INTERVAL '30 days')::DATE);
    
    -- Get current member count for this sub-agent within first month
    v_member_count := COALESCE(v_sub_agent.sub_agent_member_count_first_month, 0) + 1; -- +1 for current registration
    
    IF v_within_first_month THEN
        IF v_member_count <= v_threshold THEN
            -- Members 1-20: Sub-Agent 9%, Parent 1%, Foundation 90%
            v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentFirst20')::NUMERIC, 9);
            v_foundation_pct := COALESCE((v_rules->'ruleC'->>'foundationFirst20Percent')::NUMERIC, 90);
            v_rule_name := 'RULE_C_FIRST_20';
        ELSE
            -- Members 21+: Sub-Agent 4%, Parent 1%, Foundation 95%
            v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentAfter20')::NUMERIC, 4);
            v_foundation_pct := COALESCE((v_rules->'ruleC'->>'foundationAfter20Percent')::NUMERIC, 95);
            v_rule_name := 'RULE_C_AFTER_20';
        END IF;
    ELSE
        -- Rule D: After first month - Sub-Agent 4%, Parent 1%, Foundation 95%
        v_sub_pct := COALESCE((v_rules->'ruleD'->>'subAgentPercent')::NUMERIC, 4);
        v_parent_pct := COALESCE((v_rules->'ruleD'->>'parentAgentPercent')::NUMERIC, 1);
        v_foundation_pct := COALESCE((v_rules->'ruleD'->>'foundationPercent')::NUMERIC, 95);
        v_rule_name := 'RULE_D_AFTER_FIRST_MONTH';
    END IF;
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct,
        v_rule_name,
        v_member_count;
END $$;

-- ============================================================
-- RULE E: Direct Agent Regular Collection Incentive (NEW)
-- First 30 days: Agent 5%, Foundation 95%
-- After 30 days: Agent 2.5%, Foundation 97.5%
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_direct_agent_collection_incentive(
    p_agent_id UUID,
    p_collection_amount NUMERIC,
    p_collection_date DATE,
    p_rules_version INTEGER DEFAULT 2
) RETURNS TABLE(
    agent_incentive NUMERIC,
    foundation_incentive NUMERIC,
    agent_percent NUMERIC,
    foundation_percent NUMERIC,
    rule_applied TEXT
) LANGUAGE plpgsql AS $$
DECLARE
    v_agent RECORD;
    v_rules JSONB;
    v_within_first_month BOOLEAN;
    v_agent_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_agent_amt NUMERIC;
    v_foundation_amt NUMERIC;
BEGIN
    -- Get agent profile with joining date
    SELECT u.id, u.created_at AS agent_joining_date
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_agent_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    -- Get active rules
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Determine if within first 30 days from agent activation
    -- Use collection date (immutable payment timestamp) for rate determination
    v_within_first_month := p_collection_date <= (v_agent.agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_agent_pct := COALESCE((v_rules->'ruleE'->>'firstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleE'->>'foundationFirstMonthPercent')::NUMERIC, 95);
    ELSE
        v_agent_pct := COALESCE((v_rules->'ruleE'->>'afterFirstMonthPercent')::NUMERIC, 2.5);
        v_foundation_pct := COALESCE((v_rules->'ruleE'->>'foundationAfterFirstMonthPercent')::NUMERIC, 97.5);
    END IF;
    
    v_agent_amt := (p_collection_amount * v_agent_pct / 100)::NUMERIC(14,2);
    v_foundation_amt := (p_collection_amount * v_foundation_pct / 100)::NUMERIC(14,2);
    
    RETURN QUERY SELECT 
        v_agent_amt, 
        v_foundation_amt, 
        v_agent_pct, 
        v_foundation_pct,
        CASE WHEN v_within_first_month THEN 'RULE_E_FIRST_MONTH' ELSE 'RULE_E_AFTER_FIRST_MONTH' END;
END $$;

-- ============================================================
-- RULE F: Sub-Agent Regular Collection Incentive (NEW)
-- First 30 days: Sub-Agent 5%, Parent Agent 1%, Foundation 94%
-- After 30 days: Sub-Agent 2.5%, Parent Agent 1%, Foundation 96.5%
-- Parent Agent's 1% is ADDITIONAL to Sub-Agent incentive
-- ============================================================
CREATE OR REPLACE FUNCTION calculate_sub_agent_collection_incentive(
    p_parent_agent_id UUID,
    p_sub_agent_id UUID,
    p_collection_amount NUMERIC,
    p_collection_date DATE,
    p_rules_version INTEGER DEFAULT 2
) RETURNS TABLE(
    parent_agent_incentive NUMERIC,
    sub_agent_incentive NUMERIC,
    foundation_incentive NUMERIC,
    parent_percent NUMERIC,
    sub_percent NUMERIC,
    foundation_percent NUMERIC,
    rule_applied TEXT
) LANGUAGE plpgsql AS $$
DECLARE
    v_sub_agent RECORD;
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_within_first_month BOOLEAN;
    v_rule_name TEXT;
BEGIN
    -- Get sub-agent profile with joining date
    SELECT u.id, u.created_at AS sub_agent_joining_date
    INTO v_sub_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_sub_agent_id AND u.role_code = 'SUB_AGENT';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Parent Agent always gets 1% (additional to sub-agent)
    v_parent_pct := COALESCE((v_rules->'ruleF'->>'parentAgentPercent')::NUMERIC, 1);
    
    -- Determine if within first 30 days from sub-agent activation
    -- Use collection date (immutable payment timestamp) for rate determination
    v_within_first_month := p_collection_date <= (v_sub_agent.sub_agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_sub_pct := COALESCE((v_rules->'ruleF'->>'firstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleF'->>'foundationFirstMonthPercent')::NUMERIC, 94);
        v_rule_name := 'RULE_F_FIRST_MONTH';
    ELSE
        v_sub_pct := COALESCE((v_rules->'ruleF'->>'afterFirstMonthPercent')::NUMERIC, 2.5);
        v_foundation_pct := COALESCE((v_rules->'ruleF'->>'foundationAfterFirstMonthPercent')::NUMERIC, 96.5);
        v_rule_name := 'RULE_F_AFTER_FIRST_MONTH';
    END IF;
    
    RETURN QUERY SELECT
        (p_collection_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_collection_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_collection_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct,
        v_rule_name;
END $$;

-- ============================================================
-- Payment Classification Function (NEW)
-- Determines which incentive category applies to a payment
-- ============================================================
CREATE OR REPLACE FUNCTION classify_payment_for_incentive(
    p_collection_id UUID
) RETURNS TABLE(
    incentive_classification TEXT,
    calculation_base_amount NUMERIC,
    agent_id UUID,
    sub_agent_id UUID,
    member_id UUID,
    collection_date DATE,
    is_initial_registration BOOLEAN
) LANGUAGE plpgsql AS $$
DECLARE
    v_collection RECORD;
    v_agent_activation DATE;
    v_sub_agent_activation DATE;
    v_is_initial_reg BOOLEAN;
    v_collector_role TEXT;
BEGIN
    SELECT 
        c.id, c.payer_id, c.collector_id, c.amount, c.collected_at::DATE AS collection_date,
        c.category, c.cash_custody_agent_id,
        mp.registered_via_agent_id, mp.registered_via_sub_agent_id,
        mp.initial_registration_amount,
        u.created_at AS member_created_at
    INTO v_collection
    FROM financial_collections c
    LEFT JOIN member_profiles mp ON mp.user_id = c.payer_id
    LEFT JOIN users u ON u.id = c.payer_id
    WHERE c.id = p_collection_id AND c.status = 'APPROVED';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'NO_INCENTIVE', 0::NUMERIC, NULL::UUID, NULL::UUID, NULL::UUID, NULL::DATE, FALSE;
        RETURN;
    END IF;
    
    -- Determine collector role
    IF v_collection.collector_id IS NOT NULL THEN
        SELECT u.role_code INTO v_collector_role
        FROM users u WHERE u.id = v_collection.collector_id;
    END IF;
    
    -- Get agent activation date (first ADMIN-authorized activation)
    IF v_collection.collector_id IS NOT NULL AND v_collector_role IN ('AGENT', 'SUB_AGENT') THEN
        SELECT u.created_at INTO v_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.collector_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    END IF;
    
    -- Get sub-agent activation date if applicable
    IF v_collection.registered_via_sub_agent_id IS NOT NULL THEN
        SELECT u.created_at INTO v_sub_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.registered_via_sub_agent_id AND u.role_code = 'SUB_AGENT';
    ELSIF v_collection.cash_custody_agent_id IS NOT NULL THEN
        SELECT u.created_at INTO v_sub_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.cash_custody_agent_id AND u.role_code = 'SUB_AGENT';
    END IF;
    
    -- Determine if this is an initial registration payment
    v_is_initial_reg := FALSE;
    IF v_collection.payer_id IS NOT NULL AND v_collection.initial_registration_amount IS NOT NULL THEN
        IF v_collection.amount = v_collection.initial_registration_amount THEN
            IF NOT EXISTS (
                SELECT 1 FROM financial_collections fc
                WHERE fc.payer_id = v_collection.payer_id
                AND fc.status = 'APPROVED'
                AND fc.id <> v_collection.id
            ) THEN
                v_is_initial_reg := TRUE;
            END IF;
        END IF;
    END IF;
    
    -- Classify payment
    IF v_is_initial_reg THEN
        -- Registration incentive: registering agent/sub-agent gets it
        RETURN QUERY SELECT 
            'REGISTRATION_INCENTIVE',
            v_collection.amount,
            v_collection.registered_via_agent_id,
            v_collection.registered_via_sub_agent_id,
            v_collection.payer_id,
            v_collection.collection_date,
            TRUE;
    ELSIF v_collection.category IN ('MEMBER_COLLECTION', 'REGULAR_COLLECTION') 
       OR (v_collection.payer_id IS NOT NULL AND v_collection.category = 'DONATION') THEN
        -- Collection incentive: the collector gets it
        -- agent_id = collector if collector is AGENT
        -- sub_agent_id = collector if collector is SUB_AGENT
        RETURN QUERY SELECT 
            'COLLECTION_INCENTIVE',
            v_collection.amount,
            CASE WHEN v_collector_role = 'AGENT' THEN v_collection.collector_id
                 WHEN v_collector_role = 'SUB_AGENT' THEN NULL
                 ELSE v_collection.registered_via_agent_id END,
            CASE WHEN v_collector_role = 'SUB_AGENT' THEN v_collection.collector_id
                 WHEN v_collector_role = 'AGENT' THEN NULL
                 ELSE COALESCE(v_collection.registered_via_sub_agent_id, 
                              CASE WHEN v_collection.cash_custody_agent_id IS NOT NULL 
                                   AND (SELECT role_code FROM users WHERE id = v_collection.cash_custody_agent_id) = 'SUB_AGENT'
                                   THEN v_collection.cash_custody_agent_id END) END,
            v_collection.payer_id,
            v_collection.collection_date,
            FALSE;
    ELSIF v_collection.payer_id IS NULL THEN
        -- Non-member donation
        RETURN QUERY SELECT 
            'NO_INCENTIVE',
            0::NUMERIC,
            NULL::UUID, NULL::UUID, NULL::UUID,
            v_collection.collection_date,
            FALSE;
    ELSE
        -- Default to collection incentive for other member payments
        RETURN QUERY SELECT 
            'COLLECTION_INCENTIVE',
            v_collection.amount,
            CASE WHEN v_collector_role = 'AGENT' THEN v_collection.collector_id
                 ELSE v_collection.registered_via_agent_id END,
            CASE WHEN v_collector_role = 'SUB_AGENT' THEN v_collection.collector_id
                 ELSE COALESCE(v_collection.registered_via_sub_agent_id, v_collection.cash_custody_agent_id) END,
            v_collection.payer_id,
            v_collection.collection_date,
            FALSE;
    END IF;
END $$;

-- ============================================================
-- Updated Queue Processing Function
-- Handles both registration and collection incentives
-- ============================================================
CREATE OR REPLACE FUNCTION process_incentive_calculation(p_queue_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_queue RECORD;
    v_parent_agent_id UUID;
    v_amount NUMERIC;
    v_calc_result RECORD;
    v_within_first_month BOOLEAN;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_classification RECORD;
BEGIN
    SELECT * INTO v_queue
    FROM incentive_calculation_queue
    WHERE id = p_queue_id AND status = 'QUEUED'
    FOR UPDATE SKIP LOCKED;
    
    IF NOT FOUND THEN
        RETURN;
    END IF;
    
    UPDATE incentive_calculation_queue
    SET status = 'PROCESSING'
    WHERE id = p_queue_id;
    
    BEGIN
        CASE v_queue.trigger_type
            WHEN 'MEMBER_REGISTRATION' THEN
                -- Registration incentive for new member
                SELECT registered_via_agent_id
                INTO v_parent_agent_id
                FROM member_profiles
                WHERE user_id = v_queue.source_user_id;
                
                IF v_queue.calculating_for_user_id IS NOT NULL THEN
                    -- Registered via sub-agent
                    SELECT * INTO v_calc_result
                    FROM calculate_sub_agent_member_registration_incentive(
                        v_parent_agent_id,
                        v_queue.calculating_for_user_id,
                        v_queue.source_user_id,
                        v_queue.base_amount,
                        v_queue.rules_version
                    );
                    
                    -- Determine first-month boundary
                    SELECT (CURRENT_DATE <= COALESCE(ap.first_month_end, (u.created_at + INTERVAL '30 days')::DATE))
                    INTO v_within_first_month
                    FROM users u
                    JOIN agent_profiles ap ON ap.user_id = u.id
                    WHERE u.id = v_queue.calculating_for_user_id;
                    
                    v_parent_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.parent_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    v_sub_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.sub_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    
                    -- Parent agent gets 1%
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'PARENT_AGENT_NETWORK_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_parent_pct, 'member_rank', v_calc_result.member_rank),
                        'Parent agent 1% from sub-agent member registration',
                        v_queue.source_user_id, v_queue.calculating_for_user_id, v_queue.rules_version, v_parent_agent_id
                    );
                    
                    -- Sub-agent gets their share
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_queue.calculating_for_user_id, 'SUB_AGENT_MEMBER_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_sub_pct, 'member_rank', v_calc_result.member_rank),
                        'Sub-agent incentive from member registration',
                        v_queue.source_user_id, v_queue.calculating_for_user_id, v_queue.rules_version, v_queue.calculating_for_user_id
                    );
                    
                    -- Update sub-agent member count if within first month
                    IF v_within_first_month THEN
                        UPDATE agent_profiles
                        SET sub_agent_member_count_first_month = sub_agent_member_count_first_month + 1,
                            total_sub_agent_member_count = total_sub_agent_member_count + 1
                        WHERE user_id = v_queue.calculating_for_user_id;
                    ELSE
                        UPDATE agent_profiles
                        SET total_sub_agent_member_count = total_sub_agent_member_count + 1
                        WHERE user_id = v_queue.calculating_for_user_id;
                    END IF;
                    
                    -- Mark member as registration incentive calculated
                    UPDATE member_profiles
                    SET registration_incentive_calculated = TRUE,
                        registration_incentive_version = v_queue.rules_version,
                        first_month_boundary = CASE 
                            WHEN v_queue.calculating_for_user_id IS NOT NULL THEN 
                                (SELECT first_month_end FROM agent_profiles WHERE user_id = v_queue.calculating_for_user_id)
                            ELSE 
                                (SELECT u.created_at + INTERVAL '30 days' FROM users u WHERE u.id = v_parent_agent_id)::DATE
                        END
                    WHERE user_id = v_queue.source_user_id;
                    
                ELSIF v_parent_agent_id IS NOT NULL THEN
                    -- Registered directly via agent (Rule A)
                    SELECT * INTO v_calc_result
                    FROM calculate_direct_member_registration_incentive(
                        v_parent_agent_id, v_queue.source_user_id, v_queue.base_amount, v_queue.rules_version
                    );
                    
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'DIRECT_MEMBER_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                        'Direct member registration incentive',
                        v_queue.source_user_id, v_queue.rules_version, v_parent_agent_id
                    );
                    
                    UPDATE incentive_wallets
                    SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                        approved_balance = approved_balance + v_calc_result.agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_parent_agent_id;
                END IF;
                
            WHEN 'COLLECTION_APPROVAL' THEN
                -- Collection incentive (regular collection or member-linked donation)
                -- Classify the payment first
                SELECT * INTO v_classification
                FROM classify_payment_for_incentive(v_queue.source_entity_id);
                
                IF v_classification.incentive_classification = 'NO_INCENTIVE' THEN
                    -- No incentive for this payment (e.g., non-member donation)
                    UPDATE incentive_calculation_queue
                    SET status = 'COMPLETED', processed_at = NOW(), error_message = 'No incentive applicable'
                    WHERE id = p_queue_id;
                    RETURN;
                END IF;
                
                IF v_classification.incentive_classification = 'REGISTRATION_INCENTIVE' THEN
                    -- This shouldn't happen in COLLECTION_APPROVAL trigger, but handle gracefully
                    -- Process as registration incentive
                    IF v_classification.sub_agent_id IS NOT NULL THEN
                        SELECT * INTO v_calc_result
                        FROM calculate_sub_agent_member_registration_incentive(
                            v_classification.agent_id,
                            v_classification.sub_agent_id,
                            v_classification.member_id,
                            v_classification.calculation_base_amount,
                            v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'PARENT_AGENT_NETWORK_REGISTRATION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_calc_result.parent_percent),
                            'Parent agent 1% from member registration payment (collection)',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.sub_agent_id, 'SUB_AGENT_MEMBER_REGISTRATION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_calc_result.sub_percent),
                            'Sub-agent incentive from member registration payment (collection)',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.sub_agent_id
                        );
                        
                    ELSIF v_classification.agent_id IS NOT NULL THEN
                        SELECT * INTO v_calc_result
                        FROM calculate_direct_member_registration_incentive(
                            v_classification.agent_id, v_classification.member_id, 
                            v_classification.calculation_base_amount, v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'DIRECT_MEMBER_REGISTRATION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                            'Direct member registration incentive (collection)',
                            v_classification.member_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                            approved_balance = approved_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                    
                ELSIF v_classification.incentive_classification = 'COLLECTION_INCENTIVE' THEN
                    -- Regular collection incentive
                    IF v_classification.sub_agent_id IS NOT NULL THEN
                        -- Sub-agent collection (Rule F)
                        SELECT * INTO v_calc_result
                        FROM calculate_sub_agent_collection_incentive(
                            v_classification.agent_id,
                            v_classification.sub_agent_id,
                            v_classification.calculation_base_amount,
                            v_classification.collection_date,
                            v_queue.rules_version
                        );
                        
                        -- Parent agent gets 1% (additional)
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'PARENT_AGENT_NETWORK_COLLECTION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_calc_result.parent_percent),
                            'Parent agent 1% from sub-agent collection',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        -- Sub-agent gets their share
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.sub_agent_id, 'SUB_AGENT_COLLECTION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_calc_result.sub_percent),
                            'Sub-agent collection incentive',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.sub_agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET network_earnings = network_earnings + v_calc_result.sub_agent_incentive,
                            approved_balance = approved_balance + v_calc_result.sub_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.sub_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.sub_agent_id;
                        
                        UPDATE incentive_wallets
                        SET network_earnings = network_earnings + v_calc_result.parent_agent_incentive,
                            approved_balance = approved_balance + v_calc_result.parent_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.parent_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                        
                    ELSIF v_classification.agent_id IS NOT NULL THEN
                        -- Direct agent collection (Rule E)
                        SELECT * INTO v_calc_result
                        FROM calculate_direct_agent_collection_incentive(
                            v_classification.agent_id,
                            v_classification.calculation_base_amount,
                            v_classification.collection_date,
                            v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'DIRECT_AGENT_COLLECTION', 'COLLECTION', v_classification.member_id,
                            v_calc_result.agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                            'Direct agent collection incentive',
                            v_classification.member_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                            approved_balance = approved_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                END IF;
                
                -- Mark collection as incentive calculated
                UPDATE financial_collections
                SET incentive_calculated = TRUE,
                    incentive_calculation_version = v_queue.rules_version,
                    incentive_classification = v_classification.incentive_classification
                WHERE id = v_queue.source_entity_id;
                
            WHEN 'SUB_AGENT_REGISTRATION' THEN
                -- Sub-agent registration incentive (Rule B) - unchanged
                SELECT parent_agent_id INTO v_parent_agent_id
                FROM agent_profiles
                WHERE user_id = v_queue.calculating_for_user_id;
                
                SELECT * INTO v_calc_result
                FROM calculate_sub_agent_registration_incentive(
                    v_parent_agent_id,
                    v_queue.calculating_for_user_id,
                    v_queue.base_amount,
                    v_queue.rules_version
                );
                
                -- Parent agent gets 1%
                INSERT INTO incentive_ledger (
                    wallet_user_id, entry_type, source_entity_type, source_entity_id,
                    amount, currency, status, calculation_basis, description,
                    related_sub_agent_id, calculation_rules_version, created_by
                ) VALUES (
                    v_parent_agent_id, 'SUB_AGENT_REGISTRATION', 'SUB_AGENT', v_queue.calculating_for_user_id,
                    v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                    jsonb_build_object('rule', 'B', 'parent_percent', 1),
                    'Parent agent 1% from sub-agent registration',
                    v_queue.calculating_for_user_id, v_queue.rules_version, v_parent_agent_id
                );
                
                -- Sub-agent gets 9% (one-time)
                INSERT INTO incentive_ledger (
                    wallet_user_id, entry_type, source_entity_type, source_entity_id,
                    amount, currency, status, calculation_basis, description,
                    related_sub_agent_id, calculation_rules_version, created_by
                ) VALUES (
                    v_queue.calculating_for_user_id, 'SUB_AGENT_REGISTRATION', 'SUB_AGENT', v_queue.calculating_for_user_id,
                    v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                    jsonb_build_object('rule', 'B', 'sub_agent_percent', 9, 'one_time', true),
                    'Sub-agent initial registration incentive (one-time)',
                    v_queue.calculating_for_user_id, v_queue.rules_version, v_queue.calculating_for_user_id
                );
                
                -- Initialize sub-agent first month tracking
                UPDATE agent_profiles
                SET first_month_end = (created_at + INTERVAL '30 days')::DATE,
                    sub_agent_member_count_first_month = 0
                WHERE user_id = v_queue.calculating_for_user_id;
                
            ELSE
                RAISE EXCEPTION 'Unsupported trigger type: %', v_queue.trigger_type;
        END CASE;
        
        UPDATE incentive_calculation_queue
        SET status = 'COMPLETED', processed_at = NOW()
        WHERE id = p_queue_id;
        
    EXCEPTION WHEN OTHERS THEN
        UPDATE incentive_calculation_queue
        SET status = 'FAILED', error_message = SQLERRM
        WHERE id = p_queue_id;
        RAISE;
    END;
END $$;

-- ============================================================
-- Trigger: Queue incentive calculation on collection approval
-- ============================================================
CREATE OR REPLACE FUNCTION queue_collection_approval_incentive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_rules_version INTEGER;
    v_base_amount NUMERIC;
    v_idempotency_key TEXT;
    v_collector_role TEXT;
    v_calculating_for UUID;
    v_parent_agent_id UUID;
BEGIN
    -- Only process on status change to APPROVED
    IF TG_OP = 'UPDATE' AND OLD.status = 'VERIFIED' AND NEW.status = 'APPROVED' THEN
        -- Get active rules version
        SELECT MAX(version) INTO v_rules_version 
        FROM incentive_rules 
        WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW; -- Rules not activated
        END IF;
        
        v_base_amount := NEW.amount;
        v_idempotency_key := 'coll_approval_' || NEW.id || '_v' || v_rules_version;
        
        -- Determine who gets the incentive
        -- For sub-agent collections, the sub-agent gets collection incentive
        -- For direct agent collections, the agent gets collection incentive
        
        SELECT u.role_code INTO v_collector_role
        FROM users u WHERE u.id = NEW.collector_id;
        
        IF v_collector_role = 'SUB_AGENT' THEN
            -- Sub-agent collection: sub-agent gets collection incentive
            v_calculating_for := NEW.collector_id;
        ELSIF v_collector_role = 'AGENT' THEN
            -- Direct agent collection
            v_calculating_for := NEW.collector_id;
        ELSE
            -- Check cash custody agent
            IF NEW.cash_custody_agent_id IS NOT NULL THEN
                SELECT u.role_code INTO v_collector_role
                FROM users u WHERE u.id = NEW.cash_custody_agent_id;
                
                IF v_collector_role = 'SUB_AGENT' THEN
                    v_calculating_for := NEW.cash_custody_agent_id;
                ELSIF v_collector_role = 'AGENT' THEN
                    v_calculating_for := NEW.cash_custody_agent_id;
                END IF;
            END IF;
        END IF;
        
        IF v_calculating_for IS NOT NULL THEN
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_entity_id, source_user_id, calculating_for_user_id, 
                rules_version, base_amount, idempotency_key
            ) VALUES (
                'COLLECTION_APPROVAL', NEW.id, NEW.payer_id, v_calculating_for,
                v_rules_version, v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        END IF;
    END IF;
    
    RETURN NEW;
END $$;

-- Drop existing trigger if exists and create new one
DROP TRIGGER IF EXISTS trg_queue_collection_incentive ON financial_collections;
CREATE TRIGGER trg_queue_collection_incentive
AFTER UPDATE ON financial_collections
FOR EACH ROW EXECUTE FUNCTION queue_collection_approval_incentive();

-- ============================================================
-- Trigger: Queue member registration incentive (updated for new fields)
-- ============================================================
DROP TRIGGER IF EXISTS trg_queue_member_incentive ON member_profiles;

CREATE OR REPLACE FUNCTION queue_member_registration_incentive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_agent_id UUID;
    v_sub_agent_id UUID;
    v_rules_version INTEGER;
    v_base_amount NUMERIC;
    v_idempotency_key TEXT;
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.registered_via_agent_id IS NOT NULL AND OLD.registered_via_agent_id IS NULL) THEN
        v_agent_id := NEW.registered_via_agent_id;
        v_sub_agent_id := NEW.registered_via_sub_agent_id;
        
        -- Use registration amount if available, otherwise default
        v_base_amount := COALESCE(NEW.registration_amount, 1000);
        
        SELECT MAX(version) INTO v_rules_version FROM incentive_rules WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW; -- Rules not activated
        END IF;
        
        v_idempotency_key := 'member_reg_' || NEW.user_id || '_v' || v_rules_version;
        
        IF v_sub_agent_id IS NOT NULL THEN
            -- Queue for sub-agent (will also credit parent agent 1%)
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_user_id, calculating_for_user_id, rules_version,
                base_amount, idempotency_key
            ) VALUES (
                'MEMBER_REGISTRATION', NEW.user_id, v_sub_agent_id, v_rules_version,
                v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        ELSIF v_agent_id IS NOT NULL THEN
            -- Queue for direct agent
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_user_id, calculating_for_user_id, rules_version,
                base_amount, idempotency_key
            ) VALUES (
                'MEMBER_REGISTRATION', NEW.user_id, v_agent_id, v_rules_version,
                v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_queue_member_incentive
AFTER INSERT OR UPDATE ON member_profiles
FOR EACH ROW EXECUTE FUNCTION queue_member_registration_incentive();

-- ============================================================
-- Trigger: Queue sub-agent registration incentive (unchanged)
-- ============================================================
DROP TRIGGER IF EXISTS trg_queue_sub_agent_incentive ON agent_profiles;

CREATE OR REPLACE FUNCTION queue_sub_agent_registration_incentive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_parent_agent_id UUID;
    v_rules_version INTEGER;
    v_base_amount NUMERIC := 5000; -- Default base amount for sub-agent registration
    v_idempotency_key TEXT;
BEGIN
    IF TG_OP = 'INSERT' AND NEW.parent_agent_id IS NOT NULL THEN
        v_parent_agent_id := NEW.parent_agent_id;
        
        -- Rule B (one-time Sub-Agent registration incentive) is NOT auto-activated.
        -- It requires explicit owner approval of eligibility and monetary basis.
        -- Do NOT queue SUB_AGENT_REGISTRATION incentives automatically.
        
        -- Initialize first month tracking for new sub-agent (always required)
        UPDATE agent_profiles
        SET first_month_end = (NEW.created_at + INTERVAL '30 days')::DATE,
            sub_agent_member_count_first_month = 0
        WHERE user_id = NEW.user_id;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_queue_sub_agent_incentive
AFTER INSERT ON agent_profiles
FOR EACH ROW EXECUTE FUNCTION queue_sub_agent_registration_incentive();

COMMIT;
