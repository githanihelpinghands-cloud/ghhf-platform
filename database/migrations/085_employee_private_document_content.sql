BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS content bytea;
COMMIT;
