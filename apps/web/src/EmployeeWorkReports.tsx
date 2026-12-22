import {useEffect,useState,type FormEvent} from "react";
import {apiOrigin,saveEmployeeFile} from "./employeeDownload";

type Report={id:string;report_date:string;full_name:string;completed_activities:string;pending_responsibilities:string;work_description:string;challenges:string;has_evidence:boolean;admin_review:string;authorized_feedback:string;feedback_employee_id:string|null;submission_history:{action:string;at:string;remarks?:string}[]};

export default function EmployeeWorkReports({token,userId,admin=false}:{token:string;userId:string;admin?:boolean}){
  const [reports,setReports]=useState<Report[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [page,setPage]=useState(1);
  const [reviewers,setReviewers]=useState<{id:string;full_name:string}[]>([]);
  const [ready,setReady]=useState(false);
  async function request(path:string,body?:Record<string,unknown>){
    const response=await fetch(apiOrigin+"/api/employee/work-reports"+path,{
      method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined
    });
    if(!response.ok){
      const data=await response.json().catch(()=>null);
      throw new Error(data?.message??"Work report request failed ("+response.status+").");
    }
    return response;
  }
  async function load(){
    const response=await request("?page="+page);
    setReports((await response.json()).rows);
    setReady(true);
  }
  useEffect(()=>{
    void load().catch(error=>{setMessage(error.message);setReady(true);});
    if(admin)void fetch(apiOrigin+"/api/employee/operations",{headers:{Authorization:"Bearer "+token}})
      .then(async response=>{if(response.ok)setReviewers((await response.json()).employees);}).catch(()=>{});
  },[token,page,admin]);
  async function submit(event:FormEvent<HTMLFormElement>,path:string){
    event.preventDefault();
    const form=event.currentTarget;
    const fields:Record<string,unknown>=Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage("");
    try{
      const file=fields.attachment;
      delete fields.attachment;
      if(file instanceof File&&file.size){
        if(file.size>4*1024*1024)throw new Error("Evidence must be 4 MiB or smaller.");
        fields.attachment=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onerror=()=>reject(new Error("Evidence could not be read."));
          reader.onload=()=>resolve(String(reader.result).split(",")[1]??"");
          reader.readAsDataURL(file);
        });
      }
      await request(path,fields);
      form.reset();
      setMessage("Saved.");
      await load();
    }catch(error){setMessage(error instanceof Error?error.message:"Unable to save.");}
    finally{setBusy(false);}
  }
  async function download(id:string){
    try{
      const blob=await (await request("/"+id+"/evidence")).blob();
      const extension=blob.type==="application/pdf"?"pdf":blob.type==="image/png"?"png":"jpg";
      saveEmployeeFile(blob,"work-report-evidence."+extension);
    }catch(error){setMessage(error instanceof Error?error.message:"Evidence unavailable.");}
  }
  return <section className="panel employee-work-reports">
    <h2>Daily work reports</h2>
    {message&&<p role="status">{message}</p>}
    {!admin&&<form className="employee-admin-fields" onSubmit={event=>void submit(event,"")}>
      <label>Report date <input type="date" name="date" required/></label>
      <label>Completed activities <textarea name="completed" maxLength={5000} required/></label>
      <label>Pending responsibilities <textarea name="pending" maxLength={5000}/></label>
      <label>Work description <textarea name="description" maxLength={5000}/></label>
      <label>Challenges <textarea name="challenges" maxLength={5000}/></label>
      <label>Private supporting evidence <input type="file" name="attachment" accept="application/pdf,image/jpeg,image/png"/></label>
      <button disabled={busy}>Submit work report</button>
    </form>}
    <h3>{admin?"Reports for review":"Submission history and assigned reviews"}</h3>
    {!ready?<p role="status">Loading work reports…</p>:reports.length===0?<p>No work reports on this page.</p>:null}
    {reports.map(report=><details key={report.id}>
      <summary>{report.report_date} · {report.full_name}</summary>
      <dl>
        <dt>Completed activities</dt><dd>{report.completed_activities}</dd>
        <dt>Pending responsibilities</dt><dd>{report.pending_responsibilities||"None recorded"}</dd>
        <dt>Work description</dt><dd>{report.work_description||"None recorded"}</dd>
        <dt>Challenges</dt><dd>{report.challenges||"None recorded"}</dd>
      </dl>
      {report.has_evidence&&<button type="button" onClick={()=>void download(report.id)}>Download private evidence</button>}
      {admin&&reviewers.length>0&&<form className="employee-admin-fields" onSubmit={event=>void submit(event,"/"+report.id+"/reviewer")}>
        <label>Authorized reviewer <select name="employeeId" required defaultValue={report.feedback_employee_id??""}><option value="">Select employee</option>{reviewers.map(person=><option key={person.id} value={person.id}>{person.full_name}</option>)}</select></label>
        <button disabled={busy}>Assign reviewer</button>
      </form>}
      {(admin||report.feedback_employee_id===userId)&&<form className="employee-admin-fields" onSubmit={event=>void submit(event,"/"+report.id+"/review")}>
        <label>{admin?"Admin review":"Authorized feedback"} <textarea name="remarks" required maxLength={5000}/></label>
        <button disabled={busy}>Save review</button>
      </form>}
      <ol>{report.submission_history.map((entry,index)=><li key={index}>{entry.action} · {new Date(entry.at).toLocaleString("en-IN")}{entry.remarks&&<p>{entry.remarks}</p>}</li>)}</ol>
    </details>)}
    <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>{" "}
    <button disabled={reports.length<25} onClick={()=>setPage(page+1)}>Next</button>
  </section>;
}
