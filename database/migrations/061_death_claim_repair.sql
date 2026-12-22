BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
ALTER TABLE death_claims ALTER COLUMN death_date DROP NOT NULL,
  ALTER COLUMN normal_deadline DROP NOT NULL,
  ADD COLUMN form_details jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN review_checks jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN assigned_agent_id uuid REFERENCES users(id),
  ADD COLUMN submitted_at timestamptz;
COMMIT;
