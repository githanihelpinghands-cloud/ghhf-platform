import {validWebsitePublication} from './publicWebsite.js';
import express from "express";
import crypto from "node:crypto";
import { db as pool } from "./db.js";
import { authenticate, protectedAuthentication } from "./auth.js";
import { includeQaFixtures } from "./qaFixtures.js";

const router = express.Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODULES = new Set([
    "claims", "withdrawals", "benefits", "his-claims", "events",
    "event-bookings", "event-attendance", "complaints", "benefit-rules",
    "broadcasts", "broadcast-providers", "cms", "global-settings",
    "user-permissions", "activity"
]);
const DELEGABLE_MODULES = new Set([
    "claims", "withdrawals", "benefits", "his-claims", "events",
    "event-bookings", "complaints", "broadcasts", "activity"
]);
const MEDIA_TYPES = new Set(["image/jpeg","image/png","image/webp","application/pdf"]);
const MEDIA_LIMIT = 5 * 1024 * 1024;
export function hasValidMediaSignature(buffer,mimeType) {
    if(mimeType==="image/jpeg")return buffer.length>=3&&buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff;
    if(mimeType==="image/png")return buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    if(mimeType==="image/webp")return buffer.length>=12&&buffer.toString("ascii",0,4)==="RIFF"&&buffer.toString("ascii",8,12)==="WEBP";
    if(mimeType==="application/pdf")return buffer.subarray(0,5).toString("ascii")==="%PDF-";
    return false;
}
const ADMIN_ONLY = new Set([
    "benefit-rules", "broadcast-providers", "cms", "global-settings",
    "user-permissions"
]);
const SELF_REQUEST_MODULES = new Set(["claims", "withdrawals", "his-claims"]);
const SELF_REQUEST_ROLES = new Set(["MEMBER", "AGENT", "SUB_AGENT", "EMPLOYEE", "SUB_ADMIN"]);
const SELF_BOOKING_MODULES = new Set(["event-bookings"]);
const HISTORY_ACTIONS = new Set([
    "submit", "approve", "reject", "publish", "unpublish",
    "resolve", "archive", "verify", "cancel", "reopen"
]);
const PRIVATE_EVIDENCE_MODULES = new Set(["claims","complaints"]);
const CLOSURE_POLICIES = new Set(["death-claim","event-cancellation","complaint-reopening"]);

function isDeathClaim(payload) {
    return String(payload.claimType || payload.claim_type || "").toUpperCase() === "DEATH";
}

async function closurePolicy(client,key) {
    const result=await client.query(
        "SELECT configuration FROM workspace_closure_policies WHERE policy_key=$1 FOR SHARE",[key]);
    return result.rows[0]?.configuration;
}

router.use(authenticate);

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function route(handler) {
    return async (req, res, next) => {
        try {
            await handler(req, res);
        } catch (error) {
            if(error.code==="P1201")return res.status(409).json({message:"Status changed. Reload before continuing."});
            if(error.code==="P1202")return res.status(409).json({message:"A published page already uses this slug"});
            if(error.code==="P1203")return res.status(404).json({message:"CMS media not found"});
            if(error.code==="P1204")return res.status(409).json({message:"Archived CMS media is read-only"});
            if(error.code==="P1205")return res.status(409).json({message:"Unpublish all public content using this media before withdrawing it"});
            if(error.code==="P1191")return res.status(409).json({message:"Draft changed. Reload before saving."});
            if(error.code==="P1192")return res.status(400).json({message:"Select available CMS media of the correct type and visibility."});
            if (error.code === "23505") {
                return res.status(409).json({ message: "A matching record already exists" });
            }
            if (error.code === "23503") {
                return res.status(409).json({ message: "A referenced record is unavailable" });
            }
            if (["23514", "22P02", "22007", "22008", "22023"].includes(error.code)) {
                return res.status(400).json({ message: "Invalid workspace record" });
            }
            if (error.type === "entity.too.large" || error.status === 413) {
                return res.status(413).json({message:"Workspace file exceeds the 5 MB limit"});
            }
            if (error.status) return res.status(error.status).json({ message: error.message });
            next(error);
        }
    };
}

function moduleKey(value) {
    if (!MODULES.has(value)) fail(404, "Workspace module not found");
    return value;
}

function recordId(value) {
    if (!UUID.test(String(value || ""))) fail(400, "Invalid record identifier");
    return value;
}

function object(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        fail(400, `${label} must be a JSON object`);
    }
    return value;
}

function allowFields(value, allowed) {
    const unknown = Object.keys(value).find((key) => !allowed.has(key));
    if (unknown) fail(400, `Unsupported field: ${unknown}`);
}

function string(value, label, max, required = false) {
    if (value != null && typeof value !== "string") fail(400, `Invalid ${label}`);
    const result = (value || "").trim();
    if (result.length > max || (required && !result)) fail(400, `Invalid ${label}`);
    return result || null;
}

function dateOnly(value, label) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        fail(400, `Invalid ${label}`);
    }
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        fail(400, `Invalid ${label}`);
    }
    return value;
}

function dateTime(value, label) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.length > 40 || Number.isNaN(Date.parse(value))) {
        fail(400, `Invalid ${label}`);
    }
    return new Date(value).toISOString();
}

function assertPayload(payload) {
    object(payload, "payload");
    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 512 * 1024) {
        fail(413, "Workspace payload is too large");
    }
    for (const key of ["status", "owner", "assignedTo", "requestRole"]) {
        if (Object.hasOwn(payload, key)) fail(400, `The ${key} field is managed by the server`);
    }
    return payload;
}

function assertBroadcastDisabled(module, payload) {
    if (module === "broadcast-providers" &&
        ((payload.enabled != null && payload.enabled !== false) ||
         (payload.active != null && payload.active !== false))) {
        fail(409, "Broadcast providers are disabled");
    }
}

async function saveCmsDraft(client,req,old,title,payload,due,starts,ends) {
    const {rows:[row]}=await client.query(
        "SELECT * FROM ghhf_workspace.save_cms_draft($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)",
        [req.user.id,req.sessionId,old?.id,old?.updated_at,title,JSON.stringify(payload),due,starts,ends]);
    return row;
}

async function validateCmsPayload(client,module,payload,protectedDraft=false) {
    if(module!=="cms")return;
    if(payload.website_visibility==='PUBLIC_WEBSITE'&&!validWebsitePublication(payload)){
        fail(400,'Public website content requires a supported collection, valid page slug, summary and body');
    }
    if(!protectedDraft){
    for(const imageId of [payload.website_public_image_id,payload.website_mobile_image_id].filter(Boolean)){
        const image=await client.query(
            "SELECT 1 FROM workspace_media WHERE id=$1 AND module_key='cms' AND mime_type IN ('image/png','image/jpeg','image/webp') AND archived_at IS NULL AND visibility<>'PRIVATE' FOR SHARE",
            [imageId]);
        if(!image.rowCount)fail(400,"Select an existing CMS image approved for public publication");
    }
    if(payload.website_public_pdf_id){
        const document=await client.query(
            "SELECT 1 FROM workspace_media WHERE id=$1 AND module_key='cms' AND mime_type='application/pdf' AND archived_at IS NULL AND visibility<>'PRIVATE' FOR SHARE",
            [payload.website_public_pdf_id]);
        if(!document.rowCount)fail(400,"Select an existing CMS PDF approved for public certification display");
    }
    }
    const type=payload.content_type;
    if(type!=null&&!["PAGE","PROJECT","TESTIMONIAL","CONTACT","CERTIFICATION","ACHIEVEMENT","SLIDER"].includes(type)) {
        fail(400,"Invalid CMS content type");
    }
    if(payload.private_media_id!=null&&payload.private_media_id!=="") {
        recordId(payload.private_media_id);
        if(protectedDraft)return;
        const media=await client.query(
            "SELECT 1 FROM workspace_media WHERE id=$1 AND module_key='cms' AND archived_at IS NULL FOR SHARE",
            [payload.private_media_id]
        );
        if(!media.rowCount)fail(400,"Private CMS media reference was not found");
    }
}

async function validateBroadcastPayload(client,module,payload) {
    if(module!=="broadcasts")return payload;
    const roles=["ADMIN","SUB_ADMIN","EMPLOYEE","MEMBER","AGENT","SUB_AGENT"];
    const rawRoles=payload.audience_roles??[];
    const audienceRoles=Array.isArray(rawRoles)?rawRoles:
        typeof rawRoles==="string"?rawRoles.split(",").map(value=>value.trim()).filter(Boolean):null;
    if(!audienceRoles||audienceRoles.length>6||
        audienceRoles.some(role=>typeof role!=="string"||!roles.includes(role.toUpperCase()))) {
        fail(400,"Invalid broadcast audience roles");
    }
    const rawRecipients=payload.recipient_ids??[];
    const recipientIds=Array.isArray(rawRecipients)?rawRecipients:
        typeof rawRecipients==="string"?rawRecipients.split(",").map(value=>value.trim()).filter(Boolean):null;
    if(!recipientIds||recipientIds.length>500||
        recipientIds.some(id=>!UUID.test(String(id)))) {
        fail(400,"Broadcast recipients must be valid user identifiers");
    }
    if(String(payload.audience||"").toUpperCase()==="SELECTED_USERS"&&!recipientIds.length) {
        fail(400,"Selected-user broadcasts require at least one recipient");
    }
    if(recipientIds.length) {
        const recipients=await client.query(
            "SELECT count(*)::int AS total FROM users WHERE active=TRUE AND id=ANY($1::uuid[])",
            [recipientIds]
        );
        if(recipients.rows[0].total!==recipientIds.length) {
            fail(400,"One or more broadcast recipients are inactive or unavailable");
        }
    }
    if(payload.message!=null&&
        (typeof payload.message!=="string"||payload.message.length>10000)) {
        fail(400,"Broadcast message exceeds the 10,000 character limit");
    }
    if(payload.scheduled_at!=null) {
        const scheduled=dateTime(payload.scheduled_at,"broadcast schedule");
        if(Date.parse(scheduled)<Date.now())fail(400,"Broadcast schedule must be in the future");
        payload={...payload,scheduled_at:scheduled};
    }
    return {...payload,audience_roles:audienceRoles,recipient_ids:recipientIds};
}

function requestScope(module, role) {
    return (SELF_REQUEST_MODULES.has(module) || SELF_BOOKING_MODULES.has(module)) &&
        SELF_REQUEST_ROLES.has(role);
}

function isAdmin(req) {
    return req.user.role_code === "ADMIN";
}

function isSelfRequest(req, module) {
    return requestScope(module, req.user.role_code);
}

async function permitted(req, module, capability) {
    if (isAdmin(req)) return true;
    if (ADMIN_ONLY.has(module) || module === "event-attendance") return false;
    if (isSelfRequest(req, module)) return capability === "read" || capability === "write";
    if (!["SUB_ADMIN", "EMPLOYEE"].includes(req.user.role_code)) return false;
    const result = await pool.query(
        `SELECT 1 FROM user_permissions WHERE user_id=$1 AND permission_code=$2`,
        [req.user.id, `workspace.${module}.${capability}`]
    );
    return result.rowCount > 0;
}

async function requireAccess(req, module, capability) {
    if (ADMIN_ONLY.has(module) && !isAdmin(req)) fail(403, "Administrator access required");
    if (module === "event-attendance" && !isAdmin(req)) {
        fail(403, "Event attendance is restricted to administrators");
    }
    if (!(await permitted(req, module, capability))) fail(403, "Workspace permission required");
}

async function transaction(work) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout='5s'");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

function snapshot(row) {
    if (!row) return null;
    return {
        id: row.id,
        module_key: row.module_key,
        title: row.title,
        payload: row.payload,
        status: row.status,
        owner: row.owner,
        assigned_to: row.assigned_to,
        due_date: row.due_date,
        starts_at: row.starts_at,
        ends_at: row.ends_at
    };
}

async function history(client, row, actor, action, previous = null, reason = null) {
    await client.query(
        `INSERT INTO workspace_history
            (record_id,module_key,actor_id,action,old_value,new_value,reason)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)`,
        [
            row.id,
            row.module_key,
            actor,
            action.toUpperCase(),
            previous ? JSON.stringify(snapshot(previous)) : null,
            JSON.stringify(snapshot(row)),
            reason
        ]
    );
}

async function readRecord(req, module, id, lock = false, client = pool) {
    if(protectedAuthentication&&!lock) {
        const {rows:[result]}=await client.query(
            "SELECT ghhf_workspace.records($1,$2,$3,$4,NULL,NULL,1,0,$5) AS result",
            [req.user.id,req.sessionId,module,id,includeQaFixtures(req)]);
        const [record]=result.result.rows;
        if(!record) fail(404,"Workspace record not found");
        return record;
    }
    const result = await client.query(
        `SELECT * FROM workspace_records
         WHERE module_key=$1 AND id=$2
           AND ($3::boolean OR owner=$4)
         ${lock ? "FOR UPDATE" : ""}`,
        [module, id, !isSelfRequest(req, module), req.user.id]
    );
    if (!result.rowCount) fail(404, "Workspace record not found");
    return result.rows[0];
}

function validateRequest(module, role, payload) {
    if (SELF_BOOKING_MODULES.has(module)) return payload;
    if (!SELF_REQUEST_MODULES.has(module)) return payload;
    if (!SELF_REQUEST_ROLES.has(role)) fail(403, "This account role cannot submit this request");
    if (payload.requestRole != null && payload.requestRole !== role) {
        fail(403, "Request role does not match the current account role");
    }

    const allowedClaimTypes = new Set(["DEATH", "HIS", "BENEFIT"]);
    if (module === "claims" || module === "his-claims") {
        if (module === "his-claims" && (Object.hasOwn(payload,"amount") ||
            Object.hasOwn(payload,"calculationAmount"))) {
            fail(400,"HIS claim values must be calculated from an ADMIN-approved rule");
        }
        const claimType = payload.claimType == null
            ? (module === "his-claims" ? "HIS" : null)
            : string(payload.claimType, "claim type", 30, true).toUpperCase();
        if (claimType && !allowedClaimTypes.has(claimType)) fail(400, "Invalid claim type");
        if (module === "his-claims" && claimType !== "HIS") fail(400, "HIS claims require claimType HIS");
        return {
            ...payload,
            ...(claimType ? { claimType } : {}),
            requestRole: role
        };
    }

    const expectedType = role === "MEMBER" ? "CUSTOMER" : "AGENT";
    const requestType = payload.requestType == null
        ? expectedType
        : string(payload.requestType, "withdrawal type", 20, true).toUpperCase();
    if (requestType !== expectedType) fail(403, "Withdrawal type does not match the account role");
    return { ...payload, requestType, requestRole: role };
}

async function ensureEventBooking(client, eventId, payload, ownerId) {
    if (!UUID.test(String(eventId || ""))) fail(400, "A valid eventId is required");
    const eventResult = await client.query(
        `SELECT * FROM workspace_records
         WHERE id=$1 AND module_key='events' FOR UPDATE`,
        [eventId]
    );
    if (!eventResult.rowCount) fail(404, "Event not found");
    const event = eventResult.rows[0];
    if (event.status !== "PUBLISHED") fail(409, "Only published events can accept bookings");
    const capacity = Number(event.payload?.capacity);
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
        fail(409, "Event capacity is not configured");
    }
    const duplicate = await client.query(
        `SELECT 1 FROM workspace_records
         WHERE module_key='event-bookings' AND owner=$1
           AND payload->>'eventId'=$2
           AND status NOT IN ('REJECTED','ARCHIVED')
         LIMIT 1`,
        [ownerId, eventId]
    );
    if (duplicate.rowCount) fail(409, "This account already has a booking for the event");
    const countResult = await client.query(
        `SELECT count(*)::int AS total
         FROM workspace_records
         WHERE module_key='event-bookings'
           AND payload->>'eventId'=$1
           AND status NOT IN ('REJECTED','ARCHIVED')`,
        [eventId]
    );
    if (countResult.rows[0].total >= capacity) fail(409, "Event capacity has been reached");
    return payload;
}

async function applyPermissionChange(client, payload, actorId) {
    const action = string(payload.action, "permission action", 10, true).toUpperCase();
    if (!["GRANT", "REVOKE"].includes(action)) {
        fail(400, "Permission action must be GRANT or REVOKE");
    }
    if (!UUID.test(String(payload.userId || ""))) fail(400, "Invalid permission recipient");
    const permissionCode = string(payload.permissionCode, "permission code", 120, true);
    const match = /^workspace\.([a-z0-9-]+)\.(read|write|approve)$/.exec(permissionCode);
    if (!match || !DELEGABLE_MODULES.has(match[1])) {
        fail(400, "Permission is outside the delegable workspace catalog");
    }
    const reason = string(payload.reason, "reason", 500, true);
    const recipient = await client.query(
        `SELECT id,role_code FROM users WHERE id=$1 AND active=TRUE FOR UPDATE`,
        [payload.userId]
    );
    if (!recipient.rowCount || !["SUB_ADMIN", "EMPLOYEE"].includes(recipient.rows[0].role_code)) {
        fail(400, "Workspace permissions may only be assigned to active SUB_ADMIN or EMPLOYEE users");
    }
    const knownPermission = await client.query(
        `SELECT 1 FROM permissions WHERE code=$1`,
        [permissionCode]
    );
    if (!knownPermission.rowCount) fail(400, "Unknown workspace permission");

    if (action === "GRANT") {
        await client.query(
            `INSERT INTO user_permissions(user_id,permission_code,granted_by)
             VALUES ($1,$2,$3) ON CONFLICT (user_id,permission_code) DO NOTHING`,
            [payload.userId, permissionCode, actorId]
        );
    } else {
        await client.query(
            `DELETE FROM user_permissions WHERE user_id=$1 AND permission_code=$2`,
            [payload.userId, permissionCode]
        );
    }
    await client.query(
        `INSERT INTO permission_history
            (user_id,permission_code,action,changed_by,reason)
         VALUES ($1,$2,$3,$4,$5)`,
        [payload.userId, permissionCode, action, actorId, reason]
    );
    return { ...payload, action, permissionCode, reason };
}

async function ensureEventAttendance(client, payload) {
    if (!UUID.test(String(payload.bookingId || ""))) {
        fail(400, "A valid bookingId is required");
    }
    const bookingResult = await client.query(
        `SELECT * FROM workspace_records
         WHERE id=$1 AND module_key='event-bookings' FOR UPDATE`,
        [payload.bookingId]
    );
    if (!bookingResult.rowCount) fail(404, "Event booking not found");
    const booking = bookingResult.rows[0];
    if (booking.status !== "APPROVED" && booking.status !== "BOOKED") {
        fail(409, "Attendance requires an approved booking");
    }
    const duplicate = await client.query(
        `SELECT 1 FROM workspace_records
         WHERE module_key='event-attendance'
           AND payload->>'bookingId'=$1
         LIMIT 1`,
        [booking.id]
    );
    if (duplicate.rowCount) fail(409, "Attendance is already recorded for this booking");
    return { ...payload, eventId: booking.payload.eventId };
}

async function validateEventCapacity(client, row, payload) {
    if (row.module_key !== "events") return;
    const capacity = Number(payload.capacity);
    if (payload.capacity != null && (!Number.isSafeInteger(capacity) || capacity < 1)) {
        fail(400, "Event capacity must be a positive whole number");
    }
    if (payload.capacity == null) return;
    const countResult = await client.query(
        `SELECT count(*)::int AS total
         FROM workspace_records
         WHERE module_key='event-bookings'
           AND payload->>'eventId'=$1
           AND status NOT IN ('REJECTED','ARCHIVED')`,
        [row.id]
    );
    if (countResult.rows[0].total > capacity) {
        fail(409, "Capacity cannot be lower than existing bookings");
    }
}

router.get("/settings/closure-policies", route(async (req,res) => {
    if(!isAdmin(req))fail(403,"Administrator access required");
    const {rows}=await pool.query("SELECT policy_key,configuration,updated_at FROM workspace_closure_policies ORDER BY policy_key");
    res.json({rows});
}));

router.put("/settings/closure-policies/:key", route(async (req,res) => {
    if(!isAdmin(req))fail(403,"Administrator access required");
    const key=req.params.key;
    if(!CLOSURE_POLICIES.has(key))fail(404,"Policy not found");
    const reason=string(req.body?.reason,"policy approval reference",500,true);
    const configuration=object(req.body?.configuration,"configuration");
    if(typeof configuration.enabled!=="boolean")fail(400,"Select whether this policy is enabled");
    if(key==="death-claim") {
        allowFields(configuration,new Set(["enabled","eligibility","amount"]));
        if(configuration.enabled) {
            string(configuration.eligibility,"eligibility criteria",2000,true);
            const amount=String(configuration.amount??"");
            if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0)fail(400,"Enter an approved positive amount");
        }
    } else allowFields(configuration,new Set(["enabled"]));
    const row=await transaction(async client=>{
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["workspace-policy:"+key]);
        const previous=await closurePolicy(client,key);
        const {rows:[saved]}=await client.query(
            `INSERT INTO workspace_closure_policies(policy_key,configuration,updated_by)
             VALUES($1,$2,$3) ON CONFLICT(policy_key) DO UPDATE SET configuration=excluded.configuration,
             updated_by=excluded.updated_by,updated_at=now() RETURNING policy_key,configuration,updated_at`,
            [key,configuration,req.user.id]);
        await client.query(
            `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
             VALUES($1,'WORKSPACE_POLICY_UPDATED','workspace_closure_policy',$2,$3)`,
            [req.user.id,key,{reason,previous,configuration}]);
        return saved;
    });
    res.json(row);
}));

async function evidenceRecord(req,client=pool,lock=false) {
    const module=req.params.module;
    if(!PRIVATE_EVIDENCE_MODULES.has(module))fail(404,"Evidence workspace not found");
    await requireAccess(req,module,lock?"write":"read");
    const row=await readRecord(req,module,recordId(req.params.id),lock,client);
    if(module==="claims"&&!isDeathClaim(row.payload))fail(404,"Evidence workspace not found");
    if(module==="complaints"&&!isAdmin(req)&&![row.owner,row.assigned_to].includes(req.user.id))fail(404,"Workspace record not found");
    return row;
}

router.get("/:module/:id/evidence", route(async (req,res)=>{
    const row=await evidenceRecord(req);
    const result=await pool.query(
        `SELECT id,original_name,mime_type,octet_length(file_data) AS file_size,sha256,created_at
         FROM workspace_private_evidence WHERE record_id=$1 ORDER BY created_at,id`,[row.id]);
    res.json({rows:result.rows});
}));

router.post("/:module/:id/evidence",express.raw({type:[...MEDIA_TYPES],limit:MEDIA_LIMIT}),route(async(req,res)=>{
    const mime=String(req.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
    if(!MEDIA_TYPES.has(mime)||!Buffer.isBuffer(req.body)||!hasValidMediaSignature(req.body,mime))fail(415,"Upload a valid image or PDF");
    const fileName=String(req.get("X-File-Name")||"").replace(/[\\/\u0000-\u001f\u007f]/g,"_").trim().slice(0,255);
    if(!fileName)fail(400,"A file name is required");
    const digest=crypto.createHash("sha256").update(req.body).digest("hex");
    const saved=await transaction(async client=>{
        const row=await evidenceRecord(req,client,true);
        if(!(row.module_key==="claims"?["DRAFT"]:["DRAFT","OPEN","SUBMITTED","APPROVED"]).includes(row.status)) {
            fail(409,"Evidence cannot be changed at this stage");
        }
        const {rows:[file]}=await client.query(
            `INSERT INTO workspace_private_evidence(record_id,module_key,original_name,mime_type,file_data,sha256,uploaded_by)
             VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(record_id,sha256) DO NOTHING
             RETURNING id,original_name,mime_type,sha256,created_at`,
            [row.id,row.module_key,fileName,mime,req.body,digest,req.user.id]);
        if(!file)fail(409,"This evidence is already attached");
        await client.query(
            `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
             VALUES($1,'WORKSPACE_EVIDENCE_UPLOADED','workspace_record',$2,$3)`,
            [req.user.id,row.id,{fileId:file.id,sha256:digest}]);
        return file;
    });
    res.status(201).json(saved);
}));

router.get("/:module/:id/evidence/:fileId",route(async(req,res)=>{
    const row=await evidenceRecord(req);
    const {rows:[file]}=await pool.query(
        "SELECT * FROM workspace_private_evidence WHERE record_id=$1 AND id=$2",
        [row.id,recordId(req.params.fileId)]);
    if(!file)fail(404,"Evidence file not found");
    res.attachment(file.original_name).set({
        "Content-Type":file.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"
    }).send(file.file_data);
}));

router.get("/cms/media", route(async (req,res) => {
    await requireAccess(req,"cms","read");
    const result = await pool.query(
         `SELECT media.id,media.original_name,media.mime_type,media.file_size,media.sha256,media.uploaded_by,media.created_at,
                media.title,media.description,media.alt_text,media.category,media.visibility,media.archived_at,
                usage.references,usage.published_references
         FROM workspace_media media
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS references,
                  count(*) FILTER (WHERE record.status='PUBLISHED' AND record.payload->>'website_visibility'='PUBLIC_WEBSITE'
                    AND media.id::text IN (record.payload->>'website_mobile_image_id',record.payload->>'website_public_image_id',record.payload->>'website_public_pdf_id'))::int AS published_references
           FROM workspace_records record
           WHERE record.module_key='cms' AND media.id::text IN (
             record.payload->>'private_media_id',record.payload->>'website_mobile_image_id',record.payload->>'website_public_image_id',record.payload->>'website_public_pdf_id')
         ) usage
         WHERE media.module_key='cms' ORDER BY media.created_at DESC LIMIT 200`
    );
    res.json({rows:result.rows});
}));

router.post(
    "/cms/media",
    express.raw({type:[...MEDIA_TYPES],limit:MEDIA_LIMIT}),
    route(async (req,res) => {
        await requireAccess(req,"cms","write");
        const mimeType=String(req.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
        if(!MEDIA_TYPES.has(mimeType))fail(415,"Only approved images and PDF documents are accepted");
        if(!Buffer.isBuffer(req.body)||req.body.length<1||req.body.length>MEDIA_LIMIT) {
            fail(400,"A non-empty image or PDF under 5 MB is required");
        }
        if(!hasValidMediaSignature(req.body,mimeType)) {
            fail(415,"File contents do not match the declared media type");
        }
        const inputName=String(req.get("X-File-Name")||"").trim();
        const fileName=inputName.replace(/[\\/\u0000-\u001f\u007f]/g,"_").slice(0,255);
        if(!fileName)fail(400,"A valid file name is required");
        if(protectedAuthentication){
            const {rows:[{result}]}=await pool.query(
                "SELECT ghhf_workspace.store_cms_media($1,$2,$3,$4,$5) AS result",
                [req.user.id,req.sessionId,fileName,mimeType,req.body]);
            return res.status(result.created?201:200).json(result.item);
        }
        const digest=crypto.createHash("sha256").update(req.body).digest("hex");
        const inserted=await pool.query(
            `INSERT INTO workspace_media
             (module_key,original_name,mime_type,file_data,file_size,sha256,uploaded_by)
             VALUES('cms',$1,$2,$3,$4,$5,$6)
             ON CONFLICT (module_key,sha256) DO NOTHING
             RETURNING id,original_name,mime_type,file_size,sha256,created_at`,
            [fileName,mimeType,req.body,req.body.length,digest,req.user.id]
        );
        if(!inserted.rowCount){
            const existing=await pool.query(
                "SELECT id,original_name,mime_type,file_size,sha256,created_at,archived_at FROM workspace_media WHERE module_key='cms' AND sha256=$1",
                [digest]
            );
            if(!existing.rowCount||existing.rows[0].archived_at)fail(409,"The matching CMS file cannot be reused");
            return res.status(200).json(existing.rows[0]);
        }
        await pool.query(
            `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
             VALUES($1,'CMS_MEDIA_UPLOADED','workspace_media',$2,$3::jsonb)`,
            [req.user.id,inserted.rows[0].id,JSON.stringify({sha256:digest,mimeType})]
        );
        res.status(201).json(inserted.rows[0]);
    })
);

router.patch("/cms/media/:id", route(async (req,res) => {
    await requireAccess(req,"cms","write");
    const id=recordId(req.params.id);
    const body=req.body??{};
    const title=string(body.title,"media title",180,true);
    const description=string(body.description,"media description",1000);
    const alt=string(body.alt_text,"alternative text",180);
    const category=string(body.category,"media category",80);
    const visibility=body.visibility;
    if(!["INHERIT","PRIVATE","PUBLIC_ELIGIBLE"].includes(visibility))fail(400,"Invalid media classification");
    const item=await transaction(async(client)=>{
        if(protectedAuthentication){
            const {rows:[row]}=await client.query(
                "SELECT ghhf_workspace.cms_media_change($1,$2,$3,$4,$5,$6,$7,$8,$9) AS item",
                [req.user.id,req.sessionId,id,title,description,alt,category,visibility,body.archive===true]);
            return row.item;
        }
        const {rows:[media]}=await client.query(
            "SELECT archived_at FROM workspace_media WHERE id=$1 AND module_key='cms' FOR UPDATE",[id]);
        if(!media)fail(404,"CMS media not found");
        if(media.archived_at)fail(409,"Archived CMS media is read-only");
        if(body.archive===true||visibility==="PRIVATE"){
            const published=await client.query(
                `SELECT 1 FROM workspace_records WHERE module_key='cms' AND status='PUBLISHED'
                 AND payload->>'website_visibility'='PUBLIC_WEBSITE' AND $1::text IN
                 (payload->>'website_mobile_image_id',payload->>'website_public_image_id',payload->>'website_public_pdf_id') LIMIT 1`,[id]);
            if(published.rowCount)fail(409,"Unpublish all public content using this media before withdrawing it");
        }
        const {rows:[updated]}=await client.query(
            `UPDATE workspace_media SET title=$2,description=$3,alt_text=$4,category=$5,visibility=$6,
             archived_at=CASE WHEN $7 THEN now() ELSE NULL END WHERE id=$1
             RETURNING id,title,description,alt_text,category,visibility,archived_at`,
            [id,title,description,alt,category,visibility,body.archive===true]);
        await client.query(
            `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
             VALUES($1,$2,'workspace_media',$3,$4::jsonb)`,
            [req.user.id,body.archive===true?"CMS_MEDIA_ARCHIVED":"CMS_MEDIA_UPDATED",id,JSON.stringify({visibility})]);
        return updated;
    });
    res.json(item);
}));

router.get("/cms/media/:id/file", route(async (req,res) => {
    await requireAccess(req,"cms","read");
    const id=recordId(req.params.id);
    const result=await pool.query(
        `SELECT original_name,mime_type,file_data,file_size,sha256
         FROM workspace_media WHERE id=$1 AND module_key='cms'`,
        [id]
    );
    if(!result.rowCount)fail(404,"CMS media not found");
    const media=result.rows[0];
    res.set({
        "Content-Type":media.mime_type,
        "Content-Length":String(media.file_size),
        "Content-Disposition":`attachment; filename="${media.original_name.replace(/["\\\r\n]/g,"_")}"`,
        "X-Content-Type-Options":"nosniff",
        "Cache-Control":"private, no-store",
        ETag:`"${media.sha256}"`
    });
    res.send(media.file_data);
}));

router.get("/activity", route(async (req, res) => {
    await requireAccess(req, "activity", "read");
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 20);
    if (!Number.isInteger(page) || page < 1 ||
        !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        fail(400, "Invalid pagination values");
    }
    const q = string(req.query.q, "search query", 200) || "";
    const result = await pool.query(
        `SELECT id::text AS id,action AS title,action AS status,
                entity_type,entity_id,metadata AS payload,actor_id AS owner,
                created_at
         FROM audit_logs
         WHERE ($1='' OR action ILIKE $2 OR COALESCE(entity_type,'') ILIKE $2
                OR COALESCE(entity_id,'') ILIKE $2 OR metadata::text ILIKE $2)
         ORDER BY created_at DESC,id DESC
         LIMIT $3 OFFSET $4`,
        [q,`%${q}%`,pageSize,(page-1)*pageSize]
    );
    const count = await pool.query(
        `SELECT count(*)::int AS total FROM audit_logs
         WHERE ($1='' OR action ILIKE $2 OR COALESCE(entity_type,'') ILIKE $2
                OR COALESCE(entity_id,'') ILIKE $2 OR metadata::text ILIKE $2)`,
        [q,`%${q}%`]
    );
    res.json({ rows:result.rows,total:count.rows[0].total,page,pageSize });
}));

router.get("/activity/:id/history", route(async (req,res) => {
    await requireAccess(req,"activity","read");
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) fail(400,"Invalid activity identifier");
    const result = await pool.query(
        `SELECT id::text AS id,action,actor_id,entity_type,entity_id,metadata,created_at
         FROM audit_logs WHERE id=$1`,
        [id]
    );
    if (!result.rowCount) fail(404,"Activity record not found");
    res.json([{...result.rows[0],module_key:"activity"}]);
}));

router.get("/activity/:id", route(async (req,res) => {
    await requireAccess(req,"activity","read");
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) fail(400,"Invalid activity identifier");
    const result = await pool.query(
        `SELECT id::text AS id,action AS title,action AS status,
                entity_type,entity_id,metadata AS payload,actor_id AS owner,created_at
         FROM audit_logs WHERE id=$1`,
        [id]
    );
    if (!result.rowCount) fail(404,"Activity record not found");
    res.json(result.rows[0]);
}));

router.get("/self/sub-admin/complaints",route(async(req,res)=>{
    if(req.user.role_code!=="SUB_ADMIN")fail(403,"Sub-Admin access required");
    const {rows}=await pool.query(`SELECT id,title,status,created_at,updated_at,
        payload->>'category' AS category,payload->>'resolution' AS resolution
        FROM workspace_records WHERE module_key='complaints' AND owner=$1
        ORDER BY created_at DESC,id LIMIT 100`,[req.user.id]);
    res.set("Cache-Control","no-store").json({rows});
}));

router.post("/self/sub-admin/complaints",route(async(req,res)=>{
    if(req.user.role_code!=="SUB_ADMIN")fail(403,"Sub-Admin access required");
    const body=object(req.body,"request body");
    allowFields(body,new Set(["subject","category","description"]));
    const subject=string(body.subject,"subject",200,true);
    const category=string(body.category,"category",12,true);
    const description=string(body.description,"description",3000,true);
    if(!["SERVICE","FINANCE","EVENT","OTHER"].includes(category))fail(400,"Invalid complaint category");
    const record=await transaction(async client=>{
        const {rows:[owner]}=await client.query(`SELECT u.full_name FROM users u JOIN sessions s ON s.user_id=u.id
            WHERE u.id=$1 AND u.role_code='SUB_ADMIN' AND u.active AND s.id=$2
              AND s.revoked_at IS NULL AND s.expires_at>NOW() FOR UPDATE OF u,s`,[req.user.id,req.sessionId]);
        if(!owner)fail(401,"Invalid session");
        const payload={subject,category,description,requester_name:owner.full_name,priority:"NORMAL"};
        const {rows:[item]}=await client.query(`INSERT INTO workspace_records
            (module_key,title,payload,status,owner,created_by,updated_by,submitted_at)
            VALUES('complaints',$1,$2,'SUBMITTED',$3,$3,$3,now())
            RETURNING *`,[subject,payload,req.user.id]);
        await history(client,item,req.user.id,"SUBMIT",null,null);
        return {id:item.id,title:item.title,status:item.status,created_at:item.created_at,updated_at:item.updated_at};
    });
    res.status(201).json(record);
}));
router.get("/:module", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    await requireAccess(req, module, "read");
    const page = Number(req.query.page ?? 1);
    const pageSize = Number(req.query.pageSize ?? 20);
    if (!Number.isInteger(page) || page < 1 ||
        !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        fail(400, "Invalid pagination values");
    }
    const q = string(req.query.q, "search query", 200) || "";
    const requestedStatus = string(req.query.status, "status", 20);
    const status = requestedStatus === "ALL" ? null : requestedStatus;
    if(protectedAuthentication) {
        const {rows:[result]}=await pool.query(
            "SELECT ghhf_workspace.records($1,$2,$3,NULL,$4,$5,$6,$7,$8) AS result",
            [req.user.id,req.sessionId,module,q,status,pageSize,(page-1)*pageSize,includeQaFixtures(req)]);
        return res.json({...result.result,page,pageSize});
    }
    const selfOnly = isSelfRequest(req, module);
    const deathOnly=module==="claims"&&req.query.claimType==="DEATH";
    const args = [module, selfOnly, req.user.id, `%${q}%`, status, pageSize, (page - 1) * pageSize, deathOnly];
    const where = `module_key=$1
        AND (NOT $2::boolean OR owner=$3)
        AND ($4='' OR title ILIKE $4 OR payload::text ILIKE $4)
        AND ($5::text IS NULL OR status=$5)
        AND (NOT $8::boolean OR upper(coalesce(payload->>'claimType',payload->>'claim_type',''))='DEATH')`;
    const [rows, count] = await Promise.all([
        pool.query(
            `SELECT * FROM workspace_records WHERE ${where}
             ORDER BY updated_at DESC,id LIMIT $6 OFFSET $7`,
            args
        ),
        pool.query(`SELECT count(*)::int AS total FROM workspace_records WHERE ${where.replace("$8","$6")}`, [...args.slice(0,5),deathOnly])
    ]);
    res.json({ rows: rows.rows, total: count.rows[0].total, page, pageSize });
}));

router.post("/:module", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    if (module === "activity") fail(403, "Activity records are read-only");
    await requireAccess(req, module, "write");
    const body = object(req.body, "request body");
    allowFields(body, new Set(["title", "payload", "owner", "dueDate", "startsAt", "endsAt"]));
    let payload = assertPayload(body.payload ?? {});
    if(module==="claims"&&Object.hasOwn(payload,"death_review"))fail(400,"Claim review is server controlled");
    assertBroadcastDisabled(module, payload);
    if (isSelfRequest(req, module)) payload = validateRequest(module, req.user.role_code, payload);
    if (body.owner && body.owner !== req.user.id) fail(403, "Records can only be created for the signed-in user");
    if (module === "event-attendance" && !isAdmin(req)) {
        fail(403, "Event attendance is restricted to administrators");
    }

    const titleValue = body.title ?? payload.title ?? payload.subject ??
        payload.member_name ?? payload.claimant_name ?? payload.donor_name ??
        payload.participant_name ?? payload.setting_key ?? payload.provider_name ??
        payload.userId ?? `${module} record`;
    const title = string(titleValue, "title", 200, true);
    const dueDate = dateOnly(body.dueDate, "due date");
    const startsAt = dateTime(body.startsAt, "start date");
    const endsAt = dateTime(body.endsAt, "end date");
    if (startsAt && endsAt && endsAt < startsAt) fail(400, "End date must not precede start date");
    if (module === "events" && payload.capacity != null &&
        (!Number.isSafeInteger(Number(payload.capacity)) || Number(payload.capacity) < 1)) {
        fail(400, "Event capacity must be a positive whole number");
    }

    const created = await transaction(async (client) => {
        await validateCmsPayload(client,module,payload,protectedAuthentication);
        if(module==="cms" && protectedAuthentication)
            return saveCmsDraft(client,req,null,title,payload,dueDate,startsAt,endsAt);
        payload=await validateBroadcastPayload(client,module,payload);
        if (module === "event-bookings") {
            payload = await ensureEventBooking(client, payload.eventId, payload, req.user.id);
        }
        if (module === "event-attendance") {
            payload = await ensureEventAttendance(client, payload);
        }
        const status = module === "event-bookings" ? "SUBMITTED" :
            module === "user-permissions" ? "APPROVED" : "DRAFT";
        if (module === "user-permissions") {
            payload = await applyPermissionChange(client, payload, req.user.id);
        }
        const result = await client.query(
            `INSERT INTO workspace_records
                (module_key,title,payload,status,owner,created_by,updated_by,
                 due_date,starts_at,ends_at,submitted_at)
             VALUES ($1,$2,$3::jsonb,$4,$5,$5,$5,$6,$7,$8,
                     CASE WHEN $4='SUBMITTED' THEN now() END)
             RETURNING *`,
            [
                module, title, JSON.stringify(payload), status, req.user.id,
                dueDate, startsAt, endsAt
            ]
        );
        const permissionAction = module === "user-permissions"
            ? payload.action.toUpperCase() : null;
        await history(
            client,
            result.rows[0],
            req.user.id,
            permissionAction || "CREATE",
            null,
            permissionAction ? payload.reason : null
        );
        return result.rows[0];
    });
    res.status(201).json(created);
}));

router.get("/:module/:id/history", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    const id = recordId(req.params.id);
    await requireAccess(req, module, "read");
    if(protectedAuthentication) {
        const {rows:[result]}=await pool.query("SELECT ghhf_workspace.history($1,$2,$3,$4,$5) AS result",
            [req.user.id,req.sessionId,module,id,includeQaFixtures(req)]);
        if(!result.result) fail(404,"Workspace record not found");
        return res.json(result.result);
    }
    const record = await readRecord(req, module, id);
    const result = await pool.query(
        `SELECT * FROM workspace_history WHERE record_id=$1 AND module_key=$2
         ORDER BY created_at,id`,
        [record.id, module]
    );
    res.json(result.rows);
}));

router.get("/:module/:id", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    const id = recordId(req.params.id);
    await requireAccess(req, module, "read");
    res.json(await readRecord(req, module, id));
}));

router.patch("/:module/:id", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    if (module === "activity") fail(403, "Activity records are read-only");
    const id = recordId(req.params.id);
    const body = object(req.body, "request body");
    allowFields(body, new Set(["title", "payload", "dueDate", "startsAt", "endsAt", "assignedTo"]));
    const changingAssignment = Object.hasOwn(body, "assignedTo");
    await requireAccess(req, module, changingAssignment ? "approve" : "write");
    if (body.status != null || body.owner != null) {
        fail(400, "Status and owner changes must use workflow actions");
    }

    const updated = await transaction(async (client) => {
        const cmsDraft = module==="cms" && protectedAuthentication;
        const old = await readRecord(req, module, id, !cmsDraft, client);
        if(cmsDraft && old.status!=="DRAFT")fail(409,"Only drafts may be edited here");
        if ((isSelfRequest(req, module) || (module==="claims"&&isDeathClaim(old.payload))) && old.status !== "DRAFT") {
            fail(409, "Only draft requests can be edited");
        }
        let payload = old.payload;
        if (body.payload != null) {
            const patch = assertPayload(body.payload);
            if(module==="claims"&&Object.hasOwn(patch,"death_review"))fail(400,"Claim review is server controlled");
            payload = { ...payload, ...patch };
        }
        if(module==="claims"&&isDeathClaim(old.payload)!==isDeathClaim(payload)) {
            fail(409,"Claim type cannot be changed");
        }
        if(module==='cms'&&old.status==='PUBLISHED'&&
            (old.payload.website_visibility==='PUBLIC_WEBSITE'||payload.website_visibility==='PUBLIC_WEBSITE')){
            fail(409,'Unpublish the public website entry before editing it');
        }
        assertBroadcastDisabled(module, payload);
        await validateCmsPayload(client,module,payload,cmsDraft);
        payload=await validateBroadcastPayload(client,module,payload);
        if (module === "event-bookings" && payload.eventId !== old.payload.eventId) {
            fail(400, "A booking's event cannot be changed");
        }
        if (module === "event-attendance" &&
            (payload.bookingId !== old.payload.bookingId || payload.eventId !== old.payload.eventId)) {
            fail(400, "Attendance booking references cannot be changed");
        }
        const title = body.title == null ? old.title : string(body.title, "title", 200, true);
        const dueDate = Object.hasOwn(body, "dueDate")
            ? dateOnly(body.dueDate, "due date") : old.due_date;
        const startsAt = Object.hasOwn(body, "startsAt")
            ? dateTime(body.startsAt, "start date") : old.starts_at;
        const endsAt = Object.hasOwn(body, "endsAt")
            ? dateTime(body.endsAt, "end date") : old.ends_at;
        if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
            fail(400, "End date must not precede start date");
        }
        let assignedTo = old.assigned_to;
        if (changingAssignment) {
            if (module !== "complaints") fail(400, "Assignment is only available for complaints");
            if (body.assignedTo == null || body.assignedTo === "") {
                assignedTo = null;
            } else {
                recordId(body.assignedTo);
                const assignee = await client.query(
                    `SELECT u.id FROM users u
                     LEFT JOIN user_permissions p
                       ON p.user_id=u.id AND p.permission_code='workspace.complaints.approve'
                     WHERE u.id=$1 AND u.active=TRUE
                       AND (u.role_code='ADMIN' OR
                            (u.role_code IN ('SUB_ADMIN','EMPLOYEE') AND p.user_id IS NOT NULL))`,
                    [body.assignedTo]
                );
                if (!assignee.rowCount) {
                    fail(400, "Complaint assignee must have complaint approval access");
                }
                assignedTo = body.assignedTo;
            }
        }
        if(cmsDraft)return saveCmsDraft(client,req,old,title,payload,dueDate,startsAt,endsAt);
        await validateEventCapacity(client, old, payload);
        const result = await client.query(
            `UPDATE workspace_records
             SET title=$3,payload=$4::jsonb,updated_by=$5,updated_at=now(),
                 due_date=$6,starts_at=$7,ends_at=$8,assigned_to=$9
             WHERE id=$1 AND module_key=$2 RETURNING *`,
            [id, module, title, JSON.stringify(payload), req.user.id,
                dueDate, startsAt, endsAt, assignedTo]
        );
        const row = result.rows[0];
        await history(client, row, req.user.id, changingAssignment ? "ASSIGN" : "UPDATE", old);
        return row;
    });
    res.json(updated);
}));

router.post("/:module/:id/:action", route(async (req, res) => {
    const module = moduleKey(req.params.module);
    const id = recordId(req.params.id);
    const action = req.params.action;
    if (!HISTORY_ACTIONS.has(action)) fail(404, "Workflow action not found");
    if(["verify","cancel","reopen"].includes(action)&&!isAdmin(req))fail(403,"Administrator access required");
    const capability = ["approve", "reject", "resolve"].includes(action) ? "approve" : "write";
    await requireAccess(req, module, capability);
    if (module === "broadcasts" && action === "publish") {
        fail(409, "External broadcast delivery is disabled");
    }
    if (isSelfRequest(req, module) && action !== "submit") {
        fail(403, "Self-service requests may only be submitted by their owner");
    }
    if (module === "event-attendance" && !isAdmin(req)) {
        fail(403, "Event attendance is restricted to administrators");
    }

    const updated = await transaction(async (client) => {
        const protectedCms=protectedAuthentication && module==="cms";
        const old = await readRecord(req, module, id, !protectedCms, client);
        const death=module==="claims"&&isDeathClaim(old.payload);
        const reason = string(req.body?.reason, "reason", 500);
        if(["verify","cancel","reopen","reject"].includes(action)&&!reason)fail(400,"A reason is required");
        if(action==="verify"&&!death || action==="cancel"&&module!=="events" || action==="reopen"&&module!=="complaints") {
            fail(400,"Action is unavailable in this workspace");
        }
        const transitions = {
            submit: { from: ["DRAFT"], to: "SUBMITTED" },
            verify: { from: ["SUBMITTED"], to: "SUBMITTED" },
            approve: { from: ["SUBMITTED"], to: "APPROVED" },
            reject: { from: ["SUBMITTED"], to: "REJECTED" },
            publish: { from: ["DRAFT", "APPROVED", "UNPUBLISHED"], to: "PUBLISHED" },
            unpublish: { from: ["PUBLISHED"], to: "UNPUBLISHED" },
            resolve: { from: ["SUBMITTED", "APPROVED", "OPEN"], to: "RESOLVED" },
            cancel: { from: ["PUBLISHED","UNPUBLISHED"], to: "UNPUBLISHED" },
            reopen: { from: ["RESOLVED"], to: "OPEN" },
            archive: { from: ["DRAFT", "REJECTED", "RESOLVED", "UNPUBLISHED"], to: "ARCHIVED" }
        };
        const transition = transitions[action];
        if (!transition.from.includes(old.status)) {
            fail(409, `Cannot ${action} a record in ${old.status} status`);
        }
        if(protectedCms){
            if(action==="resolve")fail(400,"Resolve is only available for complaints");
            if(action==="publish")await validateCmsPayload(client,module,old.payload,true);
            const {rows:[row]}=await client.query(
                "SELECT * FROM ghhf_workspace.cms_transition($1,$2,$3,$4,$5,$6)",
                [req.user.id,req.sessionId,id,old.updated_at,action,reason]);
            return row;
        }
        let nextPayload=old.payload;
        if(death&&["verify","approve","reject"].includes(action)) {
            if(!isAdmin(req)||[old.owner,old.created_by].includes(req.user.id))fail(403,"Independent administrator required");
            const {rows:[verification]}=await client.query(
                "SELECT actor_id,new_value->'payload'->'death_review' AS review FROM workspace_history WHERE record_id=$1 AND action='VERIFY' ORDER BY id DESC LIMIT 1",
                [id]);
            if(action==="verify") {
                if(verification)fail(409,"Claim is already verified");
                const policy=await closurePolicy(client,"death-claim");
                if(!policy?.enabled)fail(409,"Death Claim policy is disabled");
                if(req.body?.beneficiary_confirmed!==true||req.body?.eligibility_confirmed!==true)fail(400,"Confirm beneficiary identity and approved eligibility");
                string(old.payload.beneficiary_name,"beneficiary name",200,true);
                const evidence=await client.query("SELECT 1 FROM workspace_private_evidence WHERE record_id=$1 LIMIT 1",[id]);
                if(!evidence.rowCount)fail(409,"Supporting evidence is required");
                nextPayload={...old.payload,death_review:{eligibility:policy.eligibility,amount:policy.amount,beneficiary:old.payload.beneficiary_name}};
            } else {
                if(!verification)fail(409,"Independent verification is required before a decision");
                if(verification.actor_id===req.user.id)fail(403,"A different administrator must make the decision");
                if(action==="approve"&&!(await closurePolicy(client,"death-claim"))?.enabled)fail(409,"Death Claim policy is disabled");
            }
        }
        if(action==="cancel"||action==="reopen") {
            const key=action==="cancel"?"event-cancellation":"complaint-reopening";
            if(!(await closurePolicy(client,key))?.enabled)fail(409,"Owner-approved policy is disabled");
        }
        if(module==="events"&&["publish","cancel"].includes(action)) {
            const cancelled=await client.query("SELECT 1 FROM workspace_history WHERE record_id=$1 AND action='CANCEL'",[id]);
            if(cancelled.rowCount)fail(409,"Event has already been cancelled");
        }
        if (action === "resolve" && module !== "complaints") {
            fail(400, "Resolve is only available for complaints");
        }
        if (action === "publish" && !["events", "cms"].includes(module) && module !== "benefit-rules") {
            fail(400, "Publish is not available for this module");
        }
        if (action === "unpublish" && !["events", "cms", "benefit-rules"].includes(module)) {
            fail(400, "Unpublish is not available for this module");
        }
        if(action==="publish"&&module==="cms"&&old.payload.website_visibility==="PUBLIC_WEBSITE"){
            await validateCmsPayload(client,module,old.payload);
            const {website_collection:collection,website_slug:slug}=old.payload;
            await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",[collection,slug]);
            const conflict=await client.query(
                `SELECT 1 FROM workspace_records WHERE module_key='cms' AND status='PUBLISHED' AND id<>$3
                 AND payload->>'website_visibility'='PUBLIC_WEBSITE'
                 AND payload->>'website_collection'=$1 AND payload->>'website_slug'=$2`,[collection,slug,id]);
            if(conflict.rowCount)fail(409,"A published page already uses this slug");
        }
        if (action === "publish" && module === "events") {
            const capacity = Number(old.payload?.capacity);
            if (!Number.isSafeInteger(capacity) || capacity < 1) {
                fail(409, "Event capacity must be configured before publishing");
            }
        }
        if (action === "resolve" && module === "complaints" && old.assigned_to &&
            !isAdmin(req) && old.assigned_to !== req.user.id) {
            fail(403, "Only the assigned staff member or an administrator can resolve this complaint");
        }
        if (action === "submit" && isSelfRequest(req, module)) {
            validateRequest(module, req.user.role_code, old.payload);
        }
        const result = await client.query(
            `UPDATE workspace_records
             SET status=$3,updated_by=$4,updated_at=now(),payload=$5,
                 submitted_at=CASE WHEN $3='SUBMITTED' THEN now() ELSE submitted_at END,
                 approved_at=CASE WHEN $3='APPROVED' THEN now() ELSE approved_at END,
                 resolved_at=CASE WHEN $3='RESOLVED' THEN now() ELSE resolved_at END
             WHERE id=$1 AND module_key=$2 RETURNING *`,
            [id, module, transition.to, req.user.id,nextPayload]
        );
        const row = result.rows[0];
        await history(client, row, req.user.id, action, old, reason);
        if(["verify","approve","reject","cancel","reopen"].includes(action)&&(death||["cancel","reopen"].includes(action))) {
            await client.query(
                `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
                 VALUES($1,$2,'workspace_record',$3,$4)`,
                [req.user.id,"WORKSPACE_"+action.toUpperCase(),row.id,{module,reason}]);
        }
        return row;
    });
    res.json(updated);
}));

export default router;
