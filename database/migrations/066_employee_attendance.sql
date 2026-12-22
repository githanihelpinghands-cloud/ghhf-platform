BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  attendance_date date NOT NULL,
  check_in timestamptz,
  check_out timestamptz,
  recorded_break_minutes integer DEFAULT 0,
  scheduled_duration_minutes integer,
  calculated_work_minutes integer,
  calculated_overtime_minutes integer,
  attendance_status character varying(30) NOT NULL DEFAULT 'pending',
  capture_method character varying(30),
  recording_actor_id uuid REFERENCES users(id),
  verification_actor_id uuid REFERENCES users(id),
  photo_evidence_id uuid,
  gps_latitude double precision,
  gps_longitude double precision,
  gps_accuracy_meters double precision,
  evidence_captured_at timestamptz,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  authorized_location_id uuid,
  geofence_passed boolean,
  exception_reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_attendance_user_date_unique UNIQUE (user_id, attendance_date),
  CONSTRAINT employee_attendance_status_check CHECK (attendance_status IN ('present','absent','half_day','late','on_leave','weekly_off','holiday','pending','exception_review'))
);
COMMIT;
