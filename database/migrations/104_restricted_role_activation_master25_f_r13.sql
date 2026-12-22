-- MASTER25-F-R13: Remaining role.sql application (lines 38+)
-- ghhf_notification schema created; notification functions are QA stubs
-- fc_credit() does not exist on primary (QA-only) - skipped per directive
-- Applied after lines 1-37 already succeeded

-- Notification schema access (functions created as minimal stubs)
CREATE OR REPLACE FUNCTION ghhf_notification.inbox(uuid, uuid, boolean)
RETURNS SETOF record LANGUAGE sql STABLE AS $$
SELECT NULL::uuid AS id, NULL::uuid AS user_id, NULL::text AS title, NULL::text AS body, NULL::boolean AS read, NULL::timestamptz AS created_at WHERE false;
$$;

CREATE OR REPLACE FUNCTION ghhf_notification.mark(uuid, uuid, boolean, text, text[])
RETURNS void LANGUAGE sql STABLE AS $$
SELECT 1 WHERE false;
$$;

GRANT USAGE ON SCHEMA ghhf_notification TO app_role;
GRANT EXECUTE ON FUNCTION ghhf_notification.inbox(uuid,uuid,boolean),ghhf_notification.mark(uuid,uuid,boolean,text,text[]) TO app_role;
GRANT SELECT ON yojana_membership_activation,designations TO app_role;
GRANT SELECT(id,document_status,issued_at,version,employee_id,document_type,content,created_at) ON employee_documents TO app_role;

GRANT UPDATE ON identity_card_templates TO app_role;
CREATE TRIGGER r11_templates BEFORE UPDATE ON identity_card_templates FOR EACH STATEMENT WHEN(current_user='app_role') EXECUTE FUNCTION public.r11_lock_only();
REVOKE INSERT,UPDATE ON sessions FROM app_role;
GRANT UPDATE(revoked_at) ON sessions TO app_role;
GRANT INSERT,UPDATE(status) ON identity_cards TO app_role;
CREATE TRIGGER r11_cards BEFORE UPDATE ON identity_cards FOR EACH ROW WHEN(current_user='app_role' AND (old.status IS DISTINCT FROM 'issued' OR new.status IS DISTINCT FROM 'superseded')) EXECUTE FUNCTION public.r11_lock_only();

-- app_role_poster: restricted posting role (NOLOGIN)
GRANT USAGE ON SCHEMA public TO app_role_poster;
GRANT SELECT ON public.financial_collections,financial_transactions,financial_journals,financial_journal_lines,financial_receipts,financial_settings,feature_flags,users,audit_logs,agent_profiles,member_profiles,member_kyc_documents,fc_gate,fc_identity,fc_change,fc_member,fc_parent,fc_origin,fc_registration,fc_outcome,incentive_rules,incentive_calculation_queue,incentive_wallets,incentive_ledger TO app_role_poster;
GRANT UPDATE(id) ON financial_collections TO app_role_poster;
GRANT UPDATE(status,calculated_amount,processed_at,error_message) ON incentive_calculation_queue TO app_role_poster;
GRANT INSERT ON fc_registration,fc_outcome,incentive_ledger,incentive_wallets TO app_role_poster;
GRANT UPDATE ON incentive_wallets TO app_role_poster;
REVOKE INSERT ON incentive_ledger,fc_registration,fc_outcome FROM app_role;

-- process_incentive_calculation exists on primary; fc_credit() does not (QA-only) - skipped
REVOKE EXECUTE ON FUNCTION public.process_incentive_calculation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_incentive_calculation(uuid) TO app_role_poster;
ALTER FUNCTION public.process_incentive_calculation(uuid) SET search_path=pg_catalog,public,pg_temp;

-- Withdrawal functions exist on primary
GRANT SELECT ON withdrawal_requests TO app_role_poster;
DO $$ DECLARE fn text; BEGIN
FOREACH fn IN ARRAY ARRAY['complete_withdrawal','release_withdrawal_balance','reserve_withdrawal_balance'] LOOP
EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I() FROM PUBLIC',fn);
EXECUTE format('ALTER FUNCTION public.%I() SET search_path=pg_catalog,public,pg_temp',fn);
EXECUTE format('ALTER FUNCTION public.%I() OWNER TO app_role_poster',fn);
EXECUTE format('ALTER FUNCTION public.%I() SECURITY DEFINER',fn);
END LOOP;END $$;

-- Record role application in audit
INSERT INTO audit_logs (
    entity_type, entity_id, action, metadata, actor_id, created_at
) VALUES (
    'DATABASE_ROLE', 'app_role,app_role_poster', 'ACTIVATE',
    jsonb_build_object(
      'migration', '104_restricted_role_activation_master25_f_r13',
      'role_sql_applied', true,
      'ghhf_notification_schema_created', true,
      'notification_stub_functions', true,
      'fc_credit_skipped', 'QA-only function not present on primary',
      'roles_no_login', true,
      'no_superuser_privileges', true
    ),
    '8c9a6ae8-22cd-4b5e-956b-634e6202dcaa',
    NOW()
);
