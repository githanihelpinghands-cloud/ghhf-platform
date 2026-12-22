import {registerYojanaApplications} from "./yojanaApplications.js";
import {confirmedRule} from "./yojanaRules.js";
import {managedYojanaReady,registerAdminYojana} from "./adminYojana.js";
import {reportPage} from "./adminReports.js";
import {db} from "./db.js";
import {hasValidMediaSignature} from "./workspaces.js";

const eligibleRoles=["MEMBER","AGENT","SUB_AGENT","EMPLOYEE","SUB_ADMIN"];
const numeric=/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const money=value=>{
  if(!numeric.test(String(value))) throw Object.assign(new Error("Invalid nonnegative decimal"),{status:400});
  const [whole,decimal=""]=String(value).split(".");
  return BigInt(whole)*100n+BigInt(decimal.padEnd(2,"0"));
};
export function calculateBenefit(type,config,input={}) {
  const units=type==="FIXED"?0n:money(input.value);
  let result;
  switch(type) {
    case "FIXED": result=money(config.amount);break;
    case "PERCENTAGE": {
      const rate=money(config.rate_percent);
      if(rate>10000n) throw Object.assign(new Error("Rate must be at most 100 percent"),{status:400});
      result=(units*rate+5000n)/10000n;
      break;
    }
    case "TARGET": {
      const target=money(config.target);
      const award=money(config.amount);
      result=units>=target?award:0n;
      break;
    }
    case "SLAB": {
      if(!Array.isArray(config.slabs)||!config.slabs.length||config.slabs.length>100) {
        throw Object.assign(new Error("Provide one to 100 slabs"),{status:400});
      }
      let previous=-1n;
      result=0n;
      for(const slab of config.slabs) {
        const minimum=money(slab?.minimum);
        if(minimum<=previous) throw Object.assign(new Error("Slab minimums must increase"),{status:400});
        previous=minimum;
        const value=money(slab.amount);
        if(units>=minimum) result=value;
      }
      break;
    }
    default: throw Object.assign(new Error("Invalid calculation type"),{status:400});
  }
  return (result/100n)+"."+(result%100n).toString().padStart(2,"0");
}

export function registerBenefits(router,{route,problem,admin,uuid,transaction,audit,requiredText,pageOptions}) {
  registerYojanaApplications(router,{route,problem,admin,uuid,transaction,audit,requiredText},db);
  registerAdminYojana(router,{route,problem,admin,transaction,audit,requiredText,pageOptions},db);
  function id(value) {
    if(!uuid.test(String(value))) problem(400,"Invalid identifier");
    return value;
  }
  function object(value) {
    if(!value||typeof value!=="object"||Array.isArray(value)) problem(400,"Provide an object");
    return value;
  }
  async function claimant(client,userId) {
    const {rows:[user]}=await client.query("SELECT id,role_code FROM users WHERE id=$1 AND active FOR SHARE",[id(userId)]);
    if(!user||!eligibleRoles.includes(user.role_code)) problem(403,"Claimant is not eligible");
    return user;
  }
  async function currentRule(client,ruleId,user) {
    const {rows:[rule]}=await client.query(
      "SELECT * FROM his_benefit_rules WHERE id=$1 AND status='APPROVED' AND effective_from<=current_date AND (effective_until IS NULL OR effective_until>=current_date) FOR SHARE",
      [id(ruleId)]
    );
    if(!rule) problem(404,"Approved effective rule not found");
    if(!rule.eligibility_config.roles?.includes?.(user.role_code)) problem(403,"Claimant role is outside this rule");
    return rule;
  }
  router.post("/his/rules/:id/approve",route(async(req,res)=>{
    admin(req);
    const row=await transaction(async client=>{
      const {rows:[rule]}=await client.query("SELECT * FROM his_benefit_rules WHERE id=$1 FOR UPDATE",[id(req.params.id)]);
      if(!rule||rule.status!=="DRAFT") problem(409,"Rule is unavailable for approval");
      if(rule.created_by===req.user.id) problem(403,"Independent ADMIN approval required");
      calculateBenefit(rule.calculation_type,rule.calculation_config,{value:"0"});
      const roles=rule.eligibility_config.roles;
      if(!Array.isArray(roles)||!roles.length||roles.some(role=>!eligibleRoles.includes(role))) problem(400,"Configure eligible claimant roles");
      await client.query("UPDATE his_benefit_rules SET status='APPROVED',approved_by=$2,approved_at=now() WHERE id=$1",[rule.id,req.user.id]);
      await audit(client,req.user.id,"HIS_RULE",rule.id,"APPROVE");
      return {id:rule.id,status:"APPROVED"};
    });
    res.json(row);
  }));
  router.post("/his/preview",route(async(req,res)=>{
    const row=await transaction(async client=>{
      const owner=req.user.role_code==="ADMIN"?req.body?.claimant_id:req.user.id;
      const user=await claimant(client,owner);
      const rule=await currentRule(client,req.body?.rule_id,user);
      return {calculated_amount:calculateBenefit(rule.calculation_type,rule.calculation_config,object(req.body?.inputs??{}))};
    });
    res.json(row);
  }));
  router.get("/his/claims",route(async(req,res)=>{
    res.json(await reportPage(req,pageOptions,
      "SELECT c.*,r.title,(SELECT count(*)::int FROM benefit_evidence e WHERE e.claim_id=c.id) AS evidence_count FROM his_benefit_claims c JOIN his_benefit_rules r ON r.id=c.rule_id WHERE ($2 OR claimant_id=$1)",
      ["title","id","claimant_id"],"created_at DESC,id",[req.user.id,req.user.role_code==="ADMIN"],{role:"requester_role",record:"id"}));
  }));
  router.post("/his/claims",route(async(req,res)=>{
    const row=await transaction(async client=>{
      const owner=await claimant(client,req.user.role_code==="ADMIN"?req.body?.claimant_id:req.user.id);
      const rule=await currentRule(client,req.body?.rule_id,owner);
      const inputs=object(req.body?.inputs??{});
      const calculated=calculateBenefit(rule.calculation_type,rule.calculation_config,inputs);
      const {rows:[saved]}=await client.query(
        "INSERT INTO his_benefit_claims(claimant_id,requester_role,rule_id,inputs,calculated_amount,created_by) VALUES($1,$2,$3,$4::jsonb,$5,$6) RETURNING id,status,calculated_amount",
        [owner.id,owner.role_code,rule.id,JSON.stringify(inputs),calculated,req.user.id]
      );
      await client.query("INSERT INTO his_claim_history(claim_id,actor_id,action,new_value) VALUES($1,$2,'SUBMIT',$3::jsonb)",[saved.id,req.user.id,JSON.stringify(saved)]);
      await audit(client,req.user.id,"HIS_CLAIM",saved.id,"SUBMIT");
      return saved;
    });
    res.status(201).json(row);
  }));
  router.post("/his/claims/:id/verify",route(async(req,res)=>{
    admin(req);
    const reason=requiredText(req.body?.reason,"verification reason",1000);
    if(req.body?.inputs_verified!==true)problem(400,"Confirm claim inputs and supporting evidence");
    const result=await transaction(async client=>{
      const {rows:[claim]}=await client.query("SELECT * FROM his_benefit_claims WHERE id=$1 FOR UPDATE",[id(req.params.id)]);
      if(!claim||claim.status!=="PENDING")problem(409,"Claim is unavailable for verification");
      if([claim.created_by,claim.claimant_id].includes(req.user.id))problem(403,"Independent verification required");
      const existing=await client.query("SELECT 1 FROM his_claim_history WHERE claim_id=$1 AND action='VERIFY'",[claim.id]);
      if(existing.rowCount)problem(409,"Claim is already verified");
      const evidence=await client.query("SELECT 1 FROM benefit_evidence WHERE claim_id=$1 LIMIT 1",[claim.id]);
      if(!evidence.rowCount)problem(409,"Supporting evidence is required");
      await client.query("INSERT INTO his_claim_history(claim_id,actor_id,action,new_value,reason) VALUES($1,$2,'VERIFY',$3,$4)",
        [claim.id,req.user.id,{inputs_verified:true},reason]);
      await audit(client,req.user.id,"HIS_CLAIM",claim.id,"VERIFY",{reason});
      return {id:claim.id,status:claim.status,verified:true};
    });
    res.json(result);
  }));
  router.post("/his/claims/:id/decision",route(async(req,res)=>{
    admin(req);
    const status=req.body?.status;
    if(!["APPROVED","REJECTED"].includes(status)) problem(400,"Select approval or rejection");
    const reason=requiredText(req.body.reason,"review reason",1000);
    const row=await transaction(async client=>{
      const {rows:[old]}=await client.query("SELECT * FROM his_benefit_claims WHERE id=$1 FOR UPDATE",[id(req.params.id)]);
      if(!old||old.status!=="PENDING") problem(409,"Claim is unavailable for review");
      if(old.created_by===req.user.id||old.claimant_id===req.user.id) problem(403,"Independent ADMIN approval required");
      const {rows:[verification]}=await client.query("SELECT actor_id FROM his_claim_history WHERE claim_id=$1 AND action='VERIFY' ORDER BY id DESC LIMIT 1",[old.id]);
      if(status==="APPROVED"&&!verification) problem(409,"Independent verification is required before approval");
      if(verification?.actor_id===req.user.id)problem(403,"A different administrator must decide the claim");
      const {rows:[saved]}=await client.query(
        "UPDATE his_benefit_claims SET status=$2,reviewed_by=$3,review_reason=$4,reviewed_at=now() WHERE id=$1 RETURNING id,status,review_reason",
        [old.id,status,req.user.id,reason]
      );
      await client.query(
        "INSERT INTO his_claim_history(claim_id,actor_id,action,old_value,new_value,reason) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6)",
        [old.id,req.user.id,status,JSON.stringify({status:old.status}),JSON.stringify(saved),reason]
      );
      await audit(client,req.user.id,"HIS_CLAIM",old.id,status,{reason});
      return saved;
    });
    res.json(row);
  }));
  router.get("/his/claims/:id/history",route(async(req,res)=>{
    const {rows}=await db.query(
      "SELECT h.* FROM his_claim_history h JOIN his_benefit_claims c ON c.id=h.claim_id WHERE c.id=$1 AND (c.claimant_id=$2 OR $3) ORDER BY h.id",
      [id(req.params.id),req.user.id,req.user.role_code==="ADMIN"]);
    res.json({rows});
  }));
  router.post("/yojana/schemes/:id/approve",route(async(req,res)=>{
    admin(req);
    const row=await transaction(async client=>{
      const {rows:[old]}=await client.query("SELECT * FROM yojana_schemes WHERE id=$1 FOR UPDATE",[id(req.params.id)]);
      const openedBeforeApproval=old && confirmedRule(old.scheme_key) && ["ACTIVE","PAUSED"].includes(old.status) && !old.approved_at;
      if(!old||(old.status!=="DRAFT"&&!openedBeforeApproval)) problem(409,"Scheme is unavailable for approval");
      if(old.created_by===req.user.id) problem(403,"Independent ADMIN approval required");
      if(confirmedRule(old.scheme_key)&&!old.eligibility_config.business_rules_version) problem(409,"Save the confirmed business-rule configuration first");
      if(!managedYojanaReady(old.eligibility_config)) problem(409,"Complete scheme details and application authority before approval");
      const roles=old.eligibility_config.roles;
      if(!Array.isArray(roles)||!roles.length||roles.some(role=>!eligibleRoles.includes(role)&&!(role==="ADMIN"&&confirmedRule(old.scheme_key)))) problem(400,"Configure eligible beneficiary roles");
      const {rows:[saved]}=await client.query(
        "UPDATE yojana_schemes SET status=$3,approved_by=$2,approved_at=now() WHERE id=$1 RETURNING id,status,approved_at",
        [old.id,req.user.id,openedBeforeApproval?old.status:"APPROVED"]);
      await audit(client,req.user.id,"YOJANA_SCHEME",old.id,"APPROVE");
      return saved;
    });
    res.json(row);
  }));
  router.get("/yojana/beneficiaries",route(async(req,res)=>{
    res.json(await reportPage(req,pageOptions,
      "SELECT b.*,s.title,s.scheme_key,u.full_name AS applicant_name,u.role_code AS requester_role FROM yojana_beneficiaries b JOIN yojana_schemes s ON s.id=b.scheme_id JOIN users u ON u.id=b.user_id WHERE ($2 OR b.user_id=$1)",
      ["title","applicant_name","scheme_id","user_id"],"created_at DESC,scheme_id,user_id",[req.user.id,req.user.role_code==="ADMIN"],
      {role:"requester_role",scheme:"scheme_id",applicant:"user_id"}));
  }));
  router.post("/yojana/schemes/:id/configuration",route(async(req,res)=>{
    admin(req);
    const config=object(req.body?.eligibility_config);
    if(!applicationPolicy(config)) problem(400,"Configure eligible roles, application authority and supporting document count");
    const saved=await transaction(async client=>{
      const {rows:[scheme]}=await client.query(`UPDATE yojana_schemes SET eligibility_config=$2
        WHERE id=$1 AND status='DRAFT' AND scheme_key NOT IN ('BETI_PADHAO','SHAADI') RETURNING id,status`,[id(req.params.id),config]);
      if(!scheme) problem(409,"Configuration can be changed while the scheme is a draft");
      await audit(client,req.user.id,"YOJANA_SCHEME",scheme.id,"CONFIGURE");
      return scheme;
    });
    res.json(saved);
  }));
  router.post("/yojana/schemes/:id/availability",route(async(req,res)=>{
    admin(req);
    const active=req.body?.active;
    if(typeof active!=="boolean") problem(400,"Select whether applications are open");
    const saved=await transaction(async client=>{
      const schemeId=id(req.params.id);
      const {rows:[scheme]}=await client.query("SELECT scheme_key,status,eligibility_config FROM yojana_schemes WHERE id=$1 FOR UPDATE",[schemeId]);
      if(!scheme) problem(404,"Scheme not found");
      if(active&&confirmedRule(scheme.scheme_key)&&!scheme.eligibility_config.business_rules_version)problem(409,"Save the confirmed business-rule configuration first");
      if(active && (!["APPROVED","PAUSED"].includes(scheme.status) || !applicationPolicy(scheme.eligibility_config) || !managedYojanaReady(scheme.eligibility_config))) {
        problem(409,"Approved eligibility and application configuration are required");
      }
      if(!active && scheme.status!=="ACTIVE") problem(409,"Only an active scheme can be paused");
      const status=active?"ACTIVE":"PAUSED";
      await client.query("UPDATE yojana_schemes SET status=$2 WHERE id=$1",[schemeId,status]);
      await audit(client,req.user.id,"YOJANA_SCHEME",schemeId,status);
      return {id:schemeId,status};
    });
    res.json(saved);
  }));

  function applicationPolicy(config) {
    const policy=config?.application;
    if(!policy || !Array.isArray(config.roles) || !config.roles.length ||
       !config.roles.every(role=>eligibleRoles.includes(role)||(role==="ADMIN"&&config.business_rules_version==="MASTER22-R7B")) ||
       typeof policy.self_service!=="boolean" || typeof policy.admin_on_behalf!=="boolean" ||
       !Number.isInteger(policy.required_documents) || policy.required_documents<0 || policy.required_documents>20) return null;
    return policy;
  }

  function requiresApplicationPolicy(scheme) {
    return /^(BETI_PADHAO|SHAADI)(_|$)/.test(scheme.scheme_key) ||
      Object.hasOwn(scheme.eligibility_config,"application");
  }

  router.post("/yojana/schemes/:id/beneficiaries",route(async(req,res)=>{
    const row=await transaction(async client=>{
      const user=await claimant(client,req.user.role_code==="ADMIN"?req.body?.user_id:req.user.id);
      const {rows:[scheme]}=await client.query(
        "SELECT * FROM yojana_schemes WHERE id=$1 AND status IN ('APPROVED','ACTIVE') AND (starts_on IS NULL OR starts_on<=current_date) AND (ends_on IS NULL OR ends_on>=current_date) FOR SHARE",
        [id(req.params.id)]);
      if(!scheme) problem(409,"Applications are closed pending scheme activation");
      if(confirmedRule(scheme.scheme_key))problem(409,"This scheme requires the verified beneficiary application workflow");
      const policy=applicationPolicy(scheme.eligibility_config);
      if(requiresApplicationPolicy(scheme) && (!policy || scheme.status!=="ACTIVE")) {
        problem(409,"Applications require configured authority and an active scheme");
      }
      if(policy && !(req.user.role_code==="ADMIN"?policy.admin_on_behalf:policy.self_service)) {
        problem(403,"This scheme has not authorized applications from this portal");
      }
      if(!scheme.eligibility_config.roles?.includes?.(user.role_code)) problem(403,"Beneficiary role is outside scheme eligibility");
      const data=object(req.body?.eligibility_data??{});
      const {rows:[saved]}=await client.query(
        "INSERT INTO yojana_beneficiaries(scheme_id,user_id,eligibility_data) VALUES($1,$2,$3::jsonb) RETURNING scheme_id,user_id,status",
        [scheme.id,user.id,JSON.stringify(data)]
      );
      await audit(client,req.user.id,"YOJANA_BENEFICIARY",scheme.id,"REGISTER",{user_id:user.id});
      return saved;
    });
    res.status(201).json(row);
  }));
  router.post("/yojana/schemes/:id/beneficiaries/:user/decision",route(async(req,res)=>{
    admin(req);
    const status=req.body?.status;
    if(!["ELIGIBLE","INELIGIBLE","APPROVED","REJECTED"].includes(status)) problem(400,"Invalid review status");
    const reason=requiredText(req.body.reason,"review reason",1000);
    const row=await transaction(async client=>{
      const keys=[id(req.params.id),id(req.params.user)];
      const {rows:[old]}=await client.query(`SELECT b.*,s.scheme_key,s.eligibility_config FROM yojana_beneficiaries b
        JOIN yojana_schemes s ON s.id=b.scheme_id WHERE b.scheme_id=$1 AND b.user_id=$2 FOR UPDATE OF b`,keys);
      if(!old) problem(404,"Beneficiary not found");
      const allowed=old.status==="PENDING"?["ELIGIBLE","INELIGIBLE","REJECTED"]:old.status==="ELIGIBLE"?["APPROVED","REJECTED"]:[];
      if(!allowed.includes(status)) problem(409,"Invalid beneficiary transition");
      if(old.user_id===req.user.id||old.status==="ELIGIBLE"&&old.reviewed_by===req.user.id) problem(403,"Independent review required");
      if((status==="ELIGIBLE" || status==="APPROVED") && requiresApplicationPolicy(old)) {
        const policy=applicationPolicy(old.eligibility_config);
        if(!policy) problem(409,"Configure application requirements before positive review");
        const {rows:[evidence]}=await client.query(`SELECT count(DISTINCT md5(file_data))::int AS total FROM benefit_evidence
          WHERE scheme_id=$1 AND beneficiary_id=$2`,keys);
        if(evidence.total<policy.required_documents) problem(409,"Required supporting documents are missing");
      }
      const {rows:[saved]}=await client.query(
        "UPDATE yojana_beneficiaries SET status=$3,reviewed_by=$4,reviewed_at=now(),review_reason=$5 WHERE scheme_id=$1 AND user_id=$2 RETURNING scheme_id,user_id,status,review_reason",
        [...keys,status,req.user.id,reason]
      );
      await audit(client,req.user.id,"YOJANA_BENEFICIARY",keys[0],status,{user_id:keys[1],reason});
      return saved;
    });
    res.json(row);
  }));

  router.get("/yojana/campaigns/:id/allocations",route(async(req,res)=>{
    admin(req);
    const {pageSize,offset}=pageOptions(req);
    const {rows}=await db.query(
      `SELECT a.id,a.amount,a.financial_transaction_id,t.transaction_identifier,t.status AS transaction_status,
         j.journal_identifier,r.receipt_number,a.created_at
       FROM yojana_allocations a JOIN financial_transactions t ON t.id=a.financial_transaction_id
       LEFT JOIN financial_journals j ON j.transaction_id=t.id AND j.status='POSTED'
       LEFT JOIN financial_receipts r ON r.transaction_id=t.id
       WHERE a.campaign_id=$1 ORDER BY a.created_at DESC,a.id LIMIT $2 OFFSET $3`,
      [id(req.params.id),pageSize,offset]);
    res.json({rows});
  }));

  router.get("/yojana/schemes/:id/beneficiaries/:user/history",route(async(req,res)=>{
    const user=id(req.params.user);
    if(req.user.role_code!=="ADMIN"&&req.user.id!==user) problem(404,"Beneficiary not found");
    const {rows}=await db.query(
      "SELECT id,action,actor_id,metadata,created_at FROM donation_broadcast_audit WHERE entity_type='YOJANA_BENEFICIARY' AND entity_id=$1 AND metadata->>'user_id'=$2 ORDER BY id",
      [id(req.params.id),user]);
    res.json({rows});
  }));

  router.get("/benefit-evidence/:id",route(async(req,res)=>{
    const file=await transaction(async client=>{
      const {rows:[record]}=await client.query(
        "SELECT e.* FROM benefit_evidence e LEFT JOIN his_benefit_claims c ON c.id=e.claim_id WHERE e.id=$1 AND ($3 OR c.claimant_id=$2 OR e.beneficiary_id=$2)",
        [id(req.params.id),req.user.id,req.user.role_code==="ADMIN"]);
      if(!record) problem(404,"Evidence not found");
      await audit(client,req.user.id,"BENEFIT_EVIDENCE",record.id,"DOWNLOAD");
      return record;
    });
    res.set({"Content-Type":file.mime_type,"Content-Disposition":"attachment; filename=\""+file.original_name.replace(/["\\\r\n]/g,"_")+"\"","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
    res.send(file.file_data);
  }));
  for(const scope of ["his","yojana"]) {
    const his=scope==="his";
    const path=his?"/his/claims/:id/evidence":"/yojana/schemes/:id/beneficiaries/:user/evidence";
    async function subject(client,req) {
      const key=id(req.params.id);
      const user=his?null:id(req.params.user);
      const result=his?
        await client.query("SELECT claimant_id AS user_id,status FROM his_benefit_claims WHERE id=$1 FOR UPDATE",[key]):
        await client.query("SELECT user_id,status FROM yojana_beneficiaries WHERE scheme_id=$1 AND user_id=$2 FOR UPDATE",[key,user]);
      const row=result.rows[0];
      if(!row||(row.user_id!==req.user.id&&req.user.role_code!=="ADMIN")) problem(404,"Record not found");
      return {row,values:his?[key,null,null]:[null,key,user]};
    }
    router.get(path,route(async(req,res)=>{
      const rows=await transaction(async client=>{
        const {values}=await subject(client,req);
        return (await client.query(
          "SELECT id,original_name,mime_type,created_at FROM benefit_evidence WHERE claim_id=$1 OR (scheme_id=$2 AND beneficiary_id=$3) ORDER BY created_at",values)).rows;
      });
      res.json({rows});
    }));
    router.post(path,route(async(req,res)=>{
      const body=object(req.body);
      const name=requiredText(body.original_name,"file name",255);
      const mime=body.mime_type;
      if(!["application/pdf","image/png","image/jpeg","image/webp"].includes(mime)) problem(400,"Unsupported evidence type");
      if(typeof body.data_base64!=="string"||body.data_base64.length>6990508||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data_base64)) problem(400,"Invalid evidence data");
      const data=Buffer.from(body.data_base64,"base64");
      if(data.length>5242880||!hasValidMediaSignature(data,mime))problem(415,"Evidence contents do not match the declared format");
      const result=await transaction(async client=>{
        const {row,values}=await subject(client,req);
        if(row.status!=="PENDING") problem(409,"Evidence uploads require a pending record");
        if(his&&(await client.query("SELECT 1 FROM his_claim_history WHERE claim_id=$1 AND action='VERIFY'",[values[0]])).rowCount)problem(409,"Verified evidence cannot be changed");
        const {rows:[saved]}=await client.query(
          "INSERT INTO benefit_evidence(claim_id,scheme_id,beneficiary_id,uploaded_by,original_name,mime_type,file_data) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,original_name",
          [...values,req.user.id,name,mime,data]);
        await audit(client,req.user.id,"BENEFIT_EVIDENCE",saved.id,"UPLOAD",{scope});
        return saved;
      });
      res.status(201).json(result);
    }));
  }
}
