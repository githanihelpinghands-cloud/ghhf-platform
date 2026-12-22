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
CREATE SCHEMA ghhf_notification AUTHORIZATION ghhf_notification_owner;
REVOKE ALL ON SCHEMA ghhf_notification FROM PUBLIC;
GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_notification_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid),public.qa_fixture_visible(text,uuid,boolean)
  TO ghhf_notification_owner;
GRANT SELECT (id) ON public.users TO ghhf_notification_owner;
GRANT SELECT (user_id,permission_code) ON public.user_permissions TO ghhf_notification_owner;
GRANT SELECT ON public.in_app_notifications,public.donation_campaigns,public.workspace_history,
  public.workspace_records,public.audit_logs,public.donation_requests,public.financial_collections,
  public.agent_deposits,public.member_kyc_documents,public.his_benefit_claims TO ghhf_notification_owner;
GRANT INSERT (actor_id,action,entity_type,entity_id) ON public.audit_logs TO ghhf_notification_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_notification_owner;

CREATE FUNCTION ghhf_notification.inbox(actor_arg uuid,session_arg uuid,include_arg boolean)
RETURNS TABLE(id text,campaign_id uuid,title text,message text,created_at timestamptz,
  read_at timestamptz,category text,destination text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $feed$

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

CREATE FUNCTION ghhf_notification.mark(actor_arg uuid,session_arg uuid,include_arg boolean,
  operation text,selected_ids text[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $mark$
DECLARE
  changed integer;
BEGIN
  IF NOT EXISTS(SELECT FROM ghhf_auth.session_actor(actor_arg,session_arg)) THEN
    RAISE EXCEPTION 'Active notification session required' USING ERRCODE='42501';
  END IF;
  IF operation IS NULL OR operation NOT IN ('read','read-all','clear-read')
    OR (operation='read' AND (coalesce(cardinality(selected_ids),0) NOT BETWEEN 1 AND 100 OR EXISTS (
      SELECT FROM unnest(selected_ids) entry WHERE entry !~ '^(campaign:[0-9a-f-]{36}|(audit|workspace):[0-9]+)$'
    ))) THEN
    RAISE EXCEPTION 'Invalid notification action' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor_arg::text,451878));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id)
  SELECT actor_arg,CASE WHEN operation='clear-read' THEN 'NOTIFICATION_CENTER_CLEAR' ELSE 'NOTIFICATION_CENTER_READ' END,
         'notification_center',item.id
  FROM ghhf_notification.inbox(actor_arg,session_arg,include_arg) item
  WHERE (operation='clear-read' AND item.read_at IS NOT NULL) OR
        (operation<>'clear-read' AND item.read_at IS NULL AND (operation='read-all' OR item.id=ANY(selected_ids)));
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END
$mark$;

ALTER FUNCTION ghhf_notification.inbox(uuid,uuid,boolean) OWNER TO ghhf_notification_owner;
ALTER FUNCTION ghhf_notification.mark(uuid,uuid,boolean,text,text[]) OWNER TO ghhf_notification_owner;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ghhf_notification FROM PUBLIC;
