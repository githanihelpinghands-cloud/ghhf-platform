import { validBirthDate } from "./cardProfileFields.js";
import { issueApprovedIdentityCard, issueRegistrationCard, recordRegistrationCardRequest } from "./identityCards.js";
import express from "express";
import { db } from "./db.js";
import { authenticate, adminOnly, protectedAuthentication } from "./auth.js";
import bcrypt from "bcryptjs";
import {createHash,randomUUID} from "node:crypto";

import {submitLeave,approveLeave} from "./employeeLeaveWorkflow.js";
import {workReports} from "./employeeWorkReports.js";

const router = express.Router();
router.use("/work-reports",workReports);


// ============================================================================
// EMPLOYEE PROFILE & DASHBOARD
// ============================================================================

// Get employee dashboard overview
router.get("/dashboard/overview", authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.role_code;

    if (role !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }

    const { rows: [profile] } = await db.query(
      "SELECT * FROM employee_profiles WHERE user_id = $1",
      [userId]
    );

    const { rows: [user] } = await db.query(
      "SELECT id, full_name, email, role_code, designation_id, active FROM users WHERE id = $1",
      [userId]
    );

    let designationName = null;
    if (user.designation_id) {
      const { rows: [desig] } = await db.query(
        "SELECT name FROM designations WHERE id = $1",
        [user.designation_id]
      );
      if (desig) designationName = desig.name;
    }

    const { rows: [taskStats] } = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'assigned') as assigned,
        COUNT(*) FILTER (WHERE status = 'in_progress') as in_progress,
        COUNT(*) FILTER (WHERE status = 'submitted_for_approval') as submitted,
        COUNT(*) FILTER (WHERE status = 'completed') as completed,
        COUNT(*) as total
      FROM employee_tasks WHERE assigned_to = $1
    `, [userId]);

    const { rows: [attendanceStats] } = await db.query(`
      SELECT
        COUNT(*) as total_records,
        COUNT(*) FILTER (WHERE attendance_status = 'present') as present_count,
        COUNT(*) FILTER (WHERE attendance_status = 'pending') as pending_count,
        SUM(calculated_work_minutes) FILTER (WHERE verification_actor_id IS NOT NULL) as total_work_minutes,
        SUM(calculated_overtime_minutes) FILTER (WHERE verification_actor_id IS NOT NULL) as total_overtime_minutes
      FROM employee_attendance
      WHERE user_id = $1 AND attendance_date >= CURRENT_DATE - INTERVAL '30 days'
    `, [userId]);

    const { rows: [attendanceToday] } = await db.query(
      "SELECT attendance_status, check_in, check_out FROM employee_attendance WHERE user_id = $1 AND attendance_date = (now() AT TIME ZONE 'Asia/Kolkata')::date",
      [userId]
    );

    const { rows: [leave] } = await db.query(`
      WITH month AS (
        SELECT date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')::date AS starts
      ), applicable AS (
        SELECT DISTINCT ON(p.leave_type_id) p.leave_type_id,p.monthly_allowance
        FROM employee_leave_policies p JOIN employee_leave_types t ON t.id=p.leave_type_id AND t.active
        WHERE p.active AND (p.employee_id=$1 OR p.employee_id IS NULL)
          AND p.effective_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date
          AND (p.effective_to IS NULL OR p.effective_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date)
        ORDER BY p.leave_type_id,p.employee_id NULLS LAST,p.effective_from DESC,p.id DESC
      ), usage AS (
        SELECT r.leave_type_id,sum(x.days) FILTER (WHERE r.status='approved') AS approved,
          sum(x.days) FILTER (WHERE r.status='pending') AS pending
        FROM employee_leave_requests r JOIN employee_leave_allocations x ON x.request_id=r.id CROSS JOIN month
        WHERE r.employee_id=$1 AND x.period=month.starts
        GROUP BY r.leave_type_id
      )
      SELECT sum(p.monthly_allowance)::integer AS allowance,coalesce(sum(u.approved),0)::float AS approved,
        coalesce(sum(u.pending),0)::float AS pending,
        sum(greatest(0,p.monthly_allowance-coalesce(u.approved,0)))::float AS remaining
      FROM applicable p LEFT JOIN usage u USING(leave_type_id)
    `,[userId]);


    const { rows: [salary] } = await db.query(`
      SELECT * FROM employee_salary_records
      WHERE employee_id = $1 AND approval_status = 'approved'
      ORDER BY salary_month DESC
      LIMIT 1
    `, [userId]);

    const {rows: workforce} = await db.query(`
      WITH days AS (
        SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date - offset_days)::date AS day
        FROM generate_series(29, 0, -1) offset_days
      ), task_days AS (
        SELECT (final_approval_at AT TIME ZONE 'Asia/Kolkata')::date AS day,count(*)::integer AS completed
        FROM employee_tasks WHERE assigned_to=$1 AND status='completed' AND final_approval_at IS NOT NULL
        GROUP BY 1
      )
      SELECT days.day::text, coalesce(task_days.completed,0) AS completed,
        coalesce(attendance.calculated_work_minutes,0) AS work_minutes
      FROM days LEFT JOIN task_days USING(day)
      LEFT JOIN employee_attendance attendance ON attendance.user_id=$1 AND attendance.attendance_date=days.day
      ORDER BY days.day
    `,[userId]);
    const {rows: missionQueue} = await db.query(`
      SELECT id,task_title,status,deadline FROM employee_tasks
      WHERE assigned_to=$1 AND status IN ('assigned','accepted','in_progress','returned_for_correction')
      ORDER BY deadline,id LIMIT 6
    `,[userId]);

    res.json({
      workforce,
      missionQueue,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role_code: user.role_code,
        designation_id: user.designation_id,
        designation_name: designationName,
        employee_id: profile?.employee_number,
        department: profile?.department,
        joining_date: profile?.joining_date,
        employment_status: profile ? (user.active ? "active" : "inactive") : null,
        phone: profile?.phone,
        address: profile?.address
      },
      taskCompletionPercentage: taskStats.total > 0 ? Math.round((taskStats.completed / taskStats.total) * 100) : 0,
      attendancePercentage: attendanceStats.total_records > 0 ? Math.round((attendanceStats.present_count / attendanceStats.total_records) * 100) : 0,
      targetAchievementPercentage: null,
      todayStats: {
        approvedTasks: taskStats.completed || 0,
        pendingTasks: taskStats.submitted || 0,
        completedTasks: workforce.at(-1)?.completed ?? 0,
        totalTasks: taskStats.total || 0
      },
      attendance: {
        status: attendanceToday?.attendance_status ?? 'unrecorded',
        date: workforce.at(-1)?.day ?? null,
        checkIn: attendanceToday?.check_in ?? null,
        checkOut: attendanceToday?.check_out ?? null,
        workingMinutes: Number(attendanceStats.total_work_minutes ?? 0),
        overtimeMinutes: Number(attendanceStats.total_overtime_minutes ?? 0),
        workingHours: Math.round((attendanceStats.total_work_minutes || 0) / 60),
        overtime: Math.round((attendanceStats.total_overtime_minutes || 0) / 60)
      },
      tasks: {
        assigned: taskStats.assigned || 0,
        inProgress: taskStats.in_progress || 0,
        completed: taskStats.completed || 0,
        pending: taskStats.submitted || 0
      },
      leaveBalance: {
        monthlyAllowance: leave.allowance,
        used: leave.approved,
        pending: leave.pending,
        remaining: leave.remaining
      },
      salarySummary: salary ? {
        basic: salary.basic_salary,
        allowances: salary.allowances,
        incentives: salary.approved_incentive_components,
        deductions: salary.recorded_deductions,
        gross: salary.gross_earnings,
        net: salary.net_earnings
      } : null
    });
  } catch (e) {
    console.error("Dashboard overview error:", e);
    res.status(500).json({ message: "Failed to load dashboard overview" });
  }
});

// Get employee profile
router.get("/profile", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { rows: [profile] } = await db.query(`
      SELECT u.id, u.full_name, u.email, u.role_code, u.designation_id,
             d.name AS designation_name, ap.employee_number, ap.phone,
             ap.address, ap.department, ap.joining_date::text,
             ap.created_at, ap.updated_at,
             CASE WHEN u.active THEN 'active' ELSE 'inactive' END AS employment_status
      FROM users u
      LEFT JOIN designations d ON d.id = u.designation_id
      LEFT JOIN employee_profiles ap ON ap.user_id = u.id
      WHERE u.id = $1
    `, [req.user.id]);

    if (!profile) {
      return res.status(404).json({ message: "Employee profile not found" });
    }

    res.json({ profile });
  } catch (e) {
    console.error("Profile error:", e);
    res.status(500).json({ message: "Failed to load profile" });
  }
});

// Get employee permissions
router.get("/permissions", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { rows } = await db.query(`
      SELECT p.code, p.description
      FROM user_permissions up
      JOIN permissions p ON p.code = up.permission_code
      WHERE up.user_id = $1
    `, [req.user.id]);
    res.json({ permissions: rows.map(r => r.code) });
  } catch (e) {
    console.error("Permissions error:", e);
    res.status(500).json({ message: "Failed to load permissions" });
  }
});

// ============================================================================
// EMPLOYEE ATTENDANCE
// ============================================================================

router.post("/attendance/submit", authenticate, async (req,res) => {
  const {employeeId, event, photo, latitude, longitude, accuracy} = req.body ?? {};
  const officer = employeeId != null;
  const userId = officer ? employeeId : req.user.id;
  if (!uuid.test(userId) || !["check_in","check_out"].includes(event) ||
      !Number.isFinite(latitude) || Math.abs(latitude)>90 ||
      !Number.isFinite(longitude) || Math.abs(longitude)>180 ||
      !Number.isFinite(accuracy) || accuracy<0 ||
      typeof photo !== "string" || photo.length>5_600_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) {
    return res.status(400).json({message:"A photograph and browser location are required for each attendance event"});
  }
  const bytes=Buffer.from(photo,"base64");
  const isJpeg=bytes.subarray(0,3).equals(Buffer.from("ffd8ff","hex"));
  const isPng=bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"));
  if (bytes.length>4*1024*1024 || (!isJpeg && !isPng)) return res.status(400).json({message:"Upload a JPEG or PNG up to 4 MiB"});
  let client;
  try {
    if (officer ? !await permitted(req.user,"EMPLOYEE_RECORD_ATTENDANCE",true) : req.user.role_code !== "EMPLOYEE") return res.sendStatus(403);
    client=await db.connect();
    await client.query("BEGIN");
    const {rows:[employee]}=await client.query("SELECT id FROM users WHERE id=$1 AND role_code='EMPLOYEE' AND active FOR UPDATE",[userId]);
    if (!employee) {
      await client.query("ROLLBACK");
      return res.sendStatus(404);
    }
    const {rows:[clock]}=await client.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS today");
    const {rows:[record]}=await client.query(`
      SELECT id,check_out,attendance_status FROM employee_attendance
      WHERE user_id=$1 AND attendance_date=$2 FOR UPDATE
    `,[userId,clock.today]);
    if (event==="check_in" ? !!record : (!record || record.check_out || !["pending","exception_review"].includes(record.attendance_status))) {
      await client.query("ROLLBACK");
      return res.status(409).json({message:"This attendance event is already recorded or does not have an open check-in"});
    }
    const {rows:[location]}=await client.query(`
      SELECT id FROM (
        SELECT id,latitude,longitude,authorized_radius_meters FROM employee_office_locations WHERE active
        UNION ALL SELECT id,latitude,longitude,authorized_radius_meters FROM employee_field_locations WHERE active
      ) configured
      WHERE latitude IS NOT NULL AND longitude IS NOT NULL
      AND 6371000*acos(least(1.0,greatest(-1.0,
          sin(radians(latitude))*sin(radians($1::double precision)) +
          cos(radians(latitude))*cos(radians($1::double precision))*cos(radians(longitude-$2::double precision))
      ))) + $3::double precision <= authorized_radius_meters
      ORDER BY id LIMIT 1
    `,[latitude,longitude,accuracy]);
    const status=(!location||record?.attendance_status==="exception_review") ? "exception_review" : "pending";
    const {rows:[attendance]}=event==="check_in"
      ? await client.query(`INSERT INTO employee_attendance(user_id,attendance_date,check_in,attendance_status,
          capture_method,recording_actor_id,gps_latitude,gps_longitude,gps_accuracy_meters,authorized_location_id,geofence_passed)
          VALUES($1,$2,now(),$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [userId,clock.today,status,officer?"officer_captured":"employee_submitted",req.user.id,latitude,longitude,accuracy,location?.id??null,!!location])
      : await client.query(`UPDATE employee_attendance SET check_out=now(),
          calculated_work_minutes=greatest(0,floor(extract(epoch from now()-check_in)/60)::integer-coalesce(recorded_break_minutes,0)),
          geofence_passed=geofence_passed AND $3,attendance_status=$2,updated_at=now(),version=version+1 WHERE id=$1 RETURNING id`,
        [record.id,status,!!location]);
    await client.query(`INSERT INTO employee_attendance_evidence(attendance_id,evidence_type,original_name,mime_type,file_size,file_path,
      uploaded_by,content,latitude,longitude,accuracy_meters) VALUES($1,$2,$3,$4,$5,'database',$6,$7,$8,$9,$10)`,
      [attendance.id,event,isJpeg?"attendance.jpg":"attendance.png",isJpeg?"image/jpeg":"image/png",bytes.length,req.user.id,bytes,latitude,longitude,accuracy]);
    await client.query(`INSERT INTO employee_attendance_history(attendance_id,previous_status,new_status,actor_id,actor_role,reason)
      VALUES($1,$2,$3,$4,$5,$6)`,[attendance.id,record?.attendance_status??null,status,req.user.id,req.user.role_code,event]);
    await client.query("COMMIT");
    return res.status(201).json({id:attendance.id,status});
  }catch(error){
    if(client) await client.query("ROLLBACK").catch(()=>{});
    return failed(res,"attendance submission",error);
  }finally{client?.release();}
});

// Get employee attendance history
router.get("/attendance/history", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { startDate, endDate } = req.query;
    const { rows } = await db.query(`
      SELECT a.*,a.attendance_date::text AS attendance_date FROM employee_attendance a
      WHERE user_id = $1
      AND attendance_date >= COALESCE($2::date, CURRENT_DATE - 30)
      AND attendance_date <= COALESCE($3::date, CURRENT_DATE)
      ORDER BY a.attendance_date DESC
    `, [req.user.id, startDate, endDate]);
    const {rows:approvedLeave}=await db.query(`SELECT start_date::text,end_date::text,requested_duration
      FROM employee_leave_requests WHERE employee_id=$1 AND status='approved'
      AND end_date>=coalesce($2::date,CURRENT_DATE-30)
      AND start_date<=coalesce($3::date,CURRENT_DATE)
      ORDER BY start_date DESC`,[req.user.id,startDate,endDate]);
    res.json({ attendance: rows, approvedLeave });
  } catch (e) {
    console.error("Attendance history error:", e);
    res.status(500).json({ message: "Failed to load attendance history" });
  }
});

// ============================================================================
// EMPLOYEE TASKS
// ============================================================================

// Get employee tasks
router.get("/tasks", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { rows } = await db.query(`
      SELECT t.id,t.task_title,t.task_description,t.priority,t.status,t.deadline,t.created_at,latest.progress_percentage
      FROM employee_tasks t LEFT JOIN LATERAL (
        SELECT progress_percentage FROM employee_task_updates WHERE task_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1
      ) latest ON true
      WHERE t.assigned_to=$1 ORDER BY t.created_at DESC
    `, [req.user.id]);
    res.json({ tasks: rows });
  } catch (e) {
    console.error("Tasks error:", e);
    res.status(500).json({ message: "Failed to load tasks" });
  }
});

router.get("/tasks/:taskId/history", authenticate, async (req,res)=>{
  if(req.user.role_code!=="EMPLOYEE")return res.sendStatus(403);
  if(!uuid.test(req.params.taskId))return res.sendStatus(400);
  try{
    const {rows:[task]}=await db.query(`SELECT (
      SELECT coalesce(jsonb_agg(event ORDER BY event.created_at,event.id),'[]'::jsonb)
      FROM (SELECT id,status,created_at,progress_percentage,review_remarks FROM employee_task_updates
        WHERE task_id=t.id ORDER BY created_at DESC,id DESC LIMIT 100) event
    ) AS updates FROM employee_tasks t WHERE t.id=$1 AND t.assigned_to=$2`,
    [req.params.taskId,req.user.id]);
    return task?res.json(task):res.sendStatus(404);
  }catch(error){return failed(res,"task history",error);}
});
router.post("/tasks/:taskId/progress", authenticate, async (req, res) => {
  if (req.user.role_code !== "EMPLOYEE") return res.status(403).json({ message: "Employee access required" });
  const { taskId } = req.params;
  const { progressPercentage, reviewRemarks } = req.body ?? {};
  if (!uuid.test(taskId) || !Number.isInteger(progressPercentage) ||
      progressPercentage < 0 || progressPercentage > 100 ||
      (reviewRemarks != null && (typeof reviewRemarks !== "string" || reviewRemarks.length > 2000))) {
    return res.status(400).json({ message: "Provide valid progress and remarks" });
  }
  const status = progressPercentage === 100 ? "submitted_for_approval" : "in_progress";
  await db.query(`
    WITH moved AS (
      UPDATE employee_tasks SET status=$3, updated_at=now(), version=version+1
      WHERE id=$1 AND assigned_to=$2
        AND status IN ('assigned','accepted','in_progress','returned_for_correction')
      RETURNING id
    )
    INSERT INTO employee_task_updates(task_id, updated_by, progress_percentage, status, review_remarks)
    SELECT id,$2,$4,$3,$5 FROM moved RETURNING task_id
  `, [taskId, req.user.id, status, progressPercentage, reviewRemarks ?? null]).then(result => {
    if (!result.rowCount) return res.status(409).json({ message: "Task is unavailable for progress updates" });
    return res.json({ message: "Task progress updated", status });
  }).catch(error => failed(res, "task progress", error));
});

// ============================================================================
// EMPLOYEE LEAVE
// ============================================================================

router.get("/leave/types", authenticate, async (req,res)=>{
  if(req.user.role_code!=="EMPLOYEE") return res.sendStatus(403);
  try {
    const {rows}=await db.query("SELECT id,name FROM employee_leave_types WHERE active ORDER BY name");
    return res.json({types:rows});
  }catch(error){return failed(res,"leave types",error);}
});

router.post("/leave/apply",authenticate,submitLeave);
router.post("/leave/:id/approve",authenticate,adminOnly,approveLeave);

// Get employee leave requests
router.get("/leave/requests", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { rows } = await db.query(`
      SELECT lr.*, elt.name as leave_type_name, elt.code as leave_type_code,
        (SELECT jsonb_agg(jsonb_build_object('month',to_char(period,'YYYY-MM'),'days',days,'allowance',allowance_snapshot) ORDER BY period) FROM employee_leave_allocations WHERE request_id=lr.id) AS allocation
      FROM employee_leave_requests lr
      JOIN employee_leave_types elt ON elt.id = lr.leave_type_id
      WHERE lr.employee_id = $1
      ORDER BY lr.created_at DESC
    `, [req.user.id]);
    res.json({ leaveRequests: rows });
  } catch (e) {
    console.error("Leave requests error:", e);
    res.status(500).json({ message: "Failed to load leave requests" });
  }
});

// ============================================================================
// EMPLOYEE DOCUMENTS
// ============================================================================

// Get employee documents
router.get("/documents", authenticate, async (req, res) => {
  try {
    if (req.user.role_code !== "EMPLOYEE") {
      return res.status(403).json({ message: "Employee access required" });
    }
    const { rows } = await db.query(`
      SELECT id, title, document_type, document_status, original_name, document_reference, issued_at, created_at FROM employee_documents WHERE employee_id = $1 AND document_status = 'issued'
      ORDER BY created_at DESC
    `, [req.user.id]);
    res.json({ documents: rows });
  } catch (e) {
    console.error("Documents error:", e);
    res.status(500).json({ message: "Failed to load documents" });
  }
});

// ============================================================================
const designationNames = ["Manager","Accountant","Office Staff","Field Staff","Computer Operator","HR","Other Employees"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function failed(res, operation, error) {
  console.error("Employee operation failed", { operation, code: error.code ?? "UNEXPECTED" });
  return res.status(500).json({ message: "Employee operation could not be completed" });
}

async function permitted(actor, permission, requireHr = false) {
  if (actor.role_code === "ADMIN") return true;
  if (actor.role_code !== "EMPLOYEE") return false;
  const {rowCount} = await db.query(`
    SELECT 1 FROM user_permissions grant_record
    JOIN users u ON u.id=grant_record.user_id
    LEFT JOIN designations d ON d.id=u.designation_id AND d.active
    WHERE u.id=$1 AND grant_record.permission_code=$2 AND (NOT $3 OR d.name='HR')
  `, [actor.id, permission, requireHr]);
  return rowCount === 1;
}

router.get("/registration-designations", authenticate, async (req,res) => {
  try {
    if (!await permitted(req.user, "EMPLOYEE_REGISTER", true)) return res.sendStatus(403);
    const {rows}=await db.query("SELECT id,name FROM designations WHERE active AND name=ANY($1::text[]) ORDER BY name",[designationNames]);
    res.json({designations:rows});
  } catch(error){failed(res,"registration designations",error);}
});

router.post("/register", authenticate, async (req, res) => {
  const { fullName, email, password, designationId, joiningDate, dateOfBirth, phone, address, department } = req.body ?? {};
  if (typeof fullName !== "string" || !fullName.trim() || fullName.length > 150 ||
      typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 72 ||
      !uuid.test(designationId ?? "") || !isoDate.test(joiningDate ?? "") || !validBirthDate(dateOfBirth) ||
      [phone,address,department].some(value => value != null && (typeof value !== "string" || value.length > 500))) {
    return res.status(400).json({ message: "Provide valid employee, date of birth and joining details" });
  }
  let client;
  try {
    if (!await permitted(req.user,"EMPLOYEE_REGISTER",true)) return res.sendStatus(403);
    const hash=await bcrypt.hash(password,12);
    client=await db.connect();
    await client.query("BEGIN");
    const {rows:[user]}=await client.query(`
      INSERT INTO users(full_name,email,password_hash,role_code,designation_id,date_of_birth)
      SELECT $1,$2,$3,'EMPLOYEE',id,$7::date FROM designations
      WHERE id=$4 AND active AND name=ANY($5::text[]) AND $6::date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
      RETURNING id,full_name,email,role_code,designation_id
    `,[fullName.trim(),email.trim(),hash,designationId,designationNames,joiningDate,dateOfBirth]);
    if (!user) {
      await client.query("ROLLBACK");
      return res.status(400).json({message:"Select an approved active designation and a genuine joining date"});
    }
    const {rows:[profile]}=await client.query(`
      INSERT INTO employee_profiles(user_id,phone,address,department,joining_date)
      VALUES($1,$2,$3,$4,$5) RETURNING employee_number,department,joining_date::text
    `,[user.id,phone??null,address??null,department??null,joiningDate]);
    await client.query("INSERT INTO yojana_membership_activation(user_id,activated_on,confirmed_by) VALUES($1,$2,$3)",[user.id,joiningDate,req.user.id]);
    await client.query(`INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata)
      VALUES($1,'EMPLOYEE_REGISTERED','EMPLOYEE',$2,jsonb_build_object('joining_date',$3::text))`,[req.user.id,user.id,joiningDate]);
    await recordRegistrationCardRequest(client,user.id,req.user.id);
    await client.query("COMMIT");
    client.release();
    client=null;
    const result=await issueRegistrationCard(user.id,req.user.id);
    res.status(201).json({user,profile,idCard:result.state==="ready"?{id:result.cardId,version:result.version}:null,
      idCardStatus:result.state});
  } catch(error) {
    if (client) await client.query("ROLLBACK").catch(()=>{});
    if (error.code==="23505") return res.status(409).json({message:"Email is already registered"});
    if (["22007","22008"].includes(error.code)) return res.status(400).json({message:"Invalid joining date"});
    return failed(res,"registration",error);
  } finally {client?.release();}
});

router.post("/tasks", authenticate, async (req,res) => {
  try {
    if (!await permitted(req.user,"EMPLOYEE_ASSIGN_TASK")) return res.sendStatus(403);
    const { employeeId, title, description, deadline }=req.body??{};
    if(!uuid.test(employeeId??"")||typeof title!=="string"||!title.trim()||title.length>255||
        typeof deadline!=="string"||!Number.isFinite(Date.parse(deadline))||
        (description!=null&&(typeof description!=="string"||description.length>5000))) return res.sendStatus(400);
    const {rows:[task]}=await db.query(`
      WITH task AS (
        INSERT INTO employee_tasks(task_title,task_description,assigned_to,assigned_by,deadline)
        SELECT $1,$2,id,$4,$5 FROM users WHERE id=$3 AND role_code='EMPLOYEE' AND active
        RETURNING id,assigned_to,assigned_by
      )
      INSERT INTO employee_task_assignments(task_id,assigned_to,assigned_by)
      SELECT id,assigned_to,assigned_by FROM task RETURNING task_id
    `,[title.trim(),description??null,employeeId,req.user.id,deadline]);
    return task ? res.status(201).json(task) : res.sendStatus(404);
  }catch(error){return failed(res,"task assignment",error);}
});

router.post("/tasks/:taskId/approve", authenticate, adminOnly, async (req,res) => {
  try {
    const {taskId}=req.params;
    if(!uuid.test(taskId)) return res.sendStatus(400);
    const {rowCount}=await db.query(`
      WITH approved AS (
        UPDATE employee_tasks SET status='completed', final_approval_actor_id=$2,
          final_approval_at=now(), updated_at=now(), version=version+1
        WHERE id=$1 AND status='submitted_for_approval' RETURNING id,assigned_to
      ), history AS (
        INSERT INTO employee_task_updates(task_id,updated_by,progress_percentage,status)
        SELECT id,$2,100,'completed' FROM approved RETURNING task_id
      ), earned AS (
        INSERT INTO employee_incentive_records(employee_id,incentive_rule_id,calculation_inputs,calculated_amount,source_event_id)
        SELECT a.assigned_to,r.id,jsonb_build_object('rule_version',r.rule_version),r.amount,a.id
        FROM approved a JOIN users u ON u.id=a.assigned_to
        JOIN LATERAL (
          SELECT id,rule_version,amount FROM employee_incentive_rules
          WHERE active AND approval_required AND calculation_method='FIXED' AND source_event='TASK_COMPLETED' AND amount IS NOT NULL
          AND ((eligible_employee_id=a.assigned_to) OR (eligible_employee_id IS NULL AND eligible_designation_id=u.designation_id))
          AND effective_from<=(now() AT TIME ZONE 'Asia/Kolkata')::date
          AND (effective_to IS NULL OR effective_to>=(now() AT TIME ZONE 'Asia/Kolkata')::date)
          ORDER BY eligible_employee_id NULLS LAST,effective_from DESC,created_at DESC,id DESC LIMIT 1
        ) r ON true
      ) SELECT task_id FROM history
    `,[taskId,req.user.id]);
    return res.sendStatus(rowCount ? 204 : 409);
  }catch(error){return failed(res,"task approval",error);}
});

router.get("/salary",authenticate,async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE") return res.sendStatus(403);
  try {
    const {rows}=await db.query(`SELECT id,salary_month,basic_salary,allowances,approved_incentive_components,
      recorded_deductions,gross_earnings,net_earnings,payment_status
      FROM employee_salary_records WHERE employee_id=$1 AND approval_status='approved'
      ORDER BY salary_month DESC`,[req.user.id]);
    res.json({salary:rows[0]??null,history:rows});
  }catch(error){failed(res,"salary history",error);}
});

router.get("/incentives",authenticate,async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE") return res.sendStatus(403);
  try {
    if(protectedAuthentication){
      const {rows}=await db.query(`SELECT id,rule_name,calculated_amount,approval_status,approval_at
        FROM ghhf_workspace.employee_own_incentives($1,$2) ORDER BY created_at DESC`,[req.user.id,req.sessionId]);
      return res.json({incentives:rows});
    }
    const {rows}=await db.query(`SELECT r.id,p.calculation_method AS rule_name,r.calculated_amount,r.approval_status,r.approval_at
      FROM employee_incentive_records r JOIN employee_incentive_rules p ON p.id=r.incentive_rule_id
      WHERE r.employee_id=$1 ORDER BY r.created_at DESC`,[req.user.id]);
    res.json({incentives:rows});
  }catch(error){failed(res,"incentives",error);}
});

router.post("/leave/policies",authenticate,adminOnly,async(req,res)=>{
  const {leaveTypeId,monthlyAllowance,effectiveFrom,employeeId}=req.body??{};
  if(!uuid.test(leaveTypeId??"")||!Number.isInteger(monthlyAllowance)||monthlyAllowance<0||monthlyAllowance>31||
      !isoDate.test(effectiveFrom??"")||(employeeId!=null&&!uuid.test(employeeId))) return res.sendStatus(400);
  try{
    const {rows:[policy]}=await db.query(`WITH inserted AS (
      INSERT INTO employee_leave_policies(employee_id,leave_type_id,monthly_allowance,effective_from)
      SELECT $4,id,$2,$3 FROM employee_leave_types WHERE id=$1 AND active
      AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=$4 AND active AND role_code='EMPLOYEE'))
      RETURNING id
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $5,'EMPLOYEE_LEAVE_POLICY','EMPLOYEE_LEAVE_POLICY',id::text FROM inserted
    ) SELECT id FROM inserted`,[leaveTypeId,monthlyAllowance,effectiveFrom,employeeId??null,req.user.id]);
    return policy?res.status(201).json(policy):res.sendStatus(404);
  }catch(error){
    if(["22007","22008"].includes(error.code)) return res.sendStatus(400);
    return failed(res,"leave policy",error);
  }
});

router.post("/salary",authenticate,adminOnly,async(req,res)=>{
  const {employeeId,month,configurationVersion,basic,allowances,deductions}=req.body??{};
  if(!uuid.test(employeeId??"")||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month??"")||
      typeof configurationVersion!=="string"||!configurationVersion.trim()||configurationVersion.length>100||
      [basic,allowances,deductions].some(value=>typeof value!=="string"||!/^\d{1,12}(\.\d{1,2})?$/.test(value))) return res.sendStatus(400);
  try {
    const {rows:[record]}=await db.query(`WITH incentives AS MATERIALIZED (
      SELECT id,calculated_amount FROM employee_incentive_records
      WHERE employee_id=$1 AND approval_status='approved' AND salary_inclusion_id IS NULL
        AND to_char(approval_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM') <= $2
      FOR UPDATE
    ), totals AS (
      SELECT coalesce(sum(calculated_amount),0) AS approved FROM incentives
    ), inserted AS (
      INSERT INTO employee_salary_records(employee_id,salary_month,salary_configuration_version,basic_salary,allowances,
        approved_incentive_components,recorded_deductions,gross_earnings,net_earnings,recorded_by)
      SELECT id,$2,$3,$4::numeric,$5::numeric,approved,$6::numeric,$4::numeric+$5::numeric+approved,
        $4::numeric+$5::numeric+approved-$6::numeric,$7 FROM users CROSS JOIN totals WHERE id=$1 AND role_code='EMPLOYEE'
        AND $6::numeric<=$4::numeric+$5::numeric+approved RETURNING id
    ), included AS (
      UPDATE employee_incentive_records SET salary_inclusion_id=inserted.id,updated_at=now(),version=version+1
      FROM inserted WHERE employee_incentive_records.id IN (SELECT id FROM incentives)
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $7,'EMPLOYEE_SALARY_RECORDED','EMPLOYEE_SALARY',id::text FROM inserted
    ) SELECT id FROM inserted`,[employeeId,month,configurationVersion.trim(),basic,allowances,deductions,req.user.id]);
    return record ? res.status(201).json(record) : res.sendStatus(400);
  }catch(error){
    if(error.code==="23505") return res.status(409).json({message:"A salary record already exists for this month"});
    return failed(res,"salary recording",error);
  }
});

router.post("/salary/:id/approve",authenticate,adminOnly,async(req,res)=>{
  if(!uuid.test(req.params.id)) return res.sendStatus(400);
  try {
    const {rowCount}=await db.query(`WITH approved AS (
      UPDATE employee_salary_records SET approval_status='approved',approved_at=now(),approved_by=$2,version=version+1,updated_at=now()
      WHERE id=$1 AND approval_status='pending' RETURNING id
    )
    INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
    SELECT $2,'EMPLOYEE_SALARY_APPROVED','EMPLOYEE_SALARY',id::text FROM approved`,[req.params.id,req.user.id]);
    return res.sendStatus(rowCount ? 204 : 409);
  }catch(error){return failed(res,"salary approval",error);}
});

router.post("/documents",authenticate,adminOnly,async(req,res)=>{
  const {employeeId,type,title,pdf}=req.body??{};
  if(!uuid.test(employeeId??"")||type!=="appointment_letter"||
      typeof title!=="string"||!title.trim()||title.length>255||
      typeof pdf!=="string"||pdf.length>5_600_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(pdf)) return res.sendStatus(400);
  const bytes=Buffer.from(pdf,"base64");
  if(bytes.length>4*1024*1024||bytes.subarray(0,5).toString()!=="%PDF-") return res.sendStatus(400);
  try {
    const {rows:[document]}=await db.query(`WITH issued AS (
      INSERT INTO employee_documents(employee_id,document_type,title,document_status,original_name,mime_type,file_size,file_path,
        file_hash,uploaded_by,issued_by,issued_at,document_reference,content)
      SELECT id,$2,$3,'issued','employee-document.pdf','application/pdf',$4,'database',$5,$6,$6,now(),$7,$8
      FROM users WHERE id=$1 AND role_code='EMPLOYEE' RETURNING id,document_reference
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $6,'EMPLOYEE_DOCUMENT_ISSUED','EMPLOYEE_DOCUMENT',id::text FROM issued
    ) SELECT id,document_reference FROM issued`,[employeeId,type,title.trim(),bytes.length,createHash("sha256").update(bytes).digest("hex"),
      req.user.id,randomUUID(),bytes]);
    return document?res.status(201).json(document):res.sendStatus(404);
  }catch(error){return failed(res,"document issuance",error);}
});

router.get("/documents/:id/download",authenticate,async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE") return res.sendStatus(403);
  if(!uuid.test(req.params.id)) return res.sendStatus(400);
  try {
    const {rows:[file]}=await db.query(`SELECT content FROM employee_documents
      WHERE id=$1 AND employee_id=$2 AND document_status='issued' AND content IS NOT NULL`,[req.params.id,req.user.id]);
    if(!file) return res.sendStatus(404);
    res.set("Cache-Control","no-store");
    return res.attachment("employee-document.pdf").type("application/pdf").send(file.content);
  }catch(error){return failed(res,"document download",error);}
});

router.get("/management",authenticate,adminOnly,async(req,res)=>{
  try {
    const [employees,tasks,leave,salary,leaveTypes,incentives,attendance]=await Promise.all([
      db.query("SELECT u.id,u.full_name,p.employee_number FROM users u JOIN employee_profiles p ON u.id=p.user_id WHERE u.role_code='EMPLOYEE' AND u.active ORDER BY u.full_name"),
      db.query("SELECT t.id,t.task_title AS label,u.full_name FROM employee_tasks t JOIN users u ON u.id=t.assigned_to WHERE t.status='submitted_for_approval' ORDER BY t.updated_at"),
      db.query("SELECT r.id,t.name AS label,u.full_name,r.start_date::text,r.end_date::text,r.requested_duration FROM employee_leave_requests r JOIN users u ON u.id=r.employee_id JOIN employee_leave_types t ON t.id=r.leave_type_id WHERE r.status='pending' ORDER BY r.created_at"),
      db.query("SELECT s.id,s.salary_month AS label,u.full_name,s.net_earnings FROM employee_salary_records s JOIN users u ON u.id=s.employee_id WHERE s.approval_status='pending' ORDER BY s.salary_month"),
      db.query("SELECT id,name FROM employee_leave_types WHERE active ORDER BY name"),
      db.query("SELECT r.id,u.full_name,r.calculated_amount AS net_earnings,'Task completion' AS label FROM employee_incentive_records r JOIN users u ON u.id=r.employee_id WHERE r.approval_status='pending' ORDER BY r.created_at"),
      db.query("SELECT a.id,u.full_name,a.attendance_date::text AS label,a.geofence_passed, array(SELECT e.id FROM employee_attendance_evidence e WHERE e.attendance_id=a.id AND e.content IS NOT NULL ORDER BY e.uploaded_at) AS evidence FROM employee_attendance a JOIN users u ON u.id=a.user_id WHERE a.attendance_status IN ('pending','exception_review') AND a.check_out IS NOT NULL ORDER BY a.attendance_date")
    ]);
    res.json({employees:employees.rows,tasks:tasks.rows,leave:leave.rows,salary:salary.rows,leaveTypes:leaveTypes.rows,incentives:incentives.rows,attendance:attendance.rows});
  }catch(error){return failed(res,"employee management",error);}
});

router.post("/incentive-rules",authenticate,adminOnly,async(req,res)=>{
  const {employeeId,designationId,amount,effectiveFrom,version}=req.body??{};
  if((!!employeeId===!!designationId)||!uuid.test(employeeId||designationId||"")||
      typeof amount!=="string"||!/^\d{1,12}(\.\d{1,2})?$/.test(amount)||
      !isoDate.test(effectiveFrom??"")||typeof version!=="string"||!version.trim()||version.length>100) return res.sendStatus(400);
  try {
    const {rows:[rule]}=await db.query(`WITH inserted AS (
      INSERT INTO employee_incentive_rules(eligible_employee_id,eligible_designation_id,calculation_method,
        source_event,amount,effective_from,rule_version)
      SELECT $1,$2,'FIXED','TASK_COMPLETED',$3,$4,$5
      WHERE ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM users WHERE id=$1 AND role_code='EMPLOYEE' AND active))
      AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM designations WHERE id=$2 AND active AND name=ANY($6::text[])))
      RETURNING id
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $7,'EMPLOYEE_INCENTIVE_RULE','EMPLOYEE_INCENTIVE_RULE',id::text FROM inserted
    ) SELECT id FROM inserted`,[employeeId||null,designationId||null,amount,effectiveFrom,version.trim(),designationNames,req.user.id]);
    return rule?res.status(201).json(rule):res.sendStatus(400);
  }catch(error){
    if(["22007","22008"].includes(error.code)) return res.sendStatus(400);
    return failed(res,"incentive rule",error);
  }
});

router.post("/incentives/:id/approve",authenticate,adminOnly,async(req,res)=>{
  if(!uuid.test(req.params.id)) return res.sendStatus(400);
  try {
    const {rowCount}=await db.query(`WITH approved AS (
      UPDATE employee_incentive_records SET approval_status='approved',approval_actor_id=$2,approval_at=now(),
        updated_at=now(),version=version+1 WHERE id=$1 AND approval_status='pending' RETURNING id
    ) INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $2,'EMPLOYEE_INCENTIVE_APPROVED','EMPLOYEE_INCENTIVE',id::text FROM approved`,[req.params.id,req.user.id]);
    return res.sendStatus(rowCount ? 204 : 409);
  }catch(error){return failed(res,"incentive approval",error);}
});

router.post("/attendance/locations",authenticate,adminOnly,async(req,res)=>{
  const {kind,name,address,latitude,longitude,radius}=req.body??{};
  if(!["office","field"].includes(kind)||typeof name!=="string"||!name.trim()||name.length>150||
      typeof address!=="string"||!address.trim()||address.length>1000||
      !Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||
      !Number.isInteger(radius)||radius<=0) return res.sendStatus(400);
  try {
    const table=kind==="field"?"employee_field_locations":"employee_office_locations";
    const {rows:[location]}=await db.query(`WITH configured AS (
      INSERT INTO ${table}(name,address,latitude,longitude,authorized_radius_meters)
      VALUES($1,$2,$3,$4,$5) RETURNING id
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $6,'EMPLOYEE_ATTENDANCE_LOCATION','EMPLOYEE_ATTENDANCE_LOCATION',id::text FROM configured
    ) SELECT id FROM configured`,[name.trim(),address.trim(),latitude,longitude,radius,req.user.id]);
    return res.status(201).json(location);
  }catch(error){return failed(res,"attendance location",error);}
});

router.post("/attendance/:id/verify",authenticate,async(req,res)=>{
  const {remarks,scheduledMinutes,breakMinutes}=req.body??{};
  if(!uuid.test(req.params.id)||typeof remarks!=="string"||!remarks.trim()||remarks.length>2000||
      !Number.isInteger(scheduledMinutes)||scheduledMinutes<0||scheduledMinutes>1440||
      !Number.isInteger(breakMinutes)||breakMinutes<0||breakMinutes>1440) return res.sendStatus(400);
  try {
    if(!await permitted(req.user,"EMPLOYEE_RECORD_ATTENDANCE",true)) return res.sendStatus(403);
    const {rowCount}=await db.query(`WITH original AS (
      SELECT id,attendance_status,floor(extract(epoch from check_out-check_in)/60)::integer AS elapsed
      FROM employee_attendance
      WHERE id=$1 AND user_id<>$2 AND attendance_status IN ('pending','exception_review')
        AND check_out IS NOT NULL AND check_in IS NOT NULL FOR UPDATE
    ), verified AS (
      UPDATE employee_attendance a SET attendance_status='present',verification_actor_id=$2,
        scheduled_duration_minutes=$4,recorded_break_minutes=$5,calculated_work_minutes=original.elapsed-$5,
        calculated_overtime_minutes=greatest(0,original.elapsed-$5-$4),updated_at=now(),version=version+1
      FROM original WHERE a.id=original.id AND original.elapsed >= $5
      RETURNING a.id,original.attendance_status AS previous
    ) INSERT INTO employee_attendance_history(attendance_id,previous_status,new_status,actor_id,actor_role,reason)
      SELECT id,previous,'present',$2,$6,$3 FROM verified`,[req.params.id,req.user.id,remarks.trim(),scheduledMinutes,breakMinutes,req.user.role_code]);
    return res.sendStatus(rowCount ? 204 : 409);
  }catch(error){return failed(res,"attendance verification",error);}
});

router.get("/attendance/evidence/:id",authenticate,async(req,res)=>{
  if(!uuid.test(req.params.id)) return res.sendStatus(400);
  try{
    if(!await permitted(req.user,"EMPLOYEE_RECORD_ATTENDANCE",true)) return res.sendStatus(403);
    const {rows:[file]}=protectedAuthentication
      ? await db.query('SELECT content,mime_type FROM ghhf_workspace.attendance_evidence_file($1,$2,$3)',[req.user.id,req.sessionId,req.params.id])
      : await db.query(`SELECT content,mime_type FROM employee_attendance_evidence
      WHERE id=$1 AND content IS NOT NULL AND mime_type IN ('image/jpeg','image/png')`,[req.params.id]);
    if(!file) return res.sendStatus(404);
    res.set("Cache-Control","no-store");
    return res.attachment(file.mime_type==="image/png"?"attendance.png":"attendance.jpg").type(file.mime_type).send(file.content);
  }catch(error){return failed(res,"attendance evidence",error);}
});

router.get("/operations",authenticate,async(req,res)=>{
  try {
    const [canRegister,canRecord,canAssign]=await Promise.all([
      permitted(req.user,"EMPLOYEE_REGISTER",true),permitted(req.user,"EMPLOYEE_RECORD_ATTENDANCE",true),
      permitted(req.user,"EMPLOYEE_ASSIGN_TASK")
    ]);
    const {rows:employees}=canRecord||canAssign?await db.query(`SELECT u.id,u.full_name,p.employee_number
      FROM users u JOIN employee_profiles p ON u.id=p.user_id
      WHERE u.role_code='EMPLOYEE' AND u.active ORDER BY u.full_name`):{rows:[]};
    return res.json({canRegister,canRecord,canAssign,employees});
  }catch(error){return failed(res,"authorized employee operations",error);}
});

router.post("/leave/types",authenticate,adminOnly,async(req,res)=>{
  const {name,code}=req.body??{};
  if(typeof name!=="string"||!name.trim()||name.length>100||typeof code!=="string"||!/^[A-Z][A-Z0-9_]{1,29}$/.test(code)) return res.sendStatus(400);
  try{
    const {rows:[type]}=await db.query(`WITH inserted AS (
      INSERT INTO employee_leave_types(name,code) VALUES($1,$2) RETURNING id
    ), logged AS (
      INSERT INTO audit_logs(actor_id,action,entity_type,entity_id)
      SELECT $3,'EMPLOYEE_LEAVE_TYPE','EMPLOYEE_LEAVE_TYPE',id::text FROM inserted
    ) SELECT id FROM inserted`,[name.trim(),code,req.user.id]);
    return res.status(201).json(type);
  }catch(error){
    if(error.code==="23505") return res.status(409).json({message:"Leave type code already exists"});
    return failed(res,"leave type configuration",error);}
  });

// ============================================================================
// EMPLOYEE ID CARD - AUTOMATIC GENERATION
// ============================================================================

async function inspectIdCard(client,userId,lock=false){
  const {rows:[profile]}=await client.query(`
    SELECT u.id,u.active,u.full_name,d.name AS designation_name,ap.employee_number,ap.joining_date::text,
      EXISTS(SELECT 1 FROM yojana_membership_activation m
        WHERE m.user_id=u.id AND m.confirmed_by IS NOT NULL) AS approved
    FROM users u
    LEFT JOIN designations d ON d.id=u.designation_id AND d.active
    LEFT JOIN employee_profiles ap ON ap.user_id=u.id
    WHERE u.id=$1 AND u.role_code='EMPLOYEE'`+(lock?" FOR UPDATE OF u":""),[userId]);
  if(!profile?.active)return {state:"approval_pending"};

  const {rows:[previous]}=await client.query(`
    SELECT id,title,document_type,document_reference,document_status,issued_at,version,
      content IS NOT NULL AND octet_length(content)>0 AS downloadable
    FROM employee_documents WHERE employee_id=$1 AND document_type='id_card'
    ORDER BY version DESC,created_at DESC,id DESC LIMIT 1
  `,[userId]);
  if(previous?.document_status==="revoked")return {state:"revoked",profile,previous};
  if(previous?.document_status==="issued"&&previous.downloadable)return {state:"ready",profile,previous};
  if(!profile.approved)return {state:"approval_pending"};
  const missing=[
    ["Full name",profile.full_name],["Employee number",profile.employee_number],
    ["Designation",profile.designation_name],["Joining date",profile.joining_date]
  ].filter(([,value])=>!value?.trim()).map(([label])=>label);
  if(missing.length)return {state:"incomplete",missing};
  return {state:"eligible",profile,previous};
}

router.get("/id-card/status",authenticate,async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE")return res.sendStatus(403);
  try{
    const {state,profile,previous,missing}=await inspectIdCard(db,req.user.id);
    const identity=state==="ready"?{
      name:profile.full_name,number:profile.employee_number,designation:profile.designation_name,joiningDate:profile.joining_date
    }:null;
    res.set("Cache-Control","private, no-store").json({
      state,missing:missing??[],identity,hasCard:state==="ready",card:state==="ready"?previous:null
    });
  }catch(e){return failed(res,"id card status",e);}
});

// Preserve legacy endpoint authorization while routing lifecycle changes to the central workspace.
router.post("/id-card/generate",authenticate,async(req,res)=>{
  if(req.user.role_code!=="EMPLOYEE" || (req.body?.employeeId && req.body.employeeId!==req.user.id))
    return res.sendStatus(403);
  try {
    const result=await issueApprovedIdentityCard(req.user.id,req.user.id);
    if(result.state!=="ready") return res.status(409).json(result);
    return res.status(201).json({card:{id:result.cardId,version:result.version}});
  }catch(error){return failed(res,"id card generation",error);}
});
router.post("/id-card/:id/revoke",authenticate,adminOnly,(_req,res)=>{
  res.status(409).json({message:"Use Identity Card Management to revoke a card with an audit reason."});
});
// Get all ID cards (ADMIN only)
router.get("/id-cards",authenticate,adminOnly,async(req,res)=>{
  try{
    const {rows}=await db.query(`SELECT d.id,d.document_type,d.title,d.document_status,d.document_reference,d.issued_at,d.created_at,
      u.full_name,p.employee_number
      FROM employee_documents d
      JOIN users u ON u.id=d.employee_id
      LEFT JOIN employee_profiles p ON p.user_id=u.id
      WHERE d.document_type='id_card'
      ORDER BY d.created_at DESC`);
    res.json({cards:rows});
  }catch(e){return failed(res,"id cards list",e);}
});

export default router;
