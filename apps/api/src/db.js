import "dotenv/config";
import pg from "pg";
import { poolOptions, vercelRuntime } from './serverlessRuntime.js';

export const db = new pg.Pool(poolOptions());
if (vercelRuntime) db.on('error', error => console.error('Database pool error', {code:error.code || 'UNAVAILABLE'}));

export async function audit(actor, action, metadata = {}) {
  await db.query(
    `INSERT INTO audit_logs(actor_id, action, metadata)
     VALUES ($1, $2, $3::jsonb)`,
    [actor, action, JSON.stringify(metadata)]
  );
}
// Only authenticated dashboard GET handlers can select from these session-scoped readers.
import { AsyncLocalStorage } from "node:async_hooks";
export const readSession = new AsyncLocalStorage();
const query = db.query.bind(db);
const sources = /\b(FROM|JOIN)\s+(benefit_evidence(?=\s+e\s+WHERE\s+e\.claim_id=c\.id)|his_claim_history|admin_backup_records|agent_fund_transactions|donation_broadcast_audit|donation_request_files|his_benefit_rules|permission_history|workspace_closure_policies|workspace_media|yojana_campaigns|yojana_allocations|employee_work_report_evidence(?=\s+e\s+WHERE\s+e\.report_id=r\.id)|internal_broadcast_control|employee_attendance_evidence|employee_incentive_records|campaign_classification_history|campaign_popup_history|broadcast_settings|broadcast_jobs|broadcast_deliveries|broadcast_message_templates|death_claims|employee_tasks|employee_attendance|employee_leave_policies|employee_leave_types|employee_leave_requests|employee_leave_allocations|employee_salary_records)\b(?!\s*\()/gi;
const employeeSources = /\b(FROM|JOIN)\s+(employee_documents|employee_task_updates)\b(?!\s*\()/gi;
db.query = function(text, values, ...rest) {
  const actor = readSession.getStore();
  if (!actor || typeof text !== "string" || !/^\s*(SELECT|WITH)\b/i.test(text) ||
      (values !== undefined && !Array.isArray(values))) return query(text, values, ...rest);
  const args = values || [];
  const scoped = text
    .replace("FROM public.internal_broadcast_control ctl","FROM internal_broadcast_control ctl")
    // Admin readers filter evidence and expose only the name field from claim forms.
    .replace("FROM employee_attendance_evidence e WHERE e.attendance_id=a.id AND e.content IS NOT NULL","FROM employee_attendance_evidence e WHERE e.attendance_id=a.id")
    .replace("dc.form_details->>'deceased_name'","dc.deceased_name")
    .replace(employeeSources, (_, keyword, table) =>
    keyword + " ghhf_workspace." + table + "($" + (args.length+1) + ",$" + (args.length+2) + ")")
    .replace(sources, (_, keyword, table) =>
    keyword + " ghhf_workspace." + table + "($" + (args.length+1) + ",$" + (args.length+2) + ")");
  return scoped === text ? query(text,values,...rest) : query(scoped,[...args,...actor],...rest);
};
