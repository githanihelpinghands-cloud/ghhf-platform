import { Router } from "express";
import { authenticate,adminOnly } from "./auth.js";
import { db } from "./db.js";

const router=Router();
router.use(authenticate,adminOnly);
const idPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const datasets={
  network:`WITH RECURSIVE agents AS (
    SELECT p.user_id,p.parent_agent_id,1 AS depth,ARRAY[$1::uuid,p.user_id] AS visited
    FROM agent_profiles p WHERE p.parent_agent_id=$1
    UNION ALL
    SELECT p.user_id,p.parent_agent_id,a.depth+1,a.visited||p.user_id
    FROM agent_profiles p JOIN agents a ON p.parent_agent_id=a.user_id WHERE NOT p.user_id=ANY(a.visited)
  )
  SELECT u.id,u.full_name,u.role_code,u.active, a.depth,a.parent_agent_id AS registered_via,
         'Sub-agent' AS relationship,u.created_at
  FROM agents a JOIN users u ON u.id=a.user_id
  UNION ALL
  SELECT u.id,u.full_name,u.role_code,u.active,coalesce(a.depth,0)+1,m.registered_via_agent_id,
         CASE WHEN a.user_id IS NULL THEN 'Direct member' ELSE 'Member through sub-agent' END,u.created_at
  FROM member_profiles m JOIN users u ON u.id=m.user_id LEFT JOIN agents a ON a.user_id=m.registered_via_agent_id
  WHERE m.registered_via_agent_id=$1 OR a.user_id IS NOT NULL`,
  collections:`SELECT c.id,c.reference,c.status,c.amount::text,c.payment_method,c.collected_at AS created_at,
    coalesce(p.full_name,c.donor_name) AS payer_name,c.payer_id
    FROM financial_collections c LEFT JOIN users p ON p.id=c.payer_id WHERE c.collector_id=$1 OR c.payer_id=$1`,
  custody:`SELECT id,collection_id,amount::text,status,confirmed_at,created_at FROM agent_custody_records WHERE agent_id=$1`,
  deposits:`SELECT id,amount::text,payment_method,reference_number,status,reconciled_at,created_at FROM agent_deposits WHERE agent_id=$1`,
  reconciliation:`SELECT id,amount::text,payment_method,reference_number,status,reconciled_at,created_at
    FROM agent_deposits WHERE agent_id=$1 AND status='RECONCILED'`,
  withdrawals:`SELECT id,title,status,payload->>'amount' AS amount,created_at FROM workspace_records
    WHERE module_key='withdrawals' AND owner=$1`,
  activity:`SELECT id::text,action,entity_type,created_at FROM audit_logs
    WHERE actor_id=$1 OR (entity_type IN ('USER','AGENT','MEMBER') AND entity_id=$1::text)`,
  kyc:`SELECT id,document_type,original_name,status,reviewed_at,created_at FROM member_kyc_documents WHERE user_id=$1`,
  incentives:`SELECT il.id,il.entry_type,il.source_entity_type,il.amount::text,il.currency,il.status,
    il.description,il.created_at,il.approved_at,il.related_member_id,il.related_sub_agent_id,
    coalesce(member.full_name,sub_agent.full_name) AS related_name
    FROM incentive_ledger il
    LEFT JOIN users member ON member.id=il.related_member_id
    LEFT JOIN users sub_agent ON sub_agent.id=il.related_sub_agent_id
    WHERE il.wallet_user_id=$1`,
  "donations-made":`SELECT d.id,d.reference,d.amount::text,d.currency,d.purpose,d.payment_method,d.status,
    d.donated_at AS created_at,d.donor_name,d.created_by
    FROM financial_donations d WHERE d.donor_user_id=$1`,
  "donations-recorded":`SELECT d.id,d.reference,d.amount::text,d.currency,d.purpose,d.payment_method,d.status,
    d.donated_at AS created_at,d.donor_name,d.donor_user_id
    FROM financial_donations d WHERE d.created_by=$1 AND d.donor_user_id IS DISTINCT FROM $1`
};

router.get("/:id",async(req,res)=>{
  if(!idPattern.test(req.params.id)) return res.status(400).json({message:"Invalid profile identifier"});
  const {rows:[profile]}=await db.query(`
    SELECT u.id,u.full_name,u.email,u.role_code,u.active,u.created_at,coalesce(ap.phone,mp.phone,ep.phone) AS phone,
      coalesce(ap.address,mp.address,ep.address) AS address,ap.agent_number,mp.membership_number,
      ep.employee_number,d.name AS designation,l.name AS agent_level,ar.name AS area,
      coalesce(ap.parent_agent_id,mp.registered_via_agent_id) AS parent_id,parent.full_name AS parent_name,
      parent_profile.phone AS parent_phone,v.status AS kyc_status,
      iw.lifetime_earnings::text AS incentive_lifetime_earnings,
      iw.pending_balance::text AS incentive_pending_balance,
      iw.approved_balance::text AS incentive_approved_balance,
      iw.available_balance::text AS incentive_available_balance,
      iw.reserved_withdrawal_amount::text AS incentive_reserved_withdrawal,
      iw.total_withdrawn::text AS incentive_total_withdrawn,
      (iw.user_id IS NOT NULL) AS incentive_wallet_provisioned,
      (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.status,t.currency),'[]') FROM (
        SELECT c.status,c.currency,count(*)::int AS records,sum(c.amount)::text AS amount
        FROM financial_collections c WHERE c.collector_id=u.id OR c.payer_id=u.id
        GROUP BY c.status,c.currency
      ) t) AS collection_totals,
      EXISTS(SELECT FROM member_kyc_documents k WHERE k.user_id=u.id AND k.document_type='PHOTOGRAPH'
        AND k.status='APPROVED' AND is_collection_image(k.mime_type,k.file_data)) AS photo_available,
      ghhf_auth.admin_profile_fund_balance($2,$3,u.id)::text AS fund_balance,
      (coalesce((SELECT sum(c.amount) FROM agent_custody_records c WHERE c.agent_id=u.id
        AND c.status IN ('CONFIRMED','RECONCILED','DEPOSITED')),0)
      -coalesce((SELECT sum(a.amount) FROM agent_deposit_allocations a JOIN agent_custody_records c ON c.id=a.custody_id
        WHERE c.agent_id=u.id),0))::text AS outstanding_custody
    FROM users u LEFT JOIN agent_profiles ap ON ap.user_id=u.id LEFT JOIN member_profiles mp ON mp.user_id=u.id
    LEFT JOIN employee_profiles ep ON ep.user_id=u.id LEFT JOIN designations d ON d.id=u.designation_id
    LEFT JOIN agent_levels l ON l.id=ap.level_id LEFT JOIN areas ar ON ar.id=ap.area_id
    LEFT JOIN users parent ON parent.id=coalesce(ap.parent_agent_id,mp.registered_via_agent_id)
    LEFT JOIN agent_profiles parent_profile ON parent_profile.user_id=parent.id
    LEFT JOIN member_verifications v ON v.user_id=u.id
    LEFT JOIN incentive_wallets iw ON iw.user_id=u.id
    WHERE u.id=$1`,[req.params.id,req.user.id,req.sessionId]);
  if(!profile) return res.status(404).json({message:"Profile not found"});
  res.json(profile);
});

router.get("/:id/photo",async(req,res)=>{
  if(!idPattern.test(req.params.id)) return res.status(400).json({message:"Invalid profile identifier"});
  const {rows:[photo]}=await db.query(`SELECT mime_type,file_data FROM member_kyc_documents
    WHERE user_id=$1 AND document_type='PHOTOGRAPH' AND status='APPROVED' AND is_collection_image(mime_type,file_data)
    ORDER BY reviewed_at DESC NULLS LAST,created_at DESC LIMIT 1`,[req.params.id]);
  if(!photo) return res.status(404).json({message:"Verified profile photograph unavailable"});
  res.set({"Content-Type":photo.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
  res.send(photo.file_data);
});

router.get("/:id/:section",async(req,res)=>{
  const {id,section}=req.params;
  const page=Number(req.query.page??1);
  const query=String(req.query.q??"").slice(0,100);
  const status=String(req.query.status??"").slice(0,30);
  const networkRole=section==="members"?"MEMBER":section==="sub-agents"?"SUB_AGENT":null;
  const dataset=networkRole?"network":section;
  if(!idPattern.test(id)||!Object.hasOwn(datasets,dataset)||!Number.isSafeInteger(page)||page<1||page>10000) {
    return res.status(400).json({message:"Invalid profile section or page"});
  }
  const {rows:[result]}=await db.query(`WITH filtered AS (
      SELECT * FROM (${datasets[dataset]}) r WHERE ($2='' OR to_jsonb(r)::text ILIKE '%'||$2||'%')
        AND ($3='' OR coalesce(to_jsonb(r)->>'status',to_jsonb(r)->>'relationship','')=$3)
        AND ($5::text IS NULL OR to_jsonb(r)->>'role_code'=$5)
    ) SELECT (SELECT count(*)::int FROM filtered) AS total,
      coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
        SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 20 OFFSET $4
      ) p),'[]'::jsonb) AS rows`,[id,query,status,(page-1)*20,networkRole]);
  res.json(result);
});

export default router;
