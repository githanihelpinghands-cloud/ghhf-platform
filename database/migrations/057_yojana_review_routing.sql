BEGIN;
DO $$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
ALTER TABLE yojana_applications ADD COLUMN declaration_at timestamptz,
  ADD COLUMN previous_application_id uuid REFERENCES yojana_applications(id);
CREATE UNIQUE INDEX yojana_one_open_application ON yojana_applications(scheme_id,beneficiary_id)
  WHERE status NOT IN ('APPROVED','REJECTED','CANCELLED');
COMMIT;
