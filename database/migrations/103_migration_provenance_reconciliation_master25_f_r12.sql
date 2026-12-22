-- MASTER25-F-R12: Forward-only migration provenance reconciliation
-- Primary ghhf_v2, Docker port 5434, system identifier 7714321797809405991
-- Documents current migration provenance state without modifying historical evidence
-- Does NOT replay, rewrite, or delete any historical migration entries
-- Does NOT modify migrations 092-098
-- Does NOT touch the existing ₹50 incentive credit

BEGIN;

-- Guard: confirm target database
DO $$
BEGIN
  IF current_database() <> 'ghhf_v2' THEN
    RAISE EXCEPTION 'Incorrect target database: expected ghhf_v2, got %', current_database();
  END IF;
  IF (SELECT system_identifier::text FROM pg_control_system()) <> '7714321797809405991' THEN
    RAISE EXCEPTION 'Incorrect system identifier';
  END IF;
END $$;

-- Create provenance reconciliation view (forward-only, read-only documentation)
CREATE OR REPLACE VIEW v_migration_provenance_reconciliation AS
SELECT
  m.version,
  m.sha256 AS ledger_sha256,
  m.applied_at,
  CASE
    WHEN m.version = '095_incentive_approved_auto_post_master25_f_r8'
      THEN 'LEDGER_DIGEST_DIFFERS_FROM_SOURCE: source=1b2a09a609eb5ff24cc49797219bdbd42dfecba1d2c574024ee2e87e4357e3dc, ledger=' || m.sha256 || ' - PRESERVED AS-IS, NO REPLAY'
    WHEN m.version = '096_prepare_schema_master25_f_r8'
      THEN 'PREVIOUSLY_MISSING_FROM_LEDGER: now recorded as schema_columns_present tag - PRESERVED AS-IS'
    WHEN m.version LIKE '098_activate_incentive_rules_v2_master25_f_%'
      THEN 'DUPLICATE_098_ENTRIES: two activation_record tags preserved - original event 552 timestamp retained - PRESERVED AS-IS'
    WHEN m.version LIKE '099_%' OR m.version LIKE '100_%' OR m.version LIKE '101_%' OR m.version LIKE '102_%'
      THEN 'NON_DIGEST_TAG: sha256 is a descriptive label not a cryptographic checksum - PRESERVED AS-IS'
    ELSE 'LEDGER_DIGEST_PRESENT'
  END AS provenance_note,
  CASE
    WHEN m.sha256 ~ '^[0-9a-f]{64}$' THEN true
    ELSE false
  END AS is_cryptographic_digest
FROM local_release_migrations m
WHERE m.version >= '090'
ORDER BY m.version;

-- Record migration provenance
DO $$
BEGIN
  INSERT INTO local_release_migrations (version, sha256, applied_at)
  VALUES ('103_migration_provenance_reconciliation_master25_f_r12', 'provenance_reconciliation_r12_record', NOW())
  ON CONFLICT (version) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW();
END $$;

-- Audit record for provenance reconciliation
INSERT INTO audit_logs (
    entity_type, entity_id, action, metadata, actor_id, created_at
) VALUES (
    'MIGRATION', 'provenance_reconciliation', 'DOCUMENT',
    jsonb_build_object(
      'migration', '103_migration_provenance_reconciliation_master25_f_r12',
      'view_created', 'v_migration_provenance_reconciliation',
      'observations', ARRAY[
        '095 ledger digest differs from source - preserved as-is',
        '096 previously missing from ledger - now recorded',
        '098 duplicate entries preserved - original event 552 timestamp retained',
        '099-102 non-digest tags - descriptive labels, not checksums'
      ],
      'historical_entries_modified', false,
      'migrations_replayed', false,
      'ledger_entries_deleted', false
    ),
    '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
    NOW()
);

COMMIT;
