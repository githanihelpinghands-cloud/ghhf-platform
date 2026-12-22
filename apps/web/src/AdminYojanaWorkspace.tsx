import YojanaSupplementalSettings from "./YojanaSupplementalSettings";
import YojanaBusinessApplications from "./YojanaBusinessApplications";
﻿import {useCallback,useEffect,useState,type FormEvent} from "react";
import {NavLink,useSearchParams} from "react-router-dom";
import {BookOpen,HeartHandshake} from "lucide-react";
import {Overlay} from "./Overlay";
import {slug} from "./navigation";
import "./adminYojana.css";
import "./yojanaSchemePage.css";

const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
const schemes=[{key:"BETI_PADHAO",title:"Beti Padhao Yojana",icon:BookOpen},{key:"SHAADI",title:"Shaadi Yojana",icon:HeartHandshake}];
const tabs=["Overview","Scheme Details","Eligibility","Required Documents","Benefit Configuration","Applications","Configuration History"];
const roles=["MEMBER","AGENT","SUB_AGENT","EMPLOYEE","SUB_ADMIN"];
const types=["application/pdf","image/jpeg","image/png","image/webp"];
type Row=Record<string,any>;
type Request=(path:string,body?:unknown)=>Promise<any>;
type DocumentRule={name:string;mandatory:boolean;types:string[];max_mb:number};
const initial=(title:string)=>({title,description:"",starts_on:"",ends_on:"",objectives:"",terms:"",instructions:"",
  membership:"",additional_rules:"",waiting_days:"",min_age:"",max_age:"",roles:[] as string[],self_service:false,
  admin_on_behalf:false,documents:[] as DocumentRule[],benefit:{method:"",amount:""}});

function date(value?:string){return value?new Date(value).toLocaleDateString("en-IN"):"—";}
function Table({rows,columns,onOpen}:{rows:Row[];columns:[string,string][];onOpen?:(row:Row)=>void}){
  if(!rows.length)return <p className="muted">No records to display.</p>;
  return <div className="ay-scroll" tabIndex={0}><table><thead><tr>{columns.map(([key,label])=><th scope="col" key={key}>{label}</th>)}{onOpen&&<th scope="col">Actions</th>}</tr></thead>
    <tbody>{rows.map((row,index)=><tr key={row.id??row.user_id??index}>{columns.map(([key])=><td key={key}>{key.endsWith("_at")?date(row[key]):String(row[key]??"—")}</td>)}
    {onOpen&&<td><button className="secondary" onClick={()=>onOpen(row)}>Open details</button></td>}</tr>)}</tbody></table></div>;
}
const recentColumns:[string,string][]=[["applicant","Applicant"],["title","Scheme"],["status","Status"],["created_at","Received"]];

function SchemeControl({definition,row,request,onChange}:{definition:typeof schemes[number];row?:Row;request:Request;onChange:(row:Row)=>void}){
  const {key,title}=definition;
  const [amount,setAmount]=useState<string|null>(null);
  const [confirm,setConfirm]=useState<"OPEN"|"CLOSE"|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const beti=key==="BETI_PADHAO";
  const future=Boolean(row?.starts_on && row.starts_on>row.today);
  const conflict=Boolean(row?.ends_on && (row.ends_on<row.today || (row.starts_on && row.ends_on<row.starts_on)));
  async function save(body:Row){
    setError("");setBusy(true);
    try{
      const changed=await request("/yojana/admin/schemes/"+key+"/control",body);
      onChange(changed);setConfirm(null);
      if(body.action==="SAVE_AMOUNT")setAmount(null);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <article data-scheme-control={key} className={"ay-panel ay-card ay-scheme-control "+(beti?"yojana-beti":"yojana-shaadi")}>
    <div className="yojana-photo" role="img" aria-label={beti?"Student studying in a classroom":"Indian wedding ceremony"}/>
    <h2>{row?.title??title}</h2>
    <p role="status">{row?.applications_open?"Applications open":row?.availability==="SCHEDULED"?"Applications scheduled for "+row.starts_on:"Applications closed"} · {row?.status??"Configuration required"}</p>
    <p>{beti?"Daughters aged 3 through 12 on submission.":"Apply before marriage. Legal marriage ages apply."} One benefit per verified beneficiary.</p>
    <p>Membership waiting period: {beti?6:9} calendar months.</p>
    <form className="ay-actions" onSubmit={e=>{e.preventDefault();void save({action:"SAVE_AMOUNT",amount:amount??row?.benefit_amount??""});}}>
      <label>Benefit amount (INR)<input type="number" min="0.01" step="0.01" required disabled={!row||busy}
        placeholder="To be announced" value={amount??row?.benefit_amount??""} onChange={e=>setAmount(e.target.value)}/></label>
      <button className="secondary" disabled={!row||busy}>Save Amount</button>
    </form>
    <div className="ay-actions">
      <button className="primary" disabled={!row||row.applications_open||busy} onClick={()=>{setError("");setConfirm("OPEN");}}>Open Applications</button>
      <button className="secondary" disabled={row?.status!=="ACTIVE"||busy} onClick={()=>{setError("");setConfirm("CLOSE");}}>Close Applications</button>
      <NavLink to={"/admin/"+slug(title)+"?tab=Scheme+Details"}>Advanced Settings</NavLink>
    </div>
    <small>Last updated {row?.updated_at?new Date(row.updated_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—"}</small>
    {error&&!confirm&&<p role="alert">{error}</p>}
    {confirm&&<Overlay label={confirm==="OPEN"?"Confirm opening":"Confirm closure"} busy={busy} editable={false} onClose={()=>setConfirm(null)}>
      <div className="drawer ay-drawer"><header><h2>{row?.title??title}</h2></header><section className="ay-panel">
      <p>Current status: {row?.status}. Benefit amount: {row?.benefit_amount?"₹"+Number(row.benefit_amount).toLocaleString("en-IN"):"To be announced"}.</p>
      <p>Opening date: {row?.starts_on??"Unrestricted"}. Closing date: {row?.ends_on??"Unrestricted"}.</p>
      {confirm==="OPEN"&&<><p>{future?"The saved opening date is in the future. Open Immediately changes it to today.":"Eligible applicants can start once intake is open."}</p>
        {conflict&&<p>Update the conflicting closing date in Advanced Settings before opening.</p>}</>}
      {confirm==="CLOSE"&&<p>Closing blocks new applications and submissions. Existing records and authorized review remain available.</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="ay-actions"><button className="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Cancel</button>
      {confirm==="OPEN"?<><button className="primary" disabled={busy||conflict} onClick={()=>void save({action:"OPEN",mode:"IMMEDIATE"})}>Open Immediately</button>
        {future&&<button className="secondary" disabled={busy||conflict} onClick={()=>void save({action:"OPEN",mode:"SCHEDULED"})}>Keep Scheduled Opening</button>}</>:
        <button className="primary" disabled={busy} onClick={()=>void save({action:"CLOSE"})}>Confirm Close</button>}</div>
      </section></div></Overlay>}
  </article>;
}

function Overview({request,settings}:{request:Request;settings:boolean}){
  const [data,setData]=useState<Row|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    let refresh=0;
    function load(){
      const attempt=++refresh;
      request("/yojana/admin/overview").then(value=>{
        if(active&&attempt===refresh){setData(value);setError("");}
      }).catch(e=>{if(active&&attempt===refresh)setError(e.message);});
    }
    function onStorage(event:StorageEvent){if(event.key==="yojana-configuration-update")load();}
    load();window.addEventListener("focus",load);window.addEventListener("storage",onStorage);
    return()=>{active=false;window.removeEventListener("focus",load);window.removeEventListener("storage",onStorage);};
  },[request,settings]);
  if(error)return <p role="alert">{error}</p>;
  if(!data)return <p role="status">Loading Yojana overview…</p>;
  const sum=(key:string)=>data.schemes.reduce((total:number,row:Row)=>total+Number(row[key]),0);
  const metrics=[["Total schemes",data.schemes.length],["Open schemes",data.schemes.filter((r:Row)=>r.applications_open).length],
    ["Total applications",sum("total")],["Pending applications",sum("pending")],["Approved applications",sum("approved")],
    ["Rejected applications",sum("rejected")],["Draft applications",sum("draft")],["Cancelled applications",sum("cancelled")],["Approved Yojana donations",data.donations.map((r:Row)=>r.currency+" "+Number(r.amount).toLocaleString("en-IN")).join(" · ")||"0"]];
  return <>
    <section className="ay-schemes" aria-label="Foundation schemes">{schemes.map(definition=><SchemeControl key={definition.key}
      definition={definition} row={data.schemes.find((item:Row)=>item.scheme_key===definition.key)} request={request}
      onChange={changed=>setData(current=>current&&({...current,schemes:current.schemes.map((item:Row)=>item.id===changed.id?{...item,...changed}:item)}))}/>)}</section>
    {!settings&&<>
      <section className="ay-metrics" aria-label="Yojana totals">{metrics.map(([label,value])=><div className="ay-panel" key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
      <section className="ay-panel"><h2>Applications by scheme</h2><Table rows={data.schemes} columns={[["title","Scheme"],["total","Total"],["pending","Pending review"],["approved","Approved"],["rejected","Rejected"]]}/></section>
      <section className="ay-panel"><h2>Recent applications</h2><Table rows={data.recent} columns={recentColumns}/></section>
      <section className="ay-panel"><h2>Recent decisions</h2><Table rows={data.decisions} columns={[...recentColumns.slice(0,3),["reviewed_at","Decided"]]}/></section>
    </>}
  </>;
}

function Applications({request,token,status:initialStatus,scheme}:{request:Request;token:string;status:string;scheme?:string}){
  const [status,setStatus]=useState(initialStatus);
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(1);
  const [result,setResult]=useState({rows:[] as Row[],total:0});
  const [selected,select]=useState<Row|null>(null);
  const [details,setDetails]=useState<{files:Row[];history:Row[]}|null>(null);
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [revision,refresh]=useState(0);
  const [params]=useSearchParams();
  const linkedScheme=scheme||params.get("scheme")||"";
  const applicant=params.get("applicant")||"";
  useEffect(()=>{
    let live=true;setError("");
    const filters=new URLSearchParams({status,q:query,page:String(page),pageSize:"20",scheme:linkedScheme,applicant});
    request("/yojana/beneficiaries?"+filters).then(data=>{if(live)setResult(data);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,status,query,page,linkedScheme,applicant,revision]);
  const path=selected?"/yojana/schemes/"+selected.scheme_id+"/beneficiaries/"+selected.user_id:"";
  useEffect(()=>{
    if(!path)return;
    let live=true;
    Promise.all([request(path+"/evidence"),request(path+"/history")]).then(([files,history])=>{
      if(live)setDetails({files:files.rows,history:history.rows});
    }).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};
  },[request,path]);
  async function decide(next:string){
    if(!reason.trim()){setError("Enter a review reason.");return;}
    setBusy(true);setError("");
    try{await request(path+"/decision",{status:next,reason});select(null);refresh(value=>value+1);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function download(file:Row){
    try{
      const response=await fetch(api+"/benefit-evidence/"+file.id,{headers:{Authorization:"Bearer "+token}});
      if(!response.ok)throw new Error("The evidence file is unavailable.");
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement("a");link.href=url;link.download=file.original_name;link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError((e as Error).message);}
  }
  return <><YojanaBusinessApplications token={token} admin scheme={scheme} status={initialStatus}/><details className="ay-panel">
    <summary>Legacy application history</summary><p>These earlier records are listed separately from verified application totals.</p>
    <div className="ay-grid">
      <label>Search applications<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label>
      <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option>
        {["PENDING","ELIGIBLE","APPROVED","REJECTED","INELIGIBLE"].map(item=><option key={item}>{item}</option>)}</select></label>
    </div>
    {!selected&&error&&<p role="alert">{error}</p>}
    <Table rows={result.rows} columns={[["applicant_name","Applicant"],["requester_role","Role"],["title","Scheme"],["status","Status"],["created_at","Received"]]}
      onOpen={row=>{setError("");setReason("");setDetails(null);select(row);}}/>
    <div className="ay-actions"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} · {result.total} applications</span><button className="secondary" disabled={page*20>=result.total} onClick={()=>setPage(page+1)}>Next</button></div>
    {selected&&<Overlay label="Application details" busy={busy} editable={false} onClose={()=>select(null)}><div className="drawer ay-drawer"><header><h2>{selected.applicant_name}</h2><button className="secondary" onClick={()=>select(null)}>Close</button></header>
      <section className="ay-panel"><p>{selected.title} · {selected.status}</p>{selected.review_reason&&<p>{selected.review_reason}</p>}
        <h3>Supporting evidence</h3>{details?.files.map(file=><button key={file.id} className="secondary" onClick={()=>void download(file)}>{file.original_name}</button>)}
        {details&&!details.files.length&&<p>No evidence uploaded.</p>}
        <h3>Review history</h3><Table rows={details?.history??[]} columns={[["action","Action"],["created_at","Date"]]}/>
        {["PENDING","ELIGIBLE"].includes(selected.status)&&<><label>Review reason<textarea value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>
          <div className="ay-actions">{(selected.status==="PENDING"?[["ELIGIBLE","Verify eligibility"],["REJECTED","Reject"]]:[["APPROVED","Approve"],["REJECTED","Reject"]]).map(([next,label])=>
            <button className="secondary" key={next} disabled={busy} onClick={()=>void decide(next)}>{label}</button>)}</div></>}
        {error&&<p role="alert">{error}</p>}
      </section></div></Overlay>}
  </details></>;
}

function Scheme({definition,request,token}:{definition:typeof schemes[number];request:Request;token:string}){
  const [params,setParams]=useSearchParams();
  const tab=tabs.includes(params.get("tab")??"")?params.get("tab")!:"Overview";
  const [form,setForm]=useState(initial(definition.title));
  const [row,setRow]=useState<Row|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [preview,setPreview]=useState(false);
  const [history,setHistory]=useState<Row[]>([]);
  const [version,setVersion]=useState<Row|null>(null);
  function hydrate(value:Row){
    const config=value.eligibility_config??{};
    const policy=config.admin_policy??{};
    setRow(value);
    setForm({...initial(definition.title),...policy,title:value.title,description:value.description,
      starts_on:String(value.starts_on??"").slice(0,10),ends_on:String(value.ends_on??"").slice(0,10),
      waiting_days:policy.waiting_days??"",min_age:policy.min_age??"",max_age:policy.max_age??"",
      roles:config.roles??[],self_service:config.application?.self_service??false,
      admin_on_behalf:config.application?.admin_on_behalf??false});
  }
  useEffect(()=>{
    let live=true;
    request("/yojana/schemes?scheme_key="+definition.key+"&pageSize=1").then(data=>{
      if(live&&data.rows[0])hydrate(data.rows[0]);
    }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[request,definition]);
  useEffect(()=>{
    if(tab!==tabs[6]||!row?.id)return;
    let live=true;request("/yojana/admin/schemes/"+row.id+"/history").then(data=>{if(live)setHistory(data.rows);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,row?.id,tab]);
  const editable=!row||row.status==="DRAFT";
  const update=(patch:Partial<typeof form>)=>setForm(value=>({...value,...patch}));
  const field=(label:string,key:"title"|"description"|"objectives"|"terms"|"instructions"|"membership"|"additional_rules"|"starts_on"|"ends_on"|"waiting_days"|"min_age"|"max_age",kind="text")=>
    <label>{label}{kind==="textarea"?<textarea value={form[key]} onChange={e=>update({[key]:e.target.value})}/>:
      <input type={kind} value={form[key]} min={kind==="number"?0:undefined} onChange={e=>update({[key]:e.target.value})}/>}</label>;
  async function save(event:FormEvent){
    event.preventDefault();setBusy(true);setError("");setMessage("");
    const number=(value:string)=>value===""?null:Number(value);
    try{
      if(!form.title.trim()||!form.description.trim())throw new Error("Enter a scheme name and description in Scheme Details.");
      hydrate(await request("/yojana/admin/schemes/"+definition.key+"/draft",{...form,waiting_days:number(form.waiting_days),min_age:number(form.min_age),max_age:number(form.max_age)}));
      setMessage("Draft saved.");
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function transition(action:string,body:Row){
    setBusy(true);setError("");setMessage("");
    try{const changed=await request("/yojana/schemes/"+row!.id+"/"+action,body);setRow({...row,...changed});setMessage("Scheme status updated.");}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function saveSchedule(event:FormEvent){
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      const changed=await request("/yojana/admin/schemes/"+definition.key+"/control",{action:"SAVE_SCHEDULE",starts_on:form.starts_on,ends_on:form.ends_on});
      setRow({...row,...changed});setMessage("Application schedule saved.");
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  if(loading)return <p role="status">Loading scheme…</p>;
  return <>
    <section className="ay-panel ay-scheme-head"><definition.icon size={28}/><div><h2>{form.title}</h2><p>{row?.status??"Configuration required"}</p></div></section>
    <nav className="ay-tabs" aria-label="Scheme sections">{tabs.map(item=><button key={item} className="secondary" aria-current={tab===item?"page":undefined} onClick={()=>setParams({tab:item})}>{item}</button>)}</nav>
    {error&&<p className="ay-feedback" role="alert">{error}</p>}{message&&<p className="ay-feedback" role="status">{message}</p>}
    {tab===tabs[5]?(row?<Applications request={request} token={token} scheme={row.id} status=""/>:<p>Save the scheme before managing applications.</p>):
    tab===tabs[6]?<section className="ay-panel"><h3>Configuration history</h3><Table rows={history} columns={[["action","Action"],["actor","Administrator"],["created_at","Date"]]} onOpen={setVersion}/>
      {version&&<section><h4>Saved configuration</h4><p>{version.metadata?.title??version.action}</p><p>{version.metadata?.description}</p><ul>{version.metadata?.configuration?.admin_policy?.documents?.map((doc:DocumentRule)=><li key={doc.name}>{doc.name} · {doc.mandatory?"Mandatory":"Optional"} · {doc.max_mb} MB</li>)}</ul></section>}</section>:
    <form className="ay-panel" onSubmit={save}><h3>{tab}</h3>{tab===tabs[4]&&!form.benefit.amount&&<p>Benefit amount ? Not Configured</p>}
      <fieldset disabled={!editable||busy}>
        {tab===tabs[0]&&<><p>{form.description||"Add scheme details to begin."}</p><p>Application window {form.starts_on||"—"} to {form.ends_on||"—"}</p></>}
        {tab===tabs[1]&&<div className="ay-grid">{field("Scheme name","title")}{field("Description","description","textarea")}
          {field("Objectives","objectives","textarea")}{field("Application instructions","instructions","textarea")}{field("Opening date","starts_on","date")}{field("Closing date","ends_on","date")}{field("Terms and conditions","terms","textarea")}</div>}
        {tab===tabs[2]&&<><p>Eligible beneficiaries are daughters of registered users in all six roles. Entitlement is once per beneficiary per scheme.</p><p>Qualifying membership activation starts the {definition.key==="BETI_PADHAO"?6:9}-calendar-month waiting period. {definition.key==="BETI_PADHAO"?"Age 3 through 12 is assessed on submission.":"Submit before marriage. India marriage-age requirements apply."}</p><p>Assigned Agent reviews precede Admin review. Agent self-entitlement and applications without an independent assigned Agent go directly to Admin.</p><div hidden><div className="ay-options">
          {roles.map(role=><label key={role}><input type="checkbox" checked={form.roles.includes(role)} onChange={e=>update({roles:e.target.checked?[...form.roles,role]:form.roles.filter(item=>item!==role)})}/>{role.replaceAll("_"," ")}</label>)}
          <label><input type="checkbox" checked={form.self_service} onChange={e=>update({self_service:e.target.checked})}/>Self-service applications</label>
          <label><input type="checkbox" checked={form.admin_on_behalf} onChange={e=>update({admin_on_behalf:e.target.checked})}/>Admin can submit on behalf</label>
          </div><div className="ay-grid">{field("Membership requirements","membership","textarea")}{field("Additional eligibility rules","additional_rules","textarea")}{field("Waiting period in days","waiting_days","number")}{field("Minimum age","min_age","number")}{field("Maximum age","max_age","number")}</div></div></>}
        {tab===tabs[3]&&<>
          <h4>Initial submission</h4>
          <ul>{(definition.key==="BETI_PADHAO"?["Beneficiary Aadhaar card","Parent Aadhaar card","Foundation membership ID","Birth certificate","Beneficiary photograph","Bank account details"]:
            ["Bride Aadhaar card","Groom Aadhaar card","Parent Aadhaar card","Foundation membership ID","Bride age proof","Groom age proof","Marriage invitation card","Income certificate","Bank account details"]).map(name=><li key={name}>{name} ? Mandatory</li>)}</ul>
          {definition.key==="SHAADI"&&<><h4>After marriage</h4><ul><li>Marriage certificate ? Mandatory</li><li>Marriage photograph ? Mandatory</li></ul></>}
        </>}
        {tab===tabs[4]&&<><div className="ay-grid"><label>Calculation method<select value={form.benefit.method} onChange={e=>update({benefit:{method:e.target.value,amount:""}})}><option value="">Configuration required</option><option value="FIXED">Fixed amount</option></select></label>
          <label>Benefit amount in INR<input type="number" min="0.01" step="0.01" disabled={!form.benefit.method} value={form.benefit.amount} onChange={e=>update({benefit:{...form.benefit,amount:e.target.value}})}/></label></div>
          <p className="muted">This policy records the approved benefit for reviewers. Disbursement is outside this workspace.</p></>}
      </fieldset>
      <div className="ay-actions">{editable&&<button className="primary" disabled={busy}>Save draft</button>}
        <button type="button" className="secondary" onClick={()=>setPreview(true)}>Preview</button>
        {tab===tabs[4]&&row&&!row.approved_at&&["DRAFT","ACTIVE","PAUSED"].includes(row.status)&&
          <button type="button" className="secondary" disabled={busy} onClick={()=>void transition("approve",{})}>Approve saved configuration</button>}
      </div>
    </form>}
    {row&&!editable&&tab===tabs[1]&&<form className="ay-panel" onSubmit={saveSchedule}><h3>Application schedule</h3>
      <div className="ay-grid">{field("Opening date","starts_on","date")}{field("Closing date","ends_on","date")}</div>
      <button className="primary" disabled={busy}>Save schedule</button></form>}
    {row?.id&&[tabs[2],tabs[3],tabs[4]].includes(tab)&&<YojanaSupplementalSettings id={row.id} request={request}/>}
    {preview&&<Overlay label="Scheme preview" editable={false} onClose={()=>setPreview(false)}><div className="drawer ay-drawer"><header><h2>{form.title}</h2><button className="secondary" onClick={()=>setPreview(false)}>Close</button></header><section className="ay-panel">
      <p>{form.description}</p><h3>Application instructions</h3><p>{form.instructions||"Configuration required"}</p><h3>Required documents</h3><ul>{form.documents.filter(doc=>doc.mandatory).map((doc,index)=><li key={index}>{doc.name}</li>)}</ul><h3>Terms</h3><p>{form.terms||"Configuration required"}</p>
    </section></div></Overlay>}
  </>;
}

function Donations({request}:{request:Request}){
  const [rows,setRows]=useState<Row[]>([]);const [total,setTotal]=useState(0);const [page,setPage]=useState(1);
  const [details,setDetails]=useState<Row[]|null>(null);const [error,setError]=useState("");
  const [posted,setPosted]=useState<Row[]>([]);const [postedTotal,setPostedTotal]=useState(0);const [postedPage,setPostedPage]=useState(1);
  useEffect(()=>{let live=true;request("/yojana/campaigns?pageSize=20&page="+page).then(data=>{if(live){setRows(data.rows);setTotal(data.total);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[request,page]);
  useEffect(()=>{let live=true;request("/yojana/admin/donations?pageSize=20&page="+postedPage).then(data=>{if(live){setPosted(data.rows);setPostedTotal(data.total);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[request,postedPage]);
  return <section className="ay-panel"><h2>Scheme-linked fundraising</h2><p>Collected amounts reflect approved donations with posted journals.</p>{error&&<p role="alert">{error}</p>}
    <Table rows={rows} columns={[["title","Campaign"],["status","Status"],["target_amount","Target"],["collected_amount","Posted donations"],["allocated_amount","Allocated"]]} onOpen={row=>{request("/yojana/campaigns/"+row.id+"/allocations").then(data=>setDetails(data.rows)).catch(e=>setError(e.message));}}/>
    <div className="ay-actions"><button className="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button className="secondary" disabled={page*20>=total} onClick={()=>setPage(page+1)}>Next</button></div>
    <h3>Posted donations</h3><Table rows={posted} columns={[["reference","Reference"],["schemes","Schemes"],["campaign","Campaign"],["fund_classification","Fund classification"],["amount","Amount"],["currency","Currency"]]}/>
    <div className="ay-actions"><button className="secondary" disabled={postedPage===1} onClick={()=>setPostedPage(postedPage-1)}>Previous donations</button><span>Page {postedPage} ? {postedTotal} donations</span><button className="secondary" disabled={postedPage*20>=postedTotal} onClick={()=>setPostedPage(postedPage+1)}>Next donations</button></div>
    {details&&<><h3>Posted allocations</h3><Table rows={details} columns={[["amount","Amount"],["journal_identifier","Journal"],["receipt_number","Receipt"]]}/></>}
  </section>;
}

export default function AdminYojanaWorkspace({token,pageName}:{token:string;pageName:string}){
  const request=useCallback<Request>(async(path,body)=>{
    const response=await fetch(api+path,{method:body===undefined?"GET":"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.message||"The Yojana request failed.");
    if(body!==undefined&&path.startsWith("/yojana/")&&path.includes("/schemes/")){
      try{localStorage.setItem("yojana-configuration-update",String(Date.now()));}catch{}
    }
    return data;
  },[token]);
  const definition=schemes.find(item=>item.title===pageName);
  const status=pageName.includes("Applications")&&pageName!=="All Yojana Applications"?pageName.split(" ")[0].toUpperCase():"";
  return <div className="admin-yojana-r7">{definition?<Scheme definition={definition} request={request} token={token}/>:
    pageName==="Yojana Donation"?<Donations request={request}/>:pageName.endsWith("Applications")?<Applications request={request} token={token} status={status}/>:
    <Overview request={request} settings={pageName==="Yojana Settings"}/>}</div>;
}
