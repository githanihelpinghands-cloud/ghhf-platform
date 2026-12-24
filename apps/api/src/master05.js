import { queueApprovedIdentityCard } from "./identityCards.js";
import { syncMembershipApplicationFromMaster05 } from "./publicRegistrations.js";
import express from "express";
import {activeDirectoryMember,applyDisposition,dispositionPreview} from "./memberDisposition.js";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { db as pool } from "./db.js";
import { authenticate, adminOnly } from "./auth.js";

const router = express.Router();

router.use(authenticate, adminOnly);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status, message) {
    const error = new Error(message);
    error.status = status;
    throw error;
}

function uuid(value) {
    if (!UUID.test(String(value || ""))) {
        fail(400, "Invalid record identifier");
    }
    return value;
}

function actor(req) {
    return uuid(req.user?.id);
}

function text(value, max, required = false) {
    const result = String(value ?? "").trim();

    if (result.length > max || (required && !result)) {
        fail(400, "Invalid field value");
    }

    return result || null;
}

function emailValue(value) {
    const email = text(value, 254, true).toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        fail(400, "Invalid email address");
    }

    return email;
}

function profileValues(body) {
    const phone = text(body.phone, 20);
    const dob = text(body.date_of_birth, 10);
    const postal = text(body.postal_code, 12);

    if (phone && !/^[+0-9 ()-]{7,20}$/.test(phone)) {
        fail(400, "Invalid phone number");
    }

    if (dob) {
        const date = new Date(dob + "T00:00:00Z");

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
            Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0,10) !== dob ||
            date > new Date()
        ) {
            fail(400, "Invalid date of birth");
        }
    }

    if (postal && !/^\d{6}$/.test(postal)) {
        fail(400, "Postal code must contain six digits");
    }

    return [
        phone,
        dob,
        text(body.address, 500),
        text(body.district, 100),
        text(body.state, 100),
        postal
    ];
}

async function transaction(work) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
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

const documentCategories=["IDENTITY_PROOF","ADDRESS_PROOF","PHOTOGRAPH","OTHER"];

async function audit(client, req, action, entity, id, metadata = {}) {
    await client.query(
        `INSERT INTO audit_logs
         (actor_id,action,entity_type,entity_id,metadata)
         VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [actor(req),action,entity,id,JSON.stringify(metadata)]
    );
}

async function lockMember(client, id) {
    const result = await client.query(
        `SELECT u.id,u.active,v.status
         FROM users u
         JOIN member_verifications v ON v.user_id=u.id
         WHERE u.id=$1 AND u.role_code='MEMBER' AND ${activeDirectoryMember}
         FOR UPDATE OF u,v`,
        [uuid(id)]
    );

    if (!result.rowCount) {
        fail(404,"Member not found");
    }

    const {rows:[directory]}=await client.query(
        `SELECT ${activeDirectoryMember} AS available FROM users u WHERE id=$1`,[id]);
    if (!directory.available) fail(409,"This Member is archived.");
    return result.rows[0];
}

async function verificationEligibility(client, id) {
    const {rows:[member]} = await client.query(
        `SELECT u.active, v.status AS verification_status,
                p.user_id IS NOT NULL AS has_profile
         FROM users u
         LEFT JOIN member_profiles p ON p.user_id=u.id
         LEFT JOIN member_verifications v ON v.user_id=u.id
         WHERE u.id=$1 AND u.role_code='MEMBER' AND ${activeDirectoryMember}`, [id]);
    if (!member) fail(404,"Member not found");
    const category="IDENTITY_PROOF";
    const {rows:[documents]} = await client.query(
        `SELECT count(*) FILTER (WHERE document_type=$2 AND status='APPROVED')::int AS approved,
                count(*) FILTER (WHERE document_type=$2 AND status='PENDING')::int AS pending,
                count(*) FILTER (WHERE document_type=$2 AND status='REJECTED')::int AS rejected,
                count(*) FILTER (WHERE document_type<>$2 AND status='APPROVED')::int AS approved_other
         FROM member_kyc_documents WHERE user_id=$1`, [id,category]);
    const registered=Boolean(member.has_profile && member.verification_status);
    const blockers=[];
    if (!registered) blockers.push("Complete the member registration and verification record.");
    if (member.verification_status==="VERIFIED") blockers.push("This member is already verified.");
    if (!documents.approved) {
        if (documents.pending) blockers.push("Review and approve the pending identity proof.");
        else if (documents.rejected) blockers.push("Upload and approve a replacement identity proof. The existing identity proof was rejected.");
        else blockers.push("Upload and approve an identity proof.");
    }
    return {registered,active:member.active,verificationStatus:member.verification_status,
        category,documents,blockers,eligible:blockers.length===0};
}

function route(handler) {
    return async (req,res,next) => {
        try {
            await handler(req,res);
        } catch (error) {
            if (error.code === "23505") {
                return res.status(409).json({
                    message:"A matching record already exists"
                });
            }

            if (error.status) {
                return res.status(error.status).json({
                    message:error.message
                });
            }

            next(error);
        }
    };
}

router.get("/users",route(async(req,res) => {
    const status = String(req.query.status || "ALL");

    if (!["ALL","NOT_VERIFIED","UNVERIFIED","VERIFIED","REJECTED"].includes(status)) {
        fail(400,"Invalid verification status");
    }

    const q = String(req.query.q || "").slice(0,100);
    const page = Number(req.query.page || 1);

    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
        fail(400,"Invalid page");
    }

    const result = await pool.query(
        `SELECT u.id,u.full_name,u.email,u.active,
                u.role_code,v.status,v.reviewed_at,
                v.reason,p.membership_number,
                p.phone,p.district,p.state,
                p.address,p.postal_code,
                p.date_of_birth::text,
                u.created_at
         FROM users u
         JOIN member_verifications v ON v.user_id=u.id
         JOIN member_profiles p ON p.user_id=u.id
         WHERE u.role_code='MEMBER' AND ${activeDirectoryMember}
         AND ($1='ALL' OR ($1='NOT_VERIFIED' AND v.status IN ('UNVERIFIED','REJECTED')) OR v.status=$1)
         AND (
            u.full_name ILIKE $2 OR
            u.email ILIKE $2 OR
            p.membership_number ILIKE $2 OR
            COALESCE(p.phone,'') ILIKE $2
         )
         ORDER BY u.created_at DESC,u.id
         LIMIT 25 OFFSET $3`,
        [status,`%${q}%`,(page-1)*25]
    );

    const count = await pool.query(
        `SELECT count(*)::int AS total
         FROM users u
         JOIN member_verifications v ON v.user_id=u.id
         JOIN member_profiles p ON p.user_id=u.id
         WHERE u.role_code='MEMBER' AND ${activeDirectoryMember}
         AND ($1='ALL' OR ($1='NOT_VERIFIED' AND v.status IN ('UNVERIFIED','REJECTED')) OR v.status=$1)
         AND (
            u.full_name ILIKE $2 OR
            u.email ILIKE $2 OR
            p.membership_number ILIKE $2 OR
            COALESCE(p.phone,'') ILIKE $2
         )`,
        [status,`%${q}%`]
    );

    res.json({
        rows:result.rows,
        total:count.rows[0].total,
        page,
        pageSize:25
    });
}));

router.post("/users",route(async(req,res) => {
    const body = req.body || {};
    const name = text(body.full_name,150,true);
    const email = emailValue(body.email);
    const password = String(body.password || "");

    if (
        password.length < 12 ||
        Buffer.byteLength(password,"utf8") > 72 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/[0-9]/.test(password)
    ) {
        fail(400,"Password requires 12+ characters, uppercase, lowercase and a number");
    }

    const profile = profileValues(body);
    const hash = await bcrypt.hash(password,12);

    const result = await transaction(async(client) => {
        const registeringAgent=text(body.registered_via_agent_id,36);
        if(registeringAgent) {
            if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(registeringAgent)) fail(400,"Invalid registering agent");
            const agent=await client.query(`SELECT 1 FROM agent_profiles p JOIN users u ON u.id=p.user_id
                WHERE p.user_id=$1 AND u.active AND u.role_code IN ('AGENT','SUB_AGENT')`,[registeringAgent]);
            if(!agent.rowCount) fail(400,"Select an active registering agent or sub-agent");
        }
        const user = await client.query(
            `INSERT INTO users
             (full_name,email,password_hash,role_code,active)
             VALUES ($1,$2,$3,'MEMBER',false)
             RETURNING id,full_name,email,role_code,active`,
            [name,email,hash]
        );

        const id = user.rows[0].id;

        await client.query(
            "INSERT INTO member_verifications(user_id) VALUES ($1)",
            [id]
        );

        const member = await client.query(
            `INSERT INTO member_profiles
             (user_id,phone,date_of_birth,address,district,state,postal_code,registered_via_agent_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             RETURNING membership_number`,
            [id,...profile,registeringAgent]
        );

        await audit(client,req,"MEMBER_REGISTERED","USER",id);

        return {...user.rows[0],...member.rows[0]};
    });

    res.status(201).json(result);
}));

router.patch("/users/:id",route(async(req,res) => {
    const id = uuid(req.params.id);
    const body = req.body || {};
    const name = text(body.full_name,150,true);
    const profile = profileValues(body);

    await transaction(async(client) => {
        await lockMember(client,id);

        await client.query(
            `UPDATE users SET full_name=$2,updated_at=now()
             WHERE id=$1`,
            [id,name]
        );

        await client.query(
            `UPDATE member_profiles SET
             phone=$2,date_of_birth=$3,address=$4,
             district=$5,state=$6,postal_code=$7,
             updated_at=now()
             WHERE user_id=$1`,
            [id,...profile]
        );

        await audit(client,req,"MEMBER_PROFILE_UPDATED","USER",id);
    });

    res.json({message:"Member profile updated"});
}));

router.get("/users/:id/verification-eligibility",route(async(req,res) => {
    res.set("Cache-Control","no-store").json(await verificationEligibility(pool,uuid(req.params.id)));
}));

router.get("/users/:id/verification-workspace",route(async(req,res) => {
    const id=uuid(req.params.id);
    const workspace=await transaction(async(client)=>{
        await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const eligibility=await verificationEligibility(client,id);
        const {rows:[member]}=await client.query(
            `SELECT u.full_name,u.email,u.created_at,p.membership_number,p.phone,
                    agent.full_name AS registering_agent,sub.full_name AS registering_sub_agent
             FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
             LEFT JOIN users agent ON agent.id=p.registered_via_agent_id
             LEFT JOIN users sub ON sub.id=p.registered_via_sub_agent_id WHERE u.id=$1`,[id]);
        const {rows:documents}=await client.query(
            `SELECT id,document_type,original_name,mime_type,file_size,status,review_reason,reviewed_at,created_at
             FROM member_kyc_documents WHERE user_id=$1 ORDER BY created_at DESC,id`,[id]);
        const {rows:history}=await client.query(
            `SELECT a.id,a.action,a.created_at,a.metadata->>'reason' AS reason,
                    reviewer.full_name AS reviewer,coalesce(a.metadata->>'document_type',d.document_type) AS document_type
             FROM audit_logs a
             LEFT JOIN users reviewer ON reviewer.id=a.actor_id
             LEFT JOIN member_kyc_documents d ON a.entity_type='KYC' AND a.entity_id=d.id::text AND d.user_id=$1
             WHERE (a.entity_type='USER' AND a.entity_id=$1::uuid::text
               AND a.action IN ('MEMBER_REGISTERED','MEMBER_VERIFIED','MEMBER_REJECTED'))
                OR (d.id IS NOT NULL AND a.action IN ('KYC_UPLOADED','KYC_APPROVED','KYC_REJECTED','KYC_CATEGORY_CORRECTED'))
             ORDER BY a.id DESC`,[id]);
        return {member:{...member,id},eligibility,documents,history};
    });
    res.set("Cache-Control","no-store").json(workspace);
}));

router.post("/users/:id/verify",route(async(req,res) => {
    const id = uuid(req.params.id);
    const decision = String(req.body?.decision || "");
    const reason = text(req.body?.reason,500,true);

    if (!["VERIFIED","REJECTED"].includes(decision)) {
        fail(400,"Invalid verification decision");
    }

    await transaction(async(client) => {
        const member = await lockMember(client,id);

        if (member.status === decision) {
            fail(409,"Member already has this status");
        }

        if (member.status === "VERIFIED") {
            fail(409,"Verified membership requires a separate suspension workflow");
        }

        if (decision === "VERIFIED") {
            const eligibility=await verificationEligibility(client,id);
            if (!eligibility.eligible) fail(409,eligibility.blockers.join(" "));
        }

        await client.query(
            `UPDATE member_verifications SET
             status=$2,reason=$3,reviewed_by=$4,
             reviewed_at=now(),updated_at=now()
             WHERE user_id=$1`,
            [id,decision,reason,actor(req)]
        );

        await client.query(
            `UPDATE users SET active=$2,updated_at=now()
             WHERE id=$1`,
            [id,decision === "VERIFIED"]
        );

        await syncMembershipApplicationFromMaster05(client, {
            userId: id,
            event: "MEMBER_VERIFY",
            status: decision,
            reason,
            actorId: actor(req)
        });

        await audit(client,req,"MEMBER_"+decision,"USER",id,{
            previous_status:member.status,
            reason
        });
    });

    if(decision==="VERIFIED") queueApprovedIdentityCard(id,actor(req));
    res.json({message:"Verification decision recorded"});
}));

router.get("/kyc",route(async(req,res) => {
    const status = String(req.query.status || "ALL");
    const memberId = req.query.member ? uuid(req.query.member) : null;

    if (!["ALL","PENDING","APPROVED","REJECTED"].includes(status)) {
        fail(400,"Invalid document status");
    }

    const page = Number(req.query.page || 1);

    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
        fail(400,"Invalid page");
    }

    const result = await pool.query(
          `SELECT d.id,d.user_id,u.full_name,u.role_code,
                 p.membership_number,ap.agent_number,d.document_type,v.status AS verification_status,
                 d.original_name,d.mime_type,d.file_size,
                 d.status,d.review_reason,d.reviewed_at,
                 d.created_at
          FROM member_kyc_documents d
          JOIN users u ON u.id=d.user_id
          LEFT JOIN member_profiles p ON p.user_id=d.user_id
          LEFT JOIN agent_profiles ap ON ap.user_id=d.user_id
          LEFT JOIN member_verifications v ON v.user_id=d.user_id
          WHERE ($1='ALL' OR d.status=$1) AND ($3::uuid IS NULL OR d.user_id=$3)
          ORDER BY d.created_at DESC,d.id
          LIMIT 25 OFFSET $2`,
        [status,(page-1)*25,memberId]
    );

    const count = await pool.query(
        `SELECT count(*)::int AS total
         FROM member_kyc_documents
         WHERE ($1='ALL' OR status=$1) AND ($2::uuid IS NULL OR user_id=$2)`,
        [status,memberId]
    );

    res.json({
        rows:result.rows,
        total:count.rows[0].total,
        page,
        pageSize:25
    });
}));

router.get("/kyc/:id/agent-workspace",route(async(req,res) => {
    const id = uuid(req.params.id);
    const agentId = req.query.agent ? uuid(req.query.agent) : null;
    if (!agentId) fail(400,"Agent identifier is required");

    const {rows:[doc]} = await pool.query(
        `SELECT d.id,d.user_id,d.document_type,d.original_name,d.mime_type,d.file_size,
                d.status,d.review_reason,d.reviewed_at,d.created_at,
                u.full_name,u.email,u.role_code,
                ap.agent_number
         FROM member_kyc_documents d
         JOIN users u ON u.id=d.user_id
         LEFT JOIN agent_profiles ap ON ap.user_id=u.id
         WHERE d.id=$1 AND d.user_id=$2`,
        [id,agentId]
    );
    if (!doc) fail(404,"Document not found");
    if (!["AGENT","SUB_AGENT"].includes(doc.role_code)) fail(400,"User is not an agent");
    if (!doc.agent_number) fail(404,"Agent profile not found");
    if (doc.document_type !== "PHOTOGRAPH") fail(400,"Document is not an agent photograph");

    res.json({agent: {
        id: doc.user_id, full_name: doc.full_name, email: doc.email,
        role_code: doc.role_code, agent_number: doc.agent_number
    }, document: {
        id: doc.id, document_type: doc.document_type, original_name: doc.original_name,
        mime_type: doc.mime_type, file_size: doc.file_size, status: doc.status,
        review_reason: doc.review_reason, reviewed_at: doc.reviewed_at, created_at: doc.created_at
    }});
}));

router.post("/kyc/:id/agent-review",route(async(req,res) => {
    const id = uuid(req.params.id);
    const agentId = uuid(req.body?.agentId);
    const decision = String(req.body?.decision || "");
    const reason = text(req.body?.reason,500,decision==="REJECTED");

    if (!["APPROVED","REJECTED"].includes(decision)) fail(400,"Invalid document decision");
    if (decision === "REJECTED" && !reason) fail(400,"Rejection reason is required");

    await transaction(async(client) => {
        const {rows:[doc]} = await client.query(
            `SELECT d.id,d.user_id,d.status,d.document_type,u.role_code,ap.user_id AS has_profile
             FROM member_kyc_documents d
             JOIN users u ON u.id=d.user_id
             LEFT JOIN agent_profiles ap ON ap.user_id=d.user_id
             WHERE d.id=$1 AND d.user_id=$2 FOR UPDATE OF d,u`,
            [id,agentId]
        );
        if (!doc) fail(404,"Document not found");
        if (!["AGENT","SUB_AGENT"].includes(doc.role_code)) fail(400,"User is not an agent");
        if (!doc.has_profile) fail(404,"Agent profile not found");
        if (doc.document_type !== "PHOTOGRAPH") fail(400,"Document is not an agent photograph");
        if (doc.status !== "PENDING") fail(409,"Document already reviewed");

        await client.query(
            `UPDATE member_kyc_documents SET status=$2,review_reason=$3,
             reviewed_by=$4,reviewed_at=now() WHERE id=$1`,
            [id,decision,reason,actor(req)]
        );
        await audit(client,req,"KYC_"+decision,"KYC",id,{reason,agentId});
    });

    res.json({message:"Document review recorded"});
}));

function detectMime(buffer) {
    if (
        buffer.length >= 8 &&
        buffer.subarray(0,8).equals(
            Buffer.from([137,80,78,71,13,10,26,10])
        )
    ) return "image/png";

    if (
        buffer.length >= 3 &&
        buffer[0]===255 &&
        buffer[1]===216 &&
        buffer[2]===255
    ) return "image/jpeg";

    if (
        buffer.length >= 5 &&
        buffer.subarray(0,5).toString()==="%PDF-"
    ) return "application/pdf";

    if (
        buffer.length >= 12 &&
        buffer.subarray(0,4).equals(Buffer.from([0x52,0x49,0x46,0x46])) &&
        buffer.subarray(8,12).equals(Buffer.from([0x57,0x45,0x42,0x50]))
    ) return "image/webp";

    return null;
}

router.post(
    "/kyc/upload/:userId",
    express.raw({
        type:"application/octet-stream",
        limit:"5mb"
    }),
    route(async(req,res) => {
        const id = uuid(req.params.userId);
        const type = String(req.query.type || "");
        const filename = text(req.query.filename,180,true);

        if (!documentCategories.includes(type)) {
            fail(400,"Invalid document category");
        }

        if (
            !Buffer.isBuffer(req.body) ||
            !req.body.length ||
            req.body.length > 5242880
        ) {
            fail(400,"Invalid document size");
        }

        const mime = detectMime(req.body);

        if (!mime) {
            fail(415,"Only PDF, JPEG, PNG and WebP documents are accepted");
        }

        const hash = crypto.createHash("sha256")
            .update(req.body).digest("hex");

        const result = await transaction(async(client) => {
            await lockMember(client,id);

            const doc = await client.query(
                `INSERT INTO member_kyc_documents
                 (user_id,document_type,original_name,mime_type,
                  file_data,file_size,sha256,uploaded_by)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                 RETURNING id,user_id,document_type,status`,
                [
                    id,type,filename,mime,req.body,
                    req.body.length,hash,actor(req)
                ]
            );

            await audit(
                client,req,"KYC_UPLOADED","KYC",
                doc.rows[0].id,{document_type:type}
            );

            return doc.rows[0];
        });

        res.status(201).json(result);
    })
);

router.get("/kyc/:id/download",route(async(req,res) => {
    const id = uuid(req.params.id);
    const owner = req.query.member ? uuid(req.query.member) : null;

    const result = await transaction(async(client) => {
        const document = await client.query(
            `SELECT mime_type,file_data,file_size
             FROM member_kyc_documents WHERE id=$1 AND ($2::uuid IS NULL OR user_id=$2)`,
            [id,owner]
        );

        if (!document.rowCount) {
            fail(404,"Document not found");
        }

        await audit(client,req,req.query.purpose==="category-preview"&&owner?"KYC_CATEGORY_PREVIEWED":"KYC_DOWNLOADED","KYC",id);

        return document.rows[0];
    });

    const extension = {
        "application/pdf":"pdf",
        "image/jpeg":"jpg",
        "image/png":"png",
        "image/webp":"webp"
    }[result.mime_type];

    res.set({
        "Content-Type":"application/octet-stream",
        "Content-Disposition":
            `attachment; filename="kyc-${id}.${extension}"`,
        "Content-Length":String(result.file_size),
        "Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff"
    });

    res.send(result.file_data);
}));

router.post("/kyc/:id/review",route(async(req,res) => {
    const id = uuid(req.params.id);
    const owner = req.query.member ? uuid(req.query.member) : null;
    const decision = String(req.body?.decision || "");
    const reason = text(req.body?.reason,500,true);

    if (!["APPROVED","REJECTED"].includes(decision)) {
        fail(400,"Invalid document decision");
    }

    await transaction(async(client) => {
        const result = await client.query(
            `SELECT d.user_id,d.status,d.document_type,u.role_code
             FROM member_kyc_documents d
             JOIN users u ON u.id=d.user_id
             WHERE d.id=$1 AND ($2::uuid IS NULL OR d.user_id=$2) FOR UPDATE OF d,u`,
            [id,owner]
        );

        if (!result.rowCount) {
            fail(404,"Document not found");
        }

        if (result.rows[0].document_type === "PHOTOGRAPH" && ["AGENT","SUB_AGENT"].includes(result.rows[0].role_code)) {
            fail(409,"Use the agent photograph review workflow");
        }

        if (result.rows[0].status !== "PENDING") {
            fail(409,"Document already reviewed");
        }

        const {rows:[reviewedDoc]} = await client.query(
            `UPDATE member_kyc_documents SET
             status=$2,review_reason=$3,
             reviewed_by=$4,reviewed_at=now()
             WHERE id=$1 RETURNING user_id`,
            [id,decision,reason,actor(req)]
        );

        if (reviewedDoc?.user_id) {
            await syncMembershipApplicationFromMaster05(client, {
                userId: reviewedDoc.user_id,
                event: "KYC_REVIEWED",
                kycDocumentId: id,
                kycStatus: decision,
                reason,
                actorId: actor(req)
            });
        }

        await audit(client,req,"KYC_"+decision,"KYC",id,{reason});
    });

    res.json({message:"Document review recorded"});
}));

router.post("/kyc/:id/category",route(async(req,res) => {
    const id=uuid(req.params.id);
    const owner=uuid(req.query.member);
    const {category,previousCategory,previousStatus,confirmed}=req.body ?? {};
    const reason=text(req.body?.reason,500,true);
    if (confirmed!==true || !documentCategories.includes(category) || category===previousCategory) {
        fail(400,"Confirm the new category after previewing the document.");
    }

    const corrected=await transaction(async(client)=>{
        const member=await lockMember(client,owner);
        const {rows:[document]}=await client.query(
            `SELECT document_type,status FROM member_kyc_documents
             WHERE id=$1 AND user_id=$2 FOR UPDATE`,[id,owner]);
        if (!document) fail(404,"Document not found");
        if (member.status==="VERIFIED") fail(409,"Category correction is unavailable for verified Members.");
        if (document.document_type!==previousCategory || document.status!==previousStatus) {
            fail(409,"This document changed. Refresh and preview it again.");
        }
        const {rows:[preview]}=await client.query(
            `SELECT EXISTS(
                SELECT 1 FROM audit_logs
                WHERE entity_type='KYC' AND entity_id=$1 AND actor_id=$2
                  AND action='KYC_CATEGORY_PREVIEWED' AND created_at>=now()-interval '15 minutes'
                  AND id>coalesce((SELECT max(id) FROM audit_logs WHERE entity_type='KYC'
                    AND entity_id=$1 AND action='KYC_CATEGORY_CORRECTED'),0)
             ) AS ready`,[id,actor(req)]);
        if (!preview.ready) fail(409,"Preview the document before correcting its category.");
        const {rows:[saved]}=await client.query(
            `UPDATE member_kyc_documents SET document_type=$3,status='PENDING',
                review_reason=NULL,reviewed_by=NULL,reviewed_at=NULL
             WHERE id=$1 AND user_id=$2 RETURNING id,user_id,document_type,status`,[id,owner,category]);
        await audit(client,req,"KYC_CATEGORY_CORRECTED","KYC",id,{
            reason,document_type:category,previous_category:previousCategory,previous_status:previousStatus
        });
        return saved;
    });
    res.json(corrected);
}));

router.get("/users/:id/disposition",route(async(req,res)=>{
    const member=await transaction(client=>dispositionPreview(client,uuid(req.params.id)));
    if (!member) fail(404,"Member not found");
    res.set("Cache-Control","no-store").json(member);
}));

router.post("/users/:id/disposition",route(async(req,res)=>{
    const id=uuid(req.params.id);
    const reason=text(req.body?.reason,500,true);
    const result=await transaction(async(client)=>{
        const member=await dispositionPreview(client,id,true);
        if (!member) fail(404,"Member not found");
        if (req.body?.confirmation!==member.membership_number) fail(400,"Enter the exact membership number to confirm.");
        if (req.body?.expectedAction!==member.action || member.archived) fail(409,"Deletion eligibility changed. Review the Member again.");
        return applyDisposition(client,member,reason,actor(req));
    });
    res.json(result);
}));

router.get("/rejected-disposition",route(async(req,res)=>{
    const {rows}=await pool.query(`SELECT u.id,u.full_name,p.membership_number,v.updated_at::text AS revision FROM users u
      JOIN member_profiles p ON p.user_id=u.id JOIN member_verifications v ON v.user_id=u.id
      WHERE u.role_code='MEMBER' AND NOT u.active AND v.status='REJECTED' AND ${activeDirectoryMember}
      ORDER BY p.membership_number`);
    const {rows:history}=await pool.query(
        `SELECT a.id,a.action,a.created_at,a.metadata->>'membershipNumber' AS membership_number,
                a.metadata->>'reason' AS reason,u.full_name AS administrator
         FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
         WHERE a.entity_type='USER' AND a.action IN ('MEMBER_DELETED','MEMBER_ARCHIVED')
           AND a.metadata->>'previousStatus'='REJECTED' ORDER BY a.id DESC LIMIT 25`);
    res.set("Cache-Control","no-store").json({members:rows,history});
}));

router.post("/rejected-disposition",route(async(req,res)=>{
    const reason=text(req.body?.reason,500,true);
    const selection=req.body?.selection;
    if (req.body?.confirmation!=="DELETE REJECTED" || !Array.isArray(selection) || !selection.length) {
        fail(400,"Select rejected Members and enter DELETE REJECTED.");
    }
    const revisions=new Map(selection.map(row=>[uuid(row?.id),text(row?.revision,100,true)]));
    const results=await transaction(async(client)=>{
        const outcomes=[];
        for (const id of [...revisions.keys()].sort()) {
            const member=await dispositionPreview(client,id,true);
            if (!member || member.status!=="REJECTED" || member.active || member.archived || member.revision!==revisions.get(id)) {
                outcomes.push({id,outcome:"BLOCKED",reason:"Member is no longer an eligible rejected registration"});
                continue;
            }
            outcomes.push(await applyDisposition(client,member,reason,actor(req)));
        }
        return outcomes;
    });
    res.json({results});
}));

export default router;
