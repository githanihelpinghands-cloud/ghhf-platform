
SET LOCAL lock_timeout='5s';

DO $$
BEGIN
 IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true)
 THEN
   RAISE EXCEPTION 'Rehearsal database required';
 END IF;

 IF (
   SELECT count(*) FROM users
   WHERE role_code='ADMIN'
   AND active
   AND lower(email)='admin@ghhf.local'
 )<>1 THEN
   RAISE EXCEPTION 'Unique active ADMIN required';
 END IF;

 IF EXISTS(SELECT 1 FROM financial_accounts)
 OR EXISTS(SELECT 1 FROM financial_transactions)
 OR EXISTS(SELECT 1 FROM financial_journals)
 THEN
   RAISE EXCEPTION 'Fresh accounting baseline required';
 END IF;
END $$;

INSERT INTO financial_accounts
(code,name,account_type,active,created_by)
SELECT
 a.code,a.name,a.account_type,true,u.id
FROM (
 VALUES
 ('1001','Cash in Hand','CASH'),
 ('1002','Foundation Bank','BANK'),
 ('1003','Agent Receivable','AGENT_RECEIVABLE'),
 ('1004','Cheque Clearing','CHEQUE_CLEARING'),
 ('2001','Refund Payable','LIABILITY'),
 ('2002','Restricted Funds','LIABILITY'),
 ('3001','Foundation General Fund','FUND_BALANCE'),
 ('4001','Collection Income','COLLECTION_INCOME'),
 ('4002','General Donation Income','DONATION_INCOME'),
 ('4003','Campaign Donation Income','DONATION_INCOME'),
 ('5001','Administrative Expenses','EXPENSE'),
 ('5002','Programme Expenses','EXPENSE')
) AS a(code,name,account_type)
CROSS JOIN users u
WHERE u.role_code='ADMIN'
AND u.active
AND lower(u.email)='admin@ghhf.local';

INSERT INTO agent_account_config
(id,bank_id,receivable_id)
SELECT 1,b.id,r.id
FROM financial_accounts b
CROSS JOIN financial_accounts r
WHERE b.code='1002'
AND r.code='1003';

DO $$
BEGIN
 IF (SELECT count(*) FROM financial_accounts)<>12
 THEN
   RAISE EXCEPTION 'Account inventory mismatch';
 END IF;

 IF EXISTS(
   SELECT 1 FROM financial_accounts
   WHERE created_by IS NULL
   OR NOT active
 )
 THEN
   RAISE EXCEPTION 'Invalid account configuration';
 END IF;

 IF EXISTS(SELECT 1 FROM financial_transactions)
 OR EXISTS(SELECT 1 FROM financial_journals)
 THEN
   RAISE EXCEPTION 'Unexpected financial posting';
 END IF;
END $$;

