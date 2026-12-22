import {useEffect,useState} from "react";
import {CmsDialog} from "./CmsDialog";

type Row={id:string;application_ref:string;application_type:string;full_name:string;status:string;email?:string;mobile_number?:string;user_id?:string;[key:string]:unknown};
type Document={id:string;document_type:string;document_subtype?:string;original_name:string;mime_type:string;status:string;review_reason?:string;member_kyc_document_id?:string};
type Activity={id:string;action:string;reason?:string;created_at:string};
type Detail={application:Row;documents:Document[];history:Activity[]};
const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/admin";
const label=(value:string)=>value.replaceAll("_"," ");
const statuses=["PENDING_REVIEW","UNDER_VERIFICATION","CORRECTION_REQUIRED","APPROVED","REJECTED"];

export function RegistrationReview({token,kind}:{token:string;kind:"MEMBERSHIP"|"AGENT"}){
 const [rows,setRows]=useState<Row[]>([]);
 const [total,setTotal]=useState(0);
 const [page,setPage]=useState(1);
 const [query,setQuery]=useState("");
 const [status,setStatus]=useState("PENDING_REVIEW");
 const [revise,setRevise]=useState(0);
 const [detail,setDetail]=useState<Detail|null>(null);
 const [preview,setPreview]=useState<{url:string;image:boolean}|null>(null);
 const [remarks,setRemarks]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 const [loading,setLoading]=useState(true);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
 async function request(path:string,options:RequestInit={}){
  const response=await fetch(api+path,{...options,headers:{Authorization:"Bearer "+token,...(options.body?{"Content-Type":"application/json"}:{}),...options.headers},cache:"no-store"});
  if(!response.ok){const info=await response.json().catch(()=>({}));throw Error(info.message||"Registration request failed.");}
  return response;
 }
 useEffect(()=>{
  const controller=new AbortController();
  const params=new URLSearchParams({type:kind,status,q:query,page:String(page)});
  setLoading(true);setError("");
  request("/registrations?"+params,{signal:controller.signal}).then(async response=>{
   const data=await response.json();
   if(!controller.signal.aborted){setRows(data.rows);setTotal(data.total);}
  }).catch(reason=>{if(!controller.signal.aborted)setError(reason.message);})
    .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[kind,token,query,status,page,revise]);
 async function open(id:string){
  setBusy(true);setError("");setRemarks("");setPreview(null);
  try{setDetail(await (await request("/registrations/"+id)).json());}
  catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
  finally{setBusy(false);}
 }
 async function decide(action:string,data:object,path?:string){
  const id=detail?.application.id;
  if(!id||busy)return;
  setBusy(true);setError("");setSuccess("");
  try{
   await request(path||"/registrations/"+id+action,{method:"POST",body:JSON.stringify(data)});
   setDetail(await (await request("/registrations/"+id)).json());
   setRemarks("");setSuccess("Review saved.");setRevise(value=>value+1);
  }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
  finally{setBusy(false);}
 }
 async function showDocument(file:Document){
  if(!detail)return;
  setError("");
  try{
   const response=await request("/registrations/"+detail.application.id+"/documents/"+file.id+"/download");
   const blob=await response.blob();
   setPreview({url:URL.createObjectURL(blob),image:blob.type.startsWith("image/")});
  }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
 }
 function reviewDocument(file:Document,decision:"APPROVED"|"REJECTED"){
  const user=detail?.application.user_id;
  if(kind==="MEMBERSHIP"&&user&&file.member_kyc_document_id){
   void decide("",{decision,reason:remarks.trim()||"Reviewed application document"},"/master05/kyc/"+file.member_kyc_document_id+"/review?member="+encodeURIComponent(user));
  }else if(kind==="AGENT"){
   void decide("/documents/"+file.id+"/review",{status:decision,reason:remarks});
  }else setError("The canonical Member document reference is missing.");
 }
 function finalDecision(approve:boolean){
  const row=detail?.application;
  if(!row)return;
  if(!approve&&!remarks.trim()){setError("Enter a rejection reason.");return;}
  if(kind==="MEMBERSHIP"&&row.user_id){
   void decide("",{decision:approve?"VERIFIED":"REJECTED",reason:remarks.trim()||"Approved after application review"},"/master05/users/"+row.user_id+"/verify");
  }else if(kind==="AGENT"){
   void decide(approve?"/approve":"/status",approve?{reason:remarks}:{status:"REJECTED",reason:remarks});
  }
 }
 const terminal=detail&&["APPROVED","REJECTED"].includes(detail.application.status);
 const approvedIdentity=detail?.documents.some(item=>item.document_type==="IDENTITY_PROOF"&&item.status==="APPROVED");
 return <section className="panel admin-workspace m05" aria-label={kind==="AGENT"?"Agent applications":"Membership applications"}>
  <header className="panel-header"><h2>{kind==="AGENT"?"Agent applications":"Membership applications"}</h2></header>
  <div className="m05-toolbar">
   <div className="table-search"><input aria-label="Search applications" placeholder="Search applications" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></div>
   <select aria-label="Application status" value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}>
    <option value="ALL">All statuses</option>{statuses.map(item=><option key={item} value={item}>{label(item)}</option>)}
   </select>
   <span>{total} applications</span>
  </div>
  {!detail&&error&&<p className="error" role="alert">{error}</p>}
  <div className="table-scroll" tabIndex={0} role="region" aria-label="Application records"><table className="m05-table">
   <thead><tr><th>Reference</th><th>Applicant</th><th>Status</th><th>Review</th></tr></thead>
   <tbody>{rows.map(row=><tr key={row.id}><td>{row.application_ref}</td><td>{row.full_name}</td><td>{label(row.status)}</td>
    <td><button className="secondary" disabled={busy} onClick={()=>void open(row.id)}>Review application</button></td></tr>)}</tbody>
  </table></div>
  {!rows.length&&<p role="status">{loading?"Loading applications…":"No matching applications."}</p>}
  {total>20&&<div className="m05-form-actions"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
   <button className="secondary" disabled={page*20>=total} onClick={()=>setPage(page+1)}>Next</button></div>}
  {detail&&<CmsDialog title={detail.application.application_ref} error={error} busy={busy} onClose={()=>{setDetail(null);setPreview(null);setError("");}}
   actions={<button className="secondary" type="button" onClick={()=>{setDetail(null);setPreview(null);}}>Close</button>}>
   <div><h3>{detail.application.full_name}</h3><p>{label(detail.application.status)}</p></div>
   <dl className="admin-profile-details">{["father_name","mother_name","spouse_name","date_of_birth","gender","email","mobile_number","residential_address",
    "village_or_locality","city","district","state","pin_code","preferred_working_district","preferred_working_area","educational_qualification","current_occupation",
    "relevant_experience","reason_for_joining"].filter(key=>detail.application[key]).map(key=><div key={key}><dt>{label(key)}</dt><dd>{String(detail.application[key]).slice(0,1600)}</dd></div>)}</dl>
   <h3>Private applicant documents</h3>
   {detail.documents.map(file=><div className="m05-form-actions" key={file.id}>
    <span>{label(file.document_type)} · {label(file.status)}</span>
    <button type="button" className="secondary" onClick={()=>void showDocument(file)}>Preview {label(file.document_type)}</button>
    {!terminal&&<><button type="button" className="secondary" disabled={busy||file.status!=="PENDING"} onClick={()=>reviewDocument(file,"APPROVED")}>Approve {label(file.document_type)}</button>
     <button type="button" className="secondary" disabled={busy||file.status!=="PENDING"||!remarks.trim()} onClick={()=>reviewDocument(file,"REJECTED")}>Reject {label(file.document_type)}</button></>}
   </div>)}
   {preview&&<div>{preview.image?<img src={preview.url} alt="Applicant document preview" style={{maxWidth:"100%",maxHeight:"38dvh"}}/>:
    <iframe src={preview.url} title="Applicant PDF preview" style={{width:"100%",height:"48dvh",border:0}}/>}
    <button type="button" className="secondary" onClick={()=>setPreview(null)}>Hide document preview</button></div>}
   {!terminal&&<><label>Review remarks<textarea value={remarks} maxLength={500} onChange={event=>setRemarks(event.target.value)}/></label>
    {kind==="MEMBERSHIP"&&!approvedIdentity&&<p>Approved identity proof is mandatory for Member verification.</p>}
    <div className="m05-form-actions">
     <button className="secondary" disabled={busy} onClick={()=>void decide("/status",{status:"UNDER_VERIFICATION",reason:remarks})}>Start review</button>
     <button className="secondary" disabled={busy||remarks.trim().length<5} onClick={()=>void decide("/request-correction",{reason:remarks})}>Request correction</button>
     <button className="secondary" disabled={busy||!remarks.trim()} onClick={()=>finalDecision(false)}>Reject application</button>
     <button className="primary" disabled={busy||!approvedIdentity} onClick={()=>finalDecision(true)}>{kind==="MEMBERSHIP"?"Verify Member":"Approve Agent application"}</button>
    </div></>}
   {success&&<p role="status">{success}</p>}
   <h3>Application history</h3><ul>{detail.history.map(event=><li key={event.id}>{label(event.action)} · {new Date(event.created_at).toLocaleString()}{event.reason&&" · "+event.reason}</li>)}</ul>
  </CmsDialog>}
 </section>;
}
