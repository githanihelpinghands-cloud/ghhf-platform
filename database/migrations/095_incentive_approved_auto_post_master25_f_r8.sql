-- MASTER25-F-R8: Fix process_incentive_calculation to post APPROVED (not PENDING)
-- Fix queue_sub_agent_registration_incentive to not auto-activate Rule B
-- Apply to live ghhf_v2 database

BEGIN;

-- Update process_incentive_calculation function - change all PENDING to APPROVED
-- and pending_balance to approved_balance for auto-credit after collection approval

-- MEMBER_REGISTRATION via sub-agent (Rule C): Parent agent and sub-agent get APPROVED
-- Already fixed in migration 093; applying to live DB:

DROP TRIGGER IF EXISTS trg_queue_collection_incentive ON financial_collections;
DROP TRIGGER IF EXISTS trg_queue_member_incentive ON member_profiles;
DROP TRIGGER IF EXISTS trg_queue_sub_agent_incentive ON agent_profiles;

-- Recreate process_incentive_calculation with APPROVED status
CREATE OR REPLACE FUNCTION process_incentive_calculation(p_queue_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_queue RECORD;
    v_parent_agent_id UUID;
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
                SELECT registered_via_agent_id
                INTO v_parent_agent_id
                FROM member_profiles
                WHERE user_id = v_queue.source_user_id;
                
                IF v_queue.calculating_for_user_id IS NOT NULL THEN
                    -- Registered via sub-agent (Rule C/D)
                    SELECT * INTO v_calc_result
                    FROM calculate_sub_agent_member_registration_incentive(
                        v_parent_agent_id,
                        v_queue.calculating_for_user_id,
                        v_queue.source_user_id,
                        v_queue.base_amount,
                        v_queue.rules_version
                    );
                    
                    SELECT (CURRENT_DATE <= COALESCE(ap.first_month_end, (u.created_at + INTERVAL '30 days')::DATE))
                    INTO v_within_first_month
                    FROM users u
                    JOIN agent_profiles ap ON ap.user_id = u.id
                    WHERE u.id = v_queue.calculating_for_user_id;
                    
                    v_parent_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.parent_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    v_sub_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.sub_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    
                    -- Parent agent gets 1% - APPROVED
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
                    
                    -- Sub-agent gets their share - APPROVED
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
                    -- Registered directly via agent (Rule A) - APPROVED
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
                        available_balance = available_balance + v_calc_result.agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_parent_agent_id;
                END IF;
                
            WHEN 'COLLECTION_APPROVAL' THEN
                SELECT * INTO v_classification
                FROM classify_payment_for_incentive(v_queue.source_entity_id);
                
                IF v_classification.incentive_classification = 'NO_INCENTIVE' THEN
                    UPDATE incentive_calculation_queue
                    SET status = 'COMPLETED', processed_at = NOW(), error_message = 'No incentive applicable'
                    WHERE id = p_queue_id;
                    RETURN;
                END IF;
                
                IF v_classification.incentive_classification = 'REGISTRATION_INCENTIVE' THEN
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
                        
UPDATE incentive_wallets
                    SET direct_member_earnings = direct_member_earnings + v_calc_result.parent_agent_incentive,
                        network_earnings = network_earnings + v_calc_result.parent_agent_incentive,
                        approved_balance = approved_balance + v_calc_result.parent_agent_incentive,
                        available_balance = available_balance + v_calc_result.parent_agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.parent_agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_classification.agent_id;
                    
                    UPDATE incentive_wallets
                    SET network_earnings = network_earnings + v_calc_result.sub_agent_incentive,
                        approved_balance = approved_balance + v_calc_result.sub_agent_incentive,
                        available_balance = available_balance + v_calc_result.sub_agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.sub_agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_classification.sub_agent_id;
                        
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
                            available_balance = available_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                    
                ELSIF v_classification.incentive_classification = 'COLLECTION_INCENTIVE' THEN
                    IF v_classification.sub_agent_id IS NOT NULL THEN
                        -- Rule F: Sub-Agent collection - APPROVED
                        SELECT * INTO v_calc_result
                        FROM calculate_sub_agent_collection_incentive(
                            v_classification.agent_id,
                            v_classification.sub_agent_id,
                            v_classification.calculation_base_amount,
                            v_classification.collection_date,
                            v_queue.rules_version
                        );
                        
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
                            available_balance = available_balance + v_calc_result.sub_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.sub_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.sub_agent_id;
                        
                        UPDATE incentive_wallets
                        SET network_earnings = network_earnings + v_calc_result.parent_agent_incentive,
                            approved_balance = approved_balance + v_calc_result.parent_agent_incentive,
                            available_balance = available_balance + v_calc_result.parent_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.parent_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                        
                    ELSIF v_classification.agent_id IS NOT NULL THEN
                        -- Rule E: Direct Agent collection - APPROVED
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
                            available_balance = available_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                END IF;
                
                UPDATE financial_collections
                SET incentive_calculated = TRUE,
                    incentive_calculation_version = v_queue.rules_version,
                    incentive_classification = v_classification.incentive_classification
                WHERE id = v_queue.source_entity_id;
                
            WHEN 'SUB_AGENT_REGISTRATION' THEN
                -- Rule B: NOT auto-activated. If manually queued, post as APPROVED.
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

-- Recreate queue_sub_agent_registration_incentive - Rule B NOT auto-activated
CREATE OR REPLACE FUNCTION queue_sub_agent_registration_incentive()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_parent_agent_id UUID;
BEGIN
    IF TG_OP = 'INSERT' AND NEW.parent_agent_id IS NOT NULL THEN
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

-- Recreate triggers
CREATE TRIGGER trg_queue_member_incentive
AFTER INSERT OR UPDATE ON member_profiles
FOR EACH ROW EXECUTE FUNCTION queue_member_registration_incentive();

CREATE TRIGGER trg_queue_sub_agent_incentive
AFTER INSERT ON agent_profiles
FOR EACH ROW EXECUTE FUNCTION queue_sub_agent_registration_incentive();

CREATE TRIGGER trg_queue_collection_incentive
AFTER UPDATE ON financial_collections
FOR EACH ROW EXECUTE FUNCTION queue_collection_approval_incentive();

COMMIT;
