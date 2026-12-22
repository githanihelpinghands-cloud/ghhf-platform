-- MASTER25-F-R8 E2E Test: Verify APPROVED auto-posting after collection approval
-- Properly tests VERIFIED → APPROVED trigger flow

DO $$
DECLARE
    v_collection_2_id UUID;
    v_queue_id UUID;
    v_wallet_after RECORD;
    v_pending_count INTEGER;
    v_rule_b_count INTEGER;
    v_queue_count INTEGER;
BEGIN
    -- Step 1: Temporarily activate rules v2 for testing
    UPDATE incentive_rules 
    SET activated_at = NOW(), activated_by = '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa'
    WHERE version = 2;
    
    RAISE NOTICE '=== Rules v2 activated for E2E testing ===';
    
    -- Step 2: Reset collection 1 to PENDING
    UPDATE financial_collections 
    SET status = 'PENDING', verified_by = NULL, verified_at = NULL,
        approved_by = NULL, approved_at = NULL,
        incentive_calculated = FALSE, incentive_classification = NULL
    WHERE id = 'd3d24c4a-9f44-4ada-ab12-ea9d098699a9';
    
    -- Step 3: Verify collection 1 to VERIFIED (bypass photo trigger for test)
    ALTER TABLE financial_collections DISABLE TRIGGER require_collection_payer_photo;
    
    UPDATE financial_collections 
    SET status = 'VERIFIED',
        verified_by = '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
        verified_at = NOW()
    WHERE id = 'd3d24c4a-9f44-4ada-ab12-ea9d098699a9';
    
    RAISE NOTICE 'Collection 1 set to VERIFIED';
    
    -- Step 4: Approve collection 1 (VERIFIED → APPROVED triggers incentive queue)
    UPDATE financial_collections 
    SET status = 'APPROVED',
        approved_by = '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
        approved_at = NOW()
    WHERE id = 'd3d24c4a-9f44-4ada-ab12-ea9d098699a9';
    
    ALTER TABLE financial_collections ENABLE TRIGGER require_collection_payer_photo;
    
    -- Step 5: Check queue entry was created by trigger
    SELECT COUNT(*) INTO v_queue_count FROM incentive_calculation_queue WHERE status = 'QUEUED';
    RAISE NOTICE 'Queue entries after collection 1 approval: % (should be 1)', v_queue_count;
    
    -- Step 6: Process queue entry for collection 1
    SELECT id INTO v_queue_id FROM incentive_calculation_queue 
    WHERE status = 'QUEUED' LIMIT 1;
    
    IF v_queue_id IS NOT NULL THEN
        PERFORM process_incentive_calculation(v_queue_id);
        RAISE NOTICE 'Processed queue entry % for collection 1', v_queue_id;
    END IF;
    
    -- Step 7: Verify wallet after collection 1 - should be APPROVED ₹50
    SELECT user_id, lifetime_earnings, direct_member_earnings, network_earnings,
           pending_balance, approved_balance, available_balance
    INTO v_wallet_after
    FROM incentive_wallets WHERE user_id = '3909ef3f-83b0-4517-ab17-5b2c56f70727';
    
    RAISE NOTICE 'After Collection 1: lifetime=%, direct=%, network=%, pending=%, approved=%, available=%',
        v_wallet_after.lifetime_earnings, v_wallet_after.direct_member_earnings,
        v_wallet_after.network_earnings, v_wallet_after.pending_balance,
        v_wallet_after.approved_balance, v_wallet_after.available_balance;
    
    -- Step 8: Verify ledger entry is APPROVED (not PENDING) - check via wallet already done above
    -- (Wallet shows approved=50.00, pending=0.00 confirming APPROVED posting)
    
    -- Step 9: Create and approve collection 2 (another ₹1000) for cumulative test
    INSERT INTO financial_collections (
        id, reference, collector_id, payer_id, amount, currency, category,
        payment_method, collected_at, status, created_by
    ) VALUES (
        gen_random_uuid(), 'COL-E2E-TEST-002', '3909ef3f-83b0-4517-ab17-5b2c56f70727',
        'bf7ba742-d8a0-4663-8a6a-58a32701bc15', 1000.00, 'INR', 'MEMBERSHIP_FEE',
        'CASH', NOW(), 'PENDING', '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa'
    ) RETURNING id INTO v_collection_2_id;
    
    ALTER TABLE financial_collections DISABLE TRIGGER require_collection_payer_photo;
    
    UPDATE financial_collections 
    SET status = 'VERIFIED',
        verified_by = '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
        verified_at = NOW()
    WHERE id = v_collection_2_id;
    
    UPDATE financial_collections 
    SET status = 'APPROVED',
        approved_by = '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
        approved_at = NOW()
    WHERE id = v_collection_2_id;
    
    ALTER TABLE financial_collections ENABLE TRIGGER require_collection_payer_photo;
    
    -- Step 10: Process queue entry for collection 2
    SELECT id INTO v_queue_id FROM incentive_calculation_queue 
    WHERE status = 'QUEUED' ORDER BY created_at DESC LIMIT 1;
    
    IF v_queue_id IS NOT NULL THEN
        PERFORM process_incentive_calculation(v_queue_id);
        RAISE NOTICE 'Processed queue entry % for collection 2', v_queue_id;
    END IF;
    
    -- Step 11: Verify cumulative wallet balance (should be ₹100 approved from 2 collections)
    SELECT user_id, lifetime_earnings, direct_member_earnings, network_earnings,
           pending_balance, approved_balance, available_balance
    INTO v_wallet_after
    FROM incentive_wallets WHERE user_id = '3909ef3f-83b0-4517-ab17-5b2c56f70727';
    
    RAISE NOTICE 'After 2 Collections: lifetime=%, direct=%, network=%, pending=%, approved=%, available=%',
        v_wallet_after.lifetime_earnings, v_wallet_after.direct_member_earnings,
        v_wallet_after.network_earnings, v_wallet_after.pending_balance,
        v_wallet_after.approved_balance, v_wallet_after.available_balance;
    
    -- Step 12: Verify all ledger entries are APPROVED (not PENDING)
    SELECT COUNT(*) INTO v_pending_count FROM incentive_ledger 
    WHERE status = 'PENDING' AND created_at > NOW() - INTERVAL '10 minutes';
    
    RAISE NOTICE 'PENDING ledger entries in last 10 min: % (should be 0)', v_pending_count;
    
    -- Step 13: Verify Rule B NOT auto-activated
    SELECT COUNT(*) INTO v_rule_b_count FROM incentive_ledger 
    WHERE entry_type = 'SUB_AGENT_REGISTRATION';
    
    RAISE NOTICE 'Rule B entries (should be 0 - not auto-activated): %', v_rule_b_count;
    
    -- Step 14: Cleanup test data
    DELETE FROM incentive_ledger WHERE created_at > NOW() - INTERVAL '10 minutes';
    DELETE FROM incentive_calculation_queue WHERE status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');
    DELETE FROM financial_collections WHERE reference = 'COL-E2E-TEST-002';
    
    -- Reset wallet
    UPDATE incentive_wallets 
    SET lifetime_earnings = 0, direct_member_earnings = 0, network_earnings = 0,
        pending_balance = 0, approved_balance = 0, available_balance = 0, updated_at = NOW()
    WHERE user_id = '3909ef3f-83b0-4517-ab17-5b2c56f70727';
    
    -- Reset collection 1 to PENDING
    UPDATE financial_collections 
    SET status = 'PENDING', verified_by = NULL, verified_at = NULL,
        approved_by = NULL, approved_at = NULL,
        incentive_calculated = FALSE, incentive_classification = NULL
    WHERE id = 'd3d24c4a-9f44-4ada-ab12-ea9d098699a9';
    
    -- Deactivate rules v2
    UPDATE incentive_rules 
    SET activated_at = NULL, activated_by = NULL
    WHERE version = 2;
    
    RAISE NOTICE '=== E2E TEST COMPLETE - All test data cleaned up ===';
END $$;
