BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;

INSERT INTO permissions(code, description) VALUES
  ('EMPLOYEE_REGISTER', 'Register employees as an authorized HR employee'),
  ('EMPLOYEE_RECORD_ATTENDANCE', 'Record attendance evidence as an authorized HR employee'),
  ('EMPLOYEE_ASSIGN_TASK', 'Assign employee tasks')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE employee_attendance_evidence ADD COLUMN IF NOT EXISTS content bytea;
ALTER TABLE employee_attendance_evidence ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE employee_attendance_evidence ADD COLUMN IF NOT EXISTS longitude double precision;
ALTER TABLE employee_attendance_evidence ADD COLUMN IF NOT EXISTS accuracy_meters double precision;
ALTER TABLE employee_office_locations ADD COLUMN IF NOT EXISTS authorized_radius_meters integer;
ALTER TABLE employee_field_locations ALTER COLUMN authorized_radius_meters DROP DEFAULT;
ALTER TABLE employee_work_schedules ALTER COLUMN standard_working_hours DROP DEFAULT;
ALTER TABLE employee_work_schedules ALTER COLUMN working_days DROP DEFAULT;
ALTER TABLE employee_work_schedules ALTER COLUMN break_duration_minutes DROP DEFAULT;
ALTER TABLE employee_work_schedules ALTER COLUMN late_threshold_minutes DROP DEFAULT;

COMMIT;
