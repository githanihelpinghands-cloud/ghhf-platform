BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_salary_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salary_record_id uuid NOT NULL REFERENCES employee_salary_records(id) ON DELETE CASCADE,
  previous_status character varying(30),
  new_status character varying(30) NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  actor_role character varying(30) NOT NULL,
  remarks text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
