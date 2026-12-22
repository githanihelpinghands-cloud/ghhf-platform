import {confirmedRule,yojanaRoles,pendingYojanaStatuses} from "./yojanaRules.js";
import {reportPage} from "./adminReports.js";
import {availability,benefitAmount,kolkataToday} from "./yojanaAvailability.js";
﻿const keys = ["BETI_PADHAO", "SHAADI"];
const media = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export function managedYojanaReady(config) {
  const settings = config?.admin_policy;
  if (!settings) return true;
  return Boolean(settings.objectives && settings.instructions && settings.terms &&
    config.roles?.length && (config.application?.self_service || config.application?.admin_on_behalf));
}

export function registerAdminYojana(router, {route, problem, admin, transaction, audit, requiredText, pageOptions}, db) {
  const base = "/yojana/admin";
  const optional = (value, label, limit) => value === "" || value == null ? "" : requiredText(value,label,limit);
  function integer(value, label, min, max) {
    if (value === "" || value == null) return null;
    if (!Number.isInteger(value) || value < min || value > max) problem(400, "Invalid " + label);
    return value;
  }
  function date(value) {
    if (!value) return null;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) problem(400,"Invalid application date");
    return value;
  }

  router.post(base + "/schemes/:key/draft", route(async (req,res) => {
    admin(req);
    const key = req.params.key;
    if (!keys.includes(key)) problem(404,"Scheme not found");
    const input = req.body ?? {};
    const title = requiredText(input.title,"scheme name",200);
    const description = requiredText(input.description,"description",10000);
    const starts = date(input.starts_on);
    const ends = date(input.ends_on);
    if (starts && ends && starts > ends) problem(400,"Closing date must follow the opening date");
    if (!Array.isArray(input.roles) || !input.roles.every(role=>yojanaRoles.includes(role)) ||
        typeof input.self_service !== "boolean" || typeof input.admin_on_behalf !== "boolean") problem(400,"Invalid applicant roles or authority");
    if (!Array.isArray(input.documents) || input.documents.length > 20) problem(400,"Provide up to 20 document requirements");
    const documents = input.documents.map(doc=>{
      if (!doc || typeof doc.mandatory !== "boolean" || !Array.isArray(doc.types) || !doc.types.length ||
          !doc.types.every(type=>media.includes(type))) problem(400,"Choose supported document types");
      const size = integer(doc.max_mb,"document size",1,5);
      if (size === null) problem(400,"Document size is required");
      return {name:requiredText(doc.name,"document name",120), mandatory:doc.mandatory, types:[...new Set(doc.types)],max_mb:size};
    });
    if (new Set(documents.map(doc=>doc.name.toLowerCase())).size !== documents.length) problem(400,"Document names must be unique");
    const benefit = input.benefit;
    if (!benefit || !["","FIXED"].includes(benefit.method) || typeof benefit.amount !== "string" ||
        (benefit.amount && (!/^\d{1,12}(\.\d{1,2})?$/.test(benefit.amount) || Number(benefit.amount)<=0 || benefit.method!=="FIXED"))) {
      problem(400,"Enter a positive fixed benefit amount with up to two decimal places");
    }
    const policy = {
      objectives:optional(input.objectives,"objectives",4000), terms:optional(input.terms,"terms",6000),
      instructions:optional(input.instructions,"instructions",6000),
      membership:optional(input.membership,"membership rules",4000), additional_rules:optional(input.additional_rules,"additional rules",4000),
      waiting_days:integer(input.waiting_days,"waiting period",0,36500),
      min_age:integer(input.min_age,"minimum age",0,150), max_age:integer(input.max_age,"maximum age",0,150),
      documents, benefit:{method:benefit.method,amount:benefit.amount}
    };
    if (policy.min_age !== null && policy.max_age !== null && policy.min_age > policy.max_age) problem(400,"Maximum age must be at least the minimum age");
    const rules=confirmedRule(key);
    const config = {roles:yojanaRoles,application:{self_service:true,admin_on_behalf:true,required_documents:rules.initial.length},
      business_rules_version:"MASTER22-R7B",admin_policy:{...policy,waiting_days:null,
        min_age:key==="BETI_PADHAO"?3:null,max_age:key==="BETI_PADHAO"?12:null,
        documents:[...rules.initial,...rules.post].map(requirement=>({requirement,name:requirement.replaceAll("_"," "),mandatory:true,
          stage:rules.post.includes(requirement)?"POST_MARRIAGE":"INITIAL",types:requirement.endsWith("photo")?media.filter(type=>type.startsWith("image/")):media,max_mb:5}))}};
    const saved = await transaction(async client=>{
      const {rows:[row]} = await client.query(`INSERT INTO yojana_schemes
        (scheme_key,title,description,starts_on,ends_on,eligibility_config,created_by)
        VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT(scheme_key) DO UPDATE SET title=EXCLUDED.title, description=EXCLUDED.description,
          starts_on=EXCLUDED.starts_on, ends_on=EXCLUDED.ends_on,
          eligibility_config=yojana_schemes.eligibility_config || EXCLUDED.eligibility_config
        WHERE yojana_schemes.status='DRAFT' RETURNING *`,[key,title,description,starts,ends,config,req.user.id]);
      if (!row) problem(409,"Only draft schemes can be edited");
      await audit(client,req.user.id,"YOJANA_SCHEME",row.id,"CONFIGURE",{title,description,starts_on:starts,ends_on:ends,configuration:config});
      return row;
    });
    res.json(saved);
  }));

  router.get(base+"/schemes/:id/closure-settings",route(async(req,res)=>{
    admin(req);
    const {rows:[scheme]}=await db.query("SELECT authorized_amount,supplemental_policy FROM yojana_schemes WHERE id::text=$1",[req.params.id]);
    if(!scheme)problem(404,"Scheme not found");
    res.json(scheme);
  }));
  router.post(base+"/schemes/:id/closure-settings",route(async(req,res)=>{
    admin(req);
    const input=req.body??{};
    const amount=input.authorized_amount;
    if(amount!==""&&(typeof amount!=="string"||!/^\d{1,12}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0))problem(400,"Enter a positive authorized amount or leave it blank");
    if(typeof input.enabled!=="boolean"||!Array.isArray(input.documents)||input.documents.length>15)problem(400,"Invalid supplemental policy");
    const months=integer(input.membership_months,"supplemental waiting period",0,120);
    const documents=input.documents.map(item=>{
      const name=requiredText(item.name,"document name",100);
      const key=requiredText(item.key,"document code",60);
      if(!/^extra_[a-z0-9_]+$/.test(key)||typeof item.mandatory!=="boolean"||!media.includes(item.mime))problem(400,"Invalid supplemental document type");
      return {key,name,mandatory:item.mandatory,mime:item.mime};
    });
    if(new Set(documents.map(item=>item.key)).size!==documents.length)problem(400,"Duplicate supplemental document code");
    const policy={enabled:input.enabled,membership_months:months,documents};
    const saved=await transaction(async client=>{
      const {rows:[row]}=await client.query("UPDATE yojana_schemes SET authorized_amount=$2,supplemental_policy=$3 WHERE id::text=$1 RETURNING id,authorized_amount,supplemental_policy",[req.params.id,amount||null,policy]);
      if(!row)problem(404,"Scheme not found");
      await audit(client,req.user.id,"YOJANA_SCHEME",row.id,"CLOSURE_CONFIGURATION",{authorized_amount:row.authorized_amount,policy});
      return row;
    });
    res.json(saved);
  }));
  router.post(base + "/schemes/:key/control", route(async (req,res)=>{
    admin(req);
    const key=req.params.key;
    if(!keys.includes(key))problem(404,"Scheme not found");
    const {action,mode,amount,starts_on,ends_on}=req.body??{};
    const saved=await transaction(async client=>{
      const {rows:[scheme]}=await client.query(`SELECT *,starts_on::text,ends_on::text,${kolkataToday}::text AS today
        FROM yojana_schemes WHERE scheme_key=$1 FOR UPDATE`,[key]);
      if(!scheme)problem(404,"Scheme not configured");
      let changes;
      if(action==="OPEN"){
        if(!["IMMEDIATE","SCHEDULED"].includes(mode))problem(400,"Choose when to open applications");
        if(!["DRAFT","APPROVED","PAUSED","ACTIVE"].includes(scheme.status))problem(409,"This scheme cannot be opened");
        const config=scheme.eligibility_config;
        if(config?.business_rules_version!=="MASTER22-R7B" || !managedYojanaReady(config) ||
          !Array.isArray(config.roles) || !config.roles.length || !config.roles.every(role=>yojanaRoles.includes(role)) ||
          !(config.application?.self_service===true || config.application?.admin_on_behalf===true) ||
          config.application.required_documents!==confirmedRule(key).initial.length)
          problem(409,"Complete eligibility and application settings before opening");
        const opening=mode==="IMMEDIATE" && scheme.starts_on>scheme.today ? scheme.today : scheme.starts_on;
        if(scheme.ends_on && (scheme.ends_on<scheme.today || (opening && scheme.ends_on<opening)))
          problem(409,"Update the closing date in Advanced Settings before opening");
        changes={status:"ACTIVE",starts_on:opening};
      }else if(action==="CLOSE"){
        if(scheme.status!=="ACTIVE")problem(409,"Only active or scheduled intake can be closed");
        changes={status:"PAUSED"};
      }else if(action==="SAVE_AMOUNT"){
        if(typeof amount!=="string" || !/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount)<=0)
          problem(400,"Enter a positive INR amount with up to two decimal places");
        changes={authorized_amount:amount};
      }else if(action==="SAVE_SCHEDULE"){
        const starts=date(starts_on),ends=date(ends_on);
        if(starts && ends && starts>ends)problem(400,"Closing date must be on or after the opening date");
        changes={starts_on:starts,ends_on:ends};
      }else{
        problem(400,"Invalid scheme control action");
      }
      const fields=Object.keys(changes);
      const {rows:[row]}=await client.query(`UPDATE yojana_schemes SET ${fields.map((field,index)=>field+"=$"+(index+2)).join(",")}
        WHERE id=$1 RETURNING id,status,starts_on::text,ends_on::text,authorized_amount,
        ${benefitAmount()} AS benefit_amount,${availability()} AS availability,
        (${availability()})='OPEN' AS applications_open,now() AS updated_at`,[scheme.id,...Object.values(changes)]);
      await audit(client,req.user.id,"YOJANA_SCHEME",scheme.id,action,{before:Object.fromEntries(fields.map(field=>[field,scheme[field]])),...changes,...(action==="OPEN"?{mode}:{})});
      return row;
    });
    res.json(saved);
  }));

  router.get(base + "/overview", route(async (req,res)=>{
    admin(req);
    const {rows:[summary]} = await db.query(`WITH status_counts AS (
      SELECT scheme_id,status,count(*)::int AS count FROM yojana_applications
      WHERE status<>'DRAFT' OR $2 IN (applicant_id,submitted_by) GROUP BY scheme_id,status
    ), scheme_totals AS (
      SELECT s.id,s.scheme_key,s.title,s.description,s.status,
        s.starts_on::text,s.ends_on::text,${kolkataToday}::text AS today,
        ${availability("s")} AS availability,(${availability("s")})='OPEN' AS applications_open,
        ${benefitAmount("s")} AS benefit_amount,
        COALESCE((SELECT max(h.created_at) FROM donation_broadcast_audit h
          WHERE h.entity_type='YOJANA_SCHEME' AND h.entity_id=s.id),s.created_at) AS updated_at,
        COALESCE(sum(c.count),0)::int AS total,
        COALESCE(sum(c.count) FILTER(WHERE c.status=ANY($1::text[])),0)::int AS pending,
        COALESCE(sum(c.count) FILTER(WHERE c.status='APPROVED'),0)::int AS approved,
        COALESCE(sum(c.count) FILTER(WHERE c.status='REJECTED'),0)::int AS rejected,
        COALESCE(sum(c.count) FILTER(WHERE c.status='DRAFT'),0)::int AS draft,
        COALESCE(sum(c.count) FILTER(WHERE c.status='CANCELLED'),0)::int AS cancelled
      FROM yojana_schemes s LEFT JOIN status_counts c ON c.scheme_id=s.id GROUP BY s.id
    ), recent AS (
      SELECT a.id,s.title,u.full_name AS applicant,a.status,a.created_at FROM yojana_applications a
      JOIN yojana_schemes s ON s.id=a.scheme_id JOIN users u ON u.id=a.applicant_id
      WHERE a.submitted_on IS NOT NULL ORDER BY a.created_at DESC,a.id LIMIT 8
    ), decisions AS (
      SELECT a.id,s.title,u.full_name AS applicant,CASE WHEN h.action='MASTER17_AGENT_REJECTED' THEN 'REJECTED' ELSE replace(h.action,'MASTER17_','') END AS status,h.created_at AS reviewed_at
      FROM audit_logs h JOIN yojana_applications a ON a.id::text=h.entity_id
      JOIN yojana_schemes s ON s.id=a.scheme_id JOIN users u ON u.id=a.applicant_id
      WHERE h.entity_type='YOJANA_APPLICATION' AND h.action IN ('MASTER17_APPROVED','MASTER17_REJECTED','MASTER17_AGENT_REJECTED')
      ORDER BY h.created_at DESC,h.id DESC LIMIT 8
    ), donations AS (
      SELECT sum(d.amount)::text AS amount,d.currency FROM financial_donations d WHERE d.status='APPROVED'
      AND public.qa_fixture_visible('donation',d.id,false)
      AND EXISTS(SELECT FROM yojana_campaigns y WHERE y.donation_campaign_id=d.campaign_id)
      AND EXISTS(SELECT FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id
        WHERE t.donation_id=d.id AND t.status='POSTED' AND j.status='POSTED') GROUP BY d.currency
    ) SELECT
      COALESCE((SELECT json_agg(s ORDER BY s.title,s.id) FROM scheme_totals s),'[]') AS schemes,
      COALESCE((SELECT json_agg(r ORDER BY r.created_at DESC,r.id) FROM recent r),'[]') AS recent,
      COALESCE((SELECT json_agg(d ORDER BY d.reviewed_at DESC,d.id) FROM decisions d),'[]') AS decisions,
      COALESCE((SELECT json_agg(d ORDER BY d.currency) FROM donations d),'[]') AS donations`,[pendingYojanaStatuses,req.user.id]);
    res.json(summary);
  }));

  router.get(base + "/applications", route(async (req,res)=>{
    admin(req);
    const pending=req.query.status==="PENDING";
    const options={query:{...req.query,status:pending?"":req.query.status}};
    res.json(await reportPage(options,pageOptions,
      `SELECT a.id,a.scheme_id,s.title,u.full_name AS applicant_name,a.submitted_role,a.status,a.created_at,a.submitted_on
      FROM yojana_applications a JOIN yojana_schemes s ON s.id=a.scheme_id JOIN users u ON u.id=a.applicant_id
      WHERE (NOT $1 OR a.status=ANY($2::text[])) AND (a.status<>'DRAFT' OR $3 IN (a.applicant_id,a.submitted_by))`,
      ["id","title","applicant_name"],"created_at DESC,id",[pending,pendingYojanaStatuses,req.user.id],
      {scheme:"scheme_id",role:"submitted_role",application:"id"}));
  }));

  router.get(base + "/donations", route(async (req,res)=>{
    admin(req);
    res.json(await reportPage(req,pageOptions,
      `SELECT d.id,d.reference,d.amount,d.currency,d.status,d.created_at,c.title AS campaign,c.fund_classification,
        linked.schemes FROM financial_donations d JOIN donation_campaigns c ON c.id=d.campaign_id
        JOIN LATERAL (SELECT string_agg(DISTINCT s.title, ', ' ORDER BY s.title) AS schemes
          FROM yojana_campaigns y JOIN yojana_schemes s ON s.id=y.scheme_id
          WHERE y.donation_campaign_id=c.id HAVING count(*)>0) linked ON true
        WHERE d.status='APPROVED' AND public.qa_fixture_visible('donation',d.id,false) AND EXISTS(
          SELECT FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id
          WHERE t.donation_id=d.id AND t.status='POSTED' AND j.status='POSTED')`,
      ["reference","campaign","schemes"],"created_at DESC,id"));
  }));
  router.get(base + "/schemes/:id/history", route(async (req,res)=>{
    admin(req);
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) problem(400,"Invalid scheme identifier");
    const {rows} = await db.query(`SELECT a.id,a.action,a.created_at,a.metadata,u.full_name AS actor
      FROM donation_broadcast_audit a LEFT JOIN users u ON u.id=a.actor_id
      WHERE a.entity_type='YOJANA_SCHEME' AND a.entity_id::text=$1 ORDER BY a.id DESC LIMIT 50`,[req.params.id]);
    res.json({rows});
  }));
}
