import express from "express";
import {db} from "./db.js";
import {authenticate, adminOnly} from "./auth.js";

const router=express.Router();
router.use(authenticate, adminOnly);

const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const uuid=(value,optional=false)=>{
  if(optional&&!value)return null;
  if(typeof value!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(value))fail(400,"Invalid identifier");
  return value;
};
const text=(value,max=200,required=false)=>{
  if(value!=null&&typeof value!=="string")fail(400,"Invalid filter value");
  const r=(value||"").trim();
  if(r.length>max||(required&&!r))fail(400,"Invalid filter value");
  return r||null;
};
const number=(value,label,min=0)=>{
  const n=value==null?null:Number(value);
  if(n==null||!Number.isFinite(n)||n<min)fail(400,"Invalid "+label);
  return n;
};
const dateVal=(value,label)=>{
  if(value==null||value==="")return null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value)))fail(400,"Invalid "+label);
  return value;
};
const pageSizeCap=1000;

function rangeSql(paramIndex,from,to,col="collected_at"){
  const parts=[];const vals=[];
  if(from){parts.push(`${col} >= $${paramIndex++}`);vals.push(from+"T00:00:00Z");}
  if(to){parts.push(`${col} <= $${paramIndex++}`);vals.push(to+"T23:59:59Z");}
  return {sql:parts.length?(" AND "+parts.join(" AND ")):"",vals,next:paramIndex};
}
function baseFilters(paramIndex,role,agent,subAgent,parentAgent,member,status,payment,minAmt,maxAmt,from,to){
  const parts=[];const vals=[];
  if(role){parts.push(`c.requester_role = $${paramIndex++}`);vals.push(role);}
  if(agent){parts.push(`EXISTS(SELECT 1 FROM users u WHERE u.id=c.collector_id AND u.full_name ILIKE '%'||$${paramIndex}||'%'`);vals.push(agent);paramIndex++;}
  if(subAgent){parts.push(`EXISTS(SELECT 1 FROM users u WHERE u.id=c.collector_id AND u.full_name ILIKE '%'||$${paramIndex}||'%'`);vals.push(subAgent);paramIndex++;}
  if(parentAgent){parts.push(`EXISTS(SELECT 1 FROM agent_profiles ap JOIN users p ON p.id=ap.parent_agent_id WHERE ap.user_id=c.collector_id AND p.full_name ILIKE '%'||$${paramIndex}||'%'`);vals.push(parentAgent);paramIndex++;}
  if(member){parts.push(`EXISTS(SELECT 1 FROM users u WHERE u.id=c.payer_id AND u.full_name ILIKE '%'||$${paramIndex}||'%'`);vals.push(member);paramIndex++;}
  if(status){parts.push(`c.status = $${paramIndex++}`);vals.push(status);}
  if(payment){parts.push(`c.payment_method = $${paramIndex++}`);vals.push(payment);}
  if(minAmt!=null){parts.push(`c.amount >= $${paramIndex++}`);vals.push(minAmt);}
  if(maxAmt!=null){parts.push(`c.amount <= $${paramIndex++}`);vals.push(maxAmt);}
  const r=rangeSql(paramIndex,from,to);if(r.sql){parts.push(r.sql.slice(5));vals.push(...r.vals);}paramIndex=r.next;
  return {sql:parts.length?" WHERE "+parts.join(" AND "):"",vals};
}

function csvEsc(v){
  const s=String(v==null?"":v);
  let need=false;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(c===String.fromCharCode(44)||c===String.fromCharCode(34)||c===String.fromCharCode(10)||c===String.fromCharCode(13)){
      need=true;break;
    }
  }
  if(need){
    return String.fromCharCode(34)+s.split(String.fromCharCode(34)).join(String.fromCharCode(34)+String.fromCharCode(34))+String.fromCharCode(34);
  }
  return s;
}

router.get("/overview",async(req,res)=>{
  const {from,to}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  const {sql,vals}=baseFilters(1,null,null,null,null,null,null,null,null,null,f,t);
  const {rows:[total]}=await db.query(`
    SELECT COUNT(*)::int AS total_collections,
      COALESCE(SUM(amount) FILTER(WHERE status='APPROVED'),0)::numeric(14,2) AS total_approved_collections,
      COALESCE(SUM(amount) FILTER(WHERE status='PENDING'),0)::numeric(14,2) AS pending_collection_amount,
      COALESCE(SUM(amount) FILTER(WHERE status='REJECTED'),0)::numeric(14,2) AS rejected_collection_amount,
      COALESCE(SUM(amount) FILTER(WHERE status='APPROVED' AND collected_at::date = (SELECT max(collected_at)::date FROM financial_collections)),0)::numeric(14,2) AS collections_today,
      COALESCE(SUM(amount) FILTER(WHERE status='APPROVED' AND collected_at >= (SELECT max(collected_at) FROM financial_collections) - interval '1 month' AND collected_at < (SELECT max(collected_at) FROM financial_collections) - interval '1 month' + interval '1 month'),0)::numeric(14,2) AS collections_this_month,
      COUNT(DISTINCT collector_id) FILTER(WHERE status='APPROVED')::int AS total_collecting_agents,
      COUNT(DISTINCT collector_id) FILTER(WHERE status='APPROVED' AND EXISTS(SELECT 1 FROM agent_profiles ap WHERE ap.user_id=c.collector_id AND ap.parent_agent_id IS NOT NULL))::int AS total_collecting_sub_agents,
      COUNT(DISTINCT payer_id) FILTER(WHERE status='APPROVED')::int AS unique_members_who_paid
    FROM financial_collections c${sql}`,vals);
  const extraFilters=sql.replace(/^ WHERE /,' AND ');
  const {rows:[agentRows]}=await db.query(`SELECT COUNT(DISTINCT c.collector_id)::int AS direct_agent_collections_count FROM financial_collections c JOIN agent_profiles ap ON ap.user_id=c.collector_id WHERE ap.parent_agent_id IS NULL${extraFilters}`,vals);
  const {rows:[subRows]}=await db.query(`SELECT COUNT(DISTINCT c.collector_id)::int AS sub_agent_collections_count FROM financial_collections c JOIN agent_profiles ap ON ap.user_id=c.collector_id WHERE ap.parent_agent_id IS NOT NULL${extraFilters}`,vals);
  res.json({...total,direct_agent_collections:agentRows.direct_agent_collections_count,sub_agent_collections:subRows.sub_agent_collections_count});
});

router.get("/trend",async(req,res)=>{
  const {from,to,grain="daily"}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  const {sql,vals}=baseFilters(2,null,null,null,null,null,null,null,null,null,f,t);
  const dateTrunc=grain==="weekly"?"week":grain==="monthly"?"month":grain==="yearly"?"year":"day";
  const {rows}=await db.query(`
    SELECT date_trunc($1,c.collected_at)::date AS day,
      COALESCE(SUM(amount) FILTER(WHERE status='APPROVED'),0)::numeric(14,2) AS total_approved,
      COALESCE(SUM(amount) FILTER(WHERE status='PENDING'),0)::numeric(14,2) AS pending,
      COALESCE(SUM(amount) FILTER(WHERE status='REJECTED'),0)::numeric(14,2) AS rejected
    FROM financial_collections c${sql}
    GROUP BY 1 ORDER BY 1`,[dateTrunc,...vals]);
  res.json({rows,grain});
});

router.get("/agent-ranking",async(req,res)=>{
  const {from,to,limit}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");const lim=Math.min(limit==null?50:number(limit,"limit",1),100);
  const {sql,vals}=baseFilters(1,null,null,null,null,null,null,null,null,null,f,t);
  const {rows}=await db.query(`
    SELECT u.id,u.full_name,ap.agent_number,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='APPROVED' AND EXISTS(SELECT 1 FROM agent_profiles sap WHERE sap.user_id=c.collector_id AND sap.parent_agent_id IS NULL)),0)::numeric(14,2) AS direct_collection_amount,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='APPROVED' AND EXISTS(SELECT 1 FROM agent_profiles sap WHERE sap.user_id=c.collector_id AND sap.parent_agent_id IS NOT NULL)),0)::numeric(14,2) AS indirect_collection_amount,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='APPROVED'),0)::numeric(14,2) AS combined_collection_amount,
      COUNT(DISTINCT c.payer_id) FILTER(WHERE c.status='APPROVED')::int AS unique_paying_members,
      COUNT(c.id) FILTER(WHERE c.status='APPROVED')::int AS collection_count
    FROM users u
    JOIN agent_profiles ap ON ap.user_id=u.id
    LEFT JOIN financial_collections c ON c.collector_id=u.id${sql.replace(/^ WHERE /," AND ")}
    WHERE u.role_code='AGENT'
    GROUP BY u.id,u.full_name,ap.agent_number
    ORDER BY combined_collection_amount DESC NULLS LAST LIMIT $${vals.length+1}`,[...vals,lim]);
  res.json({rows});
});

router.get("/sub-agent-ranking",async(req,res)=>{
  const {from,to,limit}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");const lim=Math.min(limit==null?50:number(limit,"limit",1),100);
  const {sql,vals}=baseFilters(1,null,null,null,null,null,null,null,null,null,f,t);
  const {rows}=await db.query(`
    SELECT u.id,u.full_name,ap.agent_number,p.full_name AS parent_agent_name,pap.agent_number AS parent_agent_registration_id,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='APPROVED'),0)::numeric(14,2) AS collection_amount,
      COUNT(DISTINCT c.payer_id) FILTER(WHERE c.status='APPROVED')::int AS unique_paying_members,
      COUNT(c.id) FILTER(WHERE c.status='APPROVED')::int AS collection_count
    FROM users u
    JOIN agent_profiles ap ON ap.user_id=u.id
    LEFT JOIN users p ON p.id=ap.parent_agent_id
    LEFT JOIN agent_profiles pap ON pap.user_id=p.id
    LEFT JOIN financial_collections c ON c.collector_id=u.id${sql.replace(/^ WHERE /," AND ")}
    WHERE u.role_code='SUB_AGENT'
    GROUP BY u.id,u.full_name,ap.agent_number,p.full_name,pap.agent_number
    ORDER BY collection_amount DESC NULLS LAST LIMIT $${vals.length+1}`,[...vals,lim]);
  res.json({rows});
});

router.get("/member-ranking",async(req,res)=>{
  const {from,to,limit}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");const lim=Math.min(limit==null?50:number(limit,"limit",1),100);
  const {sql,vals}=baseFilters(1,null,null,null,null,null,null,null,null,null,f,t);
  const {rows}=await db.query(`
    SELECT u.id,u.full_name,mp.membership_number,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='APPROVED'),0)::numeric(14,2) AS total_approved_collections,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='PENDING'),0)::numeric(14,2) AS pending,
      COALESCE(SUM(c.amount) FILTER(WHERE c.status='REJECTED'),0)::numeric(14,2) AS rejected,
      COUNT(c.id) FILTER(WHERE c.status='APPROVED')::int AS collection_count
    FROM users u
    JOIN member_profiles mp ON mp.user_id=u.id
    LEFT JOIN financial_collections c ON c.payer_id=u.id${sql.replace(/^ WHERE /," AND ")}
    WHERE u.role_code='MEMBER'
    GROUP BY u.id,u.full_name,mp.membership_number
    ORDER BY total_approved_collections DESC NULLS LAST LIMIT $${vals.length+1}`,[...vals,lim]);
  res.json({rows});
});

router.get("/network-hierarchy",async(req,res)=>{
  const {from,to}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  const {sql,vals}=baseFilters(1,null,null,null,null,null,null,null,null,null,f,t);
  const {rows}=await db.query(`
    SELECT p.id AS parent_agent_id,p.full_name AS parent_agent_name,pap.agent_number AS parent_agent_registration_id,
      sa.id AS sub_agent_id,sa.full_name AS sub_agent_name,sap.agent_number AS sub_agent_registration_id,
      m.id AS member_id,m.full_name AS member_name,mp.membership_number AS member_registration_id,
      COALESCE(SUM(fc.amount) FILTER(WHERE fc.status='APPROVED' AND fc.collector_id=p.id),0)::numeric(14,2) AS parent_direct_collections,
      COALESCE(SUM(fc.amount) FILTER(WHERE fc.status='APPROVED' AND fc.collector_id=sa.id),0)::numeric(14,2) AS sub_agent_collections,
      COALESCE(SUM(fc.amount) FILTER(WHERE fc.status='APPROVED' AND fc.payer_id=m.id),0)::numeric(14,2) AS member_collections
    FROM users p
    JOIN agent_profiles pap ON pap.user_id=p.id
    LEFT JOIN agent_profiles sap ON sap.parent_agent_id=p.id
    LEFT JOIN users sa ON sa.id=sap.user_id
    LEFT JOIN financial_collections fc ON fc.collector_id=sa.id${sql.replace(/^ WHERE /," AND ").replaceAll("collected_at","fc.collected_at")}
    LEFT JOIN users m ON m.id=fc.payer_id
    LEFT JOIN member_profiles mp ON mp.user_id=m.id
    WHERE p.role_code='AGENT'
    GROUP BY p.id,p.full_name,pap.agent_number,sa.id,sa.full_name,sap.agent_number,m.id,m.full_name,mp.membership_number
    ORDER BY parent_agent_name,sub_agent_name,member_name`,vals);
  res.json({rows});
});

router.get("/transactions",async(req,res)=>{
  const {from,to,page=1,pageSize=50,search,status,payment,sort="collected_at",dir="desc"}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  const ps=Math.min(Math.max(number(pageSize,"pageSize",1)||50,1),pageSizeCap);
  const pg=Math.max(number(page,"page",1)||1,1);
  const off=(pg-1)*ps;
  let q=`SELECT c.reference,c.collected_at,c.amount,c.status,c.payment_method,c.review_reason,
    u.full_name AS member_name,mp.membership_number AS member_registration_id,
    col.full_name AS collector_name,ap.agent_number AS collector_registration_id,col.role_code AS collector_role,
    pa.full_name AS parent_agent_name,pap.agent_number AS parent_agent_registration_id
    FROM financial_collections c
    LEFT JOIN users u ON u.id=c.payer_id
    LEFT JOIN member_profiles mp ON mp.user_id=u.id
    LEFT JOIN users col ON col.id=c.collector_id
    LEFT JOIN agent_profiles ap ON ap.user_id=c.collector_id
    LEFT JOIN agent_profiles pap ON pap.user_id=col.id AND pap.parent_agent_id IS NOT NULL
    LEFT JOIN users pa ON pa.id=pap.parent_agent_id`;
  const vals=[];let pi=1;const parts=[];
  if(search){parts.push(`(u.full_name ILIKE $${pi} OR mp.membership_number ILIKE $${pi} OR c.reference ILIKE $${pi})`);vals.push("%"+search+"%");pi++;}
  if(status){parts.push(`c.status=$${pi}`);vals.push(status);pi++;}
  if(payment){parts.push(`c.payment_method=$${pi}`);vals.push(payment);pi++;}
  const r=rangeSql(pi,f,t);if(r.sql){parts.push(r.sql.slice(5));vals.push(...r.vals);}pi=r.next;
  if(parts.length)q+=" WHERE "+parts.join(" AND ");
  const allowedSort=["collected_at","amount","reference","member_name","collector_name","status"];
  const s=allowedSort.includes(sort)?sort:"collected_at";
  const d=dir==="asc"?"ASC":"DESC";
  q+=` ORDER BY ${s} ${d} LIMIT $${pi++} OFFSET $${pi++}`;
  vals.push(ps,off);
  const {rows}=await db.query(q,vals);
  const {rows:[{cnt}]}=await db.query(`SELECT COUNT(*)::int AS cnt FROM financial_collections c${parts.length?" WHERE "+parts.join(" AND "):""}`,vals.slice(0,-2));
  res.json({rows,total:parseInt(cnt),page:pg,pageSize:ps});
});

router.get("/export",async(req,res)=>{
  const {from,to,search,status,payment}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  let q=`SELECT c.reference AS collection_reference,c.collected_at,c.amount,c.status,c.payment_method,
    u.full_name AS member_name,mp.membership_number AS member_registration_id,
    col.full_name AS collector_name,col.role_code AS collector_role,
    pa.full_name AS parent_agent_name
    FROM financial_collections c
    LEFT JOIN users u ON u.id=c.payer_id
    LEFT JOIN member_profiles mp ON mp.user_id=u.id
    LEFT JOIN users col ON col.id=c.collector_id
    LEFT JOIN agent_profiles pap ON pap.user_id=col.id AND pap.parent_agent_id IS NOT NULL
    LEFT JOIN users pa ON pa.id=pap.parent_agent_id`;
  const vals=[];let pi=1;const parts=[];
  if(search){parts.push(`(u.full_name ILIKE $${pi} OR c.reference ILIKE $${pi})`);vals.push("%"+search+"%");pi++;}
  if(status){parts.push(`c.status=$${pi}`);vals.push(status);pi++;}
  if(payment){parts.push(`c.payment_method=$${pi}`);vals.push(payment);pi++;}
  const r=rangeSql(pi,f,t);if(r.sql){parts.push(r.sql.slice(5));vals.push(...r.vals);}pi=r.next;
  if(parts.length)q+=" WHERE "+parts.join(" AND ");
  q+=" ORDER BY c.collected_at DESC";
  const {rows}=await db.query(q,vals);
  const header="collection_reference,collected_at,amount,status,payment_method,member_name,member_registration_id,collector_name,collector_role,parent_agent_name";
  const body=rows.map(r=>[csvEsc(r.collection_reference),csvEsc(r.collected_at),csvEsc(r.amount),csvEsc(r.status),csvEsc(r.payment_method),csvEsc(r.member_name),csvEsc(r.member_registration_id),csvEsc(r.collector_name),csvEsc(r.collector_role),csvEsc(r.parent_agent_name)].join(",")).join("\n");
  res.setHeader("Content-Type","text/csv; charset=utf-8");
  res.setHeader("Content-Disposition","attachment; filename=collection-collections.csv");
  res.send(header+"\n"+body);
});

router.get("/donations-trend",async(req,res)=>{
  const {from,to,grain="daily"}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  const dateTrunc=grain==="weekly"?"week":grain==="monthly"?"month":"day";
  let params=[dateTrunc];let pi=2;let parts=[];
  if(f){parts.push(`submitted_at >= $${pi++}`);params.push(f+"T00:00:00Z");}
  if(t){parts.push(`submitted_at <= $${pi++}`);params.push(t+"T23:59:59Z");}
  const where=" WHERE submitted_at IS NOT NULL"+(parts.length?" AND "+parts.join(" AND "):"");
  let rows=[];
  try{
    const q=`SELECT date_trunc($1,submitted_at)::date AS period,
      COALESCE(SUM(requested_amount) FILTER(WHERE status='APPROVED'),0)::numeric(14,2) AS approved_amount,
      COALESCE(SUM(requested_amount) FILTER(WHERE status='PENDING'),0)::numeric(14,2) AS pending_amount,
      COALESCE(SUM(requested_amount) FILTER(WHERE status='REJECTED'),0)::numeric(14,2) AS rejected_amount,
      COUNT(*)::int AS count
      FROM donation_requests${where}
      GROUP BY period ORDER BY period`;
    const {rows:r}=await db.query(q,params);rows=r;
  }catch(e){/* donation_requests may not exist in older schemas */}
  res.json({rows,grain});
});

router.get("/kpi-summary",async(req,res)=>{
  const {from,to}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  let params=[];let pi=1;let parts=[];
  if(f){parts.push(`collected_at >= $${pi++}`);params.push(f+"T00:00:00Z");}
  if(t){parts.push(`collected_at <= $${pi++}`);params.push(t+"T23:59:59Z");}
  const cwhere=parts.length?" WHERE "+parts.join(" AND "):"";
  const out={};
  try{
    const q=`SELECT
      COALESCE(SUM(amount) FILTER(WHERE status='APPROVED'),0)::numeric(14,2) AS total_approved_collections,
      COALESCE(SUM(amount) FILTER(WHERE status='PENDING'),0)::numeric(14,2) AS pending_collection_amount,
      COUNT(*) FILTER(WHERE status='APPROVED')::int AS approved_txn_count,
      COUNT(DISTINCT collector_id) FILTER(WHERE status='APPROVED')::int AS active_agents,
      COUNT(DISTINCT collector_id) FILTER(WHERE status='APPROVED' AND EXISTS(SELECT 1 FROM agent_profiles ap WHERE ap.user_id=c.collector_id AND ap.parent_agent_id IS NOT NULL))::int AS active_sub_agents,
      COUNT(DISTINCT payer_id) FILTER(WHERE status='APPROVED')::int AS registered_members_who_paid
      FROM financial_collections c${cwhere}`;
    const {rows:[r]}=await db.query(q,params);Object.assign(out,r);
  }catch(e){}
  try{
    const {rows:[d]}=await db.query(`SELECT
      COALESCE(SUM(requested_amount) FILTER(WHERE status='APPROVED'),0)::numeric(14,2) AS total_approved_donations,
      COUNT(*) FILTER(WHERE status='PENDING')::int AS pending_donation_requests
      FROM donation_requests`);
    Object.assign(out,d);
  }catch(e){}
  try{
    const {rows:[m]}=await db.query("SELECT COUNT(*)::int AS registered_members FROM users u JOIN member_profiles mp ON mp.user_id=u.id WHERE u.role_code='MEMBER'");
    Object.assign(out,m);
  }catch(e){}
  const totalCollections=Number(out.total_approved_collections||0);
  const totalDonations=Number(out.total_approved_donations||0);
  const totalApproved=totalCollections+totalDonations;
  out.total_approved_financial=totalApproved;
  out.collection_approval_rate=out.approved_txn_count>0?Math.round(out.approved_txn_count/Math.max(out.approved_txn_count+(Number(out.pending_collection_amount||0)>0?1:0),1)*100):null;
  res.json(out);
});

router.get("/ops-monitoring",async(req,res)=>{
  const out={};
  try{
    const {rows:[c]}=await db.query("SELECT COUNT(*)::int AS pending_collection_verification FROM financial_collections WHERE status='PENDING'");
    Object.assign(out,c);
  }catch(e){}
  try{
    const {rows:[d]}=await db.query("SELECT COUNT(*)::int AS pending_donation_requests FROM donation_requests WHERE status='PENDING'");
    Object.assign(out,d);
  }catch(e){}
  try{
    const {rows:[y]}=await db.query("SELECT COUNT(*)::int AS pending_yojana_applications FROM yojana_applications WHERE status='PENDING'");
    Object.assign(out,y);
  }catch(e){}
  try{
    const {rows:[h]}=await db.query("SELECT COUNT(*)::int AS pending_his_claims FROM his_benefit_claims WHERE status='PENDING'");
    Object.assign(out,h);
  }catch(e){}
  try{
    const {rows:[dc]}=await db.query("SELECT COUNT(*)::int AS pending_death_claims FROM death_claims WHERE status IN ('PENDING_ADMIN_REVIEW','PENDING_AGENT_REVIEW','UNDER_VERIFICATION','LATE_APPLICATION_REVIEW')");
    Object.assign(out,dc);
  }catch(e){}
  try{
    const {rows:[kyc]}=await db.query("SELECT COUNT(*)::int AS pending_kyc_verification FROM users u JOIN member_profiles mp ON mp.user_id=u.id LEFT JOIN member_verifications mv ON mv.user_id=u.id WHERE u.role_code='MEMBER' AND (mv.status IS NULL OR mv.status<>'VERIFIED')");
    Object.assign(out,kyc);
  }catch(e){}
  try{
    const {rows:[w]}=await db.query("SELECT COUNT(*)::int AS pending_withdrawals FROM withdrawal_requests WHERE status='PENDING'");
    Object.assign(out,w);
  }catch(e){}
  res.json(out);
});

router.get("/heatmap",async(req,res)=>{
  const {from,to,metric="count"}=req.query;
  const f=dateVal(from,"from");const t=dateVal(to,"to");
  let params=[];let pi=1;let parts=[];
  if(f){parts.push(`collected_at >= $${pi++}`);params.push(f+"T00:00:00Z");}
  if(t){parts.push(`collected_at <= $${pi++}`);params.push(t+"T23:59:59Z");}
  const where=" WHERE status='APPROVED'"+(parts.length?" AND "+parts.join(" AND "):"");
  let rows=[];
  try{
    const amountExpr=metric==="amount"?"SUM(amount)":"COUNT(*)";
    const q=`SELECT collected_at::date AS day, ${amountExpr}::numeric(14,2) AS value
      FROM financial_collections${where}
      GROUP BY day ORDER BY day`;
    const {rows:r}=await db.query(q,params);rows=r;
  }catch(e){}
  res.json({rows,metric});
});

export default router;

