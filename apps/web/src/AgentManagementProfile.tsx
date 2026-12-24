import {useCallback,useEffect,useMemo,useState} from "react";
import {Link,useParams} from "react-router-dom";

const base=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/admin/profiles/";
type Row=Record<string,any>;
type SectionResult={rows:Row[];total:number};
const sections=[
  {key:"overview",title:"Overview"},
  {key:"sub-agents",title:"Sub-agents"},
  {key:"members",title:"Members"},
  {key:"collections",title:"Collections"},
  {key:"donations-made",title:"Donations made"},
  {key:"donations-recorded",title:"Donations recorded"},
  {key:"incentives",title:"Incentives"},
  {key:"custody",title:"Custody"},
  {key:"deposits",title:"Deposits"},
  {key:"reconciliation",title:"Reconciliation"},
  {key:"withdrawals",title:"Withdrawals"},
  {key:"kyc",title:"KYC documents"},
  {key:"activity",title:"Activity"}
] as const;
type SectionKey=typeof sections[number]["key"];
const columns:Partial<Record<SectionKey,string[]>>={
  "sub-agents":["full_name","role_code","relationship","depth","active","created_at"],
  members:["full_name","role_code","relationship","depth","active","created_at"],
  collections:["reference","payer_name","amount","status","payment_method","created_at"],
  "donations-made":["reference","amount","currency","purpose","status","payment_method","created_at"],
  "donations-recorded":["reference","donor_name","amount","currency","purpose","status","payment_method","created_at"],
  incentives:["entry_type","related_name","amount","currency","status","description","created_at","approved_at"],
  custody:["collection_id","amount","status","confirmed_at","created_at"],
  deposits:["amount","payment_method","reference_number","status","reconciled_at","created_at"],
  reconciliation:["amount","payment_method","reference_number","status","reconciled_at","created_at"],
  withdrawals:["title","amount","status","created_at"],
  kyc:["document_type","original_name","status","reviewed_at","created_at"],
  activity:["action","entity_type","created_at"]
};
function display(key:string,item:unknown){
  if(item===null||item===undefined||item==="")return "—";
  if(typeof item==="boolean")return item?"Active":"Inactive";
  if(key.endsWith("_at")||key.endsWith("_date")){
    const date=new Date(String(item));return Number.isNaN(date.getTime())?String(item):date.toLocaleString("en-IN");
  }
  return String(item);
}
function money(value:unknown){
  const n=Number(value??0);return Number.isFinite(n)?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(n):"—";
}
function DataTable({section,rows,loading}:{section:SectionKey;rows:Row[];loading:boolean}){
  const keys=columns[section]||[];
  if(loading)return <p>Loading records…</p>;
  if(!rows.length)return <p>No records found for this section.</p>;
  return <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
    <thead><tr>{keys.map(key=><th key={key} style={{textAlign:"left",padding:10,borderBottom:"1px solid #d8dee8",whiteSpace:"nowrap"}}>{key.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase())}</th>)}</tr></thead>
    <tbody>{rows.map((row,index)=><tr key={row.id||index}>{keys.map(key=><td key={key} style={{padding:10,borderBottom:"1px solid #e5e9f0",maxWidth:280,overflowWrap:"anywhere"}}>{display(key,row[key])}</td>)}</tr>)}</tbody>
  </table></div>;
}
function Metric({title,value}:{title:string;value:unknown}){
  return <div style={{border:"1px solid #dce2eb",borderRadius:10,padding:14,minWidth:150}}><div style={{fontSize:12,color:"#64748b"}}>{title}</div><strong style={{display:"block",fontSize:19,marginTop:6}}>{value===null||value===undefined?"—":String(value)}</strong></div>;
}

export default function AgentManagementProfile({token}:{token:string}){
  const {id}=useParams();
  const [profile,setProfile]=useState<Row|null>(null);
  const [photo,setPhoto]=useState("");
  const [error,setError]=useState("");
  const [active,setActive]=useState<SectionKey>("overview");
  const [data,setData]=useState<Partial<Record<SectionKey,SectionResult>>>({});
  const [loading,setLoading]=useState(false);
  const [revision,setRevision]=useState(0);
  const [sectionError,setSectionError]=useState("");

  useEffect(()=>{
    const controller=new AbortController();let preview="";
    setProfile(null);setPhoto("");setError("");setData({});setSectionError("");
    void (async()=>{
      const options={headers:{Authorization:"Bearer "+token},signal:controller.signal};
      const response=await fetch(base+id,options);
      if(!response.ok)throw new Error("Agent profile unavailable (HTTP "+response.status+")");
      const result=await response.json();if(controller.signal.aborted)return;setProfile(result);
      if(result.photo_available){const image=await fetch(base+id+"/photo",options);if(image.ok){const blob=await image.blob();if(!controller.signal.aborted){preview=URL.createObjectURL(blob);setPhoto(preview);}}}
    })().catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:"Unable to load agent profile");});
    return ()=>{controller.abort();if(preview)URL.revokeObjectURL(preview);};
  },[id,token,revision]);

const loadSection=useCallback(async(
  section:SectionKey,
  signal:AbortSignal
)=>{
  if(section==="overview"||!id)return;

  setLoading(true);
  setSectionError("");

  try{
    const response=await fetch(
      base+id+"/"+section+"?page=1",
      {
        headers:{Authorization:"Bearer "+token},
        signal
      }
    );

    if(!response.ok){
      throw new Error("Could not load "+section+" (HTTP "+response.status+")");
    }

    const result=await response.json();

    if(!signal.aborted){
      setData(previous=>({...previous,[section]:result}));
    }
  }catch(reason){
    if(!signal.aborted){
      setSectionError(
        reason instanceof Error
          ? reason.message
          : "Unable to load records"
      );
    }
  }finally{
    if(!signal.aborted){
      setLoading(false);
    }
  }
},[id,token]);

useEffect(()=>{
  if(active==="overview"){
    setLoading(false);
    return;
  }

  const controller=new AbortController();

  void loadSection(active,controller.signal);

  return ()=>controller.abort();
},[active,loadSection,revision]);
  const isAgent=profile?.role_code==="AGENT"||profile?.role_code==="SUB_AGENT";
  const current=useMemo(()=>data[active], [data,active]);
  const metrics=[
    ["Lifetime incentives",money(profile?.incentive_lifetime_earnings)],
    ["Pending incentives",money(profile?.incentive_pending_balance)],
    ["Approved balance",money(profile?.incentive_approved_balance)],
    ["Available balance",money(profile?.incentive_available_balance)],
    ["Total withdrawn",money(profile?.incentive_total_withdrawn)],
    ["Fund balance",money(profile?.fund_balance)],
    ["Outstanding custody",money(profile?.outstanding_custody)]
  ];

  return <section className="panel">
    <header className="panel-header"><div><h2>{profile?.full_name||"Agent profile"}</h2><p>{profile?.role_code||"Loading profile"}</p></div>
      <div className="m05-actions"><Link className="secondary" to="/admin/agent-management">Back to Agent Management</Link>
        <button type="button" className="secondary" onClick={()=>setRevision(v=>v+1)}>Refresh</button></div>
    </header>
    {error&&<p role="alert">{error}</p>}
    {profile&&<>
      {!isAgent&&<p role="alert">This profile is not an AGENT or SUB_AGENT account. Agent-specific sections may be empty.</p>}
      <div style={{display:"flex",gap:20,alignItems:"flex-start",flexWrap:"wrap",marginBottom:20}}>
        {photo?<img src={photo} alt={profile.full_name+" verified photograph"} style={{width:116,height:116,objectFit:"cover",borderRadius:10}}/>:<p>No verified profile photograph on record.</p>}
        <dl className="admin-profile-details" style={{flex:1,minWidth:260}}>
          {[["Agent ID",profile.agent_number],["Full name",profile.full_name],["Email",profile.email],["Mobile",profile.phone],["Agent level",profile.agent_level],["Area",profile.area],["Status",profile.active?"Active":"Inactive"],["KYC status",profile.kyc_status],["Joined",display("created_at",profile.created_at)],["Address",profile.address]].map(([label,value])=><div key={String(label)}><dt>{label}</dt><dd>{value===null||value===undefined||value===""?"—":String(value)}</dd></div>)}
          <div><dt>Parent agent</dt><dd>{profile.parent_id?<><Link className="secondary" to={"/admin/profile/"+encodeURIComponent(profile.parent_id)}>{profile.parent_name||profile.parent_id}</Link>{profile.parent_phone?" · "+profile.parent_phone:""}</>:"—"}</dd></div>
        </dl>
      </div>
      <div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"16px 0"}}>{metrics.map(([title,value])=><Metric key={String(title)} title={String(title)} value={value}/>)}</div>
      <nav aria-label="Agent 360 sections" style={{display:"flex",gap:8,flexWrap:"wrap",margin:"20px 0"}}>
        {sections.map(section=><button key={section.key} type="button" className={active===section.key?"primary":"secondary"} aria-pressed={active===section.key} onClick={()=>setActive(section.key)}>{section.title}</button>)}
      </nav>
      {active==="overview"?<div>
        <h3>Collection totals</h3>
        {Array.isArray(profile.collection_totals)&&profile.collection_totals.length?<div style={{display:"flex",gap:10,flexWrap:"wrap"}}>{profile.collection_totals.map((item:Row)=><Metric key={item.status+item.currency} title={item.status+" · "+item.currency+" ("+item.records+")"} value={money(item.amount)}/>)}</div>:<p>No collection totals available.</p>}
        <p style={{color:"#64748b",fontSize:13}}>Financial values are read from existing production records. This profile does not create, approve, adjust or transfer funds.</p>
      </div>:<div>
        <h3>{sections.find(section=>section.key===active)?.title}</h3>
        {sectionError&&<p role="alert">{sectionError}</p>}
        <DataTable section={active} rows={current?.rows||[]} loading={loading}/>
        {current&&<p style={{fontSize:12,color:"#64748b"}}>Showing up to 20 records · Total: {current.total}</p>}
        {active==="donations-made"&&<p style={{fontSize:12,color:"#64748b"}}>Records where this agent is the named donor.</p>}
        {active==="donations-recorded"&&<p style={{fontSize:12,color:"#64748b"}}>Records created by this agent for another donor. This is not a claim that the agent personally donated the amount.</p>}
        {active==="incentives"&&<p style={{fontSize:12,color:"#64748b"}}>Ledger entries are displayed as stored. Wallet balances above are read from the existing incentive wallet.</p>}
      </div>}
    </>}
  </section>;
}
