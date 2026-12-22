import {useViewportDialog} from "./Overlay";
import {allowCampaignFixture,qaFixtureControl,showQaFixtures,subscribeQaFixtures,verifiedRequestFixture} from "./qaCampaignPresentation";
import {withNavigationTrace} from "./qaNavigationTrace";
import {printReport} from "./printReport";
import React, {useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {campaignTitle, formatRupees, campaignProgress, remainingCampaignTime, canRecordCampaignDonation} from "./campaignPopupDisplay";
import {authorizeCampaignClick, isCampaignPresentationSuppressed, CAMPAIGN_DETAILS_PATH, campaignDetailsDestination, campaignLookupQuery, donationDestination, findCampaignById, issueDonationIntent, popupIntervalMs, popupRouteAllowsDelivery, remainingPopupDelay, startCampaignPolling} from "./campaignPopupQueue";
import {Link, NavLink, useLocation, useNavigate, useParams} from "react-router-dom";
import {Bell, Check, Clock3, Eye, HeartHandshake, Megaphone, Pause, Play, Plus, RefreshCw, Search, X} from "lucide-react";

const API_ORIGIN=import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001";
const API=API_ORIGIN+"/api/master17";
const distinctPopupInterval=popupIntervalMs(import.meta.env.VITE_CAMPAIGN_POPUP_INTERVAL_SECONDS);
const campaignDeadline=new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const broadcastPages=[
  "Broadcast Overview","Raise Donation Request","Pending Donation Requests",
  "Approved Donation Requests","Rejected Donation Requests","Active Donation Campaigns",
  "Completed Campaigns","Message Templates","Popup Management","Broadcast Schedule",
  "Broadcast History","Broadcast Settings"
];
type Row=Record<string,unknown>&{id?:string;campaign_id?:string};
const audienceRoles=["ADMIN","SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"];

async function request(path:string,token:string,options:RequestInit={}) {
  const address=API+path+(showQaFixtures()&&!path.includes("includeFixtures=")?(path.includes("?")?"&":"?")+"includeFixtures=true":"");
  const response=await fetch(address,{
    ...options,
    headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`,...options.headers}
  });
  const result=await response.json();
  if(!response.ok) throw new Error(result.message||"Request failed");
  return result;
}

function useRows(token:string,path:string) {
  const [rows,setRows]=useState<Row[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [refresh,setRefresh]=useState(0);
  const [total,setTotal]=useState(0);
  const reload=useCallback(()=>setRefresh(value=>value+1),[]);
  useEffect(()=>{
    let active=true;
    setLoading(true);
    setError("");
    request(path,token)
      .then(data=>{if(active){setRows(Array.isArray(data.rows)?data.rows:Array.isArray(data.settings)?data.settings:[]);setTotal(Number(data.total??data.rows?.length??0));}})
      .catch(error=>{if(active)setError(error.message);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[token,path,refresh]);
  return {rows,error,loading,reload,total};
}

function DataTable({rows,loading,error,refresh,columns}:{rows:Row[];loading:boolean;error:string;refresh:()=>void;columns:string[]}) {
  return <section className="panel broadcast-table">
    <header className="broadcast-table-head"><strong>Records</strong><button className="secondary" onClick={refresh}><RefreshCw size={15}/> Refresh</button></header>
    {loading?<p className="muted">Loading records…</p>:error?<div className="error" role="alert">{error}</div>:!rows.length?<p className="muted">No records found.</p>:
      <div className="table-scroll"><table><thead><tr>{columns.map(column=><th key={column}>{column.replaceAll("_"," ")}</th>)}</tr></thead>
      <tbody>{rows.map((row,index)=><tr key={String(row.id||row.campaign_id||index)}>{columns.map(column=><td key={column}>{String(row[column]??"—")}</td>)}</tr>)}</tbody></table></div>}
  </section>;
}

function AudienceEditor({row,token,close}:{row:Row;token:string;close:(saved:boolean)=>void}) {
  const approval=!Array.isArray(row.audience_roles);
  const [selected,setSelected]=useState<string[]>(approval?[]:row.audience_roles as string[]);
  const [count,setCount]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const localDate=(value:unknown)=>{
    const date=new Date(String(value));
    return new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  };
  async function action(work:()=>Promise<void>) {
    setBusy(true);setError("");
    try{await work();}catch(reason){setError(reason instanceof Error?reason.message:"Campaign update failed");}
    finally{setBusy(false);}
  }
  function select(value:string[]) {setSelected(value);setCount(null);}
  const payload={audience_roles:selected};
  return <form className="panel broadcast-form" onSubmit={event=>{
    event.preventDefault();
    if(count===null)return;
    const values=new FormData(event.currentTarget);
    void action(async()=>{
      if(approval) {
        const starts_at=new Date(String(values.get("start"))).toISOString();
        const ends_at=new Date(String(values.get("end"))).toISOString();
        await request("/donations/requests/"+row.id+"/decision",token,{method:"POST",body:JSON.stringify({...payload,decision:"APPROVE",starts_at,ends_at,fund_classification:values.get("fund_classification")})});
      } else {
        await request("/donations/campaigns/"+row.id+"/audience",token,{method:"PATCH",body:JSON.stringify(payload)});
      }
      close(true);
    });
  }}>
    <h3>{String(row.title)}</h3>
    {approval&&<><label>Fund classification<select name="fund_classification" required defaultValue=""><option value="" disabled>Select classification</option><option value="UNRESTRICTED">Unrestricted campaign</option><option value="RESTRICTED">Restricted funds</option></select></label><label>Approved start<input name="start" required type="datetime-local" defaultValue={localDate(row.starts_at)}/></label>
      <label>Approved end<input name="end" required type="datetime-local" defaultValue={localDate(row.ends_at)}/></label></>}
    <fieldset disabled={busy}><legend>Broadcast audience</legend>
      <label><input type="checkbox" checked={selected.length===audienceRoles.length} onChange={event=>select(event.target.checked?audienceRoles:[])}/> All users</label>
      {audienceRoles.map(role=><label key={role}><input type="checkbox" checked={selected.includes(role)} onChange={event=>select(event.target.checked?[...selected,role]:selected.filter(item=>item!==role))}/> {role}</label>)}
    </fieldset>
    <button type="button" className="secondary" disabled={busy||!selected.length} onClick={()=>void action(async()=>{
      const result=await request("/broadcast/audience/preview",token,{method:"POST",body:JSON.stringify(payload)});
      setCount(result.eligible);
    })}>Count eligible users</button>
    {count!==null&&<output>{count.toLocaleString()} eligible users</output>}
    {error&&<p role="alert">{error}</p>}
    <button className="primary" disabled={busy||count===null}>{approval?"Approve campaign":"Save audience"}</button>
    <button type="button" className="secondary" disabled={busy} onClick={()=>close(false)}>Close editor</button>
  </form>;
}

export function Master17Broadcast({name,token,role}:{name:string;token:string;role:string}) {
  const record=new URLSearchParams(useLocation().search).get("record");
  const fixturesVisible=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const path=["All Donation Requests","Donation Overview","Donation Reports"].includes(name)?"/donations/requests":
    name==="Pending Donation Requests"?"/donations/requests?status=PENDING":
    name==="Rejected Donation Requests"?"/donations/requests?status=REJECTED":
    name==="Approved Donation Requests"?"/donations/requests?status=APPROVED":
    ["Active Donation Campaigns","Donation Progress","Audience Management"].includes(name)?"/donations/campaigns?status=OPEN":
    name==="Completed Campaigns"?"/donations/campaigns?status=CLOSED":
    name==="Broadcast Schedule"?"/broadcast/jobs":
    name==="Broadcast History"?"/broadcast/history":
    name==="Message Templates"?"/broadcast/templates":
    name==="Broadcast Provider Configuration"?"/broadcast/providers":
    name==="Broadcast Settings"?"/broadcast/settings":
    name==="Popup Management"?"/broadcast/popups":
    name==="Broadcast Overview"||name==="Broadcasts"?"/broadcast/overview":
    "/donations/requests?mine=true";
  const [query,setQuery]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const [since,setSince]=useState("");
  const [audienceRow,setAudienceRow]=useState<Row|null>(null);
  const [page,setPage]=useState(1);
  const separator=path.includes("?")?"&":"?";
  const detailedReport=["Broadcast Schedule","Broadcast History"].includes(name);
  const reportFilters=detailedReport?"&status="+encodeURIComponent(statusFilter)+"&since="+encodeURIComponent(since):"";
  const queryPath=`${path}${separator}page=${page}&pageSize=25&q=${encodeURIComponent(query)}${reportFilters}&includeFixtures=${fixturesVisible}${record?"&record="+encodeURIComponent(record):""}`;
  const {rows,error,loading,reload,total}=useRows(token,queryPath);
  const [form,setForm]=useState({title:"",purpose:"",description:"",requested_amount:"",starts_at:"",ends_at:""});
  const [template,setTemplate]=useState({template_key:"DONATION_REMINDER",channel:"IN_APP",subject:"Donation campaign reminder",body:"{{title}}: {{purpose}}"});
  const [campaignImage,setCampaignImage]=useState<File|null>(null);
  const [supportingFiles,setSupportingFiles]=useState<File[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const isRequest=name==="Raise Donation Request";
  const filtered=rows.filter(row=>(fixturesVisible||(!verifiedRequestFixture(row.id)&&allowCampaignFixture(row.id)&&allowCampaignFixture(row.campaign_id)))&&Object.values(row).some(value=>String(value??"").toLowerCase().includes(query.toLowerCase())));

  async function submit(event:React.FormEvent) {
    event.preventDefault();
    setBusy(true);setMessage("");
    try {
      const created=await request("/donations/requests",token,{method:"POST",body:JSON.stringify({
        ...form,starts_at:new Date(form.starts_at).toISOString(),ends_at:new Date(form.ends_at).toISOString()
      })});
      const files=[...supportingFiles,...(campaignImage?[campaignImage]:[])];
      for(const file of files) {
        const base64=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onerror=()=>reject(new Error(`Unable to read ${file.name}`));
          reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
          reader.readAsDataURL(file);
        });
        await request(`/donations/requests/${created.id}/files`,token,{
          method:"POST",
          body:JSON.stringify({
            original_name:file.name,mime_type:file.type,data_base64:base64,
            is_campaign_image:file===campaignImage
          })
        });
      }
      await request(`/donations/requests/${created.id}/submit`,token,{method:"POST",body:"{}"});
      setMessage("Donation request submitted for ADMIN review.");
      setForm({title:"",purpose:"",description:"",requested_amount:"",starts_at:"",ends_at:""});
      setCampaignImage(null);setSupportingFiles([]);
      reload();
    } catch(error) {setMessage(error instanceof Error?error.message:"Request failed");}
    finally {setBusy(false);}
  }

  async function decide(id:string,decision:"APPROVE"|"REJECT") {
    const reason=decision==="REJECT"?window.prompt("Reason for rejection"):null;
    if(decision==="REJECT"&&!reason)return;
    setBusy(true);setMessage("");
    try {
      await request(`/donations/requests/${id}/decision`,token,{method:"POST",body:JSON.stringify({decision,reason})});
      setMessage(decision==="APPROVE"?"Approved campaign prepared automatically.":"Request rejected.");
      reload();
    } catch(error) {setMessage(error instanceof Error?error.message:"Decision failed");}
    finally {setBusy(false);}
  }

  const title=name==="Broadcasts"?"Broadcast Overview":name;
  const isAdmin=role==="ADMIN";
  return <div className="master17-broadcast page-enter">
    <div className="broadcast-title">
      <div><span className="eyebrow muted">MASTER17 • COMMUNICATIONS</span><h2>{title}</h2><p>Donation campaigns, internal notifications and delivery controls</p></div>
      <Megaphone size={24}/>
    </div>
    {name==="Broadcast Overview"||name==="Broadcasts"?<div className="broadcast-cards">
      {(!qaFixtureControl||fixturesVisible)&&rows.map(row=><div className="panel broadcast-card" key={String(row.metric)}><span>{String(row.metric)}</span><strong>{Number(row.total).toLocaleString()}</strong></div>)}
      {error&&<p role="alert">{error}</p>}
      {qaFixtureControl&&!fixturesVisible&&<p className="muted">QA totals include test activity and are hidden in normal view.</p>}
      {broadcastPages.slice(1).map(page=><NavLink className="panel broadcast-card" key={page} to={`/admin/${page.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/-$/,"")}`}><span>{page}</span><Eye size={16}/></NavLink>)}
      <div className="panel broadcast-note"><Bell size={18}/><span>External SMS, WhatsApp and email delivery are locked. Campaign reminders are prepared for in-app delivery only.</span></div>
    </div>:null}
    {audienceRow&&isAdmin&&<AudienceEditor key={String(audienceRow.id)} row={audienceRow} token={token} close={saved=>{
      setAudienceRow(null);
      if(saved){reload();setMessage("Campaign saved.");}
    }}/>}
    {isRequest?<form className="panel broadcast-form" aria-busy={busy} onSubmit={submit}>
      <h3>Raise a donation request</h3>
      <label>Campaign title<input required maxLength={200} value={form.title} onChange={event=>setForm({...form,title:event.target.value})}/></label>
      <label>Purpose<input required maxLength={1000} value={form.purpose} onChange={event=>setForm({...form,purpose:event.target.value})}/></label>
      <label>Description<textarea required maxLength={10000} value={form.description} onChange={event=>setForm({...form,description:event.target.value})}/></label>
      <label>Requested target amount<input required type="number" min="0.01" step="0.01" value={form.requested_amount} onChange={event=>setForm({...form,requested_amount:event.target.value})}/></label>
      <label>Start time<input required type="datetime-local" value={form.starts_at} onChange={event=>setForm({...form,starts_at:event.target.value})}/></label>
      <label>End time<input required type="datetime-local" value={form.ends_at} onChange={event=>setForm({...form,ends_at:event.target.value})}/></label>
      <label>Campaign image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>setCampaignImage(event.target.files?.[0]||null)}/></label>
      <label>Supporting documents<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={event=>setSupportingFiles(Array.from(event.target.files||[]))}/></label>
      {message&&<p role="status">{message}</p>}<button disabled={busy} className="primary"><Plus size={16}/> Submit for approval</button>
    </form>:null}
    {!isRequest&&name!=="Broadcast Overview"&&name!=="Broadcasts"?<div className="panel broadcast-tools">
      <label className="broadcast-search"><Search size={16}/><input placeholder="Search records" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
      {detailedReport&&<>
        <label>Status<select value={statusFilter} onChange={event=>{setStatusFilter(event.target.value);setPage(1);}}>
          <option value="">All statuses</option>
          {(name==="Broadcast Schedule"?["SCHEDULED","PROCESSING","COMPLETED","FAILED","CANCELLED"]:["DELIVERED","SIMULATED","FAILED","SKIPPED"]).map(status=><option key={status}>{status}</option>)}
        </select></label>
        <label>Created from<input type="date" value={since} onChange={event=>{setSince(event.target.value);setPage(1);}}/></label>
      </>}
      {isAdmin&&name==="Pending Donation Requests"&&<div className="broadcast-actions">{filtered.map(row=><div key={String(row.id)}><strong>{String(row.title)}</strong><button disabled={busy} className="primary" onClick={()=>setAudienceRow(row)}><Check size={14}/> Approve</button><button disabled={busy} className="secondary" onClick={()=>decide(String(row.id),"REJECT")}><X size={14}/> Reject</button></div>)}</div>}
      {isAdmin&&["Active Donation Campaigns","Audience Management"].includes(name)&&<div className="broadcast-actions">{filtered.map(row=><div key={String(row.id)}>
        <strong>{String(row.title)}</strong><button className="secondary" onClick={()=>setAudienceRow(row)}>Edit audience</button>
        {(row.status==="ACTIVE"?["PAUSE","CANCEL","COMPLETE"]:row.status==="PAUSED"?["RESUME","CANCEL","COMPLETE"]:["CANCEL"]).map(action=>
          <button className="secondary" key={action} onClick={async()=>{
            try{await request("/donations/campaigns/"+row.id+"/status",token,{method:"POST",body:JSON.stringify({action})});reload();}
            catch(error){setMessage(error instanceof Error?error.message:"Campaign action failed");}
          }}>{action.charAt(0)+action.slice(1).toLowerCase()}</button>)}
      </div>)}</div>}
      {isAdmin&&["Active Donation Campaigns","Completed Campaigns"].includes(name)&&
        filtered.filter(row=>row.fund_classification===null).map(row=>
          <form className="broadcast-inline-form" key={row.id} onSubmit={async event=>{
            event.preventDefault();
            const fields=new FormData(event.currentTarget);
            setBusy(true);setMessage("");
            try {
              await request(`/donations/campaigns/${row.id}/classification`,token,{
                method:"POST",
                body:JSON.stringify({fund_classification:fields.get("classification"),reason:fields.get("reason")})
              });
              setMessage("Campaign fund classification recorded.");reload();
            } catch(error) {setMessage(error instanceof Error?error.message:"Classification failed");}
            finally {setBusy(false);}
          }}>
            <strong>{String(row.title)}</strong>
            <label>Fund classification<select name="classification" defaultValue="" required>
              <option value="" disabled>Select classification</option>
              <option value="RESTRICTED">Restricted funds</option>
              <option value="UNRESTRICTED">Unrestricted campaign</option>
            </select></label>
            <label>Reason<input name="reason" maxLength={500} required/></label>
            <button className="primary" disabled={busy}>Record classification</button>
          </form>
        )}
      {isAdmin&&name==="Message Templates"&&<form className="broadcast-inline-form" onSubmit={async event=>{
        event.preventDefault();setBusy(true);setMessage("");
        try{await request("/broadcast/templates",token,{method:"POST",body:JSON.stringify(template)});setMessage("Inactive template draft saved.");reload();}
        catch(e){setMessage(e instanceof Error?e.message:"Template save failed");}
        finally{setBusy(false);}
      }}>
        <input aria-label="Template key" value={template.template_key} onChange={event=>setTemplate({...template,template_key:event.target.value})}/>
        <select aria-label="Template channel" value={template.channel} onChange={event=>setTemplate({...template,channel:event.target.value})}>
          {["IN_APP","SMS","WHATSAPP","EMAIL"].map(channel=><option key={channel}>{channel}</option>)}
        </select>
        <input aria-label="Template subject" value={template.subject} onChange={event=>setTemplate({...template,subject:event.target.value})}/>
        <textarea aria-label="Template body" value={template.body} onChange={event=>setTemplate({...template,body:event.target.value})}/>
        <button className="primary" disabled={busy}>Save draft template</button>
      </form>}
      {isAdmin&&name==="Message Templates"&&<div className="broadcast-actions">{filtered.map(row=><div key={String(row.id)}><strong>{String(row.template_key)} v{String(row.version)} — {String(row.channel)}</strong>{row.active?<span>Active</span>:<button className="secondary" onClick={async()=>{try{await request(`/broadcast/templates/${row.id}/approve`,token,{method:"POST",body:"{}"});reload();}catch(e){setMessage(e instanceof Error?e.message:"Approval failed");}}}><Check size={14}/> Approve & activate</button>}</div>)}</div>}
      {isAdmin&&name==="Broadcast Settings"&&<div className="broadcast-inline-form">
        <label>First reminder delay in hours<input type="number" min={0} max={720} id="reminder-delay" defaultValue={String(rows.find(row=>row.setting_key==="first_reminder_delay_hours")?.setting_value??0)} key={String(rows.find(row=>row.setting_key==="first_reminder_delay_hours")?.setting_value)}/></label>
        <button className="primary" onClick={async()=>{
          const value=(document.getElementById("reminder-delay") as HTMLInputElement).valueAsNumber;
          try{await request("/broadcast/settings/first_reminder_delay_hours",token,{method:"PATCH",body:JSON.stringify({value})});setMessage("Reminder schedule saved.");reload();}
          catch(e){setMessage(e instanceof Error?e.message:"Settings update failed");}
        }}>Save reminder schedule</button>
        <span>External message delivery is locked off.</span>
      </div>}
      {isAdmin&&name==="Broadcast Schedule"&&filtered.filter(row=>row.status==="FAILED").map(row=>
        <button key={row.id} className="secondary" onClick={async()=>{
          try{await request("/broadcast/jobs/"+row.id+"/retry",token,{method:"POST",body:"{}"});reload();}
          catch(reason){setMessage(reason instanceof Error?reason.message:"Job retry failed");}
        }}>Retry {String(row.title)}</button>)}
      {isAdmin&&["Broadcast History","Broadcast Schedule","Popup Management","Completed Campaigns"].includes(name)&&
        <button className="secondary" disabled={!filtered.length||loading} onClick={()=>{
          const keys=Object.keys(filtered[0]);
          const cell=(value:unknown)=>{
            const raw=typeof value==="object"?JSON.stringify(value):String(value??"");
            return '"'+(/^[=+@\-\t\r]/.test(raw)?"'":"")+raw.replaceAll('"','""')+'"';
          };
          const text=[keys.map(cell).join(","),...filtered.map(row=>keys.map(key=>cell(row[key])).join(","))].join("\r\n");
          const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
          const link=document.createElement("a");
          link.href=url;link.download=name.toLowerCase().replaceAll(" ","-")+"-page-"+page+".csv";link.click();
          window.setTimeout(()=>URL.revokeObjectURL(url),1000);
        }}>Export current page CSV</button>}
      {isAdmin&&["Broadcast History","Broadcast Schedule","Popup Management","Completed Campaigns"].includes(name)&&
        <button className="secondary" disabled={!filtered.length||loading} onClick={()=>printReport(name,filtered)}>Print current page</button>}
      {message&&<p role="status">{message}</p>}
      <DataTable rows={filtered} loading={loading} error={error} refresh={reload} columns={filtered[0]?Object.keys(filtered[0]):["status"]}/>
      <div className="broadcast-pagination"><button className="secondary" disabled={page<=1} onClick={()=>setPage(value=>Math.max(1,value-1))}>Previous</button><span>Page {page} · {total} records</span><button className="secondary" disabled={page*25>=total} onClick={()=>setPage(value=>value+1)}>Next</button></div>
    </div>:null}
    {name==="Raise Donation Request"?<div className="panel broadcast-table"><h3>Your request status</h3><DataTable rows={filtered} loading={loading} error={error} refresh={reload} columns={filtered[0]?Object.keys(filtered[0]):["status"]}/></div>:null}
    <div className="muted broadcast-lock"><Clock3 size={15}/> Schedules use Asia/Kolkata time. No overdue reminder is sent after campaign expiry.</div>
  </div>;
}

type PopupCampaign={id:string;title:string;purpose:string;description:string;target_amount:string;collected_amount:string;remaining_amount:string;starts_at:string;ends_at:string;image_file_id?:string};

export function DonationNotifications({token}:{token:string}) {
  const [rows,setRows]=useState<Row[]>([]);
  const fixtures=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    request("/donations/notifications",token)
      .then(result=>{if(active)setRows(result.rows);})
      .catch(reason=>{if(active)setError(reason.message);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[token]);
  const visible=rows.filter(row=>fixtures||allowCampaignFixture(row.campaign_id));
  return <section aria-label="Donation notifications">
    {loading&&<p>Loading notifications…</p>}
    {error&&<p role="alert">{error}</p>}
    {!loading&&!error&&!visible.length&&<p>No donation reminders.</p>}
    {visible.map(row=><article key={row.id}>
      <strong>{campaignTitle(String(row.title??""))}</strong><p>{String(row.message)}</p>
      {!row.read_at&&<button className="secondary" onClick={async()=>{
        try {
          await request("/donations/notifications/"+row.id+"/read",token,{method:"POST",body:"{}"});
          setRows(current=>current.map(item=>item.id===row.id?{...item,read_at:new Date().toISOString()}:item));
        }catch(reason){setError(reason instanceof Error?reason.message:"Unable to mark notification read");}
      }}>Mark as read</button>}
    </article>)}
  </section>;
}

const otherModalSelector='.drawer-backdrop, .modal-backdrop, [role="dialog"][aria-modal="true"], dialog[open]:not(.campaign-popup)';
const hasOtherModal=()=>Boolean(document.querySelector(otherModalSelector));

export function DonationCampaignPopup({token,userId,role,suppressed=false,detailsBase=CAMPAIGN_DETAILS_PATH}:{token:string;userId:string;role:string;suppressed?:boolean;detailsBase?:string}) {
  const canRecordDonation=role==="ADMIN";
  const fixturesVisible=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const location=useLocation();
  const {pathname,key:routeKey}=location;
  const [otherModalOpen,setOtherModalOpen]=useState(hasOtherModal);
  const suspended=suppressed||!popupRouteAllowsDelivery(pathname,role)||otherModalOpen;
  useLayoutEffect(()=>{
    const check=()=>setOtherModalOpen(hasOtherModal());
    const observer=new MutationObserver(check);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["open","aria-modal","hidden"]});
    check();
    return ()=>observer.disconnect();
  },[]);
  const cooldownKey="ghhf:campaign-popup:next:"+userId;
  const cooldownUntil=useRef(0);
  const wasSuspended=useRef(suspended);
  const donationRequest=useRef<AbortController|null>(null);
  const dirtyForms=useRef(new Set<HTMLFormElement>());
  const printing=useRef(false);
  const routeReadyAt=useRef(0);
  const unavailableFallback=useRef(new Set<string>());
  const postpone=useCallback(()=>{
    cooldownUntil.current=Date.now()+distinctPopupInterval;
    try{localStorage.setItem(cooldownKey,String(cooldownUntil.current));}catch{}
  },[cooldownKey]);
  const [campaign,setCampaign]=useState<PopupCampaign|null>(null);
  const [closing,setClosing]=useState(false);
  const [image,setImage]=useState<{campaignId:string;url:string}|null>(null);
  const [financeEnabled,setFinanceEnabled]=useState(false);
  const [now,setNow]=useState(Date.now);
  const dialog=useRef<HTMLDialogElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const closingTimer=useRef<number|undefined>(undefined);
  const navigate=useNavigate();
  const titleId=useId();
  const purposeId=useId();
  const financeId=useId();

  const dismiss=useCallback(()=>{
    donationRequest.current?.abort();
    if(closingTimer.current!==undefined)return;
    postpone();
    setClosing(true);
    const delay=window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:180;
    closingTimer.current=window.setTimeout(()=>{
      closingTimer.current=undefined;
      setCampaign(null);
      setClosing(false);
      setFinanceEnabled(false);
    },delay);
  },[postpone]);
  useEffect(()=>{
    const mark=(event:Event)=>{
      const form=event.target instanceof HTMLElement?event.target.closest("form"):null;
      if(form)dirtyForms.current.add(form);
    };
    const release=(event:Event)=>{
      if(event.target instanceof HTMLFormElement){dirtyForms.current.delete(event.target);routeReadyAt.current=Date.now()+8000;}
    };
    const activity=()=>{routeReadyAt.current=Date.now()+8000;};
    const beforePrint=()=>{printing.current=true;};
    const afterPrint=()=>{printing.current=false;routeReadyAt.current=Date.now()+8000;};
    document.addEventListener("pointerdown",activity,true);
    document.addEventListener("keydown",activity,true);
    document.addEventListener("input",mark,true);
    document.addEventListener("change",mark,true);
    document.addEventListener("submit",release,true);
    document.addEventListener("reset",release,true);
    window.addEventListener("beforeprint",beforePrint);
    window.addEventListener("afterprint",afterPrint);
    return ()=>{
      document.removeEventListener("pointerdown",activity,true);
      document.removeEventListener("keydown",activity,true);
      document.removeEventListener("input",mark,true);
      document.removeEventListener("change",mark,true);
      document.removeEventListener("submit",release,true);
      document.removeEventListener("reset",release,true);
      window.removeEventListener("beforeprint",beforePrint);
      window.removeEventListener("afterprint",afterPrint);
      donationRequest.current?.abort();
      window.clearTimeout(closingTimer.current);
    };
  },[]);

  useLayoutEffect(()=>{
    routeReadyAt.current=Date.now()+8000;
    donationRequest.current?.abort();
    for(const form of dirtyForms.current)if(!form.isConnected)dirtyForms.current.delete(form);
  },[routeKey]);

  useLayoutEffect(()=>{
    if(wasSuspended.current&&!suspended)postpone();
    wasSuspended.current=suspended;
  },[suspended,postpone]);

  useEffect(()=>{
    if(campaign||suspended)return;
    return startCampaignPolling<PopupCampaign>({
      blocked:()=>isCampaignPresentationSuppressed()||printing.current||document.visibilityState!=="visible"||hasOtherModal()||
        Boolean(document.querySelector('form[aria-busy="true"], iframe[title="Printable report"]'))||
        Boolean(document.activeElement?.closest("form"))||
        Array.from(dirtyForms.current).some(form=>form.isConnected),
      remainingDelay:()=>{
        let stored:string|null=null;
        try{stored=localStorage.getItem(cooldownKey);}catch{}
        const now=Date.now();
        return Math.max(0,routeReadyAt.current-now,remainingPopupDelay(stored,cooldownUntil.current,now));
      },
      fetchNext:async signal=>{
        const {campaign:next}=await request("/donations/popup/next",token,{signal});
        if(!next||allowCampaignFixture(next.id))return next;
        // The older running API can return a verified QA fixture before an eligible real campaign.
        for(let page=1;!signal.aborted&&page<=10000;page++){
          const data=await request("/donations/campaigns?status=ACTIVE&pageSize=100&page="+page,token,{signal});
          for(const row of data.rows as PopupCampaign[]){
            if(signal.aborted)return null;
            if(!allowCampaignFixture(row.id)||unavailableFallback.current.has(row.id))continue;
            const permission=await request("/donations/campaigns/"+row.id+"/popup-eligible",token,{signal});
            if(permission.eligible)return row;
          }
          if(data.rows.length<100||page*100>=data.total)break;
        }
        return null;
      },
      claim:async (next,signal)=>{
        try{
          await request("/donations/campaigns/"+next.id+"/popup-displayed",token,{signal,method:"POST",body:"{}"});
        }catch(error){if(!signal.aborted)unavailableFallback.current.add(next.id);throw error;}
      },
      onClaim:postpone,
      show:next=>{setNow(Date.now());setCampaign(next);},
      schedule:(callback,milliseconds)=>window.setTimeout(callback,milliseconds),
      cancel:timer=>window.clearTimeout(timer),
    });
  },[token,campaign,suspended,routeKey,cooldownKey,postpone,fixturesVisible]);

  useEffect(()=>{
    if(campaign&&(suspended||!allowCampaignFixture(campaign.id)))dismiss();
  },[suspended,campaign,dismiss,fixturesVisible]);

  useEffect(()=>{
    if(campaign)dismiss();
  },[routeKey]);

  useViewportDialog(dialog,Boolean(campaign)&&!suspended);

  useEffect(()=>{
    if(!campaign?.image_file_id)return;
    const controller=new AbortController();
    let objectUrl="";
    const campaignId=campaign.id;
    fetch(API+"/donations/campaigns/"+campaignId+"/image",{
      headers:{Authorization:"Bearer "+token},signal:controller.signal
    }).then(async response=>{
      if(!response.ok||!response.headers.get("Content-Type")?.startsWith("image/"))return;
      const blob=await response.blob();
      if(controller.signal.aborted||!blob.size)return;
      objectUrl=URL.createObjectURL(blob);
      setImage({campaignId,url:objectUrl});
    }).catch(()=>{});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[campaign?.id,campaign?.image_file_id,token]);

  useEffect(()=>{
    if(!campaign||!canRecordDonation)return;
    const controller=new AbortController();
    fetch(API_ORIGIN+"/api/finance/settings",{
      headers:{Authorization:"Bearer "+token},signal:controller.signal
    }).then(async response=>{
      const settings=response.ok?await response.json():null;
      if(!controller.signal.aborted)setFinanceEnabled(canRecordCampaignDonation(true,settings));
    }).catch(()=>{});
    return ()=>controller.abort();
  },[campaign?.id,canRecordDonation,token]);

  useEffect(()=>{
    if(!campaign||suspended)return;
    const controller=new AbortController();
    const deadline=Date.parse(campaign.ends_at);
    const tick=()=>{
      const current=Date.now();
      setNow(current);
      if(current>=deadline)dismiss();
    };
    const remaining=deadline-Date.now();
    const timeout=remaining<=2147483647?window.setTimeout(tick,Math.max(0,remaining)):undefined;
    let check:number|undefined;
    async function verifyEligibility(){
      tick();
      try{
        const result=await request("/donations/campaigns/"+campaign?.id+"/popup-eligible",token,{signal:controller.signal});
        if(!controller.signal.aborted&&!result.eligible){dismiss();return;}
      }catch{}
      if(!controller.signal.aborted)check=window.setTimeout(verifyEligibility,10000);
    }
    check=window.setTimeout(verifyEligibility,10000);
    return ()=>{controller.abort();window.clearTimeout(timeout);window.clearTimeout(check);};
  },[campaign,token,dismiss,suspended]);

  if(!campaign||suspended||!allowCampaignFixture(campaign.id))return null;
  const title=campaignTitle(campaign.title);
  const progress=campaignProgress(campaign.collected_amount,campaign.target_amount);
  const deadline=new Date(campaign.ends_at);
  const deadlineText=Number.isFinite(+deadline)?campaignDeadline.format(deadline):"Deadline unavailable";
  const canDonate=canRecordDonation&&financeEnabled&&+deadline>now&&!closing;
  const imageUrl=image?.campaignId===campaign.id?image.url:"";
  function commitCampaignNavigation(action:"Record Donation"|"View Details",id:string,title:string,authorize:(route:string)=>boolean){
    if(!authorize(window.location.hash))return;
    const to=action==="Record Donation"?donationDestination(id):campaignDetailsDestination(id,title).replace(CAMPAIGN_DETAILS_PATH,detailsBase);
    const state=action==="Record Donation"?issueDonationIntent(id):undefined;
    dismiss();
    withNavigationTrace({component:"Campaign popup",reason:action,explicitClick:true,campaignId:id},
      ()=>navigate(to,{state}));
  }

  async function openDonation(campaignId:string, trusted:boolean) {
    const authorize=authorizeCampaignClick(trusted,window.location.hash);
    if(!canDonate||donationRequest.current||!authorize)return;
    const controller=new AbortController();
    donationRequest.current=controller;
    const signal=controller.signal;
    const clickedRoute=window.location.hash;
    try {
      const [finance,eligibility]=await Promise.all([
        fetch(API_ORIGIN+"/api/finance/settings",{headers:{Authorization:"Bearer "+token},signal}),
        request("/donations/campaigns/"+campaignId+"/popup-eligible",token,{signal}),
      ]);
      const settings=finance.ok?await finance.json():null;
      if(signal.aborted||window.location.hash!==clickedRoute||!dialog.current?.open||dialog.current.dataset.campaignId!==campaignId||closingTimer.current!==undefined)return;
      if(!eligibility.eligible){dismiss();return;}
      if(!canRecordCampaignDonation(canRecordDonation,settings)){setFinanceEnabled(false);return;}
      commitCampaignNavigation("Record Donation",campaignId,"",authorize);
    }catch {
      if(!signal.aborted&&dialog.current?.dataset.campaignId===campaignId)setFinanceEnabled(false);
    }finally{
      if(donationRequest.current===controller)donationRequest.current=null;
    }
  }

  return createPortal(
    <dialog ref={dialog} className="campaign-popup" data-campaign-id={campaign.id} data-closing={closing||undefined}
      aria-labelledby={titleId} aria-describedby={purposeId}
      onCancel={event=>{event.preventDefault();dismiss();}}>
      <button ref={closeButton} type="button" className="campaign-popup-close" aria-label="Close campaign" onClick={()=>dismiss()}>
        <X size={20} aria-hidden="true"/>
      </button>
      <div className="campaign-popup-hero">
        <div className="campaign-popup-fallback" aria-hidden="true"><HeartHandshake size={54} strokeWidth={1.4}/></div>
        {imageUrl&&<img src={imageUrl} alt={title+" campaign image"} onError={()=>setImage(null)}/>}
      </div>
      <div className="campaign-popup-body">
        <div className="campaign-popup-brand"><HeartHandshake size={19} aria-hidden="true"/> Githanii Helping Hands Foundation</div>
        <header className="campaign-popup-heading">
          <h2 id={titleId}>{title}</h2>
          <p id={purposeId}>{campaign.purpose}</p>
        </header>
        <dl className="campaign-popup-amounts">
          <div><dt>Target</dt><dd>{formatRupees(campaign.target_amount)}</dd></div>
          <div><dt>Collected</dt><dd>{formatRupees(campaign.collected_amount)}</dd></div>
          <div><dt>Remaining</dt><dd>{formatRupees(campaign.remaining_amount)}</dd></div>
        </dl>
        <div className="campaign-popup-progress">
          <div><span>Donation progress</span><strong>{progress.toLocaleString("en-IN",{maximumFractionDigits:1})}%</strong></div>
          <progress aria-label="Donation progress" value={Math.min(100,progress)} max={100}/>
        </div>
        <div className="campaign-popup-deadline">
          <Clock3 size={18} aria-hidden="true"/>
          <div><strong>{remainingCampaignTime(campaign.ends_at,now)}</strong>
            <small>Ends <time dateTime={campaign.ends_at}>{deadlineText} IST</time></small></div>
        </div>
        <div className="campaign-popup-actions">
          <button type="button" className="primary" disabled={!canDonate} aria-describedby={financeId}
            onClick={event=>void openDonation(campaign.id,event.nativeEvent.isTrusted)}>
            {canDonate?"Record donation":"Donate Now"}
          </button>
          <button type="button" className="secondary" disabled={closing}
            onClick={event=>{
              const authorize=authorizeCampaignClick(event.nativeEvent.isTrusted,window.location.hash);
              if(authorize)commitCampaignNavigation("View Details",campaign.id,campaign.title,authorize);
            }}>View details</button>
        </div>
        <p className="campaign-popup-finance" id={financeId}>
          {canDonate?"Internal donation recording. Online payments are unavailable.":canRecordDonation?"Donation recording is unavailable. Online payments are disabled.":"Only an authorized administrator can record a donation. Online payments are disabled."}
        </p>
      </div>
    </dialog>,document.body
  );
}

export function DonationCampaignDetails({token,backTo}:{token:string;backTo:string}) {
  const {id=""}=useParams();
  const {search}=useLocation();
  const [view,setView]=useState<{campaign:PopupCampaign;imageUrl:string}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    let imageUrl="";
    setView(null);
    setError("");
    async function load(){
      const title=new URLSearchParams(search).get("q")||"";
      let campaign:PopupCampaign|undefined;
      let page=1;
      while(!controller.signal.aborted&&page<=10000){
        const data=await request("/donations/campaigns?"+campaignLookupQuery(title,page),token,{signal:controller.signal});
        campaign=findCampaignById<PopupCampaign>(data.rows,id);
        if(campaign||page*100>=data.total||!data.rows.length)break;
        page++;
      }
      if(controller.signal.aborted)return;
      if(!campaign||!allowCampaignFixture(campaign.id)){setError("This campaign is no longer available.");return;}
      setView({campaign,imageUrl:""});
      if(!campaign.image_file_id)return;
      const response=await fetch(API+"/donations/campaigns/"+encodeURIComponent(id)+"/image",{
        headers:{Authorization:"Bearer "+token},signal:controller.signal
      }).catch(()=>null);
      if(!response?.ok||!response.headers.get("Content-Type")?.startsWith("image/"))return;
      const blob=await response.blob().catch(()=>null);
      if(controller.signal.aborted||!blob?.size)return;
      imageUrl=URL.createObjectURL(blob);
      setView({campaign,imageUrl});
    }
    void load().catch(()=>{if(!controller.signal.aborted)setError("Unable to load this campaign.");});
    return ()=>{controller.abort();if(imageUrl)URL.revokeObjectURL(imageUrl);};
  },[id,search,token]);
  const campaign=view?.campaign;
  return <section className="panel campaign-popup-body">
    <Link className="secondary campaign-details-back" to={backTo}>Back to dashboard</Link>
    {error&&<p role="alert">{error}</p>}
    {!campaign&&!error&&<p role="status">Loading campaign details...</p>}
    {campaign&&<>
      <header className="campaign-popup-heading"><h2>{campaignTitle(campaign.title)}</h2><p>{campaign.purpose}</p></header>
      <div className="campaign-popup-hero">
        <div className="campaign-popup-fallback" aria-hidden="true"><HeartHandshake size={54}/></div>
        {view?.imageUrl&&<img src={view.imageUrl} alt={campaignTitle(campaign.title)+" campaign image"} onError={()=>setView({campaign,imageUrl:""})}/>}
      </div>
      <section className="campaign-popup-description"><h3>Campaign details</h3><p>{campaign.description}</p></section>
      <dl className="campaign-popup-amounts">
        <div><dt>Target</dt><dd>{formatRupees(campaign.target_amount)}</dd></div>
        <div><dt>Collected</dt><dd>{formatRupees(campaign.collected_amount)}</dd></div>
        <div><dt>Remaining</dt><dd>{formatRupees(campaign.remaining_amount)}</dd></div>
      </dl>
      <p className="muted">Ends <time dateTime={campaign.ends_at}>{campaignDeadline.format(new Date(campaign.ends_at))} IST</time></p>
    </>}
  </section>;
}

export {broadcastPages,CAMPAIGN_DETAILS_PATH};
