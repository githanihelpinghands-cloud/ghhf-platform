-- MASTER25-F-R9: New forward migration - fc_engine qualified policy for primary
-- Adapts releases/MASTER25_F_CLOSURE/forward.sql for primary ghhf_v2 database
-- Does NOT change historical migrations 092-098. Does NOT replay historical activation.
-- References original activation event: transaction 13569, audit 552.
-- Old trigger path preserved for existing flow; v3 credit-once index added for new postings.
-- LIVE_FINANCE external lock stays false.

BEGIN;

-- Guard: confirm target database
DO $$
BEGIN
  IF current_database() <> 'ghhf_v2' THEN
    RAISE EXCEPTION 'Incorrect target database: expected ghhf_v2, got %', current_database();
  END IF;
END $$;

-- Guard: confirm fc_engine prerequisite (migration 099) is present
DO $$
BEGIN
  IF to_regclass('public.fc_gate') IS NULL THEN
    RAISE EXCEPTION 'fc_engine prerequisite missing (migration 099)';
  END IF;
  IF to_regclass('public.fc_credit_once') IS NULL THEN
    RAISE EXCEPTION 'fc_credit_once index prerequisite missing (migration 099)';
  END IF;
END $$;

-- Add v3 credit-once index for new postings (v2 index from migration 099 preserved for backward compatibility)
CREATE UNIQUE INDEX IF NOT EXISTS fc_credit_once_v3
  ON incentive_ledger(source_entity_id, wallet_user_id)
  WHERE source_entity_type = 'COLLECTION'
    AND calculation_rules_version = 3;

-- Record migration provenance in local_release_migrations
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'local_release_migrations') THEN
    CREATE TABLE local_release_migrations (
      version TEXT NOT NULL PRIMARY KEY,
      sha256 TEXT NOT NULL,
      applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  END IF;

  INSERT INTO local_release_migrations (version, sha256, applied_at)
  VALUES ('101_fc_engine_forward_master25_f_r9', 'fc_engine_forward_r9_record', NOW())
  ON CONFLICT (version) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW();
END $$;

-- Audit record for prospective forward migration (references original event transaction 13569, audit 552)
INSERT INTO audit_logs (
    entity_type, entity_id, action, metadata, actor_id, created_at
) VALUES (
    'INCENTIVE_RULES', 'v3_forward_migration', 'PROSPECTIVE_ACTIVATION_PREP',
    jsonb_build_object(
      'migration', '101_fc_engine_forward_master25_f_r9',
      'references_original_activation', 'transaction 13569, audit 552',
      'rule_b_status', 'NOT_AUTO_ACTIVATED - requires explicit owner approval',
      'live_finance_enabled', false,
      'internal_finance_enabled', true,
      'fc_credit_once_v3', 'added for new postings (v2 preserved for backward compatibility)',
      'old_triggers', 'preserved - exclusion pending owner authorization',
      'provenance', 'adapted from releases/MASTER25_F_CLOSURE/forward.sql for primary ghhf_v2'
    ),
    '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
    NOW()
);

COMMIT;
