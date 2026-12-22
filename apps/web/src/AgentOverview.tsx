import React, { useEffect, useMemo, useState } from "react";
import {
  Users, UserPlus, Banknote, Wallet, Network, TrendingUp, Clock,
  CheckCircle2, XCircle, HeartHandshake, ArrowRight, Plus, UserPlus2,
  RefreshCw, Layers, Gift, Landmark, Activity,
} from "lucide-react";

interface AgentOverviewProps {
  request: any;
  token: string;
  onRefresh: () => void;
  onNavigate?: (view: string) => void;
}

function inr(v: any, digits = 0): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? parseFloat(v) : v;
  if (!isFinite(n)) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: digits }).format(n);
}

export function AgentOverview({ request, onRefresh, onNavigate }: AgentOverviewProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  const [range, setRange] = useState(30);
  const [tip, setTip] = useState<string | null>(null);
  const [parentAgent, setParentAgent] = useState<any>(null);

  useEffect(() => {
    let active = true;
    request("/api/agent/profile").then((p: any) => { if (active) setParentAgent(p?.parentAgent || null); }).catch(() => {});
    return () => { active = false; };
  }, [request]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    request("/api/agent/overview")
      .then((o: any) => { if (active) setData(o); })
      .catch((e: Error) => { if (active) setError(e.message || "Failed to load overview"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request, revision]);

  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const chart = useMemo(() => {
    return (data?.collectionSummary?.daily ?? []).slice(-range).map((day: Record<string,string>) => ({
      label: new Date(day.period + "T00:00:00Z").toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }),
      approved: Number(day.approved), pending: Number(day.pending),
      verified: Number(day.verified), rejected: Number(day.rejected),
    })) as {label:string; approved:number; pending:number; verified:number; rejected:number}[];
  }, [data, range]);

  const series = ["approved", "pending", "verified", "rejected"] as const;
  const colors = { approved: "#059669", pending: "#0284c7", verified: "#9772de", rejected: "#dc5252" };
  const maxVal = Math.max(0, ...chart.flatMap(d => series.map(key => d[key])));

  if (loading) return <div className="loading">Loading overview…</div>;
  if (error) return <div className="error" role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!data) return <div className="error">Overview not available</div>;

  const a = data.agent || {};
  const s = data.summary || {};
  const f = data.collectionSummary;
  const iw = data.incentiveWallet || {};
  const don = data.donations || {};
  const totalMembers = s.totalTeam ?? 0;
  const direct = s.directMembers ?? 0;
  const indirect = s.indirectMembers ?? 0;
  const donutTotal = (parseFloat(direct) || 0) + (parseFloat(indirect) || 0);
  const directPct = donutTotal > 0 ? (parseFloat(direct) / donutTotal) * 100 : 0;
  const indirectPct = donutTotal > 0 ? (parseFloat(indirect) / donutTotal) * 100 : 0;

  const navigate = (v: string) => onNavigate?.(v);
  const hasChart = maxVal > 0;

  const kpis = [
    { label: "Total Members", value: totalMembers, icon: Users, tone: "teal" },
    { label: "Total Sub-Agents", value: s.totalSubAgents ?? 0, icon: Network, tone: "blue" },
    { label: "Collection count", value: f?.totalCount ?? "—", icon: Banknote, tone: "emerald" },
    { label: "Available incentive", value: inr(iw.availableBalance, 2), icon: Wallet, tone: "sky" },
  ];

  return (
    <div className="agent-overview">
      {/* Welcome hero */}
      <section className="ao-hero">
        <div className="ao-hero-orbit" aria-hidden="true">
          <span className="ao-ring r1" /><span className="ao-ring r2" /><span className="ao-ring r3" />
        </div>
        <div className="ao-hero-content">
          <span className="ao-eyebrow">COMMUNITY • NETWORK • GROWTH</span>
          <h1>Welcome to your workspace</h1>
          <p className="ao-sub">Empowering communities, connecting people — {a.name || "Agent"}.</p>
          {parentAgent && (
            <p className="ao-sub">Parent Agent: {parentAgent.name || "Parent Agent not assigned"} {parentAgent.registrationId ? `(${parentAgent.registrationId})` : ""} {parentAgent.relationshipStatus === "MISSING" ? "— relationship missing" : ""}</p>
          )}
          <div className="ao-hero-meta">
            <span className={`ao-status ${a.accountActive ? "on" : "off"}`}>{a.accountActive ? "Active" : "Inactive"}</span>
            <span className="ao-chip">{a.agentNumber || "—"}</span>
            <span className="ao-chip">{a.agentLevel || "Agent"}</span>
            <span className="ao-chip">{a.area || "—"}</span>
          </div>
        </div>
        <div className="ao-hero-actions">
          <button className="ao-btn-primary" onClick={() => navigate("my-members")}><Plus size={16} /> Add Member</button>
        </div>
      </section>

      {/* KPI row */}
      <section className="ao-kpis">
        {kpis.map((k) => (
          <div className={`ao-kpi ${k.tone}`} key={k.label}>
            <div className="ao-kpi-icon"><k.icon size={20} /></div>
            <div className="ao-kpi-body">
              <span className="ao-kpi-label">{k.label}</span>
              <span className="ao-kpi-value">{k.value}</span>
            </div>
          </div>
        ))}
      </section>

      {/* Charts row */}
      <section className="ao-charts">
        <div className="ao-panel ao-chart-panel" style={{minWidth:0}}>
          <div className="ao-panel-head" style={{flexWrap:"wrap", gap:8}}>
            <h3><TrendingUp size={16} /> Collection Analytics</h3>
            <div className="ao-range">
              <button aria-label="Refresh collections" title="Refresh collections" onClick={refresh}><RefreshCw size={14}/></button>
              {[7, 14, 30].map((r) => (
                <button key={r} className={range === r ? "active" : ""} aria-pressed={range === r} onClick={() => {setTip(null); setRange(r)}}>{r}d</button>
              ))}
            </div>
          </div>
          {hasChart ? (
            <div style={{display:"flex",position:"relative",minWidth:0,gap:6}} onPointerLeave={e=>{if(e.pointerType==='mouse')setTip(null)}}>
              <div aria-label="Amount in rupees" style={{height:150,display:"flex",flexDirection:"column",justifyContent:"space-between",fontSize:11,textAlign:"right"}}>
                {[1,.5,0].map(n=><span key={n}>{new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",notation:"compact",maximumFractionDigits:2}).format(n*maxVal)}</span>)}
              </div>
              <div style={{overflowX:"auto",minWidth:0,flex:1}}>
                <div className="ao-bar-chart" style={{paddingTop:6,gap:2,minWidth:range*25}}>
                  {chart.map((d,i)=>(
                    <button type="button" key={d.label} className="ao-bar-col"
                      style={{background:tip===d.label?"#05966922":"transparent",color:"inherit",padding:0,border:0,minWidth:0,cursor:"pointer"}}
                      aria-label={[d.label,...series.map(k=>k+" "+inr(d[k],2))].join(", ")}
                      onPointerDown={()=>setTip(d.label)} onMouseEnter={()=>setTip(d.label)} onFocus={()=>setTip(d.label)} onClick={()=>setTip(d.label)}
                      onBlur={()=>setTip(null)} onKeyDown={e=>{if(e.key==="Escape")setTip(null)}}>
                      <span className="ao-bar-wrap" style={{gap:1,height:140,flex:"0 0 140px"}}>
                        {series.map(k=><span key={k} className="ao-bar" style={{background:colors[k],minHeight:d[k]?1:0,width:"20%",height:100*d[k]/maxVal+"%"}}/>)}
                      </span>
                      <span className="ao-bar-label" style={{whiteSpace:"nowrap",height:24}}>{range===7||i%3===1?d.label:""}</span>
                    </button>
                  ))}
                </div>
              </div>
              {chart.filter(d=>tip===d.label).map(d=><div key={d.label} role="tooltip" style={{position:"absolute",right:0,top:0,pointerEvents:"none",background:"#102d25",color:"white",padding:"8px 12px",borderRadius:8,fontSize:12,zIndex:2}}>
                <strong>{d.label}</strong>{series.map(k=><div key={k} style={{textTransform:"capitalize"}}>{k} {inr(d[k],2)}</div>)}
              </div>)}
            </div>
          ) : (
            <div className="ao-empty-chart">
              <Activity size={28} />
              <p>{f ? "No collection activity in this period." : "Collection data unavailable."}</p>
            </div>
          )}
          <div className="ao-legend" style={{flexWrap:"wrap"}}>
            {series.map(k => <span key={k}><i className="dot" style={{background: colors[k]}} /> {k[0].toUpperCase()+k.slice(1)}</span>)}
          </div>
        </div>

        <div className="ao-panel ao-chart-panel">
          <div className="ao-panel-head"><h3><Network size={16} /> Network Distribution</h3></div>
          {donutTotal > 0 ? (
            <div className="ao-donut-wrap">
              <svg viewBox="0 0 120 120" className="ao-donut">
                <circle cx="60" cy="60" r="48" fill="none" stroke="#e2e8f0" strokeWidth="14" />
                <circle cx="60" cy="60" r="48" fill="none" stroke="#059669" strokeWidth="14"
                  strokeDasharray={`${(directPct / 100) * 301.6} 301.6`} transform="rotate(-90 60 60)" />
                <circle cx="60" cy="60" r="48" fill="none" stroke="#0284C7" strokeWidth="14"
                  strokeDasharray={`${(indirectPct / 100) * 301.6} 301.6`} strokeDashoffset={`${-(directPct / 100) * 301.6}`} transform="rotate(-90 60 60)" />
              </svg>
              <div className="ao-donut-center"><strong>{donutTotal}</strong><span>Total</span></div>
            </div>
          ) : (
            <div className="ao-empty-chart"><Network size={28} /><p>No members yet.</p></div>
          )}
          <div className="ao-legend">
            <span><i className="dot approved" /> Direct {direct} ({Math.round(directPct)}%)</span>
            <span><i className="dot pending" /> Indirect {indirect} ({Math.round(indirectPct)}%)</span>
          </div>
        </div>
      </section>

      {/* Quick actions + secondary */}
      <section className="ao-lower">
        <div className="ao-panel ao-quick">
          <div className="ao-panel-head"><h3><Layers size={16} /> Quick Actions</h3></div>
          <div className="ao-quick-grid">
            <button onClick={() => navigate("my-members")}><UserPlus2 size={18} /> Add Member</button>
            <button onClick={() => navigate("my-sub-agents")}><Network size={18} /> Add Sub-Agent</button>
            <button onClick={() => navigate("collection")}><Banknote size={18} /> Add Collection</button>
            <button onClick={() => navigate("my-incentive-wallet")}><Wallet size={18} /> View Wallet</button>
          </div>
        </div>

        <div className="ao-panel">
          <div className="ao-panel-head"><h3><CheckCircle2 size={16} /> Collection Status</h3></div>
          <div className="ao-status-grid">
            <div><span>Total submitted</span><strong>{inr(f?.totalSubmitted, 2)}</strong></div>
            <div><span>Pending</span><strong>{inr(f?.pendingAmount, 2)}</strong></div>
            <div><span>Verified</span><strong>{inr(f?.verifiedAmount, 2)}</strong></div>
            <div><span>Approved</span><strong>{inr(f?.approvedAmount, 2)}</strong></div>
            <div><span>Rejected</span><strong>{inr(f?.rejectedAmount, 2)}</strong></div>
          </div>
        </div>

        <div className="ao-panel">
          <div className="ao-panel-head"><h3><Gift size={16} /> Donations</h3></div>
          <div className="ao-status-grid">
            <div><span>Death Donation</span><strong>{inr(don.totalDeathDonation)}</strong></div>
            <div><span>Kanya Donation</span><strong>{inr(don.totalKanyaDonation)}</strong></div>
          </div>
        </div>

        <div className="ao-panel">
          <div className="ao-panel-head"><h3><Landmark size={16} /> Withdrawals</h3></div>
          <div className="ao-status-grid">
            <div><span>Reserved</span><strong>{inr(iw.reservedWithdrawalAmount, 2)}</strong></div>
            <div><span>Total Withdrawn</span><strong>{inr(iw.totalWithdrawn, 2)}</strong></div>
          </div>
        </div>

        {/* Registration Incentive Breakdown */}
        <div className="ao-panel">
          <div className="ao-panel-head"><h3><Users size={16} /> Registration Incentives</h3></div>
          <div className="ao-status-grid">
            <div><span>Direct Member Registrations</span><strong>{inr(iw.registrationDirectMemberEarnings || 0, 2)}</strong></div>
            <div><span>Sub-Agent Member Registrations</span><strong>{inr(iw.registrationNetworkEarnings || 0, 2)}</strong></div>
            <div><span>Sub-Agent Registrations</span><strong>{inr(iw.registrationSubAgentRegistrationEarnings || 0, 2)}</strong></div>
          </div>
        </div>

        {/* Collection Incentive Breakdown */}
        <div className="ao-panel">
          <div className="ao-panel-head"><h3><Banknote size={16} /> Collection Incentives</h3></div>
          <div className="ao-status-grid">
            <div><span>Direct Agent Collections</span><strong>{inr(iw.collectionDirectAgentEarnings || 0, 2)}</strong></div>
            <div><span>Sub-Agent Collections</span><strong>{inr(iw.collectionSubAgentEarnings || 0, 2)}</strong></div>
            <div><span>Parent Agent Network (Collections)</span><strong>{inr(iw.collectionParentAgentEarnings || 0, 2)}</strong></div>
          </div>
        </div>
      </section>

      {data.configurationRequired && Object.values(data.configurationRequired).some((v) => v) && (
        <div className="inc-notice">
          Incentive activation is pending ADMIN approval. Collection verification alone does not credit the wallet.
        </div>
      )}
    </div>
  );
}

export default AgentOverview;