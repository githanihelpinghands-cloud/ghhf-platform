import {reportPage} from "./adminReports.js";
import express from "express";
import crypto from "node:crypto";
import {db} from "./db.js";
import {authenticate,protectedAuthentication} from "./auth.js";
import {includeQaFixtures} from "./qaFixtures.js";
import {registerBenefits} from "./master18Benefits.js";
import {externalChannels,simulatedDelivery} from "./broadcastProviders.js";

const router=express.Router();
const roles=["ADMIN","SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function problem(status,message) {
  throw Object.assign(new Error(message),{status});
}

function requiredText(value,name,max) {
  if(typeof value!=="string"||!value.trim()||value.trim().length>max) {
    problem(400,`Invalid ${name}`);
  }
  return value.trim();
}

const internalPopupGate = process.env.QA_BROADCAST_SIMULATION==="true" && !protectedAuthentication
  ? "" : "AND c.fund_classification IS NOT NULL AND EXISTS (SELECT FROM public.internal_broadcast_control ctl WHERE ctl.id=1 AND ctl.enabled)";

function amount(value,name="amount") {
  const parsed=typeof value==="number"?String(value):value;
  if(typeof parsed!=="string"||!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(parsed)||Number(parsed)<=0) {
    problem(400,`Invalid ${name}`);
  }
  return parsed;
}

function pageOptions(req) {
  const page=Number(req.query.page||1);
  const pageSize=Number(req.query.pageSize||25);
  if(!Number.isSafeInteger(page)||page<1||page>10000||
     !Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100) {
    problem(400,"Invalid pagination");
  }
  return {page,pageSize,offset:(page-1)*pageSize};
}

function route(handler) {
  return async(req,res,next)=>{
    try { await handler(req,res); }
    catch(error) {
      if(error.status) return res.status(error.status).json({message:error.message});
      if(error.code==="23505") return res.status(409).json({message:"A matching record already exists"});
      if(error.code==="23503"||error.code==="23514"||error.code==="22P02") {
        return res.status(400).json({message:"Invalid or unavailable record"});
      }
      next(error);
    }
  };
}

async function audit(client,actor,entityType,entityId,action,metadata={}) {
  await client.query(
    `INSERT INTO donation_broadcast_audit(actor_id,entity_type,entity_id,action,metadata)
     VALUES($1,$2,$3,$4,$5::jsonb)`,
    [actor,entityType,entityId,action,JSON.stringify(metadata)]
  );
  await client.query(
    `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
     VALUES($1,$2,$3,$4,$5::jsonb)`,
    [actor,`MASTER17_${action}`,entityType,entityId,JSON.stringify(metadata)]
  );
}

async function transaction(work) {
  const client=await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    const result=await work(client);
    await client.query("COMMIT");
    return result;
  } catch(error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function admin(req) {
  if(req.user.role_code!=="ADMIN") problem(403,"ADMIN access required");
}

function audience(value) {
  if (Array.isArray(value) && value.length===1 && value[0]==="ALL") return roles;
  if (!Array.isArray(value) || !value.length || value.length>roles.length ||
      value.some(role=>!roles.includes(role))) problem(400,"Select one or more audience roles");
  return [...new Set(value)];
}

router.use(authenticate);

router.post("/broadcast/audience/preview",route(async(req,res)=>{
  admin(req);
  const selected=audience(req.body?.audience_roles);
  const result=await db.query(
    "SELECT count(*)::int AS eligible FROM users WHERE active AND role_code=ANY($1::text[])",
    [selected]
  );
  res.json({audience_roles:selected,eligible:result.rows[0].eligible});
}));

router.patch("/donations/campaigns/:id/audience",route(async(req,res)=>{
  admin(req);
  if (!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const selected=audience(req.body?.audience_roles);
  const saved=await transaction(async client=>{
    const result=await client.query(
      "SELECT audience_roles FROM donation_campaigns WHERE id=$1 AND status IN ('APPROVED','ACTIVE','PAUSED') AND ends_at>now() FOR UPDATE",
      [req.params.id]
    );
    if (!result.rowCount) problem(409,"Campaign audience is unavailable");
    await client.query("UPDATE donation_campaigns SET audience_roles=$2,updated_at=now() WHERE id=$1",[req.params.id,selected]);
    await audit(client,req.user.id,"DONATION_CAMPAIGN",req.params.id,"AUDIENCE_CHANGE",{
      previous_roles:result.rows[0].audience_roles,audience_roles:selected
    });
    const count=await client.query("SELECT count(*)::int AS eligible FROM users WHERE active AND role_code=ANY($1::text[])",[selected]);
    return {audience_roles:selected,eligible:count.rows[0].eligible};
  });
  res.json(saved);
}));

router.get("/broadcast/providers",route(async(req,res)=>{
  admin(req);
  const {rows}=await db.query("SELECT setting_key,setting_value FROM broadcast_settings WHERE setting_key=ANY($1::text[])",
    [externalChannels.map(channel=>"provider_"+channel)]);
  res.json({rows:externalChannels.map(channel=>({channel,live_enabled:false,
    simulation:rows.find(row=>row.setting_key==="provider_"+channel)?.setting_value?.mode==="SIMULATED"}))});
}));

router.patch("/broadcast/providers/:channel",route(async(req,res)=>{
  admin(req);
  const channel=req.params.channel;
  if(!externalChannels.includes(channel)) problem(400,"Invalid provider channel");
  const {rows:[identity]}=await db.query("SELECT current_database() AS database");
  if(identity.database!=="ghhf_finance_qa"||process.env.QA_BROADCAST_SIMULATION!=="true") {
    problem(423,"Provider configuration is locked");
  }
  const mode=req.body?.mode;
  if(!["DISABLED","SIMULATED"].includes(mode)) problem(400,"Select disabled or simulated provider mode");
  const setting={mode,fail:req.body?.fail===true};
  await transaction(async client=>{
    await client.query(
      `INSERT INTO broadcast_settings(setting_key,setting_value,updated_by) VALUES($1,$2::jsonb,$3)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      ["provider_"+channel,JSON.stringify(setting),req.user.id]);
    await audit(client,req.user.id,"BROADCAST_PROVIDER",null,"UPDATE",{channel,...setting});
  });
  res.json({channel,...setting,live_enabled:false});
}));

router.get("/donations/consents",route(async(req,res)=>{
  const {rows}=protectedAuthentication
    ? await db.query("SELECT channel,consented,updated_at FROM ghhf_workspace.notification_consents($1,$2)",[req.user.id,req.sessionId])
    : await db.query("SELECT channel,consented,updated_at FROM notification_consents WHERE user_id=$1",[req.user.id]);
  res.json({rows});
}));

router.put("/donations/consents/:channel",route(async(req,res)=>{
  const channel=req.params.channel;
  const consent=req.body?.consented;
  if(!externalChannels.includes(channel)||typeof consent!=="boolean") problem(400,"Channel and consent are required");
  await transaction(async client=>{
    await client.query(
      `INSERT INTO notification_consents(user_id,channel,consented) VALUES($1,$2,$3)
       ON CONFLICT(user_id,channel) DO UPDATE SET consented=EXCLUDED.consented,updated_at=now()`,
      [req.user.id,channel,consent]);
    await audit(client,req.user.id,"BROADCAST_CONSENT",req.user.id,"UPDATE",{channel,consented:consent});
  });
  res.json({channel,consented:consent});
}));

router.get("/donations/requests",route(async(req,res)=>{
  const {page,pageSize,offset}=pageOptions(req);
  const status=typeof req.query.status==="string"?req.query.status:null;
  const search=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
  const record=typeof req.query.record==="string"&&uuid.test(req.query.record)?req.query.record:null;
  const values=[req.user.id,req.user.role_code==="ADMIN"&&req.query.mine!=="true",status,`%${search}%`,pageSize,offset,includeQaFixtures(req),record];
  // Restricted Agents cannot read attachment rows directly. Count only their
  // own files through the session-validated capability, without exposing bytes.
  const ownAgentFiles=protectedAuthentication&&req.user.role_code!=="ADMIN";
  const fileCount=ownAgentFiles
    ? "ghhf_workspace.agent_donation_file_count($1,$9,r.id)"
    : "(SELECT count(*)::int FROM donation_request_files f WHERE f.request_id=r.id)";
  const result=await db.query(
    `SELECT r.id,r.requester_id,(SELECT u.full_name FROM users u WHERE u.id=r.requester_id) AS requester_name,r.requester_role,r.title,r.purpose,r.description,
            r.requested_amount::text,r.starts_at,r.ends_at,r.status,r.submitted_at,
            r.approved_by,r.approved_at,r.rejected_by,r.rejected_at,r.decision_reason,
            r.campaign_id,r.created_at,r.updated_at,
            ${fileCount} AS file_count
     FROM donation_requests r
     WHERE (r.requester_id=$1 OR ($2 AND r.status<>'DRAFT'))
       AND ($3::text IS NULL OR r.status=$3 OR ($3='APPROVED' AND r.approved_at IS NOT NULL))
       AND ($4='%%' OR r.title ILIKE $4 OR r.purpose ILIKE $4)
       AND public.qa_fixture_visible('request',r.id,$7) AND ($8::uuid IS NULL OR r.id=$8)
     ORDER BY r.created_at DESC LIMIT $5 OFFSET $6`,
    ownAgentFiles?[...values,req.sessionId]:values
  );
  const count=await db.query(
    `SELECT count(*)::int AS total FROM donation_requests r
     WHERE (r.requester_id=$1 OR ($2 AND r.status<>'DRAFT'))
       AND ($3::text IS NULL OR r.status=$3 OR ($3='APPROVED' AND r.approved_at IS NOT NULL))
       AND ($4='%%' OR r.title ILIKE $4 OR r.purpose ILIKE $4)
       AND public.qa_fixture_visible('request',r.id,$5) AND ($6::uuid IS NULL OR r.id=$6)`,
    [...values.slice(0,4),values[6],record]
  );
  res.json({rows:result.rows,total:count.rows[0].total,page,pageSize});
}));

router.get("/donations/requests/:id",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid request identifier");
  const result=await db.query(
    `SELECT r.id,r.requester_id,r.requester_role,r.title,r.purpose,r.description,
            r.requested_amount::text,r.starts_at,r.ends_at,r.status,r.submitted_at,
            r.approved_by,r.approved_at,r.rejected_by,r.rejected_at,r.decision_reason,
            r.campaign_id,r.created_at,r.updated_at,
            COALESCE(files.items,'[]'::json) AS files
     FROM donation_requests r
     LEFT JOIN LATERAL (
       SELECT json_agg(json_build_object(
         'id',f.id,'original_name',f.original_name,'mime_type',f.mime_type,
         'is_campaign_image',f.is_campaign_image,'file_size',f.file_size,'created_at',f.created_at
       ) ORDER BY f.created_at) AS items
       FROM donation_request_files f WHERE f.request_id=r.id
     ) files ON true
     WHERE r.id=$1 AND (r.requester_id=$3 OR ($2 AND r.status<>'DRAFT'))`,
    [req.params.id,req.user.role_code==="ADMIN",req.user.id]
  );
  if(!result.rowCount) problem(404,"Request not found");
  res.json(result.rows[0]);
}));

router.post("/donations/requests",route(async(req,res)=>{
  if(!roles.includes(req.user.role_code)) problem(403,"Donation request role required");
  const body=req.body||{};
  const title=requiredText(body.title,"title",200);
  const purpose=requiredText(body.purpose,"purpose",1000);
  const description=requiredText(body.description,"description",10000);
  const requestedAmount=amount(body.requested_amount,"requested amount");
  const startsAt=new Date(body.starts_at);
  const endsAt=new Date(body.ends_at);
  if(!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||endsAt<=startsAt) {
    problem(400,"Campaign start and end times are invalid");
  }
  if(protectedAuthentication) {
    const {rows:[result]}=await db.query("SELECT ghhf_broadcast.create_request($1,$2,$3,$4,$5,$6,$7,$8) AS record",
      [req.user.id,req.sessionId,title,purpose,description,requestedAmount,startsAt,endsAt]);
    return res.status(201).json(result.record);
  }
  const result=await db.query(
    `INSERT INTO donation_requests
       (requester_id,requester_role,title,purpose,description,requested_amount,starts_at,ends_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id,title,status,requested_amount::text,starts_at,ends_at,created_at`,
    [req.user.id,req.user.role_code,title,purpose,description,requestedAmount,startsAt.toISOString(),endsAt.toISOString()]
  );
  await db.query(
    `INSERT INTO donation_broadcast_audit(actor_id,entity_type,entity_id,action)
     VALUES($1,'DONATION_REQUEST',$2,'CREATE_DRAFT')`,
    [req.user.id,result.rows[0].id]
  );
  res.status(201).json(result.rows[0]);
}));

router.post("/donations/requests/:id/files",route(async(req,res)=>{
  const id=req.params.id;
  if(!uuid.test(id)) problem(400,"Invalid request identifier");
  const row=await db.query("SELECT requester_id,status FROM donation_requests WHERE id=$1",[id]);
  if(!row.rowCount) problem(404,"Request not found");
  if(row.rows[0].requester_id!==req.user.id) problem(404,"Request not found");
  if(!["DRAFT","PENDING"].includes(row.rows[0].status)) problem(409,"Submitted request files are locked");
  const body=req.body||{};
  const name=requiredText(body.original_name,"file name",255);
  const mime=body.mime_type;
  if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(mime)) problem(400,"Unsupported file type");
  if(typeof body.data_base64!=="string"||body.data_base64.length>7_000_000||
     !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.data_base64)) {
    problem(400,"Invalid file data");
  }
  const bytes=Buffer.from(body.data_base64,"base64");
  if(!bytes.length||bytes.length>5*1024*1024) problem(413,"Files are limited to 5 MB");
  const digest=crypto.createHash("sha256").update(bytes).digest("hex");
  const saved=await db.query(
    `INSERT INTO donation_request_files
       (request_id,uploaded_by,original_name,mime_type,is_campaign_image,file_data,file_size,sha256)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id,original_name,mime_type,is_campaign_image,file_size,created_at`,
    [id,req.user.id,name,mime,body.is_campaign_image===true,bytes,bytes.length,digest]
  );
  res.status(201).json(saved.rows[0]);
}));

router.get("/donations/requests/:id/files/:fileId",route(async(req,res)=>{
  if(!uuid.test(req.params.id)||!uuid.test(req.params.fileId)) problem(400,"Invalid file identifier");
  const result=await db.query(
    `SELECT f.original_name,f.mime_type,f.file_data,r.requester_id,r.status
     FROM donation_request_files f JOIN donation_requests r ON r.id=f.request_id
     WHERE f.id=$1 AND f.request_id=$2`,
    [req.params.fileId,req.params.id]
  );
  if(!result.rowCount) problem(404,"File not found");
  if(result.rows[0].requester_id!==req.user.id&&(req.user.role_code!=="ADMIN"||result.rows[0].status==="DRAFT")) problem(404,"File not found");
  res.setHeader("Content-Type",result.rows[0].mime_type);
  res.setHeader("Content-Disposition",`attachment; filename="${result.rows[0].original_name.replace(/["\\\r\n]/g,"_")}"`);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.send(result.rows[0].file_data);
}));

async function decideProtectedRequest(req,decision,reason,selected=null,fund=null,starts=null,ends=null) {
  try {
    const {rows:[result]}=await db.query("SELECT ghhf_broadcast.decide_request($1,$2,$3,$4,$5,$6,$7,$8,$9) AS record",
      [req.user.id,req.sessionId,req.params.id,decision,reason,selected,fund,starts,ends]);
    if(!result.record) problem(404,"Request not found");
    return result.record;
  } catch(error) {
    if(error.code==="42501") problem(403,"Independent authorized review is required");
    if(error.code==="23514") problem(409,error.message);
    if(error.code==="22023") problem(400,error.message);
    throw error;
  }
}

router.post("/donations/requests/:id/submit",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid request identifier");
  if(protectedAuthentication) {
    const {rows:[draft]}=await db.query("SELECT requester_id,status FROM donation_requests WHERE id=$1",[req.params.id]);
    if(!draft||draft.requester_id!==req.user.id) problem(404,"Request not found");
    if(draft.status==="PENDING") return res.json({id:req.params.id,status:"PENDING"});
    return res.json(await decideProtectedRequest(req,"SUBMIT",null));
  }
  const saved=await transaction(async(client)=>{
    const locked=await client.query("SELECT * FROM donation_requests WHERE id=$1 FOR UPDATE",[req.params.id]);
    if(!locked.rowCount) problem(404,"Request not found");
    if(locked.rows[0].requester_id!==req.user.id) problem(404,"Request not found");
    if(locked.rows[0].status==="PENDING") return {id:req.params.id,status:"PENDING"};
    if(locked.rows[0].status!=="DRAFT") problem(409,"Only draft requests can be submitted");
    await client.query(
      "UPDATE donation_requests SET status='PENDING',submitted_at=now(),updated_at=now() WHERE id=$1",
      [req.params.id]
    );
    await audit(client,req.user.id,"DONATION_REQUEST",req.params.id,"SUBMIT");
    return {id:req.params.id,status:"PENDING"};
  });
  res.json(saved);
}));

router.post("/donations/requests/:id/decision",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)) problem(400,"Invalid request identifier");
  const decision=req.body?.decision;
  if(!["APPROVE","REJECT"].includes(decision)) problem(400,"Decision must be APPROVE or REJECT");
  const reason=req.body?.reason==null?null:requiredText(req.body.reason,"decision reason",1000);
  if(protectedAuthentication) {
    if(decision==="REJECT") return res.json(await decideProtectedRequest(req,decision,reason));
    if((req.body?.reminder_channel??"IN_APP")!=="IN_APP") problem(423,"External channel delivery is locked");
    const starts=req.body?.starts_at==null?null:new Date(req.body.starts_at);
    const ends=req.body?.ends_at==null?null:new Date(req.body.ends_at);
    if((starts&&!Number.isFinite(+starts))||(ends&&!Number.isFinite(+ends))) problem(400,"Invalid campaign timeline");
    return res.json(await decideProtectedRequest(req,decision,reason,audience(req.body?.audience_roles),
      req.body?.fund_classification??null,starts,ends));
  }
  const saved=await transaction(async(client)=>{
    const locked=await client.query("SELECT * FROM donation_requests WHERE id=$1 FOR UPDATE",[req.params.id]);
    if(!locked.rowCount) problem(404,"Request not found");
    const request=locked.rows[0];
    if(request.status!=="PENDING") problem(409,"Request is not awaiting approval");
    if(request.requester_id===req.user.id) problem(403,"Independent ADMIN approval is required");
    if(decision==="REJECT") {
      if(!reason) problem(400,"A rejection reason is required");
      await client.query(
        `UPDATE donation_requests SET status='REJECTED',rejected_by=$2,rejected_at=now(),
         decision_reason=$3,updated_at=now() WHERE id=$1`,
        [request.id,req.user.id,reason]
      );
      await audit(client,req.user.id,"DONATION_REQUEST",request.id,"REJECT",{reason});
      return {id:request.id,status:"REJECTED",decision_reason:reason};
    }
    const selected=audience(req.body?.audience_roles);
    const fund=req.body?.fund_classification;
    if (!["RESTRICTED","UNRESTRICTED"].includes(fund)) problem(400,"Select campaign fund classification");
    const channel=req.body?.reminder_channel??"IN_APP";
    if(channel!=="IN_APP") {
      const {rows:[provider]}=await client.query("SELECT current_database() AS database,(SELECT setting_value FROM broadcast_settings WHERE setting_key=$1) AS settings",["provider_"+channel]);
      if(simulatedDelivery({database:provider.database,enabled:process.env.QA_BROADCAST_SIMULATION==="true",channel,settings:{...provider.settings,fail:false}}).status!=="SIMULATED") {
        problem(423,"External channel delivery is locked");
      }
    }
    const starts=req.body?.starts_at==null?request.starts_at:new Date(req.body.starts_at);
    const ends=req.body?.ends_at==null?request.ends_at:new Date(req.body.ends_at);
    if (!Number.isFinite(+starts) || !Number.isFinite(+ends) || ends<=starts || ends<=new Date()) {
      problem(400,"An approved campaign needs a valid timeline ending in the future");
    }
    const image=await client.query(
      `SELECT id FROM donation_request_files
       WHERE request_id=$1 AND is_campaign_image=true ORDER BY created_at DESC LIMIT 1`,
      [request.id]
    );
    const created=await client.query(
      `INSERT INTO donation_campaigns
       (request_id,title,purpose,description,target_amount,starts_at,ends_at,image_file_id,
        created_by,approved_by,audience_roles,fund_classification)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING id,status,starts_at,ends_at`,
      [request.id,request.title,request.purpose,request.description,request.requested_amount,
       starts,ends,image.rows[0]?.id||null,request.requester_id,req.user.id,selected,fund]
    );
    const campaign=created.rows[0];
    await client.query(
      `UPDATE donation_requests SET status='APPROVED',approved_by=$2,approved_at=now(),
       campaign_id=$3,updated_at=now() WHERE id=$1`,
      [request.id,req.user.id,campaign.id]
    );
    await client.query(
      `INSERT INTO broadcast_jobs(campaign_id,channel,scheduled_at,status)
       SELECT c.id,$2,due.at,'SCHEDULED' FROM donation_campaigns c
       CROSS JOIN LATERAL (SELECT greatest(c.starts_at,now())+
         make_interval(hours=>COALESCE((SELECT setting_value::text::int FROM broadcast_settings
         WHERE setting_key='first_reminder_delay_hours'),0)) AS at) due
       WHERE c.id=$1 AND due.at<c.ends_at`,
      [campaign.id,channel]
    );
    await audit(client,req.user.id,"DONATION_REQUEST",request.id,"APPROVE",{
      campaign_id:campaign.id,audience_roles:selected,starts_at:starts,ends_at:ends,fund_classification:fund
    });
    return {id:request.id,status:"APPROVED",campaign_id:campaign.id,campaign_status:campaign.status};
  });
  res.json(saved);
}));

router.get("/donations/campaigns",route(async(req,res)=>{
  const {page,pageSize,offset}=pageOptions(req);
  const status=typeof req.query.status==="string"?req.query.status:null;
  const search=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
  // The FK guarantees image_file_id references an existing file; Agents only
  // need that ID, never attachment rows or ADMIN classification history.
  const agentRead=protectedAuthentication&&req.user.role_code!=="ADMIN";
  const classificationFields=agentRead
    ? "NULL::timestamptz AS classified_at,NULL::uuid AS classified_by,NULL::text AS classification_reason"
    : "CASE WHEN $3 THEN h.classified_at END AS classified_at,CASE WHEN $3 THEN h.actor_id END AS classified_by,CASE WHEN $3 THEN h.reason END AS classification_reason";
  const imageField=agentRead?"c.image_file_id":"f.id";
  const metadataJoins=agentRead?"":`LEFT JOIN donation_request_files f ON f.id=c.image_file_id
     LEFT JOIN campaign_classification_history h ON h.campaign_id=c.id`;
  const result=await db.query(
    `SELECT c.id,c.request_id,c.title,c.purpose,c.description,c.target_amount::text,
            c.starts_at,c.ends_at,c.status,c.created_at,c.audience_roles,c.fund_classification,
            ${classificationFields},
            (SELECT count(*)::int FROM users u WHERE u.active AND u.role_code=ANY(c.audience_roles)) AS eligible_recipients,
            ${imageField} AS image_file_id,
            COALESCE(collected.amount,0)::text AS collected_amount,
            GREATEST(c.target_amount-COALESCE(collected.amount,0),0)::text AS remaining_amount
     FROM donation_campaigns c
     ${metadataJoins}
     LEFT JOIN LATERAL (
       SELECT sum(d.amount) AS amount
       FROM financial_donations d
       JOIN financial_transactions t ON t.donation_id=d.id AND t.status='POSTED'
       JOIN financial_journals j ON j.transaction_id=t.id AND j.status='POSTED'
       WHERE d.campaign_id=c.id AND d.status='APPROVED' AND public.qa_fixture_visible('donation',d.id,$7)
     ) collected ON true
     WHERE ($1::text IS NULL OR c.status=$1 OR ($1='OPEN' AND c.status IN ('APPROVED','ACTIVE','PAUSED')) OR ($1='CLOSED' AND c.status IN ('COMPLETED','EXPIRED','CANCELLED')))
       AND ($2='%%' OR c.title ILIKE $2 OR c.purpose ILIKE $2)
       AND ($3 OR (c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now() AND EXISTS(SELECT 1 FROM users u WHERE u.id=$4 AND u.active AND u.role_code=ANY(c.audience_roles))))
     AND public.qa_fixture_visible('campaign',c.id,$7)
     ORDER BY c.created_at DESC LIMIT $5 OFFSET $6`,
    [status,`%${search}%`,req.user.role_code==="ADMIN",req.user.id,pageSize,offset,includeQaFixtures(req)]
  );
  const count=await db.query(
    `SELECT count(*)::int AS total FROM donation_campaigns c
     WHERE ($1::text IS NULL OR c.status=$1 OR ($1='OPEN' AND c.status IN ('APPROVED','ACTIVE','PAUSED')) OR ($1='CLOSED' AND c.status IN ('COMPLETED','EXPIRED','CANCELLED')))
       AND ($2='%%' OR c.title ILIKE $2 OR c.purpose ILIKE $2)
       AND ($3 OR (c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now() AND EXISTS(SELECT 1 FROM users u WHERE u.id=$4 AND u.active AND u.role_code=ANY(c.audience_roles))))
     AND public.qa_fixture_visible('campaign',c.id,$5)`,
    [status,`%${search}%`,req.user.role_code==="ADMIN",req.user.id,includeQaFixtures(req)]
  );
  res.json({rows:result.rows,total:count.rows[0].total,page,pageSize});
}));

router.post("/donations/campaigns/:id/classification",route(async(req,res)=>{
  if(req.user.role_code!=="ADMIN") problem(403,"Only ADMIN can classify campaigns");
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const fund=req.body?.fund_classification;
  const reason=requiredText(req.body?.reason,"classification reason",500);
  if(!["RESTRICTED","UNRESTRICTED"].includes(fund)) problem(400,"Select a fund classification");
  const {rows:[result]}=await db.query(
    "SELECT ghhf_finance.classify_legacy_campaign($1,$2,$3,$4,$5) AS classified",
    [req.user.id,req.sessionId,req.params.id,fund,reason]
  );
  if(!result.classified) problem(409,"Campaign is unavailable or already classified");
  res.json({id:req.params.id,fund_classification:fund});
}));

router.get("/donations/campaigns/:id/image",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const result=await db.query(
    `SELECT f.original_name,f.mime_type,f.file_data
     FROM donation_campaigns c JOIN donation_request_files f ON f.id=c.image_file_id
     WHERE c.id=$1 AND ($3 OR (c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
       AND EXISTS(SELECT 1 FROM users u WHERE u.id=$2 AND u.active AND u.role_code=ANY(c.audience_roles))))`,
    [req.params.id,req.user.id,req.user.role_code==="ADMIN"]
  );
  if(!result.rowCount) problem(404,"Campaign image not found");
  res.setHeader("Content-Type",result.rows[0].mime_type);
  res.setHeader("Content-Disposition",`inline; filename="${result.rows[0].original_name.replace(/["\\\r\n]/g,"_")}"`);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.send(result.rows[0].file_data);
}));

router.get("/donations/popup/next",route(async(req,res)=>{
  const result=await db.query(
    `SELECT c.id,c.title,c.purpose,c.description,c.target_amount::text,c.starts_at,c.ends_at,
            COALESCE(collected.amount,0)::text AS collected_amount,
            GREATEST(c.target_amount-COALESCE(collected.amount,0),0)::text AS remaining_amount,
            f.id AS image_file_id
     FROM donation_campaigns c
     JOIN users u ON u.id=$1 AND u.active AND u.role_code=ANY(c.audience_roles)
     LEFT JOIN donation_request_files f ON f.id=c.image_file_id
     LEFT JOIN LATERAL (
       SELECT sum(d.amount) AS amount FROM financial_donations d
       JOIN financial_transactions t ON t.donation_id=d.id AND t.status='POSTED'
       JOIN financial_journals j ON j.transaction_id=t.id AND j.status='POSTED'
       WHERE d.campaign_id=c.id AND d.status='APPROVED' AND public.qa_fixture_visible('donation',d.id,$2)
     ) collected ON true
     WHERE c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
       ${internalPopupGate}
       AND public.qa_fixture_visible('campaign',c.id,$2)
       AND NOT EXISTS(SELECT 1 FROM broadcast_settings WHERE setting_key='popup_enabled' AND setting_value='false')
       AND NOT EXISTS(SELECT 1 FROM campaign_popup_history h
          WHERE h.campaign_id=c.id AND h.user_id=$1
            AND h.last_displayed_at>now()-interval '24 hours')
     ORDER BY c.starts_at,c.created_at LIMIT 1`,
    [req.user.id,includeQaFixtures(req)]
  );
  res.json({campaign:result.rows[0]||null});
}));

router.get("/donations/campaigns/:id/popup-eligible",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const result=await db.query(
    `SELECT 1 FROM donation_campaigns c JOIN users u ON u.id=$2 AND u.active
     WHERE c.id=$1 AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
       ${internalPopupGate}
       AND u.role_code=ANY(c.audience_roles)
       AND public.qa_fixture_visible('campaign',c.id,$3)
       AND NOT EXISTS(SELECT 1 FROM broadcast_settings WHERE setting_key='popup_enabled' AND setting_value='false')`,
    [req.params.id,req.user.id,includeQaFixtures(req)]
  );
  res.json({eligible:result.rowCount===1});
}));

router.post("/donations/campaigns/:id/popup-displayed",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  if(protectedAuthentication) {
    const {rows:[result]}=await db.query(
      "SELECT ghhf_broadcast.claim_popup($1,$2,$3,$4) AS last_displayed_at",
      [req.user.id,req.sessionId,req.params.id,includeQaFixtures(req)]);
    if(!result.last_displayed_at) problem(409,"Campaign popup was recently displayed or is unavailable");
    return res.json({displayed:true,last_displayed_at:result.last_displayed_at});
  }
  const result=await db.query(
    `INSERT INTO campaign_popup_history(campaign_id,user_id,last_displayed_at)
     SELECT c.id,$2,now() FROM donation_campaigns c
     JOIN users u ON u.id=$2 AND u.active AND u.role_code=ANY(c.audience_roles)
     WHERE c.id=$1 AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
       AND public.qa_fixture_visible('campaign',c.id,$3)
       AND NOT EXISTS(SELECT 1 FROM broadcast_settings WHERE setting_key='popup_enabled' AND setting_value='false')
     FOR SHARE OF c
     ON CONFLICT(campaign_id,user_id) DO UPDATE
       SET last_displayed_at=now(),display_count=campaign_popup_history.display_count+1
       WHERE campaign_popup_history.last_displayed_at<=now()-interval '24 hours'
     RETURNING campaign_id,last_displayed_at`,
    [req.params.id,req.user.id,includeQaFixtures(req)]
  );
  if(!result.rowCount) problem(409,"Campaign popup was recently displayed or is unavailable");
  res.json({displayed:true,last_displayed_at:result.rows[0].last_displayed_at});
}));

router.get("/donations/notifications",route(async(req,res)=>{
  const {page,pageSize,offset}=pageOptions(req);
  const result=await db.query(
    `SELECT id,campaign_id,title,message,read_at,created_at FROM in_app_notifications
     WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [req.user.id,pageSize,offset]
  );
  res.json({rows:result.rows,page,pageSize});
}));

router.post("/donations/notifications/:id/read",route(async(req,res)=>{
  if(!uuid.test(req.params.id)) problem(400,"Invalid notification identifier");
  const result=await db.query(
    `UPDATE in_app_notifications SET read_at=COALESCE(read_at,now())
     WHERE id=$1 AND user_id=$2 RETURNING id,read_at`,
    [req.params.id,req.user.id]
  );
  if(!result.rowCount) problem(404,"Notification not found");
  res.json(result.rows[0]);
}));

router.post("/donations/campaigns/:id/status",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const action=req.body?.action;
  if(!["PAUSE","RESUME","CANCEL","COMPLETE"].includes(action)) problem(400,"Invalid campaign action");
  const saved=await transaction(async(client)=>{
    const row=await client.query("SELECT * FROM donation_campaigns WHERE id=$1 FOR UPDATE",[req.params.id]);
    if(!row.rowCount) problem(404,"Campaign not found");
    const campaign=row.rows[0];
    const expected=action==="PAUSE"?["ACTIVE"]:action==="RESUME"?["PAUSED"]:
      action==="COMPLETE"?["ACTIVE","PAUSED"]:["APPROVED","ACTIVE","PAUSED"];
    const to=action==="PAUSE"?"PAUSED":action==="RESUME"?"ACTIVE":
      action==="COMPLETE"?"COMPLETED":"CANCELLED";
    if(new Date(campaign.ends_at)<=new Date()) problem(409,"Campaign timeline has ended");
    if(!expected.includes(campaign.status)) problem(409,"Campaign cannot transition from its current status");
    const updated=await client.query(
      `UPDATE donation_campaigns SET status=$2,updated_at=now(),
       paused_at=CASE WHEN $2='PAUSED' THEN now() ELSE paused_at END,
       cancelled_at=CASE WHEN $2='CANCELLED' THEN now() ELSE cancelled_at END,
       completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE completed_at END
       WHERE id=$1 RETURNING id,status`,
      [campaign.id,to]
    );
    if(to==="CANCELLED"||to==="COMPLETED") {
      await client.query(
        "UPDATE broadcast_jobs SET status='CANCELLED',updated_at=now() WHERE campaign_id=$1 AND status IN ('SCHEDULED','PROCESSING','FAILED')",
        [campaign.id]
      );
    }
    await client.query(
      "UPDATE donation_requests SET status=$2,updated_at=now() WHERE campaign_id=$1",
      [campaign.id,to]
    );
    await audit(client,req.user.id,"DONATION_CAMPAIGN",campaign.id,action);
    return updated.rows[0];
  });
  res.json(saved);
}));

router.get("/broadcast/overview",route(async(req,res)=>{
  admin(req);
  const {rows}=await db.query(
    `SELECT 'Pending requests' AS metric,count(*) AS total FROM donation_requests WHERE status='PENDING'
     UNION ALL SELECT 'Active campaigns',count(*) FROM donation_campaigns WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now()
     UNION ALL SELECT 'Popup displays',COALESCE(sum(display_count),0) FROM campaign_popup_history
     UNION ALL SELECT 'Delivered reminders',count(*) FROM broadcast_deliveries WHERE status='DELIVERED'
     UNION ALL SELECT 'Failed jobs',count(*) FROM broadcast_jobs WHERE status='FAILED'`
  );
  res.json({rows});
}));

router.get("/broadcast/popups",route(async(req,res)=>{
  admin(req);
  const {page,pageSize,offset}=pageOptions(req);
  const q="%"+String(req.query.q||"").slice(0,100)+"%";
  const {rows}=await db.query(
    `SELECT c.id,c.title,c.status,count(h.user_id)::int AS users_shown,
            COALESCE(sum(h.display_count),0) AS display_count,max(h.last_displayed_at) AS last_displayed_at,
            (SELECT count(*)::int FROM donation_campaigns summary WHERE summary.title ILIKE $3) AS total
     FROM donation_campaigns c LEFT JOIN campaign_popup_history h ON h.campaign_id=c.id
     WHERE c.title ILIKE $3 GROUP BY c.id ORDER BY c.created_at DESC,c.id LIMIT $1 OFFSET $2`,
    [pageSize,offset,q]
  );
  res.json({rows,total:rows[0]?.total||0,page,pageSize});
}));

router.get("/broadcast/jobs",route(async(req,res)=>{
  admin(req);
  res.json(await reportPage(req,pageOptions,
    `SELECT j.id,j.campaign_id,c.title,j.channel,j.scheduled_at,j.status,j.attempts,
            j.last_error,j.completed_at,j.created_at
      FROM broadcast_jobs j JOIN donation_campaigns c ON c.id=j.campaign_id`,
    ["title","channel","status","last_error"],"scheduled_at DESC,id"));
}));

router.get("/broadcast/history",route(async(req,res)=>{
  admin(req);
  res.json(await reportPage(req,pageOptions,
    `SELECT d.id,d.job_id,d.campaign_id,c.title,d.user_id,d.channel,d.status,d.provider_code,
       d.attempt_count,d.error_message,d.delivered_at,d.created_at
      FROM broadcast_deliveries d JOIN donation_campaigns c ON c.id=d.campaign_id`,
    ["title","channel","status","user_id"],"created_at DESC,id"));
}));

router.get("/broadcast/templates",route(async(req,res)=>{
  admin(req);
  const result=await db.query(
    `SELECT id,template_key,version,channel,subject,body,active,created_by,approved_by,approved_at,created_at
     FROM broadcast_message_templates ORDER BY template_key,version DESC`
  );
  res.json({rows:result.rows});
}));

router.post("/broadcast/templates",route(async(req,res)=>{
  admin(req);
  const body=req.body||{};
  const key=requiredText(body.template_key,"template key",100);
  const channel=body.channel;
  if(!["IN_APP","SMS","WHATSAPP","EMAIL"].includes(channel)) problem(400,"Invalid channel");
  const subject=requiredText(body.subject,"subject",200);
  const message=requiredText(body.body,"message body",10000);
  const created=await db.query(
    `INSERT INTO broadcast_message_templates(template_key,version,channel,subject,body,created_by)
     SELECT $1,COALESCE(max(version),0)+1,$2,$3,$4,$5
     FROM broadcast_message_templates WHERE template_key=$1
     RETURNING id,template_key,version,channel,subject,body,active,created_at`,
    [key,channel,subject,message,req.user.id]
  );
  await db.query(
    `INSERT INTO donation_broadcast_audit(actor_id,entity_type,entity_id,action)
     VALUES($1,'MESSAGE_TEMPLATE',$2,'CREATE_DRAFT')`,
    [req.user.id,created.rows[0].id]
  );
  res.status(201).json(created.rows[0]);
}));

router.post("/broadcast/templates/:id/approve",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)) problem(400,"Invalid template identifier");
  const result=await transaction(async(client)=>{
    const locked=await client.query(
      "SELECT id,created_by,active FROM broadcast_message_templates WHERE id=$1 FOR UPDATE",
      [req.params.id]
    );
    if(!locked.rowCount) problem(404,"Template not found");
    if(locked.rows[0].created_by===req.user.id) problem(403,"Independent ADMIN template approval is required");
    const approved=await client.query(
      `UPDATE broadcast_message_templates SET active=true,approved_by=$2,approved_at=now()
       WHERE id=$1 RETURNING id,template_key,version,channel,active,approved_by,approved_at`,
      [req.params.id,req.user.id]
    );
    await audit(client,req.user.id,"MESSAGE_TEMPLATE",req.params.id,"APPROVE");
    return approved.rows[0];
  });
  res.json(result);
}));

router.patch("/broadcast/settings/:key",route(async(req,res)=>{
  admin(req);
  const key=requiredText(req.params.key,"setting key",80);
  const value=req.body?.value;
  if(key==="external_delivery_enabled"&&value!==false) {
    problem(423,"External delivery is locked pending provider configuration and owner approval");
  }
  if(key==="timezone"&&value!=="Asia/Kolkata") problem(400,"Only the configured Asia/Kolkata timezone is supported");
  if (!["first_reminder_delay_hours","popup_enabled","external_delivery_enabled","timezone"].includes(key)) {
    problem(400,"Unknown broadcast setting");
  }
  if (key==="first_reminder_delay_hours" && (!Number.isInteger(value)||value<0||value>720)) {
    problem(400,"First reminder delay must be between 0 and 720 whole hours");
  }
  if (key==="popup_enabled" && typeof value!=="boolean") problem(400,"Popup setting must be boolean");
  const result=await db.query(
    `INSERT INTO broadcast_settings(setting_key,setting_value,updated_by,updated_at)
     VALUES($1,$2::jsonb,$3,now())
     ON CONFLICT(setting_key) DO UPDATE
       SET setting_value=EXCLUDED.setting_value,updated_by=EXCLUDED.updated_by,updated_at=now()
     RETURNING setting_key,setting_value,updated_by,updated_at`,
    [key,JSON.stringify(value),req.user.id]
  );
  await db.query(
    `INSERT INTO donation_broadcast_audit(actor_id,entity_type,action,metadata)
     VALUES($1,'BROADCAST_SETTING','UPDATE',$2::jsonb)`,
    [req.user.id,JSON.stringify({setting_key:key})]
  );
  res.json(result.rows[0]);
}));

router.post("/broadcast/jobs/:id/retry",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)) problem(400,"Invalid job identifier");
  const result=await transaction(async(client)=>{
    const job=await client.query(
      `SELECT j.*,c.status AS campaign_status,c.ends_at
       FROM broadcast_jobs j JOIN donation_campaigns c ON c.id=j.campaign_id
       WHERE j.id=$1 FOR UPDATE OF j`,
      [req.params.id]
    );
    if(!job.rowCount) problem(404,"Job not found");
    if(job.rows[0].status!=="FAILED") {
      problem(409,"Only failed jobs can be retried");
    }
    if(!["ACTIVE","PAUSED"].includes(job.rows[0].campaign_status)||
       new Date(job.rows[0].ends_at)<=new Date()) {
      problem(409,"Expired or inactive campaign jobs cannot be retried");
    }
    const queued=await client.query(
      `UPDATE broadcast_jobs SET status='SCHEDULED',attempts=0,last_error=NULL,locked_at=NULL,
       completed_at=NULL,scheduled_at=GREATEST(now(),scheduled_at),updated_at=now()
       WHERE id=$1 RETURNING id,status,scheduled_at`,
      [req.params.id]
    );
    await audit(client,req.user.id,"BROADCAST_JOB",req.params.id,"RETRY");
    return queued.rows[0];
  });
  res.json(result);
}));

router.get("/yojana/campaigns",route(async(req,res)=>{
  admin(req);
  res.json(await reportPage(req,pageOptions,
    `SELECT y.id,y.campaign_key,y.title,y.scheme_id,y.donation_campaign_id,y.status,y.target_amount,y.created_at,
       (SELECT COALESCE(sum(amount),0) FROM yojana_allocations a WHERE a.campaign_id=y.id) AS allocated_amount,
       (SELECT COALESCE(sum(d.amount),0) FROM financial_donations d
        JOIN financial_transactions t ON t.donation_id=d.id AND t.status='POSTED'
        JOIN financial_journals j ON j.transaction_id=t.id AND j.status='POSTED'
        WHERE d.campaign_id=y.donation_campaign_id AND d.status='APPROVED') AS collected_amount
     FROM yojana_campaigns y`,
    ["title","campaign_key"],"created_at DESC,id"));
}));

router.post("/yojana/campaigns",route(async(req,res)=>{
  admin(req);
  const body=req.body||{};
  const created=await db.query(
    `INSERT INTO yojana_campaigns
      (scheme_id,campaign_key,title,target_amount,starts_at,ends_at,created_by,donation_campaign_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id,campaign_key,title,status,created_at`,
    [body.scheme_id||null,requiredText(body.campaign_key,"campaign key",100),
     requiredText(body.title,"campaign title",200),
     body.target_amount==null?null:amount(body.target_amount,"target amount"),
     body.starts_at||null,body.ends_at||null,req.user.id,body.donation_campaign_id||null]
  );
  res.status(201).json(created.rows[0]);
}));

router.post("/yojana/campaigns/:id/approve",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)) problem(400,"Invalid campaign identifier");
  const result=await transaction(async client=>{
    const {rows:[campaign]}=await client.query(
      "SELECT y.*,s.status AS scheme_status FROM yojana_campaigns y JOIN yojana_schemes s ON s.id=y.scheme_id WHERE y.id=$1 FOR UPDATE OF y",
      [req.params.id]);
    if(!campaign||campaign.status!=="DRAFT"||!["APPROVED","ACTIVE"].includes(campaign.scheme_status)) problem(409,"An approved scheme and draft campaign are required");
    if(campaign.created_by===req.user.id) problem(403,"Independent approval required");
    const {rows:[saved]}=await client.query(
      "UPDATE yojana_campaigns SET status='APPROVED',approved_by=$2,approved_at=now() WHERE id=$1 RETURNING id,status",
      [req.params.id,req.user.id]);
    await audit(client,req.user.id,"YOJANA_CAMPAIGN",campaign.id,"APPROVE");
    return saved;
  });
  res.json(result);
}));

router.post("/yojana/campaigns/:id/allocations",route(async(req,res)=>{
  admin(req);
  if(!uuid.test(req.params.id)||!uuid.test(String(req.body?.financial_transaction_id||""))) {
    problem(400,"Valid campaign and posted financial transaction identifiers are required");
  }
  const saved=await transaction(async client=>{
    const {rows:[settings]}=await client.query("SELECT internal_finance_enabled FROM financial_settings WHERE id=1 FOR SHARE");
    if(!settings?.internal_finance_enabled) problem(423,"Internal financial operations are locked");
    const {rows:[campaign]}=await client.query("SELECT * FROM yojana_campaigns WHERE id=$1 FOR UPDATE",[req.params.id]);
    if(!campaign||!["APPROVED","ACTIVE"].includes(campaign.status)||!campaign.donation_campaign_id) problem(409,"An approved linked fundraising campaign is required");
    const allocation=amount(req.body.amount);
    const linked=await client.query(
      "SELECT t.amount FROM financial_transactions t JOIN financial_donations d ON d.id=t.donation_id WHERE t.id=$1 AND d.campaign_id=$2 AND t.status='POSTED' AND d.status='APPROVED' FOR UPDATE OF t",
      [req.body.financial_transaction_id,campaign.donation_campaign_id]);
    if(!linked.rowCount) problem(409,"Transaction belongs to a different campaign");
    const {rows:[capacity]}=await client.query(
      "SELECT $2::numeric + COALESCE(sum(amount),0) <= $3::numeric AS available FROM yojana_allocations WHERE financial_transaction_id=$1",
      [req.body.financial_transaction_id,allocation,linked.rows[0].amount]);
    if(!capacity.available) problem(409,"Allocation exceeds the available posted donation amount");
    const {rows:[row]}=await client.query(
      `INSERT INTO yojana_allocations(campaign_id,financial_transaction_id,amount,created_by)
       VALUES($1,$2,$3,$4) RETURNING id,campaign_id,financial_transaction_id,amount::text,created_at`,
      [campaign.id,req.body.financial_transaction_id,allocation,req.user.id]);
    await audit(client,req.user.id,"YOJANA_ALLOCATION",row.id,"ALLOCATE",{campaign_id:campaign.id,transaction_id:row.financial_transaction_id});
    return row;
  });
  res.status(201).json(saved);
}));

router.get("/broadcast/settings",route(async(req,res)=>{
  admin(req);
  const result=await db.query(
    `SELECT setting_key,setting_value,updated_by,updated_at
     FROM broadcast_settings ORDER BY setting_key`
  );
  res.json({settings:result.rows,external_delivery_enabled:false});
}));

router.get("/his/rules",route(async(req,res)=>{
  res.json(await reportPage(req,pageOptions,
    `SELECT id,rule_key,version,title,calculation_type,calculation_config,eligibility_config,
       effective_from,effective_until,status,created_at
     FROM his_benefit_rules WHERE $1 OR (status='APPROVED' AND effective_from<=current_date
       AND (effective_until IS NULL OR effective_until>=current_date))`,
    ["title","rule_key"],"title,rule_key,version DESC",[req.user.role_code==="ADMIN"],{rule_key:"rule_key"}));
}));

router.post("/his/rules",route(async(req,res)=>{
  admin(req);
  const body=req.body||{};
  const type=body.calculation_type;
  if(!["FIXED","PERCENTAGE","TARGET","SLAB"].includes(type)) problem(400,"Invalid benefit calculation type");
  if(!body.calculation_config||typeof body.calculation_config!=="object"||Array.isArray(body.calculation_config)||
     !body.eligibility_config||typeof body.eligibility_config!=="object"||Array.isArray(body.eligibility_config)) {
    problem(400,"Owner-approved calculation and eligibility configuration are required");
  }
  const key=requiredText(body.rule_key,"rule key",100);
  const title=requiredText(body.title,"rule title",200);
  const effectiveFrom=body.effective_from;
  if(typeof effectiveFrom!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) problem(400,"Invalid effective date");
  const result=await db.query(
    `INSERT INTO his_benefit_rules
       (rule_key,version,title,calculation_type,calculation_config,eligibility_config,
        effective_from,effective_until,created_by)
     SELECT $1,COALESCE(max(version),0)+1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8
     FROM his_benefit_rules WHERE rule_key=$1
     RETURNING id,rule_key,version,status`,
    [key,title,type,JSON.stringify(body.calculation_config),JSON.stringify(body.eligibility_config),
     effectiveFrom,body.effective_until||null,req.user.id]
  );
  res.status(201).json(result.rows[0]);
}));

router.get("/yojana/schemes",route(async(req,res)=>{
  res.json(await reportPage(req,pageOptions,
    `SELECT id,scheme_key,title,description,eligibility_config,starts_on,ends_on,status,created_at
      FROM yojana_schemes WHERE $1 OR status IN ('APPROVED','ACTIVE','PAUSED','COMPLETED')`,
    ["title","scheme_key"],"created_at DESC,id",[req.user.role_code==="ADMIN"],{scheme_key:"scheme_key"}));
}));

router.post("/yojana/schemes",route(async(req,res)=>{
  admin(req);
  const body=req.body||{};
  if(!body.eligibility_config||typeof body.eligibility_config!=="object"||Array.isArray(body.eligibility_config)) {
    problem(400,"Owner-approved eligibility configuration is required");
  }
  const result=await db.query(
    `INSERT INTO yojana_schemes(scheme_key,title,description,eligibility_config,starts_on,ends_on,created_by)
     VALUES($1,$2,$3,$4::jsonb,$5,$6,$7)
     RETURNING id,scheme_key,title,status,created_at`,
    [requiredText(body.scheme_key,"scheme key",100),requiredText(body.title,"title",200),
     requiredText(body.description,"description",10000),JSON.stringify(body.eligibility_config),
     body.starts_on||null,body.ends_on||null,req.user.id]
  );
  res.status(201).json(result.rows[0]);
}));

router.get("/admin/audit",route(async(req,res)=>{
  admin(req);
  const {page,pageSize,offset}=pageOptions(req);
  const result=await db.query(
    `SELECT id,actor_id,entity_type,entity_id,action,metadata,created_at
     FROM donation_broadcast_audit ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize,offset]
  );
  res.json({rows:result.rows,page,pageSize});
}));

export async function runDonationScheduler(redis) {
  const {rows:[identity]}=await db.query("SELECT current_database() AS name,to_regclass('public.master18_reminder_success_idx') IS NOT NULL AS ready");
  if (!identity.ready) return;
  if (identity.name==="ghhf_v2") {
    const {rows:[schema]}=await db.query("SELECT to_regprocedure('ghhf_broadcast.tick_in_app()') IS NOT NULL AS ready");
    if(schema.ready) await db.query("SELECT ghhf_broadcast.tick_in_app()");
    return;
  }
  const lockKey=`ghhf:${identity.name}:donation-scheduler`;
  const lock=crypto.randomUUID();
  const acquired=await redis.set(lockKey,lock,"PX",50000,"NX");
  if(acquired!=="OK") return;
  try {
    await db.query(
      `UPDATE broadcast_jobs SET status='SCHEDULED',locked_at=NULL,updated_at=now()
       WHERE status='PROCESSING' AND locked_at<now()-interval '5 minutes'`
    );
    await transaction(async(client)=>{
      const expired=await client.query(
        `UPDATE donation_campaigns SET status='EXPIRED',updated_at=now()
         WHERE status IN ('APPROVED','ACTIVE','PAUSED') AND ends_at<=now()
         RETURNING id`
      );
      for(const row of expired.rows) await audit(client,null,"DONATION_CAMPAIGN",row.id,"EXPIRE");
      await client.query(
        `UPDATE donation_requests r SET status='EXPIRED',updated_at=now()
         FROM donation_campaigns c
         WHERE c.request_id=r.id AND c.status='EXPIRED' AND r.status IN ('APPROVED','ACTIVE','PAUSED')`
      );
      const activated=await client.query(
        `UPDATE donation_campaigns SET status='ACTIVE',updated_at=now()
         WHERE status='APPROVED' AND starts_at<=now() AND ends_at>now()
         RETURNING id`
      );
      await client.query("UPDATE donation_requests r SET status='ACTIVE',updated_at=now() FROM donation_campaigns c WHERE c.request_id=r.id AND c.status='ACTIVE' AND r.status='APPROVED'");
      for(const row of activated.rows) {
        await audit(client,null,"DONATION_CAMPAIGN",row.id,"ACTIVATE");
      }
    });
    await db.query(
      `UPDATE broadcast_jobs j SET status='CANCELLED',updated_at=now()
       FROM donation_campaigns c
       WHERE c.id=j.campaign_id AND c.status IN ('EXPIRED','CANCELLED','COMPLETED')
         AND j.status IN ('SCHEDULED','PROCESSING','FAILED')`
    );
    for(let i=0;i<20;i++) {
      let currentJobId=null;
      let completed;
      try {
        completed=await transaction(async(client)=>{
        const campaign=await client.query(
          `SELECT c.* FROM donation_campaigns c
           WHERE c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now()
             AND EXISTS (SELECT 1 FROM broadcast_jobs j WHERE j.campaign_id=c.id
               AND j.status='SCHEDULED' AND j.scheduled_at<=now())
           ORDER BY c.id FOR UPDATE OF c SKIP LOCKED LIMIT 1`
        );
        if (!campaign.rowCount) return false;
        const c=campaign.rows[0];
        const job=await client.query(
          `SELECT id,channel FROM broadcast_jobs WHERE campaign_id=$1
           AND status='SCHEDULED' AND scheduled_at<=now() ORDER BY scheduled_at,id LIMIT 1 FOR UPDATE`,
          [c.id]
        );
        if(!job.rowCount) return false;
        const row=job.rows[0];
        currentJobId=row.id;
        const inApp=row.channel==="IN_APP";
        const {rows:[provider]}=inApp?{rows:[null]}:await client.query(
          "SELECT setting_value FROM broadcast_settings WHERE setting_key=$1",["provider_"+row.channel]);
        const deliveryMode=inApp?{status:"DELIVERED",provider:"IN_APP"}:simulatedDelivery({
          database:identity.name,enabled:process.env.QA_BROADCAST_SIMULATION==="true",
          channel:row.channel,settings:provider?.setting_value
        });
        if(deliveryMode.status==="FAILED") throw new Error("Simulated provider failure");
        const template=await client.query(
          `SELECT subject,body FROM broadcast_message_templates WHERE template_key='DONATION_REMINDER'
           AND channel=$1 AND active AND approved_at IS NOT NULL LIMIT 1`,[row.channel]
        );
        const render=text=>text.replace(/{{(title|purpose)}}/g,(_,key)=>c[key]);
        const title=render(template.rows[0]?.subject||"{{title}}");
        const message=render(template.rows[0]?.body||"{{title}}: {{purpose}}");
        await client.query(
          `WITH delivery_clock AS MATERIALIZED (SELECT clock_timestamp() AS at),
           delivered AS (
             INSERT INTO broadcast_deliveries(job_id,campaign_id,user_id,channel,status,provider_code,delivered_at)
             SELECT $1,$2,u.id,$7,$8,$9,dc.at
             FROM users u CROSS JOIN delivery_clock dc
             WHERE u.active AND u.role_code=ANY($3::text[]) AND dc.at<$6 AND $8<>'SKIPPED'
               AND ($7='IN_APP' OR EXISTS(SELECT 1 FROM notification_consents nc WHERE nc.user_id=u.id AND nc.channel=$7 AND nc.consented))
               AND NOT EXISTS (SELECT 1 FROM broadcast_deliveries d WHERE d.campaign_id=$2
                 AND d.user_id=u.id AND d.status IN ('DELIVERED','SIMULATED')
                 AND d.delivered_at>dc.at-interval '72 hours')
             ON CONFLICT(job_id,user_id,channel) DO NOTHING
             RETURNING id,campaign_id,user_id
           ), logged AS (
             INSERT INTO broadcast_delivery_attempts(delivery_id,attempt_no,status,provider_code)
             SELECT id,1,$8,$9 FROM delivered
           )
           INSERT INTO in_app_notifications(delivery_id,campaign_id,user_id,title,message)
           SELECT id,campaign_id,user_id,$4,$5 FROM delivered WHERE $7='IN_APP'`,
          [row.id,c.id,c.audience_roles,title,message,c.ends_at,row.channel,deliveryMode.status,deliveryMode.provider]
        );
        await client.query(
          `INSERT INTO broadcast_jobs(campaign_id,channel,scheduled_at,status)
           SELECT $1,$4,due.at,'SCHEDULED' FROM (SELECT clock_timestamp()+interval '72 hours' AS at) due
           WHERE due.at<$2 AND NOT EXISTS(SELECT 1 FROM broadcast_jobs
             WHERE campaign_id=$1 AND status='SCHEDULED' AND id<>$3)
           ON CONFLICT(campaign_id,channel,scheduled_at) DO NOTHING`,
          [c.id,c.ends_at,row.id,row.channel]
        );
        await client.query(
          "UPDATE broadcast_jobs SET status='COMPLETED',attempts=attempts+1,locked_at=NULL,completed_at=now(),updated_at=now() WHERE id=$1",
          [row.id]
        );
        return true;
        });
      } catch(error) {
        if(currentJobId) {
          const message=(error instanceof Error?error.message:"Delivery failed").slice(0,1000);
          await db.query(
            `UPDATE broadcast_jobs SET attempts=attempts+1,
             status=CASE WHEN attempts+1>=5 THEN 'FAILED' ELSE 'SCHEDULED' END,
             scheduled_at=CASE WHEN attempts+1>=5 THEN scheduled_at
               ELSE now()+interval '5 minutes' END,
             locked_at=NULL,last_error=$2,updated_at=now()
             WHERE id=$1 AND status IN ('SCHEDULED','PROCESSING')`,
            [currentJobId,message]
          );
          await db.query(
            `INSERT INTO donation_broadcast_audit(entity_type,entity_id,action,metadata)
             VALUES('BROADCAST_JOB',$1,'DELIVERY_FAILED',$2::jsonb)`,
            [currentJobId,JSON.stringify({error:message})]
          );
        }
        throw error;
      }
      if(!completed) break;
    }
  } finally {
    await redis.eval(
      "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
      1,lockKey,lock
    );
  }
}

registerBenefits(router,{route,problem,admin,uuid,transaction,audit,requiredText,pageOptions});

export default router;
