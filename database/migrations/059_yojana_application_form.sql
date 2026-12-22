BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
ALTER TABLE yojana_applications ADD COLUMN form_details jsonb,
  ADD COLUMN private_bank_details jsonb;
ALTER TABLE yojana_application_documents ADD COLUMN removed_at timestamptz;
COMMIT;
