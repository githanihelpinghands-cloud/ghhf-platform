import EmployeeWorkReports from "./EmployeeWorkReports";
import {useEffect,useState,type FormEvent} from "react";
import {apiOrigin,saveEmployeeFile} from "./employeeDownload";

import {captureAttendance} from "./EmployeeAttendance";

type Person={id:string;full_name:string;employee_number:string};
type Option={id:string;name:string};
type Review={id:string;label:string;full_name:string;start_date?:string;end_date?:string;requested_duration?:string;net_earnings?:string;geofence_passed?:boolean;evidence?:string[]};
type Operations={canRegister:boolean;canRecord:boolean;canAssign:boolean;employees:Person[]};
type Management={employees:Person[];leaveTypes:Option[];tasks:Review[];leave:Review[];salary:Review[];incentives:Review[];attendance:Review[]};

export default function EmployeeManagement({token,admin=true}:{token:string;admin?:boolean}){
  const [designations,setDesignations]=useState<Option[]>([]);
  const [management,setManagement]=useState<Management>();
  const [operations,setOperations]=useState<Operations>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);

  async function request(path:string,body?:unknown){
    const response=await fetch(apiOrigin+"/api/employee/"+path,{
      method:body===undefined?"GET":"POST",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    const data=await response.json().catch(()=>null);
    if(!response.ok) throw new Error(data?.message??"Request failed ("+response.status+").");
    return data;
  }
  async function load(){
    const access:Operations=await request("operations");
    setOperations(access);
    if(access.canRegister) setDesignations((await request("registration-designations")).designations);
    if(admin) setManagement(await request("management"));
  }
  useEffect(()=>{void load().catch(error=>setMessage(error.message));},[token,admin]);
  async function submit(e:FormEvent<HTMLFormElement>,path:string){
    e.preventDefault();
    const form=e.currentTarget;
    const body:Record<string,unknown>=Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage("");
    try{
      if(typeof body.monthlyAllowance==="string") body.monthlyAllowance=Number(body.monthlyAllowance);
      for(const key of ["radius","latitude","longitude","scheduledMinutes","breakMinutes"]) if(typeof body[key]==="string") body[key]=Number(body[key]);
      if(path==="attendance/submit"&&body.photo instanceof File){
        if(body.photo.size>4*1024*1024)throw new Error("Choose a JPEG or PNG up to 4 MiB.");
        Object.assign(body,await captureAttendance(body.photo));
      }
      if(path==="tasks") body.deadline=new Date(String(body.deadline)).toISOString();
      if(path==="documents"&&body.pdf instanceof File){
        if(body.pdf.size>4*1024*1024)throw new Error("Choose a PDF up to 4 MiB.");
        const file=body.pdf;
        body.pdf=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onerror=()=>reject(new Error("The PDF could not be read."));
          reader.onload=()=>resolve(String(reader.result).split(",")[1]??"");
          reader.readAsDataURL(file);
        });
      }
      await request(path,body);
      form.reset();
      setMessage("Saved.");
      await load();
    }catch(error){setMessage(error instanceof Error?error.message:"Unable to save employee information.");}
    finally{setBusy(false);}
  }
  async function attendancePhoto(id:string){
    const response=await fetch(apiOrigin+"/api/employee/attendance/evidence/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token}});
    if(!response.ok) throw new Error("Attendance evidence is unavailable.");
    const blob=await response.blob();
    saveEmployeeFile(blob,blob.type==="image/png"?"attendance.png":"attendance.jpg");
  }
  const employees=operations?.employees??[];
  const employeeField=<label>Employee <select name="employeeId" required>
    <option value="">Select employee</option>{employees.map(person=><option key={person.id} value={person.id}>{person.full_name} · {person.employee_number}</option>)}
  </select></label>;
  return <section className="panel m05">
    <h2>Employee operations</h2>
    {message&&<p role="status">{message}</p>}
    {operations?.canRegister&&<details><summary>Register employee</summary>
      <form className="employee-admin-fields" onSubmit={e=>void submit(e,"register")}>
        <label>Full name <input name="fullName" required maxLength={150}/></label>
        <label>Email <input name="email" type="email" required maxLength={254}/></label>
        <label>Initial password <input name="password" type="password" minLength={12} required autoComplete="new-password"/></label>
        <label>Designation <select name="designationId" required>{designations.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <label>Genuine joining date <input name="joiningDate" type="date" required/></label>
        <label>Date of birth <input name="dateOfBirth" type="date" required/></label>
        <label>Residential address <textarea name="address" maxLength={500}/></label>
        <label>Mobile number <input name="phone" type="tel" maxLength={40}/></label>
        <label>Department <input name="department" maxLength={500}/></label>
        <button disabled={busy||!designations.length}>Register employee</button>
      </form>
    </details>}
    {operations?.canAssign&&<details><summary>Assign task</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"tasks")}>
          {employeeField}<label>Title <input name="title" required maxLength={255}/></label>
          <label>Description <textarea name="description" maxLength={5000}/></label>
          <label>Deadline <input name="deadline" type="datetime-local" required/></label>
          <button disabled={busy}>Assign task</button>
        </form>
      </details>}
      {operations?.canRecord&&<details><summary>Officer-captured attendance</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"attendance/submit")}>
          {employeeField}<label>Event <select name="event"><option value="check_in">Check in</option><option value="check_out">Check out</option></select></label>
          <label>Photograph <input type="file" name="photo" accept="image/jpeg,image/png" capture="environment" required/></label>
          <button disabled={busy}>Record evidence</button>
        </form>
      </details>}
      {management&&<>
      <details><summary>Daily work reports</summary><EmployeeWorkReports token={token} userId="" admin/></details>
      <details><summary>Monthly leave allowance</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"leave/types")}>
          <label>Leave type name <input name="name" maxLength={100} required/></label>
          <label>Leave type code <input name="code" pattern="[A-Z][A-Z0-9_]{1,29}" required/></label>
          <button disabled={busy}>Add leave type</button>
        </form>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"leave/policies")}>
          <label>Leave type <select name="leaveTypeId" required>{management.leaveTypes.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
          <label>Monthly allowance <input name="monthlyAllowance" type="number" min="0" max="31" required/></label>
          <label>Effective from <input name="effectiveFrom" type="date" required/></label>
          <button disabled={busy||!management.leaveTypes.length}>Save allowance</button>
        </form>
      </details>
      <details><summary>Record salary</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"salary")}>
          {employeeField}<label>Month <input name="month" type="month" required/></label>
          <label>Configuration reference <input name="configurationVersion" required maxLength={100}/></label>
          <label>Basic salary <input name="basic" type="number" min="0" step="0.01" required/></label>
          <label>Allowances <input name="allowances" type="number" min="0" step="0.01" required/></label>
          <label>Deductions <input name="deductions" type="number" min="0" step="0.01" required/></label>
          <button disabled={busy}>Record salary for approval</button>
        </form>
      </details>
      <details><summary>Issue official document</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"documents")}>
          {employeeField}<label>Document type <select name="type"><option value="id_card">ID card</option><option value="appointment_letter">Appointment letter</option><option value="experience_letter">Experience letter</option><option value="certificate">Certificate</option></select></label>
          <label>Title <input name="title" required maxLength={255}/></label>
          <label>Signed PDF <input name="pdf" type="file" accept="application/pdf" required/></label>
          <button disabled={busy}>Issue document</button>
        </form>
      </details>
      <details><summary>Authorized attendance locations</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"attendance/locations")}>
          <label>Location type <select name="kind"><option value="office">Office</option><option value="field">Field</option></select></label>
          <label>Location name <input name="name" maxLength={150} required/></label>
          <label>Address <input name="address" maxLength={1000} required/></label>
          <label>Latitude <input name="latitude" type="number" min="-90" max="90" step="any" required/></label>
          <label>Longitude <input name="longitude" type="number" min="-180" max="180" step="any" required/></label>
          <label>Authorized radius (metres) <input name="radius" type="number" min="1" required/></label>
          <button disabled={busy}>Save authorized location</button>
        </form>
      </details>
      <details><summary>Verify attendance ({management.attendance.length})</summary>
        {management.attendance.map(row=><form className="employee-admin-fields" key={row.id} onSubmit={e=>void submit(e,"attendance/"+row.id+"/verify")}>
          <p>{row.full_name} · {row.label} · {row.geofence_passed ? "Within an authorized location" : "Location exception"}</p>
          <div>{row.evidence?.map((id,index)=><button type="button" key={id} onClick={()=>void attendancePhoto(id).catch(error=>setMessage(error.message))}>Download photo {index+1}</button>)}</div>
          <label>Scheduled minutes <input name="scheduledMinutes" type="number" min="0" max="1440" required/></label>
          <label>Break minutes <input name="breakMinutes" type="number" min="0" max="1440" required/></label>
          <label>Verification remarks <textarea name="remarks" maxLength={2000} required/></label>
          <button disabled={busy}>Verify attendance</button>
        </form>)}
      </details>
      <details><summary>Task completion incentive rule</summary>
        <form className="employee-admin-fields" onSubmit={e=>void submit(e,"incentive-rules")}>
          <p>Select one employee or one designation.</p>
          <label>Employee <select name="employeeId"><option value="">None</option>{employees.map(person=><option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label>
          <label>Designation <select name="designationId"><option value="">None</option>{designations.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
          <label>Amount per approved task <input name="amount" type="number" min="0" step="0.01" required/></label>
          <label>Effective from <input name="effectiveFrom" type="date" required/></label>
          <label>Rule version <input name="version" maxLength={100} required/></label>
          <button disabled={busy}>Save incentive rule</button>
        </form>
      </details>
      {(["tasks","leave","salary","incentives"] as const).map(queue=><details key={queue}>
        <summary>{queue==="tasks"?"Task completion":queue==="leave"?"Leave":queue==="salary"?"Salary":"Incentive"} approvals ({management[queue].length})</summary>
        {management[queue].map(row=><form className="employee-admin-fields" key={row.id} onSubmit={e=>void submit(e,queue+"/"+row.id+"/approve")}>
          <p>{row.full_name} · {row.label}{row.start_date&&" · "+row.start_date+" to "+row.end_date+" · "+row.requested_duration+" days"}{row.net_earnings&&" · ₹"+row.net_earnings}</p>
          {queue==="leave"&&<label>Approval remarks <textarea name="remarks" required maxLength={2000}/></label>}
          <button disabled={busy}>Approve</button>
        </form>)}
      </details>)}
    </>}
  </section>;
}
