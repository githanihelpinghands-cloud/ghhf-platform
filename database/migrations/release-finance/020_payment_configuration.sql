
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
END $$;

UPDATE financial_settings
SET collection_limit=500000,
    donation_limit=1000000,
    currency='INR',
    receipt_prefix='GHHF',
    updated_at=now()
WHERE id=1;

UPDATE financial_payment_methods
SET active=true
WHERE manual_only
AND code IN(
 'CASH',
 'BANK_TRANSFER',
 'CHEQUE',
 'UPI_RECORDED'
);

DO $$
BEGIN
 IF (
   SELECT count(*)
   FROM financial_payment_methods
   WHERE active AND manual_only
   AND code IN(
    'CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED'
   )
 )<>4 THEN
   RAISE EXCEPTION 'Payment method configuration incomplete';
 END IF;

 IF EXISTS(
   SELECT 1 FROM financial_payment_methods
   WHERE active AND NOT manual_only
 ) THEN
   RAISE EXCEPTION 'External payment method active';
 END IF;
END $$;

INSERT INTO audit_logs
(actor_id,action,entity_type,entity_id,metadata)
SELECT id,
 'FINANCIAL_CONFIGURATION_REHEARSAL',
 'financial_settings',
 '1',
 '{"collection_limit":500000,
   "donation_limit":1000000,
   "currency":"INR",
   "receipt_prefix":"GHHF",
   "rehearsal":true}'::jsonb
FROM users
WHERE role_code='ADMIN'
AND active
AND lower(email)='admin@ghhf.local';

SELECT currency,collection_limit,donation_limit,
       receipt_prefix,internal_finance_enabled,
       live_finance_enabled
FROM financial_settings WHERE id=1;

SELECT code,active,manual_only
FROM financial_payment_methods
ORDER BY code;

