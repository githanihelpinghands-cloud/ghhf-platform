import {db} from "./db.js";

class LeaveError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
export function leaveOperation(fn) {
  return async(req,res)=>{
    const client=await db.connect();
    try {
      await client.query("BEGIN");
      const {status,body}=await fn(client,req);
      await client.query("COMMIT");
      return body===undefined?res.sendStatus(status):res.status(status).json(body);
    } catch(error) {
      await client.query("ROLLBACK").catch(()=>{});
      if(error instanceof LeaveError)return res.status(error.status).json({message:error.message});
      if(["22007","22008","22003"].includes(error.code))return res.status(400).json({message:"Invalid leave dates or duration"});
      console.error("Employee leave operation failed",{code:error.code??"UNEXPECTED"});
      return res.status(500).json({message:"Employee leave operation failed"});
    } finally {client.release();}
  };
}
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const date=/^\d{4}-\d{2}-\d{2}$/;
const hundredths=value=>Math.round(Number(value)*100);

async function noOverlap(client,employeeId,start,end,exclude=null) {
  const {rowCount}=await client.query(`SELECT id FROM employee_leave_requests
    WHERE employee_id=$1 AND status IN ('pending','approved') AND (id<>$4::uuid OR $4 IS NULL)
      AND start_date<=$3::date AND end_date>=$2::date LIMIT 1`,[employeeId,start,end,exclude]);
  if(rowCount)throw new LeaveError(409,"An active leave request overlaps these dates");
}

export const submitLeave=leaveOperation(async(client,req)=>{
  if(req.user.role_code!=="EMPLOYEE")throw new LeaveError(403,"Employee access required");
  const {leaveTypeId,startDate,endDate,requestedDuration,reason,allocation}=req.body??{};
  if(!uuid.test(leaveTypeId??"")||!date.test(startDate??"")||!date.test(endDate??"")||
      !Number.isFinite(requestedDuration)||requestedDuration<=0||requestedDuration>999.99||
      Math.abs(hundredths(requestedDuration)/100-requestedDuration)>1e-8||
      typeof reason!=="string"||!reason.trim()||reason.length>2000)throw new LeaveError(400,"Enter valid leave details");
  const {rows:periods}=await client.query(`SELECT month::date::text AS period,
    (least($2::date,(month+interval '1 month - 1 day')::date)-greatest($1::date,month::date)+1) AS days
    FROM generate_series(date_trunc('month',$1::date::timestamp),
      date_trunc('month',$2::date::timestamp),interval '1 month') AS g(month)
    WHERE $1::date<=$2::date AND $2::date-$1::date<1000`,[startDate,endDate]);
  if(!periods.length)throw new LeaveError(400,"Invalid leave date range");
  const total=hundredths(requestedDuration);
  const wholeDays=periods.reduce((sum,row)=>sum+row.days,0)*100;
  let specified;
  if(periods.length===1)specified=[total];
  else if(allocation&&typeof allocation==="object"&&!Array.isArray(allocation)&&Object.keys(allocation).length===periods.length){
    specified=periods.map(row=>{
      const value=allocation[row.period.slice(0,7)];
      return typeof value==="number"&&Number.isFinite(value)&&Math.abs(hundredths(value)/100-value)<1e-8?hundredths(value):-1;
    });
  } else if(wholeDays===total)specified=periods.map(row=>row.days*100);
  else throw new LeaveError(400,"Enter the requested days for each month when the total differs from the full calendar span");
  if(specified.some((days,index)=>days<0||days>periods[index].days*100)||specified.reduce((sum,days)=>sum+days,0)!==total)
    throw new LeaveError(400,"Monthly days must match the requested total and fit the date range");

  await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[req.user.id]);
  await noOverlap(client,req.user.id,startDate,endDate);
  const {rows:[leave]}=await client.query(`INSERT INTO employee_leave_requests
    (employee_id,leave_type_id,start_date,end_date,requested_duration,reason,status)
    SELECT $1,id,$3,$4,$5,$6,'pending' FROM employee_leave_types WHERE id=$2 AND active RETURNING id,status`,
    [req.user.id,leaveTypeId,startDate,endDate,requestedDuration,reason.trim()]);
  if(!leave)throw new LeaveError(400,"Select an active leave type");
  for(const [index,row] of periods.entries()){
    if(specified[index]===0)continue;
    await client.query("INSERT INTO employee_leave_allocations(request_id,period,days) VALUES($1,$2,$3)",
      [leave.id,row.period,specified[index]/100]);
  }
  await client.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,'EMPLOYEE_LEAVE_SUBMITTED','EMPLOYEE_LEAVE',$2)",[req.user.id,leave.id]);
  return {status:201,body:{leave}};
});

export const approveLeave=leaveOperation(async(client,req)=>{
  const {remarks}=req.body??{};
  const {id}=req.params;
  if(!uuid.test(id)||typeof remarks!=="string"||!remarks.trim()||remarks.length>2000)throw new LeaveError(400,"Approval remarks are required");
  const {rows:[owner]}=await client.query("SELECT employee_id FROM employee_leave_requests WHERE id=$1",[id]);
  if(!owner)throw new LeaveError(404,"Leave request not found");
  await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[owner.employee_id]);
  const {rows:[leave]}=await client.query("SELECT * FROM employee_leave_requests WHERE id=$1 AND status='pending' FOR UPDATE",[id]);
  if(!leave)throw new LeaveError(409,"Only pending leave requests can be approved");
  await noOverlap(client,leave.employee_id,leave.start_date,leave.end_date,id);
  const {rows:allocation}=await client.query(`SELECT x.period::text,x.days,p.id AS policy_id,p.monthly_allowance,
    (SELECT coalesce(sum(a.days),0) FROM employee_leave_allocations a JOIN employee_leave_requests r ON r.id=a.request_id
      WHERE a.period=x.period AND r.status='approved' AND r.employee_id=l.employee_id AND r.leave_type_id=l.leave_type_id) AS used
    FROM employee_leave_allocations x JOIN employee_leave_requests l ON l.id=x.request_id
    LEFT JOIN LATERAL (SELECT id,monthly_allowance FROM employee_leave_policies
      WHERE active AND leave_type_id=l.leave_type_id AND (employee_id=l.employee_id OR employee_id IS NULL)
        AND effective_from<=greatest(l.start_date,x.period)
        AND (effective_to IS NULL OR effective_to>=least(l.end_date,(x.period+interval '1 month - 1 day')::date))
      ORDER BY employee_id NULLS LAST,effective_from DESC,created_at DESC,id DESC LIMIT 1) p ON true
    WHERE x.request_id=$1 ORDER BY x.period`,[id]);
  if(!allocation.length||allocation.some(row=>!row.policy_id))throw new LeaveError(409,"Configuration Required: an active allowance must cover each requested month");
  for(const row of allocation){
    if(hundredths(row.used)+hundredths(row.days)>hundredths(row.monthly_allowance))
      throw new LeaveError(409,"Insufficient leave allowance for "+row.period.slice(0,7));
    await client.query("UPDATE employee_leave_allocations SET policy_id=$3,allowance_snapshot=$4 WHERE request_id=$1 AND period=$2",
      [id,row.period,row.policy_id,row.monthly_allowance]);
  }
  await client.query("UPDATE employee_leave_requests SET status='approved',approval_remarks=$2,updated_at=now(),version=version+1 WHERE id=$1",[id,remarks.trim()]);
  await client.query("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES($1,'EMPLOYEE_LEAVE_APPROVED','EMPLOYEE_LEAVE',$2)",[req.user.id,id]);
  return {status:204};
});
