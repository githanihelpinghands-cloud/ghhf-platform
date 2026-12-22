SET LOCAL lock_timeout='5s';

DO $$
BEGIN
 IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true)
 OR NOT EXISTS(
   SELECT 1 FROM financial_settings
   WHERE id=1
   AND NOT internal_finance_enabled
   AND NOT live_finance_enabled
 )
 OR EXISTS(SELECT 1 FROM feature_flags WHERE enabled)
 THEN
   RAISE EXCEPTION 'Rehearsal protection failed';
 END IF;

 IF (SELECT count(*) FROM financial_accounts
     WHERE active AND opening_balance=0)<>12
 OR EXISTS(SELECT 1 FROM financial_transactions)
 THEN
   RAISE EXCEPTION 'Accounting baseline mismatch';
 END IF;

 IF (
   SELECT count(*) FROM users
   WHERE active AND role_code='ADMIN'
   AND lower(email)='admin@ghhf.local'
 )<>1 THEN
   RAISE EXCEPTION 'Unique active ADMIN required';
 END IF;

 IF EXISTS(SELECT 1 FROM financial_account_mappings)
 THEN
   RAISE EXCEPTION 'Existing mappings require preservation';
 END IF;
END $$;

INSERT INTO financial_account_mappings
(
 record_type,category,payment_method,
 debit_account_id,credit_account_id,
 active,configured_by,configured_at,reason
)
SELECT
 r.record_type,r.category,m.method,
 debit.id,credit.id,true,u.id,now(),
 'Owner-approved default accounting configuration'
FROM (
 VALUES
 ('COLLECTION','__DEFAULT__','4001'),
 ('DONATION','__DEFAULT__','4002'),
 ('DONATION','__CAMPAIGN__','4003')
) AS r(record_type,category,credit_code)
CROSS JOIN (
 VALUES
 ('CASH','1001'),
 ('BANK_TRANSFER','1002'),
 ('CHEQUE','1002'),
 ('UPI_RECORDED','1002')
) AS m(method,debit_code)
JOIN financial_accounts debit
 ON debit.code=m.debit_code AND debit.active
JOIN financial_accounts credit
 ON credit.code=r.credit_code AND credit.active
CROSS JOIN users u
WHERE u.active
AND u.role_code='ADMIN'
AND lower(u.email)='admin@ghhf.local';

DO $$
BEGIN
 IF (SELECT count(*) FROM financial_account_mappings
     WHERE active)<>12 THEN
   RAISE EXCEPTION 'Mapping inventory mismatch';
 END IF;

 IF EXISTS(SELECT 1 FROM financial_transactions)
 THEN
   RAISE EXCEPTION 'Unexpected financial posting';
 END IF;
END $$;

INSERT INTO audit_logs
(actor_id,action,entity_type,entity_id,metadata)
SELECT id,
 'FINANCIAL_MAPPING_REHEARSAL',
 'financial_settings','1',
 '{"mapping_count":12,"rehearsal":true}'::jsonb
FROM users
WHERE active AND role_code='ADMIN'
AND lower(email)='admin@ghhf.local';

SELECT m.record_type,m.category,m.payment_method,
 d.code AS debit,c.code AS credit,m.active
FROM financial_account_mappings m
JOIN financial_accounts d ON d.id=m.debit_account_id
JOIN financial_accounts c ON c.id=m.credit_account_id
ORDER BY m.record_type,m.category,m.payment_method;

