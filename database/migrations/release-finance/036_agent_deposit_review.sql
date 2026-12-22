DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT UPDATE (status,verified_by,reconciled_by,reconciled_at,cheque_cleared_at,reason)
  ON public.agent_deposits TO ghhf_finance_owner;
GRANT SELECT,INSERT ON public.agent_deposit_allocations TO ghhf_finance_owner;
GRANT SELECT (id,deposit_id,evidence_kind,original_name,sha256),INSERT
  ON public.agent_deposit_evidence TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.attach_deposit_evidence(actor uuid,session_id uuid,agent uuid,deposit uuid,
  file_name text,media_type text,evidence_type text,content_bytes bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  payment record;
  result record;
  digest_hex text;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.evidence.submit',agent,false);
  SELECT d.status,d.payment_method INTO payment FROM public.agent_deposits d
  WHERE d.id=deposit AND d.agent_id=agent FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF payment.status<>'SUBMITTED' THEN
    RAISE EXCEPTION 'Evidence requires a submitted deposit' USING ERRCODE='23514';
  END IF;
  IF evidence_type IS NULL OR (evidence_type<>payment.payment_method AND
    NOT (payment.payment_method='CHEQUE' AND evidence_type='CHEQUE_CLEARANCE'))
    OR file_name IS NULL OR length(btrim(file_name)) NOT BETWEEN 1 AND 255 OR file_name ~ '[[:cntrl:]/\\]'
    OR content_bytes IS NULL OR octet_length(content_bytes) NOT BETWEEN 1 AND 5242880
    OR NOT coalesce(CASE media_type
      WHEN 'application/pdf' THEN substring(content_bytes FROM 1 FOR 5)=decode('255044462d','hex')
      WHEN 'image/png' THEN substring(content_bytes FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex')
      WHEN 'image/jpeg' THEN substring(content_bytes FROM 1 FOR 3)=decode('ffd8ff','hex')
      ELSE false END,false) THEN
    RAISE EXCEPTION 'Invalid deposit evidence' USING ERRCODE='22023';
  END IF;
  digest_hex := encode(public.digest(content_bytes,'sha256'),'hex');
  INSERT INTO public.agent_deposit_evidence(deposit_id,evidence_kind,original_name,mime_type,file_data,sha256,uploaded_by)
  VALUES(deposit,evidence_type,btrim(file_name),media_type,content_bytes,digest_hex,actor)
  RETURNING id,evidence_kind,original_name,sha256 INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'AGENT_DEPOSIT_EVIDENCE_UPLOADED','agent_deposit',deposit::text,
    jsonb_build_object('evidence_id',result.id,'sha256',digest_hex));
  RETURN to_jsonb(result);
END
$function$;

CREATE FUNCTION ghhf_finance.review_deposit(actor uuid,session_id uuid,agent uuid,deposit uuid,
  reconcile boolean,cheque_confirmed boolean,review_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  payment public.agent_deposits%ROWTYPE;
  custody record;
  accounts record;
  result record;
  total_remaining numeric;
  available numeric;
  applied numeric;
  posted_transaction uuid;
  posted_journal uuid;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.reconciliation.verify',agent,false);
  IF reconcile IS NULL OR length(review_reason)>500 THEN RAISE EXCEPTION 'Invalid deposit review' USING ERRCODE='22023'; END IF;
  SELECT * INTO payment FROM public.agent_deposits d WHERE d.id=deposit AND d.agent_id=agent FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF payment.submitted_by IS NULL OR actor=payment.submitted_by OR (reconcile AND actor=payment.verified_by) THEN
    RAISE EXCEPTION 'Independent deposit review is required' USING ERRCODE='42501';
  END IF;
  IF (NOT reconcile AND payment.status<>'SUBMITTED') OR
     (reconcile AND (payment.status<>'VERIFIED' OR payment.verified_by IS NULL)) THEN
    RAISE EXCEPTION 'Deposit status does not permit this review' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT FROM public.financial_payment_methods p WHERE p.code=payment.payment_method AND p.active AND p.manual_only)
     OR NOT EXISTS (SELECT FROM public.financial_reference_registry r WHERE r.namespace='agent-deposit'
       AND r.source_table='agent_deposits' AND r.source_id=deposit AND r.method=payment.payment_method
       AND r.reference=upper(btrim(payment.reference_number)))
     OR NOT EXISTS (SELECT FROM public.agent_deposit_evidence e WHERE e.deposit_id=deposit AND e.evidence_kind=payment.payment_method)
     OR (payment.payment_method='CHEQUE' AND (
       (NOT reconcile AND cheque_confirmed IS DISTINCT FROM true) OR (reconcile AND payment.cheque_cleared_at IS NULL)
       OR NOT EXISTS (SELECT FROM public.agent_deposit_evidence e WHERE e.deposit_id=deposit AND e.evidence_kind='CHEQUE_CLEARANCE')
     )) THEN
    RAISE EXCEPTION 'Approved method, payment reference and applicable deposit evidence are required' USING ERRCODE='23514';
  END IF;
  IF NOT reconcile THEN
    UPDATE public.agent_deposits d SET status='VERIFIED',verified_by=actor,
      reason=review_reason,cheque_cleared_at=CASE WHEN payment.payment_method='CHEQUE' THEN statement_timestamp() END
    WHERE d.id=deposit RETURNING d.id,d.agent_id,d.amount,d.status,d.verified_by INTO result;
  ELSE
    PERFORM 1 FROM public.financial_settings s WHERE s.id=1 AND s.internal_finance_enabled AND NOT s.live_finance_enabled FOR SHARE;
    IF NOT FOUND OR NOT EXISTS(SELECT FROM public.feature_flags f WHERE f.code='LIVE_FINANCE' AND NOT f.enabled) THEN
      RAISE EXCEPTION 'Authorized internal financial posting is locked' USING ERRCODE='23514';
    END IF;
    SELECT q.bank_id,q.receivable_id INTO accounts FROM public.agent_account_config q
    JOIN public.financial_accounts b ON b.id=q.bank_id AND b.code='1002' AND b.active AND b.account_type='BANK'
    JOIN public.financial_accounts r ON r.id=q.receivable_id AND r.code='1003' AND r.active AND r.account_type='AGENT_RECEIVABLE'
    WHERE q.id=1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved deposit posting accounts are unavailable' USING ERRCODE='23514'; END IF;
    total_remaining := payment.amount;
    FOR custody IN
      SELECT c.id,c.amount FROM public.agent_custody_records c
      WHERE c.agent_id=agent AND c.status='CONFIRMED' AND c.declared_by IS NOT NULL ORDER BY c.created_at,c.id FOR UPDATE
    LOOP
      SELECT custody.amount-coalesce(sum(a.amount),0) INTO available FROM public.agent_deposit_allocations a WHERE a.custody_id=custody.id;
      IF available<=0 THEN CONTINUE; END IF;
      applied := least(available,total_remaining);
      INSERT INTO public.agent_deposit_allocations(deposit_id,custody_id,amount,created_by) VALUES(deposit,custody.id,applied,actor);
      IF applied=available THEN UPDATE public.agent_custody_records c SET status='RECONCILED' WHERE c.id=custody.id; END IF;
      total_remaining := total_remaining-applied;
      EXIT WHEN total_remaining=0;
    END LOOP;
    IF total_remaining<>0 THEN RAISE EXCEPTION 'Insufficient confirmed custody' USING ERRCODE='23514'; END IF;
    INSERT INTO public.financial_transactions(transaction_identifier,record_type,deposit_id,amount,status,posting_actor,posted_at)
    VALUES('DEP-' || deposit::text,'AGENT_DEPOSIT',deposit,payment.amount,'POSTED',actor,statement_timestamp()) RETURNING id INTO posted_transaction;
    INSERT INTO public.financial_journals(journal_identifier,transaction_id,posting_date,accounting_classification,status,posting_actor)
    VALUES('JRN-DEP-' || deposit::text,posted_transaction,current_date,'AGENT_DEPOSIT_RECONCILIATION','DRAFT',actor) RETURNING id INTO posted_journal;
    INSERT INTO public.financial_journal_lines(journal_id,account_id,side,amount)
    VALUES(posted_journal,accounts.bank_id,'DEBIT',payment.amount),(posted_journal,accounts.receivable_id,'CREDIT',payment.amount);
    UPDATE public.financial_journals j SET status='POSTED',posted_at=statement_timestamp() WHERE j.id=posted_journal;
    UPDATE public.agent_deposits d SET status='RECONCILED',reconciled_by=actor,reconciled_at=statement_timestamp()
    WHERE d.id=deposit RETURNING d.id,d.agent_id,d.amount,d.status,d.reconciled_at INTO result;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN reconcile THEN 'AGENT_DEPOSIT_RECONCILED' ELSE 'AGENT_DEPOSIT_VERIFIED' END,
    'agent_deposit',deposit::text,jsonb_build_object('agentId',agent));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$function$;

ALTER FUNCTION ghhf_finance.attach_deposit_evidence(uuid,uuid,uuid,uuid,text,text,text,bytea) OWNER TO ghhf_finance_owner;
ALTER FUNCTION ghhf_finance.review_deposit(uuid,uuid,uuid,uuid,boolean,boolean,text) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.attach_deposit_evidence(uuid,uuid,uuid,uuid,text,text,text,bytea),
  ghhf_finance.review_deposit(uuid,uuid,uuid,uuid,boolean,boolean,text) FROM PUBLIC;
