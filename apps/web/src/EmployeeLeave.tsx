import React, { useState, useEffect } from "react";
import { employeeRequest } from "./api";

type LeaveTab="apply-leave"|"my-leave-requests"|"monthly-leave-balance"|"leave-history";
type LeaveRequest={id:string;leave_type_name:string;start_date:string;end_date:string;requested_duration:string;
  reason:string;status:string;submission_timestamp:string;allocation:{month:string;days:number;allowance:number|null}[]|null};
type Balance={monthlyAllowance:number|null;used:number;pending:number;remaining:number|null};
const titles:Record<LeaveTab,string>={"apply-leave":"Apply Leave","my-leave-requests":"My Leave Requests",
  "monthly-leave-balance":"Monthly Leave Balance","leave-history":"Leave History"};

export function EmployeeLeave({activeTab="my-leave-requests"}:{activeTab?:LeaveTab}) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError,setLoadError]=useState("");
  const [balance,setBalance]=useState<Balance|null>(null);
  const [types,setTypes] = useState<{id:string;name:string}[]>([]);
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  const [start,setStart]=useState("");
  const [end,setEnd]=useState("");
  const months:string[]=[];
  if(start&&end&&start<=end){
    const current=new Date(start.slice(0,7)+"-01T00:00:00Z");
    while(months.length<34&&current.toISOString().slice(0,7)<=end.slice(0,7)){
      months.push(current.toISOString().slice(0,7));
      current.setUTCMonth(current.getUTCMonth()+1);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const fields=Object.fromEntries(new FormData(form));
    const allocation:Record<string,number>={};
    for(const [key,value] of Object.entries(fields))if(key.startsWith("month:")&&value!=="")allocation[key.slice(6)]=Number(value);
    setSaving(true);
    setMessage("");
    try {
      await employeeRequest("/employee/leave/apply",{method:"POST",body:JSON.stringify({...fields,requestedDuration:Number(fields.requestedDuration),allocation:Object.keys(allocation).length?allocation:undefined})});
      form.reset();
      setStart("");setEnd("");
      setMessage("Leave request sent for Admin approval.");
      await loadLeaveRequests();
    } catch(error) {
      setMessage(error instanceof Error?error.message:"Unable to submit leave.");
    } finally {setSaving(false);}
  }

  useEffect(() => {
    loadLeaveRequests();
  }, []);

  async function loadLeaveRequests() {
    setLoadError("");
    try {
      const [data,catalog,overview]=await Promise.all([
        employeeRequest<{leaveRequests:LeaveRequest[]}>("/employee/leave/requests"),
        employeeRequest<{types:{id:string;name:string}[]}>("/employee/leave/types"),
        employeeRequest<{leaveBalance:Balance}>("/employee/dashboard/overview")
      ]);
      setRequests(data.leaveRequests);
      setTypes(catalog.types);
      setBalance(overview.leaveBalance);
    } catch (error) {
      setLoadError(error instanceof Error?error.message:"Unable to load leave.");
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="employee-loading">Loading leave requests...</div>;

  return (
    <div className="employee-page">
      <div className="employee-page-header">
        <h1>{titles[activeTab]}</h1>
        <p>Foundation leave requests and configured allowances.</p>
      </div>

      <div className="employee-section">
        {loadError&&<p role="alert">{loadError}</p>}
        {activeTab==="apply-leave"&&<>
        {types.length ? <form onSubmit={submit} className="employee-attendance-form">
          <label>Leave type <select name="leaveTypeId" required>{types.map(type=><option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
          <label>Start <input name="startDate" type="date" required value={start} onChange={event=>setStart(event.target.value)} /></label>
          <label>End <input name="endDate" type="date" required value={end} onChange={event=>setEnd(event.target.value)} /></label>
          <label>Requested days <input name="requestedDuration" type="number" min="0.01" step="0.01" required /></label>
          {months.length>1&&<fieldset><legend>Days requested per month</legend>
            <p>Leave these blank for a full calendar-day request. For any other request, specify the days for each month.</p>
            {months.map(month=><label key={month}>{month} <input name={"month:"+month} type="number" min="0" step="0.01"/></label>)}
          </fieldset>}
          <label>Reason <textarea name="reason" maxLength={2000} required /></label>
          <button type="submit" disabled={saving}>Submit leave request</button>
        </form> : <p>No leave types are configured.</p>}
        {message && <p role="status">{message}</p>}</>}
        {activeTab==="monthly-leave-balance"&&(
          balance?.monthlyAllowance==null?<p>Configuration Required</p>:
            <dl className="employee-record-grid">{[
              ["Allowance",balance.monthlyAllowance],["Approved",balance.used],["Pending",balance.pending],["Remaining",balance.remaining]
            ].map(([label,value])=><div className="employee-record-card" key={label}><dt>{label}</dt><dd>{value??"—"} days</dd></div>)}</dl>
        )}
        {(activeTab==="my-leave-requests"||activeTab==="leave-history")&&
        <div className="employee-table-container">
          <table>
            <thead>
              <tr>
                <th>Leave Type</th>
                <th>Start Date</th>
                <th>End Date</th>
                <th>Requested Duration</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {requests.filter(request=>activeTab==="leave-history"||["draft","pending"].includes(request.status)).map(r => (
                <tr key={r.id}>
                  <td>{r.leave_type_name}</td>
                  <td>{r.start_date}</td>
                  <td>{r.end_date}</td>
                  <td>{r.requested_duration}{r.allocation?.map((entry:{month:string;days:number})=><div key={entry.month}>{entry.month} · {entry.days}</div>)}</td>
                  <td>{r.reason}</td>
                  <td><span className={`status-badge ${r.status}`}>{r.status}</span></td>
                  <td>{r.submission_timestamp ? new Date(r.submission_timestamp).toLocaleDateString() : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}

export default EmployeeLeave;
