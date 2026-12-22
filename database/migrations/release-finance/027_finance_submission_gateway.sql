DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true)
     OR EXISTS (SELECT FROM public.feature_flags WHERE enabled)
     OR NOT EXISTS (SELECT FROM public.financial_settings
                      WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled) THEN
    RAISE EXCEPTION 'A verified, locked release database is required';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname='ghhf_finance_owner') THEN
    CREATE ROLE ghhf_finance_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT FROM pg_catalog.pg_roles r WHERE r.rolname='ghhf_finance_owner' AND
      (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
       OR EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
  ) THEN
    RAISE EXCEPTION 'Financial capability owner must be a protected standalone role';
  END IF;
END
$guard$;

CREATE SCHEMA ghhf_finance AUTHORIZATION ghhf_finance_owner;
REVOKE ALL ON SCHEMA ghhf_finance FROM PUBLIC;
GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_finance_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid) TO ghhf_finance_owner;
GRANT SELECT ON public.financial_settings,public.financial_payment_methods TO ghhf_finance_owner;
GRANT SELECT (id,active,role_code) ON public.users TO ghhf_finance_owner;
GRANT SELECT (id,status,starts_at,ends_at,fund_classification) ON public.donation_campaigns TO ghhf_finance_owner;
GRANT SELECT,INSERT ON public.financial_collections,public.financial_donations TO ghhf_finance_owner;
GRANT SELECT,INSERT,DELETE ON public.financial_reference_registry TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE (response_status,response_body) ON public.financial_idempotency TO ghhf_finance_owner;
GRANT INSERT (actor_id,action,entity_type,entity_id,metadata) ON public.audit_logs TO ghhf_finance_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.submit_record(actor uuid, session_id uuid, kind text, payload jsonb,
                                           request_key text, request_hash text)
RETURNS TABLE(body jsonb,replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  amount_value numeric;
  payment_method text := payload->>'payment_method';
  payment_reference text := nullif(btrim(payload->>'payment_reference'),'');
  campaign uuid := (payload->>'campaign_id')::uuid;
  payer uuid := (payload->>'payer_id')::uuid;
  collector uuid := coalesce((payload->>'collector_id')::uuid,actor);
  previous public.financial_idempotency%ROWTYPE;
  config public.financial_settings%ROWTYPE;
  created record;
  operation_name text := kind || '.create';
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF kind IS NULL OR kind NOT IN ('collections','donations') THEN
    RAISE EXCEPTION 'Invalid financial record type' USING ERRCODE='22023';
  END IF;
  IF request_key IS NOT NULL THEN
    IF length(request_key) NOT BETWEEN 8 AND 128 OR request_hash IS NULL OR request_hash !~ '^[a-f0-9]{64}$' THEN
      RAISE EXCEPTION 'Invalid idempotency key or digest' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_idempotency(actor_id,idempotency_key,operation,request_hash)
    VALUES(actor,request_key,operation_name,request_hash) ON CONFLICT (actor_id,idempotency_key) DO NOTHING;
    IF NOT FOUND THEN
      SELECT * INTO STRICT previous FROM public.financial_idempotency i
      WHERE i.actor_id=actor AND i.idempotency_key=request_key;
      IF previous.operation<>operation_name OR previous.request_hash<>request_hash OR previous.response_body IS NULL THEN
        RAISE EXCEPTION 'Idempotency key already used for another request' USING ERRCODE='23505';
      END IF;
      RETURN QUERY SELECT previous.response_body,true;
      RETURN;
    END IF;
  END IF;
  SELECT * INTO STRICT config FROM public.financial_settings s WHERE s.id=1;
  IF payload->>'amount' IS NULL OR payload->>'amount' !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'Invalid exact amount' USING ERRCODE='22023';
  END IF;
  amount_value := (payload->>'amount')::numeric;
  IF amount_value<=0 OR amount_value>
      (CASE WHEN kind='collections' THEN config.collection_limit ELSE config.donation_limit END) THEN
    RAISE EXCEPTION 'Amount exceeds the configured limits' USING ERRCODE='22023';
  END IF;
  IF payload->>'currency' IS DISTINCT FROM config.currency::text THEN
    RAISE EXCEPTION 'Invalid financial currency' USING ERRCODE='22023';
  END IF;
  IF payment_method IS NULL OR payment_method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS(SELECT FROM public.financial_payment_methods p WHERE p.code=payment_method AND p.manual_only AND p.active)
     OR (payment_method<>'CASH' AND payment_reference IS NULL)
     OR (payment_reference IS NOT NULL AND (length(payment_reference)>120 OR upper(payment_reference) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$')) THEN
    RAISE EXCEPTION 'Invalid manual payment method or reference' USING ERRCODE='22023';
  END IF;
  IF kind='collections' THEN
    IF payer IS NULL OR payer=actor OR payer=collector OR nullif(btrim(payload->>'category'),'') IS NULL
       OR length(payload->>'description')>2000 THEN
      RAISE EXCEPTION 'Invalid collection payer or details' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_collections(reference,collector_id,payer_id,amount,currency,category,
      payment_method,payment_reference,collected_at,description,created_by)
    VALUES('COL-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      collector,payer,amount_value,config.currency,payload->>'category',payment_method,payment_reference,
      coalesce((payload->>'collected_at')::timestamptz,statement_timestamp()),payload->>'description',actor)
    RETURNING id,reference,status,amount,currency,created_at INTO created;
  ELSE
    IF (payload->>'donor_user_id' IS NULL AND nullif(btrim(payload->>'donor_name'),'') IS NULL)
       OR nullif(btrim(payload->>'purpose'),'') IS NULL OR length(payload->>'notes')>2000 THEN
      RAISE EXCEPTION 'Invalid donation donor or details' USING ERRCODE='22023';
    END IF;
    IF campaign IS NOT NULL AND NOT EXISTS (
      SELECT FROM public.donation_campaigns c WHERE c.id=campaign AND c.status='ACTIVE'
      AND c.starts_at<=statement_timestamp() AND c.ends_at>statement_timestamp() AND c.fund_classification IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Donation campaign is not active and classified' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_donations(reference,donor_user_id,donor_name,amount,currency,purpose,
      campaign_id,payment_method,payment_reference,donated_at,notes,created_by)
    VALUES('DON-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      (payload->>'donor_user_id')::uuid,payload->>'donor_name',amount_value,config.currency,payload->>'purpose',
      campaign,payment_method,payment_reference,
      coalesce((payload->>'donated_at')::timestamptz,statement_timestamp()),payload->>'notes',actor)
    RETURNING id,reference,status,amount,currency,created_at INTO created;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_CREATED',kind,created.id::text,'{}');
  body := to_jsonb(created) || jsonb_build_object('amount',created.amount::text);
  IF request_key IS NOT NULL THEN
    UPDATE public.financial_idempotency i SET response_status=201,response_body=body
    WHERE i.actor_id=actor AND i.idempotency_key=request_key;
  END IF;
  replay := false;
  RETURN NEXT;
END
$function$;
ALTER FUNCTION ghhf_finance.submit_record(uuid,uuid,text,jsonb,text,text) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.submit_record(uuid,uuid,text,jsonb,text,text) FROM PUBLIC;
