import express from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { db } from "./db.js";
import { authenticate, adminOnly } from "./auth.js";

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const mobileRe = /^[6-9]\d{9}$/;
const pinRe = /^[1-9][0-9]{5}$/;

const GENDERS = new Set(["FEMALE", "MALE", "OTHER", "PREFER_NOT_TO_SAY"]);
const IDENTITY_SUBTYPES = new Set(["AADHAAR_CARD", "VOTER_ID", "PASSPORT", "DRIVING_LICENCE"]);
const DOC_TYPES = new Set(["PHOTOGRAPH", "IDENTITY_PROOF", "PAN_CARD", "ADDRESS_PROOF", "OTHER"]);
const PHOTO_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const KYC_MIME_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);
const MAX_DOC_BYTES = 5242880;
const STATUS_TRANSITION_LABELS = new Set([
  "SUBMITTED",
  "PENDING_REVIEW",
  "UNDER_VERIFICATION",
  "CORRECTION_REQUIRED",
  "APPROVED",
  "REJECTED",
]);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function route(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (error?.status) return res.status(error.status).json({ message: error.message });
      if (error?.code === "23505") {
        return res.status(409).json({
          message: "An application or account with these details already exists",
        });
      }
      if (error?.code === "23503" || error?.code === "23514" || error?.code === "22P02") {
        return res.status(400).json({ message: "Invalid registration data supplied" });
      }
      next(error);
    }
  };
}

async function tx(work) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '5s'");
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

function cleanText(value, label, max, { required = true, min = 1 } = {}) {
  if (value == null || value === "") {
    if (required) fail(400, `${label} is required`);
    return null;
  }
  if (typeof value !== "string") fail(400, `Invalid ${label}`);
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    if (required) fail(400, `${label} is required`);
    return null;
  }
  if (trimmed.length < min || trimmed.length > max) {
    fail(400, `${label} must be between ${min} and ${max} characters`);
  }
  return trimmed;
}

function normalizeEmail(value) {
  const text = cleanText(value, "Email address", 254, { required: true, min: 5 }).toLowerCase();
  if (!emailRe.test(text)) fail(400, "Enter a valid email address");
  return text;
}

function normalizeMobile(value) {
  if (typeof value !== "string") fail(400, "Mobile number is required");
  let digits = value.trim().replace(/[\s()-]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (!mobileRe.test(digits)) {
    fail(400, "Enter a valid 10-digit Indian mobile number starting with 6–9");
  }
  return digits;
}

function normalizePin(value) {
  const raw = cleanText(value, "PIN code", 10, { required: true, min: 6 });
  if (!pinRe.test(raw)) fail(400, "Enter a valid 6-digit PIN code");
  return raw;
}

function validDob(value) {
  const raw = cleanText(value, "Date of birth", 10, { required: true, min: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) fail(400, "Enter date of birth in YYYY-MM-DD format");
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d ||
    y < 1920
  ) {
    fail(400, "Enter a valid date of birth");
  }
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) age -= 1;
  if (age < 18 || age > 110) {
    fail(400, "Applicant must be at least 18 years old");
  }
  return raw;
}

function normalizeGender(value) {
  const g = cleanText(value, "Gender", 32, { required: true }).toUpperCase();
  if (!GENDERS.has(g)) fail(400, "Select a valid gender option");
  return g;
}

function sanitizeFilename(value) {
  const base = String(value || "document")
    .replace(/[/\\]/g, "_")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .trim()
    .slice(0, 160);
  return base || "document";
}

function validateFileBuffer(mimeType, buffer, docType) {
  const allowedMimes = docType === "PHOTOGRAPH" ? PHOTO_MIME_TYPES : KYC_MIME_TYPES;
  if (!allowedMimes.has(mimeType)) {
    fail(
      400,
      docType === "PHOTOGRAPH"
        ? "Applicant photograph must be a JPEG, PNG, or WebP image"
        : "Document must be a PDF, JPEG, or PNG file"
    );
  }
  if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > MAX_DOC_BYTES) {
    fail(400, "File size must be between 1 byte and 5 MB");
  }
  if (mimeType === "image/jpeg") {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      fail(400, "Uploaded file does not match a valid JPEG image signature");
    }
  } else if (mimeType === "image/png") {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(pngSig)) {
      fail(400, "Uploaded file does not match a valid PNG image signature");
    }
  } else if (mimeType === "image/webp") {
    if (buffer.length < 12 ||
        !buffer.subarray(0, 4).equals(Buffer.from([0x52, 0x49, 0x46, 0x46])) || // RIFF
        !buffer.subarray(8, 12).equals(Buffer.from([0x57, 0x45, 0x42, 0x50]))) {  // WEBP
      fail(400, "Uploaded file does not match a valid WebP image signature");
    }
  } else if (mimeType === "application/pdf") {
    if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      fail(400, "Uploaded file does not match a valid PDF document signature");
    }
  }
}

function decodeBase64File(fileBase64) {
  if (typeof fileBase64 !== "string" || !fileBase64.trim()) {
    fail(400, "Document file data is required");
  }
  const clean = fileBase64.includes(",") ? fileBase64.split(",").pop().trim() : fileBase64.trim();
  if (!/^[A-Za-z0-9+/=]+$/.test(clean) || clean.length > 7400000) {
    fail(400, "Invalid encoded document file or size limit exceeded");
  }
  return Buffer.from(clean, "base64");
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function maskName(fullName) {
  return String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.length <= 2 ? part[0] + "*" : part.slice(0, 2) + "***"))
    .join(" ");
}

function appRefPrefix(applicationType) {
  return applicationType === "AGENT" ? "GHHF-AGT" : "GHHF-MEM";
}

function correctionSecret() {
  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET;
  if (!secret) fail(500, "Application signing configuration unavailable");
  return crypto.createHash("sha256").update(`reg-correction:${secret}`).digest();
}

function createCorrectionToken(application) {
  const payload = Buffer.from(
    JSON.stringify({
      id: application.id,
      ref: application.application_ref,
      v: application.updated_at ? new Date(application.updated_at).toISOString() : "",
      exp: Date.now() + 30 * 60 * 1000,
    })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", correctionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyCorrectionToken(token, expectedRef) {
  if (typeof token !== "string" || !token.includes(".")) fail(403, "Invalid correction session token");
  const [payload, sig] = token.split(".");
  if (!payload || !sig) fail(403, "Invalid correction session token");
  const expectedSig = crypto.createHmac("sha256", correctionSecret()).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    fail(403, "Invalid correction session token");
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    fail(403, "Malformed correction session token");
  }
  if (!parsed?.id || !uuidRe.test(parsed.id) || parsed.exp < Date.now()) {
    fail(403, "Correction verification session has expired. Please track your application again.");
  }
  if (expectedRef && String(parsed.ref).toUpperCase() !== String(expectedRef).trim().toUpperCase()) {
    fail(403, "Correction token does not match the specified application reference");
  }
  return parsed;
}

function parseDocumentSubmission(docInput, applicationType) {
  if (!docInput || typeof docInput !== "object") fail(400, "Invalid KYC document attachment");
  const docType = cleanText(docInput.document_type, "Document type", 40, { required: true }).toUpperCase();
  if (!DOC_TYPES.has(docType)) fail(400, "Unsupported KYC document type");

  let subtype = docInput.document_subtype
    ? cleanText(docInput.document_subtype, "Document subtype", 50, { required: false }).toUpperCase()
    : null;
  if (docType === "IDENTITY_PROOF" && subtype && !IDENTITY_SUBTYPES.has(subtype)) {
    fail(400, "Select an approved identity proof type");
  }

  if (docInput.staged_id) {
    if (!uuidRe.test(String(docInput.staged_id))) fail(400, "Invalid staged document reference");
    const token = cleanText(docInput.staged_token, "Staged document token", 120, { required: true });
    return { mode: "staged", stagedId: docInput.staged_id, tokenHash: sha256Hex(token), docType, subtype };
  }

  const originalName = sanitizeFilename(docInput.original_name);
  const mimeType = cleanText(docInput.mime_type, "MIME type", 60, { required: true }).toLowerCase();
  const buffer = decodeBase64File(docInput.file_base64);
  validateFileBuffer(mimeType, buffer, docType);
  return {
    mode: "inline",
    applicationType,
    docType,
    subtype,
    originalName,
    mimeType,
    buffer,
    size: buffer.length,
    sha256: sha256Hex(buffer),
  };
}

async function claimOrInsertDocuments(client, applicationId, applicationType, docInputs) {
  if (!Array.isArray(docInputs) || docInputs.length === 0) {
    fail(400, "Required KYC documents must be uploaded");
  }
  if (docInputs.length > 6) fail(400, "Maximum 6 documents allowed per application");

  const parsed = docInputs.map((d) => parseDocumentSubmission(d, applicationType));
  const attachedDocs = [];
  const seenTypes = new Set();

  for (const item of parsed) {
    if(seenTypes.has(item.docType))fail(400,"Attach only one document per category.");
    if (item.mode === "staged") {
      const { rows } = await client.query(
        `UPDATE registration_application_documents
         SET application_id = $1,
             staged_token_hash = NULL,
             expires_at = NULL,
             status = 'PENDING',
             reviewed_by = NULL,
             review_reason = NULL,
             reviewed_at = NULL,
             document_subtype = COALESCE($5, document_subtype),
             updated_at = now()
         WHERE id = $2
           AND application_id IS NULL
           AND staged_token_hash = $3
           AND application_type = $4
           AND document_type = $6
           AND (expires_at IS NULL OR expires_at > now())
         RETURNING id, document_type, document_subtype, original_name, mime_type, file_size, sha256, file_data`,
        [applicationId, item.stagedId, item.tokenHash, applicationType, item.subtype, item.docType]
      );
      if (!rows.length) {
        fail(400, `Uploaded ${item.docType.replaceAll("_", " ")} file is missing or expired. Please upload it again.`);
      }
      attachedDocs.push(rows[0]);
      seenTypes.add(rows[0].document_type);
    } else {
      const { rows } = await client.query(
        `INSERT INTO registration_application_documents(
           application_id, application_type, document_type, document_subtype,
           original_name, mime_type, file_size, file_data, sha256, status
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING')
         RETURNING id, document_type, document_subtype, original_name, mime_type, file_size, sha256, file_data`,
        [
          applicationId,
          applicationType,
          item.docType,
          item.subtype,
          item.originalName,
          item.mimeType,
          item.size,
          item.buffer,
          item.sha256,
        ]
      );
      attachedDocs.push(rows[0]);
      seenTypes.add(rows[0].document_type);
    }
  }

  return { attachedDocs, seenTypes };
}

async function assertNoDuplicateApplicant(client, email, mobile, excludeAppId = null) {
  const { rows: dupUsers } = await client.query(
    `SELECT u.id
     FROM users u
     LEFT JOIN member_profiles mp ON mp.user_id = u.id
     LEFT JOIN agent_profiles ap ON ap.user_id = u.id
     WHERE LOWER(u.email) = LOWER($1)
        OR mp.phone = $2
        OR ap.phone = $2
     LIMIT 1`,
    [email, mobile]
  );
  if (dupUsers.length) {
    fail(409, "An existing Foundation account already uses this email address or mobile number");
  }

  const { rows: dupApps } = await client.query(
    `SELECT application_ref, status
     FROM registration_applications
     WHERE status <> 'REJECTED'
       AND ($3::uuid IS NULL OR id <> $3)
       AND (LOWER(email) = LOWER($1) OR mobile_number = $2)
     LIMIT 1`,
    [email, mobile, excludeAppId]
  );
  if (dupApps.length) {
    fail(
      409,
      `An active registration application (${dupApps[0].application_ref}) already exists with this email or mobile number`
    );
  }
}

async function nextApplicationRef(client, applicationType) {
  const { rows: [{ seq, ymd }] } = await client.query(
    `SELECT nextval('registration_application_seq')::text AS seq,
            to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD') AS ymd`
  );
  return `${appRefPrefix(applicationType)}-${ymd}-${seq.padStart(6, "0")}`;
}

async function syncMembershipDocsToCanonical(client, userId, appDocs) {
  for (const doc of appDocs) {
    const canonicalType = doc.document_type === "PAN_CARD" ? "OTHER" : doc.document_type;
    const displayName =
      doc.document_type === "PAN_CARD" && !doc.original_name.toUpperCase().startsWith("PAN")
        ? `PAN_${doc.original_name}`
        : doc.original_name;

    const { rows: inserted } = await client.query(
      `INSERT INTO member_kyc_documents(
         user_id, document_type, original_name, mime_type, file_data, file_size, sha256, status, uploaded_by
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING',$1)
       ON CONFLICT (user_id, document_type, sha256)
       DO UPDATE SET
         original_name = EXCLUDED.original_name,
         mime_type = EXCLUDED.mime_type,
         file_data = EXCLUDED.file_data,
         file_size = EXCLUDED.file_size,
         status = 'PENDING',
         reviewed_by = NULL,
         review_reason = NULL,
         reviewed_at = NULL
       RETURNING id`,
      [userId, canonicalType, displayName, doc.mime_type, doc.file_data, doc.file_size, doc.sha256]
    );
    if (inserted[0]?.id) {
      await client.query(
        `UPDATE registration_application_documents
         SET member_kyc_document_id = $2, updated_at = now()
         WHERE id = $1`,
        [doc.id, inserted[0].id]
      );
    }
  }
}

async function audit(client,req,action,entity,id,metadata={}){
  await client.query(
    "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES ($1,$2,$3,$4,$5::jsonb)",
    [req.user.id,action,entity,id,JSON.stringify(metadata)]
  );
}

async function recordHistory(client, { applicationId, previousStatus, newStatus, action, actorUserId = null, actorLabel = "SYSTEM", reason = null, metadata = {} }) {
  await client.query(
    `INSERT INTO registration_application_history(
       application_id, previous_status, new_status, action, actor_user_id, actor_label, reason, metadata
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
    [applicationId, previousStatus, newStatus, action, actorUserId, actorLabel, reason, JSON.stringify(metadata)]
  );
}

// Shared synchronization helper invoked from canonical Master05 workflows
export async function syncMembershipApplicationFromMaster05(client, {
  userId,
  event,
  status,
  reason = null,
  actorId,
  kycDocumentId = null,
  kycStatus = null,
}) {
  const { rows: [app] } = await client.query(
    `SELECT id, application_ref, status
     FROM registration_applications
     WHERE user_id = $1 AND application_type = 'MEMBERSHIP'
     FOR UPDATE`,
    [userId]
  );
  if (!app) return null;

  if (event === "KYC_REVIEWED" && kycDocumentId && kycStatus) {
    await client.query(
      `UPDATE registration_application_documents
       SET status = $2,
           reviewed_by = $3,
           review_reason = $4,
           reviewed_at = now(),
           updated_at = now()
       WHERE application_id = $1 AND member_kyc_document_id = $5`,
      [app.id, kycStatus, actorId, reason, kycDocumentId]
    );
    if (app.status === "PENDING_REVIEW") {
      await client.query(
        `UPDATE registration_applications
         SET status = 'UNDER_VERIFICATION',
             reviewed_by = $2,
             reviewed_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [app.id, actorId]
      );
      await recordHistory(client, {
        applicationId: app.id,
        previousStatus: app.status,
        newStatus: "UNDER_VERIFICATION",
        action: "DOCUMENT_REVIEWED",
        actorUserId: actorId,
        actorLabel: "ADMIN",
        reason: reason || `KYC document marked ${kycStatus}`,
        metadata: { kyc_document_id: kycDocumentId, kyc_status: kycStatus },
      });
    } else {
      await recordHistory(client, {
        applicationId: app.id,
        previousStatus: app.status,
        newStatus: app.status,
        action: "DOCUMENT_REVIEWED",
        actorUserId: actorId,
        actorLabel: "ADMIN",
        reason: reason || `KYC document marked ${kycStatus}`,
        metadata: { kyc_document_id: kycDocumentId, kyc_status: kycStatus },
      });
    }
    return app;
  }

  if (event === "MEMBER_VERIFY") {
    if(status==="VERIFIED"&&app.status==="CORRECTION_REQUIRED")fail(409,"The applicant must submit the requested corrections before verification.");
    const nextStatus = status === "VERIFIED" ? "APPROVED" : status === "REJECTED" ? "REJECTED" : "UNDER_VERIFICATION";
    await client.query(
      `UPDATE registration_applications
       SET status = $2,
           rejection_reason = CASE WHEN $2 = 'REJECTED' THEN $3 ELSE rejection_reason END,
           review_notes = $3,
           reviewed_by = $4,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [app.id, nextStatus, reason, actorId]
    );
    await recordHistory(client, {
      applicationId: app.id,
      previousStatus: app.status,
      newStatus: nextStatus,
      action: nextStatus === "APPROVED" ? "APPROVED" : nextStatus === "REJECTED" ? "REJECTED" : "STATUS_UPDATED",
      actorUserId: actorId,
      actorLabel: "ADMIN",
      reason,
      metadata: { synced_from: "master05" },
    });
    return app;
  }

  return app;
}

/* ============================================================================
 * PUBLIC REGISTRATION ROUTER (/api/public/registrations)
 * ==========================================================================*/
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many document uploads from this connection. Please wait a few minutes." },
});

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many registration attempts. Please try again shortly." },
});

const trackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many tracking verification attempts. Please try again shortly." },
});

export const publicRegistrationRouter = express.Router();

publicRegistrationRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Stage one private KYC file cleanly before form submission (supports upload progress + <= 5MB validation)
publicRegistrationRouter.post("/documents", uploadLimiter, route(async (req, res) => {
  const b = req.body || {};
  const applicationType = cleanText(b.application_type, "Application type", 20, { required: true }).toUpperCase();
  if (!["MEMBERSHIP", "AGENT"].includes(applicationType)) fail(400, "Invalid application type");

  const documentType = cleanText(b.document_type, "Document type", 40, { required: true }).toUpperCase();
  if (!DOC_TYPES.has(documentType)) fail(400, "Unsupported document type");

  let subtype = b.document_subtype
    ? cleanText(b.document_subtype, "Document subtype", 50, { required: false }).toUpperCase()
    : null;
  if (documentType === "IDENTITY_PROOF" && subtype && !IDENTITY_SUBTYPES.has(subtype)) {
    fail(400, "Select an approved identity proof type");
  }

  const originalName = sanitizeFilename(b.original_name);
  const mimeType = cleanText(b.mime_type, "MIME type", 60, { required: true }).toLowerCase();
  const buffer = decodeBase64File(b.file_base64);
  validateFileBuffer(mimeType, buffer, documentType);

  const stagedToken = crypto.randomBytes(24).toString("base64url");
  const docHash = sha256Hex(buffer);

  const saved = await tx(async (client) => {
    await client.query(
      `DELETE FROM registration_application_documents
       WHERE application_id IS NULL AND expires_at < now()`
    );
    const { rows: [row] } = await client.query(
      `INSERT INTO registration_application_documents(
         staged_token_hash, application_type, document_type, document_subtype,
         original_name, mime_type, file_size, file_data, sha256, status, expires_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING', now() + interval '2 hours')
       RETURNING id, application_type, document_type, document_subtype, original_name, mime_type, file_size, sha256, created_at`,
      [sha256Hex(stagedToken), applicationType, documentType, subtype, originalName, mimeType, buffer.length, buffer, docHash]
    );
    return row;
  });

  res.status(201).json({
    ...saved,
    staged_token: stagedToken,
  });
}));

function validatePersonalAndAddress(body) {
  const full_name = cleanText(body.full_name, "Full name", 150, { required: true, min: 2 });
  const father_name = cleanText(body.father_name, "Father's name", 150, { required: true, min: 2 });
  const mother_name = cleanText(body.mother_name, "Mother's name", 150, { required: true, min: 2 });
  const spouse_name = cleanText(body.spouse_name, "Spouse's name", 150, { required: false, min: 1 });
  const date_of_birth = validDob(body.date_of_birth);
  const gender = normalizeGender(body.gender);
  const mobile_number = normalizeMobile(body.mobile_number);
  const email = normalizeEmail(body.email);
  const residential_address = cleanText(body.residential_address, "Residential address", 500, { required: true, min: 5 });
  const village_or_locality = cleanText(body.village_or_locality, "Village or locality", 150, { required: true, min: 2 });
  const city = cleanText(body.city, "City", 120, { required: true, min: 2 });
  const district = cleanText(body.district, "District", 120, { required: true, min: 2 });
  const state = cleanText(body.state, "State", 120, { required: true, min: 2 });
  const pin_code = normalizePin(body.pin_code);

  const identity_document_type = body.identity_document_type
    ? cleanText(body.identity_document_type, "Identity proof type", 50, { required: false }).toUpperCase()
    : null;
  if (identity_document_type && !IDENTITY_SUBTYPES.has(identity_document_type)) {
    fail(400, "Select a valid approved identity proof document type");
  }

  const preferred_language = body.preferred_language === "hi" ? "hi" : "en";

  if (body.declaration_accepted !== true || body.privacy_consent !== true) {
    fail(400, "You must accept the applicant declaration and privacy consent before submitting");
  }

  const idempotency_key = body.idempotency_key
    ? cleanText(body.idempotency_key, "Idempotency key", 128, { required: false, min: 8 })
    : null;

  return {
    full_name,
    father_name,
    mother_name,
    spouse_name,
    date_of_birth,
    gender,
    mobile_number,
    email,
    residential_address,
    village_or_locality,
    city,
    district,
    state,
    pin_code,
    identity_document_type,
    preferred_language,
    idempotency_key,
  };
}

// Public Membership Application submission
publicRegistrationRouter.post("/membership", submitLimiter, route(async (req, res) => {
  const b = req.body || {};
  const data = validatePersonalAndAddress(b);

  if (!Array.isArray(b.documents) || b.documents.length < 2) {
    fail(400, "Both applicant photograph and approved identity proof are required for Membership registration");
  }

  const created = await tx(async (client) => {
    if (data.idempotency_key) {
      const { rows: existing } = await client.query(
        `SELECT application_ref FROM registration_applications WHERE idempotency_key = $1`,
        [data.idempotency_key]
      );
      if (existing.length) {
        const err = new Error(`Duplicate submission prevented`);
        err.status = 409;
        throw err;
      }
    }

    await assertNoDuplicateApplicant(client, data.email, data.mobile_number);

    const applicationRef = await nextApplicationRef(client, "MEMBERSHIP");
    const internalSecretHash = await bcrypt.hash(crypto.randomBytes(24).toString("base64url"), 10);

    // Public Member begins UNVERIFIED + inactive; Admin KYC verification (with APPROVED IDENTITY_PROOF) activates membership.
    const { rows: [userRow] } = await client.query(
      `INSERT INTO users(
         full_name, email, password_hash, role_code, active, date_of_birth, residential_address
       )
       VALUES ($1,$2,$3,'MEMBER',false,$4::date,$5)
       RETURNING id`,
      [data.full_name, data.email, internalSecretHash, data.date_of_birth, data.residential_address]
    );

    const fullAddress = `${data.residential_address}, ${data.village_or_locality}, ${data.city}`;
    await client.query(
      `INSERT INTO member_profiles(
         user_id, phone, date_of_birth, address, district, state, postal_code
       )
       VALUES ($1,$2,$3::date,$4,$5,$6,$7)`,
      [userRow.id, data.mobile_number, data.date_of_birth, fullAddress, data.district, data.state, data.pin_code]
    );

    await client.query(
      `INSERT INTO member_verifications(user_id, status, reason)
       VALUES ($1, 'UNVERIFIED', $2)`,
      [userRow.id, `Public membership registration submitted (Ref: ${applicationRef})`]
    );

    const { rows: [appRow] } = await client.query(
      `INSERT INTO registration_applications(
         application_ref, application_type, status, user_id,
         full_name, father_name, mother_name, spouse_name, date_of_birth, gender,
         mobile_number, email, residential_address, village_or_locality, city, district, state, pin_code,
         identity_document_type, pan_provided, declaration_accepted, privacy_consent, consented_at,
         preferred_language, idempotency_key
       )
       VALUES (
         $1,'MEMBERSHIP','PENDING_REVIEW',$2,
         $3,$4,$5,$6,$7::date,$8,
         $9,$10,$11,$12,$13,$14,$15,$16,
         $17,false,true,true,now(),
         $18,$19
       )
       RETURNING id, application_ref, application_type, status, submitted_at`,
      [
        applicationRef,
        userRow.id,
        data.full_name,
        data.father_name,
        data.mother_name,
        data.spouse_name,
        data.date_of_birth,
        data.gender,
        data.mobile_number,
        data.email,
        data.residential_address,
        data.village_or_locality,
        data.city,
        data.district,
        data.state,
        data.pin_code,
        data.identity_document_type || "AADHAAR_CARD",
        data.preferred_language,
        data.idempotency_key,
      ]
    );

    const { attachedDocs, seenTypes } = await claimOrInsertDocuments(client, appRow.id, "MEMBERSHIP", b.documents);

    if (!seenTypes.has("PHOTOGRAPH")) {
      fail(400, "Applicant photograph is required");
    }
    if (!seenTypes.has("IDENTITY_PROOF")) {
      fail(400, "Approved identity proof document is required; photograph alone does not qualify");
    }

    const photoDoc = attachedDocs.find((d) => d.document_type === "PHOTOGRAPH");
    const idDoc = attachedDocs.find((d) => d.document_type === "IDENTITY_PROOF");
    if (photoDoc && idDoc && photoDoc.sha256 === idDoc.sha256) {
      fail(400, "Photograph and Identity Proof cannot be the same file; upload a valid Identity Proof document");
    }

    const hasPan = seenTypes.has("PAN_CARD");
    if (hasPan) {
      await client.query(`UPDATE registration_applications SET pan_provided = true WHERE id = $1`, [appRow.id]);
    }

    await syncMembershipDocsToCanonical(client, userRow.id, attachedDocs);

    await recordHistory(client, {
      applicationId: appRow.id,
      previousStatus: "SUBMITTED",
      newStatus: "PENDING_REVIEW",
      action: "SUBMITTED",
      actorLabel: "APPLICANT",
      reason: "Membership registration application submitted for Admin KYC verification",
      metadata: {
        document_types: [...seenTypes],
        preferred_language: data.preferred_language,
      },
    });

    await client.query(
      `INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, metadata)
       VALUES (NULL, 'PUBLIC_MEMBERSHIP_REGISTERED', 'USER', $1, $2::jsonb)`,
      [
        userRow.id,
        JSON.stringify({
          application_id: appRow.id,
          application_ref: applicationRef,
          status: "PENDING_REVIEW",
          document_count: attachedDocs.length,
        }),
      ]
    );

    return { ...appRow, pan_provided: hasPan, document_count: attachedDocs.length };
  });

  res.status(201).json({
    ...created,
    message: "Membership application submitted and queued for Admin KYC verification.",
  });
}));

// Public Agent Application submission (pending application ONLY — no user/agent/level/wallet creation)
publicRegistrationRouter.post("/agent", submitLimiter, route(async (req, res) => {
  const b = req.body || {};
  const data = validatePersonalAndAddress(b);

  const educational_qualification = cleanText(b.educational_qualification, "Educational qualification", 150, { required: false }) ?? "";
  const current_occupation = cleanText(b.current_occupation, "Current occupation", 150, { required: false }) ?? "";
  const relevant_experience = cleanText(b.relevant_experience, "Relevant experience", 500, { required: false }) ?? "";
  const preferred_working_district = cleanText(b.preferred_working_district, "Preferred working district", 120, { required: true, min: 2 });
  const preferred_working_area = cleanText(b.preferred_working_area, "Preferred working area", 150, { required: true, min: 2 });
  const reason_for_joining = cleanText(b.reason_for_joining, "Reason for joining", 1500, { required: false }) ?? "";

  if (!Array.isArray(b.documents) || b.documents.length < 2) {
    fail(400, "Applicant photograph and approved identity proof are required for Agent registration");
  }

  const created = await tx(async (client) => {
    if (data.idempotency_key) {
      const { rows: existing } = await client.query(
        `SELECT application_ref FROM registration_applications WHERE idempotency_key = $1`,
        [data.idempotency_key]
      );
      if (existing.length) {
        const err = new Error(`Duplicate submission prevented`);
        err.status = 409;
        throw err;
      }
    }

    await assertNoDuplicateApplicant(client, data.email, data.mobile_number);

    const applicationRef = await nextApplicationRef(client, "AGENT");

    // Pending application ONLY: user_id remains NULL until explicit Admin approval,
    // and Agent remains inactive without Area/Level/Parent/Wallet until Admin configures & activates.
    const { rows: [appRow] } = await client.query(
      `INSERT INTO registration_applications(
         application_ref, application_type, status, user_id,
         full_name, father_name, mother_name, spouse_name, date_of_birth, gender,
         mobile_number, email, residential_address, village_or_locality, city, district, state, pin_code,
         educational_qualification, current_occupation, relevant_experience,
         preferred_working_district, preferred_working_area, reason_for_joining,
         identity_document_type, pan_provided, declaration_accepted, privacy_consent, consented_at,
         preferred_language, idempotency_key
       )
       VALUES (
         $1,'AGENT','PENDING_REVIEW',NULL,
         $2,$3,$4,$5,$6::date,$7,
         $8,$9,$10,$11,$12,$13,$14,$15,
         $16,$17,$18,$19,$20,$21,
         $22,false,true,true,now(),
         $23,$24
       )
       RETURNING id, application_ref, application_type, status, submitted_at`,
      [
        applicationRef,
        data.full_name,
        data.father_name,
        data.mother_name,
        data.spouse_name,
        data.date_of_birth,
        data.gender,
        data.mobile_number,
        data.email,
        data.residential_address,
        data.village_or_locality,
        data.city,
        data.district,
        data.state,
        data.pin_code,
        educational_qualification,
        current_occupation,
        relevant_experience,
        preferred_working_district,
        preferred_working_area,
        reason_for_joining,
        data.identity_document_type || "AADHAAR_CARD",
        data.preferred_language,
        data.idempotency_key,
      ]
    );

    const { attachedDocs, seenTypes } = await claimOrInsertDocuments(client, appRow.id, "AGENT", b.documents);

    if (!seenTypes.has("PHOTOGRAPH")) {
      fail(400, "Applicant photograph is required");
    }
    if (!seenTypes.has("IDENTITY_PROOF")) {
      fail(400, "Approved identity proof document is required");
    }

    const photoDoc = attachedDocs.find((d) => d.document_type === "PHOTOGRAPH");
    const idDoc = attachedDocs.find((d) => d.document_type === "IDENTITY_PROOF");
    if (photoDoc && idDoc && photoDoc.sha256 === idDoc.sha256) {
      fail(400, "Photograph and Identity Proof cannot be the same file; upload a valid Identity Proof document");
    }

    const hasPan = seenTypes.has("PAN_CARD");
    if (hasPan) {
      await client.query(`UPDATE registration_applications SET pan_provided = true WHERE id = $1`, [appRow.id]);
    }

    await recordHistory(client, {
      applicationId: appRow.id,
      previousStatus: "SUBMITTED",
      newStatus: "PENDING_REVIEW",
      action: "SUBMITTED",
      actorLabel: "APPLICANT",
      reason: "Agent registration application submitted for Admin review",
      metadata: {
        document_types: [...seenTypes],
        preferred_language: data.preferred_language,
      },
    });

    await client.query(
      `INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, metadata)
       VALUES (NULL, 'PUBLIC_AGENT_REGISTERED', 'REGISTRATION_APPLICATION', $1, $2::jsonb)`,
      [
        appRow.id.toString(),
        JSON.stringify({
          application_ref: applicationRef,
          status: "PENDING_REVIEW",
          document_count: attachedDocs.length,
        }),
      ]
    );

    return { ...appRow, pan_provided: hasPan, document_count: attachedDocs.length };
  });

  res.status(201).json({
    ...created,
    message: "Agent application submitted for pending Admin review.",
  });
}));

// Never expose PII or KYC docs via GET reference lookup alone
publicRegistrationRouter.get("/track", (_req, res) => {
  res.status(400).json({
    message: "POST application reference, registered mobile number, and date of birth to verify and track status.",
  });
});

publicRegistrationRouter.get("/track/:ref", (_req, res) => {
  res.status(400).json({
    message: "Reference number alone cannot access application details. Provide mobile number and date of birth verification via POST /track.",
  });
});

publicRegistrationRouter.post("/track", trackLimiter, route(async (req, res) => {
  const b = req.body || {};
  const ref = cleanText(b.application_ref, "Application reference", 40, { required: true, min: 6 }).toUpperCase();
  const mobile = normalizeMobile(b.mobile_number);
  const dob = validDob(b.date_of_birth);

  const { rows: [app] } = await db.query(
    `SELECT id, application_ref, application_type, status, full_name, father_name, mother_name, spouse_name,
            residential_address, village_or_locality, city, district, state, pin_code,
            educational_qualification, current_occupation, relevant_experience,
            preferred_working_district, preferred_working_area, reason_for_joining,
            identity_document_type, correction_reason, rejection_reason,
            submitted_at, updated_at
     FROM registration_applications
     WHERE UPPER(application_ref) = $1
       AND mobile_number = $2
       AND date_of_birth = $3::date`,
    [ref, mobile, dob]
  );

  if (!app) {
    return res.status(403).json({
      message: "Application reference and verification details did not match our records.",
    });
  }

  const { rows: docs } = await db.query(
    `SELECT document_type, document_subtype, original_name, status, review_reason, updated_at
     FROM registration_application_documents
     WHERE application_id = $1
     ORDER BY created_at DESC`,
    [app.id]
  );

  const { rows: history } = await db.query(
    `SELECT new_status AS status, action, actor_label, reason, created_at
     FROM registration_application_history
     WHERE application_id = $1
     ORDER BY created_at ASC, id ASC`,
    [app.id]
  );

  const response = {
    application_ref: app.application_ref,
    application_type: app.application_type,
    applicant_masked_name: maskName(app.full_name),
    status: app.status,
    submitted_at: app.submitted_at,
    updated_at: app.updated_at,
    correction_reason: app.status === "CORRECTION_REQUIRED" ? app.correction_reason : null,
    rejection_reason: app.status === "REJECTED" ? app.rejection_reason : null,
    documents: docs.map((d) => ({
      document_type: d.document_type,
      document_subtype: d.document_subtype,
      status: d.status,
      review_reason: d.review_reason,
      updated_at: d.updated_at,
    })),
    history,
  };

  if (app.status === "CORRECTION_REQUIRED") {
    response.correction_token = createCorrectionToken(app);
    response.correction_draft = {
      full_name: app.full_name,
      father_name: app.father_name,
      mother_name: app.mother_name,
      spouse_name: app.spouse_name || "",
      residential_address: app.residential_address,
      village_or_locality: app.village_or_locality,
      city: app.city,
      district: app.district,
      state: app.state,
      pin_code: app.pin_code,
      identity_document_type: app.identity_document_type || "AADHAAR_CARD",
      ...(app.application_type === "AGENT"
        ? {
            educational_qualification: app.educational_qualification || "",
            current_occupation: app.current_occupation || "",
            relevant_experience: app.relevant_experience || "",
            preferred_working_district: app.preferred_working_district || "",
            preferred_working_area: app.preferred_working_area || "",
            reason_for_joining: app.reason_for_joining || "",
          }
        : {}),
    };
  }

  res.json(response);
}));

// Resubmit corrections when status is CORRECTION_REQUIRED using verified correction_token
publicRegistrationRouter.post("/correction", submitLimiter, route(async (req, res) => {
  const b = req.body || {};
  const applicationRef = cleanText(b.application_ref, "Application reference", 40, { required: true, min: 6 }).toUpperCase();
  const verified = verifyCorrectionToken(b.correction_token, applicationRef);

  const updated = await tx(async (client) => {
    const {rows:[owner]}=await client.query("SELECT user_id FROM registration_applications WHERE id=$1",[verified.id]);
    if(owner?.user_id)await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[owner.user_id]);
    const { rows: [app] } = await client.query(
      `SELECT * FROM registration_applications WHERE id = $1 FOR UPDATE`,
      [verified.id]
    );
    if (!app) fail(404, "Application not found");
    if (verified.v !== new Date(app.updated_at).toISOString()) fail(409, "This correction link is stale. Track your application again.");
    if (app.status !== "CORRECTION_REQUIRED") {
      fail(409, "This application is not currently awaiting applicant corrections");
    }

    const full_name = cleanText(b.full_name ?? app.full_name, "Full name", 150, { required: true, min: 2 });
    const father_name = cleanText(b.father_name ?? app.father_name, "Father's name", 150, { required: true, min: 2 });
    const mother_name = cleanText(b.mother_name ?? app.mother_name, "Mother's name", 150, { required: true, min: 2 });
    const spouse_name = b.spouse_name !== undefined
      ? cleanText(b.spouse_name, "Spouse's name", 150, { required: false })
      : app.spouse_name;
    const residential_address = cleanText(b.residential_address ?? app.residential_address, "Residential address", 500, { required: true, min: 5 });
    const village_or_locality = cleanText(b.village_or_locality ?? app.village_or_locality, "Village or locality", 150, { required: true, min: 2 });
    const city = cleanText(b.city ?? app.city, "City", 120, { required: true, min: 2 });
    const district = cleanText(b.district ?? app.district, "District", 120, { required: true, min: 2 });
    const state = cleanText(b.state ?? app.state, "State", 120, { required: true, min: 2 });
    const pin_code = normalizePin(b.pin_code ?? app.pin_code);

    const agentFields =
      app.application_type === "AGENT"
        ? {
            educational_qualification: cleanText(b.educational_qualification ?? app.educational_qualification, "Educational qualification", 150, { required: false }) ?? "",
            current_occupation: cleanText(b.current_occupation ?? app.current_occupation, "Current occupation", 150, { required: false }) ?? "",
            relevant_experience: cleanText(b.relevant_experience ?? app.relevant_experience, "Relevant experience", 500, { required: false }) ?? "",
            preferred_working_district: cleanText(b.preferred_working_district ?? app.preferred_working_district, "Preferred working district", 120, { required: true, min: 2 }),
            preferred_working_area: cleanText(b.preferred_working_area ?? app.preferred_working_area, "Preferred working area", 150, { required: true, min: 2 }),
            reason_for_joining: cleanText(b.reason_for_joining ?? app.reason_for_joining, "Reason for joining", 1500, { required: false }) ?? "",
          }
        : {
            educational_qualification: null,
            current_occupation: null,
            relevant_experience: null,
            preferred_working_district: null,
            preferred_working_area: null,
            reason_for_joining: null,
          };

    const { rows: [savedApp] } = await client.query(
      `UPDATE registration_applications
       SET full_name = $2,
           father_name = $3,
           mother_name = $4,
           spouse_name = $5,
           residential_address = $6,
           village_or_locality = $7,
           city = $8,
           district = $9,
           state = $10,
           pin_code = $11,
           educational_qualification = $12,
           current_occupation = $13,
           relevant_experience = $14,
           preferred_working_district = $15,
           preferred_working_area = $16,
           reason_for_joining = $17,
           status = 'PENDING_REVIEW',
           correction_reason = NULL,
           updated_at = now()
       WHERE id = $1
       RETURNING id, application_ref, application_type, status, updated_at`,
      [
        app.id,
        full_name,
        father_name,
        mother_name,
        spouse_name,
        residential_address,
        village_or_locality,
        city,
        district,
        state,
        pin_code,
        agentFields.educational_qualification,
        agentFields.current_occupation,
        agentFields.relevant_experience,
        agentFields.preferred_working_district,
        agentFields.preferred_working_area,
        agentFields.reason_for_joining,
      ]
    );

    if (Array.isArray(b.documents) && b.documents.length > 0) {
      const { attachedDocs } = await claimOrInsertDocuments(client, app.id, app.application_type, b.documents);
      const overlap=await client.query(
        `SELECT 1 FROM registration_application_documents p JOIN registration_application_documents i
         ON i.application_id=p.application_id AND i.sha256=p.sha256
         WHERE p.application_id=$1 AND p.document_type='PHOTOGRAPH' AND i.document_type='IDENTITY_PROOF' LIMIT 1`,[app.id]);
      if(overlap.rowCount)fail(400,"Photograph and identity proof cannot be the same file.");
      if (app.application_type === "MEMBERSHIP" && app.user_id) {
        await syncMembershipDocsToCanonical(client, app.user_id, attachedDocs);
      }
    }

    if (app.application_type === "MEMBERSHIP" && app.user_id) {
      const fullAddress = `${residential_address}, ${village_or_locality}, ${city}`;
      await client.query(
        `UPDATE users SET full_name = $2, residential_address = $3, updated_at = now() WHERE id = $1`,
        [app.user_id, full_name, residential_address]
      );
      await client.query(
        `UPDATE member_profiles
         SET address = $2, district = $3, state = $4, postal_code = $5, updated_at = now()
         WHERE user_id = $1`,
        [app.user_id, fullAddress, district, state, pin_code]
      );
      await client.query(
        `UPDATE member_verifications
         SET status = 'UNVERIFIED', reason = 'Correction resubmitted by applicant', updated_at = now()
         WHERE user_id = $1 AND status <> 'VERIFIED'`,
        [app.user_id]
      );
    }

    await recordHistory(client, {
      applicationId: app.id,
      previousStatus: "CORRECTION_REQUIRED",
      newStatus: "PENDING_REVIEW",
      action: "CORRECTION_RESUBMITTED",
      actorLabel: "APPLICANT",
      reason: b.applicant_note ? cleanText(b.applicant_note, "Correction note", 500, { required: false }) : "Applicant submitted requested corrections",
      metadata: { updated_documents: Array.isArray(b.documents) ? b.documents.length : 0 },
    });

    await client.query(
      `INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, metadata)
       VALUES (NULL, 'PUBLIC_APPLICATION_CORRECTION_SUBMITTED', 'REGISTRATION_APPLICATION', $1, $2::jsonb)`,
      [app.id.toString(), JSON.stringify({ application_ref: app.application_ref })]
    );

    return savedApp;
  });

  res.json({
    ...updated,
    message: "Corrections submitted successfully. Application returned to Pending Review.",
  });
}));

/* ============================================================================
 * ADMIN REGISTRATION APPLICATIONS ROUTER (/api/admin/registrations)
 * ==========================================================================*/
export const adminRegistrationRouter = express.Router();
adminRegistrationRouter.use(authenticate, adminOnly);

adminRegistrationRouter.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

function parseId(value) {
  if (typeof value !== "string" || !uuidRe.test(value)) fail(400, "Invalid application identifier");
  return value;
}

adminRegistrationRouter.get("/", route(async (req, res) => {
  const typeFilter = req.query.type ? String(req.query.type).toUpperCase() : "ALL";
  if (!["ALL", "MEMBERSHIP", "AGENT"].includes(typeFilter)) fail(400, "Invalid application type filter");

  const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : "ALL";
  if (statusFilter !== "ALL" && !STATUS_TRANSITION_LABELS.has(statusFilter)) {
    fail(400, "Invalid application status filter");
  }

  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const page = Number(req.query.page || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
  if (!Number.isSafeInteger(page) || page < 1) fail(400, "Invalid page");

  const whereParts = [];
  const params = [];

  if (typeFilter !== "ALL") {
    params.push(typeFilter);
    whereParts.push(`ra.application_type = $${params.length}`);
  }
  if (statusFilter !== "ALL") {
    params.push(statusFilter);
    whereParts.push(`ra.status = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    whereParts.push(
      `(ra.application_ref ILIKE ${p} OR ra.full_name ILIKE ${p} OR ra.email ILIKE ${p} OR ra.mobile_number ILIKE ${p} OR ra.district ILIKE ${p} OR COALESCE(ra.preferred_working_district,'') ILIKE ${p})`
    );
  }

  const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const offset = (page - 1) * pageSize;

  const { rows } = await db.query(
    `SELECT ra.id, ra.application_ref, ra.application_type, ra.status, ra.user_id,
            ra.full_name, ra.email, ra.mobile_number, ra.district, ra.state,
            ra.preferred_working_district, ra.preferred_working_area, ra.educational_qualification,
            ra.identity_document_type, ra.pan_provided, ra.submitted_at, ra.updated_at,
            u.active AS user_active,
            mp.membership_number,
            mv.status AS member_verification_status,
            ap.agent_number,
            ap.area_id AS agent_area_id,
            ar.name AS agent_area_name,
            ap.level_id AS agent_level_id,
            al.name AS agent_level_name,
            (SELECT count(*)::int FROM registration_application_documents d WHERE d.application_id = ra.id) AS document_count,
            (SELECT count(*)::int FROM registration_application_documents d WHERE d.application_id = ra.id AND d.status = 'APPROVED') AS approved_document_count
     FROM registration_applications ra
     LEFT JOIN users u ON u.id = ra.user_id
     LEFT JOIN member_profiles mp ON mp.user_id = ra.user_id
     LEFT JOIN member_verifications mv ON mv.user_id = ra.user_id
     LEFT JOIN agent_profiles ap ON ap.user_id = ra.user_id
     LEFT JOIN areas ar ON ar.id = ap.area_id
     LEFT JOIN agent_levels al ON al.id = ap.level_id
     ${whereSql}
     ORDER BY ra.submitted_at DESC, ra.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );

  const countParams = typeFilter !== "ALL" ? [typeFilter] : [];
  const { rows: [meta] } = await db.query(
    `SELECT
       COUNT(*)::int AS total_all,
       COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW')::int AS pending_review,
       COUNT(*) FILTER (WHERE status = 'UNDER_VERIFICATION')::int AS under_verification,
       COUNT(*) FILTER (WHERE status = 'CORRECTION_REQUIRED')::int AS correction_required,
       COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
       COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
     FROM registration_applications
     ${typeFilter !== "ALL" ? "WHERE application_type = $1" : ""}`,
    countParams
  );

  const { rows: [{ filtered_total }] } = await db.query(
    `SELECT COUNT(*)::int AS filtered_total FROM registration_applications ra ${whereSql}`,
    params
  );

  res.json({
    rows,
    total: filtered_total,
    page,
    pageSize,
    counts: meta,
  });
}));

async function loadFullApplication(applicationId) {
  const { rows: [application] } = await db.query(
    `SELECT ra.*,
            u.active AS user_active,
            u.role_code AS user_role_code,
            mp.membership_number,
            mv.status AS member_verification_status,
            ap.agent_number,
            ap.area_id AS agent_area_id,
            ar.name AS agent_area_name,
            ap.level_id AS agent_level_id,
            al.name AS agent_level_name,
            ap.parent_agent_id AS agent_parent_id,
            rev.full_name AS reviewed_by_name
     FROM registration_applications ra
     LEFT JOIN users u ON u.id = ra.user_id
     LEFT JOIN member_profiles mp ON mp.user_id = ra.user_id
     LEFT JOIN member_verifications mv ON mv.user_id = ra.user_id
     LEFT JOIN agent_profiles ap ON ap.user_id = ra.user_id
     LEFT JOIN areas ar ON ar.id = ap.area_id
     LEFT JOIN agent_levels al ON al.id = ap.level_id
     LEFT JOIN users rev ON rev.id = ra.reviewed_by
     WHERE ra.id = $1`,
    [applicationId]
  );
  if (!application) fail(404, "Registration application not found");

  const { rows: documents } = await db.query(
    `SELECT d.id, d.application_id, d.application_type, d.document_type, d.document_subtype,
            d.original_name, d.mime_type, d.file_size, d.sha256, d.status,
            d.member_kyc_document_id, d.review_reason, d.reviewed_at, d.created_at,
            ru.full_name AS reviewed_by_name
     FROM registration_application_documents d
     LEFT JOIN users ru ON ru.id = d.reviewed_by
     WHERE d.application_id = $1
     ORDER BY d.created_at DESC, d.document_type`,
    [applicationId]
  );

  const { rows: history } = await db.query(
    `SELECT h.id, h.previous_status, h.new_status, h.action, h.actor_label, h.reason, h.metadata, h.created_at,
            au.full_name AS actor_name
     FROM registration_application_history h
     LEFT JOIN users au ON au.id = h.actor_user_id
     WHERE h.application_id = $1
     ORDER BY h.created_at DESC, h.id DESC`,
    [applicationId]
  );

  const entityIds = [application.id.toString()];
  if (application.user_id) entityIds.push(application.user_id.toString());

  const { rows: auditEvents } = await db.query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at,
            u.full_name AS actor_name
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     WHERE a.entity_id = ANY($1::text[])
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 50`,
    [entityIds]
  );

  return { application, documents, history, auditEvents };
}

adminRegistrationRouter.get("/by-user/:userId", route(async (req, res) => {
  const userId = parseId(req.params.userId);
  const { rows: [app] } = await db.query(
    `SELECT id FROM registration_applications WHERE user_id = $1`,
    [userId]
  );
  if (!app) return res.json({ application: null, documents: [], history: [], auditEvents: [] });
  const full = await loadFullApplication(app.id);
  res.json(full);
}));

adminRegistrationRouter.get("/:id", route(async (req, res) => {
  const appId = parseId(req.params.id);
  res.json(await loadFullApplication(appId));
}));

adminRegistrationRouter.get("/:id/documents/:docId/download", route(async (req, res) => {
  const appId = parseId(req.params.id);
  const docId = parseId(req.params.docId);

  const { rows: [doc] } = await db.query(
    `SELECT original_name, mime_type, file_data
     FROM registration_application_documents
     WHERE id = $1 AND application_id = $2`,
    [docId, appId]
  );
  if (!doc) fail(404, "Application document not found");

  const safeName = sanitizeFilename(doc.original_name).replaceAll('"', "");
  res.set({
    "Content-Type": doc.mime_type,
    "Content-Disposition": `inline; filename="${safeName}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  res.send(doc.file_data);
}));

adminRegistrationRouter.post("/:id/documents/:docId/review", route(async (req, res) => {
  const appId = parseId(req.params.id);
  const docId = parseId(req.params.docId);
  const b = req.body || {};
  const decision = cleanText(b.status, "Decision", 20, { required: true }).toUpperCase();
  if (!["APPROVED", "REJECTED"].includes(decision)) fail(400, "Decision must be APPROVED or REJECTED");
  const reviewReason = cleanText(b.reason, "Review reason", 500, { required: decision === "REJECTED" });

  const result = await tx(async (client) => {
    const { rows: [app] } = await client.query(
      `SELECT id, application_type, status, user_id FROM registration_applications WHERE id = $1 FOR UPDATE`,
      [appId]
    );
    if (!app) fail(404, "Registration application not found");
    if(app.application_type==="MEMBERSHIP")fail(409,"Review Membership documents through canonical Member KYC.");
    if(["APPROVED","REJECTED"].includes(app.status))fail(409,"This application has already been decided.");

    const { rows: [doc] } = await client.query(
      `UPDATE registration_application_documents
       SET status = $3,
           reviewed_by = $4,
           review_reason = $5,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $1 AND application_id = $2
       RETURNING id, document_type, status, member_kyc_document_id`,
      [docId, appId, decision, req.user.id, reviewReason]
    );
    if (!doc) fail(404, "Application document not found");

    const nextAppStatus = app.status === "PENDING_REVIEW" ? "UNDER_VERIFICATION" : app.status;
    if (nextAppStatus !== app.status) {
      await client.query(
        `UPDATE registration_applications
         SET status = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now()
         WHERE id = $1`,
        [appId, nextAppStatus, req.user.id]
      );
    }

    await recordHistory(client, {
      applicationId: appId,
      previousStatus: app.status,
      newStatus: nextAppStatus,
      action: "DOCUMENT_REVIEWED",
      actorUserId: req.user.id,
      actorLabel: "ADMIN",
      reason: reviewReason || `${doc.document_type} marked ${decision}`,
      metadata: { document_id: doc.id, document_type: doc.document_type, status: decision },
    });

    await audit(client, req, `REGISTRATION_DOCUMENT_${decision}`, "REGISTRATION_APPLICATION", appId, {
      document_id: doc.id,
      document_type: doc.document_type,
      reason: reviewReason,
    });

    return { document: doc, application_status: nextAppStatus };
  });

  res.json(result);
}));

adminRegistrationRouter.post("/:id/request-correction", route(async (req, res) => {
  const appId = parseId(req.params.id);
  const reason = cleanText(req.body?.reason, "Correction reason", 1000, { required: true, min: 5 });

  const updated = await tx(async (client) => {
    const { rows: [app] } = await client.query(
      `SELECT id, application_type, status, user_id FROM registration_applications WHERE id = $1 FOR UPDATE`,
      [appId]
    );
    if (!app) fail(404, "Registration application not found");
    if (["APPROVED","REJECTED"].includes(app.status)) {
      fail(409, "Decided applications cannot be returned for corrections");
    }

    const { rows: [saved] } = await client.query(
      `UPDATE registration_applications
       SET status = 'CORRECTION_REQUIRED',
           correction_reason = $2,
           review_notes = $2,
           reviewed_by = $3,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $1
       RETURNING id, application_ref, status, correction_reason, updated_at`,
      [appId, reason, req.user.id]
    );

    await recordHistory(client, {
      applicationId: appId,
      previousStatus: app.status,
      newStatus: "CORRECTION_REQUIRED",
      action: "CORRECTION_REQUESTED",
      actorUserId: req.user.id,
      actorLabel: "ADMIN",
      reason,
    });

    await audit(client, req, "REGISTRATION_CORRECTION_REQUESTED", "REGISTRATION_APPLICATION", appId, { reason });

    return saved;
  });

  res.json({ ...updated, message: "Correction requested from applicant" });
}));

adminRegistrationRouter.post("/:id/status", route(async (req, res) => {
  const appId = parseId(req.params.id);
  const status = cleanText(req.body?.status, "Status", 40, { required: true }).toUpperCase();
  if (!["UNDER_VERIFICATION", "REJECTED"].includes(status)) {
    fail(400, "Use this endpoint to set UNDER_VERIFICATION or REJECTED");
  }
  const reason = cleanText(req.body?.reason, "Reason", 1000, { required: status === "REJECTED" });

  const updated = await tx(async (client) => {
    const { rows: [app] } = await client.query(
      `SELECT id, application_type, status, user_id FROM registration_applications WHERE id = $1 FOR UPDATE`,
      [appId]
    );
    if (!app) fail(404, "Registration application not found");
    if (app.status === "APPROVED") {
      fail(409, "Approved applications cannot transition back through status review");
    }

    if (app.status === "REJECTED") fail(409, "Rejected applications cannot transition back through status review.");
    if (status === "REJECTED" && app.application_type === "MEMBERSHIP") fail(409, "Use canonical Member verification to reject Membership applications.");

    const { rows: [saved] } = await client.query(
      `UPDATE registration_applications
       SET status = $2,
           rejection_reason = CASE WHEN $2 = 'REJECTED' THEN $3 ELSE rejection_reason END,
           review_notes = $3,
           reviewed_by = $4,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $1
       RETURNING id, application_ref, status, rejection_reason, updated_at`,
      [appId, status, reason, req.user.id]
    );

    await recordHistory(client, {
      applicationId: appId,
      previousStatus: app.status,
      newStatus: status,
      action: status === "REJECTED" ? "REJECTED" : "UNDER_VERIFICATION",
      actorUserId: req.user.id,
      actorLabel: "ADMIN",
      reason,
    });

    await audit(client, req, `REGISTRATION_${status}`, "REGISTRATION_APPLICATION", appId, { reason });
    return saved;
  });

  res.json({ ...updated, message: `Application updated to ${status}` });
}));

adminRegistrationRouter.post("/:id/approve", route(async (req, res) => {
  const appId = parseId(req.params.id);
  const notes = cleanText(req.body?.reason, "Approval notes", 500, { required: false }) || "Approved after Admin review";

  const result = await tx(async (client) => {
    const { rows: [app] } = await client.query(
      `SELECT * FROM registration_applications WHERE id = $1 FOR UPDATE`,
      [appId]
    );
    if (!app) fail(404, "Registration application not found");
    if (app.status === "APPROVED") fail(409, "Application is already approved");
    if (app.status === "REJECTED") fail(409, "Rejected applications cannot be approved directly");

    if (app.application_type === "MEMBERSHIP") {
      fail(409, "Use canonical Member verification to decide Membership applications.");
    }

    // AGENT approval: Require approved IDENTITY_PROOF application document first
    const { rows: approvedAgentId } = await client.query(
      `SELECT id FROM registration_application_documents
       WHERE application_id = $1 AND document_type = 'IDENTITY_PROOF' AND status = 'APPROVED'
       LIMIT 1`,
      [appId]
    );
    if (!approvedAgentId.length) {
      fail(
        409,
        "Approve the applicant's Identity Proof KYC document before approving the Agent application."
      );
    }

    const { rows: existingUser } = await client.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1)`,
      [app.email]
    );
    if (existingUser.length) {
      fail(409, "A user account with this email already exists; cannot create duplicate Agent record");
    }

    const internalSecretHash = await bcrypt.hash(crypto.randomBytes(24).toString("base64url"), 10);
    // CRITICAL SECURITY RULE: Newly approved Agent accounts remain INACTIVE (active = false)
    // and have NO area_id, NO level_id, NO parent_agent_id, NO wallet, NO permissions until explicit Admin assignment.
    const { rows: [newUser] } = await client.query(
      `INSERT INTO users(
         full_name, email, password_hash, role_code, active, date_of_birth, residential_address
       )
       VALUES ($1,$2,$3,'AGENT',false,$4,$5)
       RETURNING id`,
      [app.full_name, app.email, internalSecretHash, app.date_of_birth, app.residential_address]
    );

    const fullAddress = `${app.residential_address}, ${app.village_or_locality}, ${app.city}, ${app.district}, ${app.state} ${app.pin_code}`;
    const { rows: [agentProfile] } = await client.query(
      `INSERT INTO agent_profiles(
         user_id, phone, address, area_id, level_id, parent_agent_id
       )
       VALUES ($1,$2,$3,NULL,NULL,NULL)
       RETURNING user_id, agent_number`,
      [newUser.id, app.mobile_number, fullAddress]
    );

    const { rows: appDocs } = await client.query(
      `SELECT id, document_type, original_name, mime_type, file_data, file_size, sha256, status, reviewed_by, review_reason, reviewed_at
       FROM registration_application_documents
       WHERE application_id = $1`,
      [appId]
    );

    for (const doc of appDocs) {
      const canonicalType = doc.document_type === "PAN_CARD" ? "OTHER" : doc.document_type;
      const displayName =
        doc.document_type === "PAN_CARD" && !doc.original_name.toUpperCase().startsWith("PAN")
          ? `PAN_${doc.original_name}`
          : doc.original_name;

      const { rows: [kycRow] } = await client.query(
        `INSERT INTO member_kyc_documents(
           user_id, document_type, original_name, mime_type, file_data, file_size, sha256,
           status, uploaded_by, reviewed_by, review_reason, reviewed_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$1,$9,$10,$11)
         ON CONFLICT (user_id, document_type, sha256) DO NOTHING
         RETURNING id`,
        [
          newUser.id,
          canonicalType,
          displayName,
          doc.mime_type,
          doc.file_data,
          doc.file_size,
          doc.sha256,
          doc.status,
          doc.reviewed_by,
          doc.review_reason,
          doc.reviewed_at,
        ]
      );
      if (kycRow?.id) {
        await client.query(
          `UPDATE registration_application_documents SET member_kyc_document_id = $2 WHERE id = $1`,
          [doc.id, kycRow.id]
        );
      }
    }

    const { rows: [saved] } = await client.query(
      `UPDATE registration_applications
       SET status = 'APPROVED',
           user_id = $2,
           review_notes = $3,
           reviewed_by = $4,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $1
       RETURNING id, application_ref, status, user_id`,
      [appId, newUser.id, notes, req.user.id]
    );

    await recordHistory(client, {
      applicationId: appId,
      previousStatus: app.status,
      newStatus: "APPROVED",
      action: "APPROVED",
      actorUserId: req.user.id,
      actorLabel: "ADMIN",
      reason: notes,
      metadata: {
        agent_number: agentProfile.agent_number,
        account_active: false,
        area_assigned: false,
        level_assigned: false,
      },
    });

    await audit(client, req, "AGENT_APPLICATION_APPROVED", "REGISTRATION_APPLICATION", appId, {
      application_ref: app.application_ref,
      agent_user_id: newUser.id,
      agent_number: agentProfile.agent_number,
      active: false,
      area_id: null,
      level_id: null,
      parent_agent_id: null,
      reason: notes,
    });

    return {
      ...saved,
      application_type: "AGENT",
      agent_number: agentProfile.agent_number,
      active: false,
      area_id: null,
      level_id: null,
    };
  });

  res.json({
    ...result,
    message: `Agent application approved (${result.agent_number}). Account remains inactive until an Admin assigns Area and Level.`,
  });
}));
