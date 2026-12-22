BEGIN;
SET LOCAL ROLE ghhf_finance_owner;
CREATE OR REPLACE FUNCTION ghhf_withdraw.process(actor uuid,sid uuid,operation text,target uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE role text; owner_role text; w public.withdrawal_requests; old ghhf_withdraw.requests; balance numeric;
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
 IF role='AGENT' THEN PERFORM ghhf_withdraw.validate_unverified_bank(p);
 ELSE
 IF nullif(trim(p->>'bank_name'),'') IS NULL OR nullif(trim(p->>'account_holder_name'),'') IS NULL
 OR coalesce(p->>'account_number','') !~ '^[0-9]{6,30}$' OR coalesce(p->>'ifsc_code','') !~ '^[A-Z]{4}0[A-Z0-9]{6}$'
 THEN RAISE EXCEPTION 'Valid bank details required' USING ERRCODE='P1221'; END IF;
 END IF;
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
 VALUES(actor,parent,amount,'INR',p->>'reason','SUBMITTED',p->>'bank_name',p->>'bank_branch',p->>'account_holder_name',p->>'account_number',CASE WHEN role='AGENT' THEN NULL ELSE p->>'ifsc_code' END,
 (p->>'pan_card_document_id')::uuid,(p->>'aadhaar_card_document_id')::uuid,(p->>'bank_account_document_id')::uuid) RETURNING * INTO w;
 UPDATE ghhf_withdraw.requests SET request=w.id WHERE requests.actor=process.actor AND key=target;
 IF role='AGENT' THEN
 INSERT INTO ghhf_withdraw.bank_revisions(request,revision,actor,details,action) VALUES(w.id,1,actor,ghhf_withdraw.bank_payload(p),'SUBMITTED');
 UPDATE withdrawal_requests SET bank_warning=(p->>'ifsc_code' !~ '^[A-Z]{4}0[A-Z0-9]{6}$') WHERE id=w.id RETURNING * INTO w;
 END IF;
 RETURN to_jsonb(w);
 END IF;
 SELECT * INTO w FROM withdrawal_requests WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE='P1222'; END IF;
 SELECT role_code INTO owner_role FROM users WHERE id=w.sub_agent_id;
 IF (owner_role='AGENT' AND w.parent_agent_id IS NOT NULL) OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NULL) OR owner_role NOT IN ('AGENT','SUB_AGENT') THEN RAISE EXCEPTION 'Withdrawal owner role requires reconciliation' USING ERRCODE='P1241'; END IF;
 IF operation='bank-details' THEN
 IF NOT(role='ADMIN' OR actor=w.sub_agent_id) THEN RAISE insufficient_privilege; END IF;
 RETURN to_jsonb(w)||jsonb_build_object('review_context',jsonb_build_object('owner_role',owner_role,'direct_admin_review',owner_role='AGENT' AND w.parent_agent_id IS NULL,'can_review',role='ADMIN' AND actor<>w.sub_agent_id AND ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id)),'can_approve',role='ADMIN' AND actor<>w.sub_agent_id AND NOT w.correction_required AND ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id))))||jsonb_build_object('bank_details',coalesce((select details from ghhf_withdraw.bank_revisions where request=w.id order by revision desc limit 1),ghhf_withdraw.bank_payload(to_jsonb(w))));
 END IF;
 IF operation IN ('return-correction','correct') THEN
 IF w.parent_agent_id IS NOT NULL OR w.status<>'SUBMITTED' THEN RAISE EXCEPTION 'Correction state changed' USING ERRCODE='P1221'; END IF;
 IF operation='return-correction' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.correction_required OR nullif(trim(p->>'reason'),'') IS NULL OR length(p->>'reason')>1000 THEN RAISE EXCEPTION 'Correction reason required or already returned' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET correction_required=true,correction_reason=p->>'reason' WHERE id=w.id RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'RETURN_CORRECTION:'||(select coalesce(max(revision),0) from ghhf_withdraw.bank_revisions where request=w.id),jsonb_build_object('reason',p->>'reason'));
 ELSE
 IF role<>'AGENT' OR actor<>w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF NOT w.correction_required THEN
 IF (select details from ghhf_withdraw.bank_revisions where request=w.id order by revision desc limit 1)=ghhf_withdraw.bank_payload(p) THEN RETURN to_jsonb(w)||'{"replay":true}'::jsonb; END IF;
 RAISE EXCEPTION 'Request was not returned for correction' USING ERRCODE='P1221'; END IF;
 PERFORM ghhf_withdraw.validate_unverified_bank(p);
 INSERT INTO ghhf_withdraw.bank_revisions(request,revision,actor,details,action) SELECT w.id,coalesce(max(revision),0)+1,process.actor,ghhf_withdraw.bank_payload(p),'CORRECTED' FROM ghhf_withdraw.bank_revisions WHERE request=w.id;
 UPDATE withdrawal_requests SET bank_name=p->>'bank_name',bank_branch=p->>'bank_branch',account_holder_name=p->>'account_holder_name',account_number=p->>'account_number',ifsc_code=NULL,bank_warning=(p->>'ifsc_code' !~ '^[A-Z]{4}0[A-Z0-9]{6}$'),correction_required=false,correction_reason=NULL WHERE id=w.id RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'CORRECTED:'||(select max(revision) from ghhf_withdraw.bank_revisions where request=w.id),jsonb_build_object('reservation_preserved',true));
 END IF;
 RETURN to_jsonb(w);
 END IF;
 IF operation='admin-review' AND p->>'action'='approve' AND w.correction_required THEN RAISE EXCEPTION 'Bank details await correction' USING ERRCODE='P1221'; END IF;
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
 IF NOT ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id)) THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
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


CREATE OR REPLACE FUNCTION ghhf_withdraw.enforce_owner_role() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE owner_role text;
BEGIN
 SELECT role_code INTO owner_role FROM users WHERE id=NEW.sub_agent_id;
 IF owner_role='AGENT' THEN
 IF NEW.parent_agent_id IS NOT NULL THEN RAISE EXCEPTION 'Agent own withdrawal must not have a parent' USING ERRCODE='23514'; END IF;
 ELSIF owner_role='SUB_AGENT' THEN
 IF NEW.parent_agent_id IS NULL OR NEW.parent_agent_id=NEW.sub_agent_id OR NOT EXISTS(select from users where id=NEW.parent_agent_id and role_code='AGENT') THEN RAISE EXCEPTION 'Sub-Agent request requires its eligible Parent Agent' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(select from agent_profiles where user_id=NEW.sub_agent_id AND parent_agent_id=NEW.parent_agent_id) THEN RAISE EXCEPTION 'Sub-Agent parent ownership mismatch' USING ERRCODE='23514'; END IF;
 ELSE RAISE EXCEPTION 'Withdrawal owner must be Agent or Sub-Agent' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.sub_agent_id IS DISTINCT FROM OLD.sub_agent_id OR NEW.parent_agent_id IS DISTINCT FROM OLD.parent_agent_id OR NEW.requested_amount IS DISTINCT FROM OLD.requested_amount OR NEW.currency IS DISTINCT FROM OLD.currency) THEN RAISE EXCEPTION 'Withdrawal ownership, amount and parent are immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ghhf_withdraw.enforce_owner_role() FROM PUBLIC;
RESET ROLE;
CREATE TRIGGER enforce_withdrawal_owner_role BEFORE INSERT OR UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION ghhf_withdraw.enforce_owner_role();
COMMIT;
