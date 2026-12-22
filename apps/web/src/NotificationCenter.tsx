import {useViewportDialog} from "./Overlay";
import {createPortal} from "react-dom";
import React,{useEffect,useRef,useState,useSyncExternalStore} from "react";
import {Bell,CalendarDays,ClipboardList,HeartHandshake,ShieldCheck,Wallet,X} from "lucide-react";
import {Link} from "react-router-dom";
import {campaignTitle} from "./campaignPopupDisplay";
import {allowCampaignFixture,showQaFixtures,subscribeQaFixtures} from "./qaCampaignPresentation";

type Notice={id:string;campaign_id:string|null;title:string;message:string;created_at:string;read_at:string|null;category?:string;destination?:string|null};
const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api";
const notificationTitle=(title:string)=>campaignTitle(title.replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi," ").trim());
const icons={campaign:HeartHandshake,donation:HeartHandshake,finance:Wallet,account:ShieldCheck,claims:ClipboardList,workspace:ClipboardList,event:CalendarDays,system:ShieldCheck};

async function request(path:string,token:string,options:RequestInit={}) {
  const response=await fetch(api+path,{...options,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"}});
  if(!response.ok)throw new Error("Notification request failed ("+response.status+")");
  return response.json();
}

export default function NotificationCenter({token,userId,close,resolveDestination}:{token:string;userId:string;close:()=>void;resolveDestination?:(destination:string)=>string}) {
  const fixtures=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const dialog=useRef<HTMLDialogElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [modern,setModern]=useState(false);
  const [revision,setRevision]=useState(0);
  const [notices,setNotices]=useState<Notice[]>([]);
  const [loading,setLoading]=useState(true);
  const [unreadOnly,setUnreadOnly]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [limit,setLimit]=useState(25);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const key="ghhf:cleared-notifications:"+userId;
  const [cleared,setCleared]=useState<Set<string>>(()=>{
    try{return new Set(JSON.parse(localStorage.getItem(key)||"[]"));}catch{return new Set();}
  });
  useViewportDialog(dialog);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const seen=new Map<string,Notice>();
      let useModern=true;
      const parameters=(page:number)=>"?pageSize=100&page="+page+"&includeFixtures="+fixtures;
      let first;
      try{first=await request("/notification-center"+parameters(1),token,{signal:controller.signal});}
      catch(reason){
        if(!(reason instanceof Error)||!reason.message.endsWith("(404)"))throw reason;
        useModern=false;
        first=await request("/master17/donations/notifications"+parameters(1),token,{signal:controller.signal});
      }
      if(!controller.signal.aborted)setModern(useModern);
      for(let page=1;!controller.signal.aborted;page++){
        const endpoint=useModern?"/notification-center":"/master17/donations/notifications";
        const result=page===1?first:await request(endpoint+parameters(page),token,{signal:controller.signal});
        for(const row of result.rows as Notice[])seen.set(row.id,row);
        if(result.rows.length<100)break;
      }
      if(!controller.signal.aborted)setNotices([...seen.values()]);
    }
    setLoading(true);
    void load().catch(reason=>{if(!controller.signal.aborted)setError(reason.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[token,fixtures,revision]);
  const visible=notices.filter(row=>!cleared.has(row.id)&&(fixtures||allowCampaignFixture(row.campaign_id)));
  const unread=visible.filter(row=>!row.read_at);
  const filtered=unreadOnly?unread:visible;
  async function mark(ids:string[]){
    setBusy(true);setError("");
    try{
      if(modern&&ids.length>1){
        await request("/notification-center/read-all?includeFixtures="+fixtures,token,{method:"POST"});
        setRevision(value=>value+1);return;
      }
      for(let start=0;start<ids.length;start+=8){
        const chunk=ids.slice(start,start+8);
        const results=await Promise.allSettled(chunk.map(id=>request(modern?"/notification-center/read?includeFixtures="+fixtures:"/master17/donations/notifications/"+encodeURIComponent(id)+"/read",token,{method:"POST",...(modern?{body:JSON.stringify({ids:[id]})}:{})})));
        const updated=new Set(chunk.filter((_,index)=>results[index].status==="fulfilled"));
        setNotices(current=>current.map(row=>updated.has(row.id)?{...row,read_at:row.read_at||new Date().toISOString()}:row));
        if(updated.size!==chunk.length)throw new Error("Some notifications could not be marked read.");
      }
    }catch(reason){setError(reason instanceof Error?reason.message:"Unable to mark notifications read.");}
    finally{setBusy(false);}
  }
  async function clearRead(){
    if(modern){
      setBusy(true);setError("");
      try{await request("/notification-center/clear-read?includeFixtures="+fixtures,token,{method:"POST"});setRevision(value=>value+1);}
      catch(reason){setError(reason instanceof Error?reason.message:"Unable to clear notifications.");}
      finally{setBusy(false);}
      return;
    }
    const next=new Set(cleared);
    visible.forEach(row=>{if(row.read_at)next.add(row.id);});
    try{localStorage.setItem(key,JSON.stringify([...next]));}catch{}
    setCleared(next);
  }
  return createPortal(<dialog ref={dialog} className={"notification-center"+(expanded?" notification-center-expanded":"")}
    aria-labelledby="notification-center-title" onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{
      if(event.target!==event.currentTarget)return;
      const bounds=event.currentTarget.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close();
    }}>
    <div className="notification-center-layout">
      <header className="notification-center-header">
        <div className="notification-center-title"><Bell size={20}/><h2 id="notification-center-title">Notifications</h2>
          {!loading&&<span role="status">{unread.length} unread</span>}
          <button type="button" className="icon-button" aria-label="Close notifications" onClick={close} autoFocus><X size={19}/></button>
        </div>
        <div className="notification-center-actions">
          <button type="button" className="secondary" aria-pressed={!unreadOnly} onClick={()=>{setUnreadOnly(false);setLimit(25);list.current?.scrollTo(0,0);}}>All</button>
          <button type="button" className="secondary" aria-pressed={unreadOnly} onClick={()=>{setUnreadOnly(true);setLimit(25);list.current?.scrollTo(0,0);}}>Unread</button>
          <button type="button" className="secondary" disabled={loading||busy||!unread.length} onClick={()=>void mark(unread.map(row=>row.id))}>Mark all as read</button>
          <button type="button" className="secondary" disabled={loading||busy||!visible.some(row=>row.read_at)} onClick={clearRead}>Clear read from view</button>
          <button type="button" className="secondary" onClick={()=>{setExpanded(value=>!value);setUnreadOnly(false);}}>{expanded?"Compact view":"View all notifications"}</button>
        </div>
      </header>
      <div ref={list} className="notification-center-list" tabIndex={0} aria-label="Notification list">
        {error&&<p role="alert">{error}</p>}
        {loading?<p role="status">Loading notifications…</p>:!filtered.length?<p>{unreadOnly?"No unread notifications.":"You have no notifications yet."}</p>:null}
        {filtered.slice(0,limit).map(row=>{const Icon=icons[row.category as keyof typeof icons]??HeartHandshake;return <article className="notification-center-item" data-unread={!row.read_at} key={row.id}>
          <Icon size={21} aria-hidden="true"/>
          <div><h3>{notificationTitle(row.title)}</h3><p>{row.message}</p>
            <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})} IST</time>
            <div className="notification-center-actions">
              {row.campaign_id?<Link className="secondary" to={"/campaign-details/"+encodeURIComponent(row.campaign_id)+"?"+new URLSearchParams(row.id.startsWith("audit:")?{}:{q:row.title.slice(0,100)})} onClick={close}>View campaign</Link>:row.destination?<Link className="secondary" to={resolveDestination?.(row.destination)??row.destination} onClick={close}>Open workspace</Link>:null}
              {!row.read_at&&<button type="button" className="secondary" disabled={busy} onClick={()=>void mark([row.id])}>Mark as read</button>}
            </div>
          </div>
        </article>;})}
        {filtered.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(value=>value+25)}>Load more</button>}
      </div>
    </div>
  </dialog>,document.body);
}
