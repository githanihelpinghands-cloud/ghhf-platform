import express from "express";
import crypto from "node:crypto";
import { db as pool } from "./db.js";
import { authenticate, protectedAuthentication } from "./auth.js";
import { hasValidMediaSignature } from "./workspaces.js";
import { financeReadiness } from "./financeReadiness.js";
import { includeQaFixtures } from "./qaFixtures.js";

const router = express.Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MANUAL_METHODS = new Set(["CASH","BANK_TRANSFER","CHEQUE","UPI_RECORDED"]);
const settingsColumns = new Set(["currency", "collection_limit", "donation_limit"]);

router.use(authenticate);

async function copyApprovedPayerPhoto(client,id,actor) {
    await client.query(`INSERT INTO collection_payer_photos(collection_id,payer_id,source_kyc_id,mime_type,file_data,sha256,verified_by)
        SELECT c.id,c.payer_id,k.id,k.mime_type,k.file_data,k.sha256,$2
        FROM financial_collections c JOIN LATERAL (
          SELECT * FROM member_kyc_documents k WHERE k.user_id=c.payer_id AND k.document_type='PHOTOGRAPH'
            AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data)
          ORDER BY k.reviewed_at DESC NULLS LAST,k.created_at DESC LIMIT 1
        ) k ON true WHERE c.id=$1
        ON CONFLICT(collection_id) DO NOTHING`,[id,actor]);
}

const collectionDetails = `,COALESCE(payer.full_name,c.donor_name) AS payer_name,
    collector.full_name AS collector_name,collector.role_code AS collector_role,ap.phone AS collector_phone,
    parent.id AS parent_agent_id,parent.full_name AS parent_agent_name,pp.phone AS parent_agent_phone,
    approver.full_name AS approver_name,photo.collection_id IS NOT NULL AS photo_preserved,
    intake.collection_id IS NOT NULL AND photo.collection_id IS NULL AS photo_requires_attestation,
    (photo.collection_id IS NOT NULL OR (c.status='PENDING' AND (intake.collection_id IS NOT NULL OR EXISTS (
      SELECT FROM member_kyc_documents k WHERE k.user_id=c.payer_id AND k.document_type='PHOTOGRAPH'
        AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data))))) AS photo_available,
    c.status='APPROVED' AND photo.collection_id IS NULL AS legacy_photo_exception,
    evidence.evidence_count, receipt.receipt_number,receipt.receipt_id,
    CASE WHEN c.status NOT IN ('PENDING','VERIFIED') THEN NULL
      WHEN c.status='VERIFIED' THEN CASE WHEN photo.collection_id IS NULL THEN 'Payer photograph required' ELSE 'Awaiting approval' END
      WHEN c.payer_id IS NULL AND c.donor_name IS NULL THEN 'Payer identity required'
      WHEN c.payment_method IS NULL OR NOT EXISTS (
        SELECT FROM financial_payment_methods m WHERE m.code=c.payment_method AND m.active AND m.manual_only
      ) THEN 'Active manual payment method required'
      WHEN c.payment_method<>'CASH' AND nullif(btrim(c.payment_reference),'') IS NULL THEN 'Payment reference required'
      WHEN NOT evidence.has_method THEN 'Payment evidence required'
      WHEN c.payment_method='CHEQUE' AND NOT evidence.has_clearance THEN 'Bank cheque-clearance evidence required'
      WHEN photo.collection_id IS NULL AND intake.collection_id IS NULL AND NOT EXISTS (
        SELECT FROM member_kyc_documents k WHERE k.user_id=c.payer_id AND k.document_type='PHOTOGRAPH'
          AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data)
      ) THEN 'Payer photograph required'
      ELSE 'Awaiting verification' END AS pending_reason`;
const collectionJoins = `LEFT JOIN users payer ON payer.id=c.payer_id
    LEFT JOIN users collector ON collector.id=c.collector_id LEFT JOIN agent_profiles ap ON ap.user_id=c.collector_id
    LEFT JOIN users parent ON parent.id=coalesce(c.cash_custody_agent_id,ap.parent_agent_id) AND collector.role_code='SUB_AGENT'
    LEFT JOIN agent_profiles pp ON pp.user_id=parent.id LEFT JOIN users approver ON approver.id=c.approved_by
    LEFT JOIN collection_payer_photos photo ON photo.collection_id=c.id AND photo.payer_id IS NOT DISTINCT FROM c.payer_id
    LEFT JOIN agent_collection_photo_intake intake ON intake.collection_id=c.id
    LEFT JOIN LATERAL (SELECT count(*)::int AS evidence_count,coalesce(bool_or(e.evidence_kind=c.payment_method),false) AS has_method,
        coalesce(bool_or(e.evidence_kind='CHEQUE_CLEARANCE'),false) AS has_clearance
        FROM financial_evidence e WHERE e.collection_id=c.id) evidence ON true
    LEFT JOIN LATERAL (SELECT r.receipt_number,r.id AS receipt_id FROM financial_transactions t
        JOIN financial_receipts r ON r.transaction_id=t.id WHERE t.collection_id=c.id ORDER BY r.created_at DESC LIMIT 1) receipt ON true`;

router.get("/collections/:id/payer-photo",route(async(req,res)=>{
    if(req.user.role_code!=="ADMIN") fail(403,"ADMIN access required");
    const {rows:[photo]}=await pool.query(`
      SELECT p.mime_type,p.file_data FROM collection_payer_photos p JOIN financial_collections c ON c.id=p.collection_id
      WHERE c.id=$1 AND p.payer_id IS NOT DISTINCT FROM c.payer_id
      UNION ALL
      SELECT p.mime_type,p.file_data FROM agent_collection_photo_intake p
      JOIN financial_collections c ON c.id=p.collection_id
      WHERE c.id=$1 AND c.status='PENDING'
      UNION ALL
      SELECT k.mime_type,k.file_data FROM financial_collections c JOIN LATERAL (
        SELECT k.mime_type,k.file_data FROM member_kyc_documents k WHERE k.user_id=c.payer_id
          AND k.document_type='PHOTOGRAPH' AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data)
        ORDER BY k.reviewed_at DESC NULLS LAST,k.created_at DESC LIMIT 1
      ) k ON true WHERE c.id=$1 AND c.status='PENDING' AND NOT EXISTS (
        SELECT FROM collection_payer_photos p WHERE p.collection_id=c.id AND p.payer_id IS NOT DISTINCT FROM c.payer_id
      ) LIMIT 1`,[uuid(req.params.id)]);
    if(!photo) fail(404,"Verified payer photograph unavailable");
    res.set({"Content-Type":photo.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
    res.send(photo.file_data);
}));

router.put("/collections/:id/payer-photo",express.raw({type:["image/jpeg","image/png"],limit:MAX_FILE_SIZE}),
    uploadParserError,route(async(req,res)=>{
    if(req.user.role_code!=="ADMIN") fail(403,"ADMIN access required");
    if(req.get("X-Actual-Payer-Photo")!=="true") fail(400,"Confirm this is the actual payer photograph");
    const mime=req.get("Content-Type");
    if(!Buffer.isBuffer(req.body)||!hasValidMediaSignature(req.body,mime)) fail(415,"Upload a JPEG or PNG photograph");
    const id=uuid(req.params.id);
    const digest=crypto.createHash("sha256").update(req.body).digest("hex");
    await transaction(async(client)=>{
        const {rows:[row]}=await client.query("SELECT payer_id,status FROM financial_collections WHERE id=$1 FOR UPDATE",[id]);
        if(!row) fail(404,"Collection not found");
        if(row.status!=="PENDING") fail(409,"Photographs used for review are immutable");
        const valid=await client.query("SELECT is_collection_image($1,$2) AS valid",[mime,req.body]);
        if(!valid.rows[0].valid) fail(415,"Upload an actual JPEG or PNG photograph");
        await client.query(`INSERT INTO collection_payer_photos(collection_id,payer_id,mime_type,file_data,sha256,verified_by)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(collection_id) DO UPDATE SET
          payer_id=EXCLUDED.payer_id,source_kyc_id=NULL,mime_type=EXCLUDED.mime_type,file_data=EXCLUDED.file_data,
          sha256=EXCLUDED.sha256,verified_by=EXCLUDED.verified_by,recorded_at=now()`,[id,row.payer_id,mime,req.body,digest,req.user.id]);
        await audit(client,req,"COLLECTION_PAYER_PHOTO_ATTESTED","collections",id,{sha256:digest});
    });
    res.status(201).json({photo_available:true});
}));

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function uuid(value, required = true) {
    if (value == null && !required) return null;
    if (!UUID.test(String(value || ""))) fail(400, "Invalid record identifier");
    return value;
}

function text(value, max, required = false) {
    if (value != null && typeof value !== "string") fail(400, "Invalid field value");
    const result = (value || "").trim();
    if (result.length > max || (required && !result)) fail(400, "Invalid field value");
    return result || null;
}

function manualMethod(value) {
    const method = text(value,40,true).toUpperCase();
    if (!MANUAL_METHODS.has(method)) fail(400,"Unsupported manual payment method");
    return method;
}

async function requireActiveMethod(client, method) {
    const result = await client.query(
        "SELECT 1 FROM financial_payment_methods WHERE code=$1 AND manual_only AND active FOR SHARE",[method]);
    if (!result.rowCount) fail(409,"Manual payment method is inactive");
}

async function checkReference(client, method, value, deposit = false, recordId = null, kind = null) {
    const reference = text(value,120,deposit || method !== "CASH")?.toUpperCase();
    if (!reference) return;
    if (!/^[A-Z0-9][A-Z0-9 ._/-]*$/.test(reference)) fail(400,"Invalid payment reference");
    const namespace = deposit ? "agent-deposit" : "financial-payment";
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`${namespace}:${method}:${reference}`]);
    const duplicate = deposit
        ? await client.query(`SELECT 1 FROM agent_deposits
            WHERE upper(payment_method)=$1 AND upper(btrim(reference_number))=$2
              AND ($3::uuid IS NULL OR id<>$3) LIMIT 1`,[method,reference,recordId])
        : await client.query(`SELECT 1 FROM (
            SELECT id,payment_method,payment_reference,'collections' AS kind FROM financial_collections
            UNION ALL SELECT id,payment_method,payment_reference,'donations' FROM financial_donations
        ) r WHERE upper(payment_method)=$1 AND upper(btrim(payment_reference))=$2
          AND ($3::uuid IS NULL OR r.id<>$3 OR r.kind<>$4) LIMIT 1`,[method,reference,recordId,kind]);
    if (duplicate.rowCount) fail(409,"Duplicate payment reference");
}

function evidenceFile(req, method) {
    const mime = String(req.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!FILE_TYPES.has(mime) || !Buffer.isBuffer(req.body) || req.body.length>MAX_FILE_SIZE ||
        !hasValidMediaSignature(req.body,mime)) fail(415,"Evidence must be a valid PDF, JPEG or PNG of at most 5 MB");
    const name = text(req.get("X-File-Name") || req.query.filename,255,true).replace(/[\\/\u0000-\u001f\u007f]/g,"_");
    const kind = req.query.kind ?? method;
    if (kind !== method && !(method === "CHEQUE" && kind === "CHEQUE_CLEARANCE")) {
        fail(400,"Evidence type does not match the payment method");
    }
    return {mime,name,kind,digest:crypto.createHash("sha256").update(req.body).digest("hex")};
}

async function requireEvidence(client, table, column, id, method, reviewing = false, body) {
    const {rows} = await client.query(
        `SELECT DISTINCT evidence_kind FROM ${table} WHERE ${column}=$1`,[id]);
    if (!rows.some(row=>row.evidence_kind===method)) fail(409,"Supporting evidence for this payment method is required");
    if (method==="CHEQUE" && (!rows.some(row=>row.evidence_kind==="CHEQUE_CLEARANCE") ||
        (reviewing && body?.cheque_cleared!==true))) fail(409,"Independent cheque clearance confirmation and bank evidence are required");
}

async function requireDifferentActor(client, action, entity, id, actor) {
    const {rows:[source]}=await client.query(
        `SELECT actor_id FROM audit_logs WHERE action=$1 AND entity_type=$2 AND entity_id=$3 ORDER BY id LIMIT 1`,
        [action,entity,id]);
    if (!source?.actor_id) fail(409,"The original financial actor could not be established");
    if (source.actor_id===actor) fail(403,"An independent financial actor is required");
}

function money(value) {
    const result = typeof value === "number" ? String(value) : value;
    if (
        typeof result !== "string" ||
        !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(result) ||
        Number(result) <= 0
    ) fail(400, "Amount must be a positive value with at most two decimal places");
    return result;
}

function moneyCents(value) {
    const [whole, fraction = ""] = String(value).split(".");
    return BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
}

function currency(value, fallback = "INR") {
    const result = value == null ? fallback : text(value, 3, true).toUpperCase();
    if (!/^[A-Z]{3}$/.test(result)) fail(400, "Invalid currency code");
    return result;
}

function dateTime(value, field) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.length > 40 || Number.isNaN(Date.parse(value))) {
        fail(400, `Invalid ${field}`);
    }
    return new Date(value).toISOString();
}

function dateOnly(value, field) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        fail(400, `Invalid ${field}`);
    }
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        fail(400, `Invalid ${field}`);
    }
    return value;
}

function bodyObject(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        fail(400, "A JSON object is required");
    }
    return body;
}

function canonicalize(value) {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])
        );
    }
    return value;
}

function route(handler) {
    return async (req, res, next) => {
        try {
            await handler(req, res);
        } catch (error) {
            if (error.code === "23505") {
                return res.status(409).json({ message: "A matching financial record already exists" });
            }
            if (error.code === "23503") {
                return res.status(409).json({ message: "A referenced record is unavailable" });
            }
            if (error.code === "23514" || error.code === "22P02" || error.code === "22003") {
                return res.status(400).json({ message: "Invalid financial record" });
            }
            if (error.status) return res.status(error.status).json({ message: error.message });
            next(error);
        }
    };
}

function uploadParserError(error, req, res, next) {
    if (error.type === "entity.too.large" || error.status === 413) {
        return res.status(413).json({ message: "Evidence file exceeds the 5 MB limit" });
    }
    next(error);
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

function requireFinance(permission) {
    return async (req, res, next) => {
        try {
            if (req.user.role_code === "ADMIN") {
                if (permission.includes(".create") || permission.includes(".update")) {
                    // record creation and configuration mutations remain ADMIN-only
                }
                return next();
            }
            if (permission.includes(".create") || permission.includes(".update") ||
                permission.includes(".settings.update")) {
                fail(403, "Record creation and settings changes require ADMIN");
            }
            if (!["SUB_ADMIN","AGENT","SUB_AGENT","EMPLOYEE","MEMBER"].includes(req.user.role_code)) {
                fail(403, "Eligible financial role required");
            }
            if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code) &&
                !["finance.transactions.read","finance.evidence.submit","finance.evidence.read",
                  "finance.agent_funds.read","finance.agent_funds.write","finance.receipts.read"].includes(permission)) {
                fail(403, "Applicable transaction scope is restricted");
            }
            if (!["SUB_ADMIN","EMPLOYEE"].includes(req.user.role_code) &&
                permission !== "finance.transactions.read" &&
                permission !== "finance.evidence.submit" &&
                permission !== "finance.evidence.read" &&
                permission !== "finance.agent_funds.read" &&
                !(req.user.role_code==="AGENT" && permission==="finance.agent_funds.write") &&
                permission !== "finance.receipts.read") {
                fail(403, "Applicable transaction scope is restricted");
            }
            {
                const aliases = {
                    "finance.collection.read":["finance.transactions.read"],
                    "finance.collection.verify":["finance.transactions.verify"],
                    "finance.collection.approve":["finance.transactions.approve"],
                    "finance.donation.read":["finance.transactions.read"],
                    "finance.donation.verify":["finance.transactions.verify"],
                    "finance.donation.approve":["finance.transactions.approve"],
                    "finance.evidence.upload":["finance.evidence.submit"]
                };
                const permissionCodes = [permission,...(aliases[permission] || [])];
                const result = await pool.query(
                    `SELECT 1 FROM user_permissions
                     WHERE user_id=$1 AND permission_code=ANY($2::text[])`,
                    [req.user.id, permissionCodes]
                );
                if (!result.rowCount) fail(403, "Financial permission required");
            }
            next();
        } catch (error) {
            if (error.status) return res.status(error.status).json({ message: error.message });
            next(error);
        }
    };
}

async function audit(client, req, action, entity, entityId, metadata = {}) {
    await client.query(
        `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
         VALUES($1,$2,$3,$4,$5::jsonb)`,
        [req.user.id, action, entity, entityId, JSON.stringify(metadata)]
    );
}

function idempotencyKey(req) {
    const value = req.get("Idempotency-Key");
    if (value == null) return null;
    if (typeof value !== "string" || value.length < 8 || value.length > 128) {
        fail(400, "Idempotency-Key must be 8 to 128 characters");
    }
    return value;
}

async function idempotent(client, req, operation, payload, work) {
    const key = idempotencyKey(req);
    if (!key) return work();

    const requestHash = crypto.createHash("sha256")
        .update(JSON.stringify(canonicalize({ operation, payload })))
        .digest("hex");
    const claimed = await client.query(
        `INSERT INTO financial_idempotency
         (actor_id,idempotency_key,operation,request_hash)
         VALUES($1,$2,$3,$4)
         ON CONFLICT(actor_id,idempotency_key) DO NOTHING`,
        [req.user.id, key, operation, requestHash]
    );

    if (!claimed.rowCount) {
        const previous = await client.query(
            `SELECT operation,request_hash,response_status,response_body
             FROM financial_idempotency
             WHERE actor_id=$1 AND idempotency_key=$2
             FOR UPDATE`,
            [req.user.id, key]
        );
        const stored = previous.rows[0];
        if (
            stored.operation !== operation ||
            stored.request_hash !== requestHash
        ) fail(409, "Idempotency key was already used for a different request");
        if (stored.response_status == null || stored.response_body == null) {
            fail(409, "The original request is still being processed");
        }
        return {
            replay: true,
            status: stored.response_status,
            body: stored.response_body
        };
    }

    const result = await work();
    await client.query(
        `UPDATE financial_idempotency
         SET response_status=$3,response_body=$4::jsonb
         WHERE actor_id=$1 AND idempotency_key=$2`,
        [req.user.id, key, result.status, JSON.stringify(result.body)]
    );
    return { ...result, replay: false };
}

function sendIdempotent(res, result) {
    if (result.replay) res.set("Idempotent-Replay", "true");
    return res.status(result.status).json(result.body);
}

const entities = {
    collections: {
        table: "financial_collections",
        key: "collection",
        date: "collected_at",
        amountLimit: "collection_limit",
        createFields(body, actor, defaultCurrency) {
            const payerId = uuid(body.payer_id,false);
            const donorName = payerId ? null : text(body.donor_name,150,true);
            if (payerId && payerId === actor) fail(400, "A collector cannot be their own payer");
            const collectorId = uuid(body.collector_id ?? actor);
            return {
                reference: `COL-${crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`,
                collector_id: collectorId,
                payer_id: payerId,
                donor_name: donorName,
                amount: money(body.amount),
                currency: currency(body.currency, defaultCurrency),
                category: text(body.category, 80, true),
                payment_method: manualMethod(body.payment_method),
                payment_reference: text(body.payment_reference,120),
                collected_at: dateTime(body.collected_at, "collection date") || new Date().toISOString(),
                description: text(body.description, 2000),
                created_by: actor
            };
        },
        updateFields: {
            amount: (value) => money(value),
            payer_id: (value) => uuid(value),
            category: (value) => text(value, 80, true),
            payment_method: manualMethod,
            payment_reference: (value) => text(value,120),
            collected_at: (value) => dateTime(value, "collection date"),
            description: (value) => text(value, 2000)
        },
        listColumns: `c.id,c.reference,c.collector_id,c.payer_id,c.amount,c.currency,
                      c.category,c.payment_method,c.payment_reference,c.cheque_cleared_at,c.collected_at,c.description,c.status,
                      c.donor_name,c.created_by,c.verified_by,c.verified_at,c.approved_by,c.approved_at,
                      c.rejected_by,c.rejected_at,c.review_reason,c.created_at,c.updated_at`,
        createPermission: "finance.collection.create"
    },
    donations: {
        table: "financial_donations",
        key: "donation",
        date: "donated_at",
        amountLimit: "donation_limit",
        createFields(body, actor, defaultCurrency) {
            const donorUserId = uuid(body.donor_user_id, false);
            const donorName = text(body.donor_name, 150);
            if (!donorUserId && !donorName) fail(400, "A donor name or account is required");
            return {
                reference: `DON-${crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`,
                donor_user_id: donorUserId,
                donor_name: donorName,
                amount: money(body.amount),
                currency: currency(body.currency, defaultCurrency),
                purpose: text(body.purpose, 160, true),
                campaign_id: uuid(body.campaign_id, false),
                payment_method: manualMethod(body.payment_method),
                payment_reference: text(body.payment_reference, 120),
                donated_at: dateTime(body.donated_at, "donation date") || new Date().toISOString(),
                notes: text(body.notes, 2000),
                created_by: actor
            };
        },
        updateFields: {
            donor_user_id: (value) => uuid(value, false),
            donor_name: (value) => text(value, 150),
            amount: (value) => money(value),
            purpose: (value) => text(value, 160, true),
            payment_method: manualMethod,
            payment_reference: (value) => text(value, 120),
            donated_at: (value) => dateTime(value, "donation date"),
            notes: (value) => text(value, 2000)
        },
        listColumns: `d.id,d.reference,d.donor_user_id,d.donor_name,d.amount,d.currency,d.campaign_id,
                      d.purpose,d.payment_method,d.payment_reference,d.cheque_cleared_at,d.donated_at,d.notes,d.status,
                      d.created_by,d.verified_by,d.verified_at,d.approved_by,d.approved_at,
                      d.rejected_by,d.rejected_at,d.review_reason,d.created_at,d.updated_at`,
        createPermission: "finance.donation.create"
    }
};

async function getFinanceSettings() {
    const result = await pool.query(
        `SELECT s.currency,s.collection_limit,s.donation_limit,s.live_finance_enabled,
                COALESCE(s.internal_finance_enabled,FALSE) AS internal_finance_enabled,
                s.receipt_prefix,
                s.updated_by,s.updated_at,
                f.enabled AS feature_flag_enabled,
                (SELECT enabled FROM feature_flags WHERE code='PAYMENT_GATEWAY') AS payment_gateway_enabled
         FROM financial_settings s
         LEFT JOIN feature_flags f ON f.code='LIVE_FINANCE'
         WHERE s.id=1`
    );
    return result.rows[0];
}

function submissionFile(file, types, label) {
    const mime = file?.mime_type;
    const data = file?.data_base64;
    if (!types.has(mime) || typeof data !== "string" || data.length > 3_500_000 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
        fail(400, "A valid " + label + " up to 2.5 MiB is required");
    }
    const bytes = Buffer.from(data, "base64");
    if (!hasValidMediaSignature(bytes, mime)) fail(415, "Invalid " + label);
    return {mime, bytes, name: text(file.original_name, 255, true),
        digest: crypto.createHash("sha256").update(bytes).digest("hex")};
}

export const submitAgentCollection = route(async (req, res) => {
    if (!["AGENT","SUB_AGENT"].includes(req.user.role_code)) fail(403,"Collector role required");
    if (!idempotencyKey(req)) fail(400, "An Idempotency-Key is required");
    const body = bodyObject(req.body);
    const actor = req.user.id;
    const payer = uuid(body.payer_id, false);
    const external = payer ? null : text(body.donor_name, 150, true);
    const evidence = submissionFile(body.evidence, FILE_TYPES, "payment evidence");
    const photo = body.photo ? submissionFile(body.photo, new Set(["image/jpeg","image/png"]), "payer photograph") : null;
    const method = manualMethod(body.payment_method);
    const reference = text(body.payment_reference, 120);
    const amount = money(body.amount);
    const category = text(body.category, 80, true).toUpperCase();
    if (!["REGISTRATION","RENEWAL","REGULAR","RECURRING","DONATION","DEATH_DONATION","KANYA_DONATION","OTHER"].includes(category))
        fail(400, "Choose a specific collection category. Membership fees require registration or renewal.");
    if (!payer && ["REGISTRATION","RENEWAL"].includes(category))
        fail(400, "Select a Member for registration or renewal.");
    const collectedAt = dateTime(body.collected_at, "collection date");
    if (!collectedAt) fail(400, "Collection date is required");
    if (protectedAuthentication) {
        const payload = {payer,external,method,reference,amount,category,paid:collectedAt,
            description:text(body.description,2000),name:evidence.name,mime:evidence.mime,
            evidence:evidence.bytes.toString("base64"),photo:photo?.bytes.toString("base64"),photoMime:photo?.mime};
        try {
            const {rows:[result]} = await pool.query(
                "SELECT body,replay FROM ghhf_finance.submit_agent_collection($1,$2,$3,$4)",
                [actor,req.sessionId,idempotencyKey(req),payload]);
            return sendIdempotent(res,{...result,status:201});
        } catch (error) {
            if(error.code==="42883") fail(503,"Restricted collection gateway unavailable");
            if(error.code==="42501" && !error.message.startsWith("permission denied")) fail(403,"Collector or payer is outside your authorized network");
            if(error.code==="P4090") fail(409,"Idempotency key already used for another submission");
            if(error.code==="P4091") fail(409,"Internal finance or payment method unavailable");
            if(error.code==="P4001") fail(400,"A payer photograph is required when no approved member photograph is available");
            if(error.code==="22023") fail(400,"Check payment details, amount, reference and evidence");
            throw error;
        }
    }

    const result = await transaction(client => idempotent(client, req, "agent.collections.submit", body, async () => {
        const {rows:[profile]} = await client.query(`
            SELECT ap.parent_agent_id, parent.active AS parent_active, parent.role_code AS parent_role
            FROM agent_profiles ap LEFT JOIN users parent ON parent.id=ap.parent_agent_id WHERE ap.user_id=$1`, [actor]);
        if (!profile) fail(403, "Collector profile required");
        const isSubAgent = req.user.role_code === "SUB_AGENT";
        if (isSubAgent && (!profile.parent_active || profile.parent_role !== "AGENT")) {
            fail(409, "An active parent Agent must be assigned before submitting collections");
        }
        if (payer) {
            const match = await client.query(`SELECT 1 FROM member_profiles mp JOIN users u ON u.id=mp.user_id
                LEFT JOIN agent_profiles ap ON ap.user_id=mp.registered_via_agent_id
                WHERE u.id=$1 AND u.active AND u.role_code='MEMBER' AND
                (mp.registered_via_agent_id=$2 OR ($3 AND ap.parent_agent_id=$2))`, [payer, actor, !isSubAgent]);
            if (!match.rowCount) fail(403, "Select an active member in your network");
        }
        await requireActiveMethod(client, method);
        await checkReference(client, method, reference);
        const {rows:[settings]} = await client.query("SELECT currency,collection_limit FROM financial_settings WHERE id=1 FOR SHARE");
        if (Number(amount) > Number(settings.collection_limit)) fail(400, "Amount exceeds the configured collection limit");
        const {rows:[record]} = await client.query(`INSERT INTO financial_collections
            (reference,collector_id,payer_id,donor_name,amount,currency,category,payment_method,payment_reference,collected_at,description,created_by)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$2) RETURNING id,reference,status,amount,currency`,
            ["COL-"+crypto.randomUUID().replaceAll("-","").slice(0,20).toUpperCase(), actor, payer, external,
                amount, settings.currency, category, method, reference, collectedAt, text(body.description,2000)]);
        await client.query(`INSERT INTO financial_evidence
            (entity_type,collection_id,original_name,mime_type,file_data,file_size,sha256,uploaded_by,evidence_kind)
            VALUES('COLLECTION',$1,$2,$3,$4,$5,$6,$7,$8)`,
            [record.id,evidence.name,evidence.mime,evidence.bytes,evidence.bytes.length,evidence.digest,actor,method]);
        if (photo) {
            if (!(await client.query("SELECT is_collection_image($1,$2) AS valid",[photo.mime,photo.bytes])).rows[0].valid) {
                fail(415, "Upload an actual JPEG or PNG payer photograph");
            }
            await client.query(`INSERT INTO agent_collection_photo_intake(collection_id,uploaded_by,mime_type,file_data,sha256)
                VALUES($1,$2,$3,$4,$5)`,[record.id,actor,photo.mime,photo.bytes,photo.digest]);
        } else {
            const approved = await client.query(`SELECT 1 FROM member_kyc_documents WHERE user_id=$1
                AND document_type='PHOTOGRAPH' AND status='APPROVED' AND public.is_collection_image(mime_type,file_data)`,[payer]);
            if (!approved.rowCount) fail(400, "A payer photograph is required when no approved member photograph is available");
        }
        await audit(client,req,"COLLECTIONS_CREATED","collections",record.id,
            {parent_agent_id:isSubAgent ? profile.parent_agent_id : null, source:"agent_submission"});
        return {status:201,body:record};
    }));
    sendIdempotent(res,result);
});

function valuesForCreate(config, body, actor, defaultCurrency) {
    return config.createFields(bodyObject(body), actor, defaultCurrency);
}

async function changeProtectedRecord(req, kind, id, changes) {
    try {
        const {rows:[result]}=await pool.query(
            "SELECT ghhf_finance.change_pending_record($1,$2,$3,$4,$5) AS record",
            [req.user.id,req.sessionId,kind,id,changes]);
        if(!result.record) fail(404,"Financial record not found");
        return result.record;
    } catch(error) {
        if(error.code==="42501") fail(403,"An active ADMIN session is required");
        if(error.code==="23505") fail(409,"Duplicate payment reference");
        if(error.code==="23514") fail(409,error.message);
        if(["22023","22001","23503"].includes(error.code)) fail(400,"Invalid financial record changes");
        throw error;
    }
}

function attachEntityRoutes(kind, config) {
    const base = `/${kind}`;
    const readPermission = `finance.${config.key}.read`;
    const updatePermission = `finance.${config.key}.update`;
    const fixtureType = kind === "collections" ? "collection" : "donation";
    const alias = kind === "collections" ? "c" : "d";
    const campaignPredicate = (parameter) => kind === "donations"
        ? `AND public.qa_fixture_visible('campaign',d.campaign_id,${parameter})` : "";
    const searchField = kind==="collections"
        ? `c.category ILIKE $3 OR c.id::text ILIKE $3 OR c.donor_name ILIKE $3 OR EXISTS (
            SELECT FROM users person WHERE person.id IN (c.payer_id,c.collector_id) AND person.full_name ILIKE $3)`
        : "d.purpose ILIKE $3";

    router.get(`${base}/stats`, requireFinance(readPermission), route(async (req, res) => {
        const result = await pool.query(
            `SELECT status,count(*)::int AS count,COALESCE(sum(amount),0)::text AS amount
             FROM ${config.table} ${alias}
             WHERE status <> 'CANCELLED' AND public.qa_fixture_visible('${fixtureType}',${alias}.id,$1)
             ${campaignPredicate("$1")}
             GROUP BY status ORDER BY status`, [includeQaFixtures(req)]
        );
        res.json({ rows: result.rows });
    }));

    router.get(base, requireFinance(readPermission), route(async (req, res) => {
        const page = Number(req.query.page || 1);
        const pageSize = Number(req.query.pageSize || 25);
        const status = req.query.status == null ? null : text(String(req.query.status), 16, true).toUpperCase();
        const search = text(String(req.query.q || ""), 100) || "";
        if (!Number.isSafeInteger(page) || page < 1 || page > 10000) fail(400, "Invalid page");
        if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) fail(400, "Invalid page size");
        if (status && !["PENDING", "VERIFIED", "APPROVED", "REJECTED", "CANCELLED", "IN_REVIEW"].includes(status)) {
            fail(400, "Invalid status");
        }
        const pattern = `%${search}%`;
        const result = await pool.query(
            `SELECT ${config.listColumns}${kind==="collections"?collectionDetails:""}
             FROM ${config.table} ${alias} ${kind==="collections"?collectionJoins:""}
             WHERE ($1::text IS NULL OR ${alias}.status=$1 OR ($1='IN_REVIEW' AND ${alias}.status IN ('PENDING','VERIFIED')))
               AND ($2='' OR ${kind === "collections" ? "c" : "d"}.reference ILIKE $3
                    OR ${searchField})
               AND ($4 OR ${kind === "collections" ? "c" : "d"}.status <> 'CANCELLED')
               AND public.qa_fixture_visible('${fixtureType}',${alias}.id,$7) ${campaignPredicate("$7")}
             ORDER BY ${kind === "collections" ? "c.collected_at" : "d.donated_at"} DESC,
                      ${kind === "collections" ? "c" : "d"}.id
             LIMIT $5 OFFSET $6`,
            [status, search, pattern, status === "CANCELLED", pageSize, (page - 1) * pageSize,includeQaFixtures(req)]
        );
        const count = await pool.query(
            `SELECT count(*)::int AS total FROM ${config.table} ${kind === "collections" ? "c" : "d"}
             WHERE ($1::text IS NULL OR ${alias}.status=$1 OR ($1='IN_REVIEW' AND ${alias}.status IN ('PENDING','VERIFIED')))
               AND ($2='' OR ${kind === "collections" ? "c" : "d"}.reference ILIKE $3
                    OR ${searchField})
               AND ($4 OR ${kind === "collections" ? "c" : "d"}.status <> 'CANCELLED')
               AND public.qa_fixture_visible('${fixtureType}',${alias}.id,$5) ${campaignPredicate("$5")}`,
            [status, search, pattern, status === "CANCELLED",includeQaFixtures(req)]
        );
        res.json({ rows: result.rows, total: count.rows[0].total, page, pageSize });
    }));

    router.post(base, requireFinance(config.createPermission), route(async (req, res) => {
        const body = bodyObject(req.body);
        const settings = await getFinanceSettings();
        const values = valuesForCreate(config, body, req.user.id, settings.currency);
        if (protectedAuthentication) {
            const key = idempotencyKey(req);
            const hash = key && crypto.createHash("sha256")
                .update(JSON.stringify(canonicalize({ operation: `${kind}.create`, payload: body })))
                .digest("hex");
            try {
                const {rows:[record]} = await pool.query(
                    "SELECT body,replay FROM ghhf_finance.submit_record($1,$2,$3,$4,$5,$6)",
                    [req.user.id,req.sessionId,kind,values,key,hash]
                );
                return sendIdempotent(res,{...record,status:201});
            } catch (error) {
                if (error.code==="42501") fail(403,"Financial permission required");
                if (error.code==="23505") fail(409,"Duplicate reference or idempotency conflict");
                if (["22023","23503","23514","22001"].includes(error.code)) fail(400,"Financial record does not meet the payment, amount, campaign or directory requirements");
                throw error;
            }
        }
        const columns = Object.keys(values);
        const placeholders = columns.map((_, index) => `$${index + 1}`).join(",");
        const row = await transaction(async (client) => idempotent(
            client, req, `${kind}.create`, body, async () => {
                await requireActiveMethod(client,values.payment_method);
                await checkReference(client,values.payment_method,values.payment_reference);
                if (kind === "donations" && values.campaign_id) {
                    const campaign = await client.query(
                        `SELECT id FROM donation_campaigns
                         WHERE id=$1 AND status='ACTIVE' AND starts_at<=now() AND ends_at>now()
                         FOR SHARE`,
                        [values.campaign_id]
                    );
                    if (!campaign.rowCount) fail(409, "Donation campaign is not active");
                }
                const limit = await client.query(
                    `SELECT $1::numeric > ${config.amountLimit} AS exceeds_limit
                     FROM financial_settings WHERE id=1 FOR SHARE`,
                    [values.amount]
                );
                if (limit.rows[0].exceeds_limit) {
                    fail(400, "Amount exceeds the configured financial limit");
                }
                const inserted = await client.query(
                    `INSERT INTO ${config.table}(${columns.join(",")})
                     VALUES(${placeholders}) RETURNING id,reference,status,amount,currency,created_at`,
                    columns.map((column) => values[column])
                );
                const record = inserted.rows[0];
                await audit(client, req, `${kind.toUpperCase()}_CREATED`, kind, record.id);
                return { status: 201, body: record };
            }
        ));
        sendIdempotent(res, row);
    }));

    router.get(`${base}/:id`, requireFinance(readPermission), route(async (req, res) => {
        const result = await pool.query(
            `SELECT ${config.listColumns}${kind==="collections"?collectionDetails:""} FROM ${config.table} ${alias}
             ${kind==="collections"?collectionJoins:""}
             WHERE ${alias}.id=$1 AND public.qa_fixture_visible('${fixtureType}',${alias}.id,$2) ${campaignPredicate("$2")}`,
            [uuid(req.params.id),includeQaFixtures(req)]
        );
        if (!result.rowCount) fail(404, "Financial record not found");
        if(kind==="collections"&&req.user.role_code==="ADMIN"){
            const history=await pool.query(`SELECT a.action,u.full_name AS actor,a.created_at,a.metadata->>'reason' AS reason
                FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.entity_type='collections' AND a.entity_id=$1
                ORDER BY a.created_at,a.id`,[req.params.id]);
            result.rows[0].verification_history=history.rows;
        }
        res.json(result.rows[0]);
    }));

    router.patch(`${base}/:id`, requireFinance(updatePermission), route(async (req, res) => {
        const body = bodyObject(req.body);
        const updates = [];
        const values = [uuid(req.params.id)];
        for (const [field, validate] of Object.entries(config.updateFields)) {
            if (Object.hasOwn(body, field)) {
                values.push(validate(body[field]));
                updates.push(`${field}=$${values.length}`);
            }
        }
        if (!updates.length) fail(400, "No editable fields supplied");
        if (protectedAuthentication) {
            const changes=Object.fromEntries(updates.map((field,index)=>[field.split("=")[0],values[index+1]]));
            return res.json(await changeProtectedRecord(req,kind,values[0],changes));
        }
        const result = await transaction(async (client) => {
            const {rows:[current]} = await client.query(
                `SELECT * FROM ${config.table} WHERE id=$1 FOR UPDATE`,[values[0]]);
            if (!current) fail(404,"Financial record not found");
            if (current.status!=="PENDING") fail(409,"Only pending records can be updated");
            const limit = await client.query(`SELECT $1::numeric > ${config.amountLimit} AS exceeds_limit FROM financial_settings WHERE id=1 FOR SHARE`, [body.amount == null ? current.amount : money(body.amount)]);
            if (limit.rows[0].exceeds_limit) fail(400, "Amount exceeds the configured financial limit");
            const method = manualMethod(body.payment_method ?? current.payment_method);
            await requireActiveMethod(client,method);
            await checkReference(client,method,Object.hasOwn(body,"payment_reference")?
                body.payment_reference:current.payment_reference,false,current.id,kind);
            if (["amount","payment_method","payment_reference","payer_id","donor_name","donor_user_id","collected_at","donated_at"]
                .some(field=>Object.hasOwn(body,field))) {
                const evidenceColumn = kind==="collections"?"collection_id":"donation_id";
                const attached = await client.query(`SELECT 1 FROM financial_evidence WHERE ${evidenceColumn}=$1 LIMIT 1`,[current.id]);
                if (attached.rowCount) fail(409,"Payment details cannot change after evidence is attached");
            }
            const changed = await client.query(
                `UPDATE ${config.table} SET ${updates.join(",")},updated_at=NOW()
                 WHERE id=$1 AND status='PENDING'
                 RETURNING id,reference,status,amount,currency,updated_at`,
                values
            );
            if (!changed.rowCount) {
                const exists = await client.query(`SELECT status FROM ${config.table} WHERE id=$1`, [values[0]]);
                if (!exists.rowCount) fail(404, "Financial record not found");
                fail(409, "Only pending records can be updated");
            }
            await audit(client, req, `${kind.toUpperCase()}_UPDATED`, kind, values[0], {
                fields: updates.map((item) => item.split("=")[0])
            });
            return changed.rows[0];
        });
        res.json(result);
    }));

    router.delete(`${base}/:id`, requireFinance(updatePermission), route(async (req, res) => {
        const id = uuid(req.params.id);
        if (protectedAuthentication) return res.json(await changeProtectedRecord(req,kind,id,null));
        const result = await transaction(async (client) => {
            const changed = await client.query(
                `UPDATE ${config.table}
                 SET status='CANCELLED',updated_at=NOW()
                 WHERE id=$1 AND status='PENDING'
                 RETURNING id,reference,status`,
                [id]
            );
            if (!changed.rowCount) {
                const exists = await client.query(`SELECT status FROM ${config.table} WHERE id=$1`, [id]);
                if (!exists.rowCount) fail(404, "Financial record not found");
                fail(409, "Only pending records can be cancelled");
            }
            await audit(client, req, `${kind.toUpperCase()}_CANCELLED`, kind, id);
            return changed.rows[0];
        });
        res.json(result);
    }));

    for (const action of ["verify", "approve", "reject"]) {
        router.post(`${base}/:id/${action}`, requireFinance(`finance.${config.key}.${action}`), route(async (req, res) => {
            const id = uuid(req.params.id);
            if (kind==="collections" && action==="approve" && req.user.role_code!=="ADMIN")
                fail(403,"Only ADMIN may approve a collection");
            const reason = action === "reject" ? text(bodyObject(req.body).reason, 500, true) : null;
            if (protectedAuthentication) {
                try {
                    const {rows:[result]}=kind==="collections" && action==="verify"
                        ? await pool.query("SELECT ghhf_finance.verify_collection($1,$2,$3,$4,$5) AS record",
                            [req.user.id,req.sessionId,id,req.body?.cheque_cleared===true,req.body?.payer_photo_attested===true])
                        : await pool.query(
                        "SELECT ghhf_finance.review_record($1,$2,$3,$4,$5,$6,$7) AS record",
                        [req.user.id,req.sessionId,kind,id,action,reason,req.body?.cheque_cleared===true]);
                    if(!result.record) fail(404,"Financial record not found");
                    return res.json(result.record);
                } catch(error) {
                    if(error.code==="42501" && error.message.startsWith("permission denied")) fail(503,"Financial review gateway unavailable");
                    if(error.code==="42501" && kind==="collections") fail(403,"Collection review requires an authorized reviewer other than the creator");
                    if(error.code==="42501") fail(403,"An independent authorized financial reviewer is required");
                    if(error.code==="23514") fail(409,error.message);
                    if(error.code==="22023") fail(400,"Invalid financial review");
                    throw error;
                }
            }
            const result = await transaction(async (client) => {
                const locked = await client.query(
                    `SELECT * FROM ${config.table} WHERE id=$1 FOR UPDATE`,
                    [id]
                );
                if (!locked.rowCount) fail(404, "Financial record not found");
                const current = locked.rows[0].status;
                if (action === "verify" && req.user.role_code !== "ADMIN" && locked.rows[0].created_by === req.user.id) {
                    fail(403, "The record creator cannot verify their own transaction");
                }
                if (action === "approve") {
                    if ((kind==="collections" || req.user.role_code !== "ADMIN") && locked.rows[0].created_by === req.user.id) {
                        fail(403, "The record creator cannot approve their own transaction");
                    }
                    if (req.user.role_code !== "ADMIN" && locked.rows[0].verified_by === req.user.id) {
                        fail(403, "The verifier cannot approve the same transaction");
                    }
                    const live = await client.query(
                        `SELECT s.live_finance_enabled,COALESCE(f.enabled,FALSE) AS feature_enabled
                         FROM financial_settings s
                         LEFT JOIN feature_flags f ON f.code='LIVE_FINANCE'
                         WHERE s.id=1`
                    );
                    if (!live.rows[0] || live.rows[0].live_finance_enabled || live.rows[0].feature_enabled) {
                        fail(409, "LIVE_FINANCE is disabled; approval posting is locked");
                    }
                }
                let expected;
                let update;
                if (action === "verify") {
                    expected = ["PENDING"];
                    update = "status='VERIFIED',verified_by=$2,verified_at=NOW(),review_reason=NULL";
                } else if (action === "approve") {
                    expected = ["VERIFIED"];
                    update = "status='APPROVED',approved_by=$2,approved_at=NOW()";
                } else {
                    expected = ["PENDING", "VERIFIED"];
                    update = "status='REJECTED',rejected_by=$2,rejected_at=NOW(),review_reason=$3";
                }
                if (!expected.includes(current)) fail(409, `Cannot ${action} a ${current.toLowerCase()} record`);
                if (action!=="reject") {
                    const payment=locked.rows[0];
                    if (kind==="collections") {
                        if (!payment.payer_id&&!payment.donor_name) fail(409,"An identified payer is required for a collection receipt");
                        if(action==="verify"&&req.user.role_code==="ADMIN") {
                            if(req.body?.payer_photo_attested===true) {
                                await client.query(`INSERT INTO collection_payer_photos
                                    (collection_id,payer_id,mime_type,file_data,sha256,verified_by)
                                    SELECT p.collection_id,c.payer_id,p.mime_type,p.file_data,p.sha256,$2
                                    FROM agent_collection_photo_intake p JOIN financial_collections c ON c.id=p.collection_id
                                    WHERE p.collection_id=$1 ON CONFLICT(collection_id) DO NOTHING`,[id,req.user.id]);
                            }
                            await copyApprovedPayerPhoto(client,id,req.user.id);
                        }
                        const photo=await client.query("SELECT 1 FROM collection_payer_photos WHERE collection_id=$1 AND payer_id IS NOT DISTINCT FROM $2",[id,payment.payer_id]);
                        if(!photo.rowCount) fail(409,"An actual verified payer photograph is required");
                    }
                    const method=manualMethod(payment.payment_method);
                    await requireActiveMethod(client,method);
                    await checkReference(client,method,payment.payment_reference,false,id,kind);
                    await requireEvidence(client,"financial_evidence",kind==="collections"?"collection_id":"donation_id",
                        id,method,action==="verify",req.body);
                    if (action==="approve"&&method==="CHEQUE"&&!payment.cheque_cleared_at) fail(409,"Cheque clearance was not verified");
                    if (action==="verify"&&method==="CHEQUE") update+=",cheque_cleared_at=NOW()";
                }
                const updated = await client.query(
                    `UPDATE ${config.table} SET ${update},updated_at=NOW()
                     WHERE id=$1 RETURNING id,reference,status,review_reason,updated_at`,
                    action === "reject" ? [id, req.user.id, reason] : [id, req.user.id]
                );
                if (action === "approve") {
                    const capability = await client.query(
                        `SELECT s.internal_finance_enabled,s.receipt_prefix,
                                COALESCE(f.enabled,FALSE) AS live_enabled
                         FROM financial_settings s
                         LEFT JOIN feature_flags f ON f.code='LIVE_FINANCE'
                         WHERE s.id=1`
                    );
                    if (!capability.rows[0]?.internal_finance_enabled ||
                        capability.rows[0].live_enabled) {
                        fail(409, "Internal financial posting is not activated");
                    }

                    const record = await client.query(
                        kind === "collections"
                            ? `SELECT c.reference,c.amount,c.category,c.payment_method,c.collected_at,c.collector_id,
                                      COALESCE(u.full_name,c.donor_name) AS recipient_name
                               FROM financial_collections c
                               LEFT JOIN users u ON u.id=c.payer_id
                               WHERE c.id=$1`
                            : `SELECT d.reference,d.amount,d.purpose AS category,
                                      d.payment_method,d.donated_at,d.campaign_id,
                                      COALESCE(d.donor_name,u.full_name) AS recipient_name
                               FROM financial_donations d
                               LEFT JOIN users u ON u.id=d.donor_user_id
                               WHERE d.id=$1`,
                        [id]
                    );
                    if (!record.rowCount) fail(404, "Financial record not found");
                    if (!record.rows[0].recipient_name?.trim()) fail(409,"A receipt recipient is required");
                    let campaignFund = null;
                    if (kind === "donations" && record.rows[0].campaign_id) {
                        const {rows:[campaign]} = await client.query("SELECT fund_classification FROM donation_campaigns WHERE id=$1 FOR SHARE",[record.rows[0].campaign_id]);
                        campaignFund = campaign?.fund_classification;
                        if (!["RESTRICTED","UNRESTRICTED"].includes(campaignFund)) fail(409,"Campaign fund classification requires approval before financial posting");
                    }
                    const mapping = await client.query(
                        `SELECT m.debit_account_id,m.credit_account_id
                         FROM financial_account_mappings m
                         JOIN financial_accounts da ON da.id=m.debit_account_id AND da.active=TRUE
                         JOIN financial_accounts ca ON ca.id=m.credit_account_id AND ca.active=TRUE
                         WHERE m.record_type=$1 AND m.category=$2
                           AND m.payment_method=$3 AND m.active=TRUE
                         FOR SHARE`,
                        [kind === "collections" ? "COLLECTION" : "DONATION",
                         record.rows[0].campaign_id ? "__CAMPAIGN__" : "__DEFAULT__",
                         record.rows[0].payment_method || "CASH"]
                    );
                    if (!mapping.rowCount) {
                        fail(409, "No active approved accounting mapping exists for this transaction");
                    }

                    if (campaignFund === "RESTRICTED") {
                        const {rows:[account]} = await client.query("SELECT id FROM financial_accounts WHERE code='2002' AND account_type='LIABILITY' AND active FOR SHARE");
                        if (!account) fail(409,"Restricted funds account unavailable");
                        mapping.rows[0].credit_account_id = account.id;
                    }
                    if (kind === "collections" && record.rows[0].payment_method === "CASH") {
                        const {rows:[collector]} = await client.query(`SELECT u.role_code,u.active,ap.parent_agent_id,
                            parent.active AS parent_active,parent.role_code AS parent_role
                            FROM users u LEFT JOIN agent_profiles ap ON ap.user_id=u.id
                            LEFT JOIN users parent ON parent.id=ap.parent_agent_id WHERE u.id=$1 FOR SHARE OF u`,
                            [record.rows[0].collector_id]);
                        if (["AGENT","SUB_AGENT"].includes(collector?.role_code)) {
                            if (!collector.active) fail(409,"Inactive agent collector");
                            const custodyAgent=collector.role_code==="AGENT"?record.rows[0].collector_id:collector.parent_agent_id;
                            if(!custodyAgent||(collector.role_code==="SUB_AGENT"&&(!collector.parent_active||collector.parent_role!=="AGENT"))) {
                                fail(409,"Cash collected by a sub-agent requires an assigned active parent agent");
                            }
                            const {rows:[account]} = await client.query("SELECT q.receivable_id FROM agent_account_config q JOIN financial_accounts a ON a.id=q.receivable_id AND a.active WHERE q.id=1");
                            if (!account || account.receivable_id===mapping.rows[0].credit_account_id) fail(409,"Agent receivable configuration unavailable");
                            mapping.rows[0].debit_account_id=account.receivable_id;
                            await client.query("UPDATE financial_collections SET cash_custody_agent_id=$2 WHERE id=$1",[id,custodyAgent]);
                        }
                    }
                    const transactionIdentifier =
                        `${kind === "collections" ? "COL" : "DON"}-${crypto.randomUUID().replaceAll("-","").slice(0,20).toUpperCase()}`;
                    const transaction = await client.query(
                        `INSERT INTO financial_transactions
                         (transaction_identifier,record_type,collection_id,donation_id,amount,status,
                          posting_actor,posted_at)
                         VALUES($1,$2,$3,$4,$5,'POSTED',$6,NOW())
                         RETURNING id`,
                        [transactionIdentifier,
                         kind === "collections" ? "COLLECTION" : "DONATION",
                         kind === "collections" ? id : null,
                         kind === "donations" ? id : null,
                         record.rows[0].amount,
                         req.user.id]
                    );
                    const journal = await client.query(
                        `INSERT INTO financial_journals
                         (journal_identifier,transaction_id,posting_date,accounting_classification,
                          status,posting_actor,posted_at)
                         VALUES($1,$2,CURRENT_DATE,$3,'DRAFT',$4,NULL)
                         RETURNING id`,
                        [`JRN-${crypto.randomUUID().replaceAll("-","").slice(0,20).toUpperCase()}`,
                         transaction.rows[0].id,
                         kind === "collections" ? "COLLECTION_APPROVAL" : "DONATION_APPROVAL",
                         req.user.id]
                    );
                    await client.query(
                        `INSERT INTO financial_journal_lines
                         (journal_id,account_id,side,amount,line_memo)
                         VALUES($1,$2,'DEBIT',$4,$5),
                               ($1,$3,'CREDIT',$4,$5)`,
                        [journal.rows[0].id,
                         mapping.rows[0].debit_account_id,
                         mapping.rows[0].credit_account_id,
                         record.rows[0].amount,
                         `${record.rows[0].reference} approved posting`]
                    );
                    await client.query(
                        `UPDATE financial_journals
                         SET status='POSTED',posted_at=NOW()
                         WHERE id=$1 AND status='DRAFT'`,
                        [journal.rows[0].id]
                    );
                    await client.query(
                        `INSERT INTO financial_receipts
                         (receipt_number,transaction_id,recipient_name,amount,payment_method,
                          transaction_date,approval_date)
                         VALUES($1,$2,$3,$4,$5,CURRENT_DATE,NOW())`,
                        [`${capability.rows[0].receipt_prefix}-${crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase()}`,
                         transaction.rows[0].id,
                         record.rows[0].recipient_name,
                         record.rows[0].amount,
                         record.rows[0].payment_method]
                    );
                    updated.rows[0].transaction_id = transaction.rows[0].id;
                    updated.rows[0].journal_id = journal.rows[0].id;
                }
                await audit(client, req, `${kind.toUpperCase()}_${action.toUpperCase()}`, kind, id, {
                    reason
                });
                return updated.rows[0];
            });
            res.json(result);
        }));
    }

    router.get(`${base}/:id/evidence`, requireFinance("finance.evidence.read"), route(async (req, res) => {
        const id = uuid(req.params.id);
        const column = kind === "collections" ? "collection_id" : "donation_id";
        const result = await pool.query(
            `SELECT id,original_name,mime_type,file_size,sha256,uploaded_by,created_at,evidence_kind
             FROM financial_evidence WHERE ${column}=$1 ORDER BY created_at DESC`,
            [id]
        );
        res.json({ rows: result.rows });
    }));

    router.put(
        `${base}/:id/evidence`,
        requireFinance("finance.evidence.submit"),
        express.raw({ type: [...FILE_TYPES], limit: MAX_FILE_SIZE }),
        uploadParserError,
        route(async (req, res) => {
            const id = uuid(req.params.id);
            if (protectedAuthentication) {
                const entity=kind==="collections"?"financial_collections":"financial_donations";
                const {rows:[parent]}=await pool.query(`SELECT payment_method FROM ${entity} WHERE id=$1`,[id]);
                if(!parent) fail(404,"Financial record not found");
                const {mime,name,kind:evidenceKind}=evidenceFile(req,manualMethod(parent.payment_method));
                try {
                    const {rows:[result]}=kind==="collections"
                        ? await pool.query("SELECT ghhf_finance.attach_collection_evidence($1,$2,$3,$4,$5,$6,$7) AS evidence",
                            [req.user.id,req.sessionId,id,name,mime,evidenceKind,req.body])
                        : await pool.query(
                        "SELECT ghhf_finance.attach_evidence($1,$2,$3,$4,$5,$6,$7,$8) AS evidence",
                        [req.user.id,req.sessionId,kind,id,name,mime,evidenceKind,req.body]);
                    if(!result.evidence) fail(404,"Financial record not found");
                    return res.status(201).json(result.evidence);
                } catch(error) {
                    if(error.code==="42501") fail(403,"Evidence access denied");
                    if(error.code==="23505") fail(409,"Duplicate evidence");
                    if(error.code==="23514") fail(409,"Evidence can only be added to pending records");
                    if(error.code==="22023") fail(400,"Evidence does not meet payment or file requirements");
                    throw error;
                }
            }
            const result = await transaction(async (client) => {
                const table = kind === "collections" ? "financial_collections" : "financial_donations";
                const column = kind === "collections" ? "collection_id" : "donation_id";
                const entityType = kind === "collections" ? "COLLECTION" : "DONATION";
                const parent = await client.query(
                    `SELECT status,payment_method FROM ${table} WHERE id=$1 FOR UPDATE`,
                    [id]
                );
                if (!parent.rowCount) fail(404, "Financial record not found");
                if (parent.rows[0].status !== "PENDING") fail(409, "Evidence can only be added to pending records");
                const {mime,name,kind:evidenceKind,digest}=evidenceFile(req,manualMethod(parent.rows[0].payment_method));
                const inserted = await client.query(
                    `INSERT INTO financial_evidence
                     (entity_type,${column},original_name,mime_type,file_data,file_size,sha256,uploaded_by,evidence_kind)
                     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
                     RETURNING id,original_name,mime_type,file_size,sha256,created_at`,
                    [entityType,id,name,mime,req.body,req.body.length,digest,req.user.id,evidenceKind]
                );
                await audit(client, req, "FINANCIAL_EVIDENCE_UPLOADED", kind, id, {
                    evidence_id: inserted.rows[0].id,
                    sha256: digest
                });
                return inserted.rows[0];
            });
            res.status(201).json(result);
        })
    );
}

attachEntityRoutes("collections", entities.collections);
attachEntityRoutes("donations", entities.donations);

router.get("/stats", requireFinance("finance.stats.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT 'collections' AS entity,status,count(*)::int AS count,
                COALESCE(sum(amount),0)::text AS amount
         FROM financial_collections c WHERE status <> 'CANCELLED' AND public.qa_fixture_visible('collection',c.id,$1)
         GROUP BY status
         UNION ALL
         SELECT 'donations' AS entity,status,count(*)::int AS count,
                COALESCE(sum(amount),0)::text AS amount
         FROM financial_donations d WHERE status <> 'CANCELLED'
           AND public.qa_fixture_visible('donation',d.id,$1) AND public.qa_fixture_visible('campaign',d.campaign_id,$1)
         GROUP BY status
         ORDER BY entity,status`, [includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

router.get("/trial-balance", requireFinance("finance.ledger.read"), route(async (req, res) => {
    const result = await pool.query(
        `WITH balances AS (
           SELECT l.account_id,
                  coalesce(sum(l.amount) FILTER (WHERE l.side='DEBIT'),0) AS debit_total,
                  coalesce(sum(l.amount) FILTER (WHERE l.side='CREDIT'),0) AS credit_total
           FROM financial_journal_lines l JOIN financial_journals j ON j.id=l.journal_id AND j.status='POSTED'
           JOIN financial_transactions t ON t.id=j.transaction_id AND t.status='POSTED'
           LEFT JOIN financial_donations d ON d.id=t.donation_id
           LEFT JOIN agent_deposits p ON p.id=t.deposit_id
           WHERE public.qa_fixture_visible('collection',t.collection_id,$1)
             AND public.qa_fixture_visible('donation',t.donation_id,$1)
             AND public.qa_fixture_visible('campaign',d.campaign_id,$1)
             AND public.qa_fixture_visible('deposit',t.deposit_id,$1)
             AND public.qa_fixture_visible('user',p.agent_id,$1)
           GROUP BY l.account_id
         )
         SELECT a.id AS account_id,a.code,a.name,a.account_type,
                coalesce(b.debit_total,0) AS debit_total,coalesce(b.credit_total,0) AS credit_total,
                coalesce(b.debit_total-b.credit_total,0) AS debit_minus_credit
         FROM financial_accounts a LEFT JOIN balances b ON b.account_id=a.id
         WHERE public.qa_fixture_visible('account',a.id,$1) ORDER BY a.code`, [includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

router.get("/receipts", requireFinance("finance.receipts.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT r.id,r.receipt_number,r.transaction_id,r.recipient_name,r.amount,
                r.payment_method,r.transaction_date,r.approval_date,r.created_at
         FROM financial_receipts r JOIN financial_transactions t ON t.id=r.transaction_id
         LEFT JOIN financial_donations d ON d.id=t.donation_id
         WHERE public.qa_fixture_visible('receipt',r.id,$1)
           AND public.qa_fixture_visible('collection',t.collection_id,$1)
           AND public.qa_fixture_visible('donation',t.donation_id,$1)
           AND public.qa_fixture_visible('campaign',d.campaign_id,$1)
         ORDER BY r.created_at DESC`, [includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

router.get("/receipts/:id", requireFinance("finance.receipts.read"), route(async (req, res) => {
    const id = uuid(req.params.id);
    const result = await pool.query(
        `SELECT r.id,r.receipt_number,r.transaction_id,r.recipient_name,r.amount,
                r.payment_method,r.transaction_date,r.approval_date,r.created_at,
                t.transaction_identifier,t.record_type
         FROM financial_receipts r
         JOIN financial_transactions t ON t.id=r.transaction_id
         LEFT JOIN financial_donations d ON d.id=t.donation_id
         WHERE r.id=$1 AND public.qa_fixture_visible('receipt',r.id,$2)
           AND public.qa_fixture_visible('collection',t.collection_id,$2)
           AND public.qa_fixture_visible('donation',t.donation_id,$2)
           AND public.qa_fixture_visible('campaign',d.campaign_id,$2)`,
        [id,includeQaFixtures(req)]
    );
    if (!result.rowCount) fail(404, "Receipt not found");
    res.json(result.rows[0]);
}));

router.get("/settings", requireFinance("finance.settings.read"), route(async (req, res) => {
    const settings = await getFinanceSettings();
    if (req.user.role_code !== "ADMIN") return res.json(settings);
    const {rows} = await pool.query(`
        SELECT entry_type, calculation_basis->>'component' AS component, amount, currency, status, created_at
        FROM incentive_ledger ORDER BY created_at DESC,id DESC LIMIT 25`);
    const balances = await pool.query("SELECT coalesce(sum(available_balance),0) available FROM incentive_wallets");
    res.json({...settings, recentIncentives:rows, availableTotal:balances.rows[0].available});
}));

router.get("/readiness", route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") fail(403,"Only ADMIN can review financial readiness");
    res.json(await financeReadiness());
}));

router.patch("/settings", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const keys = Object.keys(body);
    if (!keys.length || keys.some((key) =>
        !settingsColumns.has(key) &&
        !["live_finance_enabled","internal_finance_enabled","receipt_prefix"].includes(key)
    )) {
        fail(400, "Only approved financial settings can be updated");
    }
    if (body.live_finance_enabled === true) fail(409, "LIVE_FINANCE is permanently disabled in this deployment");
    if (body.live_finance_enabled != null && typeof body.live_finance_enabled !== "boolean") {
        fail(400, "Invalid live finance setting");
    }
    const assignments = [];
    const values = [];
    if (Object.hasOwn(body, "receipt_prefix")) {
        const prefix = text(body.receipt_prefix, 20, true).toUpperCase();
        if (!/^[A-Z0-9-]+$/.test(prefix)) fail(400, "Invalid receipt prefix");
        values.push(prefix);
        assignments.push(`receipt_prefix=$${values.length}`);
    }
    if (Object.hasOwn(body, "currency")) {
        values.push(currency(body.currency));
        assignments.push(`currency=$${values.length}`);
    }
    for (const field of ["collection_limit", "donation_limit"]) {
        if (Object.hasOwn(body, field)) {
            const value = body[field];
            if (
                typeof value !== "number" && typeof value !== "string"
            ) fail(400, "Invalid financial limit");
            const parsed = String(value);
            if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(parsed) || Number(parsed) <= 0) {
                fail(400, "Invalid financial limit");
            }
            values.push(parsed);
            assignments.push(`${field}=$${values.length}`);
        }
    }
    if (body.internal_finance_enabled === true && protectedAuthentication) fail(409,"Reactivation is locked pending owner-approved qualification and implementation");
    if (Object.hasOwn(body, "internal_finance_enabled")) {
        if (typeof body.internal_finance_enabled !== "boolean") {
            fail(400, "Invalid internal finance setting");
        }
        values.push(body.internal_finance_enabled);
        assignments.push(`internal_finance_enabled=$${values.length}`);
    }
    if (protectedAuthentication) {
        const changes = Object.fromEntries(assignments.map((assignment,index) => [assignment.split("=")[0],values[index]]));
        await pool.query(
            "SELECT ghhf_finance.update_settings($1,$2,$3,$4,$5,$6,$7)",
            [req.user.id,req.sessionId,changes.currency,changes.collection_limit,changes.donation_limit,
             changes.receipt_prefix,changes.internal_finance_enabled===false]
        );
        return res.json(await getFinanceSettings());
    }
    await transaction(async (client) => {
        if (assignments.length) {
            values.push(req.user.id);
            await client.query(
                `UPDATE financial_settings
                 SET ${assignments.join(",")},updated_by=$${values.length},updated_at=NOW()
                 WHERE id=1`,
                values
            );
            await audit(client, req, "FINANCIAL_SETTINGS_UPDATED", "financial_settings", "1", {
                fields: assignments.map((item) => item.split("=")[0])
            });
        }
        await client.query("UPDATE feature_flags SET enabled=FALSE WHERE code='LIVE_FINANCE'");
    });
    res.json(await getFinanceSettings());
}));

router.get("/accountant-permissions", requireFinance("finance.settings.read"), route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") fail(403, "Only ADMIN can manage financial permissions");
    const result = await pool.query(
        `SELECT u.id,u.full_name,u.email,u.active,u.designation_id,d.name AS designation,
                COALESCE(json_agg(json_build_object(
                    'permission_code',up.permission_code,'granted_at',up.granted_at
                )) FILTER (WHERE up.permission_code IS NOT NULL),'[]'::json) AS permissions
         FROM users u
         LEFT JOIN designations d ON d.id=u.designation_id
         LEFT JOIN user_permissions up ON up.user_id=u.id
            AND up.permission_code LIKE 'finance.%'
         WHERE u.role_code='EMPLOYEE' AND u.active=TRUE
         GROUP BY u.id,u.full_name,u.email,u.active,u.designation_id,d.name
         ORDER BY u.full_name`
    );
    res.json({ rows: result.rows });
}));

router.post("/accountant-permissions/:userId", requireFinance("finance.settings.update"), route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") fail(403, "Only ADMIN can grant financial permissions");
    const body = bodyObject(req.body);
    const permission = text(body.permission_code,120,true);
    if (!permission.startsWith("finance.")) fail(400, "Only finance permissions can be granted here");
    const reason = text(body.reason,500,true);
    const userId = uuid(req.params.userId);
    if (protectedAuthentication) {
        try {
            const {rows:[result]}=await pool.query(
                "SELECT ghhf_finance.set_employee_permission($1,$2,$3,$4,$5,true) AS changed",
                [req.user.id,req.sessionId,userId,permission,reason]);
            if (!result.changed) fail(409,"Permission is already granted");
            return res.status(201).json(result.changed);
        } catch (error) {
            if (error.code==="22023") fail(400,"Select an active employee and a registered financial permission");
            throw error;
        }
    }
    const result = await transaction(async (client) => {
        const employee = await client.query(
            `SELECT id,active FROM users WHERE id=$1 AND role_code='EMPLOYEE' FOR UPDATE`,
            [userId]
        );
        if (!employee.rowCount || !employee.rows[0].active) fail(409, "Active EMPLOYEE account required");
        const granted = await client.query(
            `INSERT INTO user_permissions(user_id,permission_code,granted_by)
             VALUES($1,$2,$3)
             ON CONFLICT(user_id,permission_code) DO NOTHING
             RETURNING user_id,permission_code,granted_by,granted_at`,
            [userId,permission,req.user.id]
        );
        await client.query(
            `INSERT INTO permission_history
             (user_id,permission_code,action,changed_by,reason)
             VALUES($1,$2,'GRANT',$3,$4)`,
            [userId,permission,req.user.id,reason]
        );
        await audit(client, req, "FINANCIAL_PERMISSION_GRANTED", "user_permission", userId,
            { permission_code:permission, reason });
        if (!granted.rowCount) fail(409, "Permission is already granted");
        return granted.rows[0];
    });
    res.status(201).json(result);
}));

router.delete("/accountant-permissions/:userId/:permission", requireFinance("finance.settings.update"), route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") fail(403, "Only ADMIN can revoke financial permissions");
    const userId = uuid(req.params.userId);
    const permission = text(req.params.permission,120,true);
    if (!permission.startsWith("finance.")) fail(400, "Only finance permissions can be revoked here");
    const reason = text(req.query.reason,500,true) || "ADMIN permission revocation";
    if (protectedAuthentication) {
        try {
            const {rows:[result]}=await pool.query(
                "SELECT ghhf_finance.set_employee_permission($1,$2,$3,$4,$5,false) AS changed",
                [req.user.id,req.sessionId,userId,permission,reason]);
            if (!result.changed) fail(409,"Permission is not granted");
            return res.json(result.changed);
        } catch (error) {
            if (error.code==="22023") fail(400,"Select an employee and a registered financial permission");
            throw error;
        }
    }
    const result = await transaction(async (client) => {
        const revoked = await client.query(
            `DELETE FROM user_permissions
             WHERE user_id=$1 AND permission_code=$2
             RETURNING user_id,permission_code`,
            [userId,permission]
        );
        if (!revoked.rowCount) fail(409, "Permission is not granted");
        await client.query(
            `INSERT INTO permission_history
             (user_id,permission_code,action,changed_by,reason)
             VALUES($1,$2,'REVOKE',$3,$4)`,
            [userId,permission,req.user.id,reason]
        );
        await audit(client, req, "FINANCIAL_PERMISSION_REVOKED", "user_permission", userId,
            { permission_code:permission, reason });
        return revoked.rows[0];
    });
    res.json(result);
}));

router.get("/accounts", requireFinance("finance.ledger.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT id,code,name,account_type,active,opening_balance,created_at,updated_at
         FROM financial_accounts ORDER BY code`
    );
    res.json({ rows: result.rows });
}));

router.post("/accounts", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const code = text(body.code, 40, true).toUpperCase();
    const name = text(body.name, 150, true);
    const accountType = text(body.account_type, 30, true).toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(code)) fail(400, "Invalid account code");
    if (!["CASH","BANK","AGENT_RECEIVABLE","DONATION_INCOME","COLLECTION_CLEARING","OTHER","CHEQUE_CLEARING","LIABILITY","FUND_BALANCE","COLLECTION_INCOME","EXPENSE"].includes(accountType)) {
        fail(400, "Invalid account type");
    }
    const openingBalance = body.opening_balance == null ? "0.00" : String(body.opening_balance);
    if (!/^0(?:\.0{1,2})?$/.test(openingBalance) && !/^[1-9]\d{0,13}(?:\.\d{1,2})?$/.test(openingBalance)) {
        fail(400, "Invalid opening balance");
    }
    const result = await transaction(async (client) => {
        const inserted = await client.query(
            `INSERT INTO financial_accounts
             (code,name,account_type,active,opening_balance,created_by)
             VALUES($1,$2,$3,FALSE,$4,$5)
             RETURNING id,code,name,account_type,active,opening_balance`,
            [code,name,accountType,openingBalance,req.user.id]
        );
        await audit(client, req, "FINANCIAL_ACCOUNT_CREATED", "financial_account", inserted.rows[0].id, { code, accountType });
        return inserted.rows[0];
    });
    res.status(201).json(result);
}));

router.patch("/accounts/:id", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const id = uuid(req.params.id);
    if (Object.hasOwn(body,"opening_balance")) {
        fail(409, "Opening balances cannot be changed after account configuration");
    }
    const assignments = [];
    const values = [id];
    if (Object.hasOwn(body,"name")) {
        values.push(text(body.name,150,true));
        assignments.push(`name=$${values.length}`);
    }
    if (Object.hasOwn(body,"active")) {
        if (typeof body.active !== "boolean") fail(400, "Invalid account status");
        values.push(body.active);
        assignments.push(`active=$${values.length}`);
    }
    if (!assignments.length) fail(400, "No account fields supplied");
    const result = await transaction(async (client) => {
        const updated = await client.query(
            `UPDATE financial_accounts SET ${assignments.join(",")},updated_at=NOW()
             WHERE id=$1
             RETURNING id,code,name,account_type,active,opening_balance`,
            values
        );
        if (!updated.rowCount) fail(404, "Financial account not found");
        await audit(client, req, "FINANCIAL_ACCOUNT_UPDATED", "financial_account", id, { fields: Object.keys(body) });
        return updated.rows[0];
    });
    res.json(result);
}));

router.get("/account-mappings", requireFinance("finance.ledger.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT m.id,m.record_type,m.category,m.payment_method,
                m.debit_account_id,da.code AS debit_account_code,
                m.credit_account_id,ca.code AS credit_account_code,
                m.active,m.configured_by,m.configured_at,m.reason,m.created_at,m.updated_at
         FROM financial_account_mappings m
         JOIN financial_accounts da ON da.id=m.debit_account_id
         JOIN financial_accounts ca ON ca.id=m.credit_account_id
         ORDER BY m.record_type,m.category,m.payment_method`
    );
    res.json({ rows: result.rows });
}));

router.post("/account-mappings", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const recordType = text(body.record_type,20,true).toUpperCase();
    if (!["COLLECTION","DONATION"].includes(recordType)) fail(400, "Invalid record type");
    const category = text(body.category,80,true);
    const paymentMethod = text(body.payment_method,40,true).toUpperCase();
    const debitAccountId = uuid(body.debit_account_id);
    const creditAccountId = uuid(body.credit_account_id);
    const reason = text(body.reason,500,true);
    const result = await transaction(async (client) => {
        const inserted = await client.query(
            `INSERT INTO financial_account_mappings
             (record_type,category,payment_method,debit_account_id,credit_account_id,
              active,configured_by,configured_at,reason)
             VALUES($1,$2,$3,$4,$5,FALSE,$6,NOW(),$7)
             RETURNING id,record_type,category,payment_method,debit_account_id,credit_account_id,
                       active,configured_by,configured_at,reason`,
            [recordType,category,paymentMethod,debitAccountId,creditAccountId,req.user.id,reason]
        );
        await audit(client, req, "FINANCIAL_MAPPING_CREATED", "financial_account_mapping",
            inserted.rows[0].id, { recordType, category, paymentMethod, reason });
        return inserted.rows[0];
    });
    res.status(201).json(result);
}));

router.patch("/account-mappings/:id", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    if (typeof body.active !== "boolean") fail(400, "Only explicit active status can be updated");
    const id = uuid(req.params.id);
    const result = await transaction(async (client) => {
        if (body.active) {
            const mapping = await client.query(
                `SELECT m.id,da.active AS debit_active,ca.active AS credit_active
                 FROM financial_account_mappings m
                 JOIN financial_accounts da ON da.id=m.debit_account_id
                 JOIN financial_accounts ca ON ca.id=m.credit_account_id
                 WHERE m.id=$1 FOR UPDATE OF m`,
                [id]
            );
            if (!mapping.rowCount) fail(404, "Accounting mapping not found");
            if (!mapping.rows[0].debit_active || !mapping.rows[0].credit_active) {
                fail(409, "Both mapped accounts must be active");
            }
        }
        const updated = await client.query(
            `UPDATE financial_account_mappings
             SET active=$2,configured_by=$3,configured_at=NOW(),updated_at=NOW()
             WHERE id=$1
             RETURNING id,record_type,category,payment_method,active,configured_at`,
            [id,body.active,req.user.id]
        );
        await audit(client, req, "FINANCIAL_MAPPING_STATUS_CHANGED", "financial_account_mapping",
            id, { active: body.active });
        return updated.rows[0];
    });
    res.json(result);
}));

router.get("/payment-methods", requireFinance("finance.settings.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT id,code,name,manual_only,active,created_at
         FROM financial_payment_methods ORDER BY name`
    );
    res.json({ rows: result.rows });
}));

router.patch("/payment-methods/:id", requireFinance("finance.settings.update"), route(async (req, res) => {
    const body = bodyObject(req.body);
    if (typeof body.active !== "boolean") fail(400, "Only explicit active status can be updated");
    const id = uuid(req.params.id);
    const result = await transaction(async (client) => {
        const updated = await client.query(
            `UPDATE financial_payment_methods
             SET active=$2
             WHERE id=$1 AND manual_only=TRUE
             RETURNING id,code,name,manual_only,active,created_at`,
            [id,body.active]
        );
        if (!updated.rowCount) fail(409, "Only manual payment methods can be configured");
        await audit(client, req, "MANUAL_PAYMENT_METHOD_STATUS_CHANGED",
            "financial_payment_method", id, { active: body.active });
        return updated.rows[0];
    });
    res.json(result);
}));

router.get("/agent-funds", requireFinance("finance.agent_funds.read"), route(async (req, res) => {
    const ownsFundScope = ["AGENT","SUB_AGENT"].includes(req.user.role_code);
    const params = [ownsFundScope ? req.user.id : null,includeQaFixtures(req)];
    const result = await pool.query(
        `SELECT u.id AS agent_id,u.full_name,p.agent_number,
                COALESCE(sum(CASE WHEN t.direction='CREDIT' THEN t.amount
                                  WHEN t.direction='DEBIT' THEN -t.amount END),0)::text AS balance,
                count(t.id)::int AS transaction_count
         FROM agent_profiles p
         JOIN users u ON u.id=p.user_id
         LEFT JOIN agent_fund_transactions t ON t.agent_id=p.user_id
         WHERE u.active=TRUE AND ($1::uuid IS NULL OR u.id=$1)
           AND public.qa_fixture_visible('user',u.id,$2)
         GROUP BY u.id,u.full_name,p.agent_number
         ORDER BY u.full_name LIMIT 1000`,
        params
    );
    res.json({ rows: result.rows });
}));

router.get("/agent-funds/:agentId/transactions", requireFinance("finance.agent_funds.read"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT"].includes(req.user.role_code) && req.user.id !== agentId) {
        fail(403, "Agent fund access is restricted to your own account");
    }
    const result = await pool.query(
        `SELECT id,agent_id,direction,amount,currency,transaction_type,reference,
                description,occurred_at,created_by,created_at,reconciliation_id
         FROM agent_fund_transactions
         WHERE agent_id=$1 AND public.qa_fixture_visible('user',agent_id,$2)
         ORDER BY occurred_at DESC,id DESC LIMIT 500`,
        [agentId,includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

router.post("/agent-funds/transactions", requireFinance("finance.agent_funds.write"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const agentId = uuid(body.agent_id);
    if (req.user.role_code === "SUB_AGENT") {
        fail(403, "SUB_AGENT cannot modify Agent Fund transactions");
    }
    if (req.user.role_code === "AGENT" && req.user.id !== agentId) {
        fail(403, "Agent transactions must remain within your own fund");
    }
    const direction = text(body.direction, 8, true).toUpperCase();
    if (!["CREDIT", "DEBIT"].includes(direction)) fail(400, "Direction must be CREDIT or DEBIT");
    const values = {
        agent_id: agentId,
        direction,
        amount: money(body.amount),
        currency: currency(body.currency),
        transaction_type: text(body.transaction_type, 40, true),
        reference: text(body.reference, 100),
        description: text(body.description, 1000),
        occurred_at: dateTime(body.occurred_at, "transaction date") || new Date().toISOString()
    };
    const result = await transaction(async (client) => idempotent(
        client, req, "agent-funds.transaction.create", body, async () => {
            const agent = await client.query(
                `SELECT p.user_id FROM agent_profiles p
                 JOIN users u ON u.id=p.user_id
                 WHERE p.user_id=$1 AND u.active=TRUE FOR UPDATE OF p,u`,
                [agentId]
            );
            if (!agent.rowCount) fail(404, "Active agent not found");
            await client.query(
                `INSERT INTO agent_fund_accounts(agent_id) VALUES($1)
                 ON CONFLICT(agent_id) DO NOTHING`,
                [agentId]
            );
            await client.query("SELECT agent_id FROM agent_fund_accounts WHERE agent_id=$1 FOR UPDATE", [agentId]);
            const columns = Object.keys(values);
            const inserted = await client.query(
                `INSERT INTO agent_fund_transactions
                 (${columns.join(",")},created_by)
                 VALUES(${columns.map((_, index) => `$${index + 1}`).join(",")},$${columns.length + 1})
                 RETURNING id,agent_id,direction,amount,currency,transaction_type,reference,occurred_at,created_at`,
                [...columns.map((key) => values[key]), req.user.id]
            );
            const record = inserted.rows[0];
            await audit(client, req, "AGENT_FUND_TRANSACTION_CREATED", "agent_fund_transaction", record.id, {
                agent_id: agentId,
                direction,
                amount: values.amount
            });
            return { status: 201, body: record };
        }
    ));
    sendIdempotent(res, result);
}));

router.get("/agent-funds/:agentId/custody", requireFinance("finance.agent_funds.read"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT"].includes(req.user.role_code) && req.user.id !== agentId) {
        fail(403, "Custody access is restricted to your own account");
    }
    const result = await pool.query(
        `SELECT c.id,c.agent_id,c.collection_id,c.amount,c.status,c.confirmed_by,
                c.confirmed_at,c.created_at
         FROM agent_custody_records c
         WHERE c.agent_id=$1 AND public.qa_fixture_visible('user',c.agent_id,$2)
           AND public.qa_fixture_visible('custody',c.id,$2)
           AND public.qa_fixture_visible('collection',c.collection_id,$2)
         ORDER BY c.created_at DESC`,
        [agentId,includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

async function protectedAgentWrite(req,sql,args) {
    try {
        const {rows:[result]}=await pool.query(sql,[req.user.id,req.sessionId,...args]);
        if(!result.record) fail(404,"Agent financial record not found");
        return result.record;
    } catch(error) {
        if(error.code==="42501") fail(403,"An independent authorized financial actor is required");
        if(error.code==="23505") fail(409,"Duplicate deposit reference, custody or evidence");
        if(["23514","P0001"].includes(error.code)) fail(409,error.message);
        if(["22023","23503"].includes(error.code)) fail(400,"Invalid agent financial record or evidence");
        throw error;
    }
}

router.post("/agent-funds/:agentId/custody", requireFinance("finance.agent_funds.write"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (req.user.role_code === "SUB_AGENT") {
        fail(403, "SUB_AGENT cannot hold or declare cash custody");
    }
    if (req.user.role_code === "AGENT" && req.user.id !== agentId) {
        fail(403, "Cash custody can only be declared for your own account");
    }
    const body = bodyObject(req.body);
    const amount = money(body.amount);
    const collectionId = uuid(body.collection_id, false);
    if(protectedAuthentication) return res.status(201).json(await protectedAgentWrite(req,
        "SELECT ghhf_finance.change_custody($1,$2,$3,$4,$5,NULL) AS record",[agentId,collectionId,amount]));
    const result = await transaction(async (client) => {
        const agent = await client.query(
            `SELECT p.user_id,u.active,u.role_code
             FROM agent_profiles p JOIN users u ON u.id=p.user_id
             WHERE p.user_id=$1 FOR UPDATE OF p,u`,
            [agentId]
        );
        if (!agent.rowCount) fail(404, "Agent not found");
        if (!agent.rows[0].active) fail(409, "Inactive agent cannot confirm cash custody");
        if (agent.rows[0].role_code !== "AGENT") {
            fail(409, "SUB_AGENT accounts cannot independently hold cash custody");
        }
        const inserted = await client.query(
            `INSERT INTO agent_custody_records(agent_id,collection_id,amount,status,declared_by)
             VALUES($1,$2,$3,'DECLARED',$4)
             RETURNING id,agent_id,collection_id,amount,status,created_at`,
            [agentId,collectionId,amount,req.user.id]
        );
        await audit(client, req, "AGENT_CUSTODY_DECLARED", "agent_custody_record",
            inserted.rows[0].id, { agentId, amount });
        return inserted.rows[0];
    });
    res.status(201).json(result);
}));

router.post("/agent-funds/:agentId/custody/:custodyId/confirm", requireFinance("finance.agent_funds.write"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (req.user.role_code === "SUB_AGENT") {
        fail(403, "SUB_AGENT cannot confirm cash custody");
    }
    if (req.user.role_code === "AGENT" && req.user.id !== agentId) {
        fail(403, "Cash custody can only be confirmed for your own account");
    }
    const custodyId = uuid(req.params.custodyId);
    if(protectedAuthentication) return res.json(await protectedAgentWrite(req,
        "SELECT ghhf_finance.change_custody($1,$2,$3,NULL,NULL,$4) AS record",[agentId,custodyId]));
    const result = await transaction(async (client) => {
        const agent = await client.query(
            `SELECT u.active,u.role_code FROM users u WHERE u.id=$1 FOR UPDATE`,
            [agentId]
        );
        if (!agent.rowCount) fail(404, "Agent not found");
        if (!agent.rows[0].active) fail(409, "Inactive agent cannot confirm cash custody");
        if (agent.rows[0].role_code !== "AGENT") {
            fail(409, "SUB_AGENT accounts cannot confirm cash custody");
        }
        if (req.user.id.toLowerCase()===agentId.toLowerCase()) fail(403,"Custody requires an independent confirmer");
        if(req.user.role_code!=="ADMIN") await requireDifferentActor(client,"AGENT_CUSTODY_DECLARED","agent_custody_record",custodyId,req.user.id);
        const confirmed = await client.query(
            `UPDATE agent_custody_records
             SET status='CONFIRMED',confirmed_by=$3,confirmed_at=NOW()
             WHERE id=$1 AND agent_id=$2 AND status='DECLARED'
             RETURNING id,agent_id,amount,status,confirmed_by,confirmed_at`,
            [custodyId,agentId,req.user.id]
        );
        if (!confirmed.rowCount) fail(409, "Custody record cannot be confirmed");
        await audit(client, req, "AGENT_CUSTODY_CONFIRMED", "agent_custody_record",
            custodyId, { agentId });
        return confirmed.rows[0];
    });
    res.json(result);
}));

router.get("/agent-funds/:agentId/deposits", requireFinance("finance.agent_funds.read"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT"].includes(req.user.role_code) && req.user.id !== agentId) {
        fail(403, "Deposit access is restricted to your own account");
    }
    const result = await pool.query(
        `SELECT id,agent_id,amount,payment_method,reference_number,status,cheque_cleared_at,
                submitted_at,verified_by,reconciled_at,reason,created_at
         FROM agent_deposits WHERE agent_id=$1 AND public.qa_fixture_visible('user',agent_id,$2)
           AND public.qa_fixture_visible('deposit',id,$2)
         ORDER BY submitted_at DESC`,
        [agentId,includeQaFixtures(req)]
    );
    res.json({ rows: result.rows });
}));

router.post("/agent-funds/:agentId/deposits", requireFinance("finance.agent_funds.write"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT"].includes(req.user.role_code)) {
        fail(403, "Agent role cannot directly submit or modify cash deposits");
    }
    if (req.user.role_code === "AGENT" && req.user.id !== agentId) {
        fail(403, "Cash deposits must remain within your own account");
    }
    const body = bodyObject(req.body);
    const amount = money(body.amount);
    const paymentMethod = manualMethod(body.payment_method);
    const referenceNumber = text(body.reference_number,120,true);
    if(protectedAuthentication) return res.status(201).json(await protectedAgentWrite(req,
        "SELECT ghhf_finance.submit_deposit($1,$2,$3,$4,$5,$6) AS record",[agentId,amount,paymentMethod,referenceNumber]));
    const result = await transaction(async (client) => {
        await requireActiveMethod(client,paymentMethod);
        await checkReference(client,paymentMethod,referenceNumber,true);
        const agent = await client.query(
            `SELECT u.active,u.role_code FROM users u WHERE u.id=$1 FOR UPDATE`,
            [agentId]
        );
        if (!agent.rowCount) fail(404, "Agent not found");
        if (!agent.rows[0].active) fail(409, "Inactive agent cannot submit deposits");
        if (agent.rows[0].role_code !== "AGENT") {
            fail(409, "SUB_AGENT accounts cannot submit cash deposits");
        }
        const eligible = await client.query(
            `SELECT (
                COALESCE((SELECT sum(amount) FROM agent_custody_records
                          WHERE agent_id=$1 AND status IN ('CONFIRMED','DEPOSITED','RECONCILED')),0)
                -
                COALESCE((SELECT sum(amount) FROM agent_deposits
                          WHERE agent_id=$1 AND status IN ('SUBMITTED','VERIFIED','RECONCILED')),0)
             ) < $2::numeric AS exceeds`,
            [agentId,amount]
        );
        if (eligible.rows[0].exceeds) {
            fail(409, "Deposit exceeds eligible outstanding custody");
        }
        const inserted = await client.query(
            `INSERT INTO agent_deposits
             (agent_id,amount,payment_method,reference_number,status,submitted_at,submitted_by)
             VALUES($1,$2,$3,$4,'SUBMITTED',NOW(),$5)
             RETURNING id,agent_id,amount,payment_method,reference_number,status,submitted_at`,
            [agentId,amount,paymentMethod,referenceNumber,req.user.id]
        );
        await audit(client, req, "AGENT_DEPOSIT_SUBMITTED", "agent_deposit",
            inserted.rows[0].id, { agentId, amount });
        return inserted.rows[0];
    });
    res.status(201).json(result);
}));

const depositEvidencePath="/agent-funds/:agentId/deposits/:depositId/evidence";
router.put(depositEvidencePath,requireFinance("finance.evidence.submit"),
    express.raw({type:[...FILE_TYPES],limit:MAX_FILE_SIZE}),uploadParserError,route(async(req,res)=>{
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code)) fail(403,"Deposit evidence requires authorized staff");
    const agentId=uuid(req.params.agentId),depositId=uuid(req.params.depositId);
    if(protectedAuthentication) {
        const {rows:[parent]}=await pool.query("SELECT payment_method FROM agent_deposits WHERE id=$1 AND agent_id=$2",[depositId,agentId]);
        if(!parent) fail(404,"Agent deposit not found");
        const {mime,name,kind}=evidenceFile(req,manualMethod(parent.payment_method));
        return res.status(201).json(await protectedAgentWrite(req,
            "SELECT ghhf_finance.attach_deposit_evidence($1,$2,$3,$4,$5,$6,$7,$8) AS record",
            [agentId,depositId,name,mime,kind,req.body]));
    }
    const evidence=await transaction(async client=>{
        const {rows:[deposit]}=await client.query(
            "SELECT status,payment_method FROM agent_deposits WHERE id=$1 AND agent_id=$2 FOR UPDATE",[depositId,agentId]);
        if(!deposit)fail(404,"Agent deposit not found");
        if(deposit.status!=="SUBMITTED")fail(409,"Evidence requires a submitted deposit");
        const {mime,name,kind,digest}=evidenceFile(req,manualMethod(deposit.payment_method));
        const {rows:[saved]}=await client.query(
            `INSERT INTO agent_deposit_evidence(deposit_id,evidence_kind,original_name,mime_type,file_data,sha256,uploaded_by)
             VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,evidence_kind,original_name,sha256`,
            [depositId,kind,name,mime,req.body,digest,req.user.id]);
        await audit(client,req,"AGENT_DEPOSIT_EVIDENCE_UPLOADED","agent_deposit",depositId,{evidence_id:saved.id,sha256:digest});
        return saved;
    });
    res.status(201).json(evidence);
}));

router.get(depositEvidencePath + "/:evidenceId",requireFinance("finance.evidence.read"),route(async(req,res)=>{
    const agentId=uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code)&&req.user.id.toLowerCase()!==agentId.toLowerCase()) {
        fail(403,"Deposit evidence is restricted to your account");
    }
    const {rows:[file]}=await pool.query(
        `SELECT e.original_name,e.mime_type,e.file_data FROM agent_deposit_evidence e
         JOIN agent_deposits d ON d.id=e.deposit_id WHERE e.id=$1 AND d.id=$2 AND d.agent_id=$3`,
        [uuid(req.params.evidenceId),uuid(req.params.depositId),agentId]);
    if(!file)fail(404,"Deposit evidence not found");
    res.attachment(file.original_name).set({"Content-Type":file.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}).send(file.file_data);
}));

router.get(depositEvidencePath,requireFinance("finance.evidence.read"),route(async(req,res)=>{
    const agentId=uuid(req.params.agentId);
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code)&&req.user.id.toLowerCase()!==agentId.toLowerCase()) {
        fail(403,"Deposit evidence is restricted to your account");
    }
    const {rows}=await pool.query(
        `SELECT e.id,e.original_name,e.evidence_kind FROM agent_deposit_evidence e
         JOIN agent_deposits d ON d.id=e.deposit_id WHERE d.id=$1 AND d.agent_id=$2 ORDER BY e.created_at`,
        [uuid(req.params.depositId),agentId]);
    res.json({rows});
}));

router.post("/agent-funds/:agentId/deposits/:depositId/verify", requireFinance("finance.reconciliation.verify"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    const depositId = uuid(req.params.depositId);
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code)) {
        fail(403, "Agent deposit verification requires an authorized reconciler");
    }
    if(protectedAuthentication) return res.json(await protectedAgentWrite(req,
        "SELECT ghhf_finance.review_deposit($1,$2,$3,$4,false,$5,NULL) AS record",
        [agentId,depositId,req.body?.cheque_cleared===true]));
    const result = await transaction(async (client) => {
        const {rows:[deposit]}=await client.query(
            "SELECT * FROM agent_deposits WHERE id=$1 AND agent_id=$2 FOR UPDATE",[depositId,agentId]);
        if(!deposit)fail(404,"Agent deposit not found");
        if(deposit.status!=="SUBMITTED")fail(409,"Deposit cannot be verified");
        if(req.user.role_code!=="ADMIN") await requireDifferentActor(client,"AGENT_DEPOSIT_SUBMITTED","agent_deposit",depositId,req.user.id);
        const method=manualMethod(deposit.payment_method);
        await requireActiveMethod(client,method);
        await checkReference(client,method,deposit.reference_number,true,depositId);
        await requireEvidence(client,"agent_deposit_evidence","deposit_id",depositId,method,true,req.body);
        const verified = await client.query(
            `UPDATE agent_deposits
             SET status='VERIFIED',verified_by=$3,cheque_cleared_at=CASE WHEN $4='CHEQUE' THEN NOW() END
             WHERE id=$1 AND agent_id=$2 AND status='SUBMITTED'
             RETURNING id,agent_id,amount,status,verified_by`,
            [depositId,agentId,req.user.id,method]
        );
        if (!verified.rowCount) fail(409, "Deposit cannot be verified");
        await audit(client, req, "AGENT_DEPOSIT_VERIFIED", "agent_deposit", depositId, { agentId });
        return verified.rows[0];
    });
    res.json(result);
}));

router.post("/agent-funds/:agentId/deposits/:depositId/reconcile", requireFinance("finance.reconciliation.verify"), route(async (req, res) => {
    const agentId = uuid(req.params.agentId);
    const depositId = uuid(req.params.depositId);
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code)) {
        fail(403, "Agent deposit reconciliation requires an authorized reconciler");
    }
    if(protectedAuthentication) return res.json(await protectedAgentWrite(req,
        "SELECT ghhf_finance.review_deposit($1,$2,$3,$4,true,false,NULL) AS record",[agentId,depositId]));
    const result = await transaction(async (client) => {
        const deposit = await client.query(
            `SELECT id,agent_id,amount,status,verified_by,payment_method,reference_number,cheque_cleared_at
             FROM agent_deposits
             WHERE id=$1 AND agent_id=$2
             FOR UPDATE`,
            [depositId,agentId]
        );
        if (!deposit.rowCount) fail(404, "Agent deposit not found");
        if (deposit.rows[0].status !== "VERIFIED") {
            fail(409, "Only a verified deposit can be reconciled");
        }
        if(req.user.role_code!=="ADMIN") await requireDifferentActor(client,"AGENT_DEPOSIT_SUBMITTED","agent_deposit",depositId,req.user.id);
        const review=deposit.rows[0];
        if (!review.verified_by || (req.user.role_code!=="ADMIN"&&review.verified_by===req.user.id)) fail(403,"Deposit reconciliation requires a verified deposit and an authorized reconciler");
        if(req.user.role_code!=="ADMIN") await requireDifferentActor(client,"AGENT_DEPOSIT_SUBMITTED","agent_deposit",depositId,review.verified_by);
        const method=manualMethod(review.payment_method);
        await requireActiveMethod(client,method);
        await checkReference(client,method,review.reference_number,true,depositId);
        await requireEvidence(client,"agent_deposit_evidence","deposit_id",depositId,method);
        if(method==="CHEQUE"&&!review.cheque_cleared_at)fail(409,"Cheque clearance was not verified");
        const {rows:[cap]}=await client.query("SELECT internal_finance_enabled,live_finance_enabled FROM financial_settings WHERE id=1 FOR SHARE");
        if (!cap?.internal_finance_enabled || cap.live_finance_enabled) fail(409,"Internal posting unavailable");
        const {rows:[agent]}=await client.query("SELECT active,role_code FROM users WHERE id=$1 FOR UPDATE",[agentId]);
        if (!agent?.active || agent.role_code!=="AGENT") fail(409,"Ineligible agent");
        const {rows:[accounts]}=await client.query(`SELECT q.bank_id,q.receivable_id FROM agent_account_config q JOIN financial_accounts b ON b.id=q.bank_id AND b.active AND b.account_type='BANK' JOIN financial_accounts r ON r.id=q.receivable_id AND r.active AND r.account_type='AGENT_RECEIVABLE' WHERE q.id=1 FOR SHARE`);
        if (!accounts) fail(409,"Deposit accounting configuration unavailable");
        const custody=await client.query(`SELECT c.id,c.amount FROM agent_custody_records c WHERE c.agent_id=$1 AND c.status='CONFIRMED' AND c.declared_by IS NOT NULL ORDER BY c.created_at,c.id FOR UPDATE`,[agentId]);
        let remaining=moneyCents(review.amount);
        for (const c of custody.rows) {
            const {rows:[used]}=await client.query("SELECT COALESCE(sum(amount),0) AS amount FROM agent_deposit_allocations WHERE custody_id=$1",[c.id]);
            const available=moneyCents(c.amount)-moneyCents(used.amount);
            if (available<=0n) continue;
            const take=available<remaining?available:remaining;
            const value=`${take/100n}.${String(take%100n).padStart(2,"0")}`;
            await client.query("INSERT INTO agent_deposit_allocations(deposit_id,custody_id,amount,created_by) VALUES($1,$2,$3,$4)",[depositId,c.id,value,req.user.id]);
            if(take===available) await client.query("UPDATE agent_custody_records SET status='RECONCILED' WHERE id=$1",[c.id]);
            remaining-=take; if(remaining===0n)break;
        }
        if(remaining!==0n)fail(409,"Insufficient qualified custody");
        const {rows:[tx]}=await client.query("INSERT INTO financial_transactions(transaction_identifier,record_type,deposit_id,amount,status,posting_actor,posted_at) VALUES($1,'AGENT_DEPOSIT',$2,$3,'POSTED',$4,NOW()) RETURNING id",[`DEP-${depositId}`,depositId,review.amount,req.user.id]);
        const {rows:[j]}=await client.query("INSERT INTO financial_journals(journal_identifier,transaction_id,posting_date,accounting_classification,status,posting_actor) VALUES($1,$2,CURRENT_DATE,'AGENT_DEPOSIT_RECONCILIATION','DRAFT',$3) RETURNING id",[`JRN-DEP-${depositId}`,tx.id,req.user.id]);
        await client.query("INSERT INTO financial_journal_lines(journal_id,account_id,side,amount) VALUES($1,$2,'DEBIT',$4),($1,$3,'CREDIT',$4)",[j.id,accounts.bank_id,accounts.receivable_id,review.amount]);
        await client.query("UPDATE financial_journals SET status='POSTED',posted_at=NOW() WHERE id=$1",[j.id]);
        const reconciled=await client.query("UPDATE agent_deposits SET status='RECONCILED',reconciled_at=NOW(),reconciled_by=$3 WHERE id=$1 AND agent_id=$2 AND status='VERIFIED' RETURNING id,agent_id,amount,status,reconciled_at",[depositId,agentId,req.user.id]);
        if(!reconciled.rowCount)fail(409,"Deposit cannot be reconciled");
        await audit(client, req, "AGENT_DEPOSIT_RECONCILED", "agent_deposit", depositId, { agentId });
        return reconciled.rows[0];
    });
    res.json(result);
}));

router.post("/agent-funds/reconciliations", requireFinance("finance.agent_funds.reconcile"), route(async (req, res) => {
    const body = bodyObject(req.body);
    const agentId = uuid(body.agent_id);
    if (["AGENT","SUB_AGENT","MEMBER"].includes(req.user.role_code) && req.user.id !== agentId) {
        fail(403, "Fund reconciliation is restricted to your own account");
    }
    if (req.user.role_code === "SUB_AGENT") {
        fail(403, "SUB_AGENT cannot prepare Agent Fund reconciliations");
    }
    const periodStart = dateOnly(body.period_start, "period start");
    const periodEnd = dateOnly(body.period_end, "period end");
    if (periodEnd < periodStart) fail(400, "Reconciliation period is invalid");
    const statementBalance = body.statement_balance;
    if (
        (typeof statementBalance !== "number" && typeof statementBalance !== "string") ||
        !/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(String(statementBalance))
    ) fail(400, "Invalid statement balance");
    const notes = text(body.notes, 1000);
    const values = { agent_id: agentId, period_start: periodStart, period_end: periodEnd, statement_balance: String(statementBalance), notes };
    const result = await transaction(async (client) => idempotent(
        client, req, "agent-funds.reconciliation.create", values, async () => {
            await client.query(
                `INSERT INTO agent_fund_accounts(agent_id)
                 SELECT user_id FROM agent_profiles WHERE user_id=$1
                 ON CONFLICT(agent_id) DO NOTHING`,
                [agentId]
            );
            const account = await client.query(
                "SELECT agent_id FROM agent_fund_accounts WHERE agent_id=$1 FOR UPDATE",
                [agentId]
            );
            if (!account.rowCount) fail(404, "Agent fund account not found");
            const inserted = await client.query(
                `INSERT INTO agent_fund_reconciliations
                 (agent_id,period_start,period_end,statement_balance,ledger_balance,variance,status,notes,created_by)
                 SELECT $1,$2::date,$3::date,$4,
                        COALESCE(sum(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END),0),
                        $4-COALESCE(sum(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END),0),
                        CASE WHEN $4=COALESCE(sum(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END),0)
                             THEN 'MATCHED' ELSE 'VARIANCE' END,
                        $5,$6
                 FROM agent_fund_transactions
                 WHERE agent_id=$1 AND occurred_at < ($3::date + INTERVAL '1 day')
                 RETURNING id,agent_id,period_start,period_end,statement_balance,
                           ledger_balance,variance,status,notes,created_at`,
                [agentId, periodStart, periodEnd, String(statementBalance), notes, req.user.id]
            );
            const reconciliation = inserted.rows[0];
            await client.query(
                `UPDATE agent_fund_transactions
                 SET reconciliation_id=$1
                 WHERE agent_id=$2 AND occurred_at >= $3::date
                   AND occurred_at < ($4::date + INTERVAL '1 day')
                   AND reconciliation_id IS NULL`,
                [reconciliation.id, agentId, periodStart, periodEnd]
            );
            await audit(client, req, "AGENT_FUND_RECONCILED", "agent_fund_reconciliation", reconciliation.id, {
                agent_id: agentId,
                status: reconciliation.status,
                variance: reconciliation.variance
            });
            return { status: 201, body: reconciliation };
        }
    ));
    sendIdempotent(res, result);
}));

router.get("/agent-funds/reconciliations", requireFinance("finance.agent_funds.read"), route(async (req, res) => {
    const ownsFundScope = ["AGENT","SUB_AGENT"].includes(req.user.role_code);
    const params = ownsFundScope ? [req.user.id] : [];
    const scopeSql = ownsFundScope ? "WHERE r.agent_id=$1" : "";
    const result = await pool.query(
        `SELECT r.id,r.agent_id,u.full_name AS agent_name,r.period_start,r.period_end,
                r.statement_balance,r.ledger_balance,r.variance,r.status,r.notes,
                r.created_by,r.created_at
         FROM agent_fund_reconciliations r
         JOIN users u ON u.id=r.agent_id
         ${scopeSql}
         ORDER BY r.created_at DESC LIMIT 500`,
        params
    );
    res.json({ rows: result.rows });
}));

router.get("/evidence/:id", requireFinance("finance.evidence.read"), route(async (req, res) => {
    const result = await pool.query(
        `SELECT original_name,mime_type,file_data,file_size,sha256
         FROM financial_evidence WHERE id=$1`,
        [uuid(req.params.id)]
    );
    if (!result.rowCount) fail(404, "Evidence not found");
    const file = result.rows[0];
    res.set({
        "Content-Type": file.mime_type,
        "Content-Length": String(file.file_size),
        "Content-Disposition": `attachment; filename="${file.original_name.replace(/["\\\r\n]/g, "_")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "ETag": `"${file.sha256}"`
    });
    res.send(file.file_data);
}));

export { requireFinance };
export default router;
