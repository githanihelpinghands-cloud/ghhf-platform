BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_attendance_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid NOT NULL REFERENCES employee_attendance(id) ON DELETE CASCADE,
  previous_status character varying(30),
  new_status character varying(30) NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  actor_role character varying(30) NOT NULL,
  reason text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
