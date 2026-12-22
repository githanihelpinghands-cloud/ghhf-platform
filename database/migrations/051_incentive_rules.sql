-- MASTER21: Configurable Incentive Calculation Rules
-- Versioned incentive rules with calculation preview capability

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

-- Incentive Calculation Preview table - for testing rules before activation
CREATE TABLE incentive_calculation_previews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rules_version INTEGER NOT NULL REFERENCES incentive_rules(version),
    scenario_name TEXT NOT NULL,
    scenario_parameters JSONB NOT NULL,
    calculation_result JSONB NOT NULL,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Incentive Calculation Queue - for async processing of registrations
CREATE TABLE incentive_calculation_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trigger_type TEXT NOT NULL CHECK (trigger_type IN (
        'MEMBER_REGISTRATION',
        'SUB_AGENT_REGISTRATION',
        'MEMBER_RENEWAL',
        'DONATION_RECEIVED',
        'MANUAL_RECALCULATION'
    )),
    source_user_id UUID NOT NULL REFERENCES users(id), -- The member or sub-agent who triggered this
    calculating_for_user_id UUID NOT NULL REFERENCES users(id), -- The agent/sub-agent who earns incentive
    rules_version INTEGER NOT NULL REFERENCES incentive_rules(version),
    base_amount NUMERIC(14,2) NOT NULL,
    calculated_amount NUMERIC(14,2),
    status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'DUPLICATE')),
    error_message TEXT,
    idempotency_key TEXT UNIQUE,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX incentive_calc_queue_status_idx ON incentive_calculation_queue(status);
CREATE INDEX incentive_calc_queue_calculating_for_idx ON incentive_calculation_queue(calculating_for_user_id);
CREATE INDEX incentive_calc_queue_source_idx ON incentive_calculation_queue(source_user_id);
CREATE INDEX incentive_calc_queue_idempotency_idx ON incentive_calculation_queue(idempotency_key);

-- Function to calculate incentive for direct member registration (Rule A)
CREATE OR REPLACE FUNCTION calculate_direct_member_incentive(
    p_agent_id UUID,
    p_member_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 1
) RETURNS NUMERIC LANGUAGE plpgsql AS $$
DECLARE
    v_agent RECORD;
    v_rules JSONB;
    v_percent NUMERIC;
    v_incentive NUMERIC;
BEGIN
    -- Get agent profile with joining date
    SELECT u.id, u.created_at AS agent_joining_date
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_agent_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN 0;
    END IF;
    
    -- Get active rules
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN 0; -- Rules not activated
    END IF;
    
    -- Determine if within first month
    IF CURRENT_DATE <= (v_agent.agent_joining_date + INTERVAL '30 days')::DATE THEN
        v_percent := COALESCE((v_rules->'ruleA'->>'firstMonthPercent')::NUMERIC, 10);
    ELSE
        v_percent := COALESCE((v_rules->'ruleA'->>'afterFirstMonthPercent')::NUMERIC, 5);
    END IF;
    
    v_incentive := (p_registration_amount * v_percent / 100)::NUMERIC(14,2);
    RETURN v_incentive;
END $$;

-- Function to calculate incentive for sub-agent registration (Rule B)
CREATE OR REPLACE FUNCTION calculate_sub_agent_registration_incentive(
    p_parent_agent_id UUID,
    p_sub_agent_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 1
) RETURNS TABLE(parent_agent_incentive NUMERIC, sub_agent_incentive NUMERIC, foundation_incentive NUMERIC) LANGUAGE plpgsql AS $$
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
        RETURN QUERY SELECT 0, 0, 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleB'->>'parentAgentPercent')::NUMERIC, 1);
    v_sub_pct := COALESCE((v_rules->'ruleB'->>'subAgentPercent')::NUMERIC, 9);
    v_foundation_pct := COALESCE((v_rules->'ruleB'->>'foundationPercent')::NUMERIC, 90);
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2);
END $$;

-- Function to calculate incentive for sub-agent member registration (Rules C & D)
CREATE OR REPLACE FUNCTION calculate_sub_agent_member_incentive(
    p_parent_agent_id UUID,
    p_sub_agent_id UUID,
    p_member_id UUID,
    p_registration_amount NUMERIC,
    p_rules_version INTEGER DEFAULT 1
) RETURNS TABLE(parent_agent_incentive NUMERIC, sub_agent_incentive NUMERIC, foundation_incentive NUMERIC) LANGUAGE plpgsql AS $$
DECLARE
    v_sub_agent RECORD;
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_threshold INTEGER;
    v_within_first_month BOOLEAN;
    v_member_count INTEGER;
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
        RETURN QUERY SELECT 0, 0, 0;
        RETURN;
    END IF;
    
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleC'->>'parentAgentPercent')::NUMERIC, 1);
    v_threshold := COALESCE((v_rules->'ruleC'->>'threshold')::INTEGER, 20);
    v_within_first_month := CURRENT_DATE <= COALESCE(v_sub_agent.first_month_end, (v_sub_agent.sub_agent_joining_date + INTERVAL '30 days')::DATE);
    
    IF v_within_first_month THEN
    v_member_count := COALESCE(v_sub_agent.sub_agent_member_count_first_month, 0) + 1; -- +1 for current registration
    
    -- First 19 eligible Member additions receive 9%; Member 20 onward receives 5%
    -- (threshold = 20, strictly-less-than comparison).
    IF v_member_count < v_threshold THEN
        v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentFirst20')::NUMERIC, 9);
    ELSE
        v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentAfter20')::NUMERIC, 5);
    END IF;

        v_foundation_pct := 100 - v_parent_pct - v_sub_pct;
    ELSE
        -- Rule D: After first month
        v_sub_pct := COALESCE((v_rules->'ruleD'->>'subAgentPercent')::NUMERIC, 5);
        v_parent_pct := COALESCE((v_rules->'ruleD'->>'parentAgentPercent')::NUMERIC, 1);
        v_foundation_pct := COALESCE((v_rules->'ruleD'->>'foundationPercent')::NUMERIC, 94);
    END IF;
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2);
END $$;

-- Function to process incentive calculation queue
CREATE OR REPLACE FUNCTION process_incentive_calculation(p_queue_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_queue RECORD;
    v_parent_agent_id UUID;
    v_amount NUMERIC;
    v_calc_result RECORD;
    v_ledger_entry RECORD;
    v_within_first_month BOOLEAN;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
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
                -- Resolve the registering agent/sub-agent from the member profile.
                -- The queue row's calculating_for_user_id is authoritative (set by the
                -- registration trigger) and must not be overwritten here.
                SELECT registered_via_agent_id
                INTO v_parent_agent_id
                FROM member_profiles
                WHERE user_id = v_queue.source_user_id;
                
                IF v_queue.calculating_for_user_id IS NOT NULL THEN
                    -- Registered via sub-agent
                    SELECT * INTO v_calc_result
                    FROM calculate_sub_agent_member_incentive(
                        v_parent_agent_id,
                        v_queue.calculating_for_user_id,
                        v_queue.source_user_id,
                        v_queue.base_amount,
                        v_queue.rules_version
                    );

                    -- Derive first-month boundary and effective percentages from a single
                    -- calculation source so ledger metadata matches the posted amounts.
                    SELECT (CURRENT_DATE <= COALESCE(ap.first_month_end, (u.created_at + INTERVAL '30 days')::DATE))
                    INTO v_within_first_month
                    FROM users u
                    JOIN agent_profiles ap ON ap.user_id = u.id
                    WHERE u.id = v_queue.calculating_for_user_id;

                    v_parent_pct := CASE
                        WHEN v_queue.base_amount > 0 THEN (v_calc_result.parent_agent_incentive * 100 / v_queue.base_amount)
                        ELSE 0
                    END;
                    v_sub_pct := CASE
                        WHEN v_queue.base_amount > 0 THEN (v_calc_result.sub_agent_incentive * 100 / v_queue.base_amount)
                        ELSE 0
                    END;

                    -- Parent agent gets 1%
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'PARENT_AGENT_NETWORK', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.parent_agent_incentive, 'INR', 'PENDING',
                        jsonb_build_object('rule', 'C_or_D', 'parent_percent', v_parent_pct),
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
                        v_calc_result.sub_agent_incentive, 'INR', 'PENDING',
                        jsonb_build_object('rule', CASE WHEN v_within_first_month THEN 'C' ELSE 'D' END, 'sub_agent_percent', v_sub_pct),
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
                    
                ELSIF v_parent_agent_id IS NOT NULL THEN
                    -- Registered directly via agent (Rule A)
                    v_amount := calculate_direct_member_incentive(
                        v_parent_agent_id, v_queue.source_user_id, v_queue.base_amount, v_queue.rules_version
                    );
                    
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'DIRECT_MEMBER_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_amount, 'INR', 'PENDING',
                        jsonb_build_object('rule', 'A', 'percent', CASE 
                            WHEN (SELECT u.created_at FROM users u WHERE u.id = v_parent_agent_id) + INTERVAL '30 days' >= CURRENT_DATE 
                            THEN (SELECT rules_json->'ruleA'->>'firstMonthPercent' FROM incentive_rules WHERE version = v_queue.rules_version)::NUMERIC
                            ELSE (SELECT rules_json->'ruleA'->>'afterFirstMonthPercent' FROM incentive_rules WHERE version = v_queue.rules_version)::NUMERIC
                        END),
                        'Direct member registration incentive',
                        v_queue.source_user_id, v_queue.rules_version, v_parent_agent_id
                    );
                    
                    UPDATE incentive_wallets
                    SET direct_member_earnings = direct_member_earnings + v_amount,
                        pending_balance = pending_balance + v_amount,
                        lifetime_earnings = lifetime_earnings + v_amount,
                        updated_at = NOW()
                    WHERE user_id = v_parent_agent_id;
                END IF;
                
                -- Mark member as incentive calculated
                UPDATE member_profiles
                SET incentive_calculated = TRUE,
                    incentive_calculation_version = v_queue.rules_version,
                    first_month_boundary = CASE 
                        WHEN v_queue.calculating_for_user_id IS NOT NULL THEN 
                            (SELECT first_month_end FROM agent_profiles WHERE user_id = v_queue.calculating_for_user_id)
                        ELSE 
                            (SELECT u.created_at + INTERVAL '30 days' FROM users u WHERE u.id = v_parent_agent_id)::DATE
                    END
                WHERE user_id = v_queue.source_user_id;
                
            WHEN 'SUB_AGENT_REGISTRATION' THEN
                -- Get parent agent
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
                    v_calc_result.parent_agent_incentive, 'INR', 'PENDING',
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
                    v_calc_result.sub_agent_incentive, 'INR', 'PENDING',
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

-- Trigger to queue incentive calculation on member registration
CREATE OR REPLACE FUNCTION queue_member_registration_incentive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_agent_id UUID;
    v_sub_agent_id UUID;
    v_rules_version INTEGER;
    v_base_amount NUMERIC := 1000; -- Default base amount, should be configurable
    v_idempotency_key TEXT;
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.registered_via_agent_id IS NOT NULL AND OLD.registered_via_agent_id IS NULL) THEN
        v_agent_id := NEW.registered_via_agent_id;
        v_sub_agent_id := NEW.registered_via_sub_agent_id;
        
        SELECT MAX(version) INTO v_rules_version FROM incentive_rules WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW; -- Rules not activated
        END IF;
        
        v_idempotency_key := 'member_reg_' || NEW.user_id || '_v' || v_rules_version;
        
        IF v_sub_agent_id IS NOT NULL THEN
            -- Queue a single calculation for the sub-agent. Processing credits the
            -- parent agent 1% and the sub-agent share together, so a separate parent
            -- row would double-count. The idempotency key guarantees one row per
            -- member per rules version (duplicate/concurrent registration safe).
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

-- Trigger to queue incentive calculation on sub-agent registration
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
        
        SELECT MAX(version) INTO v_rules_version FROM incentive_rules WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW;
        END IF;
        
        v_idempotency_key := 'sub_agent_reg_' || NEW.user_id || '_v' || v_rules_version;
        
        INSERT INTO incentive_calculation_queue (
            trigger_type, source_user_id, calculating_for_user_id, rules_version,
            base_amount, idempotency_key
        ) VALUES (
            'SUB_AGENT_REGISTRATION', NEW.user_id, NEW.user_id, v_rules_version,
            v_base_amount, v_idempotency_key
        ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        
        -- Initialize first month tracking for new sub-agent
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