import {registerSubAdminControl} from "./subAdminControl.js";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {db} from "./db.js";
import {authenticate,adminOnly,protectedAuthentication} from "./auth.js";

const router=express.Router();
const management=express.Router();
const validId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const policy=/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{12,128}$/s;
const fail=(status,message)=>Object.assign(new Error(message),{status});

function handle(handler){
  return async(req,res,next)=>{
    try{await handler(req,res);}
    catch(error){
      if(req.path==="/me" && /^[0-9A-Z]{5}$/.test(error.code))
        console.error(new Date().toISOString(),"GET /api/sub-admin/me SQLSTATE",error.code,error.message.match(/^permission denied for table [a-z_]+$/)?.[0]??"query failed");
      if(error.status)return res.status(error.status).json({message:error.message});
      if(error.constraint==="users_single_sub_admin_idx")return res.status(409).json({message:"The Foundation already has its single Sub-Admin account."});
      if(error.code==="23505")return res.status(409).json({message:"An account with this email already exists."});
      next(error);
    }
  };
}
async function transaction(callback){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const result=await callback(client);
    await client.query("COMMIT");
    return result;
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
}
function audit(client,actor,action,target,metadata={}){
  return client.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
    VALUES($1,$2,'USER',$3,$4)`,[actor,action,target,metadata]);
}
export const subAdminLogin=handle(async(req,res)=>{
  const {email,password}=req.body??{};
  if(typeof email!=="string"||typeof password!=="string"||email.length>254||password.length>128){
    throw fail(400,"Invalid credentials.");
  }
  const address=email.trim();
  let user,sessionId;
  if(protectedAuthentication){
    ({rows:[user]}=await db.query("SELECT * FROM ghhf_auth.login($1,$2)",[address,password]));
    if(user&&user.role_code!=="SUB_ADMIN"){
      await db.query("SELECT ghhf_auth.logout($1,$2)",[user.id,user.session_id]);
      user=null;
    }
    sessionId=user?.session_id;
  } else {
    ({user,sessionId}=await transaction(async client=>{
      const {rows:[matched]}=await client.query(`SELECT id,full_name,email,role_code,password_hash
        FROM users WHERE lower(email)=lower($1) AND role_code='SUB_ADMIN' AND active AND NOT is_deceased
        FOR UPDATE`,[address]);
      if(!matched||!await bcrypt.compare(password,matched.password_hash)){
        await audit(client,null,"SUB_ADMIN_LOGIN_FAILED",null);
        return {};
      }
      const {rows:[session]}=await client.query(`INSERT INTO sessions(user_id,expires_at)
        VALUES($1,NOW()+INTERVAL '8 hours') RETURNING id`,[matched.id]);
      await audit(client,matched.id,"SUB_ADMIN_LOGIN_SUCCESS",matched.id);
      return {user:matched,sessionId:session.id};
    }));
  }
  if(!user)throw fail(401,"Invalid Sub-Admin credentials or inactive account.");
  const {id,full_name,role_code}=user;
  const token=jwt.sign({sid:sessionId},process.env.JWT_SECRET,{subject:id,issuer:"ghhf-v2",algorithm:"HS256",expiresIn:"8h"});
  res.set("Cache-Control","no-store").json({token,user:{id,full_name,email:user.email,role_code}});
});

router.use(authenticate,(req,res,next)=>{
  if(req.user.role_code!=="SUB_ADMIN")return res.status(403).json({message:"Sub-Admin access required."});
  next();
});
let loggedWorkspaceSuccess=false;
router.get("/me",handle(async(req,res)=>{
  if(!loggedWorkspaceSuccess)res.once("finish",()=>{
    if(!loggedWorkspaceSuccess && res.statusCode===200){
      loggedWorkspaceSuccess=true;
      console.info(new Date().toISOString(),"GET /api/sub-admin/me authenticated SUB_ADMIN 200");
    }
  });
  const id=req.user.id;
  const [profile,permissions,history,activity]=await Promise.all([
    db.query(`SELECT u.id,u.full_name,u.email,u.role_code,u.created_at,u.active,u.date_of_birth::text,u.residential_address,
      d.name AS designation,'SA-' || substr(encode(sha256(convert_to(u.id::text,'UTF8')),'hex'),1,32) AS foundation_id
      FROM users u LEFT JOIN designations d ON d.id=u.designation_id WHERE u.id=$1`,[id]),
    db.query(`SELECT p.permission_code,p.granted_at,c.description FROM user_permissions p
      JOIN permissions c ON c.code=p.permission_code WHERE p.user_id=$1 ORDER BY p.permission_code`,[id]),
    db.query(protectedAuthentication
      ? "SELECT permission_code,action,created_at FROM ghhf_auth.sub_admin_history($1,$2)"
      : "SELECT permission_code,action,created_at FROM permission_history WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",
      protectedAuthentication?[id,req.sessionId]:[id]),
    db.query(`SELECT action,created_at FROM audit_logs WHERE actor_id=$1 ORDER BY id DESC LIMIT 30`,[id]),
  ]);
  res.set("Cache-Control","no-store").json({profile:profile.rows[0],permissions:permissions.rows,history:history.rows,activity:activity.rows});
}));
router.get("/sessions",handle(async(req,res)=>{
  const {rows}=await db.query(`SELECT id,created_at,expires_at,id=$2 AS current_session
    FROM sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>NOW() ORDER BY created_at DESC`,[req.user.id,req.sessionId]);
  res.set("Cache-Control","no-store").json({rows});
}));
router.post("/sessions/:id/revoke",handle(async(req,res)=>{
  if(!validId.test(req.params.id))throw fail(404,"Session not found.");
  await transaction(async client=>{
    const change=await client.query(`UPDATE sessions SET revoked_at=NOW()
      WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL`,[req.params.id,req.user.id]);
    if(!change.rowCount)throw fail(404,"Session not found.");
    await audit(client,req.user.id,"SUB_ADMIN_OWN_SESSION_REVOKED",req.user.id);
  });
  res.json({success:true});
}));

function fields(body){
  const name=typeof body?.full_name==="string"?body.full_name.trim():"";
  const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
  const address=typeof body?.residential_address==="string"?body.residential_address.trim():"";
  const dob=typeof body?.date_of_birth==="string"?body.date_of_birth:"";
  if(!name||name.length>120||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||address.length>500){
    throw fail(400,"Enter a valid name, email and optional address.");
  }
  const date=new Date(dob+"T00:00:00Z");
  if(dob&&(!/^\d{4}-\d{2}-\d{2}$/.test(dob)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==dob||date>=new Date())){
    throw fail(400,"Enter a valid date of birth.");
  }
  return [name,email,address||null,dob||null];
}
management.use(authenticate,adminOnly);
registerSubAdminControl(management,{db,handle,transaction,fail,audit});
management.get("/",handle(async(req,res)=>{
  const q=String(req.query.q??"").slice(0,100);
  const {rows}=await db.query(`SELECT id,full_name,email,active,created_at,date_of_birth::text,residential_address
    FROM users WHERE role_code='SUB_ADMIN' AND (strpos(lower(full_name),lower($1))>0 OR strpos(lower(email),lower($1))>0 OR $1='')
    ORDER BY full_name,id LIMIT 100`,[q]);
  res.set("Cache-Control","no-store").json({rows});
}));
management.post("/",handle(async(req,res)=>{
  const values=fields(req.body);
  if(typeof req.body.password!=="string"||!policy.test(req.body.password)||Buffer.byteLength(req.body.password)>72){
    throw fail(400,"Initial password requires at least 12 characters, uppercase, lowercase and a number, up to 72 UTF-8 bytes.");
  }
  const hash=await bcrypt.hash(req.body.password,12);
  const row=await transaction(async client=>{
    const {rows:[user]}=await client.query(`INSERT INTO users(full_name,email,residential_address,date_of_birth,password_hash,role_code,active)
      VALUES($1,$2,$3,$4,$5,'SUB_ADMIN',false) RETURNING id,full_name,email,active`,[...values,hash]);
    await audit(client,req.user.id,"SUB_ADMIN_REGISTERED",user.id);
    return user;
  });
  res.status(201).json(row);
}));
management.patch("/:id",handle(async(req,res)=>{
  if(Object.keys(req.body??{}).some(key=>!["full_name","email","residential_address","date_of_birth"].includes(key)))throw fail(400,"Only permitted profile fields may be edited.");
  if(!validId.test(req.params.id))throw fail(404,"Sub-Admin not found.");
  const values=fields(req.body);
  await transaction(async client=>{
    const update=await client.query(`UPDATE users SET full_name=$2,email=$3,residential_address=$4,date_of_birth=$5,updated_at=NOW()
      WHERE id=$1 AND role_code='SUB_ADMIN'`,[req.params.id,...values]);
    if(!update.rowCount)throw fail(404,"Sub-Admin not found.");
    await audit(client,req.user.id,"SUB_ADMIN_PROFILE_UPDATED",req.params.id);
  });
  res.json({success:true});
}));
management.post("/:id/:action",handle(async(req,res)=>{
  const {id,action}=req.params;
  if(!validId.test(id)||!["activate","deactivate","revoke-sessions","reset-password"].includes(action))throw fail(404,"Sub-Admin operation not found.");
  const reason=typeof req.body?.reason==="string"?req.body.reason.trim():"";
  if(!reason||reason.length>500)throw fail(400,"Enter a reason for this action.");
  const reset=action==="reset-password";
  const password=req.body?.new_password;
  if(reset&&(typeof password!=="string"||!policy.test(password)||Buffer.byteLength(password)>72)){
    throw fail(400,"Choose a password with at least 12 characters, uppercase, lowercase and a number, up to 72 UTF-8 bytes.");
  }
  const hash=reset?await bcrypt.hash(password,12):null;
  await transaction(async client=>{
    const {rows:[account]}=await client.query("SELECT id,is_deceased FROM users WHERE id=$1 AND role_code='SUB_ADMIN' FOR UPDATE",[id]);
    if(!account)throw fail(404,"Sub-Admin not found.");
    if(action==="activate"&&account.is_deceased)throw fail(409,"This account cannot be activated.");
    if(action==="activate"||action==="deactivate")await client.query("UPDATE users SET active=$2,updated_at=NOW() WHERE id=$1",[id,action==="activate"]);
    if(reset)await client.query("UPDATE users SET password_hash=$2,updated_at=NOW() WHERE id=$1",[id,hash]);
    if(action!=="activate")await client.query("UPDATE sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL",[id]);
    await audit(client,req.user.id,"SUB_ADMIN_"+action.toUpperCase().replaceAll("-","_"),id,{reason});
  });
  res.json({success:true});
}));
export {router as subAdminRouter,management as subAdminManagement};
