BEGIN;
DO $$
BEGIN
  IF current_database() NOT IN ('ghhf_finance_qa','ghhf_v2') THEN
    RAISE EXCEPTION 'Unexpected database';
  END IF;
END $$;

ALTER TABLE donation_campaigns ADD COLUMN audience_roles text[] NOT NULL
  DEFAULT ARRAY['ADMIN','SUB_ADMIN','EMPLOYEE','AGENT','SUB_AGENT','MEMBER']::text[]
  CHECK (cardinality(audience_roles) BETWEEN 1 AND 6
    AND audience_roles <@ ARRAY['ADMIN','SUB_ADMIN','EMPLOYEE','AGENT','SUB_AGENT','MEMBER']::text[]);
ALTER TABLE donation_requests DROP CONSTRAINT donation_requests_status_check;
ALTER TABLE donation_requests ADD CHECK (status IN
  ('DRAFT','PENDING','APPROVED','REJECTED','ACTIVE','PAUSED','COMPLETED','EXPIRED','CANCELLED'));

ALTER TABLE broadcast_jobs DROP CONSTRAINT broadcast_jobs_status_check;
ALTER TABLE broadcast_jobs ADD CHECK (status IN ('QUEUED','SCHEDULED','PROCESSING','COMPLETED','FAILED','CANCELLED'));

DELETE FROM broadcast_settings WHERE setting_key IN ('reminder_times','eligible_roles');
INSERT INTO broadcast_settings(setting_key,setting_value) VALUES ('first_reminder_delay_hours','0');
CREATE INDEX master18_users_audience_idx ON users(role_code,id) WHERE active;
CREATE INDEX master18_reminder_success_idx ON broadcast_deliveries(campaign_id,user_id,delivered_at DESC)
  WHERE status IN ('DELIVERED','SIMULATED');
UPDATE broadcast_jobs SET status='CANCELLED', locked_at=NULL, updated_at=now()
 WHERE status IN ('QUEUED','PROCESSING','FAILED');
INSERT INTO broadcast_jobs(campaign_id,channel,scheduled_at,status)
 SELECT id,'IN_APP',greatest(starts_at,now()),'SCHEDULED' FROM donation_campaigns
 WHERE status IN ('APPROVED','ACTIVE','PAUSED') AND ends_at>now()
 ON CONFLICT(campaign_id,channel,scheduled_at) DO NOTHING;
COMMIT;
