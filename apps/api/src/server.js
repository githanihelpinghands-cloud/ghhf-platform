import {subAdminLogin,subAdminRouter,subAdminManagement} from "./subAdmin.js";
import notificationCenter from './notificationCenter.js';
import master0607Router from "./master0607.js";
import master05Router from "./master05.js";
import financialRouter from "./financial.js";
import workspaceRouter from "./workspaces.js";
import publicWebsiteRouter from './publicWebsite.js';
import { publicRegistrationRouter, adminRegistrationRouter } from './publicRegistrations.js';
import master17Router, {runDonationScheduler} from "./master17.js";
import deathClaimRouter from "./master19DeathClaim.js";
import agentDashboardRouter from "./agentDashboard.js";
import identityCardsRouter, { retryRegistrationCards } from "./identityCards.js";
import employeeDashboardRouter from "./employeeDashboard.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Redis from "ioredis";
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import { db, audit } from "./db.js";
import { authenticate, adminOnly, protectedAuthentication } from "./auth.js";
import adminProfiles from "./adminProfiles.js";
import adminCollections from "./adminCollections.js";
import { vercelRuntime, verifyManagedRuntime, configuredBrowserOrigins } from './serverlessRuntime.js';

const expectedDatabase=process.env.EXPECTED_DATABASE ||
  (process.env.PORT==="4001"?"ghhf_v2":
   process.env.PORT==="4002"?"ghhf_finance_qa":null);
const expectedRuntimeRole=process.env.EXPECTED_RUNTIME_ROLE;
if(expectedRuntimeRole&&!process.env.EXPECTED_DATABASE&&!vercelRuntime) {
  throw new Error("Restricted runtime requires an explicit database target");
}
if(expectedDatabase && !vercelRuntime) {
  const {rows:[identity]}=await db.query(`
    SELECT current_database() AS database_name, current_user AS effective_role,
           session_user AS login_role, r.rolsuper, r.rolcreaterole, r.rolcreatedb,
           r.rolreplication, r.rolbypassrls,
           EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS has_memberships
    FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
  `);
  if(identity?.database_name!==expectedDatabase) {
    throw new Error("API database target does not match its configured role");
  }
  if(expectedRuntimeRole&&(
    identity.effective_role!==expectedRuntimeRole || identity.login_role!==expectedRuntimeRole ||
    identity.rolsuper || identity.rolcreaterole || identity.rolcreatedb ||
    identity.rolreplication || identity.rolbypassrls || identity.has_memberships
  )) {
    throw new Error("API database login does not match the configured restricted runtime role");
  }
}

const app=express();
const redis=vercelRuntime ? null : new Redis(process.env.REDIS_URL,{
  maxRetriesPerRequest:1
});

redis?.on("error",()=>{});

app.disable("x-powered-by");
app.use(helmet());
if(vercelRuntime)app.set('trust proxy',1);
app.use(cors({origin:vercelRuntime ? (origin,callback)=>{
  try {
    const allowed=configuredBrowserOrigins();
    if(!origin || allowed.has(origin))return callback(null,Boolean(origin));
    return callback(Object.assign(new Error('Browser origin denied'),{status:403}));
  }catch {return callback(Object.assign(new Error('Browser origin configuration unavailable'),{status:503}));}
} : process.env.CLIENT_ORIGIN}));
app.use(express.json({limit:"8mb"}));
if(vercelRuntime)app.use(async(req,res,next)=>{
  try { await verifyManagedRuntime(db.query.bind(db)); }
  catch(error) {
    console.error('Managed database readiness unavailable',{code:error.code, category:error.code || 'NOT_VERIFIED', path:req.path, requestId:req.id});
    return res.status(503).json({message:'Fresh managed database connectivity and configuration are not verified'});
  }
  next();
});

const loginLimiter=rateLimit({
  windowMs:15*60*1000,
  limit:15,
  standardHeaders:true,
  legacyHeaders:false
});

app.use('/api/admin/master05', master05Router);
app.use('/api/admin/master0607', master0607Router);
// Block MEMBER role from all finance routes (no collection/cash custody authority)
app.use('/api/finance', authenticate, (req, res, next) => {
  if (req.user.role_code === "MEMBER") {
    return res.status(403).json({ message: "Members do not have authority to access financial or collection operations." });
  }
  next();
}, financialRouter);
app.use("/api/workspaces", workspaceRouter);
app.use("/api/admin/registrations", adminRegistrationRouter);
const publicWebsiteFlag=process.env.GHHF_PUBLIC_WEBSITE_ENABLED;
if(publicWebsiteFlag==='true'||(publicWebsiteFlag===undefined&&process.env.PORT==='4001'&&expectedDatabase==='ghhf_v2')){
  app.use('/api/public/website',publicWebsiteRouter);
  app.use('/api/public/registrations',publicRegistrationRouter);
}
app.use("/api/master17", master17Router);
app.use("/api/master19", deathClaimRouter);
app.use("/api/notification-center", notificationCenter);
app.use("/api/admin/profiles", adminProfiles);
app.use("/api/admin/collections", authenticate, (req, res, next) => {
  if (req.user.role_code === "MEMBER") {
    return res.status(403).json({ message: "Members do not have authority to access collection operations." });
  }
  next();
}, adminCollections);
app.use("/api/agent", agentDashboardRouter);
app.use("/api/identity-cards", identityCardsRouter);
app.use("/api/employee", employeeDashboardRouter);

app.get("/api/health",async(req,res)=>{
  try {
    const identity=await db.query("SELECT current_database() AS database_name");
    if(!vercelRuntime)await redis.ping();
    res.json({
      status:"ok",
      project:"GHHF",
      database:identity.rows[0].database_name,
      redis:vercelRuntime ? "deferred" : "connected",
      ...(vercelRuntime ? {background_jobs:"deferred",browser_pdf:"deferred",backup_jobs:"deferred"} : {})
    });
  } catch {
    res.status(503).json({status:"unavailable"});
  }
});

app.post("/api/sub-admin/login",loginLimiter,subAdminLogin);
app.use("/api/sub-admin",subAdminRouter);
app.use("/api/admin/sub-admins",subAdminManagement);
app.post("/api/auth/login",loginLimiter,async(req,res)=>{
  const {email,password}=req.body || {};

  if(typeof email!=="string" ||
     typeof password!=="string" ||
     email.length>254 ||
     password.length>128) {
    return res.status(400).json({message:"Invalid credentials"});
  }

  let user;
  let sessionId;
  if(protectedAuthentication) {
    ({ rows: [user] }=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[email,password]));
    if(!user) return res.status(401).json({message:"Invalid credentials"});
    if(user.role_code==="SUB_ADMIN"){
      await db.query("SELECT ghhf_auth.logout($1,$2)",[user.id,user.session_id]);
      return res.status(403).json({message:"Use the dedicated Sub-Admin portal."});
    }
    sessionId=user.session_id;
  } else {
    ({rows:[user]}=await db.query(
      "SELECT id,full_name,email,role_code,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND active=TRUE",
      [email.trim()]
    ));
    if(!user || !(await bcrypt.compare(password,user.password_hash))){
      await audit(null,"LOGIN_FAILED");
      return res.status(401).json({message:"Invalid credentials"});
    }
    if(user.role_code==="SUB_ADMIN")return res.status(403).json({message:"Use the dedicated Sub-Admin portal."});
    const {rows:[session]}=await db.query(
      `INSERT INTO sessions(user_id,expires_at)
       VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[user.id]);
    sessionId=session.id;
    await audit(user.id,"LOGIN_SUCCESS");
  }

  const token=jwt.sign(
    {sid:sessionId},
    process.env.JWT_SECRET,
    {
      subject:user.id,
      issuer:"ghhf-v2",
      algorithm:"HS256",
      expiresIn:"8h"
    }
  );

  res.json({
    token,
    user:{
      id:user.id,
      full_name:user.full_name,
      email:user.email,
      role_code:user.role_code
    }
  });
});

// Dedicated Agent Portal login. Only AGENT accounts may authenticate here.
// ADMIN, SUB_ADMIN, EMPLOYEE, MEMBER and SUB_AGENT are rejected at the backend.
app.post("/api/agent/login",loginLimiter,async(req,res)=>{
  const {email,password}=req.body || {};

  if(typeof email!=="string" ||
     typeof password!=="string" ||
     email.length>254 ||
     password.length>128) {
    return res.status(400).json({message:"Invalid credentials"});
  }

  let user;
  let sessionId;
  if(protectedAuthentication) {
    ({ rows: [user] }=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[email,password]));
    if(!user) return res.status(401).json({message:"Invalid credentials"});
    sessionId=user.session_id;
  } else {
    ({rows:[user]}=await db.query(
      "SELECT id,full_name,email,role_code,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND active=TRUE",
      [email.trim()]
    ));
    if(!user || !(await bcrypt.compare(password,user.password_hash))){
      await audit(null,"LOGIN_FAILED");
      return res.status(401).json({message:"Invalid credentials"});
    }
    const {rows:[session]}=await db.query(
      `INSERT INTO sessions(user_id,expires_at)
       VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[user.id]);
    sessionId=session.id;
    await audit(user.id,"LOGIN_SUCCESS");
  }

  if(!["AGENT","SUB_AGENT"].includes(user.role_code)) {
    return res.status(403).json({message:"This portal is restricted to Agent and Sub-Agent accounts"});
  }

  const token=jwt.sign(
    {sid:sessionId},
    process.env.JWT_SECRET,
    {
      subject:user.id,
      issuer:"ghhf-v2",
      algorithm:"HS256",
      expiresIn:"8h"
    }
  );

  res.json({
    token,
    user:{
      id:user.id,
      full_name:user.full_name,
      email:user.email,
      role_code:user.role_code
    }
  });
});

app.get("/api/auth/me",authenticate,(req,res)=>{
  res.json(req.user);
});

// Dedicated Sub-Agent Portal login. Only SUB_AGENT accounts may authenticate.
app.post("/api/sub-agent/login",loginLimiter,async(req,res)=>{
  const {email,password}=req.body || {};
  if(typeof email!=="string" || typeof password!=="string" || email.length>254 || password.length>128) {
    return res.status(400).json({message:"Invalid credentials"});
  }
  let user; let sessionId;
  if(protectedAuthentication) {
    ({ rows: [user] }=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[email,password]));
    if(!user) return res.status(401).json({message:"Invalid credentials"});
    sessionId=user.session_id;
  } else {
    ({rows:[user]}=await db.query(
      "SELECT id,full_name,email,role_code,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND active=TRUE",
      [email.trim()]
    ));
    if(!user || !(await bcrypt.compare(password,user.password_hash))){
      await audit(null,"LOGIN_FAILED");
      return res.status(401).json({message:"Invalid credentials"});
    }
    const {rows:[session]}=await db.query(
      `INSERT INTO sessions(user_id,expires_at) VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[user.id]);
    sessionId=session.id;
    await audit(user.id,"LOGIN_SUCCESS");
  }
  if(user.role_code!=="SUB_AGENT") {
    return res.status(403).json({message:"This portal is restricted to Sub-Agent accounts"});
  }
  const token=jwt.sign({sid:sessionId}, process.env.JWT_SECRET, {
    subject:user.id, issuer:"ghhf-v2", algorithm:"HS256", expiresIn:"8h"
  });
  res.json({ token, user:{ id:user.id, full_name:user.full_name, email:user.email, role_code:user.role_code } });
});

// Dedicated Employee Portal login. Only EMPLOYEE accounts may authenticate.
// ADMIN, AGENT, SUB_AGENT, SUB_ADMIN and MEMBER are rejected at the backend.
app.post("/api/employee/login",loginLimiter,async(req,res,next)=>{
  try{
  const {email,password}=req.body || {};
  if(typeof email!=="string" || typeof password!=="string" || email.length>254 || password.length>128) {
    return res.status(400).json({message:"Invalid credentials"});
  }
  let user; let sessionId;
  if(protectedAuthentication) {
    ({ rows: [user] }=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[email,password]));
    if(!user) return res.status(401).json({message:"Invalid credentials"});
    sessionId=user.session_id;
  } else {
    ({rows:[user]}=await db.query(
      "SELECT id,full_name,email,role_code,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND active=TRUE",
      [email.trim()]
    ));
    if(!user || !(await bcrypt.compare(password,user.password_hash))){
      await audit(null,"LOGIN_FAILED");
      return res.status(401).json({message:"Invalid credentials"});
    }
    if(user.role_code!=="EMPLOYEE") {
      return res.status(403).json({message:"This portal is restricted to Employee accounts"});
    }
    const {rows:[session]}=await db.query(
      `INSERT INTO sessions(user_id,expires_at) VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[user.id]);
    sessionId=session.id;
    await audit(user.id,"LOGIN_SUCCESS");
  }
  if(user.role_code!=="EMPLOYEE") {
    return res.status(403).json({message:"This portal is restricted to Employee accounts"});
  }
  const token=jwt.sign({sid:sessionId}, process.env.JWT_SECRET, {
    subject:user.id, issuer:"ghhf-v2", algorithm:"HS256", expiresIn:"8h"
  });
  res.json({ token, user:{ id:user.id, full_name:user.full_name, email:user.email, role_code:user.role_code } });
  }catch(error){next(error);}
});

// Dedicated Member Portal login. Only MEMBER accounts may authenticate.
// ADMIN, SUB_ADMIN, AGENT, SUB_AGENT and EMPLOYEE are rejected at the backend.
app.post("/api/member/login",loginLimiter,async(req,res,next)=>{
  try{
  const {email,password}=req.body || {};
  if(typeof email!=="string" || typeof password!=="string" || email.length>254 || password.length>128) {
    return res.status(400).json({message:"Invalid credentials"});
  }
  let user; let sessionId;
  if(protectedAuthentication) {
    ({ rows: [user] }=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[email,password]));
    if(!user) return res.status(401).json({message:"Invalid credentials"});
    sessionId=user.session_id;
  } else {
    ({rows:[user]}=await db.query(
      "SELECT id,full_name,email,role_code,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND active=TRUE",
      [email.trim()]
    ));
    if(!user || !(await bcrypt.compare(password,user.password_hash))){
      await audit(null,"LOGIN_FAILED");
      return res.status(401).json({message:"Invalid credentials"});
    }
    if(user.role_code!=="MEMBER") {
      return res.status(403).json({message:"This portal is restricted to Member accounts"});
    }
    const {rows:[session]}=await db.query(
      `INSERT INTO sessions(user_id,expires_at) VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[user.id]);
    sessionId=session.id;
    await audit(user.id,"LOGIN_SUCCESS");
  }
  if(user.role_code!=="MEMBER") {
    return res.status(403).json({message:"This portal is restricted to Member accounts"});
  }
  const token=jwt.sign({sid:sessionId}, process.env.JWT_SECRET, {
    subject:user.id, issuer:"ghhf-v2", algorithm:"HS256", expiresIn:"8h"
  });
  res.json({ token, user:{ id:user.id, full_name:user.full_name, email:user.email, role_code:user.role_code } });
  }catch(error){next(error);}
});

app.post("/api/auth/logout",authenticate,async(req,res)=>{
  if(protectedAuthentication) {
    await db.query("SELECT ghhf_auth.logout($1,$2)",[req.user.id,req.sessionId]);
    return res.json({success:true});
  }
  await db.query(
    "UPDATE sessions SET revoked_at=NOW() WHERE id=$1",
    [req.sessionId]
  );
  await audit(req.user.id,"LOGOUT");
  res.json({success:true});
});

app.post("/api/auth/change-password",authenticate,async(req,res,next)=>{
  try {
    const currentPassword=req.body?.current_password;
    const newPassword=req.body?.new_password;
    if(typeof currentPassword!=="string"||typeof newPassword!=="string") {
      return res.status(400).json({message:"Current and new passwords are required"});
    }
    if(
      newPassword.length<12 ||
      Buffer.byteLength(newPassword,"utf8")>72 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      return res.status(400).json({
        message:"New password requires 12+ characters, uppercase, lowercase and a number"
      });
    }
    if(protectedAuthentication) {
      const {rows:[result]}=await db.query(
        "SELECT ghhf_auth.change_password($1,$2,$3,$4) AS status",
        [req.user.id,req.sessionId,currentPassword,newPassword]
      );
      if(result.status==="DENIED") return res.status(403).json({message:"Current password is incorrect"});
      if(result.status!=="CHANGED") return res.status(400).json({message:"Choose a different password meeting the password policy"});
      return res.json({success:true,message:"Password changed; other sessions were signed out"});
    }
    const user=await db.query(
      "SELECT password_hash FROM users WHERE id=$1 AND active=TRUE",
      [req.user.id]
    );
    if(!user.rowCount || !(await bcrypt.compare(currentPassword,user.rows[0].password_hash))) {
      return res.status(403).json({message:"Current password is incorrect"});
    }
    if(await bcrypt.compare(newPassword,user.rows[0].password_hash)) {
      return res.status(400).json({message:"New password must differ from current password"});
    }
    const hash=await bcrypt.hash(newPassword,12);
    const client=await db.connect();
    try {
      await client.query("BEGIN");
      const changed=await client.query(
        "UPDATE users SET password_hash=$2,updated_at=NOW() WHERE id=$1 AND active AND password_hash=$3",
        [req.user.id,hash,user.rows[0].password_hash]
      );
      if(!changed.rowCount){
        await client.query("ROLLBACK");
        return res.status(409).json({message:"Password changed during this request. Sign in again."});
      }
      await client.query(
        "UPDATE sessions SET revoked_at=NOW() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL",
        [req.user.id,req.sessionId]
      );
      await client.query(
        `INSERT INTO audit_logs(actor_id,action,metadata)
         VALUES($1,'PASSWORD_CHANGED','{}'::jsonb)`,
        [req.user.id]
      );
      await client.query("COMMIT");
    } catch(error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    res.json({success:true,message:"Password changed; other sessions were signed out"});
  } catch(error) {
    next(error);
  }
});

const privateBackupRoot=fileURLToPath(
  new URL("../../../storage/private/backups/",import.meta.url)
);

function runCommand(command,args,{inputPath}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{windowsHide:true,stdio:["pipe","ignore","ignore"]});
    if(inputPath) {
      const input=createReadStream(inputPath);
      input.pipe(child.stdin);
      input.on("error",reject);
    } else {
      child.stdin.end();
    }
    child.on("error",reject);
    child.on("close",code=>{
      if(code===0)resolve();
      else reject(new Error("Backup validation process failed"));
    });
  });
}

app.get("/api/admin/backups",authenticate,adminOnly,async(req,res,next)=>{
  try {
    const result=await db.query(
      `SELECT id,file_name,sha256,size_bytes,status,created_at
       FROM admin_backup_records ORDER BY created_at DESC LIMIT 100`
    );
    res.json({rows:result.rows});
  } catch(error) {
    next(error);
  }
});

app.post("/api/admin/backups",authenticate,adminOnly,async(req,res,next)=>{
  if(vercelRuntime)return res.status(501).json({message:'Backup execution is deferred pending serverless qualification'});
  const backupId=randomUUID();
  const fileName=`ghhf_${new Date().toISOString().replace(/[:.]/g,"-")}_${backupId}.dump`;
  const target=path.join(privateBackupRoot,fileName);
  try {
    const identity=await db.query("SELECT current_database() AS database_name");
    const databaseName=identity.rows[0].database_name;
    if(!/^[a-z0-9_]+$/i.test(databaseName)) {
      return res.status(409).json({message:"Database identifier is not eligible for backup"});
    }
    await mkdir(privateBackupRoot,{recursive:true});
    const container=process.env.POSTGRES_CONTAINER || "ghhf-v2-postgres-1";
    const dump=spawn("docker",[
      "exec",container,"pg_dump","-U","ghhf_owner","-d",databaseName,
      "--format=custom","--no-owner"
    ],{windowsHide:true,stdio:["ignore","pipe","ignore"]});
    const output=createWriteStream(target,{flags:"wx"});
    const streamPromise=pipeline(dump.stdout,output);
    const exitPromise=new Promise((resolve,reject)=>{
      dump.on("error",reject);
      dump.on("close",code=>code===0?resolve():reject(new Error("Database backup process failed")));
    });
    await Promise.all([streamPromise,exitPromise]);
    const details=await stat(target);
    if(details.size<100) throw new Error("Database backup is unexpectedly small");
    const hash=createHash("sha256");
    for await(const chunk of createReadStream(target)) hash.update(chunk);
    const digest=hash.digest("hex");
    await runCommand("docker",["exec","-i",container,"pg_restore","--list"],{inputPath:target});
    const result=await db.query(
      `INSERT INTO admin_backup_records
       (file_name,storage_path,sha256,size_bytes,status,created_by)
       VALUES($1,$2,$3,$4,'VERIFIED',$5)
       RETURNING id,file_name,sha256,size_bytes,status,created_at`,
      [fileName,target,digest,details.size,req.user.id]
    );
    await audit(req.user.id,"DATABASE_BACKUP_CREATED",{
      backup_id:result.rows[0].id,sha256:digest,size_bytes:details.size
    });
    res.status(201).json(result.rows[0]);
  } catch(error) {
    await unlink(target).catch(()=>{});
    next(error);
  }
});

app.get("/api/admin/backups/:id/download",authenticate,adminOnly,async(req,res,next)=>{
  if(vercelRuntime)return res.status(501).json({message:'Filesystem backup downloads are deferred pending serverless qualification'});
  try {
    const result=await db.query(
      `SELECT file_name,storage_path,size_bytes,sha256
       FROM admin_backup_records WHERE id=$1 AND status='VERIFIED'`,
      [req.params.id]
    );
    if(!result.rowCount) return res.status(404).json({message:"Verified backup not found"});
    const backup=result.rows[0];
    if(path.dirname(path.resolve(backup.storage_path))!==path.resolve(privateBackupRoot)) {
      return res.status(409).json({message:"Backup path failed validation"});
    }
    res.set({
      "Content-Type":"application/octet-stream",
      "Content-Length":String(backup.size_bytes),
      "Content-Disposition":`attachment; filename="${backup.file_name.replace(/["\\\r\n]/g,"_")}"`,
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
      ETag:`"${backup.sha256}"`
    });
    createReadStream(backup.storage_path).pipe(res);
  } catch(error) {
    next(error);
  }
});

app.get("/api/admin/overview",authenticate,adminOnly,async(req,res)=>{
  const result=await db.query(`
    SELECT
      COUNT(*)::int AS total_users,
      COUNT(*) FILTER(WHERE role_code='MEMBER')::int AS members,
      COUNT(*) FILTER(WHERE role_code='AGENT')::int AS agents,
      COUNT(*) FILTER(WHERE role_code='SUB_AGENT')::int AS sub_agents,
      COUNT(*) FILTER(WHERE role_code='EMPLOYEE')::int AS employees,
      COUNT(*) FILTER(WHERE active)::int AS active_users
    FROM users
  `);
  res.json(result.rows[0]);
});

app.get("/api/admin/users",authenticate,adminOnly,async(req,res)=>{
  const result=await db.query(`
    SELECT id,full_name,email,role_code,active,created_at
    FROM users ORDER BY created_at DESC LIMIT 100
  `);
  res.json(result.rows);
});

app.get("/api/admin/designations",authenticate,adminOnly,async(req,res)=>{
  const result=await db.query(
    "SELECT id,name,active FROM designations ORDER BY name"
  );
  res.json(result.rows);
});

app.get("/api/admin/roles",authenticate,adminOnly,async(req,res)=>{
  const result=await db.query("SELECT * FROM roles ORDER BY code");
  res.json(result.rows);
});

app.get("/api/admin/features",authenticate,adminOnly,async(req,res)=>{
  const result=await db.query("SELECT * FROM feature_flags ORDER BY code");
  res.json(result.rows);
});

app.get("/api/admin/runtime-identity",authenticate,adminOnly,async(req,res)=>{
  const {rows:[identity]}=await db.query("SELECT current_database() AS database, current_user, session_user");
  res.json(identity);
});

app.get("/api/member/overview",authenticate,async(req,res)=>{
  if(req.user.role_code!=="MEMBER") return res.status(403).json({message:"Member self-service overview only"});
  const {rows:[mp]}=await db.query(
    `SELECT mp.membership_number, mp.phone, mp.date_of_birth, mp.address, mp.district, mp.state, mp.postal_code,
            mp.created_at AS activation_date, u.full_name, u.email, u.created_at AS joining_date,
            mv.status AS verification_status
     FROM member_profiles mp
     JOIN users u ON u.id=mp.user_id
     LEFT JOIN member_verifications mv ON mv.user_id=mp.user_id
     WHERE mp.user_id=$1`,[req.user.id]);
  if(!mp) return res.status(404).json({message:"Member profile not found"});
  const fullAddress = [mp.address, mp.district, mp.state, mp.postal_code].filter(Boolean).join(", ");
  const status = mp.verification_status === "VERIFIED" ? "ACTIVE" : "PENDING_VERIFICATION";
  const {rows:[stats]} = await db.query(`SELECT
    (SELECT count(*)::int FROM financial_donations WHERE donor_user_id=$1 AND status='APPROVED') AS donations_approved,
    (SELECT count(*)::int FROM yojana_applications WHERE applicant_id=$1 AND status IN ('PENDING','SUBMITTED')) AS pending_applications,
    (SELECT count(*)::int FROM donation_requests WHERE requester_id=$1 AND status='PENDING') AS active_donation_requests`,[req.user.id]);
  const schemes = await db.query(`SELECT scheme_key AS id,title AS name,description,
    CASE scheme_key
      WHEN 'BETI_PADHAO' THEN 'Eligible daughter aged 3?12 ? 6 months verified membership'
      WHEN 'SHAADI' THEN 'Minimum 9 months verified membership ? Apply before marriage'
      ELSE 'Foundation scheme ? Verify eligibility'
    END AS eligibility,'AVAILABLE' AS status
    FROM yojana_schemes WHERE status='ACTIVE' ORDER BY title`);
  const recentActivity = await db.query(
    `SELECT id, 'donation' AS type, reference AS title, created_at AS date, status, amount
     FROM financial_donations WHERE donor_user_id=$1
     ORDER BY date DESC LIMIT 10`,[req.user.id]);
  res.json({
    membership: {
      status,
      number: mp.membership_number,
      activation_date: mp.activation_date,
      joining_date: mp.joining_date,
    },
    profile: {
      full_name: mp.full_name,
      email: mp.email,
      phone: mp.phone,
      date_of_birth: mp.date_of_birth,
      address: fullAddress,
      gender: null,
    },
    stats: {
      donations_approved: stats.donations_approved || 0,
      pending_applications: stats.pending_applications || 0,
      active_donation_requests: stats.active_donation_requests || 0,
      donations_approved: stats.donations_approved || 0,
      pending_applications: stats.pending_applications || 0,
      active_donation_requests: stats.active_donation_requests || 0,
    },
    recentActivity: recentActivity.rows,
    schemes: schemes.rows,
  });
});

app.get("/api/member/claim-eligibility",authenticate,async(req,res)=>{
  if(req.user.role_code!=="MEMBER") return res.status(403).json({message:"Member self-service eligibility only"});
  const {rows:[mp]}=await db.query(
    `SELECT mp.created_at AS activation_date, mv.status AS verification_status
     FROM member_profiles mp
     LEFT JOIN member_verifications mv ON mv.user_id=mp.user_id
     WHERE mp.user_id=$1`,[req.user.id]);
  if(!mp) return res.status(404).json({message:"Member profile not found"});
  const activation=mp.activation_date?new Date(mp.activation_date):null;
  const verified=mp.verification_status==="VERIFIED" && !!activation;
  const requiredMonths=9;
  let eligibilityDate=null, remainingMonths=0, remainingDays=0, progress=0, eligible=false;
  if(verified){
    eligibilityDate=new Date(activation);
    eligibilityDate.setMonth(eligibilityDate.getMonth()+requiredMonths);
    const now=new Date();
    const diffMs=eligibilityDate-now;
    eligible=diffMs<=0;
    remainingDays=Math.ceil(diffMs/(1000*60*60*24));
    remainingMonths=Math.max(0,Math.floor(remainingDays/30));
    progress=verified?Math.min(100,Math.round(((now-activation)/(eligibilityDate-activation))*100)):0;
  }
  res.json({
    eligible,
    role:"MEMBER",
    verification_status:mp.verification_status,
    activation_date:activation?activation.toISOString().slice(0,10):null,
    required_months:requiredMonths,
    eligibility_date:eligibilityDate?eligibilityDate.toISOString().slice(0,10):null,
    remaining_months:remainingMonths,
    remaining_days:verified?Math.max(0,remainingDays):null,
    progress_percentage:verified?progress:0,
    reason:eligible?"ELIGIBLE":verified?"MEMBERSHIP_WAITING_PERIOD":"MEMBERSHIP_VERIFICATION_PENDING"
  });
});

app.use((req,res)=>{
  res.status(404).json({message:"Endpoint not implemented"});
});

app.use((err,req,res,next)=>{
  if(vercelRuntime && err.code==='WORKLOAD_DEFERRED')return res.status(501).json({message:err.message});
  if(vercelRuntime && [403,503].includes(err.status))return res.status(err.status).json({message:err.status===403?'Browser origin denied':'Service configuration unavailable'});
  if(err.type==="entity.too.large")return res.status(413).json({message:"Upload exceeds the allowed size"});
  if(err.type==="entity.parse.failed")return res.status(400).json({message:"Invalid JSON request"});
  if(req.path==="/api/employee/login")console.error("Employee login failed",{code:typeof err.code==="string"?err.code:"UNEXPECTED"});
  else console.error(err.message);
  res.status(500).json({message:"Internal server error"});
});

const port=Number(process.env.PORT);
if(!vercelRuntime) {
app.listen(port,"127.0.0.1",()=>{
  console.log(`GHHF API running at http://localhost:${port}/api`);
});

async function retryEmployeeCards() {
  try { await retryRegistrationCards(); }
  catch (error) { console.error("Employee identity card retry failed",{code:error.code || error.name}); }
  finally { setTimeout(retryEmployeeCards,60_000).unref(); }
}
setTimeout(retryEmployeeCards,60_000).unref();

if(!protectedAuthentication) {
  const runScheduler=()=>runDonationScheduler(redis).catch(error=>{
    console.error("Donation scheduler cycle failed",error.message);
  });
  const donationSchedulerTimer=setInterval(runScheduler,60_000);
  donationSchedulerTimer.unref();
  runScheduler();
}
}

export default app;
