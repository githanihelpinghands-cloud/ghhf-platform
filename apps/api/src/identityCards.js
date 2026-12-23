import { Router } from "express";
import rateLimit from "express-rate-limit";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { db } from "./db.js";
import { authenticate, adminOnly } from "./auth.js";
import { renderIdentityCard, rendererRevision, titles } from "./identityCardRenderer.js";
import { validBirthDate } from "./cardProfileFields.js";
import { vercelRuntime, deferredWorkload } from './serverlessRuntime.js';

const router = Router();
const roles = Object.keys(titles);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const logoPattern = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i;
const brandingFields = ["logo","english","hindi","registration","address","phone","email","website"];
const brandingLabels = ["Official Foundation logo","English Foundation name","Hindi Foundation name",
  "Foundation registration number","Registered office address","Official phone","Official email","Official website"];
const missingBranding = (s) => [
  ...brandingFields.flatMap((field,index) => s[field] ? [] : [brandingLabels[index]]),
  ...roles.filter((role) => !s.terms?.[role]?.length).map((role) => `${role} terms`),
  ...(!s.verificationBase ? ["Verified public HTTPS QR endpoint"] : [])
];
const fail = (status, message) => Object.assign(new Error(message), {status});
const profiles = `
WITH source AS (
 SELECT u.id,u.role_code,u.active,u.full_name,d.name AS designation,
   (CASE WHEN u.role_code='MEMBER' THEN m.date_of_birth ELSE u.date_of_birth END)::text AS birth_date,
   CASE u.role_code WHEN 'EMPLOYEE' THEN e.address WHEN 'MEMBER' THEN
     nullif(concat_ws(', ',nullif(btrim(m.address),''),nullif(btrim(m.district),''),
       nullif(btrim(m.state),''),nullif(btrim(m.postal_code),'')),'')
     WHEN 'SUB_ADMIN' THEN u.residential_address ELSE a.address END AS residential_address,
   CASE u.role_code WHEN 'EMPLOYEE' THEN e.employee_number WHEN 'MEMBER' THEN m.membership_number
     WHEN 'SUB_ADMIN' THEN 'SA-' || substr(encode(sha256(convert_to(u.id::text,'UTF8')),'hex'),1,32) ELSE a.agent_number END AS number,
   CASE u.role_code WHEN 'EMPLOYEE' THEN e.phone WHEN 'MEMBER' THEN m.phone ELSE a.phone END AS phone,
   CASE u.role_code WHEN 'EMPLOYEE' THEN e.joining_date::text WHEN 'MEMBER' THEN m.created_at::date::text
     WHEN 'SUB_ADMIN' THEN u.created_at::date::text ELSE a.created_at::date::text END AS joined,
   CASE u.role_code WHEN 'EMPLOYEE' THEN EXISTS (SELECT 1 FROM yojana_membership_activation v
       WHERE v.user_id=u.id AND v.confirmed_by IS NOT NULL)
     WHEN 'MEMBER' THEN COALESCE(mv.status='VERIFIED',false)
     WHEN 'SUB_AGENT' THEN parent.active IS TRUE AND parent.role_code='AGENT'
     ELSE true END AS approved,
   c.id AS card_id,c.status AS card_status,c.version,c.issued_at,c.template_version,c.public_verification,
   legacy.id AS legacy_id,legacy.document_status AS legacy_status,
   legacy.issued_at AS legacy_issued_at,legacy.version AS legacy_version
 FROM users u
 LEFT JOIN agent_profiles a ON a.user_id=u.id
 LEFT JOIN users parent ON parent.id=a.parent_agent_id
 LEFT JOIN employee_profiles e ON e.user_id=u.id
 LEFT JOIN member_profiles m ON m.user_id=u.id
 LEFT JOIN member_verifications mv ON mv.user_id=u.id
 LEFT JOIN designations d ON d.id=u.designation_id AND d.active
 LEFT JOIN LATERAL (SELECT id,status,version,issued_at,template_version,public_verification FROM identity_cards
   WHERE owner_id=u.id ORDER BY version DESC LIMIT 1) c ON true
 LEFT JOIN LATERAL (SELECT id,document_status,issued_at,version FROM employee_documents
   WHERE employee_id=u.id AND document_type='id_card' AND (content IS NOT NULL OR document_status='revoked')
   ORDER BY version DESC,created_at DESC,id DESC LIMIT 1) legacy ON u.role_code='EMPLOYEE'
 WHERE u.role_code IN ('EMPLOYEE','AGENT','SUB_AGENT','SUB_ADMIN','MEMBER')
), readiness AS (
 SELECT *, array_remove(ARRAY[
   CASE WHEN nullif(btrim(full_name),'') IS NULL THEN 'Full name' END,
   CASE WHEN nullif(btrim(number),'') IS NULL THEN 'Role identification number' END,
   CASE WHEN joined IS NULL THEN 'Joining or registration date' END,
   CASE WHEN role_code='EMPLOYEE' AND designation IS NULL THEN 'Designation' END
 ],NULL) AS missing FROM source
), people AS (
 SELECT *, active AND approved AND cardinality(missing)=0 AS eligible,
 CASE WHEN card_status='revoked' OR (card_status IS NULL AND legacy_status='revoked') THEN 'revoked'
      WHEN NOT active OR NOT approved THEN 'approval_pending'
      WHEN cardinality(missing)>0 THEN 'incomplete'
      WHEN card_status='issued' OR legacy_status='issued' THEN 'ready'
      ELSE 'eligible' END AS state
 FROM readiness
)`;
const latestSettings = async (client) => (await client.query(
  "SELECT version,settings FROM identity_card_templates ORDER BY version DESC LIMIT 1"
)).rows[0] ?? {version:null,settings:{}};
async function cardBranding(client, overrides) {
  const {rows:[company]} = await client.query(`SELECT payload FROM workspace_records
    WHERE module_key='cms' AND upper(payload->>'section')='COMPANY_PROFILE'
      AND status IN ('APPROVED','PUBLISHED') ORDER BY updated_at DESC,id DESC LIMIT 1`);
  const branding = {...overrides};
  for (const field of brandingFields) {
    const value = company?.payload[field];
    if (typeof value === "string" && value.trim() &&
        (field === "logo" ? value.length <= 1000000 && logoPattern.test(value) : value.length <= 180)) {
      branding[field] = value.trim();
    }
  }
  if (branding.verificationBase && branding.website !== overrides.website) {
    try {
      if (new URL(branding.verificationBase).origin !== new URL(branding.website).origin) delete branding.verificationBase;
    } catch { delete branding.verificationBase; }
  }
  return branding;
}
const loadProfile = async (client,id) => (await client.query(
  profiles + " SELECT * FROM people WHERE id=$1", [id]
)).rows[0];
const output = (p) => ({state:p.state,missing:p.missing,cardId:p.card_id || p.legacy_id,
  version:p.version ?? p.legacy_version,issuedAt:p.issued_at ?? p.legacy_issued_at,
  templateVersion:p.template_version,qrStatus:p.card_status === "issued" ? (p.public_verification ? "public" : "internal") : undefined});
const audit = (client,actor,owner,action,metadata) => client.query(
  "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'identity_card',$3,$4)",
  [actor,action,owner,JSON.stringify(metadata)]
);

function endpoint(handler) {
  return async (req,res) => {
    const requestId = randomUUID();
    res.set("X-Request-ID",requestId).set("Cache-Control","no-store");
    try {
      await handler(req,res);
    } catch (error) {
      if (!error.status) console.error("Identity card request failed", {
        requestId, code:error.code || error.name
      });
      res.status(error.status || 500).json({message:error.status ? error.message :
        "The identity card request could not be completed. Please try again.",requestId,
        ...(error.privateCardDetails ? {privateCardDetails:error.privateCardDetails} : {})});
    }
  };
}
function personal(req,res,next) {
  if (!roles.includes(req.user.role_code)) return res.status(403).json({message:"Personal identity cards are unavailable for this role."});
  next();
}
function validId(id) {
  if (!uuid.test(id)) throw fail(404,"Identity card record not found.");
  return id;
}
export async function issueApprovedIdentityCard(owner,actor) {
  return generate(owner,actor,"ensure");
}
export function recordRegistrationCardRequest(client,owner,actor) {
  return audit(client,actor,owner,"IDENTITY_CARD_REGISTRATION_QUEUED",{});
}
export async function issueRegistrationCard(owner,actor) {
  if(vercelRuntime)return {state:'retry_pending',deferred:true};
  try {
    return await issueApprovedIdentityCard(owner,actor);
  } catch (error) {
    const code = error.code || error.name;
    console.error("Employee identity card issuance deferred",{code});
    await audit(db,actor,owner,"IDENTITY_CARD_REGISTRATION_DEFERRED",{code}).catch(() =>
      console.error("Could not record deferred identity card attempt"));
    return {state:"retry_pending"};
  }
}
export async function retryRegistrationCards() {
  if(vercelRuntime)return;
  const {rows} = await db.query(profiles + `
    SELECT p.id,pending.actor_id FROM people p JOIN LATERAL (
      SELECT actor_id,created_at FROM audit_logs WHERE entity_type='identity_card' AND entity_id=p.id::text
        AND action IN ('IDENTITY_CARD_REGISTRATION_QUEUED','IDENTITY_CARD_REGISTRATION_DEFERRED')
      ORDER BY id DESC LIMIT 1
    ) pending ON true WHERE p.role_code='EMPLOYEE' AND p.eligible AND p.state='eligible'
      AND pending.created_at < now()-interval '1 minute' ORDER BY pending.created_at LIMIT 5`);
  for (const {id,actor_id} of rows) await issueRegistrationCard(id,actor_id);
}
export function queueApprovedIdentityCard(owner,actor) {
  if(vercelRuntime)return;
  void issueApprovedIdentityCard(owner,actor).catch((error) =>
    console.error("Identity card issuance deferred",{code:error.code || error.name}));
}
function reasonFrom(req) {
  const reason = String(req.body?.reason ?? "").trim();
  if (reason.length < 5 || reason.length > 500) throw fail(400,"Enter an audit reason of 5 to 500 characters.");
  return reason;
}
async function transaction(action) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='15s'");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
async function lockedProfile(client,id) {
  await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[validId(id)]);
  const p = await loadProfile(client,id);
  if (!p) throw fail(404,"Identity card record not found.");
  return p;
}
async function generate(owner,actor,mode,reason) {
  if(vercelRuntime)throw deferredWorkload('Browser-based identity-card generation');
  return transaction(async (client) => {
    const p = await lockedProfile(client,owner);
    if (mode === "reissue" ? p.state !== "revoked" : p.state === "revoked") {
      if (mode === "ensure") return output(p);
      throw fail(409,"Only the appropriate lifecycle action can change this card.");
    }
    if (!p.eligible) {
      if (mode === "ensure") return output(p);
      throw fail(409,"The account is currently ineligible for an identity card.");
    }
    // Keep template approval and issuance ordered while the account lock protects versions.
    await client.query("LOCK TABLE identity_card_templates IN SHARE MODE");
    const {version:templateVersion,settings:overrides} = await latestSettings(client);
    const settings = await cardBranding(client,overrides);
    const {rows:[photo]} = await client.query(`SELECT mime_type,file_data,sha256 FROM member_kyc_documents
      WHERE user_id=$1 AND document_type='PHOTOGRAPH' AND status='APPROVED'
        AND mime_type IN ('image/png','image/jpeg','image/webp')
      ORDER BY reviewed_at DESC NULLS LAST,created_at DESC,id DESC LIMIT 1`,[owner]);
    const snapshot = createHash("sha256").update(JSON.stringify([
      rendererRevision,templateVersion,settings,p.role_code,p.full_name,p.number,p.designation,p.phone,p.joined,
      p.birth_date,p.residential_address,photo?.sha256
    ])).digest("hex");
    const {rows:[existing]} = await client.query("SELECT snapshot_key FROM identity_cards WHERE id=$1",[p.card_id]);
    if (mode === "ensure" && p.card_status === "issued" && existing?.snapshot_key === snapshot) return output(p);
    const key = randomBytes(32).toString("base64url");
    const pdf = await renderIdentityCard({...p,photo:photo && `data:${photo.mime_type};base64,${photo.file_data.toString("base64")}`},
      settings,settings.verificationBase ? `${settings.verificationBase}/${key}` : `GHHF-ID:${key}`).catch((error)=>{
      if (error.status === 422) error.privateCardDetails = {
        residentialAddress:p.residential_address,foundationAddress:settings.address
      };
      throw error;
    });
    const version = Math.max(p.version ?? 0,p.legacy_version ?? 0)+1;
    await client.query("UPDATE identity_cards SET status='superseded' WHERE owner_id=$1 AND status='issued'",[owner]);
    if (p.legacy_status === "issued") await client.query(
      "UPDATE employee_documents SET document_status='superseded',updated_at=now() WHERE id=$1",[p.legacy_id]);
    const {rows:[issued]} = await client.query(`INSERT INTO identity_cards
      (owner_id,role_code,version,template_version,snapshot_key,verification_key,public_verification,status,content)
      VALUES($1,$2,$3,$4,$5,$6,$7,'issued',$8) RETURNING id,issued_at`,
    [owner,p.role_code,version,templateVersion,snapshot,key,Boolean(settings.verificationBase),pdf]);
    await audit(client,actor,owner,mode === "reissue" ? "IDENTITY_CARD_REISSUED" :
      mode === "ensure" && version > 1 && (!p.card_id || p.template_version !== templateVersion) ? "IDENTITY_CARD_TEMPLATE_UPGRADED" :
        version > 1 ? "IDENTITY_CARD_REGENERATED" : "IDENTITY_CARD_ISSUED",
    {version,templateVersion,previousTemplateVersion:p.template_version,
      reason:reason || (version > 1 ? "Approved identity data or template changed" : "Eligible account")});
    return {state:"ready",missing:[],cardId:issued.id,version,templateVersion,issuedAt:issued.issued_at,
      qrStatus:settings.verificationBase ? "public" : "internal"};
  });
}

router.get("/verify/:key",rateLimit({windowMs:60000,limit:30,standardHeaders:"draft-7",legacyHeaders:false}),
  endpoint(async (req,res) => {
    const {key} = req.params;
    if (!/^[A-Za-z0-9_-]{43}$/.test(key)) return res.status(404).json({valid:false});
    const {rows:[card]} = await db.query(`SELECT c.id,c.owner_id,c.role_code,t.settings->>'english' AS foundation
      FROM identity_cards c JOIN identity_card_templates t ON t.version=c.template_version
      WHERE c.verification_key=$1 AND c.status='issued' AND c.public_verification`,[key]);
    const p = card && await loadProfile(db,card.owner_id);
    const current = await cardBranding(db,(await latestSettings(db)).settings);
    if (!current.verificationBase || !p?.eligible || p.card_status !== "issued" || p.card_id !== card.id || p.role_code !== card.role_code)
      return res.status(404).json({valid:false});
    return res.json({valid:true,foundation:card.foundation,role:card.role_code});
  }));
router.use(authenticate);
router.get("/me",personal,endpoint(async (req,res) => {
  const p = await loadProfile(db,req.user.id);
  if (!p) throw fail(404,"Identity card record not found.");
  if (!p.eligible || p.state === "revoked") return res.json(output(p));
  const {version} = await latestSettings(db);
  if (p.state === "ready" && (!p.card_id || p.template_version !== version))
    return res.json({state:"upgrade_pending",missing:[]});
  return res.json(output(p));
}));
router.post("/me/ensure",personal,endpoint(async (req,res) => res.json(await generate(req.user.id,req.user.id,"ensure"))));
router.get("/pdf/:id",endpoint(async (req,res) => {
  const id = validId(req.params.id);
  const admin = req.user.role_code === "ADMIN";
  const {rows:[file]} = await db.query(`SELECT owner_id,role_code,content,status FROM identity_cards WHERE id=$1
    UNION ALL SELECT employee_id,'EMPLOYEE',content,document_status FROM employee_documents
      WHERE id=$1 AND document_type='id_card' AND content IS NOT NULL LIMIT 1`,[id]);
  if (!file || (!admin && (file.owner_id !== req.user.id || file.role_code !== req.user.role_code ||
    file.status !== "issued" || !(await loadProfile(db,req.user.id))?.eligible))) throw fail(404,"Identity card document not found.");
  res.type("application/pdf").set("Content-Disposition",'inline; filename="identity-card.pdf"').send(file.content);
}));

router.use("/admin",adminOnly);
router.post("/admin/verify",rateLimit({windowMs:60000,limit:30,standardHeaders:"draft-7",legacyHeaders:false}),
  endpoint(async (req,res) => {
    const reference = typeof req.body?.reference === "string" ? req.body.reference.trim() : "";
    const match = /^GHHF-ID:([A-Za-z0-9_-]{43})$/.exec(reference);
    if (!match) throw fail(400,"Scan or enter a GHHF-ID verification reference.");
    const {rows:[card]} = await db.query(
      "SELECT id,owner_id,role_code,version,status FROM identity_cards WHERE verification_key=$1",[match[1]]);
    if (!card) return res.status(404).json({valid:false});
    const profile = await loadProfile(db,card.owner_id);
    const valid = Boolean(profile?.eligible && profile.card_id === card.id &&
      profile.card_status === "issued" && profile.role_code === card.role_code);
    res.json({valid,status:valid ? "issued" : card.status === "issued" ? "inactive" : card.status,
      role:card.role_code,version:card.version});
  }));
router.patch("/admin/:id/profile",endpoint(async (req,res) => {
  const owner = validId(req.params.id);
  const {dateOfBirth,residentialAddress} = req.body ?? {};
  const reason = reasonFrom(req);
  if (dateOfBirth === undefined && residentialAddress === undefined ||
      dateOfBirth !== undefined && !validBirthDate(dateOfBirth) ||
      residentialAddress !== undefined && (typeof residentialAddress !== "string" ||
        !residentialAddress.trim() || residentialAddress.length > 500)) {
    throw fail(400,"Supply a genuine date of birth or a nonempty residential address.");
  }
  await transaction(async (client) => {
    const profile = await lockedProfile(client,owner);
    if (dateOfBirth !== undefined) {
      const table = profile.role_code === "MEMBER" ? "member_profiles" : "users";
      const id = table === "users" ? "id" : "user_id";
      await client.query(`UPDATE ${table} SET date_of_birth=$2 WHERE ${id}=$1`,[owner,dateOfBirth]);
    }
    if (residentialAddress !== undefined) {
      const table = {MEMBER:"member_profiles",EMPLOYEE:"employee_profiles",AGENT:"agent_profiles",
        SUB_AGENT:"agent_profiles",SUB_ADMIN:"users"}[profile.role_code];
      const column = table === "users" ? "residential_address" : "address";
      const id = table === "users" ? "id" : "user_id";
      await client.query(`UPDATE ${table} SET ${column}=$2 WHERE ${id}=$1`,[owner,residentialAddress.trim()]);
    }
    await audit(client,req.user.id,owner,"IDENTITY_CARD_PROFILE_CORRECTED",{
      reason,dateOfBirthUpdated:dateOfBirth !== undefined,addressUpdated:residentialAddress !== undefined
    });
  });
  queueApprovedIdentityCard(owner,req.user.id);
  res.json({updated:true});
}));
router.get("/admin",endpoint(async (req,res) => {
  const role = req.query.role || "";
  const status = req.query.status || "";
  if (role && !roles.includes(role) || !["","ready","pending","revoked"].includes(status)) throw fail(400,"Invalid filter.");
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0,150) : "";
  const page = Math.max(1,Math.min(100000,Math.floor(Number(req.query.page)) || 1));
  const filter = ` FROM people WHERE ($1='' OR role_code=$1)
    AND ($2='' OR state=$2 OR ($2='pending' AND state NOT IN ('ready','revoked')))
    AND ($3='' OR strpos(lower(full_name),lower($3))>0 OR strpos(lower(number),lower($3))>0)`;
  const [list,count,overview,template] = await Promise.all([
    db.query(profiles + ` SELECT id,full_name,number,role_code,designation,state,missing,
      birth_date IS NOT NULL AS "hasBirthDate",nullif(btrim(residential_address),'') IS NOT NULL AS "hasAddress",
      coalesce(card_id,legacy_id) AS "cardId",coalesce(version,legacy_version) AS version,
      coalesce(issued_at,legacy_issued_at) AS "issuedAt",template_version AS "templateVersion"` + filter +
      " ORDER BY full_name,id LIMIT 25 OFFSET $4",[role,status,search,(page-1)*25]),
    db.query(profiles + " SELECT count(*)::int AS total" + filter,[role,status,search]),
    db.query(profiles + ` SELECT role_code,count(*) FILTER (WHERE eligible)::int AS eligible,
      count(*) FILTER (WHERE card_status='issued' OR (card_status IS NULL AND legacy_status='issued'))::int AS issued,
      count(*) FILTER (WHERE NOT active OR NOT approved)::int AS pending,
      count(*) FILTER (WHERE state='revoked')::int AS revoked,
      count(*) FILTER (WHERE cardinality(missing)>0)::int AS incomplete FROM people GROUP BY role_code`),
    latestSettings(db)
  ]);
  res.json({items:list.rows,total:count.rows[0].total,overview:overview.rows,
    ...template,missingBranding:missingBranding(template.settings)});
}));
function parseSettings(body, draft = false) {
  const settings = {rendererRevision};
  for (const field of brandingFields) {
    const value = body?.[field] ?? "";
    if (typeof value !== "string" || value.length > (field === "logo" ? 1000000 : 180))
      throw fail(400,"Invalid branding value.");
    settings[field] = value.trim();
  }
  if (settings.logo && !logoPattern.test(settings.logo))
    throw fail(400,"Use a PNG, JPEG or WebP data URL for the optional logo.");
  settings.terms = {};
  for (const role of roles) {
    const terms = body?.terms?.[role] ?? [];
    if (!Array.isArray(terms) || terms.length > 5 || terms.some((term) => typeof term !== "string" || term.length > 100))
      throw fail(400,"Supply up to five approved terms per role, with up to 100 characters per term.");
    settings.terms[role] = terms.map((term) => term.trim()).filter(Boolean);
  }
  if (!draft && body?.verificationBase) {
    try {
      const base = new URL(body.verificationBase);
      const site = new URL(settings.website);
      if (body.publicEndpointVerified !== true || base.protocol !== "https:" || base.origin !== site.origin ||
        base.username || base.password || base.search || base.hash || base.pathname !== "/api/identity-cards/verify") throw Error();
      settings.verificationBase = base.href;
    } catch { throw fail(400,"Confirm a verified HTTPS verification endpoint on the approved website origin."); }
  }
  return settings;
}
router.put("/admin/settings",endpoint(async (req,res) => {
  const settings = parseSettings(req.body);
  const result = await transaction(async (client) => {
    await client.query("LOCK TABLE identity_card_templates IN SHARE ROW EXCLUSIVE MODE");
    const current = await latestSettings(client);
    if (JSON.stringify(Object.entries(current.settings).sort()) === JSON.stringify(Object.entries(settings).sort()))
      return current.version;
    const {rows:[newTemplate]} = await client.query(
      "INSERT INTO identity_card_templates(settings,approved_by) VALUES($1,$2) RETURNING version",
      [JSON.stringify(settings),req.user.id]);
    await audit(client,req.user.id,null,"IDENTITY_CARD_BRANDING_UPDATED",{version:newTemplate.version});
    return newTemplate.version;
  });
  res.json({version:result});
}));
router.post("/admin/preview/:role",endpoint(async (req,res) => {
  const {role} = req.params;
  if (!roles.includes(role)) throw fail(404,"Identity card template unavailable.");
  const settings = parseSettings(req.body,true);
  const pdf = await renderIdentityCard({role_code:role,full_name:"Template preview"},settings,null,{draft:true});
  res.type("application/pdf").send(pdf);
}));
router.get("/admin/:id/history",endpoint(async (req,res) => {
  const id = validId(req.params.id);
  const [cards,events] = await Promise.all([
    db.query(`SELECT id,version,status,issued_at,template_version FROM identity_cards WHERE owner_id=$1
      UNION ALL SELECT id,version,document_status,issued_at,NULL FROM employee_documents
      WHERE employee_id=$1 AND document_type='id_card' AND content IS NOT NULL ORDER BY version DESC`,[id]),
    db.query("SELECT actor_id,action,metadata,created_at FROM audit_logs WHERE entity_type='identity_card' AND entity_id=$1 ORDER BY id DESC LIMIT 100",[id])
  ]);
  res.json({cards:cards.rows,events:events.rows});
}));
router.post("/admin/:id/:action",endpoint(async (req,res) => {
  const {id,action} = req.params;
  const reason = reasonFrom(req);
  if (action === "revoke") {
    return res.json(await transaction(async (client) => {
      const p = await lockedProfile(client,id);
      if (p.card_status === "issued") await client.query("UPDATE identity_cards SET status='revoked' WHERE id=$1",[p.card_id]);
      else if (!p.card_id && p.legacy_status === "issued") await client.query(
        "UPDATE employee_documents SET document_status='revoked',updated_at=now() WHERE id=$1",[p.legacy_id]);
      else throw fail(409,"No issued card is available to revoke.");
      await audit(client,req.user.id,id,"IDENTITY_CARD_REVOKED",{reason,version:p.version ?? p.legacy_version});
      return {state:"revoked"};
    }));
  }
  if (!["regenerate","reissue"].includes(action)) throw fail(404,"Identity card action unavailable.");
  return res.json(await generate(id,req.user.id,action,reason));
}));
export default router;
