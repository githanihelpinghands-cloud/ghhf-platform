BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name character varying(150) NOT NULL,
  code character varying(50) NOT NULL UNIQUE,
  description text,
  head_user_id uuid REFERENCES users(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
