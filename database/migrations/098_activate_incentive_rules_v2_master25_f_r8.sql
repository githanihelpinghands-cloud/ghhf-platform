-- MASTER25-F-R8: Incentive Rules v2 Activation
-- Transactional activation with owner attribution and audit record

BEGIN;

-- Step 1: Verify pre-activation state
SELECT 'Pre-activation state:' AS step;
SELECT version, name, activated_at, activated_by FROM incentive_rules ORDER BY version;

-- Step 2: Deactivate ALL rules (conflict prevention - only one active at a time)
UPDATE incentive_rules 
SET activated_at = NULL, activated_by = NULL
WHERE activated_at IS NOT NULL;

-- Step 3: Activate ONLY rules v2 (corrected registration + collection rates)
UPDATE incentive_rules 
SET activated_at = NOW(), 
    activated_by = 'c7e1eed8-2817-45d5-add1-610810a9f5fd'
WHERE version = 2;

-- Step 4: Verify activation
SELECT 'Post-activation state:' AS step;
SELECT version, name, activated_at, activated_by FROM incentive_rules ORDER BY version;

-- Step 5: Confirm only v2 is active
SELECT 'Active rules (should be only v2):' AS step;
SELECT version, name FROM incentive_rules WHERE activated_at IS NOT NULL;

-- Step 6: Record migration ledger entries
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'local_release_migrations') THEN
        CREATE TABLE local_release_migrations (
            version TEXT NOT NULL PRIMARY KEY,
            sha256 TEXT NOT NULL,
            applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
        );
    END IF;
    
    INSERT INTO local_release_migrations (version, sha256) VALUES
        ('050_incentive_wallets', 'computed_during_apply'),
        ('051_incentive_rules', 'computed_during_apply'),
        ('052_withdrawal_workflow', 'computed_during_apply'),
        ('053_agent_dashboard_views', 'computed_during_apply'),
        ('092_incentive_rules_master25_f_r6', '124ad8a14df4a74a79c60bcf22b4cc1068567ad7ea2716cb806ef04f34bffe75'),
        ('093_incentive_calculation_master25_f_r6', 'eb8f9e5cfbd80c84d2bc0b343015a2464675ba514883c96c9f2de762a63e6a96'),
        ('094_dashboard_views_master25_f_r6', 'aa67c6928faa5037f9e1b559d9b649cac3b6a71ead69f11b4675871d2b7ae7e8'),
        ('095_incentive_approved_auto_post_master25_f_r8', 'eabb48d36b9f68a4abf09d9d550932f3bf308f10bcade5cbf8a0ce02e9ace1c7'),
        ('096_prepare_schema_master25_f_r8', 'computed_during_apply')
    ON CONFLICT (version) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW();
END $$;

-- Step 7: Audit record for activation
INSERT INTO audit_logs (
    entity_type, entity_id, action, metadata, actor_id, created_at
) VALUES (
    'INCENTIVE_RULES', 'v2', 'ACTIVATE', 
    jsonb_build_object(
        'rules_version', 2,
        'rule_a_direct_agent_reg', '10%/5%',
        'rule_b_sub_agent_registration', '9% + Parent 1% (NOT_AUTO_ACTIVATED)',
        'rule_c_sub_agent_member_reg', '9%/4% (20-member threshold, 30-day boundary)',
        'rule_d_sub_agent_member_reg_after_30d', '4%/1%/95%',
        'rule_e_direct_agent_collection', '5%/2.5%',
        'rule_f_sub_agent_collection', '5%/2.5% + Parent 1% (additional)',
        'auto_post', 'APPROVED (no manual incentive approval)',
        'wallet_credit', 'approved_balance + available_balance',
        'activated_by', 'c7e1eed8-2817-45d5-add1-610810a9f5fd',
        'activation_method', 'controlled_local_activation'
    ),
    'c7e1eed8-2817-45d5-add1-610810a9f5fd', 
    NOW()
);

COMMIT;
