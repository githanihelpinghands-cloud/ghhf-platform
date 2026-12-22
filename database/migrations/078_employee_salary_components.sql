BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_salary_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salary_record_id uuid NOT NULL REFERENCES employee_salary_records(id) ON DELETE CASCADE,
  component_name character varying(150) NOT NULL,
  component_type character varying(50) NOT NULL,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
