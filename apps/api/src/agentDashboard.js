import {withdrawalGateway,maskBankHistory} from './withdrawalGateway.js';
import { collectionSummarySql } from "./agentCollectionSummary.js";
import { validBirthDate } from "./cardProfileFields.js";
import { queueApprovedIdentityCard } from "./identityCards.js";
import express from "express";
import crypto from "node:crypto";
import { db as pool } from "./db.js";
import { authenticate, protectedAuthentication } from "./auth.js";
import { submitAgentCollection } from "./financial.js";

const router = express.Router();
router.use((req,res,next)=>{if(req.method==='GET'&&/^\/(wallet|withdrawal|admin\/withdrawal|sub-agents\/withdrawal)/.test(req.path)&&!req.path.endsWith('/bank-details')){const send=res.json.bind(res);res.json=value=>send(maskBankHistory(value))}next()});
router.get('/withdrawal/:id/bank-details',authenticate,(req,res,next)=>{req.params.gatewayOperation='bank-details';return withdrawalGateway(req,res,next)});
for(const op of ['return-correction','correct'])router.post('/withdrawal/:id/'+op,authenticate,(req,res,next)=>{req.params.gatewayOperation=op;return withdrawalGateway(req,res,next)});

// Canonical protected withdrawal writes supersede legacy handlers.
router.post('/withdrawal',authenticate,(req,res,next)=>{req.params.gatewayOperation='submit';return withdrawalGateway(req,res,next)});
for(const [path,op] of [['admin-review','admin-review'],['parent-review','parent-review'],['parent-final-approval','parent-final-approval'],['manual-payment','pay']])router.post('/withdrawal/:id/'+path,authenticate,(req,res,next)=>{req.params.gatewayOperation=op;return withdrawalGateway(req,res,next)});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function route(handler) {
    return async (req, res, next) => {
        try {
            await handler(req, res);
        } catch (error) {
            if (error.code === "23505") {
                return res.status(409).json({ message: "A matching record already exists" });
            }
            if (error.code === "23503") {
                return res.status(409).json({ message: "A referenced record is unavailable" });
            }
            if (error.code === "23514" || error.code === "22P02" || error.code === "22003") {
                return res.status(400).json({ message: "Invalid record" });
            }
            if (error.status) return res.status(error.status).json({ message: error.message });
            next(error);
        }
    };
}

async function requireAgentOrSubAgent(req, res, next) {
    if (!["AGENT", "SUB_AGENT"].includes(req.user.role_code)) {
        return res.status(403).json({ message: "Agent or Sub-Agent role required" });
    }
    next();
}

async function getAgentProfile(req, targetUserId = null) {
    const userId = targetUserId || req.user.id;
    const result = await pool.query(`
        SELECT 
            u.id, u.full_name, u.email, u.role_code, u.active, u.created_at,
            ap.agent_number, ap.phone, ap.address, ap.area_id, ap.level_id, ap.parent_agent_id,
            ap.first_month_end, ap.sub_agent_member_count_first_month, ap.total_sub_agent_member_count,
            al.code AS agent_level_code, al.name AS agent_level_name,
            a.name AS area_name, a.area_type, a.parent_id AS area_parent_id
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        LEFT JOIN agent_levels al ON al.id = ap.level_id
        LEFT JOIN areas a ON a.id = ap.area_id
        WHERE u.id = $1 AND u.role_code IN ('AGENT', 'SUB_AGENT')
    `, [userId]);
    return result.rows[0];
}

async function getAgentBankDetails(agentUserId) {
    const result = await pool.query(`
        SELECT bank_name, branch, account_holder, account_number, ifsc_code
        FROM agent_bank_details
        WHERE agent_user_id = $1
    `, [agentUserId]);
    return result.rows[0] || null;
}

// ============ AGENT DASHBOARD OVERVIEW ============

router.get("/overview", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const result = await pool.query(`
        SELECT s.*, row_to_json(t) AS collection_summary, n.direct_count, n.indirect_count
        FROM agent_dashboard_summary s
        CROSS JOIN (
          SELECT count(DISTINCT m.user_id) FILTER (WHERE ap.user_id=$1) AS direct_count,
                 count(DISTINCT m.user_id) FILTER (WHERE ap.user_id<>$1 AND ap.parent_agent_id=$1) AS indirect_count
          FROM member_profiles m
          JOIN agent_profiles ap ON ap.user_id=coalesce(m.registered_via_sub_agent_id,m.registered_via_agent_id)
          WHERE (ap.user_id=$1 OR ap.parent_agent_id=$1)
            AND (m.registered_via_sub_agent_id IS NULL OR m.registered_via_agent_id IS NULL
              OR m.registered_via_agent_id IN (ap.user_id,ap.parent_agent_id))
        ) n
        CROSS JOIN (${collectionSummarySql}) t WHERE s.agent_id = $1
    `, [req.user.id]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Agent dashboard data not found" });
    }
    
    const data = result.rows[0];
    
    // Format response with configuration-required flags for unresolved rules
    res.json({
        agent: {
            id: data.agent_id,
            name: data.agent_name,
            email: data.agent_email,
            agentNumber: data.agent_number,
            joiningDate: data.joining_date,
            accountActive: data.account_active,
            agentLevel: data.agent_level_name,
            area: data.area_name
        },
        summary: {
            totalTeam: Number(data.direct_count) + Number(data.indirect_count),
            fixedTeam: data.fixed_team,
            regularTeam: data.regular_team,
            totalSubAgents: data.total_sub_agents,
            activeSubAgents: data.active_sub_agents,
            directMembers: data.direct_count,
            indirectMembers: data.indirect_count
        },
        collectionSummary: data.collection_summary,
        fund: {
            totalFund: data.total_fund,
            totalCollection: data.total_collection,
            pendingCollection: data.pending_collection,
            approvedCollection: data.approved_collection,
            rejectedCollection: data.rejected_collection
        },
        donations: {
            totalDeathDonation: data.total_death_donation,
            totalKanyaDonation: data.total_kanya_donation
        },
        incentiveWallet: {
            lifetimeEarnings: data.total_incentive_earned,
            directMemberIncentives: data.direct_member_incentives,
            networkIncentives: data.network_incentives,
            pendingBalance: data.pending_incentive_balance,
            approvedBalance: data.approved_incentive_balance,
            availableBalance: data.available_incentive_balance,
            reservedWithdrawalAmount: data.reserved_withdrawal_amount,
            totalWithdrawn: data.total_withdrawn,
            // Registration incentive breakdown
            registrationDirectMemberEarnings: data.registration_direct_member_earnings,
            registrationNetworkEarnings: data.registration_network_earnings,
            registrationSubAgentRegistrationEarnings: data.registration_sub_agent_registration_earnings,
            // Collection incentive breakdown
            collectionDirectAgentEarnings: data.collection_direct_agent_earnings,
            collectionSubAgentEarnings: data.collection_sub_agent_earnings,
            collectionParentAgentEarnings: data.collection_parent_agent_earnings
        },
        parentAgentNetworkIncentive: data.parent_agent_network_incentive,
        pendingIncentiveApprovalRequests: data.pending_incentive_approval_requests,
        configurationRequired: {
            incentiveRules: true,
            firstMonthBoundary: true,
            threshold20thMember: true,
            eligibleMonetaryBase: true,
            subsequentDonationsTreatment: true
        }
    });
}));

// ============ AGENT PROFILE ============

router.get("/profile", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const agent = await getAgentProfile(req);
    if (!agent) return res.status(404).json({ message: "Agent profile not found" });
    
    const bankDetails = await getAgentBankDetails(req.user.id);
    
    // Get KYC documents
    const kycResult = await pool.query(`
        SELECT document_type, status, original_name, mime_type, reviewed_at, review_reason
        FROM member_kyc_documents
        WHERE user_id = $1
    `, [req.user.id]);
    
    // Get parent agent info (read-only, no KYC/bank/wallet)
    let parentAgent = null;
    if (agent.parent_agent_id) {
        const parentResult = await pool.query(`
            SELECT u.full_name, ap.agent_number, a.name AS area_name, a.area_type, ap.phone
            FROM users u
            JOIN agent_profiles ap ON ap.user_id = u.id
            LEFT JOIN areas a ON a.id = ap.area_id
            WHERE u.id = $1 AND u.role_code IN ('AGENT','SUB_AGENT') AND u.active = true
        `, [agent.parent_agent_id]);
        if (parentResult.rowCount) {
            const p = parentResult.rows[0];
            parentAgent = {
                name: p.full_name,
                registrationId: p.agent_number,
                area: p.area_name,
                areaType: p.area_type,
                phone: p.phone,
                relationshipStatus: "ACTIVE"
            };
        } else {
            parentAgent = { relationshipStatus: "MISSING" };
        }
    }
    
    res.json({
        accountDetails: {
            agentId: agent.id,
            agentNumber: agent.agent_number,
            agentLevel: agent.agent_level_name,
            state: agent.area_type === 'STATE' ? agent.area_name : null,
            district: agent.area_type === 'DISTRICT' ? agent.area_name : (agent.area_parent_id ? '(parent lookup needed)' : null),
            block: agent.area_type === 'BLOCK' ? agent.area_name : null,
            village: agent.area_type === 'VILLAGE' ? agent.area_name : null,
            joiningDate: agent.created_at,
            accountStatus: agent.active ? 'ACTIVE' : 'INACTIVE'
        },
        basicDetails: {
            name: agent.full_name,
            phone: agent.phone,
            email: agent.email,
            fatherName: null, // Not in schema - would need separate table
            motherName: null,
            gender: null,
            category: null,
            religion: null,
            nationality: 'Indian',
            address: agent.address,
            aadhaarNumber: null, // Masked - from KYC
            panNumber: null // Masked - from KYC
        },
        bankDetails: bankDetails ? {
            bankName: bankDetails.bank_name,
            branch: bankDetails.branch,
            accountHolder: bankDetails.account_holder,
            accountNumber: bankDetails.account_number ? '****' + bankDetails.account_number.slice(-4) : null,
            ifscCode: bankDetails.ifsc_code
        } : null,
        kycDocuments: kycResult.rows.map(doc => ({
            documentType: doc.document_type,
            status: doc.status,
            originalName: doc.original_name,
            mimeType: doc.mime_type,
            reviewedAt: doc.reviewed_at,
            reviewReason: doc.review_reason
        })),
        parentAgent
    });
}));

// Update agent profile (basic details only - no KYC/bank editing)
router.patch("/profile", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const body = req.body || {};
    const allowedFields = ['phone', 'address'];
    const updates = [];
    const values = [req.user.id];
    
    for (const field of allowedFields) {
        if (Object.hasOwn(body, field)) {
            values.push(text(body[field], field === 'phone' ? 20 : 500));
            updates.push(`${field}=$${values.length}`);
        }
    }
    
    if (!updates.length) {
        return res.status(400).json({ message: "No editable fields supplied" });
    }
    
    values.push(new Date().toISOString());
    updates.push(`updated_at=$${values.length}`);
    
    const result = await pool.query(`
        UPDATE agent_profiles SET ${updates.join(",")} WHERE user_id=$1 RETURNING *
    `, values);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Agent profile not found" });
    }
    
    res.json(result.rows[0]);
}));

// ============ MY TEAM ============

router.get("/team", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const search = text(req.query.q, 100) || "";
    const type = req.query.type || "all"; // all, fixed, regular
    
    let query = `
        SELECT 
            mp.user_id AS member_id,
            u.full_name AS member_name,
            u.email AS member_email,
            mp.membership_number,
            mp.phone,
            mp.created_at AS registration_date,
            mv.status AS kyc_status,
            CASE 
                WHEN mp.registered_via_agent_id = $1 THEN 'DIRECT'
                ELSE 'INDIRECT'
            END AS member_type,
            ra.full_name AS registering_agent_name,
            mp.registered_via_sub_agent_id,
            sa.full_name AS registering_sub_agent_name
        FROM member_profiles mp
        JOIN users u ON u.id = mp.user_id
        LEFT JOIN member_verifications mv ON mv.user_id = mp.user_id
        LEFT JOIN users ra ON ra.id = mp.registered_via_agent_id
        LEFT JOIN users sa ON sa.id = mp.registered_via_sub_agent_id
        WHERE (mp.registered_via_agent_id = $1 OR mp.registered_via_sub_agent_id IN (
            SELECT user_id FROM agent_profiles WHERE parent_agent_id = $1
        ))
    `;
    
    const params = [req.user.id];
    let paramIndex = 2;
    
    if (type === "fixed") {
        query += ` AND mp.registered_via_agent_id = $1`;
    } else if (type === "regular") {
        query += ` AND mp.registered_via_agent_id != $1`;
    }
    
    if (search) {
        query += ` AND (u.full_name ILIKE $${paramIndex} OR mp.membership_number ILIKE $${paramIndex} OR mp.phone ILIKE $${paramIndex})`;
        params.push(`%${search}%`);
        paramIndex++;
    }
    
    query += ` ORDER BY mp.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);
    
    const result = await pool.query(query, params);
    
    // Get total count
    let countQuery = `
        SELECT COUNT(*) FROM member_profiles mp
        WHERE (mp.registered_via_agent_id = $1 OR mp.registered_via_sub_agent_id IN (
            SELECT user_id FROM agent_profiles WHERE parent_agent_id = $1
        ))
    `;
    const countParams = [req.user.id];
    
    if (type === "fixed") {
        countQuery += ` AND mp.registered_via_agent_id = $1`;
    } else if (type === "regular") {
        countQuery += ` AND mp.registered_via_agent_id != $1`;
    }
    
    if (search) {
        countQuery += ` AND EXISTS (
            SELECT 1 FROM users u WHERE u.id = mp.user_id 
            AND (u.full_name ILIKE $2 OR mp.membership_number ILIKE $2 OR mp.phone ILIKE $2)
        )`;
        countParams.push(`%${search}%`);
    }
    
    const countResult = await pool.query(countQuery, countParams);
    
    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

router.get("/team/summary", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const result = await pool.query(`
        SELECT 
            COUNT(*) FILTER (WHERE mp.registered_via_agent_id = $1) AS direct_count,
            COUNT(*) FILTER (WHERE mp.registered_via_agent_id != $1 AND mp.registered_via_sub_agent_id IN (
                SELECT user_id FROM agent_profiles WHERE parent_agent_id = $1
            )) AS indirect_count,
            COUNT(*) AS total_count
        FROM member_profiles mp
        WHERE mp.registered_via_agent_id = $1 
           OR mp.registered_via_sub_agent_id IN (
               SELECT user_id FROM agent_profiles WHERE parent_agent_id = $1
           )
    `, [req.user.id]);
    
    res.json({
        totalTeam: parseInt(result.rows[0].total_count),
        fixedTeam: parseInt(result.rows[0].direct_count),
        regularTeam: parseInt(result.rows[0].indirect_count)
    });
}));

// Add Member (Agent registers a new member)
router.post("/team/members", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const body = req.body || {};
    
    // Validate required fields
    const fullName = text(body.full_name, 150, true);
    const email = text(body.email, 254, true);
    const password = body.password; // Temporary password for member
    const phone = text(body.phone, 20);
    if (!validBirthDate(body.date_of_birth)) return res.status(400).json({message:"Provide a genuine date of birth"});
    const dateOfBirth = body.date_of_birth;
    const address = text(body.address, 500);
    const district = text(body.district, 100);
    const state = text(body.state, 100);
    const postalCode = text(body.postal_code, 20);
    
    if (!password || password.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
    }
    
    // Check if email already exists
    const existing = await pool.query("SELECT id FROM users WHERE LOWER(email) = LOWER($1)", [email]);
    if (existing.rowCount) {
        return res.status(409).json({ message: "Email already registered" });
    }
    
    // Hash password
    const bcrypt = await import("bcryptjs");
    const passwordHash = await bcrypt.hash(password, 12);
    
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        
        // Create user
        const userResult = await client.query(`
            INSERT INTO users (full_name, email, password_hash, role_code, active)
            VALUES ($1, $2, $3, 'MEMBER', TRUE)
            RETURNING id
        `, [fullName, email, passwordHash]);
        
        const memberId = userResult.rows[0].id;
        
        // Create member profile
        await client.query(`
            INSERT INTO member_profiles (user_id, phone, date_of_birth, address, district, state, postal_code, registered_via_agent_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `, [memberId, phone, dateOfBirth, address, district, state, postalCode, req.user.id]);
        
        // Create member verification
        await client.query(`
            INSERT INTO member_verifications (user_id, status) VALUES ($1, 'UNVERIFIED')
        `, [memberId]);
        
        await client.query("COMMIT");
        
        res.status(201).json({
            memberId,
            message: "Member registered successfully. Incentive calculation queued."
        });
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}));

// ============ MY MEMBERS ============

router.get("/members", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const search = text(req.query.q, 100) || "";
    const type = req.query.type || "all"; // all, direct, indirect
    const kycStatus = req.query.kyc_status;
    
    // Accept both self-registration and a dual link to this sub-agent's actual parent.
    const direct = req.user.role_code === "SUB_AGENT"
        ? "(registered_via_agent_id = $1 OR (registered_via_sub_agent_id = $1 AND registered_via_agent_id = (SELECT parent_agent_id FROM agent_profiles WHERE user_id = $1)))"
        : "registered_via_agent_id = $1";
    const params = [req.user.id];
    let scope = type === "direct" ? direct : type === "indirect"
        ? "(registered_via_agent_id != $1 AND parent_agent_id = $1)"
        : "(" + direct + " OR parent_agent_id = $1)";
    if (search) {
        params.push("%" + search + "%");
        scope += " AND (member_name ILIKE $2 OR membership_number ILIKE $2 OR phone ILIKE $2 OR member_email ILIKE $2)";
    }
    if (kycStatus) {
        params.push(kycStatus.toUpperCase());
        scope += " AND kyc_status = $" + params.length;
    }
    params.push(req.sessionId);
    const from = " FROM ghhf_auth.agent_directory($1,$" + params.length + ") WHERE " + scope;
    const result = await pool.query("SELECT *" + from +
        " ORDER BY registration_date DESC LIMIT $" + (params.length + 1) + " OFFSET $" + (params.length + 2),
        [...params, pageSize, (page - 1) * pageSize]);
    const countResult = await pool.query("SELECT COUNT(*)" + from, params);

    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

router.get("/members/:id", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const memberId = uuid(req.params.id);
    
    // Verify member belongs to this agent's network
    const verify = await pool.query(`
        SELECT 1 FROM member_profiles mp
        LEFT JOIN agent_profiles ap ON ap.user_id = mp.registered_via_agent_id
        WHERE mp.user_id = $1 
        AND (mp.registered_via_agent_id = $2 OR ap.parent_agent_id = $2)
    `, [memberId, req.user.id]);
    
    if (!verify.rowCount) {
        return res.status(403).json({ message: "Member not in your network" });
    }
    
    // Get full member profile
    const result = await pool.query(`
        SELECT * FROM ghhf_auth.agent_directory($2,$3) WHERE member_id = $1
    `, [memberId, req.user.id, req.sessionId]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Member not found" });
    }
    
    const member = result.rows[0];
    
    // Get collection history
    const collections = await pool.query(`
        SELECT c.id, c.reference, c.amount, c.currency, c.category, c.payment_method,
               c.payment_reference, c.collected_at, c.status, c.review_reason,
               r.receipt_number
        FROM financial_collections c
        LEFT JOIN financial_receipts r ON r.transaction_id = (
            SELECT t.id FROM financial_transactions t WHERE t.collection_id = c.id ORDER BY t.created_at DESC LIMIT 1
        )
        WHERE c.payer_id = $1 AND c.status <> 'CANCELLED'
        ORDER BY c.collected_at DESC
    `, [memberId]);
    
    // Get donation history
    const donations = await pool.query(`
        SELECT d.id, d.reference, d.amount, d.currency, d.purpose, d.payment_method,
               d.payment_reference, d.donated_at, d.status, d.review_reason
        FROM financial_donations d
        WHERE d.donor_user_id = $1 AND d.status <> 'CANCELLED'
        ORDER BY d.donated_at DESC
    `, [memberId]);
    
    // Get incentive contribution
    const incentives = await pool.query(`
        SELECT il.id, il.entry_type, il.amount, il.currency, il.status, il.created_at,
               il.description, il.calculation_basis
        FROM incentive_ledger il
        WHERE il.related_member_id = $1
        ORDER BY il.created_at DESC
    `, [memberId]);
    
    // Get KYC documents
    const kyc = await pool.query(`
        SELECT document_type, status, original_name, mime_type, reviewed_at, review_reason
        FROM member_kyc_documents
        WHERE user_id = $1
    `, [memberId]);
    
    res.json({
        member,
        collections: collections.rows,
        donations: donations.rows,
        incentives: incentives.rows,
        kycDocuments: kyc.rows
    });
}));

// ============ MY SUB-AGENTS ============

router.get("/sub-agents", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can view Sub-Agents" });
    }
    
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const search = text(req.query.q, 100) || "";
    const status = req.query.status; // all, active, inactive
    
    let query = `SELECT * FROM agent_sub_agent_directory WHERE parent_agent_id = $1`;
    const params = [req.user.id];
    let paramIndex = 2;
    
    if (search) {
        query += ` AND (sub_agent_name ILIKE $${paramIndex} OR agent_number ILIKE $${paramIndex} OR email ILIKE $${paramIndex})`;
        params.push(`%${search}%`);
        paramIndex++;
    }
    
    if (status === "active") {
        query += ` AND sub_agent_active = TRUE`;
    } else if (status === "inactive") {
        query += ` AND sub_agent_active = FALSE`;
    }
    
    query += ` ORDER BY joining_date DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);
    
    const result = await pool.query(query, params);
    
    // Count
    let countQuery = `SELECT COUNT(*) FROM agent_sub_agent_directory WHERE parent_agent_id = $1`;
    const countParams = [req.user.id];
    let countParamIndex = 2;
    
    if (search) {
        countQuery += ` AND (sub_agent_name ILIKE $${countParamIndex} OR agent_number ILIKE $${countParamIndex} OR email ILIKE $${countParamIndex})`;
        countParams.push(`%${search}%`);
        countParamIndex++;
    }
    
    if (status === "active") {
        countQuery += ` AND sub_agent_active = TRUE`;
    } else if (status === "inactive") {
        countQuery += ` AND sub_agent_active = FALSE`;
    }
    
    const countResult = await pool.query(countQuery, countParams);
    
    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// Parent Agent views withdrawal requests from their Sub-Agents.
// Declared before /sub-agents/:id so the literal path is not shadowed by :id.
router.get("/sub-agents/withdrawal-requests", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can view Sub-Agent withdrawal requests" });
    }

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const status = req.query.status;

    let query = `
        SELECT
            wr.*, u.full_name as sub_agent_name, u.email as sub_agent_email,
            ap.agent_number as sub_agent_number
        FROM withdrawal_requests wr
        JOIN users u ON u.id = wr.sub_agent_id
        JOIN agent_profiles ap ON ap.user_id = wr.sub_agent_id
        WHERE wr.parent_agent_id = $1
    `;
    const params = [req.user.id];
    let paramIndex = 2;

    if (status) {
        query += ` AND wr.status = $${paramIndex}`;
        params.push(status.toUpperCase());
        paramIndex++;
    }

    query += ` ORDER BY wr.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);

    const result = await pool.query(query, params);

    let countQuery = `SELECT COUNT(*) FROM withdrawal_requests WHERE parent_agent_id = $1`;
    const countParams = [req.user.id];
    if (status) {
        countQuery += ` AND status = $2`;
        countParams.push(status.toUpperCase());
    }
    const countResult = await pool.query(countQuery, countParams);

    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

router.get("/sub-agents/:id", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can view Sub-Agent details" });
    }
    
    const subAgentId = uuid(req.params.id);
    
    // Verify sub-agent belongs to this agent
    const verify = await pool.query(`
        SELECT 1 FROM agent_profiles WHERE user_id = $1 AND parent_agent_id = $2
    `, [subAgentId, req.user.id]);
    
    if (!verify.rowCount) {
        return res.status(403).json({ message: "Sub-Agent not in your network" });
    }
    
    const result = protectedAuthentication
        ? await pool.query('SELECT * FROM ghhf_workspace.agent_sub_agent_directory($1,$2,$3)',[req.user.id,req.sessionId,subAgentId])
        : await pool.query('SELECT * FROM agent_sub_agent_directory WHERE sub_agent_id=$1',[subAgentId]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Sub-Agent not found" });
    }
    
    const subAgent = result.rows[0];
    
    // Get incentive ledger for this sub-agent
    const incentives = await pool.query(`
        SELECT il.id, il.entry_type, il.amount, il.currency, il.status, il.created_at,
               il.description, il.calculation_basis, il.calculation_rules_version
        FROM incentive_ledger il
        WHERE il.wallet_user_id = $1
        ORDER BY il.created_at DESC
    `, [subAgentId]);
    
    // Get withdrawal requests
    const withdrawals = await pool.query(`
        SELECT wr.id, wr.requested_amount, wr.currency, wr.reason, wr.status, wr.bank_warning, wr.correction_required, wr.correction_reason,
               wr.created_at, wr.parent_agent_reviewed_at, wr.admin_reviewed_at,
               wr.parent_final_approved_at, wr.paid_at, wr.payment_reference
        FROM withdrawal_requests wr
        WHERE wr.sub_agent_id = $1
        ORDER BY wr.created_at DESC
    `, [subAgentId]);
    
    // Get registered members
    const members = await pool.query(`
        SELECT mp.user_id, u.full_name, mp.membership_number, mp.created_at
        FROM member_profiles mp
        JOIN users u ON u.id = mp.user_id
        WHERE mp.registered_via_sub_agent_id = $1
        ORDER BY mp.created_at DESC
    `, [subAgentId]);
    
    res.json({
        subAgent,
        incentives: incentives.rows,
        withdrawals: withdrawals.rows,
        members: members.rows
    });
}));

// Add Sub-Agent (Agent registers a new sub-agent)
router.post("/sub-agents", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can register Sub-Agents" });
    }
    
    const body = req.body || {};
    if (!validBirthDate(body.date_of_birth)) return res.status(400).json({message:"Provide a genuine date of birth"});
    
    const fullName = text(body.full_name, 150, true);
    const email = text(body.email, 254, true);
    const password = body.password;
    const phone = text(body.phone, 20);
    const address = text(body.address, 500);
    const areaId = uuid(body.area_id, false);
    const levelId = uuid(body.level_id, false);
    
    if (!password || password.length < 8) {
        return res.status(400).json({ message: "Password must be at least 8 characters" });
    }
    
    const existing = await pool.query("SELECT id FROM users WHERE LOWER(email) = LOWER($1)", [email]);
    if (existing.rowCount) {
        return res.status(409).json({ message: "Email already registered" });
    }
    
    const bcrypt = await import("bcryptjs");
    const passwordHash = await bcrypt.hash(password, 12);
    
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        
        const userResult = await client.query(`
            INSERT INTO users (full_name, email, password_hash, role_code, active,date_of_birth)
            VALUES ($1, $2, $3, 'SUB_AGENT', TRUE,$4::date)
            RETURNING id
        `, [fullName, email, passwordHash,body.date_of_birth]);
        
        const subAgentId = userResult.rows[0].id;
        
        await client.query(`
            INSERT INTO agent_profiles (user_id, phone, address, area_id, level_id, parent_agent_id)
            VALUES ($1, $2, $3, $4, $5, $6)
        `, [subAgentId, phone, address, areaId, levelId, req.user.id]);
        
        await client.query("COMMIT");
        
        queueApprovedIdentityCard(subAgentId,req.user.id);
        res.status(201).json({
            subAgentId,
            message: "Sub-Agent registered successfully. Incentive calculation queued."
        });
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}));

// ============ SUB-AGENT INCENTIVE REPORT ============

router.get("/sub-agents/:id/incentive-report", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can view Sub-Agent incentive reports" });
    }
    
    const subAgentId = uuid(req.params.id);
    
    const verify = await pool.query(`
        SELECT 1 FROM agent_profiles WHERE user_id = $1 AND parent_agent_id = $2
    `, [subAgentId, req.user.id]);
    
    if (!verify.rowCount) {
        return res.status(403).json({ message: "Sub-Agent not in your network" });
    }
    
    // Get detailed incentive breakdown with separated registration/collection
    const result = await pool.query(`
        SELECT 
            il.entry_type,
            COUNT(*) as count,
            SUM(il.amount) as total_amount,
            il.currency,
            il.status
        FROM incentive_ledger il
        WHERE il.wallet_user_id = $1
        GROUP BY il.entry_type, il.currency, il.status
        ORDER BY il.entry_type, il.status
    `, [subAgentId]);
    
    // Get separated registration incentive summary
    const registrationSummary = await pool.query(`
        SELECT 
            'REGISTRATION' as category,
            il.entry_type,
            COUNT(*) as count,
            SUM(il.amount) as total_amount,
            il.currency,
            il.status
        FROM incentive_ledger il
        WHERE il.wallet_user_id = $1
        AND il.entry_type IN (
            'DIRECT_MEMBER_REGISTRATION',
            'SUB_AGENT_MEMBER_REGISTRATION',
            'PARENT_AGENT_NETWORK_REGISTRATION',
            'SUB_AGENT_REGISTRATION'
        )
        GROUP BY il.entry_type, il.currency, il.status
        ORDER BY il.entry_type, il.status
    `, [subAgentId]);
    
    // Get separated collection incentive summary
    const collectionSummary = await pool.query(`
        SELECT 
            'COLLECTION' as category,
            il.entry_type,
            COUNT(*) as count,
            SUM(il.amount) as total_amount,
            il.currency,
            il.status
        FROM incentive_ledger il
        WHERE il.wallet_user_id = $1
        AND il.entry_type IN (
            'DIRECT_AGENT_COLLECTION',
            'SUB_AGENT_COLLECTION',
            'PARENT_AGENT_NETWORK_COLLECTION'
        )
        GROUP BY il.entry_type, il.currency, il.status
        ORDER BY il.entry_type, il.status
    `, [subAgentId]);
    
    // Get monthly breakdown
    const monthly = await pool.query(`
        SELECT 
            DATE_TRUNC('month', il.created_at) as month,
            il.entry_type,
            SUM(il.amount) as total_amount,
            COUNT(*) as count
        FROM incentive_ledger il
        WHERE il.wallet_user_id = $1 AND il.status = 'APPROVED'
        GROUP BY DATE_TRUNC('month', il.created_at), il.entry_type
        ORDER BY month DESC, il.entry_type
    `, [subAgentId]);
    
    // Get member registration incentives detail
    const memberIncentives = await pool.query(`
        SELECT 
            il.id,
            il.amount,
            il.status,
            il.created_at,
            il.calculation_basis,
            u.full_name as member_name,
            mp.membership_number
        FROM incentive_ledger il
        JOIN users u ON u.id = il.related_member_id
        JOIN member_profiles mp ON mp.user_id = u.id
        WHERE il.wallet_user_id = $1 
        AND il.entry_type IN ('SUB_AGENT_MEMBER_REGISTRATION', 'DIRECT_MEMBER_REGISTRATION')
        ORDER BY il.created_at DESC
    `, [subAgentId]);
    
    // Get collection incentives detail
    const collectionIncentives = await pool.query(`
        SELECT 
            il.id,
            il.amount,
            il.status,
            il.created_at,
            il.calculation_basis,
            u.full_name as member_name,
            mp.membership_number,
            fc.category as collection_category
        FROM incentive_ledger il
        JOIN users u ON u.id = il.related_member_id
        JOIN member_profiles mp ON mp.user_id = u.id
        LEFT JOIN financial_collections fc ON fc.id = il.source_entity_id
        WHERE il.wallet_user_id = $1 
        AND il.entry_type IN ('DIRECT_AGENT_COLLECTION', 'SUB_AGENT_COLLECTION', 'PARENT_AGENT_NETWORK_COLLECTION')
        ORDER BY il.created_at DESC
    `, [subAgentId]);
    
    // Get wallet breakdown
    const walletBreakdown = await pool.query(`
        SELECT 
            iw.lifetime_earnings,
            iw.direct_member_earnings,
            iw.network_earnings,
            iw.pending_balance,
            iw.approved_balance,
            iw.available_balance,
            iw.reserved_withdrawal_amount,
            iw.total_withdrawn,
            -- Registration
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type IN ('DIRECT_MEMBER_REGISTRATION','SUB_AGENT_MEMBER_REGISTRATION') AND il.status = 'APPROVED'), 0) AS registration_direct_member_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'PARENT_AGENT_NETWORK_REGISTRATION' AND il.status = 'APPROVED'), 0) AS registration_network_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_REGISTRATION' AND il.source_entity_type = 'SUB_AGENT' AND il.wallet_user_id = iw.user_id AND il.status = 'APPROVED'), 0) AS registration_sub_agent_registration_earnings,
            -- Collection
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'DIRECT_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_direct_agent_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_sub_agent_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'PARENT_AGENT_NETWORK_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_parent_agent_earnings
        FROM incentive_wallets iw
        LEFT JOIN incentive_ledger il ON il.wallet_user_id = iw.user_id
        WHERE iw.user_id = $1
        GROUP BY iw.user_id
    `, [subAgentId]);
    
    res.json({
        summary: result.rows,
        registrationSummary: registrationSummary.rows,
        collectionSummary: collectionSummary.rows,
        monthly: monthly.rows,
        memberIncentives: memberIncentives.rows,
        collectionIncentives: collectionIncentives.rows,
        walletBreakdown: walletBreakdown.rows[0] || {}
    });
}));

// ============ INCENTIVE APPROVAL REQUESTS ============

router.get("/incentive-approval-requests", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const status = req.query.status;
    
    let query = `
        SELECT 
            il.id, il.entry_type, il.amount, il.currency, il.status, il.created_at,
            il.description, il.calculation_basis, il.calculation_rules_version,
            u.full_name as source_name,
            mp.membership_number
        FROM incentive_ledger il
        LEFT JOIN users u ON u.id = COALESCE(il.related_member_id, il.related_sub_agent_id)
        LEFT JOIN member_profiles mp ON mp.user_id = il.related_member_id
        WHERE il.wallet_user_id = $1
    `;
    const params = [req.user.id];
    let paramIndex = 2;
    
    if (status) {
        query += ` AND il.status = $${paramIndex}`;
        params.push(status.toUpperCase());
        paramIndex++;
    }
    
    query += ` ORDER BY il.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);
    
    const result = await pool.query(query, params);
    
    // Count
    let countQuery = `SELECT COUNT(*) FROM incentive_ledger WHERE wallet_user_id = $1`;
    const countParams = [req.user.id];
    if (status) {
        countQuery += ` AND status = $2`;
        countParams.push(status.toUpperCase());
    }
    const countResult = await pool.query(countQuery, countParams);
    
    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// ============ INCENTIVE WALLET ============

router.get("/wallet", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const walletResult = await pool.query(`
        SELECT 
            iw.*,
            coalesce(sum(il.amount) filter(where il.status='APPROVED' and il.calculation_rules_version=4 and il.calculation_basis->>'component'='sponsor'),0) sponsor_share,
            coalesce(sum(il.amount) filter(where il.status='APPROVED' and il.calculation_rules_version=4 and il.calculation_basis->>'component'='collector'),0) collector_share,
            coalesce(sum(il.amount) filter(where il.status='APPROVED' and il.calculation_rules_version=4 and il.calculation_basis->>'component'='combined'),0) combined_share,
            coalesce(sum(il.amount) filter(where il.status='APPROVED' and il.calculation_rules_version is distinct from 4 and il.entry_type in ('DIRECT_AGENT_COLLECTION','SUB_AGENT_COLLECTION')),0) legacy_share,
            -- Registration incentives
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type IN ('DIRECT_MEMBER_REGISTRATION','SUB_AGENT_MEMBER_REGISTRATION') AND il.status = 'APPROVED'), 0) AS registration_direct_member_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'PARENT_AGENT_NETWORK_REGISTRATION' AND il.status = 'APPROVED'), 0) AS registration_network_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_REGISTRATION' AND il.source_entity_type = 'SUB_AGENT' AND il.wallet_user_id = $1 AND il.status = 'APPROVED'), 0) AS registration_sub_agent_registration_earnings,
            -- Collection incentives
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'DIRECT_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_direct_agent_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'SUB_AGENT_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_sub_agent_earnings,
            COALESCE(SUM(il.amount) FILTER (WHERE il.entry_type = 'PARENT_AGENT_NETWORK_COLLECTION' AND il.status = 'APPROVED'), 0) AS collection_parent_agent_earnings
        FROM incentive_wallets iw
        LEFT JOIN incentive_ledger il ON il.wallet_user_id = iw.user_id
        WHERE iw.user_id = $1
        GROUP BY iw.user_id
    `, [req.user.id]);
    
    const storedWallet = walletResult.rows[0];
    
    // Get transaction history
    const transactions = await pool.query(`
        SELECT il.id, il.entry_type, il.source_entity_type, il.source_entity_id,
               il.amount, il.currency, il.status, il.created_at,
               il.description, il.calculation_basis, il.approved_at,
               u.full_name as related_name
        FROM incentive_ledger il
        LEFT JOIN users u ON u.id = COALESCE(il.related_member_id, il.related_sub_agent_id)
        WHERE il.wallet_user_id = $1
        ORDER BY il.created_at DESC
        LIMIT 100
    `, [req.user.id]);
    
    // Get withdrawal requests
    const withdrawals = await pool.query(`
        SELECT wr.id, wr.requested_amount, wr.currency, wr.reason, wr.status, wr.bank_warning, wr.correction_required, wr.correction_reason,
               wr.created_at, wr.parent_agent_reviewed_at, wr.admin_reviewed_at,
               wr.parent_final_approved_at, wr.paid_at, wr.payment_reference
        FROM withdrawal_requests wr
        WHERE wr.sub_agent_id = $1
        ORDER BY wr.created_at DESC
    `, [req.user.id]);
    
    // A read must never provision a wallet or mask orphaned financial activity.
    if (!storedWallet && (transactions.rowCount || withdrawals.rowCount)) {
        return res.status(409).json({message: "Wallet history requires reconciliation"});
    }
    const wallet = storedWallet ?? {
        lifetime_earnings: "0.00",
        direct_member_earnings: "0.00",
        network_earnings: "0.00",
        pending_balance: "0.00",
        approved_balance: "0.00",
        available_balance: "0.00",
        reserved_withdrawal_amount: "0.00",
        total_withdrawn: "0.00",
        registration_direct_member_earnings: "0.00",
        registration_network_earnings: "0.00",
        registration_sub_agent_registration_earnings: "0.00",
        collection_direct_agent_earnings: "0.00",
        collection_sub_agent_earnings: "0.00",
        collection_parent_agent_earnings: "0.00"
    };
    res.json({
        walletProvisioned: Boolean(storedWallet),
        wallet: {
            lifetimeEarnings: wallet.lifetime_earnings,
            sponsorShare: wallet.sponsor_share ?? '0.00',
            collectorShare: wallet.collector_share ?? '0.00',
            combinedShare: wallet.combined_share ?? '0.00',
            legacyShare: wallet.legacy_share ?? '0.00',
            directMemberEarnings: wallet.direct_member_earnings,
            networkEarnings: wallet.network_earnings,
            pendingBalance: wallet.pending_balance,
            approvedBalance: wallet.approved_balance,
            availableBalance: wallet.available_balance,
            reservedWithdrawalAmount: wallet.reserved_withdrawal_amount,
            totalWithdrawn: wallet.total_withdrawn,
            // Registration incentive breakdown
            registrationDirectMemberEarnings: wallet.registration_direct_member_earnings,
            registrationNetworkEarnings: wallet.registration_network_earnings,
            registrationSubAgentRegistrationEarnings: wallet.registration_sub_agent_registration_earnings,
            // Collection incentive breakdown
            collectionDirectAgentEarnings: wallet.collection_direct_agent_earnings,
            collectionSubAgentEarnings: wallet.collection_sub_agent_earnings,
            collectionParentAgentEarnings: wallet.collection_parent_agent_earnings
        },
        transactions: transactions.rows,
        withdrawals: withdrawals.rows
    });
}));

// Paginated wallet transaction history (ledger-derived, read-only)
router.get("/wallet/transactions", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || parseInt(req.query.limit) || 50));
    const status = req.query.status;

    let query = `
        SELECT il.id, il.entry_type, il.source_entity_type, il.source_entity_id,
               il.amount, il.currency, il.status, il.created_at, il.description,
               il.calculation_basis, il.approved_at,
               u.full_name AS related_name
        FROM incentive_ledger il
        LEFT JOIN users u ON u.id = COALESCE(il.related_member_id, il.related_sub_agent_id)
        WHERE il.wallet_user_id = $1
    `;
    const params = [req.user.id];
    let paramIndex = 2;
    if (status) {
        query += ` AND il.status = $${paramIndex}`;
        params.push(status.toUpperCase());
        paramIndex++;
    }
    query += ` ORDER BY il.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);

    const result = await pool.query(query, params);

    let countQuery = `SELECT COUNT(*) FROM incentive_ledger WHERE wallet_user_id = $1`;
    const countParams = [req.user.id];
    if (status) {
        countQuery += ` AND status = $2`;
        countParams.push(status.toUpperCase());
    }
    const countResult = await pool.query(countQuery, countParams);

    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// Withdrawal supporting documents uploaded by the authenticated Sub-Agent
// (real data only; documents are linked to the Sub-Agent's withdrawal requests).
router.get("/withdrawal-documents", authenticate, route(async (req, res) => {
    if (!["AGENT", "SUB_AGENT"].includes(req.user.role_code)) {
        return res.status(403).json({ message: "Agent or Sub-Agent role required" });
    }
    const result = await pool.query(`
        SELECT wd.id, wd.withdrawal_request_id, wd.document_type, wd.original_name,
               wd.mime_type, wd.file_size, wd.created_at
        FROM withdrawal_documents wd
        JOIN withdrawal_requests wr ON wr.id = wd.withdrawal_request_id
        WHERE wr.sub_agent_id = $1
        ORDER BY wd.created_at DESC
    `, [req.user.id]);
    res.json({ rows: result.rows, total: result.rowCount });
}));

// Reference data for the Add Sub-Agent form (areas + agent levels), read-only.
router.get("/areas", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const result = await pool.query(`
        SELECT id, code, name, area_type FROM areas WHERE active = TRUE ORDER BY name LIMIT 1000
    `);
    res.json({ rows: result.rows, total: result.rowCount });
}));

router.get("/levels", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const result = await pool.query(`
        SELECT id, code, name, rank FROM agent_levels WHERE active = TRUE ORDER BY rank LIMIT 1000
    `);
    res.json({ rows: result.rows, total: result.rowCount });
}));

// ============ WITHDRAWAL REQUESTS ============

// Sub-Agent or Agent submits withdrawal request.
// Sub-Agent: requires parent agent, routes to parent review.
// Agent (own wallet): no parent agent, routes directly to ADMIN review.
router.post("/withdrawal", authenticate, route(async (req, res) => {
    if (!["SUB_AGENT", "AGENT"].includes(req.user.role_code)) {
        return res.status(403).json({ message: "Only Agents or Sub-Agents can submit withdrawal requests" });
    }

    const isAgentOwnWallet = req.user.role_code === "AGENT";
    const body = req.body || {};

    const requestedAmount = body.requested_amount;
    const reason = text(body.reason, 1000, true);
    
    // Documents required only for Sub-Agent; Agent uses existing KYC/bank details on file
    let panCardDocumentId = null;
    let aadhaarCardDocumentId = null;
    let bankAccountDocumentId = null;
    if (!isAgentOwnWallet) {
        panCardDocumentId = uuid(body.pan_card_document_id, true);
        aadhaarCardDocumentId = uuid(body.aadhaar_card_document_id, true);
        bankAccountDocumentId = uuid(body.bank_account_document_id, true);
    } else {
        panCardDocumentId = uuid(body.pan_card_document_id, false);
        aadhaarCardDocumentId = uuid(body.aadhaar_card_document_id, false);
        bankAccountDocumentId = uuid(body.bank_account_document_id, false);
    }
    
    // Bank details: Sub-Agent provides them; Agent may have them on file
    let bankName = null, bankBranch = null, accountHolderName = null, accountNumber = null, ifscCode = null;
    if (!isAgentOwnWallet) {
        bankName = text(body.bank_name, 100, true);
        accountHolderName = text(body.account_holder_name, 150, true);
        accountNumber = text(body.account_number, 30, true);
        ifscCode = text(body.ifsc_code, 11, true);
        bankBranch = text(body.bank_branch, 100);
    } else {
        // Try to get bank details from agent_bank_details for Agent own-wallet
        const bankResult = await pool.query(`
            SELECT bank_name, branch, account_holder, account_number, ifsc_code
            FROM agent_bank_details WHERE agent_user_id = $1
        `, [req.user.id]);
        if (bankResult.rowCount) {
            const bd = bankResult.rows[0];
            bankName = bd.bank_name;
            bankBranch = bd.branch;
            accountHolderName = bd.account_holder;
            accountNumber = bd.account_number;
            ifscCode = bd.ifsc_code;
        }
        // Override with request body if provided
        bankName = text(body.bank_name, 100, false) || bankName;
        bankBranch = text(body.bank_branch, 100, false) || bankBranch;
        accountHolderName = text(body.account_holder_name, 150, false) || accountHolderName;
        accountNumber = text(body.account_number, 30, false) || accountNumber;
        ifscCode = text(body.ifsc_code, 11, false) || ifscCode;
    }

    if (typeof requestedAmount !== "number" || requestedAmount <= 0) {
        return res.status(400).json({ message: "Valid requested amount required" });
    }

    let parentAgentId = null;
    if (!isAgentOwnWallet) {
        // Get parent agent for Sub-Agent
        const parentResult = await pool.query(`
            SELECT parent_agent_id FROM agent_profiles WHERE user_id = $1
        `, [req.user.id]);

        if (!parentResult.rowCount || !parentResult.rows[0].parent_agent_id) {
            return res.status(400).json({ message: "No parent agent assigned" });
        }

        parentAgentId = parentResult.rows[0].parent_agent_id;
    }

    // Check available balance
    const walletResult = await pool.query(`
        SELECT available_balance FROM incentive_wallets WHERE user_id = $1
    `, [req.user.id]);

    if (!walletResult.rowCount || walletResult.rows[0].available_balance < requestedAmount) {
        return res.status(400).json({ message: "Insufficient available balance" });
    }

    // Verify documents exist and belong to the requester (Sub-Agent only)
    if (!isAgentOwnWallet) {
        const docsResult = await pool.query(`
            SELECT id FROM withdrawal_documents 
            WHERE id IN ($1, $2, $3) AND uploaded_by = $4
        `, [panCardDocumentId, aadhaarCardDocumentId, bankAccountDocumentId, req.user.id]);

        if (docsResult.rowCount < 3) {
            return res.status(400).json({ message: "Required documents not found or not owned by you" });
        }
    }

    const result = await pool.query(`
        INSERT INTO withdrawal_requests (
            sub_agent_id, parent_agent_id, requested_amount, currency, reason,
            pan_card_document_id, aadhaar_card_document_id, bank_account_document_id,
            bank_name, bank_branch, account_holder_name, account_number, ifsc_code,
            status
        ) VALUES ($1, $2, $3, 'INR', $4, $5, $6, $7, $8, $9, $10, $11, $12, 'SUBMITTED')
        RETURNING *
    `, [req.user.id, parentAgentId, requestedAmount, reason, panCardDocumentId,
        aadhaarCardDocumentId, bankAccountDocumentId, bankName, bankBranch,
        accountHolderName, accountNumber, ifscCode]);

    res.status(201).json(result.rows[0]);
}));

// Get withdrawal requests for the authenticated Agent/Sub-Agent.
// Withdrawals are Sub-Agent initiated; an AGENT has none, so the query is
// scoped by sub_agent_id and simply returns an empty page for Agents.
router.get("/withdrawal", authenticate, route(async (req, res) => {
    if (!["AGENT", "SUB_AGENT"].includes(req.user.role_code)) {
        return res.status(403).json({ message: "Agent or Sub-Agent role required" });
    }
    
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const status = req.query.status;
    
    let query = `
        SELECT * FROM withdrawal_requests WHERE sub_agent_id = $1
    `;
    const params = [req.user.id];
    let paramIndex = 2;
    
    if (status) {
        query += ` AND status = $${paramIndex}`;
        params.push(status.toUpperCase());
        paramIndex++;
    }
    
    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);
    
    const result = await pool.query(query, params);
    
    let countQuery = `SELECT COUNT(*) FROM withdrawal_requests WHERE sub_agent_id = $1`;
    const countParams = [req.user.id];
    if (status) {
        countQuery += ` AND status = $2`;
        countParams.push(status.toUpperCase());
    }
    const countResult = await pool.query(countQuery, countParams);
    
    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// Parent Agent reviews withdrawal request (forwards to ADMIN or returns to Sub-Agent)
router.post("/withdrawal/:id/parent-review", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can review withdrawal requests" });
    }
    
    const withdrawalId = uuid(req.params.id);
    const body = req.body || {};
    const action = text(body.action, 20, true); // 'forward_to_admin' or 'return_to_sub_agent'
    const reason = text(body.reason, 1000);
    
    const result = await pool.query(`
        SELECT * FROM withdrawal_requests WHERE id = $1 AND parent_agent_id = $2
    `, [withdrawalId, req.user.id]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Withdrawal request not found or not authorized" });
    }
    
    const withdrawal = result.rows[0];
    
    if (withdrawal.status !== 'SUBMITTED' && withdrawal.status !== 'PARENT_REVIEW') {
        return res.status(409).json({ message: "Withdrawal request not in reviewable state" });
    }
    
    let newStatus;
    if (action === 'forward_to_admin') {
        newStatus = 'ADMIN_REVIEW';
    } else if (action === 'return_to_sub_agent') {
        newStatus = 'SUBMITTED'; // Back to submitted, sub-agent can modify
    } else {
        return res.status(400).json({ message: "Invalid action" });
    }
    
    const updateResult = await pool.query(`
        UPDATE withdrawal_requests 
        SET status = $1, parent_agent_reviewed_by = $2, parent_agent_reviewed_at = NOW(),
            parent_agent_review_reason = $3, updated_at = NOW()
        WHERE id = $4
        RETURNING *
    `, [newStatus, req.user.id, reason, withdrawalId]);
    
    res.json(updateResult.rows[0]);
}));

// ADMIN reviews withdrawal request
router.post("/withdrawal/:id/admin-review", authenticate, route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") {
        return res.status(403).json({ message: "ADMIN access required" });
    }
    
    const withdrawalId = uuid(req.params.id);
    const body = req.body || {};
    const action = text(body.action, 20, true); // 'approve' or 'reject'
    const reason = text(body.reason, 1000);
    
    const result = await pool.query(`
        SELECT * FROM withdrawal_requests WHERE id = $1
    `, [withdrawalId]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Withdrawal request not found" });
    }
    
    const withdrawal = result.rows[0];
    
    if (withdrawal.status !== 'ADMIN_REVIEW') {
        return res.status(409).json({ message: "Withdrawal request not in ADMIN review state" });
    }
    
    let newStatus;
    if (action === 'approve') {
        newStatus = 'ADMIN_APPROVED';
    } else if (action === 'reject') {
        newStatus = 'ADMIN_REJECTED';
    } else {
        return res.status(400).json({ message: "Invalid action" });
    }
    
    const updateResult = await pool.query(`
        UPDATE withdrawal_requests 
        SET status = $1, admin_reviewed_by = $2, admin_reviewed_at = NOW(),
            admin_review_reason = $3, updated_at = NOW()
        WHERE id = $4
        RETURNING *
    `, [newStatus, req.user.id, reason, withdrawalId]);
    
    res.json(updateResult.rows[0]);
}));

// ADMIN records manual payment for Agent own-wallet withdrawal (ADMIN_APPROVED -> PAID)
router.post("/withdrawal/:id/manual-payment", authenticate, route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") {
        return res.status(403).json({ message: "ADMIN access required" });
    }

    const withdrawalId = uuid(req.params.id);
    const body = req.body || {};
    const paymentMethod = text(body.payment_method, 50, true);
    const paymentReference = text(body.payment_reference, 100, true);
    const paymentEvidence = text(body.payment_evidence, 200, true);

    if (!paymentMethod || !paymentReference) {
        return res.status(400).json({ message: "Payment method and reference are required" });
    }

    const result = await pool.query(`
        SELECT * FROM withdrawal_requests WHERE id = $1
    `, [withdrawalId]);

    if (!result.rowCount) {
        return res.status(404).json({ message: "Withdrawal request not found" });
    }

    const withdrawal = result.rows[0];

    if (withdrawal.status !== 'ADMIN_APPROVED') {
        return res.status(409).json({ message: "Withdrawal request must be ADMIN approved before recording payment" });
    }

    const updateResult = await pool.query(`
        UPDATE withdrawal_requests 
        SET status = 'PAID', paid_by = $1, paid_at = NOW(),
            payment_method = $2, payment_reference = $3, payment_evidence = $4,
            updated_at = NOW()
        WHERE id = $5
        RETURNING *
    `, [req.user.id, paymentMethod, paymentReference, paymentEvidence, withdrawalId]);

    res.json(updateResult.rows[0]);
}));

// ADMIN lists all withdrawal requests (agent + sub-agent)
router.get("/admin/withdrawal", authenticate, route(async (req, res) => {
    if (req.user.role_code !== "ADMIN") {
        return res.status(403).json({ message: "ADMIN access required" });
    }

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const status = req.query.status;

    let query = `
        SELECT wr.*, u.full_name as agent_name, ap.agent_number,
               ap.parent_agent_id as agent_parent_agent_id, iw.available_balance as remaining_available_balance, iw.reserved_withdrawal_amount, iw.total_withdrawn
        FROM withdrawal_requests wr
        JOIN users u ON u.id = wr.sub_agent_id
        LEFT JOIN agent_profiles ap ON ap.user_id = wr.sub_agent_id
        LEFT JOIN incentive_wallets iw ON iw.user_id=wr.sub_agent_id
        WHERE u.role_code = 'AGENT'
    `;
    const params = [];
    let paramIndex = 1;

    if (status) {
        query += ` AND wr.status = $${paramIndex++}`;
        params.push(status.toUpperCase());
    }

    query += ` ORDER BY wr.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(pageSize, (page - 1) * pageSize);

    const result = await pool.query(query, params);

    let countQuery = `SELECT COUNT(*) FROM withdrawal_requests wr JOIN users u ON u.id = wr.sub_agent_id WHERE u.role_code = 'AGENT'`;
    const countParams = [];
    if (status) {
        countQuery += ` AND wr.status = $1`;
        countParams.push(status.toUpperCase());
    }
    const countResult = await pool.query(countQuery, countParams);

    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// Parent Agent final approval (after ADMIN approval)
router.post("/withdrawal/:id/parent-final-approval", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user.role_code !== "AGENT") {
        return res.status(403).json({ message: "Only Agents can give final approval" });
    }
    
    const withdrawalId = uuid(req.params.id);
    const body = req.body || {};
    const action = text(body.action, 20, true); // 'approve' or 'reject'
    const reason = text(body.reason, 1000);
    
    const result = await pool.query(`
        SELECT * FROM withdrawal_requests WHERE id = $1 AND parent_agent_id = $2
    `, [withdrawalId, req.user.id]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Withdrawal request not found or not authorized" });
    }
    
    const withdrawal = result.rows[0];
    
    if (withdrawal.status !== 'ADMIN_APPROVED') {
        return res.status(409).json({ message: "Withdrawal request must be ADMIN approved first" });
    }
    
    let newStatus;
    if (action === 'approve') {
        newStatus = 'APPROVED_FOR_PAYMENT';
    } else if (action === 'reject') {
        newStatus = 'PARENT_FINAL_REJECTED';
    } else {
        return res.status(400).json({ message: "Invalid action" });
    }
    
    const updateResult = await pool.query(`
        UPDATE withdrawal_requests 
        SET status = $1, parent_final_approved_by = $2, parent_final_approved_at = NOW(),
            parent_final_reason = $3, updated_at = NOW()
        WHERE id = $4
        RETURNING *
    `, [newStatus, req.user.id, reason, withdrawalId]);
    
    res.json(updateResult.rows[0]);
}));

// Get withdrawal audit history
router.get("/withdrawal/:id/audit", authenticate, route(async (req, res) => {
    const withdrawalId = uuid(req.params.id);
    
    // Verify access
    const withdrawal = await pool.query(`
        SELECT * FROM withdrawal_requests WHERE id = $1
    `, [withdrawalId]);
    
    if (!withdrawal.rowCount) {
        return res.status(404).json({ message: "Withdrawal request not found" });
    }
    
    const w = withdrawal.rows[0];
    const canView = req.user.role_code === 'ADMIN' 
        || w.sub_agent_id === req.user.id 
        || w.parent_agent_id === req.user.id;
    
    if (!canView) {
        return res.status(403).json({ message: "Not authorized to view this withdrawal" });
    }
    
    const result = await pool.query(`
        SELECT wal.*, u.full_name as actor_name, u.role_code as actor_role
        FROM withdrawal_audit_log wal
        JOIN users u ON u.id = wal.actor_id
        WHERE wal.withdrawal_request_id = $1
        ORDER BY wal.created_at
    `, [withdrawalId]);
    
    res.json(result.rows);
}));

// ============ COLLECTIONS (Agent-scoped) ============

router.get("/collections", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 25));
    const status = req.query.status;
    const search = text(req.query.q, 100) || "";
    
    const {from, to} = req.query;
    if (from || to) periodBounds("custom", null, from || to, to || from);
    const dateFilter = " AND ($3::date IS NULL OR c.collected_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Kolkata')) AND ($4::date IS NULL OR c.collected_at < (($4::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))";

    let query = `
        SELECT ${`c.id,c.reference,c.collector_id,c.payer_id,c.amount,c.currency,
                       c.category,c.payment_method,c.payment_reference,c.cheque_cleared_at,c.collected_at,c.description,c.status,
                       c.donor_name,c.created_by,c.verified_by,c.verified_at,c.approved_by,c.approved_at,
                       c.rejected_by,c.rejected_at,c.review_reason,c.created_at,c.updated_at`}
        FROM financial_collections c
        LEFT JOIN agent_profiles ap ON ap.user_id = c.collector_id
        WHERE (c.collector_id = $1 OR COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) = $1)
          AND c.status <> 'CANCELLED' AND ($2::uuid IS NULL OR c.id=$2)
    `;
    const record = uuid(req.query.record, false);
    query += dateFilter;
    const params = [req.user.id, record, from || null, to || null];
    let paramIndex = 5;
    
    if (status) {
        query += ` AND c.status = $${paramIndex}`;
        params.push(status.toUpperCase());
        paramIndex++;
    }
    
    if (search) {
        query += ` AND (c.reference ILIKE $${paramIndex} OR c.category ILIKE $${paramIndex} OR c.donor_name ILIKE $${paramIndex})`;
        params.push(`%${search}%`);
        paramIndex++;
    }
    
    query += ` ORDER BY c.collected_at DESC, c.id LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(pageSize, (page - 1) * pageSize);
    
    const result = await pool.query(query, params);
    
    let countQuery = `
        SELECT COUNT(*) FROM financial_collections c
        LEFT JOIN agent_profiles ap ON ap.user_id = c.collector_id
        WHERE (c.collector_id = $1 OR COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) = $1)
          AND c.status <> 'CANCELLED' AND ($2::uuid IS NULL OR c.id=$2)
    `;
    countQuery += dateFilter;
    const countParams = [req.user.id, record, from || null, to || null];
    let countParamIndex = 5;
    
    if (status) {
        countQuery += ` AND c.status = $${countParamIndex}`;
        countParams.push(status.toUpperCase());
        countParamIndex++;
    }
    
    if (search) {
        countQuery += ` AND (c.reference ILIKE $${countParamIndex} OR c.category ILIKE $${countParamIndex} OR c.donor_name ILIKE $${countParamIndex})`;
        countParams.push(`%${search}%`);
        countParamIndex++;
    }
    
    const countResult = await pool.query(countQuery, countParams);
    
    res.json({
        rows: result.rows,
        total: parseInt(countResult.rows[0].count),
        page,
        pageSize
    });
}));

// Add Collection (Authenticated Agent/Sub-Agent submits; collector auto-assigned)
router.post("/collections", authenticate, requireAgentOrSubAgent, submitAgentCollection);

// ============ COLLECTION ANALYTICS (Sub-Agent scoped, read-only) ============

function periodBounds(range, asOf, from, to) {
    const dateOnly=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
        Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
    if(range==="custom"){
        if(!dateOnly(from)||!dateOnly(to)||from>to)throw Object.assign(new Error("Select a valid date range"),{status:400});
        return {start:from,end:to};
    }
    if(!dateOnly(asOf))throw Object.assign(new Error("Invalid analytics date"),{status:400});
    const end=new Date(asOf);
    const start=new Date(end);
    if(range==="month"||range==="lastmonth")start.setUTCDate(1);
    if(range==="lastmonth"){start.setUTCMonth(start.getUTCMonth()-1);end.setUTCDate(0);}
    if(range==="year")start.setUTCMonth(0,1);
    const days={today:1,"7d":7,"14d":14,"30d":30,"90d":90}[range];
    if(days)start.setUTCDate(start.getUTCDate()-days+1);
    return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
}

router.get("/collection-analytics", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const range = req.query.range || "30d";
    const grain = req.query.grain || "daily";
    const asOf = req.query.as_of || new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());
    const { start, end } = periodBounds(range, asOf, req.query.from, req.query.to);
    const prevStart = new Date(new Date(start).setDate(new Date(start).getDate() - 1));
    // previous period same length
    const diffDays = (new Date(end) - new Date(start)) / 86400000;
    const prevEnd = new Date(Date.parse(start)-86400000);
    const prevStartCalc = new Date(prevEnd); prevStartCalc.setUTCDate(prevStartCalc.getUTCDate() - Math.round(diffDays));
    const pStart = prevStartCalc.toISOString().slice(0, 10);
    const pEnd = prevEnd.toISOString().slice(0, 10);

    const base = `FROM financial_collections c WHERE c.collector_id = $1 AND c.status <> 'CANCELLED'`;
    const curParams = [req.user.id, start, end];
    const prevParams = [req.user.id, pStart, pEnd];

    const totals = await pool.query(`
        SELECT
            COALESCE(SUM(amount) FILTER (WHERE status='APPROVED'),0)::numeric(14,2) AS approved_amount,
            COALESCE(SUM(amount) FILTER (WHERE status='VERIFIED'),0)::numeric(14,2) AS verified_amount,
            COALESCE(SUM(amount) FILTER (WHERE status='PENDING'),0)::numeric(14,2) AS pending_amount,
            COALESCE(SUM(amount) FILTER (WHERE status='REJECTED'),0)::numeric(14,2) AS rejected_amount,
            COALESCE(SUM(amount),0)::numeric(14,2) AS total_amount,
            COUNT(*) FILTER (WHERE status='APPROVED')::int AS approved_count,
            COUNT(*) FILTER (WHERE status='VERIFIED')::int AS verified_count,
            COUNT(*) FILTER (WHERE status='PENDING')::int AS pending_count,
            COUNT(*) FILTER (WHERE status='REJECTED')::int AS rejected_count,
            COUNT(*)::int AS total_count
        ${base} AND (collected_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3
    `, curParams);
    const prevTotals = await pool.query(`
        SELECT
            COALESCE(SUM(amount) FILTER (WHERE status='APPROVED'),0)::numeric(14,2) AS approved_amount,
            COALESCE(SUM(amount),0)::numeric(14,2) AS total_amount,
            COUNT(*)::int AS total_count
        ${base} AND (collected_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3
    `, prevParams);

    const grainExpr = grain === "weekly" ? "date_trunc('week', collected_at AT TIME ZONE 'Asia/Kolkata')::date" :
        grain === "monthly" ? "date_trunc('month', collected_at AT TIME ZONE 'Asia/Kolkata')::date" : "(collected_at AT TIME ZONE 'Asia/Kolkata')::date";
    const series = await pool.query(`
        SELECT (${grainExpr})::text AS period,
            COALESCE(SUM(amount) FILTER (WHERE status='APPROVED'),0)::numeric(14,2) AS approved,
            COALESCE(SUM(amount) FILTER (WHERE status='VERIFIED'),0)::numeric(14,2) AS verified,
            COALESCE(SUM(amount) FILTER (WHERE status='PENDING'),0)::numeric(14,2) AS pending,
            COALESCE(SUM(amount) FILTER (WHERE status='REJECTED'),0)::numeric(14,2) AS rejected,
            COALESCE(SUM(amount),0)::numeric(14,2) AS total,
            COUNT(*)::int AS count
        ${base} AND (collected_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3
        GROUP BY period ORDER BY period
    `, curParams);

    const paymentDist = await pool.query(`
        SELECT payment_method AS method, COUNT(*)::int AS count,
            COALESCE(SUM(amount),0)::numeric(14,2) AS amount
        ${base} AND (collected_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3
        GROUP BY payment_method ORDER BY amount DESC
    `, curParams);

    const recent = await pool.query(`
        SELECT c.reference, c.amount, c.status, c.payment_method, c.collected_at
        ${base} AND (collected_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2 AND $3
        ORDER BY c.collected_at DESC, c.id LIMIT 20
    `, curParams);

    const cur = totals.rows[0]; const prev = prevTotals.rows[0];
    const approved = Number(cur.approved_amount||0);
    const pending = Number(cur.pending_amount||0);
    const rejected = Number(cur.rejected_amount||0);
    const total = Number(cur.total_amount||0);
    const prevApproved = Number(prev.approved_amount||0);
    const prevTotal = Number(prev.total_amount||0);
    const growth = prevTotal > 0 ? ((total - prevTotal) / prevTotal * 100) : null;

    res.json({
        range, grain, asOf,
        period: { start, end }, previousPeriod: { start: pStart, end: pEnd },
        totals: { verified: Number(cur.verified_amount), verifiedCount: cur.verified_count, approved, pending, rejected, total,
            approvedCount: cur.approved_count, pendingCount: cur.pending_count,
            rejectedCount: cur.rejected_count, totalCount: cur.total_count },
        growth,
        series: series.rows.map(r => ({ period: r.period, verified: Number(r.verified), approved: Number(r.approved||0), pending: Number(r.pending||0), rejected: Number(r.rejected||0), total: Number(r.total||0), count: r.count })),
        paymentDistribution: paymentDist.rows.map(r => ({ method: r.method, count: r.count, amount: Number(r.amount||0) })),
        recent: recent.rows,
        refreshedAt: new Date().toISOString()
    });
}));

// ============ FUND VIEW (Agent-scoped) ============

router.get("/fund", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const result = await pool.query(`
        SELECT s.*, row_to_json(t) AS collection_summary FROM agent_dashboard_summary s
        CROSS JOIN (${collectionSummarySql}) t WHERE s.agent_id = $1
    `, [req.user.id]);
    
    if (!result.rowCount) {
        return res.status(404).json({ message: "Agent fund data not found" });
    }
    
    res.json(result.rows[0]);
}));

// ============ DOCUMENTS ============

// Get ID Card
router.get("/documents/id-card", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const scopedTemplates=protectedAuthentication;
    const templateSource=scopedTemplates?'ghhf_workspace.agent_id_card_templates($1,$2)':'document_templates';
    const templateArgs=scopedTemplates?[req.user.id,req.sessionId]:[req.user.id];
    // Get latest approved ID card or generate from template
    const result = await pool.query(`
        SELECT ad.*, dt.template_html, dt.template_css, dt.placeholders
        FROM agent_documents ad
        JOIN ${templateSource} dt ON dt.id = ad.template_id
        WHERE ad.agent_user_id = $1 AND ad.document_type = 'ID_CARD'
        ORDER BY ad.issued_at DESC LIMIT 1
    `, templateArgs);
    
    if (result.rowCount && result.rows[0].status === 'APPROVED') {
        return res.json({
            document: result.rows[0],
            placeholders: typeof result.rows[0].placeholders==='string'
                ? JSON.parse(result.rows[0].placeholders || '{}') : result.rows[0].placeholders || {}
        });
    }
    
    // Generate from draft template
    const templateResult = await pool.query(`
        SELECT * FROM ${templateSource}
        WHERE document_type = 'ID_CARD' AND is_draft = TRUE
        ORDER BY version DESC LIMIT 1
    `, scopedTemplates?templateArgs:undefined);
    
    if (!templateResult.rowCount) {
        return res.status(404).json({ message: "ID Card template not available" });
    }
    
    const template = templateResult.rows[0];
    const placeholders = await pool.query("SELECT get_id_card_placeholders($1)", [req.user.id]);
    
    res.json({
        document: {
            id: null,
            status: 'DRAFT',
            template_html: template.template_html,
            template_css: template.template_css
        },
        placeholders: placeholders.rows[0].get_id_card_placeholders,
        isDraft: true,
        notice: "This is a draft template. Official ID Card requires ADMIN approval."
    });
}));

// Get Appointment Letter
router.get("/documents/appointment-letter", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    const scopedTemplates=protectedAuthentication&&['AGENT','SUB_AGENT'].includes(req.user.role_code);
    const templateSource=scopedTemplates
        ? 'ghhf_workspace.agent_appointment_templates($1,$2)'
        : 'document_templates';
    const templateArgs=scopedTemplates?[req.user.id,req.sessionId]:[req.user.id];
    const result = await pool.query(`
        SELECT ad.*, dt.template_html, dt.template_css, dt.placeholders
        FROM agent_documents ad
        JOIN ${templateSource} dt ON dt.id = ad.template_id
        WHERE ad.agent_user_id = $1 AND ad.document_type = 'APPOINTMENT_LETTER'
        ORDER BY ad.issued_at DESC LIMIT 1
    `, templateArgs);
    
    if (result.rowCount && result.rows[0].status === 'APPROVED') {
        return res.json({
            document: result.rows[0],
            placeholders: typeof result.rows[0].placeholders==='string'
                ? JSON.parse(result.rows[0].placeholders || '{}')
                : result.rows[0].placeholders || {}
        });
    }
    
    const templateResult = await pool.query(`
        SELECT * FROM ${templateSource}
        WHERE document_type = 'APPOINTMENT_LETTER' AND is_draft = TRUE
        ORDER BY version DESC LIMIT 1
    `, scopedTemplates?templateArgs:undefined);
    
    if (!templateResult.rowCount) {
        return res.status(404).json({ message: "Appointment Letter template not available" });
    }
    
    const template = templateResult.rows[0];
    const placeholders = await pool.query("SELECT get_appointment_letter_placeholders($1)", [req.user.id]);
    
    res.json({
        document: {
            id: null,
            status: 'DRAFT',
            template_html: template.template_html,
            template_css: template.template_css
        },
        placeholders: placeholders.rows[0].get_appointment_letter_placeholders,
        isDraft: true,
        notice: "This is a draft template. Official Appointment Letter requires ADMIN approval."
    });
}));

// ============ REFERRAL LINK ============

router.get("/referral", authenticate, requireAgentOrSubAgent, route(async (req, res) => {
    if (req.user?.role_code === "SUB_AGENT") return res.status(403).json({ message: "Personal referral links are not available for Sub-Agents" });
    const agent = await getAgentProfile(req);
    if (!agent) return res.status(404).json({ message: "Agent profile not found" });
    
    const baseUrl = process.env.CLIENT_ORIGIN || "http://localhost:5174";
    const referralLink = `${baseUrl}/register?ref=${agent.agent_number}`;
    const registrationCode = agent.agent_number;
    
    res.json({
        agentNumber: agent.agent_number,
        referralLink,
        registrationCode,
        qrCodeData: referralLink
    });
}));

export default router;
