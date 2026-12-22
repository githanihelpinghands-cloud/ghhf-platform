BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
INSERT INTO permissions(code,description) VALUES
 ('EMPLOYEE_WORK_REPORT_FEEDBACK','Provide feedback on individually assigned daily work reports')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE employee_work_reports ADD COLUMN IF NOT EXISTS feedback_employee_id uuid REFERENCES users(id);
CREATE TABLE IF NOT EXISTS employee_work_report_evidence (
 report_id uuid PRIMARY KEY REFERENCES employee_work_reports(id),
 mime_type text NOT NULL CHECK(mime_type IN ('application/pdf','image/jpeg','image/png')),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 4194304)
);
CREATE TABLE IF NOT EXISTS employee_leave_allocations (
 request_id uuid NOT NULL REFERENCES employee_leave_requests(id),
 period date NOT NULL CHECK (extract(day from period)=1),
 days numeric(5,2) NOT NULL CHECK(days>0),
 policy_id uuid REFERENCES employee_leave_policies(id),
 allowance_snapshot integer CHECK(allowance_snapshot>=0),
 PRIMARY KEY(request_id,period),
 CHECK ((policy_id IS NULL)=(allowance_snapshot IS NULL))
);
INSERT INTO employee_leave_allocations(request_id,period,days)
SELECT id,date_trunc('month',start_date::timestamp)::date,requested_duration
FROM employee_leave_requests
WHERE date_trunc('month',start_date::timestamp)=date_trunc('month',end_date::timestamp)
AND requested_duration>0 AND status IN ('pending','approved')
ON CONFLICT DO NOTHING;
COMMIT;
