-- Read-only assertions. Also run separately before the owner creates the first admin.
DO $verify$
DECLARE t record; occupied boolean;
BEGIN
 IF current_database()<>'ghhf_live'
 OR NOT EXISTS(SELECT FROM ghhf_deployment.installation WHERE singleton AND NOT historical_records_imported)
 THEN RAISE EXCEPTION 'Fresh installation marker/target missing'; END IF;
 FOR t IN SELECT schemaname,tablename FROM pg_tables
 WHERE schemaname IN ('public','ghhf_withdraw')
 AND NOT (schemaname='public' AND tablename IN ('roles','permissions','designations','feature_flags','financial_settings','internal_broadcast_control'))
 LOOP
   EXECUTE format('SELECT EXISTS(SELECT FROM %I.%I)',t.schemaname,t.tablename) INTO occupied;
   IF occupied THEN RAISE EXCEPTION 'Unexpected records in %.%',t.schemaname,t.tablename; END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.roles)<>6
 OR NOT EXISTS(SELECT FROM public.financial_settings WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled)
 OR EXISTS(SELECT FROM public.feature_flags WHERE enabled)
 OR NOT EXISTS(SELECT FROM public.internal_broadcast_control WHERE id=1 AND NOT enabled)
 OR EXISTS(SELECT FROM public.fc_gate)
 OR to_regprocedure('ghhf_workspace.notification_consents(uuid,uuid)') IS NULL
 OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('app_role','ghhf_broadcast_worker') AND
   (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT FROM pg_auth_members WHERE member IN (SELECT oid FROM pg_roles WHERE rolname IN ('app_role','ghhf_broadcast_worker')))
 OR has_table_privilege('app_role','public.financial_settings','UPDATE')
 THEN RAISE EXCEPTION 'Empty-state, restricted-runtime or financial-lock assertion failed'; END IF;
END $verify$;
SELECT 'FRESH_EMPTY_FINANCE_LOCKED' AS verification;
