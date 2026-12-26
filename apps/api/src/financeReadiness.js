import { db } from "./db.js";
import { protectedAuthentication } from "./auth.js";

const approvedAccountTypes = {
  "1001": "CASH", "1002": "BANK", "1003": "AGENT_RECEIVABLE", "1004": "CHEQUE_CLEARING",
  "2001": "LIABILITY", "2002": "LIABILITY", "3001": "FUND_BALANCE", "4001": "COLLECTION_INCOME",
  "4002": "DONATION_INCOME", "4003": "DONATION_INCOME", "5001": "EXPENSE", "5002": "EXPENSE"
};
const approvedMethods = ["CASH", "BANK_TRANSFER", "CHEQUE", "UPI_RECORDED"];
const lockedFlags = ["PAYMENT_GATEWAY","PRODUCTION_DEPLOYMENT","LIVE_BROADCASTS",
  "BROADCAST_DELIVERY","BROADCAST_SMS","BROADCAST_WHATSAPP","BROADCAST_EMAIL","LIVE_EMAIL","LIVE_WHATSAPP"];

export async function financeReadiness() {
  const { rows: [state] } = await db.query(`
    WITH approved_accounts AS (
      SELECT key AS code,value AS type FROM jsonb_each_text($1::jsonb)
    ), approved_methods AS (
      SELECT unnest($2::text[]) AS code
    ), approved_mappings AS (
      SELECT k.record_type,k.category,p.code AS method,k.credit,
        CASE WHEN p.code='CASH' THEN '1001' ELSE '1002' END AS debit
      FROM (VALUES ('COLLECTION','__DEFAULT__','4001'),('DONATION','__DEFAULT__','4002'),
                   ('DONATION','__CAMPAIGN__','4003')) k(record_type,category,credit)
      CROSS JOIN approved_methods p
    ), officers AS (
      SELECT u.id,
        bool_or(p.permission_code IN ('finance.transactions.verify','finance.collection.verify')) AS verify_collection,
        bool_or(p.permission_code IN ('finance.transactions.verify','finance.donation.verify')) AS verify_donation,
        bool_or(p.permission_code IN ('finance.transactions.approve','finance.collection.approve')) AS approve_collection,
        bool_or(p.permission_code IN ('finance.transactions.approve','finance.donation.approve')) AS approve_donation,
        bool_or(p.permission_code='finance.reconciliation.verify') AS deposits,
        bool_or(p.permission_code='finance.agent_funds.write') AS custody
      FROM public.users u JOIN public.user_permissions p ON p.user_id=u.id
      WHERE u.active AND u.role_code IN ('EMPLOYEE','SUB_ADMIN') GROUP BY u.id
    )
    SELECT
      (SELECT count(*) FROM public.financial_accounts WHERE active)=12 AND NOT EXISTS (
        SELECT FROM approved_accounts e WHERE NOT EXISTS (
          SELECT FROM public.financial_accounts a WHERE a.code=e.code AND a.account_type=e.type AND a.active
        )
      ) AS accounts,
      NOT EXISTS (SELECT FROM public.financial_accounts WHERE active AND opening_balance<>0) AS opening_balances,
      (SELECT count(*) FROM public.financial_account_mappings WHERE active)=12 AND NOT EXISTS (
        SELECT FROM approved_mappings e WHERE NOT EXISTS (
          SELECT FROM public.financial_account_mappings m
          JOIN public.financial_accounts d ON d.id=m.debit_account_id AND d.active AND d.code=e.debit
          JOIN public.financial_accounts c ON c.id=m.credit_account_id AND c.active AND c.code=e.credit
          WHERE m.record_type=e.record_type AND m.category=e.category AND m.payment_method=e.method AND m.active
        )
      ) AS mappings,
      (SELECT count(*) FROM public.financial_payment_methods WHERE active)=4 AND NOT EXISTS (
        SELECT FROM approved_methods e WHERE NOT EXISTS (
          SELECT FROM public.financial_payment_methods p WHERE p.code=e.code AND p.active AND p.manual_only
        )
      ) AS payment_methods,
      EXISTS (SELECT FROM public.financial_settings WHERE id=1 AND currency='INR'
        AND collection_limit=500000 AND donation_limit=1000000 AND receipt_prefix='GHHF') AS settings,
      EXISTS (SELECT FROM public.agent_account_config q
        JOIN public.financial_accounts b ON b.id=q.bank_id AND b.active AND b.code='1002' AND b.account_type='BANK'
        JOIN public.financial_accounts r ON r.id=q.receivable_id AND r.active AND r.code='1003' AND r.account_type='AGENT_RECEIVABLE'
        WHERE q.id=1) AS agent_configuration,
      current_user=$4 AND session_user=$4 AND current_database()=$5
        AND NOT has_table_privilege(current_user,'public.financial_journals','INSERT, UPDATE, DELETE')
        AND NOT has_table_privilege(current_user,'public.financial_collections','INSERT, UPDATE, DELETE')
        AND NOT has_table_privilege(current_user,'public.financial_donations','INSERT, UPDATE, DELETE')
        AND NOT has_table_privilege(current_user,'public.agent_deposit_allocations','INSERT, UPDATE, DELETE')
        AND NOT has_table_privilege(current_user,'public.financial_settings','INSERT, UPDATE, DELETE')
        AS restricted_runtime,
      NOT EXISTS (SELECT FROM public.financial_journals j LEFT JOIN public.financial_journal_lines l ON l.journal_id=j.id
        WHERE j.status='POSTED' GROUP BY j.id
        HAVING coalesce(sum(l.amount) FILTER (WHERE l.side='DEBIT'),0)<=0 OR
        coalesce(sum(l.amount) FILTER (WHERE l.side='DEBIT'),0)<>coalesce(sum(l.amount) FILTER (WHERE l.side='CREDIT'),0))
        AS journal_integrity,
      (SELECT count(*) FROM public.feature_flags WHERE code=ANY($3::text[]) AND NOT enabled)=cardinality($3::text[])
        AND EXISTS (SELECT FROM public.feature_flags WHERE code='LIVE_FINANCE' AND enabled)
        AND EXISTS (SELECT FROM public.financial_settings WHERE id=1 AND internal_finance_enabled
          AND live_finance_enabled) AS integration_locks,
      EXISTS (SELECT FROM public.users WHERE active AND role_code='ADMIN') AND
      EXISTS (SELECT FROM officers v JOIN officers a ON a.id<>v.id WHERE v.verify_collection AND a.approve_collection)
        AND EXISTS (SELECT FROM officers v JOIN officers a ON a.id<>v.id WHERE v.verify_donation AND a.approve_donation)
        AND EXISTS (SELECT FROM officers v JOIN officers a ON a.id<>v.id WHERE v.deposits AND a.deposits)
        AND EXISTS (SELECT FROM officers WHERE custody)
        AND EXISTS (SELECT FROM public.users WHERE active AND role_code='AGENT') AS independent_officer_permissions
  `, [JSON.stringify(approvedAccountTypes), approvedMethods, lockedFlags,
    process.env.EXPECTED_RUNTIME_ROLE ?? "", process.env.EXPECTED_DATABASE ?? ""]);
  const {rows:[settings]}=await db.query(
    "SELECT internal_finance_enabled FROM public.financial_settings WHERE id=1");
  if(typeof settings?.internal_finance_enabled!=="boolean") {
    throw new Error("Financial activation state is unavailable");
  }
  const active=settings.internal_finance_enabled;
  const reactivation={blocked:protectedAuthentication,reason:protectedAuthentication
    ? "API reactivation is locked pending owner-approved qualification and implementation. The initial activation procedure must not be run against an existing database."
    : null};
  if(!protectedAuthentication){
    const checks=Object.fromEntries(Object.entries(state).filter(([key])=>![
      "restricted_runtime","independent_officer_permissions"
    ].includes(key)));
    return {ready:Object.values(checks).every(Boolean),active,checks,reactivation};
  }
  const checks = {
    ...state,
    restricted_runtime: state.restricted_runtime === true,
    genuine_officer_confirmation: false,
    protected_write_gateway_qualification: false,
    recovery_qualification: false
  };
  return { ready: Object.values(checks).every(Boolean), active, checks, reactivation };
}
