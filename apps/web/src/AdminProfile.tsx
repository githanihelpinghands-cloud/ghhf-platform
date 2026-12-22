import MemberDisposition from "./MemberDisposition";
import {useEffect,useState} from "react";
import {Link,useNavigate,useParams} from "react-router-dom";
import {exportFinanceRows} from "./financeReporting";
import {printReport} from "./printReport";
import MemberVerificationWorkspace from "./MemberVerificationWorkspace";

const base=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/admin/profiles/";
type Row=Record<string,any>;
const sections={members:"Members","sub-agents":"Sub-Agents",network:"Network hierarchy",collections:"Collections",
  fund:"Agent Fund",kyc:"KYC",activity:"Activity History"} as const;
type Section=keyof typeof sections;
export function ProfileLink({id,children,className}:{id?:string|null;children:React.ReactNode;className?:string}){
  return id?<Link className={className} to={"/admin/profile/"+encodeURIComponent(id)}>{children||id}</Link>:<>{children||"Unavailable"}</>;
}
export function ProfileThumbnail({id,token,name,available}:{id:string;token:string;name:string;available:boolean}){
  const [photo,setPhoto]=useState("");
  useEffect(()=>{
    setPhoto("");
    if(!available)return;
    const controller=new AbortController();
    let url="";
    void fetch(base+id+"/photo",{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(async response=>{
        if(!response.ok)return;
        const blob=await response.blob();
        if(!controller.signal.aborted){url=URL.createObjectURL(blob);setPhoto(url);}
      }).catch(()=>{});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[id,token,available]);
  return photo?<ProfileLink id={id}><img className="profile-thumbnail" src={photo} alt={"View profile for "+name}/></ProfileLink>:
    <span className="muted">{available?"Photo unavailable":"No verified photo"}</span>;
}

function label(key:string){return key.replaceAll("_"," ").replace(/^./,letter=>letter.toUpperCase());}
function value(key:string,item:unknown){
  if(item==null||item==="")return "Unavailable";
  if(typeof item==="boolean")return item?"Active":"Inactive";
  if(key.endsWith("_at"))return new Date(String(item)).toLocaleString();
  return String(item);
}

export default function AdminProfile({token}:{token:string}){
  const {id}=useParams();
  const navigate=useNavigate();
  const [dispositionOpen,setDispositionOpen]=useState(false);
  const [profile,setProfile]=useState<Row|null>(null);
  const [photo,setPhoto]=useState("");
  const [section,setSection]=useState<Section>("network");
  const [fundView,setFundView]=useState("custody");
  const [rows,setRows]=useState<Row[]>([]);
  const [total,setTotal]=useState(0);
  const [page,setPage]=useState(1);
  const [query,setQuery]=useState("");
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [workspaceMember,setWorkspaceMember]=useState<string>();
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let preview="";
    setProfile(null);setPhoto("");setPage(1);setQuery("");setStatus("");setError("");
    void (async()=>{
      const options={headers:{Authorization:"Bearer "+token},signal:controller.signal};
      const response=await fetch(base+id,options);
      if(!response.ok)throw new Error("Profile unavailable");
      const data=await response.json();
      if(controller.signal.aborted)return;
      setProfile(data);
      setSection(["AGENT","SUB_AGENT"].includes(data.role_code)?"members":data.role_code==="MEMBER"?"collections":"activity");
      if(data.photo_available){
        const image=await fetch(base+id+"/photo",options);
        if(image.ok){
          const blob=await image.blob();
          if(!controller.signal.aborted){preview=URL.createObjectURL(blob);setPhoto(preview);}
        }
      }
    })().catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
    return ()=>{controller.abort();if(preview)URL.revokeObjectURL(preview);};
  },[id,token,revision]);
  useEffect(()=>{
    const controller=new AbortController();
    setRows([]);setTotal(0);
    const params=new URLSearchParams({page:String(page),q:query,status});
    void fetch(base+id+"/"+(section==="fund"?fundView:section)+"?"+params,{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(async response=>{if(!response.ok)throw new Error("Profile history unavailable");return response.json();})
      .then(data=>{if(!controller.signal.aborted){setRows(data.rows);setTotal(data.total);}})
      .catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
    return ()=>controller.abort();
  },[id,section,fundView,page,query,status,token,revision]);
  const keys=rows[0]?Object.keys(rows[0]):[];
  const agent=["AGENT","SUB_AGENT"].includes(profile?.role_code);
  const network=["members","sub-agents","network"].includes(section);
  const fields=["id","phone","email","address","created_at","active","kyc_status",
    ...(agent?["agent_number","agent_level","area"]:profile?.role_code==="MEMBER"?["membership_number"]:
      profile?.role_code==="EMPLOYEE"?["employee_number","designation"]:[])];
  return <section className="panel">
    <header className="panel-header"><div><h2>{profile?.full_name||"User profile"}</h2><p>{profile?.role_code}</p></div>
      <div className="m05-actions">
        {profile?.role_code==="MEMBER"&&profile.kyc_status&&<button type="button" className="m05-verification-button" onClick={()=>setWorkspaceMember(profile.id)}>{profile.kyc_status==="VERIFIED"?"View Verification":"Verify Member"}</button>}
      {profile?.role_code==="MEMBER"&&profile.kyc_status&&<button type="button" className="m05-delete-button" onClick={()=>setDispositionOpen(true)}>Delete Member</button>}
      <Link className="secondary" to={agent?"/admin/agent-management":profile?.role_code==="EMPLOYEE"?"/admin/employee-list":"/admin/members"}>Open directory</Link>
      </div>
    </header>
    {error&&<p role="alert">{error}</p>}
    {profile&&<>
      <div className="broadcast-tools">
        {photo?<img src={photo} alt={profile.full_name+" verified photograph"} style={{width:128,height:128,objectFit:"cover"}}/>:
          <p>No verified profile photograph on record.</p>}
        <dl className="admin-profile-details">{fields.map(key=>
          <div key={key}><dt>{label(key)}</dt><dd>{value(key,profile[key])}</dd></div>
        )}{(agent||profile.role_code==="MEMBER")&&<div><dt>{profile.role_code==="MEMBER"?"Registered through":"Parent agent"}</dt><dd>
          <ProfileLink id={profile.parent_id}>{profile.parent_name}</ProfileLink> {profile.parent_phone}
        </dd></div>}</dl>
      </div>
      <nav aria-label="Profile sections" className="admin-profile-tabs">{Object.entries(sections).filter(([key])=>agent||["collections","kyc","activity"].includes(key)).map(([key,name])=>
        <button type="button" className={key===section?"primary":"secondary"} key={key}
          aria-pressed={key===section} onClick={()=>{setSection(key as Section);setStatus("");setPage(1);setError("");}}>{name}</button>)}</nav>
      {section==="fund"&&<div className="broadcast-tools">
        <p>Agent Fund balance {profile.fund_balance} · Outstanding custody {profile.outstanding_custody}</p>
        <label>Fund history <select value={fundView} onChange={event=>{setFundView(event.target.value);setPage(1);}}>
          <option value="custody">Cash custody</option><option value="deposits">Deposits</option>
          <option value="reconciliation">Reconciliation</option><option value="withdrawals">Withdrawals</option>
        </select></label>
      </div>}
      {section==="collections"&&<ul aria-label="Collection totals">{(profile.collection_totals||[]).map((item:Row)=>
        <li key={item.status+item.currency}>{item.status} · {item.records} records · {item.currency} {item.amount}</li>)}</ul>}
      <div className="broadcast-tools">
        <label>Search <input value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
        {(section==="collections"||section==="network"||section==="members")&&<label>Filter <select value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}>
          <option value="">All</option>{(section==="collections"?["PENDING","VERIFIED","APPROVED","REJECTED"]:["Direct member","Sub-agent","Member through sub-agent"]).map(option=>
            <option key={option}>{option}</option>)}
        </select></label>}
        <button type="button" className="secondary" disabled={!rows.length} onClick={()=>exportFinanceRows("profile-"+section,rows)}>Export page</button>
        <button type="button" className="secondary" disabled={!rows.length} onClick={()=>printReport(profile.full_name+" "+sections[section],rows)}>Print page</button>
      </div>
      <div className="table-scroll"><table><thead><tr>{keys.map(key=><th key={key}>{label(key)}</th>)}{network&&<th>Actions</th>}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>{keys.map(key=><td key={key}>{
          network&&key==="full_name"?<ProfileLink id={row.id}>{row.full_name}</ProfileLink>:
          key==="registered_via"?<ProfileLink id={row[key]}>{row[key]}</ProfileLink>:
          key==="payer_name"?<ProfileLink id={row.payer_id}>{row[key]}</ProfileLink>:value(key,row[key])
        }</td>)}{network&&<td><ProfileLink className="secondary" id={row.id}>View Profile</ProfileLink></td>}</tr>)}</tbody></table></div>
      {!rows.length&&<p>No records in this view.</p>}
      <div className="broadcast-pagination"><button className="secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page} · {total} records</span>
        <button className="secondary" disabled={page*20>=total} onClick={()=>setPage(page+1)}>Next</button></div>
    </>}
    {dispositionOpen&&id&&<MemberDisposition memberId={id} token={token} close={()=>setDispositionOpen(false)} onChanged={()=>navigate("/admin/members")}/>}
    {workspaceMember&&workspaceMember===id&&<MemberVerificationWorkspace key={workspaceMember} memberId={workspaceMember} token={token}
      close={()=>setWorkspaceMember(undefined)} onChanged={()=>setRevision(value=>value+1)}/>}
  </section>;
}
