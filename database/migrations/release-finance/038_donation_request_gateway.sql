DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT INSERT,UPDATE (submitted_at,approved_by,approved_at,rejected_by,rejected_at,decision_reason,campaign_id)
  ON public.donation_requests TO ghhf_broadcast_owner;
GRANT INSERT ON public.donation_campaigns,public.donation_broadcast_audit TO ghhf_broadcast_owner;
GRANT USAGE ON SEQUENCE public.donation_broadcast_audit_id_seq TO ghhf_broadcast_owner;
GRANT SELECT (id,request_id,is_campaign_image,created_at) ON public.donation_request_files TO ghhf_broadcast_owner;

CREATE FUNCTION ghhf_broadcast.create_request(actor uuid,session_id uuid,title_arg text,purpose_arg text,
  description_arg text,amount_arg text,starts_arg timestamptz,ends_arg timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  actor_role text;
  created record;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role NOT IN ('ADMIN','SUB_ADMIN','AGENT','SUB_AGENT','EMPLOYEE','MEMBER') OR actor_role IS NULL THEN
    RAISE EXCEPTION 'An active donation requester is required' USING ERRCODE='42501';
  END IF;
  IF title_arg IS NULL OR length(btrim(title_arg)) NOT BETWEEN 1 AND 200
    OR purpose_arg IS NULL OR length(btrim(purpose_arg)) NOT BETWEEN 1 AND 1000
    OR description_arg IS NULL OR length(btrim(description_arg)) NOT BETWEEN 1 AND 10000
    OR amount_arg IS NULL OR amount_arg !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$'
    OR amount_arg::numeric<=0 OR starts_arg IS NULL OR ends_arg IS NULL
    OR NOT isfinite(starts_arg) OR NOT isfinite(ends_arg) OR ends_arg<=starts_arg THEN
    RAISE EXCEPTION 'Invalid donation request' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.donation_requests(requester_id,requester_role,title,purpose,description,requested_amount,starts_at,ends_at)
  VALUES(actor,actor_role,btrim(title_arg),btrim(purpose_arg),btrim(description_arg),amount_arg::numeric,starts_arg,ends_arg)
  RETURNING id,title,status,requested_amount::text,starts_at,ends_at,created_at INTO created;
  INSERT INTO public.donation_broadcast_audit(actor_id,entity_type,entity_id,action)
  VALUES(actor,'DONATION_REQUEST',created.id,'CREATE_DRAFT');
  RETURN to_jsonb(created);
END
$function$;

CREATE FUNCTION ghhf_broadcast.decide_request(actor uuid,session_id uuid,request_id_arg uuid,
  decision text,reason text,audience_arg text[],fund text,starts_arg timestamptz,ends_arg timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  requested public.donation_requests%ROWTYPE;
  actor_role text;
  campaign record;
  image_id uuid;
  due_at timestamptz;
  details jsonb := '{}'::jsonb;
  result jsonb;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role IS NULL OR (decision IS DISTINCT FROM 'SUBMIT' AND actor_role<>'ADMIN') THEN
    RAISE EXCEPTION 'An authorized donation requester or reviewer is required' USING ERRCODE='42501';
  END IF;
  IF decision IS NULL OR decision NOT IN ('SUBMIT','APPROVE','REJECT') THEN
    RAISE EXCEPTION 'Invalid donation request action' USING ERRCODE='22023';
  END IF;
  SELECT * INTO requested FROM public.donation_requests r WHERE r.id=request_id_arg FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF decision='SUBMIT' THEN
    IF actor<>requested.requester_id AND actor_role<>'ADMIN' THEN RETURN NULL; END IF;
    IF requested.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft requests can be submitted' USING ERRCODE='23514'; END IF;
    UPDATE public.donation_requests r SET status='PENDING',submitted_at=statement_timestamp(),updated_at=statement_timestamp()
    WHERE r.id=requested.id;
    result := jsonb_build_object('id',requested.id,'status','PENDING');
  ELSE
    IF actor=requested.requester_id THEN RAISE EXCEPTION 'Independent ADMIN approval is required' USING ERRCODE='42501'; END IF;
    IF requested.status<>'PENDING' THEN RAISE EXCEPTION 'Request is not awaiting approval' USING ERRCODE='23514'; END IF;
    IF decision='REJECT' THEN
      IF reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE='22023';
      END IF;
      UPDATE public.donation_requests r SET status='REJECTED',rejected_by=actor,rejected_at=statement_timestamp(),
        decision_reason=btrim(reason),updated_at=statement_timestamp() WHERE r.id=requested.id;
      details := jsonb_build_object('reason',btrim(reason));
      result := jsonb_build_object('id',requested.id,'status','REJECTED','decision_reason',btrim(reason));
    ELSE
      starts_arg := coalesce(starts_arg,requested.starts_at);
      ends_arg := coalesce(ends_arg,requested.ends_at);
      IF fund IS NULL OR fund NOT IN ('RESTRICTED','UNRESTRICTED')
        OR coalesce(cardinality(audience_arg),0) NOT BETWEEN 1 AND 6
        OR NOT audience_arg <@ ARRAY['ADMIN','SUB_ADMIN','AGENT','SUB_AGENT','EMPLOYEE','MEMBER']
        OR array_position(audience_arg,NULL) IS NOT NULL
        OR (SELECT count(DISTINCT role) FROM unnest(audience_arg) role)<>cardinality(audience_arg)
        OR NOT isfinite(starts_arg) OR NOT isfinite(ends_arg) OR ends_arg<=starts_arg OR ends_arg<=statement_timestamp() THEN
        RAISE EXCEPTION 'An approved audience, classification and valid future end are required' USING ERRCODE='22023';
      END IF;
      SELECT f.id INTO image_id FROM public.donation_request_files f
      WHERE f.request_id=requested.id AND f.is_campaign_image ORDER BY f.created_at DESC LIMIT 1;
      INSERT INTO public.donation_campaigns(request_id,title,purpose,description,target_amount,starts_at,ends_at,image_file_id,
        created_by,approved_by,audience_roles,fund_classification)
      VALUES(requested.id,requested.title,requested.purpose,requested.description,requested.requested_amount,
        starts_arg,ends_arg,image_id,requested.requester_id,actor,audience_arg,fund)
      RETURNING id,status INTO campaign;
      UPDATE public.donation_requests r SET status='APPROVED',approved_by=actor,approved_at=statement_timestamp(),
        campaign_id=campaign.id,updated_at=statement_timestamp() WHERE r.id=requested.id;
      SELECT greatest(starts_arg,statement_timestamp())+make_interval(hours=>coalesce((
        SELECT s.setting_value::text::integer FROM public.broadcast_settings s WHERE s.setting_key='first_reminder_delay_hours'
      ),0)) INTO due_at;
      IF due_at<ends_arg THEN
        INSERT INTO public.broadcast_jobs(campaign_id,channel,scheduled_at,status) VALUES(campaign.id,'IN_APP',due_at,'SCHEDULED');
      END IF;
      details := jsonb_build_object('campaign_id',campaign.id,'audience_roles',audience_arg,
        'starts_at',starts_arg,'ends_at',ends_arg,'fund_classification',fund);
      result := jsonb_build_object('id',requested.id,'status','APPROVED','campaign_id',campaign.id,'campaign_status',campaign.status);
    END IF;
  END IF;
  INSERT INTO public.donation_broadcast_audit(actor_id,entity_type,entity_id,action,metadata)
  VALUES(actor,'DONATION_REQUEST',requested.id,decision,details);
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'MASTER17_' || decision,'DONATION_REQUEST',requested.id::text,details);
  RETURN result;
END
$function$;
ALTER FUNCTION ghhf_broadcast.create_request(uuid,uuid,text,text,text,text,timestamptz,timestamptz) OWNER TO ghhf_broadcast_owner;
ALTER FUNCTION ghhf_broadcast.decide_request(uuid,uuid,uuid,text,text,text[],text,timestamptz,timestamptz) OWNER TO ghhf_broadcast_owner;
REVOKE ALL ON FUNCTION ghhf_broadcast.create_request(uuid,uuid,text,text,text,text,timestamptz,timestamptz),
  ghhf_broadcast.decide_request(uuid,uuid,uuid,text,text,text[],text,timestamptz,timestamptz) FROM PUBLIC;
