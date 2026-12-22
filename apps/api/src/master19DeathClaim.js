import express from "express";
import crypto from "node:crypto";
import {db} from "./db.js";
import {authenticate} from "./auth.js";
import {assessMembership} from "./membershipEligibility.js";
import {hasValidMediaSignature} from "./workspaces.js";

const router=express.Router();
router.use((req,res,next)=>{
  if(req.path==="/death-claims"||req.path.startsWith("/death-claims/")){
    req.deathClaimRequestId=crypto.randomUUID();
    res.set("X-Request-ID",req.deathClaimRequestId);
    res.append("Access-Control-Expose-Headers","X-Request-ID");
  }
  next();
});
router.use(authenticate);
const root="/death-claims";
const roles=["ADMIN","SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"];
const editable=["DRAFT","CORRECTION_REQUIRED"];
const adminStages=["PENDING_ADMIN_REVIEW","UNDER_VERIFICATION","LATE_APPLICATION_REVIEW"];
const categories=["Death certificate","Deceased Aadhaar","Deceased Foundation membership ID","Applicant Aadhaar","Bank passbook or cancelled cheque","Nominee/claimant Aadhaar","Relationship or legal heir proof","Hospital or medical records","Representative authorization evidence","Deceased photograph","Applicant photograph"];
const coreCategories=categories.filter((_,i)=>i!==7&&i!==8);
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
function id(value){
  if(typeof value!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(value))fail(400,"Invalid identifier");
  return value;
}
function field(value,label,max=150,required=false){
  if(value!=null&&typeof value!=="string")fail(400,"Invalid "+label);
  const result=value?.trim()||"";
  if(result.length>max||required&&!result)fail(400,"Enter "+label);
  return result||null;
}
function remark(value){
  const result=field(value,"review remarks",1000,true);
  if(/\b(?:\d[ -]?){9,}\b/.test(result))fail(400,"Keep identity and bank numbers out of review remarks");
  return result;
}
function date(value,label){
  if(value==null||value==="")return null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)fail(400,"Enter a valid "+label);
  return value;
}
function admin(req){
  if(req.user.role_code!=="ADMIN")fail(403,"Admin review authority required");
}
async function transaction(work){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    const result=await work(client);
    await client.query("COMMIT");
    return result;
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
}
function route(handler){
  return async(req,res)=>{
    try{await handler(req,res);}
    catch(error){
      if(error.code==="23505")return res.status(409).json({message:"A claim already exists for this deceased person"});
      if(error.status)return res.status(error.status).json({message:error.message});
      const sqlstate=typeof error.code==="string"&&/^[0-9A-Z]{5}$/.test(error.code)?error.code:null;
      console.error(JSON.stringify({
        event:"death_claim_unexpected_error",
        request_id:req.deathClaimRequestId,
        method:req.method,
        route:req.route?.path,
        sqlstate,
        exception:error instanceof TypeError?"TypeError":error instanceof ReferenceError?"ReferenceError":sqlstate?"DatabaseError":"Error"
      }));
      res.status(500).json({message:"Internal server error",request_id:req.deathClaimRequestId});
    }
  };
}
const profileSql=`SELECT u.id,u.full_name,u.email,u.role_code,u.created_at AS registered_at,u.is_deceased,
  coalesce(m.membership_number,a.agent_number,e.employee_number) AS registration_id,
  coalesce(m.phone,a.phone,e.phone) AS phone,coalesce(m.address,a.address,e.address) AS address,m.date_of_birth::text,
  coalesce(a.parent_agent_id,registrar.parent_agent_id,m.registered_via_agent_id) AS parent_agent_id
  FROM users u LEFT JOIN member_profiles m ON m.user_id=u.id
  LEFT JOIN agent_profiles a ON a.user_id=u.id LEFT JOIN agent_profiles registrar ON registrar.user_id=m.registered_via_agent_id
  LEFT JOIN employee_profiles e ON e.user_id=u.id`;
async function profile(client,user){
  const {rows:[person]}=await client.query(profileSql+" WHERE u.id=$1",[user]);
  return person;
}
async function record(client,value,lock=false){
  const {rows:[row]}=await client.query(`SELECT dc.*,death_date::text,certificate_issue_date::text,normal_deadline::text,
    (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today,
    coalesce(assigned_agent_id,CASE WHEN current_holder_role='AGENT' THEN current_holder_id END) AS reviewer_id
    FROM death_claims dc WHERE id=$1${lock?" FOR UPDATE":""}`,[id(value)]);
  if(!row)fail(404,"Claim not found");
  return row;
}
function access(req,row){
  if(row.requester_id===req.user.id||req.user.role_code==="ADMIN"||
    req.user.role_code==="AGENT"&&row.reviewer_id===req.user.id&&row.status!=="DRAFT")return;
  fail(404,"Claim not found");
}
function owner(req,row){
  if(row.requester_id!==req.user.id||!editable.includes(row.status))fail(403,"Only the applicant can edit a draft or correction");
}
function adminCase(req,row){
  admin(req);
  if(!adminStages.includes(row.status))fail(409,"This case is unavailable for Admin verification");
}
function view(row){
  const {bank_account_number,...safe}=row;
  return {...safe,bank_last_four:bank_account_number?.slice(-4)??null};
}
async function history(client,row,next,actor,action,remarks=null){
  await client.query(`INSERT INTO death_claim_history(claim_id,previous_status,new_status,actor_id,actor_role,remarks)
    VALUES($1,$2,$3,$4,$5,$6)`,[row.id,row.status,next,actor.id,actor.role_code,remarks]);
  await client.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
    VALUES($1,$2,'DEATH_CLAIM',$3,$4)`,[actor.id,action,row.id,{status:next,requester_id:row.requester_id,assigned_agent_id:row.reviewer_id??row.assigned_agent_id??null,remarks}]);
}
async function membership(client,row,lock=false){
  const {rows:[m]}=row.deceased_user_id?await client.query(
    "SELECT activated_on::date::text FROM yojana_membership_activation WHERE user_id=$1"+(lock?" FOR SHARE":""),[row.deceased_user_id]):{rows:[]};
  const outcome=assessMembership({activation:row.death_date?m?.activated_on:null,months:9,asOf:row.death_date});
  return {...outcome,eligible:outcome.status==="ELIGIBLE"};
}
async function checkDeceased(client,req,input){
  const death=date(input.death_date,"date of death");
  const {rows:[{today}]}=await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today");
  if(death&&death>today)fail(400,"Date of death cannot be in the future");
  if(!input.deceased_user_id)return {person:null,death,outcome:await membership(client,{death_date:death})};
  if(!death)fail(400,"Enter the date of death to check this registration");
  const person=await profile(client,id(input.deceased_user_id));
  if(!person||person.id===req.user.id||req.user.role_code!=="ADMIN"&&person.parent_agent_id!==req.user.id)
    fail(403,"Select an authorized deceased registration or continue with identity pending");
  return {person,death,outcome:await membership(client,{deceased_user_id:person.id,death_date:death},true)};
}
function enforceMembership(outcome){
  if(outcome.status==="INELIGIBLE")fail(409,"Nine calendar months of verified membership were incomplete on the date of death. Waiting longer cannot change eligibility.");
}
async function files(client,claim){
  const {rows}=await client.query(`SELECT DISTINCT ON (category) id,category,mime_type,file_size,created_at
    FROM death_claim_documents WHERE claim_id=$1 ORDER BY category,created_at DESC,id DESC`,[claim]);
  return rows;
}
function requiredFiles(row){
  return [...coreCategories,...(row.form_details.hospital_evidence?["Hospital or medical records"]:[]),
    ...(row.claimant_category==="AUTHORIZED_REPRESENTATIVE"?["Representative authorization evidence"]:[])];
}
function complete(row,documents){
  if(!row.form_details.deceased_name||!row.death_date||!row.death_place||!row.death_certificate_number||
    !row.death_certificate_authority||!row.certificate_issue_date||!row.claimant_name||!row.claimant_mobile||
    !row.claimant_category||!row.claimant_relationship||!row.bank_account_holder||!row.bank_account_number||
    !row.bank_ifsc||!row.form_details.bank_name||!row.form_details.bank_branch)fail(409,"Save the required deceased, certificate, claimant and bank details");
  const missing=requiredFiles(row).filter(category=>!documents.some(file=>file.category===category));
  if(missing.length)fail(409,"Missing required evidence: "+missing.join(", "));
}
async function requireUnused(client,deceased,claim){
  if(!deceased)return;
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["death-claim:"+deceased]);
  const related=await client.query(`SELECT id FROM death_claims WHERE deceased_user_id=$1 AND id<>$2
    AND status NOT IN ('DRAFT','REJECTED','CANCELLED')`,[deceased,claim]);
  if(related.rowCount)fail(409,"An active or approved claim already exists for this deceased person");
}

router.get(root,route(async(req,res)=>{
  const scope=req.query.scope==="network";
  if(scope&&req.user.role_code!=="AGENT")fail(403,"Agent network review authority required");
  const {rows}=await db.query(`SELECT dc.id,dc.application_reference,dc.status,dc.requester_role,dc.death_date::text,
    dc.created_at,dc.updated_at,dc.is_late,u.full_name AS requester_name,
    coalesce(dc.form_details->>'deceased_name',d.full_name) AS deceased_name
    FROM death_claims dc JOIN users u ON u.id=dc.requester_id LEFT JOIN users d ON d.id=dc.deceased_user_id
    WHERE ($3 AND dc.status<>'DRAFT' AND coalesce(dc.assigned_agent_id,
      CASE WHEN dc.current_holder_role='AGENT' THEN dc.current_holder_id END)=$1)
      OR (NOT $3 AND (dc.requester_id=$1 OR $2))
    ORDER BY dc.updated_at DESC,dc.id`,[req.user.id,req.user.role_code==="ADMIN",scope]);
  res.set("Cache-Control","private, no-store").json({rows,total:rows.length});
}));
router.get(root+"/context",route(async(req,res)=>{
  res.set("Cache-Control","private, no-store").json({applicant:await profile(db,req.user.id),categories});
}));
router.get(root+"/registrations",route(async(req,res)=>{
  const query=field(req.query.q,"registration search",80);
  if(!query||query.length<3)return res.json({rows:[]});
  const {rows}=await db.query(`SELECT id,full_name,registration_id,role_code FROM (${profileSql}) people
    WHERE ($1 OR parent_agent_id=$2) AND (full_name ILIKE '%'||$3||'%' OR registration_id ILIKE '%'||$3||'%')
    ORDER BY full_name,id LIMIT 25`,[req.user.role_code==="ADMIN",req.user.id,query]);
  res.set("Cache-Control","private, no-store").json({rows});
}));
router.post(root+"/eligibility",route(async(req,res)=>{
  if(!roles.includes(req.user.role_code))fail(403,"Claim creation authority required");
  const {outcome}=await transaction(client=>checkDeceased(client,req,req.body??{}));
  res.set("Cache-Control","private, no-store").json(outcome);
}));
router.post(root,route(async(req,res)=>{
  if(!roles.includes(req.user.role_code))fail(403,"Claim creation authority required");
  const result=await transaction(async client=>{
    const {person,death,outcome}=await checkDeceased(client,req,req.body??{});
    enforceMembership(outcome);
    const {rows:[row]}=await client.query(`INSERT INTO death_claims(application_reference,requester_id,requester_role,
      claimant_name,claimant_relationship,claimant_category,deceased_user_id,death_date,normal_deadline,form_details)
      VALUES($1,$2,$3,'','','',$4,$5::date,$5::date+90,$6) RETURNING id,requester_id,status`,
      ["DC-"+crypto.randomBytes(6).toString("hex").toUpperCase(),req.user.id,req.user.role_code,person?.id??null,death,
        person?{deceased_name:person.full_name,deceased_registration:person.registration_id??""}:{}]);
    await history(client,row,"DRAFT",req.user,"DEATH_CLAIM_DRAFT");
    return {id:row.id,status:row.status};
  });
  res.status(201).json(result);
}));
router.get(root+"/:id",route(async(req,res)=>{
  const row=await record(db,req.params.id);
  access(req,row);
  const {rows:entries}=await db.query(`SELECT h.previous_status,h.new_status,h.remarks,h.created_at,u.full_name AS actor_name
    FROM death_claim_history h JOIN users u ON u.id=h.actor_id WHERE h.claim_id=$1 ORDER BY h.created_at,h.id`,[row.id]);
  res.set("Cache-Control","private, no-store").json({...view(row),applicant:await profile(db,row.requester_id),
    deceased:row.deceased_user_id?await profile(db,row.deceased_user_id):null,
    membership:await membership(db,row),documents:await files(db,row.id),required_documents:requiredFiles(row),history:entries});
}));
router.patch(root+"/:id",route(async(req,res)=>{
  const b=req.body??{};
  const saved=await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    owner(req,row);
    const details={...row.form_details};
    const death=date(b.death_date,"date of death");
    const certificate=date(b.certificate_issue_date,"certificate issue date");
    const birth=date(b.deceased_birth_date,"deceased date of birth");
    if(death&&death>row.today||certificate&&(certificate>row.today||death&&certificate<death)||birth&&(birth>row.today||death&&birth>=death))
      fail(400,"Check the birth, death and certificate dates");
    let deceased=b.deceased_user_id?id(b.deceased_user_id):null;
    if(deceased===req.user.id)fail(400,"The applicant cannot be the deceased person");
    if(deceased&&deceased!==row.deceased_user_id){
      const person=await profile(client,deceased);
      if(!person||req.user.role_code!=="ADMIN"&&person.parent_agent_id!==req.user.id)fail(403,"Select an authorized registration or enter the reported details");
    }
    if(row.deceased_user_id_verified&&deceased!==row.deceased_user_id)fail(409,"A verified deceased registration cannot be changed by the applicant");
    const account=field(b.bank_account_number,"bank account number",18);
    const ifsc=field(b.bank_ifsc,"IFSC",11)?.toUpperCase();
    if(account&&(!/^\d{6,18}$/.test(account)||account!==b.bank_account_confirmation))fail(400,"Enter a valid matching account number and confirmation");
    if(!account&&b.bank_account_confirmation)fail(400,"Enter a valid matching account number and confirmation");
    if(ifsc&&!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))fail(400,"Enter a valid IFSC code");
    for(const [key,label,max] of [["deceased_name","deceased full name",150],["deceased_registration","reported Foundation registration",80],
      ["deceased_address","deceased residential address",500],["bank_name","bank name",120],["bank_branch","bank branch",120]]){
      const value=field(b[key],label,max);
      if(value&&/\b(?:\d[ -]?){12,}\b/.test(value))fail(400,"Keep Aadhaar and bank numbers in the protected evidence fields");
      details[key]=value;
    }
    details.deceased_birth_date=birth;
    details.hospital_evidence=b.hospital_evidence===true;
    const claimant=b.claimant_category||"";
    if(claimant&&!["NOMINEE","LEGAL_HEIR","AUTHORIZED_REPRESENTATIVE"].includes(claimant))fail(400,"Choose a claimant category");
    const {rows:[updated]}=await client.query(`UPDATE death_claims SET deceased_user_id=$2,death_date=$3,
      death_place=$4,death_cause=$5,death_certificate_number=$6,death_certificate_authority=$7,certificate_issue_date=$8,
      claimant_name=$9,claimant_relationship=$10,claimant_category=$11,claimant_mobile=$12,claimant_email=$13,claimant_address=$14,
      bank_account_holder=$15,bank_account_number=coalesce($16,bank_account_number),bank_ifsc=$17,form_details=$18,
      normal_deadline=$3::date+90,is_late=coalesce((coalesce(submitted_at,now()) AT TIME ZONE 'Asia/Kolkata')::date>$3::date+90,false),
      membership_eligible=false,membership_eligible_from=NULL,review_checks='{}',
      late_exception=CASE WHEN death_date IS DISTINCT FROM $3::date THEN false ELSE late_exception END,
      updated_at=now(),version=version+1 WHERE id=$1 RETURNING id,status`,[row.id,deceased,death,
      field(b.death_place,"place of death",255),field(b.death_cause,"cause of death",500),field(b.death_certificate_number,"certificate number",100),
      field(b.death_certificate_authority,"issuing authority",255),certificate,field(b.claimant_name,"claimant name")||"",
      field(b.claimant_relationship,"claimant relationship",100)||"",claimant,field(b.claimant_mobile,"claimant mobile",30),
      field(b.claimant_email,"claimant email",254),field(b.claimant_address,"claimant address",500),
      field(b.bank_account_holder,"account holder"),account,ifsc,details]);
    return updated;
  });
  res.json(saved);
}));
router.post(root+"/:id/files",route(async(req,res)=>{
  const b=req.body??{};
  if(!categories.includes(b.category))fail(400,"Choose a document category");
  if(!["image/jpeg","image/png","application/pdf"].includes(b.mime_type)||b.category.endsWith("photograph")&&!b.mime_type.startsWith("image/"))fail(415,"Unsupported file type");
  if(typeof b.data_base64!=="string"||b.data_base64.length>6990508||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data_base64))fail(400,"Invalid file data");
  const bytes=Buffer.from(b.data_base64,"base64");
  if(!bytes.length||bytes.length>5242880)fail(413,"Files limited to 5 MB");
  if(!hasValidMediaSignature(bytes,b.mime_type))fail(415,"Invalid document content");
  const saved=await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    owner(req,row);
    const {rows:[file]}=await client.query(`INSERT INTO death_claim_documents(claim_id,category,original_name,mime_type,file_size,sha256,file_data,uploaded_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,category,mime_type,file_size`,[row.id,b.category,b.category,b.mime_type,bytes.length,
        crypto.createHash("sha256").update(bytes).digest("hex"),bytes,req.user.id]);
    return file;
  });
  res.status(201).json(saved);
}));
router.get(root+"/:id/files/:fileId",route(async(req,res)=>{
  const row=await record(db,req.params.id);
  access(req,row);
  const {rows:[file]}=await db.query("SELECT mime_type,file_data FROM death_claim_documents WHERE claim_id=$1 AND id=$2",[row.id,id(req.params.fileId)]);
  if(!file)fail(404,"Document not found");
  res.set({"Content-Type":file.mime_type,"Cache-Control":"private, no-store","Content-Disposition":"attachment","X-Content-Type-Options":"nosniff"}).send(file.file_data);
}));
router.post(root+"/:id/submit",route(async(req,res)=>{
  if(req.body?.declared!==true)fail(400,"Confirm the declaration and consent");
  const saved=await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    owner(req,row);
    complete(row,await files(client,row.id));
    enforceMembership(await membership(client,row,true));
    await requireUnused(client,row.deceased_user_id,row.id);
    const applicant=await profile(client,row.requester_id);
    const reviewer=["MEMBER","SUB_AGENT"].includes(row.requester_role)&&applicant.parent_agent_id?
      await client.query("SELECT id FROM users WHERE id=$1 AND active AND role_code='AGENT'",[applicant.parent_agent_id]):null;
    const holder=reviewer?.rows[0]?.id??null;
    const next=holder?"PENDING_AGENT_REVIEW":"PENDING_ADMIN_REVIEW";
    await client.query(`UPDATE death_claims SET status=$2,assigned_agent_id=$3,current_holder_id=$3,current_holder_role=$4,
      routing_reason=$5,is_late=(coalesce(submitted_at,now()) AT TIME ZONE 'Asia/Kolkata')::date>normal_deadline,
      submitted_at=coalesce(submitted_at,now()),updated_at=now(),version=version+1 WHERE id=$1`,
      [row.id,next,holder,holder?"AGENT":"ADMIN",holder?"PARENT_AGENT_REVIEW":"DIRECT_ADMIN"]);
    row.reviewer_id=holder;
    await history(client,row,next,req.user,"DEATH_CLAIM_SUBMITTED");
    return {id:row.id,status:next};
  });
  res.json(saved);
}));
router.post(root+"/:id/review",route(async(req,res)=>{
  admin(req);
  const b=req.body??{};
  const why=remark(b.reason);
  await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    adminCase(req,row);
    const docs=await files(client,row.id);
    complete(row,docs);
    const deceased=b.deceased_user_id?id(b.deceased_user_id):row.deceased_user_id;
    if(!deceased||deceased===row.requester_id)fail(400,"Choose the genuine deceased registration");
    if(row.deceased_user_id_verified&&deceased!==row.deceased_user_id)fail(409,"The deceased registration was already verified");
    if(!await profile(client,deceased))fail(404,"Deceased registration not found");
    await requireUnused(client,deceased,row.id);
    const review={certificate:b.certificate===true,claimant:b.claimant===true,bank:b.bank===true};
    await client.query("UPDATE death_claims SET deceased_user_id=$2,review_checks=$3,updated_at=now() WHERE id=$1",[row.id,deceased,review]);
    await history(client,row,row.status,req.user,"DEATH_CLAIM_REVIEW",why);
  });
  res.json({saved:true});
}));
router.post(root+"/:id/membership-verification",route(async(req,res)=>{
  admin(req);
  const activation=date(req.body?.activated_on,"qualifying membership activation date");
  const why=remark(req.body?.reason);
  if(req.body?.attested!==true||!activation)fail(400,"Confirm the genuine qualifying activation against the membership evidence");
  await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    adminCase(req,row);
    if(!row.deceased_user_id)fail(409,"Link the deceased registration first");
    if(activation>row.death_date)fail(400,"Qualifying activation cannot follow the date of death");
    const evidence=(await files(client,row.id)).find(file=>file.category==="Deceased Foundation membership ID");
    if(!evidence)fail(409,"Deceased membership evidence is required");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[row.deceased_user_id]);
    const {rows:[previous]}=await client.query("SELECT activated_on::text FROM yojana_membership_activation WHERE user_id=$1",[row.deceased_user_id]);
    await client.query(`INSERT INTO yojana_membership_activation(user_id,activated_on,confirmed_by) VALUES($1,$2,$3)
      ON CONFLICT(user_id) DO UPDATE SET activated_on=excluded.activated_on,confirmed_by=excluded.confirmed_by,confirmed_at=now()`,
      [row.deceased_user_id,activation,req.user.id]);
    const metadata={activated_on:activation,previous_activation:previous?.activated_on??null,reason:why,death_claim_id:row.id,evidence_id:evidence.id};
    await client.query("INSERT INTO donation_broadcast_audit(actor_id,entity_type,entity_id,action,metadata) VALUES($1,'YOJANA_MEMBERSHIP',$2,'CONFIRM',$3)",[req.user.id,row.deceased_user_id,metadata]);
    await client.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'MASTER17_CONFIRM','YOJANA_MEMBERSHIP',$2,$3)",[req.user.id,row.deceased_user_id,metadata]);
    await history(client,row,row.status,req.user,"DEATH_CLAIM_MEMBERSHIP",why);
  });
  res.json({saved:true});
}));
router.post(root+"/:id/late-exception",route(async(req,res)=>{
  admin(req);
  const why=remark(req.body?.reason);
  await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    adminCase(req,row);
    if(!row.is_late)fail(409,"This application was submitted within 90 days");
    await client.query(`UPDATE death_claims SET late_exception=$2,late_exception_reason=$3,late_exception_decided_by=$4,
      late_exception_decided_at=now(),updated_at=now() WHERE id=$1`,[row.id,req.body.grant===true,why,req.user.id]);
    await history(client,row,row.status,req.user,"DEATH_CLAIM_LATE_EXCEPTION",why);
  });
  res.json({saved:true});
}));
router.post(root+"/:id/verify-death",route(async(req,res)=>{
  admin(req);
  const why=remark(req.body?.reason);
  if(req.body?.attested!==true)fail(400,"Confirm that the death certificate and identity were independently validated");
  await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    adminCase(req,row);
    if(!row.deceased_user_id||row.deceased_user_id===req.user.id||row.deceased_user_id===row.requester_id)
      fail(409,"Select a verified deceased account distinct from the reviewer and applicant");
    if(!row.review_checks.certificate)fail(409,"Verify the death certificate first");
    const file=(await files(client,row.id)).find(item=>item.category==="Death certificate");
    if(!file)fail(409,"Death certificate evidence is required");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('death-claim-account-verification',0))");
    const {rows:[person]}=await client.query("SELECT full_name,role_code,active,is_deceased FROM users WHERE id=$1 FOR UPDATE",[row.deceased_user_id]);
    const normalize=name=>name?.trim().replace(/\s+/g," ").toLowerCase();
    if(normalize(person.full_name)!==normalize(row.form_details.deceased_name))
      fail(409,"The registered name differs from the reported deceased name. Request a correction before marking the account");
    if(person.role_code==="ADMIN"&&person.active){
      const {rows:[count]}=await client.query("SELECT count(*)::int AS remaining FROM users WHERE role_code='ADMIN' AND active AND id<>$1",[row.deceased_user_id]);
      if(!count.remaining)fail(409,"The last active Admin cannot be deactivated");
    }
    if(!person.is_deceased){
      await client.query("UPDATE users SET is_deceased=true,active=false,deceased_at=now(),deceased_by=$2,deceased_reason=$3 WHERE id=$1",[row.deceased_user_id,req.user.id,why]);
      await client.query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[row.deceased_user_id]);
      await client.query("INSERT INTO death_verification_records(user_id,verified_by,evidence_reference,reason) VALUES($1,$2,$3,$4)",[row.deceased_user_id,req.user.id,file.id,why]);
    }
    await client.query("UPDATE death_claims SET deceased_user_id_verified=true,status='UNDER_VERIFICATION',updated_at=now() WHERE id=$1",[row.id]);
    await history(client,row,"UNDER_VERIFICATION",req.user,"DEATH_CLAIM_DEATH_VERIFIED",why);
  });
  res.json({saved:true});
}));
router.post(root+"/:id/decision",route(async(req,res)=>{
  const b=req.body??{};
  const why=remark(b.reason);
  const saved=await transaction(async client=>{
    const row=await record(client,req.params.id,true);
    access(req,row);
    const isAdmin=req.user.role_code==="ADMIN";
    const isAgent=req.user.role_code==="AGENT"&&row.reviewer_id===req.user.id&&row.requester_id!==req.user.id&&row.status==="PENDING_AGENT_REVIEW";
    if(!isAdmin&&!isAgent)fail(403,"Assigned reviewer authority required");
    const adminOpen=isAdmin&&adminStages.includes(row.status);
    const decisions={CORRECTION:"CORRECTION_REQUIRED",REJECT:"REJECTED"};
    let next;
    let amount=null;
    let assessed=null;
    if(isAgent&&b.decision==="FORWARD")next="PENDING_ADMIN_REVIEW";
    else if((isAgent||adminOpen)&&Object.hasOwn(decisions,b.decision))next=decisions[b.decision];
    else if(isAdmin&&b.decision==="OVERRIDE"&&row.status==="REJECTED"){
      const {rows:[last]}=await client.query("SELECT actor_role FROM death_claim_history WHERE claim_id=$1 AND new_status='REJECTED' ORDER BY created_at DESC,id DESC LIMIT 1",[row.id]);
      if(last?.actor_role!=="AGENT")fail(409,"Only a Parent Agent rejection can be overridden here");
      await requireUnused(client,row.deceased_user_id,row.id);
      next="PENDING_ADMIN_REVIEW";
    }else if(adminOpen&&b.decision==="APPROVE"){
      if(typeof b.amount!=="string"||!/^\d{1,14}(\.\d{1,2})?$/.test(b.amount)||Number(b.amount)<=0)fail(400,"Enter a positive assistance amount");
      if(!row.deceased_user_id_verified)fail(409,"Verify the deceased identity and account first");
      assessed=await membership(client,row,true);
      if(!assessed.activated_on)fail(409,"Genuine qualifying membership activation must be verified first");
      if(!assessed.eligible)fail(409,"Nine calendar months of verified membership were incomplete on the date of death");
      if(!["certificate","claimant","bank"].every(check=>row.review_checks[check]===true))fail(409,"Verify the certificate, claimant and bank details first");
      if(row.is_late&&!row.late_exception)fail(409,"A late application exception is required");
      complete(row,await files(client,row.id));
      await requireUnused(client,row.deceased_user_id,row.id);
      next="APPROVED";amount=b.amount;
    }
    if(!next)fail(409,"This decision is unavailable at the current review stage");
    await client.query(`UPDATE death_claims SET status=$2,current_holder_id=NULL,current_holder_role=$3,
      approved_amount=coalesce($4,approved_amount),approving_admin_id=CASE WHEN $2='APPROVED' THEN $5 ELSE approving_admin_id END,
      approval_remarks=CASE WHEN $2 IN ('APPROVED','REJECTED') THEN $6 ELSE approval_remarks END,
      approved_at=CASE WHEN $2='APPROVED' THEN now() ELSE approved_at END,
      membership_eligible=coalesce($7,membership_eligible),membership_eligible_from=coalesce($8,membership_eligible_from),
      version=version+1,updated_at=now() WHERE id=$1`,[row.id,next,next==="PENDING_ADMIN_REVIEW"?"ADMIN":null,amount,req.user.id,why,assessed?.eligible??null,assessed?.eligible_from??null]);
    await history(client,row,next,req.user,"DEATH_CLAIM_"+next,why);
    return {id:row.id,status:next};
  });
  res.json(saved);
}));
export default router;
