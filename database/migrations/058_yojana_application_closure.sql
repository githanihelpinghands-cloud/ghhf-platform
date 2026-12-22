BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN RAISE EXCEPTION 'Verified migration target required'; END IF;
END $$;
ALTER TABLE yojana_applications ALTER COLUMN benefit_amount DROP NOT NULL,
  ADD COLUMN supplemental_snapshot jsonb;
ALTER TABLE yojana_schemes ADD COLUMN authorized_amount numeric(14,2) CHECK (authorized_amount > 0),
  ADD COLUMN supplemental_policy jsonb NOT NULL DEFAULT '{}';
COMMIT;
