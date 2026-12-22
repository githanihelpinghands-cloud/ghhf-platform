import {Router} from "express";
import {authenticate,protectedAuthentication} from "./auth.js";
import {db} from "./db.js";
import {includeQaFixtures} from "./qaFixtures.js";

const router=Router();
router.use(authenticate);

// Project only fixed event messages. Audit metadata and private payloads are never returned.
const feed=`
WITH viewer AS (
  SELECT id,role_code,$2::boolean AS show_fixtures
  FROM users WHERE id=$1 AND active
), candidates AS (
  SELECT 'campaign:'||n.id AS id,n.campaign_id,n.title,n.message,n.created_at,n.read_at,
         'campaign' AS category,NULL::text AS destination
  FROM in_app_notifications n JOIN viewer v ON n.user_id=v.id
  JOIN donation_campaigns c ON c.id=n.campaign_id JOIN users maker ON maker.id=c.created_by
  WHERE public.qa_fixture_visible('campaign',c.id,v.show_fixtures) AND public.qa_fixture_visible('notification',n.id,v.show_fixtures)
    AND v.role_code=ANY(c.audience_roles)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event cancelled','An event linked to your booking was cancelled. Your booking history has been retained.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/seat-booked' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE h.module_key='events' AND h.action='CANCEL'
    AND EXISTS(SELECT 1 FROM workspace_records b WHERE b.module_key='event-bookings'
        AND b.owner=v.id AND b.payload->>'eventId'=r.id::text AND b.status IN ('SUBMITTED','APPROVED','BOOKED'))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
     CASE a.action WHEN 'MASTER17_SUBMIT' THEN 'Donation request submitted'
       WHEN 'MASTER17_APPROVE' THEN 'Donation request approved' ELSE 'Donation request rejected' END,
     CASE WHEN a.action='MASTER17_REJECT' THEN COALESCE(r.decision_reason,'Your donation request was rejected.')
       ELSE 'A donation request has been updated.' END,a.created_at,NULL,'donation',
     CASE WHEN v.role_code='ADMIN' THEN '/admin/all-donation-requests?record='||r.id
       WHEN v.role_code IN ('AGENT','SUB_AGENT') THEN '/agent/dashboard?view=my-donation-requests&record='||r.id
       WHEN v.role_code='EMPLOYEE' THEN '/employee/dashboard?view=my-donation-requests&record='||r.id ELSE '/my-donation-requests?record='||r.id END
  FROM audit_logs a JOIN donation_requests r ON r.id::text=a.entity_id
  JOIN users maker ON maker.id=r.requester_id CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_REQUEST'
    AND public.qa_fixture_visible('request',r.id,v.show_fixtures)
    AND ((a.action='MASTER17_SUBMIT' AND v.role_code='ADMIN') OR
         (a.action IN ('MASTER17_APPROVE','MASTER17_REJECT') AND r.requester_id=v.id))
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'COLLECTIONS_CREATED' THEN 'Collection submitted'
      WHEN 'COLLECTIONS_VERIFY' THEN 'Collection verified'
      WHEN 'COLLECTIONS_REJECT' THEN 'Collection rejected' ELSE 'Collection approved' END,
    CASE WHEN a.action='COLLECTIONS_REJECT' AND c.collector_id=v.id
      THEN COALESCE(a.metadata->>'reason',c.review_reason,'The collection was rejected.')
      ELSE 'A collection associated with your account has been updated.' END,a.created_at,NULL,'finance',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/all-collections?record='||c.id
      WHEN c.collector_id=v.id AND v.role_code IN ('AGENT','SUB_AGENT') THEN '/agent/dashboard?view=collection&record='||c.id END
  FROM audit_logs a JOIN financial_collections c ON c.id::text=a.entity_id
  JOIN viewer v ON c.payer_id=v.id OR c.collector_id=v.id OR
    (v.role_code='ADMIN' AND a.action='COLLECTIONS_CREATED' AND a.metadata->>'source'='agent_submission')
  JOIN users maker ON maker.id=c.created_by
  WHERE a.entity_type='collections' AND a.action IN ('COLLECTIONS_CREATED','COLLECTIONS_VERIFY','COLLECTIONS_APPROVE','COLLECTIONS_REJECT')
    AND public.qa_fixture_visible('collection',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'Deposit reconciled','An agent deposit was reconciled.',
         a.created_at,NULL,'finance',CASE WHEN v.role_code='ADMIN' THEN '/admin/agent-fund' END
  FROM audit_logs a JOIN agent_deposits d ON d.id::text=a.entity_id
  JOIN viewer v ON v.id=d.agent_id
  WHERE a.action='AGENT_DEPOSIT_RECONCILED' AND public.qa_fixture_visible('deposit',d.id,v.show_fixtures)
    AND public.qa_fixture_visible('user',d.agent_id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE WHEN a.action='MEMBER_REGISTERED' THEN 'Member registration recorded'
         WHEN a.action IN ('KYC_APPROVED','KYC_APPROVE') THEN 'KYC approved'
         WHEN a.action IN ('KYC_REJECTED','KYC_REJECT') THEN 'KYC rejected' ELSE 'Account permissions updated' END,
    'An authorized account update has been recorded.',a.created_at,NULL,'account',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/permission-history' END
  FROM audit_logs a CROSS JOIN viewer v
  LEFT JOIN member_kyc_documents k ON a.entity_type='KYC' AND k.id::text=a.entity_id
  WHERE ((a.entity_id=v.id::text AND a.action IN ('MEMBER_REGISTERED','PERMISSION_GRANT','PERMISSION_REVOKE',
       'FINANCIAL_PERMISSION_GRANTED','FINANCIAL_PERMISSION_REVOKED')) OR
       (k.user_id=v.id AND a.action IN ('KYC_APPROVED','KYC_REJECTED','KYC_APPROVE','KYC_REJECT')))
    AND public.qa_fixture_visible('user',v.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'MASTER17_SUBMIT' THEN 'HIS claim submitted'
      WHEN 'MASTER17_VERIFY' THEN 'HIS claim verified'
      WHEN 'MASTER17_APPROVED' THEN 'HIS claim approved' ELSE 'HIS claim rejected' END,
    CASE WHEN h.claimant_id=v.id THEN COALESCE(a.metadata->>'reason','Your HIS claim was updated.')
      ELSE 'An HIS claim was submitted for review.' END,
    a.created_at,NULL,'claims',CASE WHEN v.role_code='ADMIN' THEN '/admin/his-claim?record='||h.id WHEN v.role_code='EMPLOYEE' THEN '/employee/dashboard?view=my-claim-his&record='||h.id END
  FROM audit_logs a JOIN his_benefit_claims h ON h.id::text=a.entity_id
  JOIN viewer v ON h.claimant_id=v.id OR (v.role_code='ADMIN' AND a.action='MASTER17_SUBMIT')
  WHERE a.entity_type='HIS_CLAIM' AND a.action IN ('MASTER17_SUBMIT','MASTER17_VERIFY','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',h.claimant_id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'MASTER17_REGISTER' THEN 'Yojana application submitted'
      WHEN 'MASTER17_APPROVED' THEN 'Yojana application approved'
      WHEN 'MASTER17_REJECTED' THEN 'Yojana application rejected' ELSE 'Yojana application reviewed' END,
    CASE WHEN b.user_id=v.id THEN COALESCE(a.metadata->>'reason','Your Yojana application status changed.')
      ELSE 'A Yojana application was submitted for review.' END,
    a.created_at,NULL,'claims',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/all-yojana-applications?scheme='||b.scheme_id||'&applicant='||b.user_id
      WHEN v.role_code IN ('AGENT','SUB_AGENT') THEN '/agent/dashboard?view=yojana-applications&scheme='||b.scheme_id
      ELSE '/yojana?scheme='||b.scheme_id END
  FROM audit_logs a JOIN yojana_beneficiaries b ON b.scheme_id::text=a.entity_id AND b.user_id::text=a.metadata->>'user_id'
  JOIN viewer v ON b.user_id=v.id OR (v.role_code='ADMIN' AND a.action='MASTER17_REGISTER')
  WHERE a.entity_type='YOJANA_BENEFICIARY' AND a.action IN ('MASTER17_REGISTER','MASTER17_ELIGIBLE','MASTER17_INELIGIBLE','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',b.user_id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'MASTER17_PENDING_AGENT' THEN 'Yojana application submitted for Agent review'
      WHEN 'MASTER17_PENDING_ADMIN' THEN 'Yojana application ready for Admin review'
      WHEN 'MASTER17_CORRECTION_REQUIRED' THEN 'Yojana application needs correction'
      WHEN 'MASTER17_AGENT_CORRECTION_REQUIRED' THEN 'Yojana application needs correction'
      WHEN 'MASTER17_AGENT_REJECTED' THEN 'Parent Agent rejected a Yojana application'
      WHEN 'MASTER17_REOPENED' THEN 'Admin reopened a Yojana application'
      WHEN 'MASTER17_AWAITING_MARRIAGE' THEN 'Preliminary review complete. Post-marriage evidence required'
      WHEN 'MASTER17_PENDING_FINAL_VERIFICATION' THEN 'Yojana final verification required'
      WHEN 'MASTER17_VERIFIED' THEN 'Yojana application verified'
      WHEN 'MASTER17_APPROVED' THEN 'Yojana application approved' ELSE 'Yojana application rejected' END,
    'Open the Yojana workspace to review the application status.',a.created_at,NULL,'claims',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/all-yojana-applications?application='||a.entity_id
      WHEN v.role_code IN ('AGENT','SUB_AGENT') THEN '/agent/dashboard?view=yojana-applications&application='||a.entity_id
      WHEN v.role_code='EMPLOYEE' THEN '/employee/dashboard?view='||
        CASE WHEN EXISTS(SELECT 1 FROM yojana_applications app JOIN yojana_schemes s ON s.id=app.scheme_id
          WHERE app.id::text=a.entity_id AND s.scheme_key='SHAADI') THEN 'shaadi-yojana' ELSE 'beti-padhao' END||'&application='||a.entity_id
      ELSE '/yojana?application='||a.entity_id END
  FROM audit_logs a CROSS JOIN viewer v
  WHERE a.entity_type='YOJANA_APPLICATION' AND a.action IN ('MASTER17_PENDING_AGENT','MASTER17_PENDING_ADMIN',
    'MASTER17_CORRECTION_REQUIRED','MASTER17_AWAITING_MARRIAGE','MASTER17_PENDING_FINAL_VERIFICATION',
    'MASTER17_VERIFIED','MASTER17_APPROVED','MASTER17_REJECTED','MASTER17_AGENT_REJECTED',
    'MASTER17_AGENT_CORRECTION_REQUIRED','MASTER17_REOPENED')
    AND (v.id::text IN (a.metadata->>'applicant_id',a.metadata->>'submitter_id')
      OR (a.action IN ('MASTER17_PENDING_AGENT','MASTER17_APPROVED','MASTER17_REJECTED','MASTER17_REOPENED')
        AND v.id::text=a.metadata->>'assigned_agent_id' AND v.role_code='AGENT' AND (
          EXISTS(SELECT FROM member_profiles mp JOIN agent_profiles ap ON ap.user_id=mp.registered_via_agent_id
            WHERE mp.user_id::text=a.metadata->>'applicant_id' AND v.id IN (mp.registered_via_agent_id,ap.parent_agent_id))
          OR EXISTS(SELECT FROM agent_profiles ap JOIN users u ON u.id=ap.user_id
            WHERE ap.user_id::text=a.metadata->>'applicant_id' AND u.role_code='SUB_AGENT' AND ap.parent_agent_id=v.id)))
      OR (v.role_code='ADMIN' AND a.action IN ('MASTER17_PENDING_ADMIN','MASTER17_PENDING_FINAL_VERIFICATION','MASTER17_VERIFIED','MASTER17_AGENT_REJECTED')))
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.metadata->>'status'
      WHEN 'PENDING_AGENT_REVIEW' THEN 'Death Claim ready for Parent Agent review'
      WHEN 'PENDING_ADMIN_REVIEW' THEN 'Death Claim ready for Admin review'
      WHEN 'CORRECTION_REQUIRED' THEN 'Death Claim needs correction'
      WHEN 'APPROVED' THEN 'Death Claim approved'
      ELSE 'Death Claim rejected' END,
    'Open Death Claim to see the current status.',a.created_at,NULL,'claims',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/death-claim?claim='||a.entity_id
      WHEN v.role_code='EMPLOYEE' THEN '/employee/dashboard?view=death-claim&claim='||a.entity_id
      WHEN v.role_code='SUB_AGENT' THEN '/sub-agent/dashboard?view=death-claim&claim='||a.entity_id
      WHEN v.role_code='AGENT' AND v.id::text=a.metadata->>'requester_id' THEN '/agent/dashboard?view=death-claim&claim='||a.entity_id
      WHEN v.role_code='AGENT' THEN '/agent/dashboard?view=death-claim-requests&claim='||a.entity_id END
  FROM audit_logs a CROSS JOIN viewer v
  WHERE a.entity_type='DEATH_CLAIM' AND a.action IN ('DEATH_CLAIM_SUBMITTED','DEATH_CLAIM_PENDING_ADMIN_REVIEW',
    'DEATH_CLAIM_CORRECTION_REQUIRED','DEATH_CLAIM_APPROVED','DEATH_CLAIM_REJECTED')
    AND (v.id::text=a.metadata->>'requester_id'
      OR (v.role_code='AGENT' AND v.id::text=a.metadata->>'assigned_agent_id')
      OR (v.role_code='ADMIN' AND a.metadata->>'status'='PENDING_ADMIN_REVIEW'))
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,
    CASE r.module_key WHEN 'withdrawals' THEN CASE r.payload->>'requestType'
      WHEN 'AGENT' THEN 'Agent withdrawal request updated' WHEN 'CUSTOMER' THEN 'Customer withdrawal request updated'
      ELSE 'Withdrawal request updated' END
      WHEN 'claims' THEN 'Claim updated' WHEN 'event-bookings' THEN 'Event booking updated'
      ELSE 'Complaint updated' END,
    'A workspace request was submitted or reviewed.',h.created_at,NULL,'workspace',
    CASE WHEN v.role_code='ADMIN' THEN CASE r.module_key
      WHEN 'withdrawals' THEN CASE r.payload->>'requestType' WHEN 'AGENT' THEN '/admin/agent-withdrawal'
        WHEN 'CUSTOMER' THEN '/admin/customer-withdrawal' END
      WHEN 'claims' THEN '/admin/death-claim?record='||r.id
      WHEN 'complaints' THEN '/admin/complaints-solutions' WHEN 'event-bookings' THEN '/admin/seat-booked' END END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN viewer v ON r.owner=v.id OR (v.role_code='ADMIN' AND r.module_key='claims' AND h.action='SUBMIT')
  WHERE r.module_key IN ('withdrawals','claims','event-bookings','complaints')
    AND (r.module_key<>'claims' OR upper(COALESCE(r.payload->>'claimType',r.payload->>'claim_type',''))='DEATH')
    AND h.action IN ('SUBMIT','APPROVE','REJECT','RESOLVE','CREATE')
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures) AND public.qa_fixture_visible('withdrawal',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,c.id,'Donation campaign active','An approved campaign is now open.',
    a.created_at,NULL,'campaign',NULL
  FROM audit_logs a JOIN donation_campaigns c ON c.id::text=a.entity_id
  JOIN users maker ON maker.id=c.created_by CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_CAMPAIGN' AND a.action='MASTER17_ACTIVATE'
    AND v.role_code=ANY(c.audience_roles)
    AND public.qa_fixture_visible('campaign',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event announced','A published event is available in the event workspace.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/upcoming-events' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE r.module_key='events' AND r.status='PUBLISHED' AND h.action='PUBLISH'
    AND (v.role_code='ADMIN' OR (v.role_code IN ('SUB_ADMIN','EMPLOYEE') AND EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id=v.id AND p.permission_code='workspace.events.read')))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'EMPLOYEE_REPORT_SUBMITTED' THEN 'Daily work report submitted'
      WHEN 'EMPLOYEE_REPORT_ASSIGNED' THEN 'Work report assigned for feedback'
      ELSE 'Daily work report updated' END,
    'Open Daily work reports to review the update.',a.created_at,NULL,'workspace',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/employee-management'
      ELSE '/employee/work-reports' END
  FROM audit_logs a JOIN employee_work_reports r ON r.id::text=a.entity_id
  JOIN viewer v ON (v.role_code='ADMIN' AND a.action IN ('EMPLOYEE_REPORT_SUBMITTED','EMPLOYEE_REPORT_FEEDBACK'))
    OR (v.id=r.employee_id AND a.action IN ('EMPLOYEE_REPORT_REVIEWED','EMPLOYEE_REPORT_FEEDBACK'))
    OR (v.id=r.feedback_employee_id AND a.action='EMPLOYEE_REPORT_ASSIGNED'
      AND a.metadata->>'reviewer_id'=v.id::text AND EXISTS (SELECT 1 FROM user_permissions p
        WHERE p.user_id=v.id AND p.permission_code='EMPLOYEE_WORK_REPORT_FEEDBACK'))
  WHERE a.entity_type='EMPLOYEE_WORK_REPORT'
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN 'Database backup recorded' ELSE 'Financial settings updated' END,
    'An authorized administrative update was recorded.',a.created_at,NULL,'system',
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN '/admin/backup-data' ELSE '/admin/financial-settings' END
  FROM audit_logs a JOIN users maker ON maker.id=a.actor_id CROSS JOIN viewer v
  WHERE v.role_code='ADMIN' AND a.action IN ('DATABASE_BACKUP_CREATED','FINANCIAL_SETTINGS_UPDATED')
    AND public.qa_fixture_visible('user',maker.id,v.show_fixtures)
), inbox AS (
  SELECT c.id,c.campaign_id,c.title,c.message,c.created_at,c.category,c.destination,
     COALESCE(c.read_at,state.read_at) AS read_at
  FROM candidates c
  LEFT JOIN LATERAL (
     SELECT min(created_at) FILTER(WHERE action='NOTIFICATION_CENTER_READ') AS read_at,
            bool_or(action='NOTIFICATION_CENTER_CLEAR') AS hidden
     FROM audit_logs WHERE actor_id=$1 AND entity_type='notification_center' AND entity_id=c.id
       AND action IN ('NOTIFICATION_CENTER_READ','NOTIFICATION_CENTER_CLEAR')
  ) state ON TRUE
  WHERE NOT COALESCE(state.hidden,false)
)`;

function wrap(handler){
  return (req,res,next)=>Promise.resolve(handler(req,res)).catch(next);
}

router.get("/",wrap(async(req,res)=>{
  const page=Number(req.query.page??1);
  const pageSize=Number(req.query.pageSize??25);
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100){
    return res.status(400).json({message:"Invalid notification page"});
  }
  const source=protectedAuthentication
    ? "WITH inbox AS (SELECT * FROM ghhf_notification.dashboard_inbox($1,$6,$2))"
    : feed;
  const params=[req.user.id,includeQaFixtures(req),req.query.unread==="true",pageSize,(page-1)*pageSize];
  if(protectedAuthentication)params.push(req.sessionId);
  const result=await db.query(source+`
    SELECT (SELECT count(*)::int FROM inbox WHERE read_at IS NULL) AS unread,
           (SELECT count(*)::int FROM inbox WHERE NOT $3::boolean OR read_at IS NULL) AS total,
           COALESCE((SELECT json_agg(p) FROM (SELECT * FROM inbox
             WHERE NOT $3::boolean OR read_at IS NULL ORDER BY created_at DESC,id LIMIT $4 OFFSET $5) p),'[]') AS rows`,
    params);
  res.json(result.rows[0]);
}));

router.post("/:action",wrap(async(req,res)=>{
  const action=req.params.action;
  if(!["read","read-all","clear-read"].includes(action))return res.status(404).json({message:"Unknown notification action"});
  const ids=req.body?.ids;
  if(action==="read"&&(!Array.isArray(ids)||!ids.length||ids.length>100||
      ids.some(id=>typeof id!=="string"||!/^(?:campaign:[0-9a-f-]{36}|(?:audit|workspace):\d+)$/.test(id)))){
    return res.status(400).json({message:"Invalid notification identifiers"});
  }
  if(protectedAuthentication) {
    const {rows:[result]}=await db.query("SELECT ghhf_notification.mark($1,$2,$3,$4,$5) AS updated",
      [req.user.id,req.sessionId,includeQaFixtures(req),action,action==="read"?ids:null]);
    return res.json(result);
  }
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[req.user.id]);
    const result=await client.query(feed+`
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $1,$3::varchar,'notification_center',id FROM inbox WHERE
        ($3::varchar='NOTIFICATION_CENTER_CLEAR' AND read_at IS NOT NULL) OR
        ($3::varchar='NOTIFICATION_CENTER_READ' AND read_at IS NULL AND ($4::text[] IS NULL OR id=ANY($4)))
      RETURNING entity_id`,
      [req.user.id,includeQaFixtures(req),
        action==="clear-read"?"NOTIFICATION_CENTER_CLEAR":"NOTIFICATION_CENTER_READ",action==="read"?ids:null]);
    await client.query("COMMIT");
    res.json({updated:result.rowCount});
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
}));

export default router;
