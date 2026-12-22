import {useCallback,useEffect,useMemo,useState,type FormEvent} from "react";
import {LockKeyhole} from "lucide-react";
import {NavLink} from "react-router-dom";
import {Overlay} from "./Overlay";
import {subAdminRequest} from "./SubAdminPortal";
import "./SubAdminControl.css";

type Account={id:string;full_name:string;email:string;active:boolean;created_at:string;date_of_birth:string|null;
  residential_address:string|null;foundation_id:string;designation:string|null;last_activity:string|null};
type Permission={code:string;module:string;label:string;description:string;restriction:string;route:string};
type Grant={permission_code:string;granted_at:string};
type Permissions={account:Account|null;catalog:Permission[];granted:Grant[];otherGrants:Grant[];revision:string};
type HistoryEvent={id:string;label:string;module:string;action:string;previous:boolean;current:boolean;
  actor:string|null;reason:string;created_at:string;permission_code:string};
type SecurityData={account:Account|null;sessions:{created_at:string;expires_at:string}[];
  activity:{id:string;action:string;actor:string|null;reason:string|null;created_at:string}[]};
const base="/admin/sub-admins";
const date=(value:string|null)=>value?new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"Not recorded";
const requestBody=(body:object,method="POST"):RequestInit=>({method,body:JSON.stringify(body)});
const protectedOperations=["Permission grants and revocations","Role management","Final Member verification and protected deletion",
  "Final donation-request approval and campaign audience selection","Final Yojana approval",
  "Financial settings, activation and payment gateways","Database restoration and deployment"];

function useControl<T>(path:string,token:string){
  const [data,setData]=useState<T>();
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const load=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);setError("");
    try{
      const snapshot=await subAdminRequest<T>(base+path,token,{signal});
      if(!signal?.aborted)setData(snapshot);
      return snapshot;
    }catch(reason){if(!signal?.aborted)setError((reason as Error).message);}
    finally{if(!signal?.aborted)setLoading(false);}
  },[path,token]);
  useEffect(()=>{const controller=new AbortController();void load(controller.signal);return()=>controller.abort();},[load]);
  return {data,loading,error,load};
}
function Notice({error,message}:{error?:string;message?:string}){
  return <>{error&&<p className="error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}</>;
}
function EmptyAccount(){
  return <section className="panel"><p>No Sub-Admin account exists.</p>
    <NavLink className="secondary" to="/admin/sub-admin/profile">Open Sub-Admin Profile &amp; Edit</NavLink></section>;
}
function AccountSummary({account}:{account:Account}){
  return <header className="sa-control-heading"><div><h2>{account.full_name}</h2><p className="muted">{account.email} · {account.foundation_id}</p></div>
    <span className="sa-control-status">{account.active?"Active":"Inactive"}</span></header>;
}
function Profile({token}:{token:string}){
  const {data,loading,error,load}=useControl<{account:Account|null}>("/singleton",token);
  const [edit,setEdit]=useState(false),[busy,setBusy]=useState(false),[warning,setWarning]=useState(""),[notice,setNotice]=useState("");
  const account=data?.account;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setWarning("");setNotice("");
    try{
      await subAdminRequest(base+(account?"/"+account.id:""),token,requestBody(values,account?"PATCH":"POST"));
      setEdit(false);setNotice(account?"Profile changes saved.":"Sub-Admin account created inactive with zero grants.");
      await load();
    }catch(reason){setWarning((reason as Error).message);}
    finally{setBusy(false);}
  }
  if(!data)return <Notice error={error} message={loading?"Loading Sub-Admin profile…":""}/>;
  return <section className="panel sa-control-panel">
    {account?<AccountSummary account={account}/>:<h2>Create the Foundation’s Sub-Admin account</h2>}
    {account&&!edit?<><dl className="sa-control-details">
      <dt>Full name</dt><dd>{account.full_name}</dd><dt>Foundation ID</dt><dd>{account.foundation_id}</dd>
      <dt>Email</dt><dd>{account.email}</dd><dt>Date of birth</dt><dd>{account.date_of_birth??"Not recorded"}</dd>
      <dt>Residential address</dt><dd>{account.residential_address??"Not recorded"}</dd>
      <dt>Joining date</dt><dd>{date(account.created_at)}</dd><dt>Designation</dt><dd>{account.designation??"Not configured"}</dd>
      <dt>Account status</dt><dd>{account.active?"Active":"Inactive"}</dd><dt>Last activity</dt><dd>{date(account.last_activity)}</dd>
    </dl><p className="muted">The current Sub-Admin profile schema does not store a photograph, mobile number, gender, private KYC documents or bank details.</p>
    <div className="m05-actions">
      <button className="primary" type="button" onClick={()=>setEdit(true)}>Edit Profile</button>
      <NavLink className="secondary" to={"/admin/identity-card-management?name="+encodeURIComponent(account.foundation_id)}>View Foundation ID Card</NavLink>
      <NavLink className="secondary" to="/admin/sub-admin/security">Manage account security</NavLink>
    </div></>:
    <form className="sa-control-form" onSubmit={save}>
      <label>Full name<input name="full_name" required maxLength={120} defaultValue={account?.full_name}/></label>
      <label>Email address<input name="email" type="email" required maxLength={254} defaultValue={account?.email}/></label>
      <label>Date of birth<input name="date_of_birth" type="date" defaultValue={account?.date_of_birth??""}/></label>
      <label>Residential address<textarea name="residential_address" maxLength={500} defaultValue={account?.residential_address??""}/></label>
      {!account&&<label>Initial password<input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password"/></label>}
      <div className="m05-actions"><button className="primary" disabled={busy}>{account?"Save Changes":"Create Sub-Admin"}</button>
        {account&&<button type="button" className="secondary" onClick={()=>{setEdit(false);setWarning("");}}>Cancel Changes</button>}</div>
    </form>}
    <Notice error={warning||error} message={notice}/>
  </section>;
}
function PermissionControl({token}:{token:string}){
  const {data,loading,error,load}=useControl<Permissions>("/control/permissions",token);
  const [edits,setEdits]=useState<Record<string,boolean>>({});
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all");
  const [expanded,setExpanded]=useState<string[]>([]);
  const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false);
  const [failure,setFailure]=useState(""),[notice,setNotice]=useState("");
  const choices=useMemo(()=>new Set(data?.granted.map(item=>item.permission_code)??[]),[data]);
  const count=Object.keys(edits).length;
  const modules=[...new Set(data?.catalog.map(item=>item.module)??[])];
  useEffect(()=>{
    if(!count)return;
    const prevent=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const navigation=(event:MouseEvent)=>{
      const anchor=(event.target as Element|null)?.closest("a[href]");
      if(anchor&&anchor.getAttribute("href")?.startsWith("#/")&&!window.confirm("Discard unsaved permission changes?")){
        event.preventDefault();event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload",prevent);document.addEventListener("click",navigation,true);
    return ()=>{window.removeEventListener("beforeunload",prevent);document.removeEventListener("click",navigation,true);};
  },[count]);
  function select(code:string,checked:boolean){
    setEdits(previous=>{const next={...previous};if(checked===choices.has(code))delete next[code];else next[code]=checked;return next;});
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!data?.account)return;
    const reason=new FormData(event.currentTarget).get("reason");
    setBusy(true);setFailure("");setNotice("");
    try{
      const response=await subAdminRequest<{applied:number}>(base+"/control/permissions",token,requestBody({
        targetId:data.account.id,revision:data.revision,reason,changes:Object.entries(edits).map(([code,granted])=>({code,granted})),
      },"PUT"));
      setEdits({});setConfirm(false);setNotice(response.applied+" permission changes saved.");await load();
    }catch(reason){setFailure((reason as Error).message);}
    finally{setBusy(false);}
  }
  if(!data)return <Notice error={error} message={loading?"Loading canonical permissions…":""}/>;
  if(!data.account)return <EmptyAccount/>;
  const filtered=data.catalog.filter(item=>(filter==="all"||choices.has(item.code)===(filter==="granted"))&&
    [item.label,item.code,item.description,item.module].join(" ").toLowerCase().includes(query.toLowerCase()));
  const pending=data.catalog.filter(item=>Object.hasOwn(edits,item.code));
  return <div className="sa-control-stack">
    <section className="panel sa-control-panel"><AccountSummary account={data.account}/>
      <div className="sa-control-metrics"><p><strong>{data.catalog.length}</strong> applicable</p>
        <p><strong>{choices.size}</strong> granted</p><p><strong>{data.catalog.length-choices.size}</strong> ungranted</p></div>
      <div className="sa-control-toolbar">
        <label>Search permissions<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <label>Grant filter<select value={filter} onChange={event=>setFilter(event.target.value)}>
          <option value="all">All permissions</option><option value="granted">Granted</option><option value="ungranted">Ungranted</option></select></label>
        <button type="button" className="secondary" onClick={()=>setExpanded(modules)}>Expand all modules</button>
        <button type="button" className="secondary" onClick={()=>setExpanded([])}>Collapse all modules</button>
      </div>
      {!filtered.length&&<p>No permissions match the current filters.</p>}
      {modules.map(module=>{
        const items=filtered.filter(item=>item.module===module);
        if(!items.length)return null;
        const open=expanded.includes(module)||Boolean(query.trim());
        return <section className="sa-permission-module" key={module}>
          <button type="button" className="secondary" aria-expanded={open}
            onClick={()=>setExpanded(previous=>previous.includes(module)?previous.filter(value=>value!==module):[...previous,module])}>{module} · {items.length}</button>
          {open&&<div className="sa-permission-grid">{items.map(item=>{
            const granted=choices.has(item.code);
            const changed=Object.hasOwn(edits,item.code);
            return <label className="sa-permission-card" key={item.code}>
              <input type="checkbox" checked={edits[item.code]??granted} onChange={event=>select(item.code,event.target.checked)}/>
              <span><strong>{item.label}</strong><code>{item.code}</code><span>{item.description}</span>
                <small>{granted?"Granted":"Ungranted"}{changed?" · Pending "+(edits[item.code]?"grant":"revocation"):""}</small><small>{item.restriction}</small></span>
            </label>;
          })}</div>}
        </section>;
      })}
      {data.otherGrants.length>0&&<div><h3>Existing grants managed elsewhere</h3><ul>{data.otherGrants.map(item=><li key={item.permission_code}>{item.permission_code}</li>)}</ul></div>}
      <p role="status">{count?count+" unsaved permission changes.":"No pending changes."}</p>
      <div className="m05-actions">
        <button className="primary" type="button" disabled={!count||loading} onClick={()=>{setFailure("");setConfirm(true);}}>Save Changes</button>
        <button className="secondary" type="button" disabled={!count} onClick={()=>{setEdits({});setFailure("");}}>Discard Changes</button>
        <button className="secondary" type="button" disabled={loading} onClick={()=>{setEdits({});setFailure("");void load();}}>Reload permissions</button>
      </div>
      <Notice error={error} message={notice}/>
    </section>
    <section className="panel sa-control-panel"><h2><LockKeyhole size={18} aria-hidden="true"/> Admin-exclusive operations</h2>
      <p>These operations stay outside the delegated permission catalogue.</p><ul>{protectedOperations.map(item=><li key={item}>{item}</li>)}</ul></section>
    {confirm&&<Overlay kind="modal" label="Confirm permission changes" busy={busy} editable={false} onClose={()=>setConfirm(false)}>
      <form className="panel sa-control-form sa-control-confirm" onSubmit={save}>
        <h2>Confirm permission changes</h2>
        <h3>Grant</h3>{pending.some(item=>edits[item.code])?<ul>{pending.filter(item=>edits[item.code]).map(item=><li key={item.code}>{item.label}</li>)}</ul>:<p>None</p>}
        <h3>Revoke</h3>{pending.some(item=>!edits[item.code])?<ul>{pending.filter(item=>!edits[item.code]).map(item=><li key={item.code}>{item.label}</li>)}</ul>:<p>None</p>}
        <p>No financial permissions are included in this change.</p>
        <label>Audit reason<textarea name="reason" required maxLength={500}/></label>
        <Notice error={failure}/>
        <div className="m05-actions"><button className="primary" disabled={busy}>{busy?"Saving…":"Apply permission changes"}</button>
          <button className="secondary" type="button" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button></div>
      </form>
    </Overlay>}
  </div>;
}
function History({token}:{token:string}){
  const [query,setQuery]=useState(""),[action,setAction]=useState(""),[page,setPage]=useState(1);
  const {data,loading,error}=useControl<{account?:Account;rows:HistoryEvent[];total:number}>("/control/history?"+new URLSearchParams({q:query,action,page:String(page)}),token);
  return <section className="panel sa-control-panel">
    <h2>Permission history</h2>
    <div className="sa-control-toolbar"><label>Search history<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
      <label>Action<select value={action} onChange={event=>{setAction(event.target.value);setPage(1);}}>
        <option value="">All actions</option><option>GRANT</option><option>REVOKE</option></select></label></div>
    <Notice error={error} message={loading?"Loading permission history…":""}/>
    {data&&<><div className="table-scroll"><table><thead><tr>{["Permission","Module","Action","Previous","New","Admin","Sub-Admin","Recorded","Reason"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{data.rows.map(item=><tr key={item.id}><td>{item.label}</td><td>{item.module}</td><td>{item.action}</td>
        <td>{item.previous?"Granted":"Ungranted"}</td><td>{item.current?"Granted":"Ungranted"}</td><td>{item.actor??"Not recorded"}</td>
        <td>{data.account?.full_name}</td><td>{date(item.created_at)}</td><td>{item.reason}</td></tr>)}</tbody></table></div>
      {!data.rows.length&&<p>No permission changes match the filters.</p>}
      <div className="m05-actions"><button className="secondary" disabled={page<=1||loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page} of {Math.max(1,Math.ceil(data.total/20))}</span>
        <button className="secondary" disabled={page*20>=data.total||loading} onClick={()=>setPage(page+1)}>Next</button></div></>}
  </section>;
}
function Security({token}:{token:string}){
  const {data,loading,error,load}=useControl<SecurityData>("/control/security",token);
  const [action,setAction]=useState("");
  const [busy,setBusy]=useState(false),[warning,setWarning]=useState(""),[notice,setNotice]=useState("");
  if(!data)return <Notice error={error} message={loading?"Loading security activity…":""}/>;
  if(!data.account)return <EmptyAccount/>;
  const account=data.account;
  const labels:Record<string,string>={activate:"Activate Account",deactivate:"Deactivate Account","revoke-sessions":"Revoke Active Sessions","reset-password":"Secure Password Reset"};
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setWarning("");setNotice("");
    const values=Object.fromEntries(new FormData(event.currentTarget));
    try{
      if(action==="reset-password"&&values.new_password!==values.confirm_password){setWarning("Passwords do not match.");return;}
      delete values.confirm_password;
      await subAdminRequest(base+"/"+account.id+"/"+action,token,requestBody(values));
      setNotice(labels[action]+" completed.");setAction("");await load();
    }catch(reason){setWarning((reason as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="sa-control-stack"><section className="panel sa-control-panel">
    <AccountSummary account={account}/><p>Last activity {date(account.last_activity)}</p>
    <div className="m05-actions">{[account.active?"deactivate":"activate","reset-password","revoke-sessions"].map(key=>
      <button type="button" key={key} className="secondary" onClick={()=>{setWarning("");setAction(key);}}>{labels[key]}</button>)}</div>
    <Notice error={error} message={notice}/>
  </section><section className="panel sa-control-panel"><h2>Active sessions</h2>
    {!data.sessions.length?<p>No active sessions.</p>:<ul>{data.sessions.map((session,index)=><li key={index}>Started {date(session.created_at)} · Expires {date(session.expires_at)}</li>)}</ul>}
  </section><section className="panel sa-control-panel"><h2>Recent activity and security events</h2>
    {!data.activity.length?<p>No recorded activity.</p>:<ul>{data.activity.map(item=><li key={item.id}>{date(item.created_at)} · {item.action.replaceAll("_"," ").toLowerCase()}{item.actor&&" · "+item.actor}{item.reason&&" · "+item.reason}</li>)}</ul>}
  </section>
  {action&&<Overlay kind="modal" label={labels[action]} busy={busy} editable={false} onClose={()=>setAction("")}>
    <form className="panel sa-control-form sa-control-confirm" onSubmit={submit}>
      <h2>{labels[action]}</h2>
      <p>{account.full_name} · {account.foundation_id}</p>
      {action==="reset-password"&&<>
        <label>New password<input type="password" name="new_password" autoComplete="new-password" minLength={12} maxLength={72} required/></label>
        <label>Confirm new password<input type="password" name="confirm_password" autoComplete="new-password" minLength={12} maxLength={72} required/></label>
        <p>This resets the credential and revokes all active Sub-Admin sessions.</p></>}
      <label>Audit reason<textarea name="reason" required maxLength={500}/></label>
      <Notice error={warning}/>
      <div className="m05-actions"><button className="primary" disabled={busy}>Confirm action</button>
        <button type="button" className="secondary" disabled={busy} onClick={()=>setAction("")}>Cancel</button></div>
    </form>
  </Overlay>}</div>;
}
export default function SubAdminManagement({token,section}:{token:string;section:string}){
  if(section==="Permission Control")return <PermissionControl token={token}/>;
  if(section==="Sub-Admin Permission History")return <History token={token}/>;
  if(section==="Activity & Security")return <Security token={token}/>;
  return <Profile token={token}/>;
}
