-- Production version of classify_payment_for_incentive (no debug output)
-- Fix: agent_id returns Parent Agent when collector is Sub-Agent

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
    
    IF v_collection.collector_id IS NOT NULL THEN
        SELECT u.role_code INTO v_collector_role
        FROM users u WHERE u.id = v_collection.collector_id;
    END IF;
    
    IF v_collection.collector_id IS NOT NULL AND v_collector_role IN ('AGENT', 'SUB_AGENT') THEN
        SELECT u.created_at INTO v_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.collector_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    END IF;
    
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
    
    IF v_is_initial_reg THEN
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
        RETURN QUERY SELECT 
            'COLLECTION_INCENTIVE',
            v_collection.amount,
            CASE WHEN v_collector_role = 'AGENT' THEN v_collection.collector_id
                 WHEN v_collector_role = 'SUB_AGENT' THEN 
                     (SELECT ap.parent_agent_id FROM agent_profiles ap WHERE ap.user_id = v_collection.collector_id)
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
        RETURN QUERY SELECT 
            'NO_INCENTIVE',
            0::NUMERIC,
            NULL::UUID, NULL::UUID, NULL::UUID,
            v_collection.collection_date,
            FALSE;
    ELSE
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
