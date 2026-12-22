import {Overlay} from "./Overlay";
import YojanaMembershipReview from "./YojanaMembershipReview";
﻿import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useLocation,Link} from "react-router-dom";
const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
type Application={id:string;title:string;status:string;applicant_name:string;submitted_role:string;created_at:string;submitted_on:string|null;applicant_id:string;applicant_role?:string};
type Details={id:string;status:string;scheme_id:string;applicant_id:string;scheme_title:string;applicant_name:string;eligibility_issue:string|null;membership_pending:boolean;identity_pending:boolean;mandatory_requirements:{initial:string[];post:string[]};reapplication?:{beneficiary_id:string;groom_birth_date:string|null};can_contribute:boolean;can_review_agent:boolean;can_review_admin:boolean;payment?:{approved_amount:string;status:string};previous_application_id?:string;beneficiary_name:string;relationship:string;birth_date:string;groom_birth_date?:string;planned_marriage?:string;marriage_on?:string;activated_on:string|null;submitted_on?:string;requirements:{initial:string[];post:string[]};documents:{id:string;requirement:string;verified_by:string|null;mime_type:string}[];history:{action:string;reason:string|null;created_at:string}[]};
const label=(value:string)=>value.replaceAll("_"," ").toLowerCase().replace(/^./,s=>s.toUpperCase());

export default function YojanaBusinessApplications({token,admin=false,scheme,status="",network=false,profile=false,startOpen=false,intakeOpen=true}:{token:string;admin?:boolean;scheme?:string;status?:string;network?:boolean;profile?:boolean;startOpen?:boolean;intakeOpen?:boolean}){
  const linked=new URLSearchParams(useLocation().search).get("application");
  const [records,setRecords]=useState<Application[]>([]);
  const [total,setTotal]=useState(0);
  const [actor,setActor]=useState("");
  const [applicantRole,setApplicantRole]=useState("");
  const [counts,setCounts]=useState<Record<string,number>>({});
  const [page,setPage]=useState(1);
  const [filterStatus,setFilterStatus]=useState(status);
  const [filterScheme,setFilterScheme]=useState(scheme??"");
  const [query,setQuery]=useState("");
  const [resultKey,setResultKey]=useState("");
  const [identityMode,setIdentityMode]=useState("LINK");
  const applicationQuery=new URLSearchParams({scheme:filterScheme,status:filterStatus,q:query,page:String(page),pageSize:"20",scope:network?"network":"",role:applicantRole}).toString();
  const [selected,select]=useState<string|null>(linked);
  const [detail,setDetail]=useState<Details|null>(null);
  const [preview,setPreview]=useState(false);
  const [previewFile,setPreviewFile]=useState<{url:string;mime:string}|null>(null);
  const [applicantProfile,setApplicantProfile]=useState<{profile:{full_name:string;role_code:string;email:string;phone?:string;registration_id?:string;parent_agent?:string;has_photo:boolean};cases:Application[]}|null>(null);
  const [portrait,setPortrait]=useState("");
  useEffect(()=>()=>{if(previewFile)URL.revokeObjectURL(previewFile.url);},[previewFile]);
  useEffect(()=>()=>{if(portrait)URL.revokeObjectURL(portrait);},[portrait]);
  const [schemes,setSchemes]=useState<{id:string;title:string;scheme_key:string;status:string}[]>([]);
  const [draftScheme,setDraftScheme]=useState(scheme??"");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [reapply,setReapply]=useState(false);
  const [revision,refresh]=useState(0);
  const request=useCallback(async(path:string,body?:unknown)=>{
    const response=await fetch(api+path,{method:body===undefined?"GET":"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json();
    if(!response.ok)throw new Error(data.message||"Yojana request failed");
    return data;
  },[token]);
  useEffect(()=>{select(linked);},[linked]);
  useEffect(()=>{let live=true;fetch(api.replace(/\/master17$/,"")+"/auth/me",{headers:{Authorization:"Bearer "+token}})
    .then(r=>r.ok?r.json():null).then(data=>{if(live&&data)setActor(data.id);}).catch(()=>{});return()=>{live=false;};},[token]);
  useEffect(()=>{
    let live=true;
    const endpoint=admin?"/yojana/admin/applications?":"/yojana/applications?";
    request(endpoint+applicationQuery).then(data=>{if(live){setRecords(data.rows);setTotal(data.total??data.rows.length);setCounts(data.counts??{});setResultKey(applicationQuery);}}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,admin,applicationQuery,revision]);
  useEffect(()=>{
    let live=true;
    request("/yojana/schemes?pageSize=100"+(admin?"":"&status=ACTIVE")).then(data=>{if(live)setSchemes(data.rows);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,admin,revision]);
  const activeSchemes=schemes.filter(s=>s.status==="ACTIVE"&&["BETI_PADHAO","SHAADI"].includes(s.scheme_key));
  useEffect(()=>{
    let live=true;setDetail(null);setReapply(false);setPreview(false);setPreviewFile(null);setApplicantProfile(null);setPortrait("");
    if(selected)request("/yojana/applications/"+selected).then(data=>{if(live)setDetail(data);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,selected,revision]);
  async function action(path:string,body:unknown){
    setBusy(true);setError("");setMessage("");
    try{const data=await request(path,body);refresh(n=>n+1);setMessage(path.endsWith("/beneficiary-identity")?"Verified beneficiary ID: "+data.id:"Saved.");return data;}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const path="/yojana/applications/"+selected;
  const stage=!detail?.can_contribute?null:detail?.status==="AWAITING_MARRIAGE"?"post":["DRAFT","CORRECTION_REQUIRED"].includes(detail?.status??"")?(detail?.marriage_on?"post":"initial"):null;
  const transitions:Record<string,string[]>={DRAFT:["SUBMIT","CANCEL"],CORRECTION_REQUIRED:["SUBMIT","CANCEL"],PENDING_AGENT:["FORWARD","CORRECT","REJECT"],
    PENDING_ADMIN:detail?.requirements.post.length?["PRELIMINARY","CORRECT","REJECT"]:["VERIFY","CORRECT","REJECT"],
    AWAITING_MARRIAGE:["POST_MARRIAGE"],PENDING_FINAL_VERIFICATION:["VERIFY","REJECT"],VERIFIED:["APPROVE","REJECT"],REJECTED:["REOPEN"]};
  const options=(transitions[detail?.status??""]??[]).filter(option=>option==="SUBMIT"?false:["CANCEL","POST_MARRIAGE"].includes(option)?detail?.can_contribute:
      detail?.can_review_admin||detail?.can_review_agent&&["FORWARD","CORRECT","REJECT"].includes(option));
  function form(event:FormEvent<HTMLFormElement>){event.preventDefault();return Object.fromEntries(new FormData(event.currentTarget));}
  const visibleRecords=resultKey===applicationQuery?records:[];
  function exportPage(){
    const cell=(value:string)=>'"'+(/^[=+@\-\t\r]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
    const csv=[["Application ID","Scheme","Status","Submitting role","Submitted on"],...visibleRecords.map(row=>
      [row.id,row.title,row.status,row.submitted_role,row.submitted_on??""])].map(row=>row.map(cell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="yojana-applications-page-"+page+".csv";link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="ay-panel">
    <h2>{network?"Yojana Requests":profile?"My Yojana Applications":"Verified beneficiary applications"}</h2>
    {network&&<div className="ay-metrics">{[["Total requests",Object.values(counts).reduce((a,b)=>a+b,0)],["Pending review",counts.PENDING_AGENT??0],["Correction required",counts.CORRECTION_REQUIRED??0],["Forwarded / at Admin",(counts.PENDING_ADMIN??0)+(counts.PENDING_FINAL_VERIFICATION??0)],["Rejected",counts.REJECTED??0],["Admin-approved",counts.APPROVED??0]].map(([label,n])=><div className="ay-panel" key={label}><span>{label}</span><strong>{n}</strong></div>)}</div>}
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {admin&&<details><summary>Verify a Foundation beneficiary identity</summary>
      <p>Reuse the Foundation reference for every application. Enter an opaque Foundation UUID only. Keep Aadhaar numbers out of these fields.</p>
      <form className="ay-grid" onSubmit={e=>{const data=form(e);void action("/yojana/admin/beneficiary-identity",{...data,mode:identityMode,attested:data.attested==="on",registry_confirmed:data.registry_confirmed==="on"});}}>
        <label>Identity workflow<select value={identityMode} onChange={e=>setIdentityMode(e.target.value)}><option value="LINK">Link an existing verified beneficiary</option><option value="REGISTER">Register an identity verified outside this application</option></select></label><label>Registered applicant ID<input required name="applicant_id"/></label><label>Canonical Foundation person reference<input required name="foundation_reference" autoComplete="off"/></label>
        {identityMode==="REGISTER"&&<><label>Beneficiary name<input required name="beneficiary_name" maxLength={150}/></label><label>Verified birth date<input required name="birth_date" type="date"/></label><label><input required type="checkbox" name="registry_confirmed"/>I confirmed this reference in the Foundation registry and checked for prior records.</label></>}
        <label>Verified relationship<select name="relationship"><option value="PARENT">Parent</option><option value="LEGAL_GUARDIAN">Legal guardian</option></select></label>
        <label><input required type="checkbox" name="attested"/>Verified identity and relationship using Foundation records</label>
        <button className="secondary" disabled={busy}>Save verified identity</button>
      </form>
    </details>}
    {!network&&!profile&&intakeOpen&&<details open={startOpen||undefined}><summary>Create application draft</summary>
      {activeSchemes.length?<form className="ay-grid" onSubmit={async e=>{const saved=await action("/yojana/applications",form(e));if(saved)select(saved.id);}}>
        <label>Scheme<select required name="scheme_id" value={draftScheme} onChange={e=>setDraftScheme(e.target.value)}><option value="">Choose a scheme</option>{activeSchemes.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Registered applicant ID<input required name="applicant_id" defaultValue={actor} key={actor}/></label><label>Verified beneficiary ID<input required name="beneficiary_id"/></label>
        {schemes.find(item=>item.id===draftScheme)?.scheme_key==="SHAADI"&&<><label>Planned marriage date<input required name="planned_marriage" type="date"/></label>
          <label>Groom birth date<input required name="groom_birth_date" type="date"/></label></>}
        <button className="primary" disabled={busy}>Create draft</button>
      </form>:<p>Applications require an active scheme with an approved benefit amount.</p>}
    </details>}
    {(admin||network)&&<div className="ay-grid">
      <label>Search applications<input type="search" maxLength={100} value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label>
      {!scheme&&<label>Scheme filter<select value={filterScheme} onChange={e=>{setFilterScheme(e.target.value);setPage(1);}}><option value="">All schemes</option>{schemes.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      {network&&<label>Applicant role<select value={applicantRole} onChange={e=>{setApplicantRole(e.target.value);setPage(1);}}><option value="">All applicant roles</option><option value="MEMBER">Member</option><option value="SUB_AGENT">Sub-Agent</option></select></label>}
      <label>Status filter<select value={filterStatus} onChange={e=>{setFilterStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>
        {[...(admin?["PENDING","DRAFT"]:[]),"PENDING_AGENT","PENDING_ADMIN","CORRECTION_REQUIRED","AWAITING_MARRIAGE","PENDING_FINAL_VERIFICATION","VERIFIED","APPROVED","REJECTED","CANCELLED"].map(item=><option key={item} value={item}>{item==="PENDING"?"Pending (all stages)":label(item)}</option>)}</select></label>
    </div>}
    {profile?<div className="ay-schemes">{visibleRecords.map(row=><article key={row.id} className="ay-panel ay-card"><h3>{row.title}</h3><p>{label(row.status)}</p><p>{row.submitted_on||"Awaiting submission"}</p><small>{row.id}</small><button className="secondary" onClick={()=>select(row.id)}>View application</button></article>)}</div>:<div className="ay-scroll" tabIndex={0}><table><thead><tr><th>Applicant</th><th>Scheme</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{visibleRecords.map(row=><tr key={row.id}><td>{row.applicant_name}{admin&&<div><Link to={"/admin/profile/"+row.applicant_id}>Applicant record</Link></div>}</td><td>{row.title}</td><td>{label(row.status)}</td>
        <td><button className="secondary" onClick={()=>select(row.id)}>Open application</button></td></tr>)}</tbody></table></div>}
    {<div className="ay-actions"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} ? {resultKey===applicationQuery?total:"?"} applications</span><button className="secondary" disabled={resultKey!==applicationQuery||page*20>=total} onClick={()=>setPage(page+1)}>Next</button>{admin&&!network&&<button className="secondary" disabled={!visibleRecords.length} onClick={exportPage}>Export this page</button>}</div>}
    {detail&&<section className="ay-panel"><h3>{label(detail.status)}</h3><p>Application reference {detail.id}</p>{detail.previous_application_id&&<p>Previous application {detail.previous_application_id}</p>}
      {detail.membership_pending&&<p role="status">Membership verification pending — your application will be reviewed by the Foundation.</p>}
      {detail.identity_pending&&<p role="status">Beneficiary identity verification pending.</p>}
      {detail.eligibility_issue&&<p role="status">{detail.eligibility_issue}</p>}
      {admin&&detail.can_review_admin&&detail.submitted_on&&["PENDING_AGENT","PENDING_ADMIN","CORRECTION_REQUIRED","AWAITING_MARRIAGE","PENDING_FINAL_VERIFICATION","VERIFIED"].includes(detail.status)&&
        <YojanaMembershipReview key={detail.id+revision} token={token} path={path} request={request} identityPending={detail.identity_pending} busy={busy} onChange={()=>refresh(value=>value+1)}/>}
      <p>{detail.documents.length} of {detail.requirements.initial.length+detail.requirements.post.length} documents supplied</p>
      {detail.payment&&<p>Approved amount {detail.payment.approved_amount} INR ? {label(detail.payment.status)}</p>}<dl>
      <dt>Beneficiary</dt><dd>{detail.beneficiary_name} ? {label(detail.relationship)}</dd>
      <dt>{detail.identity_pending?"Reported birth date":"Verified birth date"}</dt><dd>{detail.birth_date}</dd><dt>Qualifying activation</dt><dd>{detail.activated_on??"Pending verification"}</dd>
      {detail.submitted_on&&<><dt>Submitted on</dt><dd>{detail.submitted_on}</dd></>}
      {detail.groom_birth_date&&<><dt>Groom birth date to verify</dt><dd>{detail.groom_birth_date}</dd><dt>Planned marriage</dt><dd>{detail.planned_marriage}</dd><dt>Actual marriage</dt><dd>{detail.marriage_on||"Awaiting confirmation"}</dd></>}
    </dl>
      <ul>{[...detail.requirements.initial,...detail.requirements.post].map(key=>{
        const file=detail.documents.find(item=>item.requirement===key);
        return <li key={key}>{label(key)} · {file?.verified_by?"Verified":file?"Uploaded":"Required"}
          {file&&<><button className="secondary" onClick={async()=>{
            try{const res=await fetch(api+path+"/documents/"+file.id,{headers:{Authorization:"Bearer "+token}});
              if(!res.ok)throw new Error("Document unavailable");
              const url=URL.createObjectURL(await res.blob());const link=document.createElement("a");
              link.href=url;link.download=key+"."+file.mime_type.split("/")[1];link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
            }catch(e){setError((e as Error).message);}
          }}>Download</button>
          {admin&&!file.verified_by&&["PENDING_ADMIN","PENDING_FINAL_VERIFICATION"].includes(detail.status)&&
          <button className="secondary" disabled={busy} onClick={()=>{if(window.confirm("I verified the document matches the requirement and beneficiary."))void action(path+"/documents/"+file.id+"/verify",{attested:true});}}>Verify document</button>}</>}
        </li>;
      })}</ul>
      {stage&&<form className="ay-grid" onSubmit={async e=>{
        const data=form(e),file=data.file;
        if(!(file instanceof File)||!file.size||file.size>5242880){setError("Select a file of up to 5 MB.");return;}
        try{
          const data_base64=await new Promise<string>((resolve,reject)=>{
            const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file);
          });
          await action(path+"/documents",{requirement:data.requirement,mime_type:file.type,data_base64});
        }catch{setError("The selected file could not be read.");}
      }}><label>Document requirement<select name="requirement">{detail.requirements[stage].map(key=><option key={key} value={key}>{label(key)}</option>)}</select></label>
        <label>Supporting file<input required type="file" name="file" accept="application/pdf,image/*"/></label><button className="secondary" disabled={busy}>Upload evidence</button></form>}
      {!!options.length&&<form className="ay-grid" onSubmit={e=>{const values=form(e);if(window.confirm("Confirm this application action?"))void action(path+"/transition",{...values,declared:values.declared==="on",attested:values.attested==="on"});}}>
        <label>Action<select name="action">{options.map(item=><option key={item} value={item}>{label(item)}</option>)}</select></label>
        {options.includes("SUBMIT")&&<label><input type="checkbox" name="declared"/>I confirm the information and consent to Foundation review of the supplied evidence.</label>}
        {options.includes("FORWARD")&&<label><input type="checkbox" name="attested"/>I reviewed the supporting information for this stage.</label>}
        <label>Review notes or reason<textarea name="reason" maxLength={1000}/></label>
        {detail.status==="AWAITING_MARRIAGE"&&<label>Actual marriage date<input name="marriage_on" type="date" required/></label>}
        <button className="primary" disabled={busy}>Save action</button>
      </form>}
      {detail.reapplication&&<button type="button" className="secondary" onClick={()=>setReapply(!reapply)}>Reapply</button>}
      {reapply&&detail.reapplication&&<form className="ay-grid" onSubmit={async e=>{
        const next=await action("/yojana/applications",{...form(e),scheme_id:detail.scheme_id,applicant_id:detail.applicant_id,beneficiary_id:detail.reapplication!.beneficiary_id});
        if(next)select(next.id);
      }}>{detail.reapplication.groom_birth_date&&<>
        <label>New planned marriage date<input required name="planned_marriage" type="date"/></label>
        <label>Groom birth date<input required name="groom_birth_date" type="date" defaultValue={detail.reapplication.groom_birth_date}/></label>
      </>}<button className="primary" disabled={busy}>Create new draft</button></form>}
      {(network||admin)&&<button className="secondary" onClick={async()=>{
        try{const data=await request(path+"/applicant-profile");setApplicantProfile(data);
          if(data.profile.has_photo){const photo=await fetch(api+path+"/applicant-photo",{headers:{Authorization:"Bearer "+token}});
            if(photo.ok)setPortrait(URL.createObjectURL(await photo.blob()));}
        }catch(e){setError((e as Error).message);}
      }}>Open authorized applicant profile</button>}
      {applicantProfile&&<section className="ay-panel"><h3>{applicantProfile.profile.full_name}</h3>
        {portrait&&<img src={portrait} alt="Verified applicant" width={96} height={96}/>}
        <dl><dt>Registration ID</dt><dd>{applicantProfile.profile.registration_id||"Unavailable"}</dd>
          <dt>Role</dt><dd>{label(applicantProfile.profile.role_code)}</dd>
          <dt>Email</dt><dd>{applicantProfile.profile.email}</dd><dt>Phone</dt><dd>{applicantProfile.profile.phone||"Unavailable"}</dd>
          <dt>Verified membership activation</dt><dd>{detail.activated_on}</dd><dt>Parent Agent</dt><dd>{applicantProfile.profile.parent_agent||"Unassigned"}</dd>
          <dt>Beneficiary</dt><dd>{detail.beneficiary_name} ? {label(detail.relationship)}</dd></dl>
        <h4>Authorized application history</h4><ul>{applicantProfile.cases.map(item=><li key={item.id}><button className="secondary" onClick={()=>select(item.id)}>{item.title} ? {label(item.status)}</button></li>)}</ul>
      </section>}
      {detail.can_contribute&&["DRAFT","CORRECTION_REQUIRED"].includes(detail.status)&&<button className="primary" onClick={()=>setPreview(true)}>Preview application</button>}
      {preview&&<Overlay label="Application preview" editable={false} busy={busy} onClose={()=>{setPreview(false);setPreviewFile(null);}}><div className="drawer ay-drawer"><header><h2>Application preview</h2></header>
        <section className="ay-panel"><h3>{detail.scheme_title}</h3><p>Applicant {detail.applicant_name}</p><p>Beneficiary {detail.beneficiary_name} ? {label(detail.relationship)}</p>
          <p>Verified birth date {detail.birth_date}</p><p>Membership activation {detail.activated_on}</p>
          {detail.planned_marriage&&<p>Planned marriage {detail.planned_marriage}</p>}
          <p>{detail.eligibility_issue||(detail.membership_pending||detail.identity_pending?"Eligibility will be assessed once verification is complete.":"Recorded dates meet the scheme eligibility checks.")}</p>
          <p>Bank details {detail.documents.some(f=>f.requirement==="bank_details")?"on file and masked":"awaiting evidence"}</p>
          <h3>Document checklist</h3><ul>{[...detail.requirements.initial,...detail.requirements.post].map(key=>{
            const file=detail.documents.find(item=>item.requirement===key);
            return <li key={key}>{label(key)} ? {file?"Uploaded":"Missing"} {file&&key!=="bank_details"&&<button className="secondary" onClick={async()=>{
              try{const res=await fetch(api+path+"/documents/"+file.id,{headers:{Authorization:"Bearer "+token}});
                if(!res.ok)throw new Error("Document preview unavailable");const blob=await res.blob();
                setPreviewFile({url:URL.createObjectURL(blob),mime:blob.type});
              }catch(e){setError((e as Error).message);}
            }}>Preview document</button>}</li>;
          })}</ul>
          {previewFile&&(previewFile.mime.startsWith("image/")?<img style={{maxWidth:"100%"}} src={previewFile.url} alt="Uploaded evidence"/>:
            <iframe sandbox="" title="Uploaded evidence" src={previewFile.url} style={{width:"100%",minHeight:240}}/>)}
          {error&&<p role="alert">{error}</p>}
          <form onSubmit={async e=>{const values=form(e);const saved=await action(path+"/transition",{action:"SUBMIT",declared:values.declared==="on"});if(saved){setPreview(false);setPreviewFile(null);}}}>
            <label><input required type="checkbox" name="declared"/>I confirm the information and consent to Foundation review of the supplied evidence.</label>
            <div className="ay-actions"><button type="button" className="secondary" onClick={()=>{setPreview(false);setPreviewFile(null);}}>Edit application</button>
              <button type="button" className="secondary" onClick={()=>{setPreview(false);setPreviewFile(null);setMessage("Your draft and uploaded evidence are saved.");}}>Save draft</button>
              <button className="primary" disabled={busy||!!detail.eligibility_issue}>Confirm submission</button></div>
          </form>
        </section></div></Overlay>}
      <h3>Review history</h3><ul>{detail.history.map((row,index)=><li key={index}>{label(row.action)}{row.reason?" · "+row.reason:""}</li>)}</ul>
    </section>}
  </section>;
}
