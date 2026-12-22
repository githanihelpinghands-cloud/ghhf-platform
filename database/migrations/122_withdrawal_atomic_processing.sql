-- Forward correction for migration 121. Apply only after verified target preflight.
BEGIN;
GRANT REFERENCES ON public.users,public.withdrawal_requests,public.financial_accounts TO ghhf_finance_owner;
GRANT INSERT(sub_agent_id,parent_agent_id,requested_amount,currency,reason,status,bank_name,bank_branch,account_holder_name,account_number,ifsc_code,pan_card_document_id,aadhaar_card_document_id,bank_account_document_id),
 UPDATE(status,parent_agent_reviewed_by,parent_agent_reviewed_at,parent_agent_review_reason,parent_final_approved_by,parent_final_approved_at,parent_final_reason,admin_reviewed_by,admin_reviewed_at,admin_review_reason,paid_by,paid_at,payment_method,payment_reference,payment_evidence) ON public.withdrawal_requests TO ghhf_finance_owner;
GRANT INSERT(withdrawal_request_id,actor_id,action,from_status,to_status,reason,metadata) ON public.withdrawal_audit_log TO ghhf_finance_owner;
CREATE SCHEMA ghhf_withdraw AUTHORIZATION ghhf_finance_owner;
SET LOCAL ROLE ghhf_finance_owner;
CREATE TABLE ghhf_withdraw.requests(
 actor uuid NOT NULL REFERENCES public.users(id), key uuid NOT NULL, payload jsonb NOT NULL,
 request uuid UNIQUE REFERENCES public.withdrawal_requests(id), PRIMARY KEY(actor,key));
CREATE TABLE ghhf_withdraw.journals(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), withdrawal uuid UNIQUE NOT NULL REFERENCES public.withdrawal_requests(id),
 amount numeric(14,2) NOT NULL CHECK(amount>0), debit_account uuid NOT NULL REFERENCES public.financial_accounts(id),
 credit_account uuid NOT NULL REFERENCES public.financial_accounts(id), actor uuid NOT NULL REFERENCES public.users(id),
 evidence text NOT NULL CHECK(length(trim(evidence))>0), reference text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), CHECK(debit_account<>credit_account));
CREATE TABLE ghhf_withdraw.journal_lines(
 journal uuid REFERENCES ghhf_withdraw.journals(id), side text CHECK(side IN ('DEBIT','CREDIT')),
 account uuid NOT NULL, amount numeric(14,2) NOT NULL CHECK(amount>0), PRIMARY KEY(journal,side));
CREATE TABLE ghhf_withdraw.accounts(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 payable uuid NOT NULL REFERENCES public.financial_accounts(id), bank uuid NOT NULL REFERENCES public.financial_accounts(id), CHECK(payable<>bank));
CREATE TABLE ghhf_withdraw.audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request uuid NOT NULL, actor uuid NOT NULL, action text NOT NULL,
 metadata jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(request,action));
CREATE FUNCTION ghhf_withdraw.process(actor uuid,sid uuid,operation text,target uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE role text; w public.withdrawal_requests; old ghhf_withdraw.requests; balance numeric;
 amount numeric; parent uuid; status_to text; debit uuid; credit uuid; jid uuid;
BEGIN
 SELECT u.role_code INTO role FROM users u JOIN sessions s ON s.user_id=u.id
 WHERE u.id=actor AND u.active AND NOT u.is_deceased AND s.id=sid AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp();
 IF role IS NULL OR NOT EXISTS(select from financial_settings where id=1 and internal_finance_enabled) THEN RAISE insufficient_privilege; END IF;
 IF operation='submit' THEN
 IF role NOT IN ('AGENT','SUB_AGENT') OR target IS NULL THEN RAISE insufficient_privilege; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text||target::text,122));
 SELECT * INTO old FROM ghhf_withdraw.requests WHERE requests.actor=process.actor AND key=target;
 IF FOUND THEN
 IF old.payload<>p THEN RAISE EXCEPTION 'Idempotency key reused with different details' USING ERRCODE='P1221'; END IF;
 RETURN (select to_jsonb(r)||'{"replay":true}'::jsonb from withdrawal_requests r where id=old.request);
 END IF;
 IF p->>'requested_amount' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Invalid amount' USING ERRCODE='P1221'; END IF;
 amount:=(p->>'requested_amount')::numeric;
 IF amount<=0 OR nullif(trim(p->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'Positive amount and reason required' USING ERRCODE='P1221'; END IF;
 IF nullif(trim(p->>'bank_name'),'') IS NULL OR nullif(trim(p->>'account_holder_name'),'') IS NULL
 OR coalesce(p->>'account_number','') !~ '^[0-9]{6,30}$' OR coalesce(p->>'ifsc_code','') !~ '^[A-Z]{4}0[A-Z0-9]{6}$'
 THEN RAISE EXCEPTION 'Valid bank details required' USING ERRCODE='P1221'; END IF;
 SELECT available_balance INTO balance FROM incentive_wallets WHERE user_id=actor FOR UPDATE;
 IF balance IS NULL OR balance<amount THEN RAISE EXCEPTION 'Insufficient available balance' USING ERRCODE='P1221'; END IF;
 IF role='SUB_AGENT' THEN
 SELECT parent_agent_id INTO parent FROM agent_profiles a JOIN users u ON u.id=a.parent_agent_id AND u.active AND u.role_code='AGENT' WHERE a.user_id=actor;
 IF parent IS NULL OR (select count(distinct document_type) from withdrawal_documents where uploaded_by=actor AND id IN
 ((p->>'pan_card_document_id')::uuid,(p->>'aadhaar_card_document_id')::uuid,(p->>'bank_account_document_id')::uuid))<>3
 THEN RAISE EXCEPTION 'Eligible parent and three owned documents required' USING ERRCODE='P1221'; END IF;
 END IF;
 INSERT INTO ghhf_withdraw.requests VALUES(actor,target,p,NULL);
 INSERT INTO withdrawal_requests(sub_agent_id,parent_agent_id,requested_amount,currency,reason,status,
 bank_name,bank_branch,account_holder_name,account_number,ifsc_code,pan_card_document_id,aadhaar_card_document_id,bank_account_document_id)
 VALUES(actor,parent,amount,'INR',p->>'reason','SUBMITTED',p->>'bank_name',p->>'bank_branch',p->>'account_holder_name',p->>'account_number',p->>'ifsc_code',
 (p->>'pan_card_document_id')::uuid,(p->>'aadhaar_card_document_id')::uuid,(p->>'bank_account_document_id')::uuid) RETURNING * INTO w;
 UPDATE ghhf_withdraw.requests SET request=w.id WHERE requests.actor=process.actor AND key=target;
 RETURN to_jsonb(w);
 END IF;
 SELECT * INTO w FROM withdrawal_requests WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE='P1222'; END IF;
 IF operation='parent-review' THEN
 IF role<>'AGENT' OR actor IS DISTINCT FROM w.parent_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status NOT IN ('SUBMITTED','PARENT_REVIEW') THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 IF p->>'action'<>'forward_to_admin' THEN RAISE EXCEPTION 'Unsupported parent action' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status='ADMIN_REVIEW',parent_agent_reviewed_by=actor,parent_agent_reviewed_at=clock_timestamp(),parent_agent_review_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='parent-final-approval' THEN
 IF role<>'AGENT' OR actor IS DISTINCT FROM w.parent_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status<>'ADMIN_APPROVED' THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 status_to:=CASE p->>'action' WHEN 'approve' THEN 'APPROVED_FOR_PAYMENT' WHEN 'reject' THEN 'PARENT_FINAL_REJECTED' END;
 IF status_to IS NULL THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status=status_to,parent_final_approved_by=actor,parent_final_approved_at=clock_timestamp(),parent_final_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='admin-review' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF NOT ((w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR w.status='ADMIN_REVIEW') THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 status_to:=CASE p->>'action' WHEN 'approve' THEN 'ADMIN_APPROVED' WHEN 'reject' THEN 'ADMIN_REJECTED' END;
 IF status_to IS NULL OR (status_to='ADMIN_REJECTED' AND nullif(trim(p->>'reason'),'') IS NULL) THEN RAISE EXCEPTION 'Invalid action or missing rejection reason' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status=status_to,admin_reviewed_by=actor,admin_reviewed_at=clock_timestamp(),admin_review_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='pay' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status='PAID' THEN
 IF w.payment_reference=p->>'payment_reference' AND w.payment_method=p->>'payment_method' AND w.payment_evidence=p->>'payment_evidence'
 THEN RETURN to_jsonb(w)||'{"replay":true}'::jsonb; END IF;
 RAISE EXCEPTION 'Payment already recorded with different details' USING ERRCODE='P1221'; END IF;
 IF NOT ((w.parent_agent_id IS NULL AND w.status='ADMIN_APPROVED') OR (w.parent_agent_id IS NOT NULL AND w.status='APPROVED_FOR_PAYMENT')) THEN RAISE EXCEPTION 'Payment not approved' USING ERRCODE='P1221'; END IF;
 IF p->>'payment_method' IS DISTINCT FROM 'BANK_TRANSFER' OR nullif(trim(p->>'payment_reference'),'') IS NULL OR nullif(trim(p->>'payment_evidence'),'') IS NULL THEN RAISE EXCEPTION 'Manual payment evidence required' USING ERRCODE='P1221'; END IF;
 SELECT a.payable,a.bank INTO debit,credit FROM ghhf_withdraw.accounts a JOIN financial_accounts d ON d.id=a.payable AND d.active AND d.account_type='LIABILITY' JOIN financial_accounts c ON c.id=a.bank AND c.active AND c.account_type='BANK';
 IF debit IS NULL THEN RAISE EXCEPTION 'Approved withdrawal accounting mapping required' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status='PAID',paid_by=actor,paid_at=clock_timestamp(),payment_method=p->>'payment_method',payment_reference=p->>'payment_reference',payment_evidence=p->>'payment_evidence' WHERE id=target RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.journals(withdrawal,amount,debit_account,credit_account,actor,evidence,reference) VALUES(w.id,w.requested_amount,debit,credit,actor,w.payment_evidence,w.payment_reference) RETURNING id INTO jid;
 INSERT INTO ghhf_withdraw.journal_lines VALUES(jid,'DEBIT',debit,w.requested_amount),(jid,'CREDIT',credit,w.requested_amount);
 IF (select sum(case l.side when 'DEBIT' then l.amount else -l.amount end) from ghhf_withdraw.journal_lines l where l.journal=jid)<>0 THEN RAISE EXCEPTION 'Unbalanced withdrawal journal'; END IF;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'PAID',jsonb_build_object('journal',jid,'amount',w.requested_amount,'reference',w.payment_reference));
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='P1221'; END IF;
 RETURN to_jsonb(w);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ghhf_withdraw FROM PUBLIC;
GRANT USAGE ON SCHEMA ghhf_withdraw TO app_role;
GRANT EXECUTE ON FUNCTION ghhf_withdraw.process(uuid,uuid,text,uuid,jsonb) TO app_role;
RESET ROLE;
-- Existing historical postings remain unchanged.
CREATE OR REPLACE FUNCTION public.complete_withdrawal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF OLD.status IN ('ADMIN_APPROVED','APPROVED_FOR_PAYMENT') AND NEW.status='PAID' THEN
 IF NEW.requested_amount IS DISTINCT FROM OLD.requested_amount OR NEW.sub_agent_id IS DISTINCT FROM OLD.sub_agent_id OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.paid_by IS NULL OR nullif(trim(NEW.payment_reference),'') IS NULL OR nullif(trim(NEW.payment_evidence),'') IS NULL THEN RAISE EXCEPTION 'Invalid settlement'; END IF;
 UPDATE incentive_wallets SET reserved_withdrawal_amount=reserved_withdrawal_amount-OLD.requested_amount,approved_balance=approved_balance-OLD.requested_amount,total_withdrawn=total_withdrawn+OLD.requested_amount,updated_at=clock_timestamp()
 WHERE user_id=OLD.sub_agent_id AND reserved_withdrawal_amount>=OLD.requested_amount AND approved_balance>=OLD.requested_amount;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reservation missing'; END IF;
 INSERT INTO incentive_ledger(wallet_user_id,entry_type,source_entity_type,source_entity_id,amount,currency,status,calculation_basis,description,created_by)
 VALUES(OLD.sub_agent_id,'WITHDRAWAL_COMPLETION','WITHDRAWAL_REQUEST',OLD.id,OLD.requested_amount,OLD.currency,'COMPLETED',jsonb_build_object('withdrawal_request_id',OLD.id,'payment_reference',NEW.payment_reference),'Manual withdrawal completed',NEW.paid_by);
 END IF;
 RETURN NEW;
END $$;
-- Parent-final rejection must release a previously approved reservation.
DO $$ DECLARE definition text:=pg_get_functiondef('public.release_withdrawal_balance()'::regprocedure); BEGIN
 IF strpos(definition,$needle$OLD.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW')$needle$)>0 THEN
 EXECUTE replace(definition,$needle$OLD.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW')$needle$,$new$OLD.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW', 'ADMIN_APPROVED')$new$); END IF;
END $$;
COMMIT;


