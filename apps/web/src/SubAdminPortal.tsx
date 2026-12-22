import React,{lazy,Suspense,useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {ArrowRight,Bell,Eye,EyeOff,LogOut,Menu,Moon,ShieldCheck,Sun,X} from "lucide-react";
import {NavLink,Navigate,Route,Routes,useLocation,useNavigate} from "react-router-dom";
import FoundationLogo from "./FoundationLogo";
import {Overlay} from "./Overlay";
import "./SubAdminPortal.css";

const Neural=lazy(()=>import("./SubAdminNeuralAnimation").catch(()=>({default:()=> <div className="sa-neural-fallback"><strong>Neural Genesis</strong></div>})));
const Identity=lazy(()=>import("./IdentityCards").then(module=>({default:module.IdentityCardWorkspace})));
const Benefits=lazy(()=>import("./BenefitWorkspace"));
const Claims=lazy(()=>import("./DeathClaimWorkspace"));
const Donation=lazy(()=>import("./Master17Broadcast").then(module=>({default:module.Master17Broadcast})));
const CampaignDetails=lazy(()=>import("./Master17Broadcast").then(module=>({default:module.DonationCampaignDetails})));
const Announcements=lazy(()=>import("./Master17Broadcast").then(module=>({default:module.DonationCampaignPopup})));
const NotificationCenter=lazy(()=>import("./NotificationCenter"));

const service=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api";
const sessionKey="ghhf_subadmin_session";
const tokenKey="ghhf_subadmin_token";
const home="/sub-admin/dashboard";
const login="/sub-admin/login";
class RequestFailure extends Error{constructor(message:string,readonly status:number){super(message);}}
export async function subAdminRequest<T=any>(path:string,token:string,options:RequestInit={}):Promise<T>{
  const response=await fetch(service+path,{...options,headers:{...(options.body?{"Content-Type":"application/json"}:{}),
    ...(token?{Authorization:"Bearer "+token}:{}),...options.headers}});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new RequestFailure(body.message||"Request failed.",response.status);
  return body;
}
const post=(body:object):RequestInit=>({method:"POST",body:JSON.stringify(body)});
type Session={token:string;user:{id:string;full_name:string;role_code:string}};
type Profile={id:string;full_name:string;email:string;role_code:string;foundation_id:string;created_at:string;
  active:boolean;date_of_birth:string|null;residential_address:string|null;designation:string|null};
type Change={permission_code:string;action:string;created_at:string};
type Grant={permission_code:string;granted_at:string;description:string};
type Snapshot={profile:Profile;permissions:Grant[];history:Change[];activity:{action:string;created_at:string}[]};
const date=(value:string)=>new Date(value).toLocaleDateString("en-IN");
const groups=[
  {title:"Overview",pages:[["dashboard","Neural Overview"]]},
  {title:"My profile",pages:[["profile","Personal Profile"],["identity-card","Foundation ID Card"],["security","Account Security"]]},
  {title:"My permissions",pages:[["permissions","Granted Permissions"],["permission-history","Permission History"]]},
  {title:"Agent and area management",pages:[["agents","Agent Directory","directory.agents.read"],["levels","Agent Levels","directory.levels.read"],["areas","Area Directory","directory.areas.read"]]},
  {title:"Employee management",pages:[["employees","Employee Directory","directory.employees.read"],["designations","Employee Designations","directory.designations.read"]]},
  {title:"Donation and fundraising",pages:[["raise-donation-request","Raise Donation Request"],["donation-requests","My Donation Requests"],["campaigns","Active Campaigns"],["campaign-details","Campaign Details"]]},
  {title:"Yojana and claims",pages:[["yojana","My Yojana Applications"],["his","HIS Claim"],["death-claim","Death Claim"]]},
  {title:"Support",pages:[["complaints","My Complaints"]]},
  {title:"Activity",pages:[["activity","My Activity"]]},
] as const;
const directoryColumns:Record<string,[string,string][]>={
  agents:[["full_name","Name"],["agent_number","Agent number"],["role_code","Role"],["area_name","Area"],["level_name","Level"]],
  levels:[["name","Level"],["code","Code"],["assigned_agents","Assigned agents"]],
  areas:[["name","Area"],["code","Code"],["area_type","Type"],["parent_name","Parent area"]],
  employees:[["full_name","Name"],["employee_number","Employee ID"],["designation","Designation"],["department","Department"]],
  designations:[["name","Designation"],["assigned_employees","Assigned staff"]],
};

function ThemeButton({dark,toggle}:{dark:boolean;toggle:()=>void}){
  return <button className="sa-quiet" type="button" onClick={toggle}>{dark?<Sun size={17}/>:<Moon size={17}/>}
    {dark?"Light mode":"Dark mode"}</button>;
}
function NeuralView({dark,compact=false}:{dark:boolean;compact?:boolean}){
  return <Suspense fallback={<div className="sa-neural-fallback" aria-label="Neural Genesis"/>}><Neural dark={dark} compact={compact}/></Suspense>;
}
function Login({dark,toggle,onLogin}:{dark:boolean;toggle:()=>void;onLogin:(session:Session)=>void}){
  const [show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const submitting=useRef(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(submitting.current)return;
    const data=new FormData(event.currentTarget);
    submitting.current=true;setBusy(true);setError("");
    try{
      const session=await subAdminRequest<Session>("/sub-admin/login","",post({email:String(data.get("email")??"").trim(),password:data.get("password")}));
      if(session.user.role_code!=="SUB_ADMIN")throw new Error("Sub-Admin access required.");
      onLogin(session);
    }catch(reason){setError((reason as Error).message);}
    finally{submitting.current=false;setBusy(false);}
  }
  return <main className="sa-login">
    <section className="sa-login-visual">
      <header><FoundationLogo size={88}/><div><h1>Githanii Helping Hands Foundation</h1><p>Neural Genesis OS</p></div></header>
      <NeuralView dark={dark}/>
    </section>
    <section className="sa-login-side"><ThemeButton dark={dark} toggle={toggle}/>
      <form className="sa-form" onSubmit={submit} aria-busy={busy}>
        <p className="sa-label"><ShieldCheck size={16}/> Sub-Administration Portal</p>
        <h2>Welcome back.</h2><p>Sign in to your authorized Foundation workspace.</p>
        <label>Email address<input name="email" type="email" autoComplete="username" required/></label>
        <label htmlFor="sa-password">Password</label>
        <div className="sa-password"><input id="sa-password" name="password" type={show?"text":"password"} autoComplete="current-password" required/>
          <button type="button" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
        </div>
        {error&&<p className="sa-error" role="alert">{error}</p>}
        <button type="submit" className="sa-primary" disabled={busy}>{busy?"Signing in…":<>Secure Sign In <ArrowRight size={18}/></>}</button>
        <p className="sa-login-note">Authorized administrative access only.</p>
      </form>
      <footer>Developed by <strong>NEXSTACK</strong></footer>
    </section>
  </main>;
}

function Directory({page,token,onDenied}:{page:string;token:string;onDenied:()=>void}){
  const [rows,setRows]=useState<Record<string,unknown>[]>();
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    subAdminRequest<{rows:Record<string,unknown>[]}>("/admin/master0607/"+page,token,{signal:controller.signal})
      .then(result=>setRows(result.rows)).catch(reason=>{
        if(controller.signal.aborted)return;
        if([401,403].includes(reason.status))onDenied();
        setError(reason.message);
      });
    return ()=>controller.abort();
  },[page,token,onDenied]);
  const columns=directoryColumns[page];
  return <section className="sa-card">
    {error?<p role="alert">{error}</p>:!rows?<p role="status">Loading directory…</p>:rows.length===0?<p>No directory records are available.</p>:
      <div className="table-scroll"><table><thead><tr>{columns.map(([key,name])=><th scope="col" key={key}>{name}</th>)}</tr></thead>
        <tbody>{rows.map((item,index)=><tr key={String(item.id??index)}>{columns.map(([key])=><td key={key}>{String(item[key]??"—")}</td>)}</tr>)}</tbody></table></div>}
  </section>;
}
function ProfileCard({profile}:{profile:Profile}){
  return <section className="sa-card"><h2>{profile.full_name}</h2>
    <dl className="sa-details"><dt>Foundation ID</dt><dd>{profile.foundation_id}</dd><dt>Role</dt><dd>Sub-Admin</dd>
    <dt>Reporting authority</dt><dd>ADMIN</dd><dt>Account status</dt><dd>{profile.active?"Active":"Inactive"}</dd>
    <dt>Email address</dt><dd>{profile.email}</dd><dt>Joined</dt><dd>{date(profile.created_at)}</dd>
    <dt>Date of birth</dt><dd>{profile.date_of_birth??"Not recorded"}</dd>
    <dt>Residential address</dt><dd>{profile.residential_address??"Not recorded"}</dd>
    <dt>Designation</dt><dd>{profile.designation??"Not assigned"}</dd></dl>
  </section>;
}
function Security({token,signOut}:{token:string;signOut:()=>void}){
  const [message,setMessage]=useState("");
  const [sessions,setSessions]=useState<{id:string;created_at:string;expires_at:string;current_session:boolean}[]>([]);
  const refresh=useCallback(()=>subAdminRequest("/sub-admin/sessions",token).then(data=>setSessions(data.rows)).catch(error=>setMessage(error.message)),[token]);
  useEffect(()=>{void refresh();},[refresh]);
  async function change(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget,data=new FormData(form);
    try{
      await subAdminRequest("/auth/change-password",token,post(Object.fromEntries(data)));
      form.reset();setMessage("Password changed.");void refresh();
    }catch(error){setMessage((error as Error).message);}
  }
  return <div className="sa-stack"><form className="sa-card sa-form" onSubmit={change}>
    <h2>Change password</h2><label>Current password<input type="password" name="current_password" autoComplete="current-password" required/></label>
    <label>New password<input type="password" name="new_password" autoComplete="new-password" minLength={12} required/></label>
    <button className="sa-primary">Change password</button>
  </form><section className="sa-card"><h2>Active sessions</h2>
    <ul>{sessions.map(session=><li key={session.id}>{date(session.created_at)} · expires {date(session.expires_at)} {session.current_session?"· Current session ":" "}
      <button className="sa-quiet" type="button" onClick={async()=>{
        try{await subAdminRequest("/sub-admin/sessions/"+session.id+"/revoke",token,post({}));if(session.current_session)signOut();else void refresh();}
        catch(error){setMessage((error as Error).message);}
      }}>Revoke session</button></li>)}</ul></section>{message&&<p role="status">{message}</p>}</div>;
}

function Complaints({token}:{token:string}){
  const path="/workspaces/self/sub-admin/complaints";
  const [rows,setRows]=useState<{id:string;title:string;status:string;resolution:string|null}[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    try{const data=await subAdminRequest(path,token);setRows(data.rows);}
    catch(reason){setError((reason as Error).message);}
  },[token]);
  useEffect(()=>{void load();},[load]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    setBusy(true);setError("");
    try{
      await subAdminRequest(path,token,post(Object.fromEntries(new FormData(form))));
      form.reset();await load();
    }catch(reason){setError((reason as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="sa-stack"><form className="sa-card sa-form" onSubmit={submit}>
    <h2>Submit a complaint</h2>
    <label>Subject<input name="subject" required maxLength={200}/></label>
    <label>Category<select name="category"><option value="SERVICE">Service</option><option value="FINANCE">Finance</option><option value="EVENT">Event</option><option value="OTHER">Other</option></select></label>
    <label>Details<textarea name="description" required maxLength={3000}/></label>
    <button className="sa-primary" disabled={busy}>Submit complaint</button>
    {error&&<p className="sa-error" role="alert">{error}</p>}
  </form><section className="sa-card"><h2>My complaint status</h2>
    {!rows.length?<p>No complaints submitted.</p>:<ul>{rows.map(row=><li key={row.id}><strong>{row.title}</strong> · {row.status}{row.resolution&&<p>{row.resolution}</p>}</li>)}</ul>}
  </section></div>;
}
function Dashboard({session,dark,toggle,signOut}:{session:Session;dark:boolean;toggle:()=>void;signOut:()=>void}){
  const {token}=session;
  const location=useLocation();
  const navigate=useNavigate();
  const page=location.pathname.split("/")[2]??"dashboard";
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [error,setError]=useState("");
  const [drawer,setDrawer]=useState(false),[notifications,setNotifications]=useState(false);
  const [expanded,setExpanded]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("ghhf_subadmin_groups")??'["My profile"]');}catch{return ["My profile"];}});
  const currentGroup=groups.find(group=>group.pages.some(([key])=>key===page))?.title;
  const refresh=useCallback(async()=>{
    try{setSnapshot(await subAdminRequest<Snapshot>("/sub-admin/me",token));setError("");}
    catch(reason){const issue=reason as RequestFailure;if(issue.status===401){signOut();return;}setError(issue.message);}
  },[token,signOut]);
  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(refresh,5000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[refresh]);
  useEffect(()=>{setDrawer(false);if(currentGroup)setExpanded(prev=>prev.includes(currentGroup)?prev:[...prev,currentGroup]);},[page,currentGroup]);
  useEffect(()=>{try{localStorage.setItem("ghhf_subadmin_groups",JSON.stringify(expanded));}catch{}},[expanded]);
  const denied=useCallback(()=>{void refresh();navigate(home,{replace:true,state:{denied:true}});},[refresh,navigate]);
  const visible=groups.map(group=>({...group,pages:group.pages.filter(([, ,permission])=>!permission||snapshot?.permissions.some(item=>item.permission_code===permission))})).filter(group=>group.pages.length);
  const item=visible.flatMap(group=>group.pages).find(([key])=>key===page);
  useEffect(()=>{
    if(snapshot&&!item)navigate(home,{replace:true,state:{denied:true}});
  },[snapshot,item,navigate]);
  const directories=visible.flatMap(group=>group.pages).filter(([, ,permission])=>permission);
  function sidebar(mobile:boolean){
    return <aside className="sa-sidebar">
      <header><FoundationLogo size={46}/><div><strong>Githanii Helping Hands Foundation</strong><span>Sub-Administration</span></div>
        {mobile&&<button className="sa-quiet" aria-label="Close navigation" type="button" onClick={()=>setDrawer(false)}><X size={18}/></button>}</header>
      <nav aria-label="Sub-Admin navigation">
        {visible.map(group=><div className="sa-group" key={group.title}>
          <button type="button" aria-expanded={expanded.includes(group.title)||group.title==="Overview"} onClick={()=>setExpanded(prev=>prev.includes(group.title)?prev.filter(name=>name!==group.title):[...prev,group.title])}>{group.title}</button>
          {(expanded.includes(group.title)||group.title==="Overview")&&group.pages.filter(([key])=>key!=="campaign-details").map(([key,label])=><NavLink key={key} to={"/sub-admin/"+key} end onClick={()=>setDrawer(false)}>{label}</NavLink>)}
        </div>)}
      </nav>
      <button type="button" className="sa-quiet" onClick={signOut}><LogOut size={17}/> Sign out</button>
    </aside>;
  }

  return <div className="sa-shell">
    <div className="sa-desktop">{sidebar(false)}</div>
    {drawer&&<Overlay kind="modal" label="Sub-Admin navigation drawer" editable={false} onClose={()=>setDrawer(false)}><div className="sa-drawer" data-neural-theme={dark?"dark":"light"}>{sidebar(true)}</div></Overlay>}
    <header className="sa-topbar">
      <button className="sa-quiet sa-menu" type="button" aria-label="Open navigation" aria-expanded={drawer} onClick={()=>setDrawer(true)}><Menu size={19}/></button>
      <div className="sa-breadcrumb">Sub-Administration <span aria-hidden="true">/</span> {item?.[1]??"Overview"}</div>
      <div className="sa-tools"><ThemeButton dark={dark} toggle={toggle}/>
        <button className="sa-quiet" type="button" aria-label="Notifications" onClick={()=>setNotifications(!notifications)}><Bell size={18}/></button>
        <NavLink to="/sub-admin/security" className="sa-quiet" aria-label="Account security">Account</NavLink></div>
    </header>
    <main className="sa-workspace">
      {notifications&&<Suspense fallback={null}><NotificationCenter token={token} userId={session.user.id} close={()=>setNotifications(false)}/></Suspense>}
      <Suspense fallback={null}><Announcements token={token} userId={session.user.id} role="SUB_ADMIN" detailsBase="/sub-admin/campaign-details"/></Suspense>
      {error&&<p className="sa-error" role="alert">{error}</p>}
      {location.state?.denied&&<p className="sa-card" role="status">That workspace is unavailable for your current permissions.</p>}
      {!snapshot?error?<button type="button" className="sa-quiet" onClick={()=>void refresh()}>Retry workspace</button>:<p role="status">Loading your workspace…</p>:item&&<Suspense fallback={<p role="status">Loading workspace…</p>}>
        <h1>{item[1]}</h1>
        {page==="dashboard"&&<div className="sa-bento">
          <section className="sa-card sa-hero"><div><h2>Welcome, {snapshot.profile.full_name}.</h2><p>Your authorized Foundation workspace.</p>
            <NavLink className="sa-quiet" to="/sub-admin/permissions">My Permissions <ArrowRight size={15}/></NavLink></div><NeuralView dark={dark} compact/></section>
          <section className="sa-card sa-bento-item"><h2>Access and permissions</h2>
            <p>{snapshot.permissions.length} individual grants · {directories.length} directory workspaces</p>
            {!directories.length&&<p>Operational access is granted by ADMIN. Your personal services are available in the sidebar.</p>}</section>
          <section className="sa-card sa-bento-item"><h2>Foundation identity</h2><p>{snapshot.profile.foundation_id}</p><p>Sub-Admin · Active</p>
            <NavLink to="/sub-admin/profile">View profile</NavLink> · <NavLink to="/sub-admin/identity-card">View ID card</NavLink></section>
          <section className="sa-card sa-bento-item"><h2>Action centre</h2>
            {directories.map(([key,label])=><p key={key}><NavLink to={"/sub-admin/"+key}>{label}</NavLink></p>)}
            <button type="button" className="sa-quiet" onClick={()=>setNotifications(true)}>Open notifications</button></section>
        </div>}
        {page==="profile"&&<ProfileCard profile={snapshot.profile}/>}
        {page==="complaints"&&<Complaints token={token}/>}
        {page==="identity-card"&&<Identity token={token}/>}
        {page==="security"&&<Security token={token} signOut={signOut}/>}
        {page==="permissions"&&<section className="sa-card"><h2>Individual grants</h2>{!snapshot.permissions.length?<p>No operational permissions granted.</p>:<ul>{snapshot.permissions.map(grant=><li key={grant.permission_code}><strong>{grant.description??grant.permission_code}</strong> · {grant.permission_code} · {date(grant.granted_at)}</li>)}</ul>}</section>}
        {page==="permission-history"&&<section className="sa-card"><h2>Permission changes</h2>{!snapshot.history.length?<p>No permission changes recorded.</p>:<ul>{snapshot.history.map((change,index)=><li key={index}>{date(change.created_at)} · {change.action} · {change.permission_code}</li>)}</ul>}</section>}
        {page==="activity"&&<section className="sa-card"><h2>Account activity</h2>{!snapshot.activity.length?<p>No recorded activity.</p>:<ul>{snapshot.activity.map((entry,index)=><li key={index}>{date(entry.created_at)} · {entry.action.replaceAll("_"," ").toLowerCase()}</li>)}</ul>}</section>}
        {item[2]&&<Directory key={page} page={page} token={token} onDenied={denied}/>}
        {["raise-donation-request","donation-requests","campaigns"].includes(page)&&<Donation key={page} token={token} role="SUB_ADMIN" name={page==="raise-donation-request"?"Raise Donation Request":page==="donation-requests"?"My Donation Requests":"Active Donation Campaigns"}/>}
        {page==="yojana"&&<Benefits token={token} his={false} pageName="My Applications" roleCode="SUB_ADMIN"/>}
        {page==="his"&&<Benefits token={token} his pageName="HIS Claim" roleCode="SUB_ADMIN"/>}
        {page==="death-claim"&&<Claims token={token}/>}
      </Suspense>}
      {page==="campaign-details"&&<Suspense fallback={<p>Loading campaign…</p>}><Routes><Route path="/sub-admin/campaign-details/:id" element={<CampaignDetails token={token} backTo="/sub-admin/campaigns"/>}/></Routes></Suspense>}
    </main>
  </div>;
}

export default function SubAdminPortal(){
  const location=useLocation(),navigate=useNavigate();
  const [dark,setDark]=useState(()=>{try{return localStorage.getItem("ghhf_subadmin_theme")==="dark";}catch{return false;}});
  const [session,setSession]=useState<Session|null>(()=>{
    try{const data=JSON.parse(localStorage.getItem(sessionKey)??"null");
      return data?.user.role_code==="SUB_ADMIN"&&data.token===localStorage.getItem(tokenKey)?data:null;}
    catch{return null;}
  });
  const toggle=()=>{setDark(!dark);try{localStorage.setItem("ghhf_subadmin_theme",dark?"light":"dark");}catch{}};
  const signOut=useCallback(()=>{
    if(session)void subAdminRequest("/auth/logout",session.token,post({})).catch(()=>{});
    try{localStorage.removeItem(sessionKey);localStorage.removeItem(tokenKey);}catch{}
    setSession(null);navigate(login,{replace:true});
  },[navigate,session]);
  function onLogin(next:Session){
    try{localStorage.setItem(sessionKey,JSON.stringify(next));localStorage.setItem(tokenKey,next.token);}catch{}
    setSession(next);navigate(home,{replace:true});
  }
  return <div className="sa-root" data-neural-theme={dark?"dark":"light"}>
    {location.pathname===login?(session?<Navigate to={home} replace/>:<Login dark={dark} toggle={toggle} onLogin={onLogin}/>):
      session?<Dashboard session={session} dark={dark} toggle={toggle} signOut={signOut}/>:<Navigate to={login} replace/>}
  </div>;
}
