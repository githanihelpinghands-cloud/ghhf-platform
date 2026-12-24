import { validBirthDate } from "./cardProfileFields.js";
import { queueApprovedIdentityCard } from "./identityCards.js";
import express from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { db as pool } from "./db.js";
import { authenticate, adminOnly } from "./auth.js";

const router = express.Router();
router.use(authenticate);

const AGENT_PHOTO_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5242880;

function detectPhotoMime(buffer) {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) return "image/jpeg";
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    )
  ) return "image/png";
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).equals(Buffer.from([0x52, 0x49, 0x46, 0x46])) &&
    buffer.subarray(8, 12).equals(Buffer.from([0x57, 0x45, 0x42, 0x50]))
  ) return "image/webp";
  return null;
}

function validatePhotoBuffer(mimeType, buffer) {
  if (!AGENT_PHOTO_MIME_TYPES.has(mimeType)) {
    fail(400, "Agent photograph must be a JPEG, PNG, or WebP image");
  }
  if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > MAX_PHOTO_BYTES) {
    fail(400, "Photograph size must be between 1 byte and 5 MB");
  }
  const detected = detectPhotoMime(buffer);
  if (!detected || detected !== mimeType) {
    fail(400, "Uploaded file does not match the declared image type");
  }
}

const catalog = {
    agents: "directory.agents.read",
    areas: "directory.areas.read",
    levels: "directory.levels.read",
    employees: "directory.employees.read",
    designations: "directory.designations.read"
};
const workspacePermissionCatalog = [
    "claims", "withdrawals", "benefits", "his-claims", "events",
    "event-bookings", "complaints", "broadcasts", "activity"
].flatMap(moduleKey =>
    ["read", "write", "approve"].map(capability =>
        `workspace.${moduleKey}.${capability}`
    )
);
const managedPermissionCatalog = [...Object.values(catalog), ...workspacePermissionCatalog,"EMPLOYEE_REGISTER","EMPLOYEE_RECORD_ATTENDANCE","EMPLOYEE_ASSIGN_TASK","EMPLOYEE_WORK_REPORT_FEEDBACK"];

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status,message) {
    throw Object.assign(new Error(message),{status});
}

function id(value,optional=false) {
    if (optional && !value) return null;
    if (!uuidPattern.test(String(value || ""))) {
        fail(400,"Invalid identifier");
    }
    return value;
}

function text(value,max=150,required=false) {
    if (value != null && typeof value !== "string") {
        fail(400,"Invalid field type");
    }

    const result=(value || "").trim();

    if (result.length>max || (required&&!result)) {
        fail(400,"Invalid field value");
    }

    return result || null;
}

function reason(value) {
    return text(value,500,true);
}

function code(value) {
    const result=text(value,40,true).toUpperCase();

    if (!/^[A-Z0-9_-]+$/.test(result)) {
        fail(400,"Invalid code");
    }

    return result;
}

function actor(req) {
    return id(req.user?.id);
}

function role(req) {
    return req.user?.role_code;
}

function bool(value) {
    if (typeof value!=="boolean") fail(400,"Invalid active status");
    return value;
}

function phone(value) {
    const result=text(value,20);

    if (result&&!/^[+0-9 ()-]{7,20}$/.test(result)) {
        fail(400,"Invalid phone number");
    }

    return result;
}

function dateValue(value) {
    if (!value) return null;

    const result=text(value,10,true);
    const date=new Date(result+"T00:00:00Z");

    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0,10)!==result
    ) fail(400,"Invalid date");

    return result;
}

function route(handler) {
    return async(req,res,next)=>{
        try {
            await handler(req,res);
        } catch(error) {
            if(error.code==="23505") {
                return res.status(409).json({
                    message:"A matching record already exists"
                });
            }

            if(error.code==="23503") {
                return res.status(409).json({
                    message:"Referenced record is unavailable"
                });
            }

            if(error.status) {
                return res.status(error.status).json({
                    message:error.message
                });
            }

            next(error);
        }
    };
}

async function tx(work) {
    const client=await pool.connect();

    try {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout='5s'");
        const result=await work(client);
        await client.query("COMMIT");
        return result;
    } catch(error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

async function audit(client,req,action,entity,entityId,metadata={}) {
    await client.query(
        `INSERT INTO audit_logs
         (actor_id,action,entity_type,entity_id,metadata)
         VALUES($1,$2,$3,$4,$5::jsonb)`,
        [actor(req),action,entity,entityId,JSON.stringify(metadata)]
    );
}

async function one(client,sql,params,message) {
    const result=await client.query(sql,params);
    if(!result.rowCount) fail(404,message);
    return result.rows[0];
}

async function activeReference(client,table,value) {
    if(!value) return null;

    if(!["areas","agent_levels","designations"].includes(table)) {
        fail(500,"Invalid reference");
    }

    const result=await one(
        client,
        `SELECT id,active FROM ${table} WHERE id=$1 FOR UPDATE`,
        [id(value)],
        "Referenced record not found"
    );

    if(!result.active) fail(409,"Referenced record is inactive");

    return result.id;
}

function readPermission(key) {
    return route(async(req,res)=>{
        const permission=catalog[key];

        if(role(req)!=="ADMIN") {
            if(!["SUB_ADMIN","EMPLOYEE"].includes(role(req))) {
                fail(403,"Access denied");
            }

            const result=await pool.query(
                `SELECT 1 FROM user_permissions
                 WHERE user_id=$1 AND permission_code=$2`,
                [actor(req),permission]
            );

            if(!result.rowCount) fail(403,"Permission required");
        }

        const data=await pool.query(queries[key]);
        res.json({rows:data.rows});
    });
}

const queries={
    areas:`SELECT a.id,a.code,a.name,a.area_type,a.parent_id,
                  p.name AS parent_name,a.active
           FROM areas a
           LEFT JOIN areas p ON p.id=a.parent_id
           ORDER BY a.name LIMIT 1000`,

    levels:`SELECT l.id,l.code,l.name,l.rank,l.active,
                   count(p.user_id)::int AS assigned_agents
            FROM agent_levels l
            LEFT JOIN agent_profiles p ON p.level_id=l.id
            GROUP BY l.id ORDER BY l.rank LIMIT 1000`,

    agents:`SELECT u.id,u.full_name,u.email,u.role_code,u.active,
                   p.agent_number,p.phone,p.address,
                   p.area_id,p.level_id,p.parent_agent_id,
                   a.name AS area_name,l.name AS level_name,
                   parent.full_name AS parent_name,
                   EXISTS(SELECT FROM member_kyc_documents k WHERE k.user_id=u.id
                     AND k.document_type='PHOTOGRAPH' AND k.status='APPROVED') AS photo_available
            FROM agent_profiles p
            JOIN users u ON u.id=p.user_id
            LEFT JOIN areas a ON a.id=p.area_id
            LEFT JOIN agent_levels l ON l.id=p.level_id
            LEFT JOIN users parent ON parent.id=p.parent_agent_id
            WHERE u.role_code IN ('AGENT','SUB_AGENT')
            ORDER BY u.created_at DESC LIMIT 1000`,

    employees:`SELECT u.id,u.full_name,u.email,u.active,
                      u.designation_id,d.name AS designation,
                      p.employee_number,p.phone,p.address,
                      p.department,p.joining_date::text
               FROM employee_profiles p
               JOIN users u ON u.id=p.user_id
               LEFT JOIN designations d ON d.id=u.designation_id
               WHERE u.role_code='EMPLOYEE'
               ORDER BY u.created_at DESC LIMIT 1000`,

    designations:`SELECT d.id,d.name,d.active,
                         count(u.id)::int AS assigned_employees
                  FROM designations d
                  LEFT JOIN users u ON u.designation_id=d.id
                    AND u.role_code='EMPLOYEE'
                  GROUP BY d.id ORDER BY d.name LIMIT 1000`
};

for(const key of Object.keys(catalog)) {
    router.get("/"+key,readPermission(key));
}

// All mutations remain ADMIN-only.
router.use(adminOnly);

router.post("/areas",route(async(req,res)=>{
    const b=req.body || {};
    const areaType=text(b.area_type,20,true);

    if(!["STATE","DISTRICT","BLOCK","CITY","VILLAGE","OTHER"].includes(areaType)) {
        fail(400,"Invalid area type");
    }

    const result=await tx(async client=>{
        await client.query("LOCK TABLE areas IN SHARE ROW EXCLUSIVE MODE");

        const parent=await activeReference(
            client,"areas",id(b.parent_id,true)
        );

        const row=await one(client,
            `INSERT INTO areas(code,name,area_type,parent_id)
             VALUES($1,$2,$3,$4) RETURNING *`,
            [code(b.code),text(b.name,150,true),areaType,parent],
            "Area creation failed"
        );

        await audit(client,req,"AREA_CREATED","AREA",row.id);
        return row;
    });

    res.status(201).json(result);
}));

router.patch("/areas/:id",route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const why=reason(b.reason);

    await tx(async client=>{
        await client.query("LOCK TABLE areas IN SHARE ROW EXCLUSIVE MODE");

        const old=await one(client,
            "SELECT * FROM areas WHERE id=$1 FOR UPDATE",
            [target],"Area not found"
        );

        const parent=await activeReference(
            client,"areas",id(b.parent_id,true)
        );

        if(parent===target) fail(409,"Area cannot parent itself");

        if(parent) {
            const cycle=await client.query(
                `WITH RECURSIVE ancestors AS (
                    SELECT id,parent_id FROM areas WHERE id=$1
                    UNION
                    SELECT a.id,a.parent_id FROM areas a
                    JOIN ancestors x ON a.id=x.parent_id
                 )
                 SELECT 1 FROM ancestors WHERE id=$2`,
                [parent,target]
            );

            if(cycle.rowCount) fail(409,"Circular area hierarchy");
        }

        const active=bool(b.active);

        if(!active) {
            const assigned=await client.query(
                `SELECT 1 FROM agent_profiles WHERE area_id=$1
                 UNION ALL
                 SELECT 1 FROM areas WHERE parent_id=$1 AND active`,
                [target]
            );

            if(assigned.rowCount) {
                fail(409,"Reassign agents and active child areas first");
            }
        }

        await client.query(
            `UPDATE areas SET name=$2,parent_id=$3,
             active=$4,updated_at=now() WHERE id=$1`,
            [target,text(b.name,150,true),parent,active]
        );

        await audit(client,req,"AREA_UPDATED","AREA",target,{
            reason:why,previous:old
        });
    });

    res.json({message:"Area updated"});
}));

router.post("/levels",route(async(req,res)=>{
    const b=req.body || {};
    const rank=Number(b.rank);

    if(!Number.isInteger(rank)||rank<1||rank>9999) {
        fail(400,"Invalid level rank");
    }

    const result=await tx(async client=>{
        const row=await one(client,
            `INSERT INTO agent_levels(code,name,rank)
             VALUES($1,$2,$3) RETURNING *`,
            [code(b.code),text(b.name,150,true),rank],
            "Level creation failed"
        );

        await audit(client,req,"AGENT_LEVEL_CREATED","AGENT_LEVEL",row.id);
        return row;
    });

    res.status(201).json(result);
}));

router.patch("/levels/:id",route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const why=reason(b.reason);
    const rank=Number(b.rank);

    if(!Number.isInteger(rank)||rank<1||rank>9999) {
        fail(400,"Invalid rank");
    }

    await tx(async client=>{
        const old=await one(client,
            "SELECT * FROM agent_levels WHERE id=$1 FOR UPDATE",
            [target],"Level not found"
        );

        const active=bool(b.active);

        if(!active) {
            const assigned=await client.query(
                "SELECT 1 FROM agent_profiles WHERE level_id=$1 LIMIT 1",
                [target]
            );

            if(assigned.rowCount) {
                fail(409,"Cannot deactivate an assigned level");
            }
        }

        await client.query(
            `UPDATE agent_levels SET name=$2,rank=$3,
             active=$4,updated_at=now() WHERE id=$1`,
            [target,text(b.name,150,true),rank,active]
        );

        await audit(client,req,"AGENT_LEVEL_UPDATED","AGENT_LEVEL",target,{
            reason:why,previous:old
        });
    });

    res.json({message:"Level updated"});
}));

async function accountValues(body) {
    const name=text(body.full_name,150,true);
    const email=text(body.email,254,true).toLowerCase();
    const password=body.password;

    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        fail(400,"Invalid email");
    }

    if(
        typeof password!=="string" ||
        password.length<12 ||
        Buffer.byteLength(password,"utf8")>72 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/[0-9]/.test(password)
    ) fail(400,"Password requires 12+ characters, uppercase, lowercase and a number");

    return [name,email,await bcrypt.hash(password,12)];
}

async function parentAgent(client,value,agentRole) {
    const parent=id(value,true);

    if(agentRole==="AGENT") {
        if(parent) fail(400,"An AGENT cannot have a parent agent");
        return null;
    }

    if(!parent) fail(400,"SUB_AGENT requires an active parent AGENT");

    const row=await one(client,
        `SELECT u.id,u.active,u.role_code
         FROM users u JOIN agent_profiles p ON p.user_id=u.id
         WHERE u.id=$1 FOR UPDATE OF u`,
        [parent],"Parent agent not found"
    );

    if(!row.active||row.role_code!=="AGENT") {
        fail(409,"Parent must be an active AGENT");
    }

    return parent;
}

router.post("/agents",route(async(req,res)=>{
    const b=req.body || {};
    const agentRole=text(b.role_code,20,true);

    if(!["AGENT","SUB_AGENT"].includes(agentRole)) {
        fail(400,"Invalid agent role");
    }

    const account=await accountValues(b);
    if(!validBirthDate(b.date_of_birth)) fail(400,"Provide a genuine date of birth");

    const result=await tx(async client=>{
        const parent=await parentAgent(client,b.parent_agent_id,agentRole);
        const area=await activeReference(client,"areas",id(b.area_id,true));
        const level=await activeReference(client,"agent_levels",id(b.level_id,true));

        const user=await one(client,
            `INSERT INTO users(full_name,email,password_hash,role_code,active,date_of_birth)
             VALUES($1,$2,$3,$4,false,$5::date)
             RETURNING id,full_name,email,role_code,active`,
            [...account,agentRole,b.date_of_birth],"Registration failed"
        );

        const profile=await one(client,
            `INSERT INTO agent_profiles
             (user_id,phone,address,area_id,level_id,parent_agent_id)
             VALUES($1,$2,$3,$4,$5,$6) RETURNING agent_number`,
            [user.id,phone(b.phone),text(b.address,500),area,level,parent],
            "Profile creation failed"
        );

        if (b.photograph_base64) {
            const photoBuffer = Buffer.from(b.photograph_base64, "base64");
            const photoMime = text(b.photograph_mime_type, 60, true)?.toLowerCase();
            const photoFileName = text(b.photograph_filename, 180, true);
            validatePhotoBuffer(photoMime, photoBuffer);
            const photoHash = crypto.createHash("sha256").update(photoBuffer).digest("hex");
            await client.query(
                `INSERT INTO member_kyc_documents
                 (user_id, document_type, original_name, mime_type, file_data, file_size, sha256, status, uploaded_by)
                 VALUES ($1, 'PHOTOGRAPH', $2, $3, $4, $5, $6, 'PENDING', $7)
                 ON CONFLICT (user_id, document_type, sha256)
                 DO UPDATE SET
                   original_name = EXCLUDED.original_name,
                   mime_type = EXCLUDED.mime_type,
                   file_data = EXCLUDED.file_data,
                   file_size = EXCLUDED.file_size,
                   status = 'PENDING',
                   reviewed_by = NULL,
                   review_reason = NULL,
                   reviewed_at = NULL`,
                [user.id, photoFileName, photoMime, photoBuffer, photoBuffer.length, photoHash, actor(req)]
            );
        }

        // Grant the Agent portal its baseline read permissions so every newly
        // registered Agent can use the workspace immediately (idempotent).
        await client.query(
            `INSERT INTO user_permissions(user_id,permission_code,granted_by)
             SELECT $1, p, $2 FROM (VALUES ('finance.transactions.read'),('finance.collection.read')) AS t(p)
             ON CONFLICT DO NOTHING`,
            [user.id, actor(req)]
        );

        if(level) {
            await client.query(
                `INSERT INTO agent_level_history
                 (agent_id,new_level_id,changed_by,reason)
                 VALUES($1,$2,$3,'Initial assignment')`,
                [user.id,level,actor(req)]
            );
        }

        await audit(client,req,"AGENT_REGISTERED","USER",user.id,{
            role:agentRole
        });

        return {...user,...profile};
    });

    res.status(201).json(result);
}));

router.patch("/agents/:id",route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const why=reason(b.reason);

    await tx(async client=>{
        const old=await one(client,
            `SELECT u.role_code,u.active,p.*
             FROM users u JOIN agent_profiles p ON p.user_id=u.id
             WHERE u.id=$1 FOR UPDATE OF u,p`,
            [target],"Agent not found"
        );

        const active=bool(b.active);
        const parent=await parentAgent(client,b.parent_agent_id,old.role_code);
        const area=await activeReference(client,"areas",id(b.area_id,true));
        const level=await activeReference(client,"agent_levels",id(b.level_id,true));

        if(parent===target) fail(409,"Invalid parent assignment");

        if(active&&(!area||!level)) {
            fail(409,"Active agent requires an area and level");
        }

        if(!active&&old.role_code==="AGENT") {
            const children=await client.query(
                `SELECT 1 FROM agent_profiles p
                 JOIN users u ON u.id=p.user_id
                 WHERE p.parent_agent_id=$1 AND u.active LIMIT 1`,
                [target]
            );

            if(children.rowCount) {
                fail(409,"Reassign or deactivate active sub-agents first");
            }
        }

        await client.query(
            `UPDATE users SET full_name=$2,active=$3,updated_at=now()
             WHERE id=$1`,
            [target,text(b.full_name,150,true),active]
        );

        await client.query(
            `UPDATE agent_profiles SET phone=$2,address=$3,
             area_id=$4,level_id=$5,parent_agent_id=$6,updated_at=now()
             WHERE user_id=$1`,
            [target,phone(b.phone),text(b.address,500),area,level,parent]
        );

        if(old.level_id!==level) {
            await client.query(
                `INSERT INTO agent_level_history
                 (agent_id,old_level_id,new_level_id,changed_by,reason)
                 VALUES($1,$2,$3,$4,$5)`,
                [target,old.level_id,level,actor(req),why]
            );
        }

        if(!active) {
            await client.query(
                `UPDATE sessions SET revoked_at=now()
                 WHERE user_id=$1 AND revoked_at IS NULL`,
                [target]
            );
        }

        await audit(client,req,"AGENT_UPDATED","USER",target,{
            reason:why,previous_active:old.active,
            previous_level:old.level_id,new_level:level
        });
    });

    if(b.active===true) queueApprovedIdentityCard(target,actor(req));
    res.json({message:"Agent updated"});
}));

router.get("/level-history",route(async(req,res)=>{
    const result=await pool.query(
        `SELECT h.id,u.full_name,
                old.name AS previous_level,
                new.name AS new_level,
                a.full_name AS changed_by,
                h.reason,h.created_at
         FROM agent_level_history h
         JOIN users u ON u.id=h.agent_id
         JOIN users a ON a.id=h.changed_by
         LEFT JOIN agent_levels old ON old.id=h.old_level_id
         LEFT JOIN agent_levels new ON new.id=h.new_level_id
         ORDER BY h.created_at DESC LIMIT 500`
    );

    res.json({rows:result.rows});
}));

router.post("/employees",route(async(req,res)=>{
    const b=req.body || {};
    const account=await accountValues(b);
    if(!validBirthDate(b.date_of_birth)) fail(400,"Provide a genuine date of birth");

    const result=await tx(async client=>{
        const designation=await activeReference(
            client,"designations",id(b.designation_id)
        );

        const user=await one(client,
            `INSERT INTO users
             (full_name,email,password_hash,role_code,designation_id,active,date_of_birth)
             VALUES($1,$2,$3,'EMPLOYEE',$4,false,$5::date)
             RETURNING id,full_name,email,active`,
            [...account,designation,b.date_of_birth],"Registration failed"
        );

        const joiningDate = dateValue(b.joining_date);
        if(joiningDate) {
            const {rows:[clock]}=await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today");
            if(joiningDate>clock.today) fail(400,"Joining date must be a genuine past or current date");
            await client.query("INSERT INTO yojana_membership_activation(user_id,activated_on,confirmed_by) VALUES($1,$2,$3)",
                [user.id,joiningDate,actor(req)]);
        }
        const profile=await one(client,
            `INSERT INTO employee_profiles
             (user_id,phone,address,department,joining_date)
             VALUES($1,$2,$3,$4,$5) RETURNING employee_number`,
            [
                user.id,phone(b.phone),text(b.address,500),
                text(b.department,100),dateValue(b.joining_date)
            ],
            "Employee profile creation failed"
        );

        await audit(client,req,"EMPLOYEE_REGISTERED","USER",user.id);

        return {...user,...profile};
    });

    res.status(201).json(result);
}));

router.patch("/employees/:id",route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const why=reason(b.reason);

    await tx(async client=>{
        const old=await one(client,
            `SELECT u.id,u.active,u.designation_id
             FROM users u
             JOIN employee_profiles p ON p.user_id=u.id
             WHERE u.id=$1 AND u.role_code='EMPLOYEE'
             FOR UPDATE OF u,p`,
            [target],"Employee not found"
        );

        const designation=await activeReference(
            client,"designations",id(b.designation_id)
        );

        const active=bool(b.active);

        await client.query(
            `UPDATE users SET full_name=$2,designation_id=$3,
             active=$4,updated_at=now() WHERE id=$1`,
            [target,text(b.full_name,150,true),designation,active]
        );

        await client.query(
            `UPDATE employee_profiles SET phone=$2,address=$3,
             department=$4,joining_date=$5,updated_at=now()
             WHERE user_id=$1`,
            [
                target,phone(b.phone),text(b.address,500),
                text(b.department,100),dateValue(b.joining_date)
            ]
        );

        if(!active) {
            await client.query(
                `UPDATE sessions SET revoked_at=now()
                 WHERE user_id=$1 AND revoked_at IS NULL`,
                [target]
            );
        }

        await audit(client,req,"EMPLOYEE_UPDATED","USER",target,{
            reason:why,previous_designation:old.designation_id,
            previous_active:old.active
        });
    });

    if(b.active===true) queueApprovedIdentityCard(target,actor(req));
    res.json({message:"Employee updated"});
}));

router.post("/designations",route(async(req,res)=>{
    const result=await tx(async client=>{
        const row=await one(client,
            "INSERT INTO designations(name,active) VALUES($1,true) RETURNING *",
            [text(req.body?.name,100,true)],"Creation failed"
        );

        await audit(client,req,"DESIGNATION_CREATED","DESIGNATION",row.id);
        return row;
    });

    res.status(201).json(result);
}));

router.patch("/designations/:id",route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const why=reason(b.reason);

    await tx(async client=>{
        const old=await one(client,
            "SELECT * FROM designations WHERE id=$1 FOR UPDATE",
            [target],"Designation not found"
        );

        const active=bool(b.active);

        if(!active) {
            const assigned=await client.query(
                "SELECT 1 FROM users WHERE designation_id=$1 LIMIT 1",
                [target]
            );

            if(assigned.rowCount) {
                fail(409,"Cannot deactivate an assigned designation");
            }
        }

        await client.query(
            "UPDATE designations SET name=$2,active=$3 WHERE id=$1",
            [target,text(b.name,100,true),active]
        );

        await audit(client,req,"DESIGNATION_UPDATED","DESIGNATION",target,{
            reason:why,previous:old
        });
    });

    res.json({message:"Designation updated"});
}));

router.get("/employee-report",route(async(req,res)=>{
    const result=await pool.query(
        `SELECT COALESCE(d.name,'Unassigned') AS designation,
                count(u.id)::int AS total,
                count(u.id) FILTER(WHERE u.active)::int AS active,
                count(u.id) FILTER(WHERE NOT u.active)::int AS inactive
         FROM designations d
         LEFT JOIN users u ON u.designation_id=d.id
            AND u.role_code='EMPLOYEE'
         GROUP BY d.id,d.name ORDER BY d.name`
    );

    res.json({rows:result.rows});
}));

router.get("/permission-users",adminOnly,route(async(req,res)=>{
    const query=text(req.query.q,200);
    const result=await pool.query(
        `SELECT id,full_name,email,role_code,active
         FROM users WHERE role_code IN ('SUB_ADMIN','EMPLOYEE')
           AND ($1::text IS NULL
                OR strpos(lower(full_name),lower($1))>0
                OR strpos(lower(email),lower($1))>0
                OR id::text=lower($1))
         ORDER BY full_name,id LIMIT 1000`,
        [query]
    );

    res.json({rows:result.rows,searchEnabled:true});
}));

router.get("/permission-catalog",adminOnly,route(async(req,res)=>{
    const result=await pool.query(
        `SELECT code,description FROM permissions
         WHERE code=ANY($1::text[]) ORDER BY code`,
        [managedPermissionCatalog]
    );

    res.json({rows:result.rows});
}));

router.get("/permissions/:id",adminOnly,route(async(req,res)=>{
    const target=id(req.params.id);

    await one(pool,
        `SELECT id FROM users
         WHERE id=$1 AND role_code IN ('SUB_ADMIN','EMPLOYEE')`,
        [target],"Eligible user not found"
    );

    const result=await pool.query(
        `SELECT permission_code,granted_at
         FROM user_permissions
         WHERE user_id=$1 ORDER BY permission_code`,
        [target]
    );

    res.json({rows:result.rows});
}));

router.post("/permissions/:id",adminOnly,route(async(req,res)=>{
    const target=id(req.params.id);
    const b=req.body || {};
    const permission=text(b.permission_code,100,true);
    const action=text(b.action,10,true);
    const why=reason(b.reason);

    if(!managedPermissionCatalog.includes(permission)) {
        fail(403,"Permission is outside the approved permission catalog");
    }

    if(!["GRANT","REVOKE"].includes(action)) {
        fail(400,"Invalid permission action");
    }

    const changed=await tx(async client=>{
        await one(client,
            `SELECT id FROM users WHERE id=$1
             AND role_code IN ('SUB_ADMIN','EMPLOYEE') FOR UPDATE`,
            [target],"Eligible user not found"
        );

        let result;

        if(action==="GRANT") {
            result=await client.query(
                `INSERT INTO user_permissions
                 (user_id,permission_code,granted_by)
                 VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
                [target,permission,actor(req)]
            );
        } else {
            result=await client.query(
                `DELETE FROM user_permissions
                 WHERE user_id=$1 AND permission_code=$2`,
                [target,permission]
            );
        }

        if(!result.rowCount) return false;

        await client.query(
            `INSERT INTO permission_history
             (user_id,permission_code,action,changed_by,reason)
             VALUES($1,$2,$3,$4,$5)`,
            [target,permission,action,actor(req),why]
        );

        await audit(client,req,"PERMISSION_"+action,"USER",target,{
            permission_code:permission,reason:why
        });

        return true;
    });

    res.json({
        changed,
        message:changed?"Permission updated":"No change required"
    });
}));

router.get("/permission-history",adminOnly,route(async(req,res)=>{
    const result=await pool.query(
        `SELECT h.id,u.full_name,h.permission_code,h.action,
                a.full_name AS changed_by,h.reason,h.created_at
         FROM permission_history h
         JOIN users u ON u.id=h.user_id
         JOIN users a ON a.id=h.changed_by
         ORDER BY h.created_at DESC LIMIT 500`
    );

    res.json({rows:result.rows});
}));

export default router;
