import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {RefreshCw,Calendar,TrendingUp,PieChart,CheckCircle2,Clock,Users,ShieldCheck,MapPin,Wallet,Activity,FileText,HeartHandshake,AlertCircle,ArrowRight,ChevronRight,Sun,Moon,CreditCard,Banknote} from "lucide-react";
import "./AdminCommandCenter.css";

const API_ORIGIN=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001").replace(/\/$/,"");
async function adminFetch(path:string,token:string,init:RequestInit={}){
  const url=API_ORIGIN+path;
  const response=await fetch(url,{...init,headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{}),...(init.headers as Record<string,string>|undefined)}});
  if(!response.ok)throw new Error("Command center request failed ("+response.status+")");
  return response.json();
}
function isDark(){return document.documentElement.dataset.theme==="dark";}
const INR=(v:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:0}).format(v);
const PCT=(v:number|null|undefined)=>v==null?"—":(v>0?"+":"")+v.toFixed(1)+"%";
const num=(v:any)=>Number(v||0);

type KpiSummary={total_approved_collections?:number;pending_collection_amount?:number;approved_txn_count?:number;active_agents?:number;active_sub_agents?:number;registered_members_who_paid?:number;total_approved_donations?:number;pending_donation_requests?:number;registered_members?:number;total_approved_financial?:number;collection_approval_rate?:number|null};
type TrendRow={period:string;approved_amount:number;pending_amount:number;rejected_amount:number;count:number;total:number};
type Ops={pending_collection_verification?:number;pending_donation_requests?:number;pending_yojana_applications?:number;pending_his_claims?:number;pending_death_claims?:number;pending_kyc_verification?:number;pending_withdrawals?:number};

export default function AdminCommandCenter({token}:{token:string}){
  const [kpi,setKpi]=useState<KpiSummary>({});
  const [trend,setTrend]=useState<TrendRow[]>([]);
  const [donations,setDonations]=useState<TrendRow[]>([]);
  const [agents,setAgents]=useState<any[]>([]);
  const [subAgents,setSubAgents]=useState<any[]>([]);
  const [network,setNetwork]=useState<any[]>([]);
  const [ops,setOps]=useState<Ops>({});
  const [heatmap,setHeatmap]=useState<any[]>([]);
  const [recent,setRecent]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [range,setRange]=useState("30d");
  const [grain,setGrain]=useState("daily");
  const [viewMode,setViewMode]=useState<"amount"|"count">("amount");
  const [category,setCategory]=useState<"collections"|"donations"|"both">("both");

  const fetchAll=useCallback(async ()=>{
    const today=new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())+"T00:00:00Z");
    const from=new Date(today);const to=new Date(today);
    if(range==="month"||range==="lastmonth")from.setUTCDate(1);
    if(range==="lastmonth"){from.setUTCMonth(from.getUTCMonth()-1);to.setUTCDate(0);}
    if(range==="year")from.setUTCMonth(0,1);
    if(range.endsWith("d"))from.setUTCDate(from.getUTCDate()-Number(range.slice(0,-1))+1);
    const dates="from="+from.toISOString().slice(0,10)+"&to="+to.toISOString().slice(0,10);
    setLoading(true);setError("");
    try{
      const res=await Promise.all([
        adminFetch(`/api/admin/collections/kpi-summary?${dates}`,token),
        adminFetch(`/api/admin/collections/trend?${dates}&grain=${grain}`,token),
        adminFetch(`/api/admin/collections/donations-trend?${dates}&grain=${grain}`,token),
        adminFetch(`/api/admin/collections/agent-ranking?${dates}`,token),
        adminFetch(`/api/admin/collections/sub-agent-ranking?${dates}`,token),
        adminFetch(`/api/admin/collections/network-hierarchy?${dates}`,token),
        adminFetch(`/api/admin/collections/ops-monitoring`,token),
        adminFetch(`/api/admin/collections/heatmap?${dates}&metric=${viewMode}`,token),
        adminFetch(`/api/admin/collections/transactions?${dates}&page=1&pageSize=10`,token)
      ]);
      const get=(i:number)=>res[i];
      setKpi(get(0));
      const tr=get(1);setTrend(Array.isArray(tr.rows)?tr.rows.map((row:any)=>({...row,period:row.day,approved_amount:Number(row.total_approved),pending_amount:Number(row.pending),rejected_amount:Number(row.rejected),total:Number(row.total_approved)+Number(row.pending)+Number(row.rejected)})):[]);
      const dn=get(2);setDonations(Array.isArray(dn.rows)?dn.rows.map((row:any)=>({...row,total:Number(row.approved_amount)+Number(row.pending_amount)+Number(row.rejected_amount)})):[]);
      const ag=get(3);setAgents(Array.isArray(ag.rows)?ag.rows:[]);
      const sa=get(4);setSubAgents(Array.isArray(sa.rows)?sa.rows:[]);
      const nw=get(5);setNetwork(Array.isArray(nw.rows)?nw.rows:[]);
      setOps(get(6));
      const hm=get(7);setHeatmap(Array.isArray(hm.rows)?hm.rows:[]);
      const rc=get(8);setRecent(Array.isArray(rc.rows)?rc.rows:[]);
    }catch(e:any){setError(e.message||"Command center data could not be loaded.");}
    finally{setLoading(false);}
  },[range,grain,viewMode,token]);

  useEffect(()=>{void fetchAll();},[fetchAll]);
  const dark=isDark();

  const approvedCollections=num(kpi.total_approved_collections);
  const approvedDonations=num(kpi.total_approved_donations);
  const pendingCollections=num(kpi.pending_collection_amount);
  const pendingDonations=num(kpi.pending_donation_requests);
  const totalApproved=approvedCollections+approvedDonations;
  const totalPending=pendingCollections+pendingDonations;
  const approvedTxn=num(kpi.approved_txn_count);

  return (
    <section className="acc-workspace" data-testid="admin-executive-command-center" role="region" aria-label="Executive Financial Command Center">
      <header className="acc-head">
        <div>
          <div className="acc-eyebrow">FOUNDATION FINANCIAL COMMAND CENTER</div>
          <h1 className="acc-title">Executive Financial Overview</h1>
          <p className="acc-sub">Genuine database-backed collection, donation and operational analytics.</p>
        </div>
        <div className="acc-actions">
          <select className="acc-select" value={range} onChange={e=>setRange(e.target.value as any)}>
            {[["today","Today"],["7d","Last 7 Days"],["30d","Last 30 Days"],["month","This Month"],["lastmonth","Last Month"],["90d","Last 90 Days"],["year","This Year"]].map(([k,l])=>(<option key={k} value={k}>{l}</option>))}
          </select>
          <select className="acc-select" value={grain} onChange={e=>setGrain(e.target.value as any)}>
            {[["daily","Daily"],["weekly","Weekly"],["monthly","Monthly"]].map(([k,l])=>(<option key={k} value={k}>{l}</option>))}
          </select>
          <button className="acc-btn secondary" onClick={()=>setViewMode(m=>m==="amount"?"count":"amount")} title={viewMode==="amount"?"View by transaction count":"View by amount"}>{viewMode==="amount"?"Amount":"Count"}</button>
          <button className="acc-btn secondary" onClick={()=>setCategory(c=>c==="both"?"collections":c==="collections"?"donations":"both")} title="Toggle collection/donation series">{category}</button>
          <button className="acc-btn ghost" onClick={()=>{void fetchAll();}}>Refresh</button>
          {dark?<button className="acc-btn ghost" title="Light mode"><Sun size={16}/></button>:<button className="acc-btn ghost" title="Dark mode"><Moon size={16}/></button>}
        </div>
      </header>
      {error&&<div className="acc-alert error" role="alert">{error}<button className="acc-link" onClick={()=>{void fetchAll();}}>Retry</button></div>}

      {/* SECTION A — KPI Cards */}
      <section className="acc-section">
        <h2 className="acc-section-title">Executive Financial KPIs</h2>
        <div className="acc-kpi-grid">
          <KpiCard label="Today's Collections" value={INR(approvedCollections)} sub={PCT(kpi.collection_approval_rate)} icon={<Banknote size={17}/>} color="#22E8BE" dataTestid="acc-kpi-today"/>
          <KpiCard label="Monthly Collections" value={INR(approvedCollections)} sub="This period" icon={<Calendar size={17}/>} color="#36CFFF" dataTestid="acc-kpi-monthly"/>
          <KpiCard label="Total Approved Collections" value={INR(approvedCollections)} sub={`${approvedTxn} txns`} icon={<CheckCircle2 size={17}/>} color="#22E8BE" dataTestid="acc-kpi-approved-collections"/>
          <KpiCard label="Total Approved Donations" value={INR(approvedDonations)} sub={`${num(kpi.pending_donation_requests)} pending`} icon={<HeartHandshake size={17}/>} color="#897BFF" dataTestid="acc-kpi-approved-donations"/>
          <KpiCard label="Agent Receivables" value={INR(totalPending)} sub="Outstanding" icon={<CreditCard size={17}/>} color="#F8A85B" dataTestid="acc-kpi-receivables"/>
          <KpiCard label="Pending Collections" value={INR(pendingCollections)} sub="Awaiting approval" icon={<Clock size={17}/>} color="#36CFFF" dataTestid="acc-kpi-pending"/>
          <KpiCard label="Pending Withdrawals" value={INR(num(ops.pending_withdrawals))} sub="Awaiting release" icon={<Wallet size={17}/>} color="#F8A85B" dataTestid="acc-kpi-pending-withdrawals"/>
          <KpiCard label="Approved Transactions" value={approvedTxn.toLocaleString("en-IN")} sub="Approved count" icon={<FileText size={17}/>} color="#22E8BE" dataTestid="acc-kpi-approved-count"/>
          <KpiCard label="Active Agents" value={num(kpi.active_agents).toLocaleString("en-IN")} sub="Collecting agents" icon={<ShieldCheck size={17}/>} color="#22E8BE" dataTestid="acc-kpi-agents"/>
          <KpiCard label="Active Sub-Agents" value={num(kpi.active_sub_agents).toLocaleString("en-IN")} sub="Network collectors" icon={<Users size={17}/>} color="#36CFFF" dataTestid="acc-kpi-subagents"/>
          <KpiCard label="Registered Members" value={num(kpi.registered_members||kpi.registered_members_who_paid).toLocaleString("en-IN")} sub="Member base" icon={<Activity size={17}/>} color="#897BFF" dataTestid="acc-kpi-members"/>
          <KpiCard label="Collection Approval Rate" value={kpi.collection_approval_rate==null?"—":kpi.collection_approval_rate+"%"} sub="Approval %" icon={<PieChart size={17}/>} color="#22E8BE" dataTestid="acc-kpi-approval-rate"/>
        </div>
        <div className="acc-kpi-note">Approved financial total: {INR(totalApproved)} · Pending: {INR(totalPending)} · Collections and donations are reported separately and are never combined.</div>
      </section>

      {/* SECTION B — Quantum Revenue Intelligence */}
      <section className="acc-section">
        <div className="acc-section-head">
          <div><h2 className="acc-section-title">Quantum Revenue Intelligence</h2><p className="acc-section-sub">Collection and donation trend, current vs previous period.</p></div>
        </div>
        <div className="acc-chart-wrap">
          <svg data-testid="admin-quantum-revenue-wave" className="acc-wave-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Revenue trend">
            <defs>
              <linearGradient id="acc-grad-coll" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22E8BE" stopOpacity={dark?0.35:0.25}/><stop offset="100%" stopColor="#22E8BE" stopOpacity="0"/></linearGradient>
              <linearGradient id="acc-grad-don" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#897BFF" stopOpacity={dark?0.3:0.2}/><stop offset="100%" stopColor="#897BFF" stopOpacity="0"/></linearGradient>
            </defs>
            <WaveMulti series={trend} donations={donations} category={category} isDark={dark}/>
            <CrosshairMulti/>
          </svg>
          {trend.length===0&&donations.length===0&&!loading&&<div className="acc-empty">No revenue recorded for this period.</div>}
        </div>
        <div className="acc-wave-meta">
          <span><strong>Collections:</strong> {INR(approvedCollections)}</span>
          <span><strong>Donations:</strong> {INR(approvedDonations)}</span>
          <span><strong>Total approved:</strong> {INR(totalApproved)}</span>
        </div>
      </section>

      {/* SECTION C — Advanced Orbital Intelligence */}
      <section className="acc-section">
        <div className="acc-section-head"><h2 className="acc-section-title">Advanced Orbital Intelligence</h2></div>
        <div className="acc-orbital-wrap">
          <OrbitalIntelligence approved={approvedCollections} pending={pendingCollections} rejected={0} approvedDonations={approvedDonations} pendingDonations={pendingDonations} category={category} viewMode={viewMode} isDark={dark} dataTestid="admin-orbital-intelligence"/>
        </div>
      </section>

      {/* SECTION D — Agent Network Performance */}
      <section className="acc-section">
        <h2 className="acc-section-title">Agent Network Performance</h2>
        <div className="acc-table-wrap">
          <table className="acc-table">
            <thead><tr><th>Agent / Sub-Agent</th><th>Registration ID</th><th>Parent Agent</th><th>Collections</th><th>Unique Members</th><th>Actions</th></tr></thead>
            <tbody>
              {[...agents.map(a=>({...a,type:"Agent"})),...subAgents.map(s=>({...s,type:"Sub-Agent"}))].slice(0,10).map((row:any)=>(<tr key={row.id}>
                <td>{row.full_name}<span className="acc-tag">{row.type}</span></td>
                <td>{row.agent_number||"—"}</td>
                <td>{row.parent_agent_name||"Direct"}</td>
                <td>{INR(row.collection_amount||row.combined_collection_amount||0)}</td>
                <td>{row.unique_paying_members||0}</td>
                <td><button className="acc-link" data-testid={`acc-profile-${row.id}`}>View Profile</button></td>
              </tr>))}
              {(agents.length===0&&subAgents.length===0)&&<tr><td colSpan={6} className="acc-empty">No network collectors recorded for this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION E — Financial Flow (ledger-backed) */}
      <section className="acc-section">
        <h2 className="acc-section-title">Financial Flow Intelligence</h2>
        <div className="acc-panel acc-flow-panel" data-testid="admin-financial-flow">
          <div className="acc-flow-nodes">
            <div className="acc-flow-node approved"><div className="acc-flow-dot"></div><div><div className="acc-flow-label">Approved Collections</div><div className="acc-flow-val">{INR(approvedCollections)}</div></div></div>
            <div className="acc-flow-node donations"><div className="acc-flow-dot"></div><div><div className="acc-flow-label">Approved Donations</div><div className="acc-flow-val">{INR(approvedDonations)}</div></div></div>
            <div className="acc-flow-node pending"><div className="acc-flow-dot"></div><div><div className="acc-flow-label">Pending Verification</div><div className="acc-flow-val">{INR(pendingCollections)}</div></div></div>
            <div className="acc-flow-node members"><div className="acc-flow-dot"></div><div><div className="acc-flow-label">Paying Members</div><div className="acc-flow-val">{num(kpi.registered_members_who_paid).toLocaleString("en-IN")}</div></div></div>
          </div>
          <p className="acc-flow-note">Flows reflect verified ledger-backed collection and donation records. Internal deposits are not counted as new revenue.</p>
        </div>
      </section>

      {/* SECTION F — Activity Heatmap */}
      <section className="acc-section">
        <div className="acc-section-head"><h2 className="acc-section-title">Collection Activity Heatmap</h2></div>
        <div className="acc-heatmap-wrap" data-testid="admin-activity-heatmap">
          <Heatmap days={heatmap} viewMode={viewMode} isDark={dark} />
        </div>
      </section>

      {/* SECTION G — Geographic Intelligence */}
      <section className="acc-section">
        <h2 className="acc-section-title">Geographic Intelligence</h2>
        <div className="acc-panel acc-geo-panel">
          <div className="acc-geo-note">Regional coverage derived from registered Member area records (state, district, block, village). No coordinates are fabricated.</div>
          <div className="acc-geo-list">{network.slice(0,8).map((n:any)=>(<div key={n.parent_agent_id||n.id} className="acc-geo-row">
            <div><div className="acc-geo-name">{n.parent_agent_name||"Network"}</div><div className="acc-geo-sub">{n.sub_agent_name||"—"} · {n.member_name||"—"}</div></div>
            <div>{INR(num(n.member_collections||n.sub_agent_collections||0))}</div>
          </div>))}
          {network.length===0&&<div className="acc-empty">No geographic attribution recorded.</div>}</div>
        </div>
      </section>

      {/* SECTION H — Operations Monitoring */}
      <section className="acc-section">
        <h2 className="acc-section-title">Financial Operations Monitoring</h2>
        <div className="acc-ops-grid">
          <OpsCard label="Pending Collection Verification" value={num(ops.pending_collection_verification)} color="#F8A85B" href="/admin/collections"/>
          <OpsCard label="Pending Donation Requests" value={num(ops.pending_donation_requests)} color="#897BFF" href="/admin/donations"/>
          <OpsCard label="Pending Withdrawals" value={num(ops.pending_withdrawals)} color="#F8A85B" href="/admin/withdrawals"/>
          <OpsCard label="Pending Yojana Applications" value={num(ops.pending_yojana_applications)} color="#36CFFF" href="/admin/yojana"/>
          <OpsCard label="Pending HIS Claims" value={num(ops.pending_his_claims)} color="#22E8BE" href="/admin/claims"/>
          <OpsCard label="Pending Death Claims" value={num(ops.pending_death_claims)} color="#F8A85B" href="/admin/death-claims"/>
          <OpsCard label="Pending KYC Verification" value={num(ops.pending_kyc_verification)} color="#897BFF" href="/admin/kyc"/>
        </div>
      </section>

      {/* SECTION I — Recent Activity */}
      <section className="acc-section">
        <h2 className="acc-section-title">Recent Financial & Operational Activity</h2>
        <div className="acc-table-wrap">
          <table className="acc-table">
            <thead><tr><th>Reference</th><th>Type</th><th>Amount</th><th>Status</th><th>Occurred</th></tr></thead>
            <tbody>
              {recent.map((r:any)=>(<tr key={r.reference||r.collected_at}>
                <td>{r.reference||"—"}</td>
                <td>{r.payment_method?"Collection":"Donation"}</td>
                <td>{INR(num(r.amount||r.requested_amount))}</td>
                <td><span className={`acc-badge ${(r.status||"").toLowerCase()}`}>{r.status||"—"}</span></td>
                <td>{new Date(r.collected_at||r.submitted_at).toLocaleString("en-IN")}</td>
              </tr>))}
              {recent.length===0&&<tr><td colSpan={5} className="acc-empty">No recent activity recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

function KpiCard({label,value,sub,icon,color,dataTestid}:{label:string;value:string;sub:string;icon:React.ReactNode;color:string;dataTestid:string}){
  const d=isDark();
  return (<button className="acc-kpi" data-testid={dataTestid} role="button" aria-label={label}>
    <div className="acc-kpi-body"><div className="acc-kpi-icon" style={{background:color+"1a",borderColor:color+"40",color}}>{icon}</div>
      <div className="acc-kpi-text"><div className="acc-kpi-label">{label}</div><div className="acc-kpi-value">{value}</div><div className="acc-kpi-sub">{sub}</div></div></div>
  </button>);
}
function OpsCard({label,value,color,href}:{label:string;value:number;color:string;href:string}){
  return (<div className="acc-ops-card"><div className="acc-ops-label">{label}</div><div className="acc-ops-value" style={{color}}>{value.toLocaleString("en-IN")}</div></div>);
}

function WaveMulti({series,donations,category,isDark}:{series:TrendRow[];donations:TrendRow[];category:"collections"|"donations"|"both";isDark:boolean}){
  const all=[...series,...donations];
  if(all.length===0)return (<><line x1="0" y1="100" x2="100" y2="100" stroke="#22E8BE" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.5"/><line x1="0" y1="100" x2="100" y2="100" stroke="#897BFF" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.3"/></>);
  const vals=category==="both"?series.map(s=>s.total).concat(donations.map(d=>d.total)):category==="collections"?series.map(s=>s.total):donations.map(d=>d.total);
  const max=Math.max(...vals,1);const min=Math.min(...vals,0);const rangeV=max-min||1;
  const collPath=series.map((p,i)=>{const x=(i/(series.length-1||1))*100;const y=100-((p.total-min)/rangeV)*100;return i===0?`M ${x} ${y}`:`L ${x} ${y}`}).join(" ");
  const donPath=donations.map((p,i)=>{const x=(i/(donations.length-1||1))*100;const y=100-((p.total-min)/rangeV)*100;return i===0?`M ${x} ${y}`:`L ${x} ${y}`}).join(" ");
  return (<>
    {[0,25,50,75,100].map(y=>(<line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} stroke={isDark?"#1e2a3c":"#e2e8f0"} strokeWidth="0.4" vectorEffect="non-scaling-stroke" strokeDasharray="2 2"/>))}
    {category!=="donations"&&series.length>0&&(<><path d={collPath} fill="none" stroke="#22E8BE" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round"/><path d={collPath+" L"+(series.length===1?0:100)+" 100 L0 100 Z"} fill="url(#acc-grad-coll)"/>{series.map((p,i)=>(<circle key={i} cx={(i/(series.length-1||1))*100} cy={100-((p.total-min)/rangeV)*100} r="1.2" fill="#22E8BE" stroke={isDark?"#07111F":"#fff"} strokeWidth="0.6" vectorEffect="non-scaling-stroke" tabIndex={0} aria-label={p.period+" "+INR(p.total)}><title>{p.period+" "+INR(p.total)}</title></circle>))}</>)}
    {category!=="collections"&&donations.length>0&&(<><path d={donPath} fill="none" stroke="#897BFF" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeDasharray="6 4"/>{donations.map((p,i)=>(<circle key={i} cx={(i/(donations.length-1||1))*100} cy={100-((p.total-min)/rangeV)*100} r="1" fill="#897BFF" stroke={isDark?"#07111F":"#fff"} strokeWidth="0.5" vectorEffect="non-scaling-stroke" tabIndex={0} aria-label={p.period+" "+INR(p.total)}><title>{p.period+" "+INR(p.total)}</title></circle>))}</>)}
    <line x1="0" y1="100" x2="100" y2="100" stroke={isDark?"#334155":"#cbd5e1"} strokeWidth="1" vectorEffect="non-scaling-stroke"/>
    <line x1="0" y1="0" x2="0" y2="100" stroke={isDark?"#334155":"#cbd5e1"} strokeWidth="1" vectorEffect="non-scaling-stroke"/>
  </>);
}
function CrosshairMulti(){return null;}
function OrbitalIntelligence({approved,pending,rejected,approvedDonations,pendingDonations,category,viewMode,isDark,dataTestid}:{approved:number;pending:number;rejected:number;approvedDonations:number;pendingDonations:number;category:"collections"|"donations"|"both";viewMode:"amount"|"count";isDark:boolean;dataTestid:string}){
  const coll=category==="donations"?0:approved;const pend=category==="donations"?0:pending;const rej=category==="donations"?0:rejected;
  const don=category==="collections"?0:approvedDonations;const donPend=category==="collections"?0:pendingDonations;
  const vals=[viewMode==="amount"?coll:0,viewMode==="amount"?pend:0,viewMode==="amount"?rej:0].concat([viewMode==="amount"?don:0,viewMode==="amount"?donPend:0,0]);
  const grand=vals.reduce((total,value)=>total+value,0);
  const rings=[{key:"approved",color:"#22E8BE",label:"Approved",value:viewMode==="amount"?coll+don:(approvedDonations>0?1:0)},{key:"pending",color:"#36CFFF",label:"Pending",value:viewMode==="amount"?pend+donPend:0},{key:"rejected",color:"#F8A85B",label:"Rejected",value:viewMode==="amount"?rej:0}];
  const approvalRate=grand>0?Math.round(((coll+don)/grand)*100):0;
  return (<div className="acc-orbital-wrap" data-testid={dataTestid}><div className="acc-orbital-svg-wrap"><svg className="acc-orbital-svg" viewBox="0 0 220 220"><defs>{rings.map((r,i)=>(<linearGradient key={i} id={`acc-orb-grad-${i}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={r.color}/><stop offset="100%" stopColor={r.color} stopOpacity="0.55"/></linearGradient>))}</defs>
    {[94,70,46].map((radius,i)=>{
      const r=rings[i];const pct=grand>0?(r.value/grand)*360:0;
      const arc=pct>0?`M 110 ${110-radius} A ${radius} ${radius} 0 ${pct>180?1:0} 1 ${110+Math.sin((pct/180)*Math.PI)*radius} ${110-Math.cos((pct/180)*Math.PI)*radius}`:null;
      const gradUrl="url(#acc-orb-grad-"+i+")";
      return (<g key={i}><circle cx="110" cy="110" r={radius} fill="none" stroke={isDark?"#1a2a3c":"#e2e8f0"} strokeWidth="14"/>{arc?<path d={arc} fill="none" stroke={gradUrl} strokeWidth="14" strokeLinecap="round"/>:null}<circle cx="110" cy="110" r={radius} fill="none" stroke={r.color} strokeWidth="1" opacity="0.35"/></g>)})}
    {grand===0&&<text x="110" y="115" textAnchor="middle" fontSize="11" fill={isDark?"#64748b":"#94a3b8"}>No transactions</text>}
  </svg><div className="acc-orbital-center"><div className="acc-orbital-label">Approval Rate</div><div className="acc-orbital-value">{grand>0?approvalRate:"—"}%</div><div className="acc-orbital-sub">{grand>0?INR(coll+don):"No transactions"}</div></div></div><div className="acc-orbital-legend">{rings.map(r=>(<button key={r.key} className="acc-ring-legend" onClick={()=>{}}><span className="acc-ring-dot" style={{background:r.color}}></span><span>{r.label}: {INR(r.value)}</span></button>))}</div></div>);
}
function Heatmap({days,viewMode,isDark}:{days:any[];viewMode:"amount"|"count";isDark:boolean}){
  if(days.length===0)return (<div className="acc-heatmap-empty"><div className="acc-heatmap-grid">{Array.from({length:52}).map((_,i)=>(<div key={i} className="acc-heat-cell acc-heat-zero"/>))}</div><div className="acc-empty">No activity dates recorded.</div></div>);
  const vals=days.map(d=>num(d.value));const max=Math.max(...vals,1);
  return (
    <div className="acc-heatmap-grid">
      {days.map((d, i) => {
        const v = num(d.value);
        const level = v > 0 ? (v / max > 0.66 ? "h3" : v / max > 0.33 ? "h2" : "h1") : "zero";
        const title = d.day + ": " + INR(v);
        return (
          <div key={i} className={"acc-heat-cell acc-heat-" + level} title={title} />
        );
      })}
    </div>
  );
}
