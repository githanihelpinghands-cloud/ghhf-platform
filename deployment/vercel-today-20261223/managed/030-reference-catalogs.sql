GRANT ghhf_owner,ghhf_finance_owner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
-- New fixed reference catalogs only. No business/user records or old configuration data.
SET search_path=public,pg_catalog;
-- database/migrations/001_identity.sql
INSERT INTO roles(code,name) VALUES
('ADMIN','Administrator'),
('SUB_ADMIN','Sub Administrator'),
('AGENT','Agent'),
('SUB_AGENT','Sub Agent'),
('EMPLOYEE','Employee'),
('MEMBER','Member')
ON CONFLICT DO NOTHING;

-- database/migrations/001_identity.sql
INSERT INTO designations(name) VALUES
('Manager'),
('Accountant'),
('Office Staff'),
('Field Staff'),
('Computer Operator'),
('HR'),
('Other Employees')
ON CONFLICT DO NOTHING;

-- database/migrations/003_agent_employee_permissions.sql
INSERT INTO permissions(code,description) VALUES
('directory.agents.read','View agent directory'),
('directory.areas.read','View area directory'),
('directory.levels.read','View agent levels'),
('directory.employees.read','View employee directory'),
('directory.designations.read','View employee designations')
ON CONFLICT(code) DO NOTHING;

-- database/migrations/004_financial_guardrails.sql
INSERT INTO permissions(code, description) VALUES
('finance.collection.read', 'View financial collections'),
('finance.collection.create', 'Create financial collections'),
('finance.collection.update', 'Update or cancel financial collections'),
('finance.collection.verify', 'Verify financial collections'),
('finance.collection.approve', 'Approve financial collections'),
('finance.collection.reject', 'Reject financial collections'),
('finance.donation.read', 'View donations'),
('finance.donation.create', 'Record donations'),
('finance.donation.update', 'Update or cancel donations'),
('finance.donation.verify', 'Verify donations'),
('finance.donation.approve', 'Approve donations'),
('finance.donation.reject', 'Reject donations'),
('finance.evidence.read', 'Download private financial evidence'),
('finance.evidence.upload', 'Upload private financial evidence'),
('finance.settings.read', 'View financial settings'),
('finance.settings.update', 'Update non-live financial settings'),
('finance.agent_funds.read', 'View agent funds and transactions'),
('finance.agent_funds.write', 'Record agent fund transactions'),
('finance.agent_funds.reconcile', 'Reconcile agent funds'),
('finance.stats.read', 'View financial aggregate statistics')
ON CONFLICT (code) DO UPDATE
SET description = EXCLUDED.description;

-- database/migrations/006_financial_activation_guardrails.sql
INSERT INTO permissions(code,description) VALUES
('finance.transactions.read','Read financial transactions'),
('finance.evidence.submit','Submit payment evidence'),
('finance.transactions.verify','Verify financial transactions'),
('finance.transactions.approve','Independently approve financial transactions'),
('finance.ledger.read','Read the financial ledger'),
('finance.receipts.read','Read and print authorized financial receipts'),
('finance.reconciliation.read','Read financial reconciliations'),
('finance.reconciliation.prepare','Prepare financial reconciliations'),
('finance.reconciliation.verify','Independently verify financial reconciliations')
ON CONFLICT(code) DO UPDATE SET description=EXCLUDED.description;

-- database/migrations/056_yojana_business_rules.sql
INSERT INTO permissions(code,description) VALUES ('yojana.application.assist','Submit assisted Yojana applications')
ON CONFLICT(code) DO NOTHING;

-- database/migrations/084_employee_workflow_recovery.sql
INSERT INTO permissions(code, description) VALUES
  ('EMPLOYEE_REGISTER', 'Register employees as an authorized HR employee'),
  ('EMPLOYEE_RECORD_ATTENDANCE', 'Record attendance evidence as an authorized HR employee'),
  ('EMPLOYEE_ASSIGN_TASK', 'Assign employee tasks')
ON CONFLICT (code) DO NOTHING;

-- database/migrations/086_employee_reports_and_leave.sql
INSERT INTO permissions(code,description) VALUES
 ('EMPLOYEE_WORK_REPORT_FEEDBACK','Provide feedback on individually assigned daily work reports')
ON CONFLICT (code) DO NOTHING;
-- database/migrations/008_workspace_modules.sql: fixed workspace permission catalog.
INSERT INTO permissions(code, description)
SELECT 'workspace.' || module_key || '.' || capability,
       initcap(replace(module_key, '-', ' ')) || ' workspace ' || capability
FROM unnest(ARRAY[
 'claims','withdrawals','benefits','his-claims','events','event-bookings','event-attendance',
 'complaints','benefit-rules','broadcasts','broadcast-providers','cms','global-settings','user-permissions','activity'
]) AS modules(module_key)
CROSS JOIN unnest(ARRAY['read','write','approve']) AS capabilities(capability)
ON CONFLICT(code) DO NOTHING;
INSERT INTO public.feature_flags(code,enabled) VALUES
('BROADCAST_DELIVERY',false),
('BROADCAST_EMAIL',false),
('BROADCAST_SMS',false),
('BROADCAST_WHATSAPP',false),
('LIVE_BROADCASTS',false),
('LIVE_EMAIL',false),
('LIVE_FINANCE',false),
('LIVE_WHATSAPP',false),
('PAYMENT_GATEWAY',false),
('PRODUCTION_DEPLOYMENT',false);
INSERT INTO public.financial_settings(id,internal_finance_enabled,live_finance_enabled) VALUES(1,false,false);
INSERT INTO public.internal_broadcast_control(id,enabled) VALUES(1,false);
-- No chart balances, payment methods, incentive rules, templates or approvals imported.
-- Those require new owner configuration after administrator creation.
