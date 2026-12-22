DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT SELECT,INSERT ON public.agent_custody_records,public.agent_deposits TO ghhf_finance_owner;
GRANT UPDATE (status,confirmed_by,confirmed_at) ON public.agent_custody_records TO ghhf_finance_owner;
GRANT SELECT (user_id) ON public.agent_profiles TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.authorize_agent_action(actor uuid,session_id uuid,permission text,agent uuid,allow_self boolean)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $function$
DECLARE
  actor_role text;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role IS NULL OR (actor_role<>'ADMIN' AND (
     NOT (actor_role IN ('SUB_ADMIN','EMPLOYEE') OR (allow_self AND actor_role='AGENT' AND actor=agent))
     OR NOT EXISTS(SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code=permission)
  )) THEN
    RAISE EXCEPTION 'An active authorized financial actor is required' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT FROM public.users u JOIN public.agent_profiles p ON p.user_id=u.id
    WHERE u.id=agent AND u.active AND u.role_code='AGENT') THEN
    RAISE EXCEPTION 'An active agent account is required' USING ERRCODE='23514';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(agent::text,210325));
END
$function$;
ALTER FUNCTION ghhf_finance.authorize_agent_action(uuid,uuid,text,uuid,boolean) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.authorize_agent_action(uuid,uuid,text,uuid,boolean) FROM PUBLIC;

CREATE FUNCTION ghhf_finance.change_custody(actor uuid,session_id uuid,agent uuid,collection uuid,exact_amount text,custody uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  result record;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.agent_funds.write',agent,custody IS NULL);
  IF custody IS NULL THEN
    IF exact_amount IS NULL OR exact_amount !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$'
      OR exact_amount::numeric<=0 OR collection IS NULL THEN
      RAISE EXCEPTION 'A posted collection and exact positive amount are required' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.agent_custody_records(agent_id,collection_id,amount,status,declared_by)
    VALUES(agent,collection,exact_amount::numeric,'DECLARED',actor)
    RETURNING id,agent_id,collection_id,amount,status,created_at INTO result;
  ELSE
    IF actor=agent THEN
      RAISE EXCEPTION 'Custody requires an independent confirmer' USING ERRCODE='42501';
    END IF;
    UPDATE public.agent_custody_records c SET status='CONFIRMED',confirmed_by=actor,confirmed_at=statement_timestamp()
    WHERE c.id=custody AND c.agent_id=agent AND c.status='DECLARED'
      AND c.declared_by IS NOT NULL AND c.declared_by<>actor
    RETURNING c.id,c.agent_id,c.amount,c.status,c.confirmed_by,c.confirmed_at INTO result;
    IF NOT FOUND THEN RAISE EXCEPTION 'Custody cannot be independently confirmed' USING ERRCODE='23514'; END IF;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN custody IS NULL THEN 'AGENT_CUSTODY_DECLARED' ELSE 'AGENT_CUSTODY_CONFIRMED' END,
    'agent_custody_record',result.id::text,jsonb_build_object('agentId',agent,'amount',result.amount::text));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$function$;

CREATE FUNCTION ghhf_finance.submit_deposit(actor uuid,session_id uuid,agent uuid,exact_amount text,
  method text,payment_ref text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  result record;
  deposit_amount numeric;
  eligible numeric;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.agent_funds.write',agent,false);
  IF exact_amount IS NULL OR exact_amount !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$' OR exact_amount::numeric<=0
     OR method IS NULL OR method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS(SELECT FROM public.financial_payment_methods p WHERE p.code=method AND p.active AND p.manual_only)
     OR payment_ref IS NULL OR length(btrim(payment_ref))>120 OR upper(btrim(payment_ref)) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$' THEN
    RAISE EXCEPTION 'Invalid deposit amount, method or reference' USING ERRCODE='22023';
  END IF;
  deposit_amount := exact_amount::numeric;
  SELECT coalesce((SELECT sum(c.amount) FROM public.agent_custody_records c WHERE c.agent_id=agent
    AND c.status IN ('CONFIRMED','DEPOSITED','RECONCILED')),0) -
    coalesce((SELECT sum(d.amount) FROM public.agent_deposits d WHERE d.agent_id=agent
    AND d.status IN ('SUBMITTED','VERIFIED','RECONCILED')),0) INTO eligible;
  IF deposit_amount>eligible THEN RAISE EXCEPTION 'Deposit exceeds eligible outstanding custody' USING ERRCODE='23514'; END IF;
  INSERT INTO public.agent_deposits(agent_id,amount,payment_method,reference_number,status,submitted_at,submitted_by)
  VALUES(agent,deposit_amount,method,btrim(payment_ref),'SUBMITTED',statement_timestamp(),actor)
  RETURNING id,agent_id,amount,payment_method,reference_number,status,submitted_at INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'AGENT_DEPOSIT_SUBMITTED','agent_deposit',result.id::text,jsonb_build_object('agentId',agent,'amount',exact_amount));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$function$;

ALTER FUNCTION ghhf_finance.change_custody(uuid,uuid,uuid,uuid,text,uuid) OWNER TO ghhf_finance_owner;
ALTER FUNCTION ghhf_finance.submit_deposit(uuid,uuid,uuid,text,text,text) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.change_custody(uuid,uuid,uuid,uuid,text,uuid),
  ghhf_finance.submit_deposit(uuid,uuid,uuid,text,text,text) FROM PUBLIC;
