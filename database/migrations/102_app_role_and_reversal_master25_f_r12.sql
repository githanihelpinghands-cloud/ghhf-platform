-- MASTER25-F-R12: Restricted application roles and reversal table
-- Primary ghhf_v2, Docker port 5434, system identifier 7714321797809405991
-- Creates app_role and app_role_poster (no LOGIN, no privileges granted yet)
-- Creates fc_reversal table for compensating reversal workflow
-- Does NOT activate roles, does NOT switch runtime credentials
-- Does NOT modify historical migrations 092-098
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

-- Create restricted application role (no LOGIN, no privileges yet)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_role') THEN
    CREATE ROLE app_role NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_role_poster') THEN
    CREATE ROLE app_role_poster NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

-- Create fc_reversal table for compensating reversal workflow
CREATE TABLE IF NOT EXISTS fc_reversal (
    collection uuid PRIMARY KEY REFERENCES fc_outcome(collection),
    requested_by uuid NOT NULL REFERENCES users(id),
    reason text NOT NULL CHECK (length(trim(reason)) >= 10),
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    approved_by uuid REFERENCES users(id),
    approved_at timestamptz,
    CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

-- Record migration provenance
DO $$
BEGIN
  INSERT INTO local_release_migrations (version, sha256, applied_at)
  VALUES ('102_app_role_and_reversal_master25_f_r12', 'app_role_reversal_r12_record', NOW())
  ON CONFLICT (version) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW();
END $$;

-- Audit record for role and reversal table creation
INSERT INTO audit_logs (
    entity_type, entity_id, action, metadata, actor_id, created_at
) VALUES (
    'DATABASE_ROLE', 'app_role,app_role_poster', 'CREATE',
    jsonb_build_object(
      'migration', '102_app_role_and_reversal_master25_f_r12',
      'roles_created', ARRAY['app_role','app_role_poster'],
      'login_enabled', false,
      'privileges_granted', false,
      'runtime_switched', false,
      'purpose', 'Restricted application database role for managed release deployment',
      'activation_required', 'Owner authorization required before role usage'
    ),
    '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
    NOW()
);

COMMIT;
