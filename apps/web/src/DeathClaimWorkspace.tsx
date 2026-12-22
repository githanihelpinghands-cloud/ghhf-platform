import {useEffect,useState,type ChangeEvent,type FormEvent} from "react";
import {HeartHandshake,ShieldCheck,Clock3,FileCheck2,History} from "lucide-react";
import {Overlay} from "./Overlay";
import MembershipEligibilityPopup,{type MembershipEligibility} from "./MembershipEligibilityPopup";
import {useLocation} from "react-router-dom";
import "./deathClaimWorkspace.css";

const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master19/death-claims";
const stages=["Applicant information","Deceased person","Death certificate","Nominee or representative","Bank account","Supporting evidence","Preview and declaration"];
const blank={deceased_user_id:"",deceased_name:"",deceased_registration:"",deceased_birth_date:"",deceased_address:"",
  death_date:"",death_place:"",death_cause:"",death_certificate_number:"",death_certificate_authority:"",certificate_issue_date:"",
  claimant_name:"",claimant_relationship:"",claimant_category:"",claimant_mobile:"",claimant_email:"",claimant_address:"",
  bank_account_holder:"",bank_name:"",bank_branch:"",bank_account_number:"",bank_account_confirmation:"",bank_ifsc:"",hospital_evidence:false};
type Fields=typeof blank;
type Person={id:string;full_name:string;registration_id:string|null;role_code:string;phone?:string;email?:string;address?:string;registered_at?:string};
type CaseRow={id:string;application_reference:string;status:string;requester_name:string;deceased_name:string|null;updated_at:string};
type Evidence={id:string;category:string;mime_type:string};
type Claim=CaseRow&Partial<Fields>&{form_details:Partial<Fields>;applicant:Person;deceased:Person|null;bank_last_four:string|null;is_late:boolean;
  late_exception:boolean;death_date:string|null;normal_deadline:string|null;deceased_user_id_verified:boolean;
  membership:{activated_on:string|null;eligible_from:string|null;eligible:boolean};required_documents:string[];
  review_checks:Record<string,boolean>;documents:Evidence[];history:{new_status:string;actor_name:string;remarks:string|null;created_at:string}[];approved_amount?:string};
const readable=(value:string)=>value.toLowerCase().replaceAll("_"," ").replace(/^./,letter=>letter.toUpperCase());
const formatDate=(value?:string|null)=>value?new Date(value).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}):"Unavailable";

function Applicant({person}:{person:Person}){
  return <dl className="dc-values">{[["Full name",person.full_name],["Registered role",readable(person.role_code)],
    ["Registration ID",person.registration_id],["Registered mobile",person.phone],["Registered email",person.email],
    ["Residential address",person.address],["Account registration",formatDate(person.registered_at)]].map(([label,value])=>
    <div key={label}><dt>{label}</dt><dd>{value||"Unavailable"}</dd></div>)}</dl>;
}

export default function DeathClaimWorkspace({token,mode="applicant"}:{token:string;mode?:"applicant"|"network"|"admin"}){
  const [rows,setRows]=useState<CaseRow[]>([]);
  const [context,setContext]=useState<{applicant:Person;categories:string[]}|null>(null);
  const [selected,setSelected]=useState<Claim|null>(null);
  const [form,setForm]=useState<Fields>(blank);
  const [wizard,setWizard]=useState(false);
  const [step,setStep]=useState(0);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [loadError,setLoadError]=useState("");
  const [contextError,setContextError]=useState("");
  const [openingDraft,setOpeningDraft]=useState<string|null>(null);
  const [preliminary,setPreliminary]=useState(false);
  const [membershipResult,setMembershipResult]=useState<MembershipEligibility|null>(null);
  const [message,setMessage]=useState("");
  const [consent,setConsent]=useState(false);
  const [query,setQuery]=useState("");
  const [directory,setDirectory]=useState<Person[]>([]);
  const [linked,setLinked]=useState("");
  const [reviewId,setReviewId]=useState("");
  const [progress,setProgress]=useState<{category:string;value:number}|null>(null);
  const [preview,setPreview]=useState<{url:string;mime:string;category:string}|null>(null);
  const applicantMode=mode==="applicant";
  const requested=new URLSearchParams(useLocation().search).get("claim");

  async function request(suffix="",method="GET",body?:unknown){
    const response=await fetch(api+suffix,{method,cache:"no-store",headers:{Authorization:"Bearer "+token,
      ...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.message||"The claim request failed.");
    return data;
  }
  async function load(){
    setLoading(true);setLoadError("");
    try{
      const list=await request(mode==="network"?"?scope=network":"");
      setRows(list.rows);
    }catch(reason){setLoadError((reason as Error).message);}finally{setLoading(false);}
  }
  async function loadContext(){
    setContextError("");
    try{setContext(await request("/context"));}
    catch(reason){setContextError((reason as Error).message);}
  }
  useEffect(()=>{void load();},[token,mode]);
  useEffect(()=>{void loadContext();},[token]);
  useEffect(()=>{if(requested)open(requested);},[token,mode,requested]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  useEffect(()=>{document.querySelector(".dc-stage")?.scrollTo(0,0);},[step]);
  async function run(work:()=>Promise<void>){
    setBusy(true);setError("");setMessage("");
    try{await work();}catch(reason){setError((reason as Error).message);}finally{setBusy(false);}
  }
  function hydrate(claim:Claim){
    setSelected(claim);setReviewId(claim.deceased_user_id??"");
    setLinked(claim.deceased?.full_name??"");
    setForm(Object.fromEntries(Object.entries(blank).map(([name,fallback])=>
      [name,(claim.form_details as Record<string,unknown>)[name]??(claim as unknown as Record<string,unknown>)[name]??fallback])) as Fields);
  }
  function open(id:string,edit=false){
    void run(async()=>{hydrate(await request("/"+id));setStep(0);setConsent(false);setPreview(null);setDirectory([]);setQuery("");setWizard(edit);});
  }
  function create(){
    void run(async()=>{
      const subject={deceased_user_id:form.deceased_user_id||null,death_date:form.death_date||null};
      if(!openingDraft){
        const result:MembershipEligibility=await request("/eligibility","POST",subject);
        if(result.status==="INELIGIBLE"){setPreliminary(false);setMembershipResult(result);return;}
      }
      const draftId=openingDraft??(await request("","POST",subject)).id;
      setOpeningDraft(draftId);
      hydrate(await request("/"+draftId));setOpeningDraft(null);setPreliminary(false);setStep(0);setConsent(false);setPreview(null);setDirectory([]);setQuery("");setWizard(true);
      void load();
      if(!context)void loadContext();
    });
  }
  function startApplication(){
    if(openingDraft){create();return;}
    setError("");setMessage("");setForm(blank);setQuery("");setDirectory([]);setLinked("");setPreliminary(true);
  }
  async function save(){
    if(!selected)return;
    await request("/"+selected.id,"PATCH",form);
    const fresh:Claim=await request("/"+selected.id);
    setSelected(fresh);
    if(form.bank_account_number)setForm(value=>({...value,bank_account_number:"",bank_account_confirmation:""}));
  }
  function textField(key:keyof Fields,label:string,type="text"){
    return <label key={key}>{label}<input type={type} aria-label={label} value={String(form[key])} autoComplete={type==="password"?"off":undefined}
      inputMode={type==="password"?"numeric":undefined} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>;
  }
  async function search(event:FormEvent){
    event.preventDefault();
    await run(async()=>{const result=await request("/registrations?q="+encodeURIComponent(query));setDirectory(result.rows);if(!result.rows.length)setMessage("No matching registrations in your authorized directory.");});
  }
  function directorySearch(review=false){
    return <div className="dc-directory">
      <form className="dc-inline" onSubmit={search}><label>Search authorized registrations<input value={query} minLength={3} onChange={e=>setQuery(e.target.value)}/></label>
        <button className="secondary" disabled={busy||query.trim().length<3}>Search</button></form>
      {directory.length>0&&<ul>{directory.map(person=><li key={person.id}><button className="secondary" onClick={()=>{
        if(review)setReviewId(person.id);else setForm(value=>({...value,deceased_user_id:person.id,deceased_name:person.full_name,deceased_registration:person.registration_id??""}));
        setLinked(person.full_name);setDirectory([]);
      }}>{person.full_name} · {person.registration_id??readable(person.role_code)}</button></li>)}</ul>}
      {linked&&<p role="status">Selected registration: {linked}</p>}
    </div>;
  }
  function upload(event:ChangeEvent<HTMLInputElement>,category:string){
    const file=event.target.files?.[0];event.target.value="";
    if(!selected||!file)return;
    if(!file.size||file.size>5242880||!["application/pdf","image/png","image/jpeg"].includes(file.type)){setError("Choose a PDF, PNG or JPEG up to 5 MB.");return;}
    const id=selected.id;
    void run(async()=>{
      setProgress({category,value:0});
      try{
        const data=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(",")[1]);
          reader.onerror=()=>reject(new Error("The selected document could not be read."));
          reader.readAsDataURL(file);
        });
        await new Promise<void>((resolve,reject)=>{
          const xhr=new XMLHttpRequest();
          xhr.open("POST",api+"/"+id+"/files");xhr.timeout=60000;
          xhr.setRequestHeader("Authorization","Bearer "+token);xhr.setRequestHeader("Content-Type","application/json");
          xhr.upload.onprogress=e=>{if(e.lengthComputable)setProgress({category,value:Math.round(e.loaded*100/e.total)});};
          xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300)resolve();else{
            let reason="Upload failed.";try{reason=JSON.parse(xhr.responseText).message||reason;}catch{}
            reject(new Error(reason));
          }};
          xhr.onerror=xhr.ontimeout=()=>reject(new Error("Upload connection interrupted."));
          xhr.send(JSON.stringify({category,mime_type:file.type,data_base64:data}));
        });
        setSelected(await request("/"+id));setMessage(category+" uploaded.");
      }finally{setProgress(null);}
    });
  }
  function show(file:Evidence){
    if(!selected)return;
    void run(async()=>{
      const response=await fetch(api+"/"+selected.id+"/files/"+file.id,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      if(!response.ok)throw new Error("Private evidence is unavailable.");
      setPreview({url:URL.createObjectURL(await response.blob()),mime:file.mime_type,category:file.category});
    });
  }
  function evidence(allowUpload:boolean){
    return <ul className="dc-docs">{context?.categories.filter(category=>allowUpload||selected?.required_documents.includes(category)||
      selected?.documents.some(file=>file.category===category)).map(category=>{
      const file=selected?.documents.find(item=>item.category===category);
      return <li key={category}><strong>{category}</strong>
        <span>{file?"Uploaded":selected?.required_documents.includes(category)?"Required · missing":"When applicable"}</span>
        {allowUpload&&<label>{file?"Replace file":"Select file"}<input type="file" aria-label={category} disabled={busy}
          accept={category.endsWith("photograph")?"image/png,image/jpeg":"application/pdf,image/png,image/jpeg"} onChange={e=>upload(e,category)}/></label>}
        {progress?.category===category&&<progress value={progress.value} max={100} aria-label={"Uploading "+category}/>}
        {file&&<button className="secondary" disabled={busy} onClick={()=>show(file)}>Preview {category}</button>}
      </li>;
    })}</ul>;
  }
  function previewPane(){
    return preview&&<div className="dc-evidence"><h4>{preview.category}</h4><button className="secondary" onClick={()=>setPreview(null)}>Close document preview</button>
      {preview.mime.startsWith("image/")?<img src={preview.url} alt={preview.category}/>:<iframe sandbox="" src={preview.url} title={preview.category}/>}</div>;
  }
  function summary(claim:Claim){
    const values=[["Deceased name",claim.form_details.deceased_name??claim.deceased?.full_name],["Registration",claim.deceased?.registration_id??claim.form_details.deceased_registration],
      ["Deceased date of birth",claim.form_details.deceased_birth_date],["Deceased residential address",claim.form_details.deceased_address],
      ["Date of death",claim.death_date],["Place of death",claim.death_place],["Cause of death",claim.death_cause],
      ["Death certificate number",claim.death_certificate_number],["Certificate authority",claim.death_certificate_authority],["Certificate issued",claim.certificate_issue_date],
      ["Claimant name",claim.claimant_name],["Relationship",claim.claimant_relationship],["Claimant capacity",claim.claimant_category?readable(claim.claimant_category):null],
      ["Mobile",claim.claimant_mobile],["Email",claim.claimant_email],["Claimant address",claim.claimant_address],
      ["Account holder",claim.bank_account_holder],["Bank",claim.form_details.bank_name],["Branch",claim.form_details.bank_branch],["IFSC",claim.bank_ifsc],
      ["Account number",claim.bank_last_four?"Ending in "+claim.bank_last_four:null]];
    return <><h4>Registered applicant</h4><Applicant person={claim.applicant}/><h4>Claim details</h4>
      <dl className="dc-values">{values.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"Unavailable"}</dd></div>)}</dl>
      <p className="dc-note">{claim.membership.activated_on?
        "Verified membership activation "+claim.membership.activated_on+". Nine months completed on "+claim.membership.eligible_from+". "+(claim.membership.eligible?"Waiting period satisfied.":"The waiting period was incomplete on the date of death."):
        "Membership verification pending. You can submit the claim for Foundation review."}</p>
      {claim.normal_deadline&&<p>Normal deadline {claim.normal_deadline}.{claim.is_late?" An Admin exception is required before approval.":""}</p>}</>;
  }
  async function reviewAction(event:FormEvent<HTMLFormElement>,endpoint:string){
    event.preventDefault();
    if(!selected)return;
    const data=Object.fromEntries(new FormData(event.currentTarget));
    const id=selected.id;
    await run(async()=>{
      await request("/"+id+endpoint,"POST",{...data,deceased_user_id:reviewId||undefined,attested:data.attested==="on",
        certificate:data.certificate==="on",claimant:data.claimant==="on",bank:data.bank==="on",grant:data.grant==="on"});
      hydrate(await request("/"+id));setMessage("Review action recorded.");await load();
    });
  }
  const draft=rows.find(row=>["DRAFT","CORRECTION_REQUIRED"].includes(row.status));
  const count=(predicate:(item:CaseRow)=>boolean)=>rows.filter(predicate).length;
  const readyToReview=selected&&["PENDING_ADMIN_REVIEW","UNDER_VERIFICATION","LATE_APPLICATION_REVIEW"].includes(selected.status);
  return <div className="dc-workspace">
    <section className="dc-hero"><div><p className="dc-brand">Githanii Helping Hands Foundation</p>
      <h2>{mode==="network"?"Death Claim Requests":mode==="admin"?"Death Claim Management":"Death Claim Assistance"}</h2>
      <p>{applicantMode?"Support for a registered person’s family after bereavement. Save your application and return when the documents are ready.":mode==="network"?"Review claims assigned to you from your Member and Sub-Agent network.":"Review evidence, confirm eligibility and record an audited decision."}</p>
      {applicantMode&&<><div className="dc-rules"><span><ShieldCheck/> Nine calendar months of verified membership</span><span><Clock3/> Apply within 90 days</span><span><HeartHandshake/> Assistance amount decided by Admin</span></div>
        <div className="dc-inline"><button className="primary" disabled={busy||!token} onClick={startApplication}>{openingDraft?"Retry opening draft":"Apply for Death Claim"}</button>
          {draft&&<button className="secondary" disabled={busy} onClick={()=>open(draft.id,true)}>Resume Draft</button>}</div></>}
      </div><div className="dc-illustration" aria-hidden="true"><HeartHandshake strokeWidth={1}/></div></section>
    {loadError&&<div className="dc-card" role="alert">Application history could not be loaded. {loadError} <button className="secondary" onClick={()=>void load()}>Retry history</button></div>}
    {contextError&&<div className="dc-card" role="alert">The document checklist could not be loaded. <button className="secondary" onClick={()=>void loadContext()}>Retry checklist</button></div>}
    {loading&&<p role="status">Loading Death Claim workspace…</p>}
    {!loading&&!loadError&&<div className="dc-stats"><div className="dc-card"><strong>{rows.length}</strong><span>Total claims</span></div>
      <div className="dc-card"><strong>{count(row=>row.status.startsWith("PENDING")||row.status==="UNDER_VERIFICATION")}</strong><span>Under review</span></div>
      <div className="dc-card"><strong>{count(row=>row.status==="APPROVED")}</strong><span>Approved</span></div></div>}
    {applicantMode&&context&&<details className="dc-card"><summary>Required documents checklist</summary><ul className="dc-checklist">
      {context.categories.map(category=><li key={category}><FileCheck2 size={16}/>{category}{["Hospital or medical records","Representative authorization evidence"].includes(category)?" · when applicable":""}</li>)}</ul></details>}
    {!wizard&&!preliminary&&error&&<p role="alert" className="dc-error">{error}</p>}{!wizard&&!preliminary&&message&&<p role="status">{message}</p>}
    <section className="dc-card"><h3>Application history</h3>
      {!loading&&!loadError&&!rows.length&&<div className="dc-empty"><History/><h4>No Death Claims yet</h4><p>{applicantMode?"Your drafts and submitted claims will appear here.":"Assigned claims will appear here when they are ready for review."}</p></div>}
      {!!rows.length&&<ul className="dc-history">{rows.map(row=><li key={row.id}><div><strong>{row.application_reference}</strong><p>{row.deceased_name??row.requester_name} · {formatDate(row.updated_at)}</p></div>
        <span className="dc-badge">{readable(row.status)}</span><button className="secondary" disabled={busy} onClick={()=>open(row.id,applicantMode&&["DRAFT","CORRECTION_REQUIRED"].includes(row.status))}>
          {applicantMode&&["DRAFT","CORRECTION_REQUIRED"].includes(row.status)?"Resume Draft":"Open claim"}</button></li>)}</ul>}
    </section>
    {selected&&!wizard&&<section className="dc-card dc-review"><div className="dc-heading"><div><p>{selected.application_reference}</p><h3>{readable(selected.status)}</h3></div>
      <button className="secondary" onClick={()=>{setSelected(null);setPreview(null);}}>Close claim</button></div>
      {summary(selected)}{evidence(false)}{previewPane()}
      {readyToReview&&mode==="admin"&&<div className="dc-review-grid">
        <section className="dc-card"><h4>Evidence verification</h4>{directorySearch(true)}
          <form onSubmit={e=>void reviewAction(e,"/review")}>
            <label><input name="certificate" type="checkbox" defaultChecked={selected.review_checks.certificate}/> Verify death certificate</label>
            <label><input name="claimant" type="checkbox" defaultChecked={selected.review_checks.claimant}/> Verify claimant and relationship</label>
            <label><input name="bank" type="checkbox" defaultChecked={selected.review_checks.bank}/> Verify bank evidence</label>
            <label>Evidence review remarks<textarea name="reason" required/></label><button className="primary" disabled={busy}>Save evidence verification</button>
          </form></section>
        <section className="dc-card"><h4>Qualifying membership</h4><p>Use the deceased person’s genuine qualifying activation from Foundation evidence.</p>
          <form onSubmit={e=>void reviewAction(e,"/membership-verification")}>
            <label>Verified activation date<input name="activated_on" type="date" required/></label><label>Membership audit remarks<textarea name="reason" required/></label>
            <label><input name="attested" type="checkbox" required/> I verified the qualifying activation against the membership evidence.</label>
            <button className="primary" disabled={busy}>Confirm membership</button>
          </form></section>
        <section className="dc-card"><h4>Deceased account safeguard</h4>
          {selected.deceased_user_id_verified?<p>Account marked deceased and sessions revoked.</p>:<form onSubmit={e=>void reviewAction(e,"/verify-death")}>
            <label>Death and identity verification remarks<textarea name="reason" required/></label>
            <label><input name="attested" type="checkbox" required/> I confirmed the identity and death certificate and authorize the account to be marked deceased.</label>
            <button className="primary" disabled={busy}>Verify death and revoke sessions</button></form>}</section>
        {selected.is_late&&<section className="dc-card"><h4>Ninety-day exception</h4><p>{selected.late_exception?"Exception granted":"Exception pending or declined"}</p>
          <form onSubmit={e=>void reviewAction(e,"/late-exception")}>
            <label><input name="grant" type="checkbox" defaultChecked={selected.late_exception}/> Grant a late application exception</label>
            <label>Late exception audit remarks<textarea name="reason" required/></label><button className="primary" disabled={busy}>Record exception decision</button>
          </form></section>}
      </div>}
      {(mode==="network"&&selected.status==="PENDING_AGENT_REVIEW"||mode==="admin"&&(readyToReview||selected.status==="REJECTED"))&&
        <form className="dc-card" onSubmit={e=>void reviewAction(e,"/decision")}><h4>Review decision</h4>
        <label>Decision<select name="decision" aria-label="Decision">{selected.status==="REJECTED"?<option value="OVERRIDE">Override Parent Agent rejection</option>:<>
          <option value="CORRECTION">Request correction</option><option value="REJECT">Reject</option>
          {mode==="network"?<option value="FORWARD">Forward to Admin</option>:<option value="APPROVE">Approve assistance</option>}</>}</select></label>
        {mode==="admin"&&readyToReview&&<label>Assistance amount (INR)<input name="amount" inputMode="decimal"/></label>}
        <label>Decision remarks<textarea name="reason" required/></label><button className="primary" disabled={busy}>Record decision</button></form>}
      {selected.approved_amount&&<p>Approved assistance: INR {selected.approved_amount}</p>}
      <h4>Review history</h4><ul>{selected.history.map((entry,i)=><li key={i}>{readable(entry.new_status)} · {entry.actor_name} · {formatDate(entry.created_at)}{entry.remarks?" · "+entry.remarks:""}</li>)}</ul>
    </section>}
    {preliminary&&<Overlay label="Check Death Claim eligibility" kind="modal" editable={false} busy={busy} onClose={()=>setPreliminary(false)}>
      <section className="membership-gate-panel dc-card"><header><Clock3 aria-hidden="true"/><h2>Check Death Claim eligibility</h2>
        <button className="secondary" disabled={busy} onClick={()=>setPreliminary(false)}>Close</button></header>
        <p>Eligibility is assessed using the deceased person’s verified membership on the date of death.</p>
        {directorySearch()}
        {form.deceased_user_id&&<button className="secondary" disabled={busy} onClick={()=>{setForm({...form,deceased_user_id:""});setLinked("");}}>Clear registration</button>}
        {textField("death_date","Date of death","date")}
        {!form.deceased_user_id&&<p>If you cannot select the registration, you can continue for Foundation verification.</p>}
        {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
        <button className="primary" disabled={busy||!!form.deceased_user_id&&!form.death_date} onClick={create}>
          {form.deceased_user_id?"Check eligibility and continue":"Continue for verification"}
        </button>
      </section>
    </Overlay>}
    {membershipResult&&<MembershipEligibilityPopup result={membershipResult} atDeath onClose={()=>setMembershipResult(null)}/>}
    {wizard&&selected&&<Overlay label="Death Claim application" kind="modal" busy={busy} editable={false} onClose={()=>{setWizard(false);setSelected(null);setPreview(null);}}>
      <section className="dc-dialog"><header className="dc-heading"><div><p>{selected.application_reference}</p><h2>Death Claim application</h2></div>
        <button className="secondary" disabled={busy} onClick={()=>{setWizard(false);setSelected(null);setPreview(null);}}>Close</button></header>
        <ol className="dc-stepper" aria-label="Application progress">{stages.map((stage,i)=><li key={stage} aria-current={i===step?"step":undefined}><span>{i+1}</span>{stage}</li>)}</ol>
        <div className="dc-stage"><div className="dc-card"><h3>{stages[step]}</h3>
          {step===0&&<Applicant person={selected.applicant}/>}
          {step===1&&<>{directorySearch()}<p>You can enter the deceased person’s details if their registration needs verification.</p><div className="dc-grid">
            {textField("deceased_name","Deceased full name")}{textField("deceased_registration","Foundation registration ID")}{textField("deceased_birth_date","Deceased date of birth","date")}{textField("deceased_address","Deceased residential address")}
          </div></>}
          {step===2&&<><div className="dc-grid">{textField("death_date","Date of death","date")}{textField("death_place","Place of death")}{textField("death_cause","Cause of death")}
            {textField("death_certificate_number","Death certificate number")}{textField("death_certificate_authority","Issuing authority")}{textField("certificate_issue_date","Certificate issue date","date")}</div>
            <label><input type="checkbox" checked={form.hospital_evidence} onChange={e=>setForm({...form,hospital_evidence:e.target.checked})}/> Hospital or medical evidence applies</label></>}
          {step===3&&<div className="dc-grid">{textField("claimant_name","Claimant full name")}
            <label>Claimant category<select aria-label="Claimant category" value={form.claimant_category} onChange={e=>setForm({...form,claimant_category:e.target.value})}>
              <option value="">Choose category</option><option value="NOMINEE">Nominee</option><option value="LEGAL_HEIR">Legal heir</option><option value="AUTHORIZED_REPRESENTATIVE">Authorized representative</option></select></label>
            <label>Relationship to deceased<select aria-label="Relationship to deceased" value={form.claimant_relationship} onChange={e=>setForm({...form,claimant_relationship:e.target.value})}>
              <option value="">Choose relationship</option>{["Spouse","Child","Parent","Sibling","Other family member","Authorized representative"].map(value=><option key={value}>{value}</option>)}</select></label>
            {textField("claimant_mobile","Claimant mobile","tel")}{textField("claimant_email","Claimant email","email")}{textField("claimant_address","Claimant residential address")}</div>}
          {step===4&&<>{selected.bank_last_four&&<p>Saved account ending in {selected.bank_last_four}. Enter the number twice to change it.</p>}<div className="dc-grid">
            {textField("bank_account_holder","Account holder")}{textField("bank_name","Bank name")}{textField("bank_branch","Bank branch")}
            {textField("bank_account_number","Account number","password")}{textField("bank_account_confirmation","Confirm account number","password")}{textField("bank_ifsc","IFSC")}</div></>}
          {step===5&&<><p>Upload Aadhaar evidence in the private document fields. Keep Aadhaar numbers out of form text.</p>
            {!context&&<p role="status">{contextError||"Loading the document checklist."} <button className="secondary" onClick={()=>void loadContext()}>Retry checklist</button></p>}
            {evidence(true)}</>}
          {step===6&&<>{summary(selected)}<h4>Supporting evidence</h4>{evidence(false)}
            <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I declare the information is accurate and consent to Foundation review of this claim and its evidence.</label></>}
          {previewPane()}
        </div></div>
        <footer className="dc-footer">{error&&<p role="alert" className="dc-error">{error}</p>}{message&&<p role="status">{message}</p>}
          <div className="dc-inline"><button className="secondary" disabled={!step||busy} onClick={()=>{setStep(step-1);setPreview(null);setError("");}}>Previous</button>
            <button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await save();await load();setMessage("Draft saved.");})}>Save Draft</button>
            {step<6?<button className="primary" disabled={busy} onClick={()=>void run(async()=>{await save();setStep(step+1);setPreview(null);})}>{step===5?"Preview":"Next"}</button>:
              <button className="primary" disabled={busy||!consent} onClick={()=>void run(async()=>{
                await request("/"+selected.id+"/submit","POST",{declared:consent});
                setWizard(false);setSelected(null);setPreview(null);await load();setMessage("Claim submitted for review.");
              })}>Confirm and Submit</button>}</div>
        </footer></section>
    </Overlay>}
  </div>;
}
