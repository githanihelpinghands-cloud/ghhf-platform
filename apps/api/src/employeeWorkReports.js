import {Router} from "express";
import {db} from "./db.js";
import {authenticate,adminOnly} from "./auth.js";

export const workReports=Router();
workReports.use(authenticate);
const idPattern=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const fields=`r.id,r.report_date::text,r.completed_activities,r.pending_responsibilities,r.work_description,r.challenges,
  r.submission_history,r.admin_review,r.authorized_feedback,r.feedback_employee_id,u.full_name,
  EXISTS(SELECT 1 FROM employee_work_report_evidence e WHERE e.report_id=r.id) AS has_evidence`;
const access=`($2='ADMIN' OR ($2='EMPLOYEE' AND (r.employee_id=$1 OR (
  r.feedback_employee_id=$1 AND EXISTS(SELECT 1 FROM user_permissions p WHERE p.user_id=$1
  AND p.permission_code='EMPLOYEE_WORK_REPORT_FEEDBACK')))))`;
function handle(fn){
  return (req,res)=>fn(req,res).catch(error=>{
    if(error.code==="23505") return res.status(409).json({message:"A report already exists for that date"});
    if(["22007","22008"].includes(error.code)) return res.status(400).json({message:"Invalid report date"});
    console.error("Work report operation failed",{code:error.code??"UNEXPECTED"});
    return res.status(500).json({message:"Work report operation could not be completed"});
  });
}

workReports.get("/",handle(async(req,res)=>{
  const page=Number(req.query.page??1);
  if(!Number.isInteger(page)||page<1||page>10000)return res.sendStatus(400);
  const {rows}=await db.query(`SELECT ${fields} FROM employee_work_reports r
    JOIN users u ON u.id=r.employee_id WHERE ${access}
    ORDER BY r.report_date DESC,r.id LIMIT 25 OFFSET $3`,[req.user.id,req.user.role_code,(page-1)*25]);
  res.json({rows});
}));

workReports.post("/",handle(async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE")return res.sendStatus(403);
  const {date,completed,pending,description,challenges,attachment}=req.body??{};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date??"")||typeof completed!=="string"||!completed.trim()||
    [completed,pending,description,challenges].some(value=>value!=null&&(typeof value!=="string"||value.length>5000))) return res.sendStatus(400);
  let bytes=null,mime=null;
  if(attachment!=null){
    if(typeof attachment!=="string"||attachment.length>5_600_000||! /^[A-Za-z0-9+/]+={0,2}$/.test(attachment))return res.sendStatus(400);
    bytes=Buffer.from(attachment,"base64");
    if(bytes.length>4*1024*1024)return res.sendStatus(400);
    const prefix=bytes.subarray(0,8).toString("hex");
    mime=prefix.startsWith("255044462d")?"application/pdf":prefix.startsWith("ffd8ff")?"image/jpeg":
      prefix==="89504e470d0a1a0a"?"image/png":null;
    if(!mime)return res.status(400).json({message:"Evidence must be a PDF, JPEG, or PNG"});
  }
  const {rows:[row]}=await db.query(`WITH submitted AS (
    INSERT INTO employee_work_reports(employee_id,report_date,completed_activities,pending_responsibilities,
      work_description,challenges,submission_history)
    SELECT $1,$2,$3,$4,$5,$6,jsonb_build_array(jsonb_build_object('action','submitted','at',now()))
    WHERE $2::date <= (now() AT TIME ZONE 'Asia/Kolkata')::date RETURNING id
  ), file AS (
    INSERT INTO employee_work_report_evidence(report_id,mime_type,content)
    SELECT id,$7,$8 FROM submitted WHERE $8::bytea IS NOT NULL
  ), event AS (
    INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
    SELECT $1,'EMPLOYEE_REPORT_SUBMITTED','EMPLOYEE_WORK_REPORT',id::text FROM submitted
  ) SELECT id FROM submitted`,[req.user.id,date,completed.trim(),pending??null,description??null,challenges??null,mime,bytes]);
  return row?res.status(201).json(row):res.status(400).json({message:"Report date cannot be in the future"});
}));

workReports.post("/:id/reviewer",adminOnly,handle(async(req,res)=>{
  const {id}=req.params;
  const {employeeId}=req.body??{};
  if(!idPattern.test(id)||!idPattern.test(employeeId??""))return res.sendStatus(400);
  const result=await db.query(`WITH assigned AS (
    UPDATE employee_work_reports r SET feedback_employee_id=$2,updated_at=now(),submission_history=submission_history||
      jsonb_build_array(jsonb_build_object('action','reviewer assigned','at',now()))
    WHERE r.id=$1 AND r.employee_id<>$2 AND EXISTS(SELECT 1 FROM users u JOIN user_permissions p ON p.user_id=u.id
      WHERE u.id=$2 AND u.active AND u.role_code='EMPLOYEE' AND p.permission_code='EMPLOYEE_WORK_REPORT_FEEDBACK') RETURNING id
  ) INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
    SELECT $3,'EMPLOYEE_REPORT_ASSIGNED','EMPLOYEE_WORK_REPORT',id::text,jsonb_build_object('reviewer_id',$2::text) FROM assigned`,
    [id,employeeId,req.user.id]);
  return res.sendStatus(result.rowCount?204:409);
}));

workReports.post("/:id/review",handle(async(req,res)=>{
  const {id}=req.params;
  const {remarks}=req.body??{};
  const admin=req.user.role_code==="ADMIN";
  if(!admin&&req.user.role_code!=="EMPLOYEE")return res.sendStatus(403);
  if(!idPattern.test(id)||typeof remarks!=="string"||!remarks.trim()||remarks.length>5000)return res.sendStatus(400);
  const {rowCount}=await db.query(`WITH reviewed AS (
    UPDATE employee_work_reports r SET
      admin_review=CASE WHEN $2 THEN $3 ELSE admin_review END,
      authorized_feedback=CASE WHEN $2 THEN authorized_feedback ELSE $3 END,
      submission_history=submission_history||jsonb_build_array(jsonb_build_object('action',$5::text,'at',now(),'remarks',$3::text)),
      updated_at=now()
    WHERE id=$1 AND ($2 OR (feedback_employee_id=$4 AND employee_id<>$4 AND EXISTS(
      SELECT 1 FROM user_permissions p WHERE p.user_id=$4 AND p.permission_code='EMPLOYEE_WORK_REPORT_FEEDBACK')))
    RETURNING id
  ) INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
    SELECT $4,$6,'EMPLOYEE_WORK_REPORT',id::text FROM reviewed`,
    [id,admin,remarks.trim(),req.user.id,admin?"admin reviewed":"feedback recorded",admin?"EMPLOYEE_REPORT_REVIEWED":"EMPLOYEE_REPORT_FEEDBACK"]);
  return res.sendStatus(rowCount?204:404);
}));

workReports.get("/:id/evidence",handle(async(req,res)=>{
  if(!idPattern.test(req.params.id))return res.sendStatus(400);
  const {rows:[file]}=await db.query(`SELECT e.content,e.mime_type FROM employee_work_report_evidence e
    JOIN employee_work_reports r ON e.report_id=r.id WHERE e.report_id=$3 AND ${access}`,
    [req.user.id,req.user.role_code,req.params.id]);
  if(!file)return res.sendStatus(404);
  const suffix={"application/pdf":"pdf","image/png":"png","image/jpeg":"jpg"}[file.mime_type];
  return res.set("Cache-Control","no-store").attachment("work-report-evidence."+suffix).type(file.mime_type).send(file.content);
}));
