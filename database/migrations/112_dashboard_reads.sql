BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
SET LOCAL ghhf.migration_target='ghhf_v2';
DO $$ BEGIN
IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 OR
 (SELECT prosrc NOT LIKE '%WHERE false%' FROM pg_proc WHERE oid='ghhf_notification.inbox(uuid,uuid,boolean)'::regprocedure)
 THEN RAISE EXCEPTION 'Unexpected target or inbox'; END IF;
END $$;
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='ghhf_workspace_owner') THEN
    CREATE ROLE ghhf_workspace_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname='ghhf_workspace_owner' AND
    (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
    RAISE EXCEPTION 'Workspace capability owner must be a protected standalone role';
  END IF;
END
$guard$;

CREATE SCHEMA ghhf_workspace AUTHORIZATION ghhf_workspace_owner;
REVOKE ALL ON SCHEMA ghhf_workspace FROM PUBLIC;
GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_workspace_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid),public.qa_fixture_visible(text,uuid,boolean) TO ghhf_workspace_owner;
GRANT SELECT (user_id,permission_code) ON public.user_permissions TO ghhf_workspace_owner;
GRANT SELECT ON public.workspace_records,public.workspace_history TO ghhf_workspace_owner;

CREATE FUNCTION ghhf_workspace.scope(actor uuid,session_id uuid,module_arg text)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog AS $function$
DECLARE
  role_arg text;
BEGIN
  IF module_arg IS NULL OR module_arg NOT IN ('claims','withdrawals','benefits','his-claims','events','event-bookings',
    'event-attendance','complaints','benefit-rules','broadcasts','broadcast-providers','cms','global-settings','user-permissions','activity') THEN
    RAISE EXCEPTION 'Invalid workspace module' USING ERRCODE='22023';
  END IF;
  SELECT role_code INTO role_arg FROM ghhf_auth.session_actor(actor,session_id);
  IF role_arg='ADMIN' THEN RETURN 'ALL'; END IF;
  IF role_arg IN ('MEMBER','AGENT','SUB_AGENT','EMPLOYEE','SUB_ADMIN') AND
    module_arg IN ('claims','withdrawals','benefits','his-claims','event-bookings') THEN RETURN 'OWN'; END IF;
  IF role_arg IN ('SUB_ADMIN','EMPLOYEE') AND module_arg NOT IN
    ('benefit-rules','broadcast-providers','cms','global-settings','user-permissions','event-attendance') AND
    EXISTS(SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code='workspace.'||module_arg||'.read')
  THEN RETURN 'ALL'; END IF;
  RAISE EXCEPTION 'Workspace permission required' USING ERRCODE='42501';
END
$function$;
ALTER FUNCTION ghhf_workspace.scope(uuid,uuid,text) OWNER TO ghhf_workspace_owner;
REVOKE ALL ON FUNCTION ghhf_workspace.scope(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION ghhf_workspace.records(actor uuid,session_id uuid,module_arg text,record_arg uuid,search_arg text,
  status_arg text,limit_arg integer,offset_arg bigint,include_fixtures boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  scope_arg text := ghhf_workspace.scope(actor,session_id,module_arg);
  fixture_allowed boolean;
  result jsonb;
BEGIN
  IF limit_arg IS NULL OR limit_arg NOT BETWEEN 1 AND 100 OR offset_arg IS NULL OR offset_arg<0 OR
    length(search_arg)>200 OR length(status_arg)>20 THEN
    RAISE EXCEPTION 'Invalid workspace page or filter' USING ERRCODE='22023';
  END IF;
  fixture_allowed := include_fixtures IS TRUE AND EXISTS(
    SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN');
  WITH filtered AS (
    SELECT r.* FROM public.workspace_records r
    WHERE r.module_key=module_arg AND (scope_arg='ALL' OR r.owner=actor)
      AND (record_arg IS NULL OR r.id=record_arg)
      AND (search_arg IS NULL OR search_arg='' OR r.title ILIKE '%'||search_arg||'%' OR r.payload::text ILIKE '%'||search_arg||'%')
      AND (status_arg IS NULL OR r.status=status_arg)
      AND public.qa_fixture_visible('workspace',r.id,fixture_allowed)
      AND public.qa_fixture_visible('withdrawal',r.id,fixture_allowed)
  )
  SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
      SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT limit_arg OFFSET offset_arg
    ) p),'[]'::jsonb))
  INTO result;
  RETURN result;
END
$function$;

CREATE FUNCTION ghhf_workspace.history(actor uuid,session_id uuid,module_arg text,record_arg uuid,include_fixtures boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  result jsonb;
BEGIN
  IF record_arg IS NULL OR (ghhf_workspace.records(actor,session_id,module_arg,record_arg,NULL,NULL,1,0,include_fixtures)->>'total')::integer<>1
  THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.created_at,h.id),'[]'::jsonb) INTO result
  FROM public.workspace_history h WHERE h.record_id=record_arg AND h.module_key=module_arg;
  RETURN result;
END
$function$;

ALTER FUNCTION ghhf_workspace.records(uuid,uuid,text,uuid,text,text,integer,bigint,boolean) OWNER TO ghhf_workspace_owner;
ALTER FUNCTION ghhf_workspace.history(uuid,uuid,text,uuid,boolean) OWNER TO ghhf_workspace_owner;
REVOKE ALL ON FUNCTION ghhf_workspace.records(uuid,uuid,text,uuid,text,text,integer,bigint,boolean),
  ghhf_workspace.history(uuid,uuid,text,uuid,boolean) FROM PUBLIC;

GRANT USAGE ON SCHEMA ghhf_workspace TO app_role;
GRANT EXECUTE ON FUNCTION ghhf_workspace.records(uuid,uuid,text,uuid,text,text,integer,bigint,boolean),ghhf_workspace.history(uuid,uuid,text,uuid,boolean) TO app_role;
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='ghhf_notification_owner') THEN
    CREATE ROLE ghhf_notification_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_roles r WHERE r.rolname='ghhf_notification_owner' AND
    (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
      OR EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
    RAISE EXCEPTION 'Notification owner must be a protected standalone role';
  END IF;
END
$guard$;

GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_notification_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid),public.qa_fixture_visible(text,uuid,boolean)
  TO ghhf_notification_owner;
GRANT SELECT (id) ON public.users TO ghhf_notification_owner;
GRANT SELECT (user_id,permission_code) ON public.user_permissions TO ghhf_notification_owner;
GRANT SELECT ON public.in_app_notifications,public.donation_campaigns,public.workspace_history,
  public.workspace_records,public.audit_logs,public.donation_requests,public.financial_collections,
  public.agent_deposits,public.member_kyc_documents,public.his_benefit_claims TO ghhf_notification_owner;

GRANT USAGE ON SCHEMA ghhf_notification TO ghhf_notification_owner;
CREATE FUNCTION ghhf_notification.dashboard_inbox(actor_arg uuid,session_arg uuid,include_arg boolean)
RETURNS TABLE(id text,campaign_id uuid,title text,message text,created_at timestamptz,
  read_at timestamptz,category text,destination text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $feed$

WITH viewer AS (
  SELECT a.id,a.role_code,(a.role_code='ADMIN' AND include_arg IS TRUE) AS show_fixtures FROM ghhf_auth.session_actor(actor_arg,session_arg) a
), candidates AS (
  SELECT 'campaign:'||n.id AS id,n.campaign_id,n.title,n.message,n.created_at,n.read_at,
         'campaign' AS category,NULL::text AS destination
  FROM in_app_notifications n JOIN viewer v ON n.user_id=v.id
  JOIN donation_campaigns c ON c.id=n.campaign_id JOIN users maker ON maker.id=c.created_by
  WHERE public.qa_fixture_visible('campaign',c.id,v.show_fixtures) AND public.qa_fixture_visible('notification',n.id,v.show_fixtures)
    AND v.role_code=ANY(c.audience_roles)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event cancelled','An event linked to your booking was cancelled. Your booking history has been retained.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/seat-booked' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE h.module_key='events' AND h.action='CANCEL'
    AND EXISTS(SELECT 1 FROM workspace_records b WHERE b.module_key='event-bookings'
        AND b.owner=v.id AND b.payload->>'eventId'=r.id::text AND b.status IN ('SUBMITTED','APPROVED','BOOKED'))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
     CASE a.action WHEN 'MASTER17_SUBMIT' THEN 'Donation request submitted'
       WHEN 'MASTER17_APPROVE' THEN 'Donation request approved' ELSE 'Donation request rejected' END,
     'A donation request has been updated.',a.created_at,NULL,'donation',
     CASE WHEN v.role_code='ADMIN' THEN '/admin/pending-donation-requests' END
  FROM audit_logs a JOIN donation_requests r ON r.id::text=a.entity_id
  JOIN users maker ON maker.id=r.requester_id CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_REQUEST'
    AND public.qa_fixture_visible('request',r.id,v.show_fixtures)
    AND ((a.action='MASTER17_SUBMIT' AND v.role_code='ADMIN') OR
         (a.action IN ('MASTER17_APPROVE','MASTER17_REJECT') AND r.requester_id=v.id))
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'COLLECTIONS_CREATED' THEN 'Collection submitted'
      WHEN 'COLLECTIONS_VERIFY' THEN 'Collection verified' ELSE 'Collection approved' END,
    'A collection associated with your account has been updated.',a.created_at,NULL,'finance',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/all-collections' END
  FROM audit_logs a JOIN financial_collections c ON c.id::text=a.entity_id
  JOIN viewer v ON c.payer_id=v.id JOIN users maker ON maker.id=c.created_by
  WHERE a.entity_type='collections' AND a.action IN ('COLLECTIONS_CREATED','COLLECTIONS_VERIFY','COLLECTIONS_APPROVE')
    AND public.qa_fixture_visible('collection',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'Deposit reconciled','An agent deposit was reconciled.',
         a.created_at,NULL,'finance',CASE WHEN v.role_code='ADMIN' THEN '/admin/agent-fund' END
  FROM audit_logs a JOIN agent_deposits d ON d.id::text=a.entity_id
  JOIN viewer v ON v.id=d.agent_id
  WHERE a.action='AGENT_DEPOSIT_RECONCILED' AND public.qa_fixture_visible('deposit',d.id,v.show_fixtures)
    AND public.qa_fixture_visible('user',d.agent_id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE WHEN a.action='MEMBER_REGISTERED' THEN 'Member registration recorded'
         WHEN a.action IN ('KYC_APPROVED','KYC_APPROVE') THEN 'KYC approved'
         WHEN a.action IN ('KYC_REJECTED','KYC_REJECT') THEN 'KYC rejected' ELSE 'Account permissions updated' END,
    'An authorized account update has been recorded.',a.created_at,NULL,'account',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/permission-history' END
  FROM audit_logs a CROSS JOIN viewer v
  LEFT JOIN member_kyc_documents k ON a.entity_type='KYC' AND k.id::text=a.entity_id
  WHERE ((a.entity_id=v.id::text AND a.action IN ('MEMBER_REGISTERED','PERMISSION_GRANT','PERMISSION_REVOKE',
       'FINANCIAL_PERMISSION_GRANTED','FINANCIAL_PERMISSION_REVOKED')) OR
       (k.user_id=v.id AND a.action IN ('KYC_APPROVED','KYC_REJECTED','KYC_APPROVE','KYC_REJECT')))
    AND public.qa_fixture_visible('user',v.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'HIS claim updated','A claim was submitted or reviewed.',
         a.created_at,NULL,'claims',CASE WHEN v.role_code='ADMIN' THEN '/admin/his-claim' END
  FROM audit_logs a JOIN his_benefit_claims h ON h.id::text=a.entity_id
  JOIN viewer v ON h.claimant_id=v.id JOIN users u ON u.id=v.id
  WHERE a.entity_type='HIS_CLAIM' AND a.action IN ('MASTER17_SUBMIT','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',u.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'Yojana application updated','Your application status changed.',
         a.created_at,NULL,'claims',CASE WHEN v.role_code='ADMIN' THEN '/admin/yojana-donation' END
  FROM audit_logs a JOIN viewer v ON a.metadata->>'user_id'=v.id::text JOIN users u ON u.id=v.id
  WHERE a.entity_type='YOJANA_BENEFICIARY' AND a.action IN ('MASTER17_REGISTER','MASTER17_ELIGIBLE','MASTER17_INELIGIBLE','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',u.id,v.show_fixtures)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,
    CASE r.module_key WHEN 'withdrawals' THEN CASE r.payload->>'requestType'
      WHEN 'AGENT' THEN 'Agent withdrawal request updated' WHEN 'CUSTOMER' THEN 'Customer withdrawal request updated'
      ELSE 'Withdrawal request updated' END
      WHEN 'claims' THEN 'Claim updated' WHEN 'event-bookings' THEN 'Event booking updated'
      ELSE 'Complaint updated' END,
    'A workspace request was submitted or reviewed.',h.created_at,NULL,'workspace',
    CASE WHEN v.role_code='ADMIN' THEN CASE r.module_key
      WHEN 'withdrawals' THEN CASE r.payload->>'requestType' WHEN 'AGENT' THEN '/admin/agent-withdrawal'
        WHEN 'CUSTOMER' THEN '/admin/customer-withdrawal' END
      WHEN 'claims' THEN '/admin/death-claim'
      WHEN 'complaints' THEN '/admin/complaints-solutions' WHEN 'event-bookings' THEN '/admin/seat-booked' END END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN viewer v ON r.owner=v.id JOIN users u ON u.id=r.owner
  WHERE r.module_key IN ('withdrawals','claims','event-bookings','complaints')
    AND (r.module_key<>'claims' OR upper(COALESCE(r.payload->>'claimType',r.payload->>'claim_type',''))='DEATH')
    AND h.action IN ('SUBMIT','APPROVE','REJECT','RESOLVE','CREATE')
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures) AND public.qa_fixture_visible('withdrawal',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,c.id,'Donation campaign active','An approved campaign is now open.',
    a.created_at,NULL,'campaign',NULL
  FROM audit_logs a JOIN donation_campaigns c ON c.id::text=a.entity_id
  JOIN users maker ON maker.id=c.created_by CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_CAMPAIGN' AND a.action='MASTER17_ACTIVATE'
    AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now() AND v.role_code=ANY(c.audience_roles)
    AND public.qa_fixture_visible('campaign',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event announced','A published event is available in the event workspace.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/upcoming-events' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE r.module_key='events' AND r.status='PUBLISHED' AND h.action='PUBLISH'
    AND (v.role_code='ADMIN' OR (v.role_code IN ('SUB_ADMIN','EMPLOYEE') AND EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id=v.id AND p.permission_code='workspace.events.read')))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN 'Database backup recorded' ELSE 'Financial settings updated' END,
    'An authorized administrative update was recorded.',a.created_at,NULL,'system',
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN '/admin/backup-data' ELSE '/admin/financial-settings' END
  FROM audit_logs a JOIN users maker ON maker.id=a.actor_id CROSS JOIN viewer v
  WHERE v.role_code='ADMIN' AND a.action IN ('DATABASE_BACKUP_CREATED','FINANCIAL_SETTINGS_UPDATED')
    AND public.qa_fixture_visible('user',maker.id,v.show_fixtures)
), inbox AS (
  SELECT c.id,c.campaign_id,c.title,c.message,c.created_at,c.category,c.destination,
     COALESCE(c.read_at,state.read_at) AS read_at
  FROM candidates c
  LEFT JOIN LATERAL (
     SELECT min(created_at) FILTER(WHERE action='NOTIFICATION_CENTER_READ') AS read_at,
            bool_or(action='NOTIFICATION_CENTER_CLEAR') AS hidden
     FROM audit_logs WHERE actor_id=actor_arg AND entity_type='notification_center' AND entity_id=c.id
       AND action IN ('NOTIFICATION_CENTER_READ','NOTIFICATION_CENTER_CLEAR')
  ) state ON TRUE
  WHERE NOT COALESCE(state.hidden,false)
)
SELECT inbox.id,inbox.campaign_id,inbox.title,inbox.message,inbox.created_at,inbox.read_at,
       inbox.category,inbox.destination FROM inbox
$feed$;
ALTER FUNCTION ghhf_notification.dashboard_inbox(uuid,uuid,boolean) OWNER TO ghhf_notification_owner;
REVOKE ALL ON FUNCTION ghhf_notification.dashboard_inbox(uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_notification.dashboard_inbox(uuid,uuid,boolean) TO app_role;
CREATE ROLE ghhf_dashboard_reader NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA ghhf_auth,public,ghhf_workspace TO ghhf_dashboard_reader;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid) TO ghhf_dashboard_reader;
GRANT SELECT ON public.admin_backup_records TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.admin_backup_records(uuid,uuid) RETURNS SETOF public.admin_backup_records LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.admin_backup_records t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.admin_backup_records(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.admin_backup_records(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.admin_backup_records(uuid,uuid) TO app_role;
GRANT SELECT ON public.agent_fund_transactions TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.agent_fund_transactions(uuid,uuid) RETURNS SETOF public.agent_fund_transactions LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.agent_fund_transactions t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.agent_fund_transactions(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.agent_fund_transactions(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.agent_fund_transactions(uuid,uuid) TO app_role;
GRANT SELECT ON public.donation_broadcast_audit TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.donation_broadcast_audit(uuid,uuid) RETURNS SETOF public.donation_broadcast_audit LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.donation_broadcast_audit t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.donation_broadcast_audit(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.donation_broadcast_audit(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.donation_broadcast_audit(uuid,uuid) TO app_role;
GRANT SELECT ON public.donation_request_files TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.donation_request_files(uuid,uuid) RETURNS SETOF public.donation_request_files LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.donation_request_files t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.donation_request_files(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.donation_request_files(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.donation_request_files(uuid,uuid) TO app_role;
GRANT SELECT ON public.his_benefit_rules TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.his_benefit_rules(uuid,uuid) RETURNS SETOF public.his_benefit_rules LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.his_benefit_rules t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.his_benefit_rules(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.his_benefit_rules(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.his_benefit_rules(uuid,uuid) TO app_role;
GRANT SELECT ON public.permission_history TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.permission_history(uuid,uuid) RETURNS SETOF public.permission_history LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.permission_history t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.permission_history(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.permission_history(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.permission_history(uuid,uuid) TO app_role;
GRANT SELECT ON public.workspace_closure_policies TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.workspace_closure_policies(uuid,uuid) RETURNS SETOF public.workspace_closure_policies LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.workspace_closure_policies t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.workspace_closure_policies(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.workspace_closure_policies(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.workspace_closure_policies(uuid,uuid) TO app_role;
GRANT SELECT ON public.workspace_media TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.workspace_media(uuid,uuid) RETURNS SETOF public.workspace_media LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.workspace_media t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.workspace_media(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.workspace_media(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.workspace_media(uuid,uuid) TO app_role;
GRANT SELECT ON public.yojana_campaigns TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.yojana_campaigns(uuid,uuid) RETURNS SETOF public.yojana_campaigns LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.yojana_campaigns t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$read$;
ALTER FUNCTION ghhf_workspace.yojana_campaigns(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.yojana_campaigns(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.yojana_campaigns(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_tasks TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_tasks(uuid,uuid) RETURNS SETOF public.employee_tasks LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_tasks t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.assigned_to=a.id)
$read$;
ALTER FUNCTION ghhf_workspace.employee_tasks(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_tasks(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_tasks(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_attendance TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_attendance(uuid,uuid) RETURNS SETOF public.employee_attendance LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_attendance t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.user_id=a.id)
$read$;
ALTER FUNCTION ghhf_workspace.employee_attendance(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_attendance(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_attendance(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_leave_policies TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_leave_policies(uuid,uuid) RETURNS SETOF public.employee_leave_policies LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_leave_policies t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.active AND (t.employee_id IS NULL OR t.employee_id=a.id))
$read$;
ALTER FUNCTION ghhf_workspace.employee_leave_policies(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_policies(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_leave_policies(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_leave_types TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_leave_types(uuid,uuid) RETURNS SETOF public.employee_leave_types LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_leave_types t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.active)
$read$;
ALTER FUNCTION ghhf_workspace.employee_leave_types(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_types(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_leave_types(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_leave_requests TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_leave_requests(uuid,uuid) RETURNS SETOF public.employee_leave_requests LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_leave_requests t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.employee_id=a.id)
$read$;
ALTER FUNCTION ghhf_workspace.employee_leave_requests(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_requests(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_leave_requests(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_leave_allocations TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_leave_allocations(uuid,uuid) RETURNS SETOF public.employee_leave_allocations LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_leave_allocations t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND EXISTS(SELECT FROM public.employee_leave_requests r WHERE r.id=t.request_id AND r.employee_id=a.id))
$read$;
ALTER FUNCTION ghhf_workspace.employee_leave_allocations(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_allocations(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_leave_allocations(uuid,uuid) TO app_role;
GRANT SELECT ON public.employee_salary_records TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_salary_records(uuid,uuid) RETURNS SETOF public.employee_salary_records LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT t.* FROM public.employee_salary_records t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.employee_id=a.id AND t.approval_status='approved')
$read$;
ALTER FUNCTION ghhf_workspace.employee_salary_records(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_salary_records(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_salary_records(uuid,uuid) TO app_role;
COMMIT;
