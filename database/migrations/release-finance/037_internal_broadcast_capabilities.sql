DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='ghhf_broadcast_owner') THEN
    CREATE ROLE ghhf_broadcast_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname='ghhf_broadcast_owner' AND
    (r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
    RAISE EXCEPTION 'Broadcast capability owner must be a protected standalone role';
  END IF;
END
$guard$;

CREATE TABLE public.internal_broadcast_control (
  id integer PRIMARY KEY CHECK(id=1),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.internal_broadcast_control(id) VALUES(1);
REVOKE ALL ON public.internal_broadcast_control FROM PUBLIC;
CREATE SCHEMA ghhf_broadcast AUTHORIZATION ghhf_broadcast_owner;
REVOKE ALL ON SCHEMA ghhf_broadcast FROM PUBLIC;
GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_broadcast_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid),public.qa_fixture_visible(text,uuid,boolean) TO ghhf_broadcast_owner;
GRANT SELECT ON public.internal_broadcast_control,public.broadcast_settings,
  public.broadcast_message_templates TO ghhf_broadcast_owner;
GRANT SELECT (id,active,role_code) ON public.users TO ghhf_broadcast_owner;
GRANT SELECT ON public.donation_campaigns,public.donation_requests,public.broadcast_jobs,
  public.broadcast_deliveries,public.campaign_popup_history TO ghhf_broadcast_owner;
GRANT UPDATE (status,updated_at) ON public.donation_campaigns,public.donation_requests TO ghhf_broadcast_owner;
GRANT INSERT,UPDATE (status,completed_at,attempts,updated_at,locked_at) ON public.broadcast_jobs TO ghhf_broadcast_owner;
GRANT INSERT ON public.broadcast_deliveries,public.broadcast_delivery_attempts,public.in_app_notifications TO ghhf_broadcast_owner;
GRANT INSERT,UPDATE (last_displayed_at,display_count) ON public.campaign_popup_history TO ghhf_broadcast_owner;
GRANT INSERT (actor_id,action,entity_type,entity_id,metadata) ON public.audit_logs TO ghhf_broadcast_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_broadcast_owner;

CREATE FUNCTION ghhf_broadcast.claim_popup(actor uuid,session_id uuid,campaign uuid,include_fixtures boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  claimed timestamptz;
BEGIN
  INSERT INTO public.campaign_popup_history(campaign_id,user_id,last_displayed_at)
  SELECT c.id,a.id,statement_timestamp()
  FROM public.donation_campaigns c JOIN ghhf_auth.session_actor(actor,session_id) a ON a.role_code=ANY(c.audience_roles)
  WHERE c.id=campaign AND c.status='ACTIVE' AND c.fund_classification IS NOT NULL
    AND c.starts_at<=statement_timestamp() AND c.ends_at>statement_timestamp()
    AND public.qa_fixture_visible('campaign',c.id,a.role_code='ADMIN' AND include_fixtures IS TRUE)
    AND EXISTS(SELECT FROM public.internal_broadcast_control ctl WHERE ctl.id=1 AND ctl.enabled)
    AND NOT EXISTS(SELECT FROM public.broadcast_settings s WHERE s.setting_key='popup_enabled' AND s.setting_value='false')
  FOR SHARE OF c
  ON CONFLICT(campaign_id,user_id) DO UPDATE SET
    last_displayed_at=statement_timestamp(),display_count=public.campaign_popup_history.display_count+1
  WHERE public.campaign_popup_history.last_displayed_at<=statement_timestamp()-interval '24 hours'
  RETURNING last_displayed_at INTO claimed;
  RETURN claimed;
END
$function$;

CREATE FUNCTION ghhf_broadcast.tick_in_app()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  scheduled record;
  message_title text;
  message_body text;
  changed integer;
  cycle_at timestamptz := statement_timestamp();
BEGIN
  IF NOT EXISTS (SELECT FROM public.internal_broadcast_control ctl WHERE ctl.id=1 AND ctl.enabled)
     OR NOT pg_try_advisory_xact_lock(4930063) THEN RETURN 0; END IF;
  WITH changed_states AS (
    UPDATE public.donation_campaigns c SET
      status=CASE WHEN c.ends_at<=cycle_at THEN 'EXPIRED' ELSE 'ACTIVE' END,updated_at=cycle_at
    WHERE (c.status IN ('APPROVED','ACTIVE','PAUSED') AND c.ends_at<=cycle_at)
       OR (c.status='APPROVED' AND c.fund_classification IS NOT NULL AND c.starts_at<=cycle_at AND c.ends_at>cycle_at)
    RETURNING c.id,c.status
  )
  INSERT INTO public.audit_logs(action,entity_type,entity_id,metadata)
  SELECT CASE WHEN status='ACTIVE' THEN 'MASTER17_ACTIVATE' ELSE 'MASTER17_EXPIRE' END,
         'DONATION_CAMPAIGN',id::text,'{}' FROM changed_states;
  UPDATE public.donation_requests r SET status=c.status,updated_at=cycle_at
  FROM public.donation_campaigns c WHERE c.request_id=r.id AND
    ((c.status='ACTIVE' AND r.status='APPROVED') OR
     (c.status='EXPIRED' AND r.status IN ('APPROVED','ACTIVE','PAUSED')));
  UPDATE public.broadcast_jobs j SET status='CANCELLED',updated_at=cycle_at
  FROM public.donation_campaigns c WHERE j.campaign_id=c.id AND c.status IN ('EXPIRED','CANCELLED','COMPLETED')
    AND j.channel='IN_APP' AND j.status IN ('SCHEDULED','PROCESSING','FAILED');
  UPDATE public.broadcast_jobs j SET status='SCHEDULED',locked_at=NULL,updated_at=cycle_at
  WHERE j.channel='IN_APP' AND j.status='PROCESSING' AND j.locked_at<cycle_at-interval '5 minutes';
  SELECT j.id AS job_id,c.id AS campaign_id,c.audience_roles,c.title,c.purpose,c.ends_at
    INTO scheduled FROM public.broadcast_jobs j JOIN public.donation_campaigns c ON c.id=j.campaign_id
    WHERE j.channel='IN_APP' AND j.status='SCHEDULED' AND j.scheduled_at<=cycle_at
      AND c.status='ACTIVE' AND c.fund_classification IS NOT NULL AND c.starts_at<=cycle_at AND c.ends_at>cycle_at
      AND public.qa_fixture_visible('campaign',c.id,false)
    ORDER BY j.scheduled_at,j.id LIMIT 1 FOR UPDATE OF j,c SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT t.subject,t.body INTO message_title,message_body FROM public.broadcast_message_templates t
  WHERE t.template_key='DONATION_REMINDER' AND t.channel='IN_APP' AND t.active AND t.approved_at IS NOT NULL
  ORDER BY t.version DESC LIMIT 1;
  message_title := replace(replace(coalesce(message_title,'{{title}}'),'{{title}}',scheduled.title),'{{purpose}}',scheduled.purpose);
  message_body := replace(replace(coalesce(message_body,'{{title}}: {{purpose}}'),'{{title}}',scheduled.title),'{{purpose}}',scheduled.purpose);
  WITH delivered AS (
    INSERT INTO public.broadcast_deliveries(job_id,campaign_id,user_id,channel,status,provider_code,delivered_at)
    SELECT scheduled.job_id,scheduled.campaign_id,u.id,'IN_APP','DELIVERED','IN_APP',cycle_at
    FROM public.users u WHERE u.active AND u.role_code=ANY(scheduled.audience_roles)
      AND public.qa_fixture_visible('user',u.id,false)
      AND NOT EXISTS(SELECT FROM public.broadcast_deliveries d WHERE d.campaign_id=scheduled.campaign_id
        AND d.user_id=u.id AND d.channel='IN_APP' AND d.status='DELIVERED' AND d.delivered_at>cycle_at-interval '72 hours')
    ON CONFLICT(job_id,user_id,channel) DO NOTHING RETURNING id,campaign_id,user_id
  ), attempts AS (
    INSERT INTO public.broadcast_delivery_attempts(delivery_id,attempt_no,status,provider_code)
    SELECT id,1,'DELIVERED','IN_APP' FROM delivered
  )
  INSERT INTO public.in_app_notifications(delivery_id,campaign_id,user_id,title,message)
  SELECT id,campaign_id,user_id,message_title,message_body FROM delivered;
  GET DIAGNOSTICS changed=ROW_COUNT;
  UPDATE public.broadcast_jobs j SET status='COMPLETED',attempts=j.attempts+1,locked_at=NULL,completed_at=cycle_at,updated_at=cycle_at
  WHERE j.id=scheduled.job_id;
  INSERT INTO public.broadcast_jobs(campaign_id,channel,scheduled_at,status)
  SELECT scheduled.campaign_id,'IN_APP',cycle_at+interval '72 hours','SCHEDULED'
  WHERE cycle_at+interval '72 hours'<scheduled.ends_at AND NOT EXISTS(
    SELECT FROM public.broadcast_jobs j WHERE j.campaign_id=scheduled.campaign_id AND j.channel='IN_APP' AND j.status='SCHEDULED')
  ON CONFLICT(campaign_id,channel,scheduled_at) DO NOTHING;
  RETURN changed;
END
$function$;

ALTER FUNCTION ghhf_broadcast.claim_popup(uuid,uuid,uuid,boolean) OWNER TO ghhf_broadcast_owner;
ALTER FUNCTION ghhf_broadcast.tick_in_app() OWNER TO ghhf_broadcast_owner;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ghhf_broadcast FROM PUBLIC;
