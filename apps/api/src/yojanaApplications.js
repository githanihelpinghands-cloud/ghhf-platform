import {createHash} from "node:crypto";
import {hasValidMediaSignature} from "./workspaces.js";
import {confirmedRule,calendarMonths,eligibleOn,marriageAgeEligible,canSubmit} from "./yojanaRules.js";
import {availability,benefitAmount} from "./yojanaAvailability.js";

export function registerYojanaApplications(router,{route,problem,admin,uuid,transaction,audit,requiredText},db){
  const base="/yojana/applications";
  const date=value=>{
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||
       new Date(value).toISOString().slice(0,10)!==value)problem(400,"Enter a valid date");
    return value;
  };
  const id=value=>{if(!uuid.test(String(value)))problem(400,"Invalid record identifier");return value;};
  const access=(row,user)=>contributor(row,user)||(row.status!=="DRAFT"&&(user.role_code==="ADMIN"||row.reviewer_in_network&&row.submitted_on&&row.assigned_agent_id===user.id));
  const contributor=(row,user)=>[row.applicant_id,row.submitted_by].includes(user.id);
  const reviews=(row,user)=>user.role_code==="ADMIN"&&!contributor(row,user);
  const publicColumns="a.id,a.scheme_id,a.configuration_version,a.status,a.applicant_id,a.submitted_by,a.submitted_role,a.assigned_agent_id,a.parent_agent_id,a.submitted_on,a.created_at";
  const lockEntitlement=(client,scheme,beneficiary)=>client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["yojana:"+scheme+":"+beneficiary.toLowerCase()]);

  async function record(client,req){
    const {rows:[row]}=await client.query(`SELECT a.*,s.scheme_key,s.status AS scheme_status,s.starts_on::text,s.ends_on::text,
      s.eligibility_config,s.authorized_amount,s.title AS scheme_title,u.full_name AS applicant_name,
      coalesce(p.beneficiary_name,a.beneficiary_proposal->>'name') AS beneficiary_name,
      coalesce(p.birth_date::text,a.beneficiary_proposal->>'birth_date') AS birth_date,
      m.activated_on::text AS verified_activation,a.activated_on::text,a.planned_marriage::text,a.groom_birth_date::text,
      a.submitted_on::text,a.marriage_on::text,(now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today
      ,EXISTS(SELECT FROM member_profiles mp JOIN agent_profiles ap ON ap.user_id=mp.registered_via_agent_id
        WHERE mp.user_id=a.applicant_id AND $2 IN (mp.registered_via_agent_id,ap.parent_agent_id))
      OR EXISTS(SELECT FROM agent_profiles ap JOIN users u ON u.id=ap.user_id
        WHERE ap.user_id=a.applicant_id AND u.role_code='SUB_AGENT' AND ap.parent_agent_id=$2) AS reviewer_in_network
      FROM yojana_applications a JOIN yojana_schemes s ON s.id=a.scheme_id
      JOIN users u ON u.id=a.applicant_id LEFT JOIN yojana_verified_people p ON p.id=a.beneficiary_id
      LEFT JOIN yojana_membership_activation m ON m.user_id=a.applicant_id WHERE a.id=$1 FOR UPDATE OF a`,[id(req.params.id),req.user.id]);
    if(!row||!access(row,req.user))problem(404,"Application not found");
    return row;
  }
  async function log(client,req,row,action,reason){
    await audit(client,req.user.id,"YOJANA_APPLICATION",row.id,action,{reason,applicant_id:row.applicant_id,
      submitter_id:row.submitted_by,assigned_agent_id:row.assigned_agent_id});
  }
  function caseRules(row,optional=false){
    const baseRule=confirmedRule(row.scheme_key);
    const extra=row.supplemental_snapshot?.enabled?row.supplemental_snapshot.documents:[];
    return {...baseRule,initial:[...baseRule.initial,...extra.filter(item=>optional||item.mandatory).map(item=>item.key)],
      labels:Object.fromEntries(extra.map(item=>[item.key,item.name]))};
  }
  function eligibilityIssue(row){
    const activation=row.status==="APPROVED"?row.activated_on:row.verified_activation;
    if(!activation||!row.beneficiary_id)return null;
    const today=row.submitted_on??row.today;
    const reason=eligibleOn(row.scheme_key,{activation,birth:row.birth_date,groomBirth:row.groom_birth_date,marriage:row.planned_marriage,today});
    const months=row.supplemental_snapshot?.enabled?row.supplemental_snapshot.membership_months:0;
    return reason||(months&&calendarMonths(activation,months)>today?"The supplemental membership waiting period is incomplete":null);
  }
  async function requireVerifiedEligibility(client,row){
    const user=await client.query("SELECT 1 FROM users WHERE id=$1 AND active FOR SHARE",[row.applicant_id]);
    const {rows:[membership]}=await client.query("SELECT activated_on::text FROM yojana_membership_activation WHERE user_id=$1 FOR SHARE",[row.applicant_id]);
    if(!user.rowCount||!membership)problem(409,"Verify the applicant’s qualifying membership activation first");
    if(!row.beneficiary_id)problem(409,"Verify and attach the beneficiary’s Foundation identity first");
    const relationship=await client.query("SELECT 1 FROM yojana_verified_relationships WHERE beneficiary_id=$1 AND applicant_id=$2 AND relationship=$3 FOR SHARE",[row.beneficiary_id,row.applicant_id,row.relationship]);
    if(!relationship.rowCount)problem(409,"The verified beneficiary relationship is unavailable");
    row.verified_activation=membership.activated_on;
    const issue=eligibilityIssue(row);
    if(issue)problem(409,issue);
  }
  async function documents(client,application){
    const {rows}=await client.query(`SELECT DISTINCT ON(requirement) id,requirement,mime_type,verified_by,created_at
      FROM yojana_application_documents WHERE application_id=$1 AND removed_at IS NULL ORDER BY requirement,created_at DESC,id DESC`,[application]);
    return rows;
  }
  function complete(required,files,verified){
    if(required.some(key=>!files.some(file=>file.requirement===key&&(!verified||file.verified_by)))) {
      problem(409,verified?"Each required document must be independently verified":"One or more required document categories are missing");
    }
  }

  async function applicantProfile(client, applicant){
    const {rows:[profile]}=await client.query(`SELECT u.id,u.full_name,u.email,u.role_code,u.created_at AS registered_at,
      coalesce(m.membership_number,a.agent_number,e.employee_number) AS registration_id,
      coalesce(m.phone,a.phone,e.phone) AS phone,coalesce(m.address,a.address,e.address) AS address,
      activation.activated_on::text,parent.full_name AS parent_agent,pa.agent_number AS parent_registration_id
      FROM users u LEFT JOIN member_profiles m ON m.user_id=u.id LEFT JOIN agent_profiles a ON a.user_id=u.id
      LEFT JOIN employee_profiles e ON e.user_id=u.id LEFT JOIN agent_profiles registrar ON registrar.user_id=m.registered_via_agent_id
      LEFT JOIN yojana_membership_activation activation ON activation.user_id=u.id
      LEFT JOIN users parent ON parent.id=coalesce(a.parent_agent_id,registrar.parent_agent_id,m.registered_via_agent_id)
      LEFT JOIN agent_profiles pa ON pa.user_id=parent.id WHERE u.id=$1 AND u.active`,[applicant]);
    return profile;
  }

  router.get("/yojana/application-intake/:key",route(async(req,res)=>{
    const key=req.params.key;
    const rule=confirmedRule(key);
    if(!rule)problem(404,"Scheme not found");
    const {rows:[scheme]}=await db.query("SELECT id,supplemental_policy FROM yojana_schemes WHERE scheme_key=$1",[key]);
    if(!scheme)problem(404,"Scheme not configured");
    const applicant=await applicantProfile(db,req.user.id);
    if(!applicant)problem(403,"An active registered applicant is required");
    const {rows:beneficiaries}=await db.query(`SELECT p.id,p.foundation_reference,p.beneficiary_name,p.birth_date::text,r.relationship,
      extract(year FROM age((now() AT TIME ZONE 'Asia/Kolkata')::date,p.birth_date))::int AS age,
      active.id AS draft_id,active.status AS current_status,
      EXISTS(SELECT FROM yojana_applications a WHERE a.scheme_id=$2 AND a.beneficiary_id=p.id AND a.status='APPROVED') AS lifetime_received
      FROM yojana_verified_relationships r JOIN yojana_verified_people p ON p.id=r.beneficiary_id
      LEFT JOIN yojana_applications active ON active.beneficiary_id=p.id AND active.scheme_id=$2
        AND active.applicant_id=$1 AND active.status IN ('DRAFT','CORRECTION_REQUIRED')
      WHERE r.applicant_id=$1 ORDER BY p.beneficiary_name,p.id`,[applicant.id,scheme.id]);
    const supplemental=scheme.supplemental_policy?.enabled?scheme.supplemental_policy.documents:[];
    const {rows:[pending]}=await db.query(`SELECT id AS draft_id,beneficiary_proposal FROM yojana_applications
      WHERE applicant_id=$1 AND scheme_id=$2 AND beneficiary_id IS NULL AND status IN ('DRAFT','CORRECTION_REQUIRED')`,[applicant.id,scheme.id]);
    res.set("Cache-Control","private, no-store").json({applicant,beneficiaries,pending,rule,supplemental});
  }));

  router.post(base+"/:id/membership-verification",route(async(req,res)=>{
    admin(req);
    const activation=date(req.body?.activated_on);
    const remark=formText(req.body?.remark,"verification remarks",1000);
    if(!remark||req.body?.attested!==true)problem(400,"Attest to the evidence and enter mandatory audit remarks");
    const evidence=id(req.body?.evidence_id);
    const saved=await transaction(async client=>{
      const row=await record(client,req);
      if(!reviews(row,req.user)||!row.submitted_on||!["PENDING_AGENT","PENDING_ADMIN","CORRECTION_REQUIRED","AWAITING_MARRIAGE","PENDING_FINAL_VERIFICATION","VERIFIED"].includes(row.status))
        problem(403,"Independent Admin application review required");
      if(!(await documents(client,row.id)).some(file=>file.id===evidence&&file.requirement==="membership_id"))
        problem(400,"Select the current Foundation membership evidence from this application");
      const user=row.applicant_id;
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[user]);
      const {rows:[previous]}=await client.query("SELECT activated_on::text FROM yojana_membership_activation WHERE user_id=$1",[user]);
      const result=await client.query(`INSERT INTO yojana_membership_activation(user_id,activated_on,confirmed_by)
        SELECT id,$2::date,$3 FROM users WHERE id=$1 AND active AND $2::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date
        ON CONFLICT(user_id) DO UPDATE SET activated_on=EXCLUDED.activated_on,confirmed_by=EXCLUDED.confirmed_by,confirmed_at=now()`,
        [user,activation,req.user.id]);
      if(!result.rowCount)problem(400,"Confirm an active user and an activation date in the past or today");
      await audit(client,req.user.id,"YOJANA_MEMBERSHIP",user,"CONFIRM",{previous_activation:previous?.activated_on??null,activated_on:activation,application_id:row.id,evidence_id:evidence,reason:remark});
      return {user_id:user,activated_on:activation};
    });
    res.json(saved);
  }));
  router.post("/yojana/admin/membership-activation",route(async(req,res)=>{
    admin(req);
    problem(409,"Confirm membership from the submitted Yojana application with supporting evidence and audit remarks");
  }));
  router.post("/yojana/admin/beneficiary-identity",route(async(req,res)=>{
    admin(req);
    const input=req.body??{};
    const reference=id(input.foundation_reference);
    const applicant=id(input.applicant_id);
    const linking=input.mode==="LINK";
    if(input.mode!==undefined&&!["LINK","REGISTER"].includes(input.mode))problem(400,"Choose an identity workflow");
    const name=linking?null:requiredText(input.beneficiary_name,"beneficiary name",150);
    const birth=linking?null:date(input.birth_date);
    if(name&&/\b(?:\d[ -]?){9,}\b/.test(name))problem(400,"Keep identity numbers out of the beneficiary name");
    if(!["PARENT","LEGAL_GUARDIAN"].includes(input.relationship)||input.attested!==true)problem(400,"Verify identity and parent or guardian relationship");
    const result=await transaction(async client=>{
      if(!linking){
        if(input.mode==="REGISTER"&&input.registry_confirmed!==true)problem(400,"Confirm the canonical reference in the Foundation registry");
        await client.query(`INSERT INTO yojana_verified_people(foundation_reference,beneficiary_name,birth_date,verified_by)
          VALUES($1,$2,$3,$4) ON CONFLICT(foundation_reference) DO NOTHING`,[reference,name,birth,req.user.id]);
      }
      const {rows:[person]}=await client.query(`SELECT id FROM yojana_verified_people
        WHERE foundation_reference=$1 AND ($2::boolean OR (beneficiary_name=$3 AND birth_date=$4::date)) FOR SHARE`,
        [reference,linking,name,birth]);
      if(!person)problem(linking?404:409,linking?"Verified Foundation reference not found":"Identity does not match the verified Foundation record");
      await client.query(`INSERT INTO yojana_verified_relationships(beneficiary_id,applicant_id,relationship,verified_by)
        VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[person.id,applicant,input.relationship,req.user.id]);
      await audit(client,req.user.id,"YOJANA_IDENTITY",person.id,"ATTEST",{applicant_id:applicant});
      return person;
    });
    res.status(201).json(result);
  }));
  router.get("/yojana/schemes/:key/public-details",route(async(req,res)=>{
    if(!confirmedRule(req.params.key))problem(404,"Scheme not found");
    const {rows:[scheme]}=await db.query(`SELECT id,description,status,starts_on::text,ends_on::text,
      (${availability()})='OPEN' AS applications_open,${availability()} AS availability,
      ${benefitAmount()} AS benefit_amount,
      eligibility_config#>>'{admin_policy,instructions}' AS instructions
      FROM yojana_schemes WHERE scheme_key=$1`,[req.params.key]);
    res.json({scheme:scheme??null});
  }));
  router.get(base,route(async(req,res)=>{
    const queue=req.query.scope==="network";
    if(queue&&!["ADMIN","AGENT"].includes(req.user.role_code))problem(403,"Agent network review access required");
    const page=Number(req.query.page??1);
    if(!Number.isInteger(page)||page<1||page>10000)problem(400,"Invalid page");
    const query=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
    const {rows:[result]}=await db.query(`WITH authorized AS (
      SELECT ${publicColumns},s.title,u.full_name AS applicant_name,u.role_code AS applicant_role
      FROM yojana_applications a JOIN yojana_schemes s ON s.id=a.scheme_id JOIN users u ON u.id=a.applicant_id
      WHERE (NOT $3 AND $1 IN (a.applicant_id,a.submitted_by)) OR
        (a.submitted_on IS NOT NULL AND a.status<>'DRAFT' AND
          (($2 AND ($3=false OR a.assigned_agent_id IS NOT NULL)) OR ($3 AND a.assigned_agent_id=$1 AND (
            EXISTS(SELECT FROM member_profiles mp JOIN agent_profiles ap ON ap.user_id=mp.registered_via_agent_id
              WHERE mp.user_id=a.applicant_id AND $1 IN (mp.registered_via_agent_id,ap.parent_agent_id))
            OR EXISTS(SELECT FROM agent_profiles ap WHERE ap.user_id=a.applicant_id AND u.role_code='SUB_AGENT' AND ap.parent_agent_id=$1)))))
    ), filtered AS (SELECT * FROM authorized WHERE ($4::uuid IS NULL OR scheme_id=$4)
      AND ($5='' OR status=$5) AND ($6='' OR applicant_role=$6)
      AND ($7='%%' OR applicant_name ILIKE $7 OR title ILIKE $7 OR id::text ILIKE $7))
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT json_agg(f ORDER BY f.created_at DESC,f.id) FROM
        (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 20 OFFSET $8) f),'[]') AS rows,
      COALESCE((SELECT json_object_agg(status,n) FROM (SELECT status,count(*)::int AS n FROM authorized GROUP BY status) counts),'{}') AS counts`,
      [req.user.id,req.user.role_code==="ADMIN",queue,req.query.scheme?id(req.query.scheme):null,
        typeof req.query.status==="string"?req.query.status:"",typeof req.query.role==="string"?req.query.role:"",
        "%"+query+"%",(page-1)*20]);
    res.json(result);
  }));
  router.post(base,route(async(req,res)=>{
    const body=req.body??{};
    const beneficiary=body.beneficiary_id?id(body.beneficiary_id):null;
    const proposal=!beneficiary&&body.detailed_form===true?{
      name:formText(body.beneficiary_proposal?.name,"beneficiary name",150),
      birth_date:date(body.beneficiary_proposal?.birth_date),
      relationship:body.beneficiary_proposal?.relationship
    }:null;
    if(!beneficiary&&(!proposal?.name||!["PARENT","LEGAL_GUARDIAN"].includes(proposal.relationship)))
      problem(400,"Enter the beneficiary name, birth date and relationship");
    const row=await transaction(async client=>{
      const {rows:[scheme]}=await client.query(`SELECT *,${benefitAmount()} AS effective_amount FROM yojana_schemes
        WHERE id=$1 AND (${availability()})='OPEN' FOR SHARE`,[id(body.scheme_id)]);
      const amount=scheme?.effective_amount;
      if(!scheme||!scheme.eligibility_config.business_rules_version||!confirmedRule(scheme.scheme_key))problem(409,"Applications require an active scheme with approved eligibility configuration");
      const {rows:[person]}=await client.query(`SELECT u.id,u.role_code,m.activated_on,p.registered_via_agent_id AS registrar,
        coalesce(ap.parent_agent_id,own.parent_agent_id) AS parent,r.relationship
        FROM users u LEFT JOIN yojana_verified_relationships r ON r.applicant_id=u.id AND r.beneficiary_id=$2
        LEFT JOIN yojana_membership_activation m ON m.user_id=u.id LEFT JOIN member_profiles p ON p.user_id=u.id
        LEFT JOIN agent_profiles ap ON ap.user_id=p.registered_via_agent_id
        LEFT JOIN agent_profiles own ON own.user_id=u.id WHERE u.id=$1 AND u.active`,[id(body.applicant_id),beneficiary]);
      if(!person||beneficiary&&!person.relationship)problem(404,"Verified applicant and beneficiary relationship not found");
      const {rows:[permission]}=await client.query("SELECT EXISTS(SELECT FROM user_permissions WHERE user_id=$1 AND permission_code='yojana.application.assist') AS allowed",[req.user.id]);
      if(!canSubmit(req.user.role_code,req.user.id,person,person,permission.allowed))problem(403,"Application submission authority required");
      if(beneficiary)await lockEntitlement(client,scheme.id,beneficiary);
      const direct=["ADMIN","SUB_ADMIN","EMPLOYEE"].includes(req.user.role_code);
      const reviewer=direct||!["MEMBER","SUB_AGENT"].includes(person.role_code)?null:person.parent??person.registrar;
      const {rows:[assigned]}=await client.query("SELECT id FROM users WHERE id=$1 AND role_code='AGENT' AND active",[reviewer===req.user.id?null:reviewer]);
      const approved=await client.query("SELECT 1 FROM yojana_applications WHERE scheme_id=$1 AND beneficiary_id=$2 AND status='APPROVED'",[scheme.id,beneficiary]);
      if(approved.rowCount)problem(409,"The beneficiary already received this lifetime entitlement");
      const {rows:[previous]}=await client.query("SELECT id FROM yojana_applications WHERE scheme_id=$1 AND beneficiary_id=$2 AND applicant_id=$3 AND status='REJECTED' ORDER BY created_at DESC,id DESC LIMIT 1",[scheme.id,beneficiary,person.id]);
      const planned=scheme.scheme_key==="SHAADI"?date(body.planned_marriage):null;
      const groom=scheme.scheme_key==="SHAADI"?date(body.groom_birth_date):null;
      const version=createHash("sha256").update(JSON.stringify(scheme.eligibility_config)).digest("hex");
      const {rows:[saved]}=await client.query(`INSERT INTO yojana_applications(scheme_id,configuration_version,applicant_id,
        beneficiary_id,relationship,submitted_by,submitted_role,assigned_agent_id,parent_agent_id,activated_on,planned_marriage,groom_birth_date,benefit_amount,previous_application_id,supplemental_snapshot,form_details,beneficiary_proposal)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
        ON CONFLICT DO NOTHING RETURNING id,status`,
        [scheme.id,version,person.id,beneficiary,person.relationship??proposal.relationship,req.user.id,req.user.role_code,
          assigned?.id??null,person.parent,person.activated_on,planned,groom,Number(amount)>0?amount:null,previous?.id??null,scheme.supplemental_policy,
          body.detailed_form===true?{}:null,proposal]);
      if(!saved)problem(409,"An active application already exists for this beneficiary and scheme");
      await log(client,req,saved,"DRAFT");
      return saved;
    });
    res.status(201).json(row);
  }));
  router.get(base+"/:id",route(async(req,res)=>{
    const data=await transaction(async client=>{
      const row=await record(client,req);
      const activation=row.status==="APPROVED"?row.activated_on:row.verified_activation;
      const {rows:history}=await client.query(`SELECT action,created_at,metadata->>'reason' AS reason FROM donation_broadcast_audit
        WHERE entity_type='YOJANA_APPLICATION' AND entity_id::text=$1 ORDER BY id`,[row.id]);
      const {rows:[payment]}=await client.query("SELECT approved_amount,status FROM yojana_disbursements WHERE application_id=$1",[row.id]);
      return {id:row.id,status:row.status,payment,scheme_title:row.scheme_title,applicant_name:row.applicant_name,
        membership_pending:!activation,identity_pending:!row.beneficiary_id,beneficiary_proposal:row.beneficiary_proposal,
        eligibility_issue:eligibilityIssue(row),applicant_id:row.applicant_id,scheme_id:row.scheme_id,
        reapplication:contributor(row,req.user)&&row.status==="REJECTED"&&row.beneficiary_id?{beneficiary_id:row.beneficiary_id,groom_birth_date:row.groom_birth_date}:null,previous_application_id:row.previous_application_id,can_contribute:contributor(row,req.user),
        can_review_agent:req.user.role_code==="AGENT"&&row.assigned_agent_id===req.user.id&&!contributor(row,req.user),
        can_review_admin:reviews(row,req.user),beneficiary_name:row.beneficiary_name,relationship:row.relationship,
        birth_date:row.birth_date,groom_birth_date:row.groom_birth_date,planned_marriage:row.planned_marriage,
        form_details:row.form_details, supplemental_documents:row.supplemental_snapshot?.enabled?row.supplemental_snapshot.documents:[],
        bank_summary:row.private_bank_details?maskedBank(row.private_bank_details):null,
        marriage_on:row.marriage_on,activated_on:activation,submitted_on:row.submitted_on,requirements:caseRules(row,true),mandatory_requirements:caseRules(row),documents:await documents(client,row.id),history};
    });
    res.set("Cache-Control","private, no-store").json(data);
  }));
  router.get(base+"/:id/membership-verification",route(async(req,res)=>{
    admin(req);
    const data=await transaction(async client=>{
      const row=await record(client,req);
      if(!reviews(row,req.user)||!row.submitted_on)problem(403,"Independent Admin application review required");
      const applicant=await applicantProfile(client,row.applicant_id);
      const {rows:[registration]}=await client.query("SELECT membership_number,created_at FROM member_profiles WHERE user_id=$1",[row.applicant_id]);
      const {rows:[membership]}=await client.query(`SELECT m.activated_on::text,m.confirmed_at,u.full_name AS confirmed_by
        FROM yojana_membership_activation m JOIN users u ON u.id=m.confirmed_by WHERE m.user_id=$1`,[row.applicant_id]);
      const {rows:history}=await client.query(`SELECT a.created_at,a.metadata->>'activated_on' AS activated_on,
        a.metadata->>'reason' AS remarks,a.metadata->>'application_id' AS application_id,
        a.metadata->>'evidence_id' AS evidence_id,u.full_name AS confirmed_by
        FROM donation_broadcast_audit a LEFT JOIN users u ON u.id=a.actor_id
        WHERE a.entity_type='YOJANA_MEMBERSHIP' AND a.entity_id=$1 AND a.action='CONFIRM' ORDER BY a.id DESC LIMIT 50`,[row.applicant_id]);
      const evidence=(await documents(client,row.id)).find(file=>file.requirement==="membership_id");
      return {applicant,registration,membership,history,evidence};
    });
    res.set("Cache-Control","private, no-store").json(data);
  }));
  router.post(base+"/:id/beneficiary-verification",route(async(req,res)=>{
    admin(req);
    const reference=id(req.body?.foundation_reference);
    const remark=formText(req.body?.remark,"verification remarks",1000);
    if(!remark||req.body?.attested!==true)problem(400,"Attest to beneficiary identity and enter audit remarks");
    const saved=await transaction(async client=>{
      const row=await record(client,req);
      if(!reviews(row,req.user)||!row.submitted_on||!["PENDING_AGENT","PENDING_ADMIN","CORRECTION_REQUIRED"].includes(row.status)||row.beneficiary_id)
        problem(403,"Independent Admin pending identity review required");
      const {rows:[person]}=await client.query(`SELECT p.id,p.beneficiary_name,p.birth_date::text,r.relationship
        FROM yojana_verified_people p JOIN yojana_verified_relationships r ON r.beneficiary_id=p.id
        WHERE p.foundation_reference=$1 AND r.applicant_id=$2 FOR SHARE OF p,r`,[reference,row.applicant_id]);
      if(!person)problem(409,"Verify the genuine Foundation identity and link it to the applicant before attaching it");
      const normalizeName=value=>value.trim().replace(/\s+/g," ").toLowerCase();
      if(person.birth_date!==row.birth_date||person.relationship!==row.relationship||normalizeName(person.beneficiary_name)!==normalizeName(row.beneficiary_name))
        problem(409,"The verified name, birth date or relationship differs from the application. Request a correction first");
      await lockEntitlement(client,row.scheme_id,person.id);
      const conflict=await client.query(`SELECT 1 FROM yojana_applications WHERE scheme_id=$1 AND beneficiary_id=$2
        AND status NOT IN ('REJECTED','CANCELLED')`,[row.scheme_id,person.id]);
      if(conflict.rowCount)problem(409,"An active or approved application already exists for this beneficiary in this scheme");
      await client.query("UPDATE yojana_applications SET beneficiary_id=$2 WHERE id=$1",[row.id,person.id]);
      await log(client,req,row,"ATTACH_VERIFIED_BENEFICIARY",remark);
      return {id:row.id};
    });
    res.json(saved);
  }));
  router.get(base+"/:id/applicant-profile",route(async(req,res)=>{
    const data=await transaction(async client=>{
      const row=await record(client,req);
      const {rows:[profile]}=await client.query(`SELECT u.full_name,u.email,u.role_code,coalesce(m.membership_number,a.agent_number) AS registration_id,
          coalesce(m.phone,a.phone) AS phone,parent.full_name AS parent_agent,
          EXISTS(SELECT FROM member_kyc_documents d WHERE d.user_id=u.id AND d.document_type='PHOTOGRAPH'
            AND d.status='APPROVED' AND is_collection_image(d.mime_type,d.file_data)) AS has_photo
        FROM users u LEFT JOIN member_profiles m ON m.user_id=u.id LEFT JOIN agent_profiles a ON a.user_id=u.id
        LEFT JOIN users parent ON parent.id=$2 WHERE u.id=$1`,[row.applicant_id,row.parent_agent_id??row.assigned_agent_id]);
      const {rows:cases}=await client.query(`SELECT a.id,a.status,a.submitted_on,s.title FROM yojana_applications a
        JOIN yojana_schemes s ON s.id=a.scheme_id WHERE a.applicant_id=$1 AND
        ($2 OR $3 IN (a.applicant_id,a.submitted_by) OR (a.assigned_agent_id=$3 AND a.status<>'DRAFT' AND a.submitted_on IS NOT NULL))
        ORDER BY a.created_at DESC LIMIT 50`,[row.applicant_id,req.user.role_code==="ADMIN",req.user.id]);
      return {profile,cases};
    });
    res.set("Cache-Control","private, no-store").json(data);
  }));
  router.get(base+"/:id/applicant-photo",route(async(req,res)=>{
    const file=await transaction(async client=>{
      const row=await record(client,req);
      const {rows:[photo]}=await client.query(`SELECT mime_type,file_data FROM member_kyc_documents WHERE user_id=$1 AND document_type='PHOTOGRAPH'
        AND status='APPROVED' AND is_collection_image(mime_type,file_data) ORDER BY created_at DESC LIMIT 1`,[row.applicant_id]);
      if(!photo)problem(404,"Verified photograph unavailable");
      await log(client,req,row,"VIEW_APPLICANT_PHOTO");
      return photo;
    });
    res.set({"Content-Type":file.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}).send(file.file_data);
  }));
  function maskedBank(bank){
    return {holder:bank.holder,bank:bank.bank,branch:bank.branch,ifsc:bank.ifsc,last_four:bank.account.slice(-4)};
  }
  function formText(value,label,limit){
    if(value==null||value==="")return "";
    const result=requiredText(value,label,limit);
    if(/\b(?:\d[ -]?){9,}\b/.test(result))problem(400,"Keep identity and account numbers out of "+label);
    return result;
  }
  router.post(base+"/:id/form-details",route(async(req,res)=>{
    const body=req.body??{};
    const result=await transaction(async client=>{
      const row=await record(client,req);
      if(!contributor(row,req.user)||!["DRAFT","CORRECTION_REQUIRED"].includes(row.status)||row.marriage_on)
        problem(403,"This application is unavailable for initial editing");
      if(body.bank_details){
        const input=body.bank_details;
        if(typeof input.account!=="string"||!/^\d{6,18}$/.test(input.account)||input.account!==input.confirmation)
          problem(400,"Enter a valid matching bank account number and confirmation");
        if(typeof input.ifsc!=="string"||!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(input.ifsc))problem(400,"Enter a valid IFSC code");
        const bank={account:input.account,ifsc:input.ifsc,holder:formText(input.holder,"account holder",150),
          bank:formText(input.bank,"bank name",120),branch:formText(input.branch,"branch name",120)};
        if(!bank.holder||!bank.bank||!bank.branch)problem(400,"Account holder, bank and branch are required");
        await client.query("UPDATE yojana_applications SET private_bank_details=$2 WHERE id=$1",[row.id,bank]);
      }else{
        const shaadi=row.scheme_key==="SHAADI";
        const details=shaadi?{groom_name:formText(body.groom_name,"groom name",150),venue:formText(body.venue,"marriage venue",250)}:
          {education:formText(body.education,"education information",250)};
        if(shaadi&&!details.groom_name)problem(400,"Groom name is required");
        const reported=!row.beneficiary_id&&body.beneficiary_proposal?{
          name:formText(body.beneficiary_proposal.name,"beneficiary name",150),
          birth_date:date(body.beneficiary_proposal.birth_date),
          relationship:body.beneficiary_proposal.relationship
        }:null;
        if(reported&&(!reported.name||!["PARENT","LEGAL_GUARDIAN"].includes(reported.relationship)))problem(400,"Enter the beneficiary name and relationship");
        await client.query(`UPDATE yojana_applications SET form_details=$2,planned_marriage=$3,groom_birth_date=$4,
          beneficiary_proposal=coalesce($5,beneficiary_proposal),relationship=coalesce($6,relationship) WHERE id=$1`,
          [row.id,details,shaadi?date(body.planned_marriage):null,shaadi?date(body.groom_birth_date):null,reported,reported?.relationship??null]);
      }
      await log(client,req,row,body.bank_details?"SAVE_BANK_DETAILS":"SAVE_FORM_DETAILS");
      return {id:row.id};
    });
    res.json(result);
  }));
  router.post(base+"/:id/documents",route(async(req,res)=>{
    const body=req.body??{};
    if(typeof body.data_base64!=="string"||body.data_base64.length>6990508||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data_base64))problem(400,"Invalid evidence data");
    const bytes=Buffer.from(body.data_base64,"base64");
    if(bytes.length>5242880||!["application/pdf","image/png","image/jpeg","image/webp"].includes(body.mime_type)||
       !hasValidMediaSignature(bytes,body.mime_type))problem(415,"Invalid document type or content");
    const result=await transaction(async client=>{
      const row=await record(client,req);
      if(!contributor(row,req.user))problem(403,"Only the applicant or submitter can supply evidence");
      const rule=caseRules(row,true);
      const open=row.status==="AWAITING_MARRIAGE"||row.status==="CORRECTION_REQUIRED"&&row.marriage_on?rule.post:["DRAFT","CORRECTION_REQUIRED"].includes(row.status)?rule.initial:[];
      if(!open.includes(body.requirement))problem(409,"That document requirement is unavailable in this stage");
      const extra=row.supplemental_snapshot?.documents?.find(item=>item.key===body.requirement);
      if(extra&&extra.mime!==body.mime_type)problem(415,"File type does not match this document requirement");
      if(body.requirement.endsWith("photo")&&!body.mime_type.startsWith("image/"))problem(415,"A photograph must be an image");
      const {rows:[file]}=await client.query(`INSERT INTO yojana_application_documents(application_id,requirement,mime_type,file_data,file_digest,uploaded_by)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(application_id,file_digest) DO UPDATE
        SET removed_at=NULL,created_at=now(),verified_by=NULL,uploaded_by=EXCLUDED.uploaded_by
        WHERE yojana_application_documents.removed_at IS NOT NULL AND yojana_application_documents.requirement=EXCLUDED.requirement
        RETURNING id,requirement`,
        [row.id,body.requirement,body.mime_type,bytes,createHash("sha256").update(bytes).digest("hex"),req.user.id]);
      if(!file)problem(409,"The same file cannot satisfy multiple requirements or revisions");
      await log(client,req,row,"UPLOAD");
      return file;
    });
    res.status(201).json(result);
  }));
  router.delete(base+"/:id/documents/:file",route(async(req,res)=>{
    await transaction(async client=>{
      const row=await record(client,req);
      if(!contributor(row,req.user)||row.status!=="DRAFT")problem(403,"Only private draft documents can be removed");
      const file=(await documents(client,row.id)).find(item=>item.id===id(req.params.file));
      if(!file)problem(404,"Current document not found");
      await client.query(`UPDATE yojana_application_documents SET removed_at=now()
        WHERE application_id=$1 AND requirement=$2 AND removed_at IS NULL`,[row.id,file.requirement]);
      await log(client,req,row,"REMOVE_DRAFT_DOCUMENT");
    });
    res.json({removed:true});
  }));
  router.get(base+"/:id/documents/:file",route(async(req,res)=>{
    const file=await transaction(async client=>{
      const row=await record(client,req);
      const {rows:[saved]}=await client.query("SELECT mime_type,file_data FROM yojana_application_documents WHERE id=$1 AND application_id=$2 AND removed_at IS NULL",[id(req.params.file),row.id]);
      if(!saved)problem(404,"Evidence not found");
      await log(client,req,row,"DOWNLOAD");
      return saved;
    });
    res.set({"Content-Type":file.mime_type,"Content-Disposition":"attachment","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}).send(file.file_data);
  }));
  router.post(base+"/:id/documents/:file/verify",route(async(req,res)=>{
    admin(req);
    const result=await transaction(async client=>{
      const row=await record(client,req);
      if(!reviews(row,req.user)||!["PENDING_ADMIN","PENDING_FINAL_VERIFICATION"].includes(row.status))problem(403,"Independent Admin verification required");
      if(req.body?.attested!==true)problem(400,"Confirm the evidence matches the named requirement and verified beneficiary");
      const file=(await documents(client,row.id)).find(item=>item.id===id(req.params.file));
      if(!file)problem(404,"Current document revision not found");
      await client.query("UPDATE yojana_application_documents SET verified_by=$2 WHERE id=$1",[file.id,req.user.id]);
      await log(client,req,row,"VERIFY_DOCUMENT");
      return {id:file.id};
    });
    res.json(result);
  }));
  router.post(base+"/:id/transition",route(async(req,res)=>{
    const action=req.body?.action;
    const saved=await transaction(async client=>{
      const row=await record(client,req);
      const rule=caseRules(row);
      const files=await documents(client,row.id);
      const actor=req.user.id;
      const reason=["FORWARD","CORRECT","REJECT","REOPEN"].includes(action)?requiredText(req.body.reason,"review reason",1000):null;
      if(reason&&/\b(?:\d[ -]?){9,}\b/.test(reason))problem(400,"Keep identity and bank numbers out of review notes");
      const agentReview=req.user.role_code==="AGENT"&&row.assigned_agent_id===actor&&row.reviewer_in_network&&!contributor(row,req.user);
      const adminReview=reviews(row,req.user);
      let auditAction;
      let approvalAmount=null;
      let next, marriage=row.marriage_on, submitted=row.submitted_on, verifier=row.verified_by;
      if(action==="SUBMIT"&&contributor(row,req.user)&&["DRAFT","CORRECTION_REQUIRED"].includes(row.status)){
        if(req.body?.declared!==true)problem(400,"Confirm the application declaration and consent");
        const {rows:[currentScheme]}=await client.query(`SELECT eligibility_config FROM yojana_schemes
          WHERE id=$1 AND (${availability()})='OPEN' FOR SHARE`,[row.scheme_id]);
        if(!currentScheme||createHash("sha256").update(JSON.stringify(currentScheme.eligibility_config)).digest("hex")!==row.configuration_version)
          problem(409,"Current scheme configuration is unavailable or has changed");
        const approved=await client.query("SELECT 1 FROM yojana_applications WHERE scheme_id=$1 AND beneficiary_id=$2 AND status='APPROVED'",[row.scheme_id,row.beneficiary_id]);
        if(approved.rowCount)problem(409,"The beneficiary already received this lifetime entitlement");
        const failure=eligibilityIssue(row);
        if(failure)problem(409,failure);
        if(row.form_details&&!marriage){
          if(row.scheme_key==="SHAADI"&&!row.form_details.groom_name)problem(409,"Save the groom's full name before submission");
          if(!row.private_bank_details)problem(409,"Save validated bank account details before submission");
        }
        complete(marriage?rule.post:rule.initial,files,false);
        submitted??=row.today;
        next=row.assigned_agent_id?"PENDING_AGENT":marriage?"PENDING_FINAL_VERIFICATION":"PENDING_ADMIN";
      }else if(row.status==="PENDING_AGENT"&&(agentReview||adminReview)){
        if(action==="FORWARD"){if(req.body?.attested!==true)problem(400,"Confirm that the supporting information was reviewed");complete(marriage?rule.post:rule.initial,files,false);next=marriage?"PENDING_FINAL_VERIFICATION":"PENDING_ADMIN";}
        if(action==="CORRECT"){next="CORRECTION_REQUIRED";auditAction=agentReview?"AGENT_CORRECTION_REQUIRED":undefined;}
        if(action==="REJECT"){next="REJECTED";auditAction=agentReview?"AGENT_REJECTED":undefined;}
      }else if(action==="POST_MARRIAGE"&&row.status==="AWAITING_MARRIAGE"&&contributor(row,req.user)){
        marriage=date(req.body.marriage_on);
        if(marriage<=row.submitted_on||marriage>row.today||!marriageAgeEligible(row.birth_date,row.groom_birth_date,marriage))problem(409,"The actual marriage date does not satisfy verified age or timing requirements");
        complete(rule.post,files,false);
        next=row.assigned_agent_id?"PENDING_AGENT":"PENDING_FINAL_VERIFICATION";
      }else if(action==="CANCEL"&&contributor(row,req.user)&&["DRAFT","CORRECTION_REQUIRED"].includes(row.status)){
        next="CANCELLED";
      }else if(adminReview){
        if(action==="REOPEN"&&row.status==="REJECTED"){
          const prior=await client.query("SELECT 1 FROM yojana_applications WHERE scheme_id=$1 AND beneficiary_id=$2 AND status='APPROVED'",[row.scheme_id,row.beneficiary_id]);
          if(prior.rowCount)problem(409,"The beneficiary already received this lifetime entitlement");
          next=marriage?"PENDING_FINAL_VERIFICATION":"PENDING_ADMIN";verifier=null;auditAction="REOPENED";
        }
        if(action==="CORRECT"&&["PENDING_ADMIN","PENDING_FINAL_VERIFICATION"].includes(row.status))next="CORRECTION_REQUIRED";
        if(action==="REJECT"&&["PENDING_ADMIN","AWAITING_MARRIAGE","PENDING_FINAL_VERIFICATION","VERIFIED"].includes(row.status))next="REJECTED";
        if(action==="PRELIMINARY"&&row.status==="PENDING_ADMIN"&&rule.post.length){
          await requireVerifiedEligibility(client,row);
          complete(rule.initial,files,true);next="AWAITING_MARRIAGE";
        }
        if(action==="VERIFY"&&((row.status==="PENDING_ADMIN"&&!rule.post.length)||row.status==="PENDING_FINAL_VERIFICATION")){
          await requireVerifiedEligibility(client,row);
          complete([...rule.initial,...rule.post],files,true);
          verifier=actor;next="VERIFIED";
        }
        if(action==="APPROVE"&&row.status==="VERIFIED"&&row.verified_by!==actor){
          await requireVerifiedEligibility(client,row);
          complete([...rule.initial,...rule.post],files,true);
          await lockEntitlement(client,row.scheme_id,row.beneficiary_id);
          const {rows:[scheme]}=await client.query(`SELECT ${benefitAmount()} AS amount FROM yojana_schemes WHERE id=$1 FOR SHARE`,[row.scheme_id]);
          approvalAmount=scheme.amount;
          if(!(Number(approvalAmount)>0))problem(409,"Configure an authorized benefit amount before final approval");
          next="APPROVED";
        }
      }
      if(!next)problem(403,"The application status or reviewer does not permit this action");
      const {rows:[result]}=await client.query(`UPDATE yojana_applications SET status=$2,submitted_on=$3,marriage_on=$4,verified_by=$5,
        declaration_at=CASE WHEN $6 THEN now() ELSE declaration_at END,benefit_amount=COALESCE($7,benefit_amount),
        activated_on=CASE WHEN $8 THEN $9::date ELSE activated_on END
        WHERE id=$1 RETURNING id,status`,[row.id,next,submitted,marriage,verifier,action==="SUBMIT",approvalAmount,
          ["PRELIMINARY","VERIFY","APPROVE"].includes(action),row.verified_activation]);
      if(next==="APPROVED")await client.query("INSERT INTO yojana_disbursements(application_id,approved_amount) VALUES($1,$2)",[row.id,approvalAmount]);
      await log(client,req,row,auditAction??next,reason);
      return result;
    });
    res.json(saved);
  }));
}
