BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_work_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name character varying(100) NOT NULL,
  standard_working_hours interval NOT NULL DEFAULT interval '8 hours',
  working_days integer NOT NULL DEFAULT 5,
  break_duration_minutes integer DEFAULT 30,
  late_threshold_minutes integer DEFAULT 15,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
