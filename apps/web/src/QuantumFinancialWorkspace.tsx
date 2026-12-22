import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TrendingUp, Clock, CheckCircle2, XCircle, RefreshCw, Calendar, Sun, Moon, PieChart, CreditCard, Banknote } from "lucide-react";
import { apiRequest } from "./api";
import "./QuantumFinancialWorkspace.css";

type Range = "today" | "7d" | "30d" | "month" | "lastmonth" | "90d" | "year" | "custom";
type Grain = "daily" | "weekly" | "monthly";
type Status = "approved" | "pending" | "rejected" | "total";

const RANGES: { key: Range; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "month", label: "This Month" },
  { key: "lastmonth", label: "Last Month" },
  { key: "90d", label: "Last 90 Days" },
  { key: "year", label: "This Year" },
  { key: "custom", label: "Custom Range" },
];

const GRAINS: { key: Grain; label: string }[] = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
];

const RING_STATUSES: Status[] = ["approved", "pending", "rejected"];

const INR = (v: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v);
const PCT = (v: number | null) => v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(1) + "%";

function dark() {
  return document.documentElement.dataset.theme === "dark";
}

type Point = { period: string; approved: number; pending: number; rejected: number; total: number; count: number };

export default function QuantumFinancialWorkspace({ token, role = "SUB_AGENT" }: { token: string; role?: "AGENT" | "SUB_AGENT" }) {
  const [range, setRange] = useState<Range>("30d");
  const [grain, setGrain] = useState<Grain>("daily");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeStatus, setActiveStatus] = useState<Status>("total");
  const [viewMode, setViewMode] = useState<"amount" | "count">("amount");
  const [customOpen, setCustomOpen] = useState(false);
  const waveRef = useRef<SVGSVGElement | null>(null);
  const orbitalRef = useRef<SVGSVGElement | null>(null);
  const animRef = useRef<number>(0);
  const waveTestId = role === "AGENT" ? "agent-quantum-financial-wave" : "subagent-quantum-financial-wave";
  const orbitalTestId = role === "AGENT" ? "agent-orbital-intelligence" : "subagent-orbital-intelligence";

  const isDark = dark();

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  }, [isDark]);

  const fetchData = useCallback(async () => {
    setLoading(true); setError("");
    try {
      let from = customFrom; let to = customTo;
      if (range === "custom" && (!from || !to)) throw new Error("Select both dates");
      const res = await apiRequest<any>(`/api/agent/collection-analytics?range=${range}&grain=${grain}${from ? "&from=" + from : ""}${to ? "&to=" + to : ""}`,{headers:{Authorization:"Bearer "+token}});
      setData(res);
    } catch (e: any) {
      setError(e.message || "Analytics could not be loaded.");
    } finally { setLoading(false); }
  }, [range, grain, customFrom, customTo, token]);

  useEffect(() => { void fetchData(); }, [fetchData]);

  const totals = data?.totals || { approved: 0, pending: 0, rejected: 0, total: 0, approvedCount: 0, pendingCount: 0, rejectedCount: 0, totalCount: 0 };
  const series: Point[] = data?.series || [];
  const prev = data?.previousPeriod || {};
  const growth = data?.growth ?? null;

  const statusAmount = { approved: totals.approved, pending: totals.pending, rejected: totals.rejected, total: totals.total };
  const statusCount = { approved: totals.approvedCount, pending: totals.pendingCount, rejected: totals.rejectedCount, total: totals.totalCount };
  const basis: Record<Status, number> = viewMode === "amount" ? statusAmount : statusCount;
  const grand = Object.values(basis).reduce((a, b) => a + b, 0);

  const ringPct = (key: Status) => grand > 0 ? Math.round((basis[key] / grand) * 100) : 0;

  const wavePoints = series.length ? series.map((p, i) => ({ x: i / Math.max(series.length - 1, 1), y: p.total })) : [];
  const prevPoints = data?.series && data?.previousPeriod ? [] : [];

  const handleRefresh = () => { void fetchData(); };

  const statusColor: Record<Status, string> = { approved: "#22E8BE", pending: "#36CFFF", rejected: "#F8A85B", total: "#897BFF" };

  return (
    <div className="qf-workspace" role="region" aria-label="Quantum Financial Intelligence">
      <header className="qf-head">
        <div>
          <div className="qf-eyebrow">Quantum Financial Intelligence</div>
          <h1 className="qf-title">Collection Analytics</h1>
          <p className="qf-sub">Authenticated Sub-Agent collection scope · {data?.refreshedAt ? new Date(data.refreshedAt).toLocaleString("en-IN") : "Awaiting data"}</p>
        </div>
        <div className="qf-actions">
          <button className="qf-btn secondary" onClick={handleRefresh} disabled={loading} title="Refresh">
            <RefreshCw size={16} /> {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button className="qf-btn secondary" onClick={() => setViewMode(m => m === "amount" ? "count" : "amount")} title={viewMode === "amount" ? "View by transaction count" : "View by amount"}>
            <PieChart size={16} /> {viewMode === "amount" ? "Amount" : "Count"}
          </button>
          {isDark ? <button className="qf-btn ghost" title="Light mode"><Sun size={16} /></button> : <button className="qf-btn ghost" title="Dark mode"><Moon size={16} /></button>}
        </div>
      </header>

      {error && <div className="qf-alert error" role="alert">{error} <button className="qf-link" onClick={handleRefresh}>Retry</button></div>}

      <section className="qf-kpi-strip">
        <KpiCard label="Today's Collection" value={INR(totals.total)} sub={PCT(growth)} icon={<Banknote size={18} />} color="#36CFFF" status="total" onClick={() => setActiveStatus("total")} />
        <KpiCard label="Approved Collections" value={INR(totals.approved)} sub={`${totals.approvedCount} txns`} icon={<CheckCircle2 size={18} />} color="#22E8BE" status="approved" onClick={() => setActiveStatus("approved")} />
        <KpiCard label="Pending Collections" value={INR(totals.pending)} sub={`${totals.pendingCount} txns`} icon={<Clock size={18} />} color="#36CFFF" status="pending" onClick={() => setActiveStatus("pending")} />
        <KpiCard label="Rejected Collections" value={INR(totals.rejected)} sub={`${totals.rejectedCount} txns`} icon={<XCircle size={18} />} color="#F8A85B" status="rejected" onClick={() => setActiveStatus("rejected")} />
        <KpiCard label="Total Transactions" value={totals.totalCount} sub={INR(totals.total)} icon={<CreditCard size={18} />} color="#897BFF" status="total" onClick={() => setActiveStatus("total")} />
        <KpiCard label="Approval Rate" value={totals.totalCount > 0 ? ((totals.approvedCount / totals.totalCount) * 100).toFixed(1) + "%" : "—"} sub={totals.totalCount > 0 ? `${totals.approvedCount}/${totals.totalCount}` : "0/0"} icon={<PieChart size={18} />} color="#22E8BE" status="approved" onClick={() => setActiveStatus("approved")} />
      </section>

      <section className="qf-filters">
        <div className="qf-chip-group">
          {RANGES.map(r => (
            <button key={r.key} className={`qf-chip ${range === r.key ? "active" : ""}`} onClick={() => { setRange(r.key); setCustomOpen(false); }}>
              {r.label}
            </button>
          ))}
          <button className="qf-link" onClick={() => setCustomOpen(!customOpen)}>Custom</button>
        </div>
        {customOpen && (
          <div className="qf-custom">
            <label>From <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} /></label>
            <label>To <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} /></label>
            <button className="qf-btn secondary" onClick={() => { setCustomOpen(false); void fetchData(); }}>Apply</button>
          </div>
        )}
        <div className="qf-grain">
          <span>Aggregate:</span>
          {GRAINS.map(g => (
            <button key={g.key} className={`qf-chip ${grain === g.key ? "active" : ""}`} onClick={() => setGrain(g.key)}>{g.label}</button>
          ))}
        </div>
      </section>

      <section className="qf-bento">
        <div className="qf-wave-panel">
          <div className="qf-panel">
            <div className="qf-panel-head">
              <h2>Quantum Financial Wave</h2>
              <span className="qf-pill">{rangeLabel(range)}</span>
            </div>
            <div className="qf-chart-wrap">
              <svg ref={waveRef} className="qf-wave-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Collection trend" data-testid={waveTestId}>
                <defs>
                  <linearGradient id="qf-grad-approved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22E8BE" stopOpacity={isDark ? 0.35 : 0.25} />
                    <stop offset="100%" stopColor="#22E8BE" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="qf-grad-pending" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#36CFFF" stopOpacity={isDark ? 0.3 : 0.2} />
                    <stop offset="100%" stopColor="#36CFFF" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="qf-grad-rejected" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F8A85B" stopOpacity={isDark ? 0.3 : 0.2} />
                    <stop offset="100%" stopColor="#F8A85B" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <rect x="0" y="0" width="100%" height="100%" fill="none" />
                <WaveChart series={series} isDark={isDark} />
                <CrosshairLayer series={series} />
              </svg>
              {series.length === 0 && !loading && <div className="qf-empty">No collections recorded for this period.</div>}
            </div>
            <div className="qf-wave-meta">
              <span><strong>Current total:</strong> {INR(totals.total)}</span>
              <span><strong>Approved:</strong> {INR(totals.approved)}</span>
              <span><strong>Pending:</strong> {INR(totals.pending)}</span>
              <span><strong>Rejected:</strong> {INR(totals.rejected)}</span>
              <span><strong>Growth vs prev:</strong> {PCT(growth)}</span>
            </div>
          </div>
        </div>
        <div className="qf-orbital-panel">
          <div className="qf-panel">
            <div className="qf-panel-head">
              <h2>Orbital Intelligence</h2>
              <span className="qf-pill">{viewMode === "amount" ? "Amount" : "Count"} distribution</span>
            </div>
            <div className="qf-orbital-wrap" data-testid={orbitalTestId}>
              <OrbitalRings basis={basis} grand={grand} isDark={isDark} />
              <div className="qf-orbital-center">
                <div className="qf-orbital-label">Approval Rate</div>
                <div className="qf-orbital-value">{totals.totalCount > 0 ? ((totals.approvedCount / totals.totalCount) * 100).toFixed(0) : "—"}%</div>
                <div className="qf-orbital-sub">{grand > 0 ? INR(basis.approved) + " of " + INR(grand) : "No transactions"}</div>
              </div>
            </div>
            <div className="qf-orbital-legend">
              {RING_STATUSES.map(k => (
                <button key={k} className={`qf-ring-legend ${activeStatus === k ? "active" : ""}`} onClick={() => setActiveStatus(k)}>
                  <span className="qf-ring-dot" style={{ background: statusColor[k] }}></span>
                  <span>{k.charAt(0).toUpperCase() + k.slice(1)}</span>
                  <span>{INR(basis[k])} ({basis[k]})</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="qf-recent">
        <div className="qf-panel">
          <div className="qf-panel-head"><h2>Recent Collection Activity</h2></div>
          <div className="qf-table-wrap">
            <table className="qf-table">
              <thead><tr><th>Reference</th><th>Amount</th><th>Status</th><th>Method</th><th>Collected</th></tr></thead>
              <tbody>
                {(data?.recent || []).map((r: any) => (
                  <tr key={r.reference || r.collected_at}>
                    <td>{r.reference}</td>
                    <td>{INR(Number(r.amount || 0))}</td>
                    <td><span className={`qf-badge ${r.status.toLowerCase()}`}>{r.status}</span></td>
                    <td>{r.payment_method || "—"}</td>
                    <td>{new Date(r.collected_at).toLocaleString("en-IN")}</td>
                  </tr>
                ))}
                {(data?.recent || []).length === 0 && <tr><td colSpan={5} className="qf-empty">No recent collections.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

function rangeLabel(r: Range) {
  const m: Record<Range, string> = { today: "Today", "7d": "Last 7 Days", "30d": "Last 30 Days", month: "This Month", lastmonth: "Last Month", "90d": "Last 90 Days", year: "This Year", custom: "Custom" };
  return m[r];
}

function KpiCard({ label, value, sub, icon, color, status, onClick }: { label: string; value: string; sub: string; icon: React.ReactNode; color: string; status: Status; onClick: () => void }) {
  const isD = dark();
  return (
    <button className="qf-kpi" onClick={onClick} role="button" aria-label={label}>
      <div className="qf-kpi-body">
        <div className="qf-kpi-icon" style={{ background: color + "1a", borderColor: color + "40", color }}>{icon}</div>
        <div className="qf-kpi-text">
          <div className="qf-kpi-label">{label}</div>
          <div className="qf-kpi-value">{value}</div>
          <div className="qf-kpi-sub">{sub}</div>
        </div>
      </div>
    </button>
  );
}

function WaveChart({ series, isDark }: { series: Point[]; isDark: boolean }) {
  const gridColor = isDark ? "#1e2a3c" : "#e2e8f0";
  const axisColor = isDark ? "#334155" : "#cbd5e1";
  const hasData = series.length > 0;
  const max = hasData ? Math.max(...series.map(s => s.total), 1) : 1;
  const min = hasData ? Math.min(...series.map(s => s.total), 0) : 0;
  const rangeV = max - min || 1;
  const path = hasData ? series.map((p, i) => {
    const x = (i / (series.length - 1 || 1)) * 100;
    const y = 100 - ((p.total - min) / rangeV) * 100;
    return i === 0 ? `M ${x} ${y}` : `L ${x} ${y}`;
  }).join(" ") : "";
  return (
    <>
      {[0, 25, 50, 75, 100].map(y => (
        <line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} stroke={gridColor} strokeWidth="0.4" vectorEffect="non-scaling-stroke" strokeDasharray="2 2" />
      ))}
      {[0, 25, 50, 75, 100].map(x => (
        <line key={`v${x}`} x1={x} y1="0" x2={x} y2="100" stroke={gridColor} strokeWidth="0.4" vectorEffect="non-scaling-stroke" strokeDasharray="2 2" />
      ))}
      <line x1="0" y1="100" x2="100" y2="100" stroke={axisColor} strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <line x1="0" y1="0" x2="0" y2="100" stroke={axisColor} strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {hasData ? (
        <>
          <path d={path} fill="none" stroke="#22E8BE" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" className="qf-wave-line" />
          <path d={path.replace(/^M/, "L") + " L100 100 L0 100 Z"} fill="url(#qf-grad-approved)" />
          {series.map((p, i) => (
            <circle key={i} cx={(i / (series.length - 1 || 1)) * 100} cy={100 - ((p.total - min) / rangeV) * 100} r="1.2" fill="#22E8BE" stroke={isDark ? "#07111F" : "#fff"} strokeWidth="0.6" vectorEffect="non-scaling-stroke" tabIndex={0} aria-label={p.period+" "+INR(p.total)}><title>{p.period+" "+INR(p.total)}</title></circle>
          ))}
        </>
      ) : (
        <line x1="0" y1="100" x2="100" y2="100" stroke="#22E8BE" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.5" />
      )}
    </>
  );
}

function CrosshairLayer({ series }: { series: Point[] }) {
  return null;
}

function OrbitalRings({ basis, grand, isDark }: { basis: Record<Status, number>; grand: number; isDark: boolean }) {
  const rings = [
    { key: "approved" as Status, color: "#22E8BE", label: "Approved", value: basis.approved, count: 0 },
    { key: "pending" as Status, color: "#36CFFF", label: "Pending", value: basis.pending, count: 0 },
    { key: "rejected" as Status, color: "#F8A85B", label: "Rejected", value: basis.rejected, count: 0 },
  ];
  return (
    <div className="qf-orbital-svg-wrap">
      <svg className="qf-orbital-svg" viewBox="0 0 220 220">
        <defs>
          {rings.map((r, i) => (
            <linearGradient key={i} id={`orb-grad-${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={r.color} />
              <stop offset="100%" stopColor={r.color} stopOpacity="0.55" />
            </linearGradient>
          ))}
        </defs>
        {[94, 70, 46].map((radius, i) => {
          const r = rings[i];
          const pct = grand > 0 ? (r.value / grand) * 360 : 0;
          return (
            <g key={i}>
              <circle cx="110" cy="110" r={radius} fill="none" stroke={isDark ? "#1a2a3c" : "#e2e8f0"} strokeWidth="14" />
              {pct >= 360 && <circle cx="110" cy="110" r={radius} fill="none" stroke={r.color} strokeWidth="14"/>}
              {pct > 0 && pct < 360 && (
                <path d={`M 110 ${110 - radius} A ${radius} ${radius} 0 ${pct > 180 ? 1 : 0} 1 ${110 + Math.sin((pct / 180) * Math.PI) * radius} ${110 - Math.cos((pct / 180) * Math.PI) * radius}`} fill="none" stroke={`url(#orb-grad-${i})`} strokeWidth="14" strokeLinecap="round" className="qf-ring-path" />
              )}
              <circle cx="110" cy="110" r={radius} fill="none" stroke={r.color} strokeWidth="1" opacity="0.35" />
            </g>
          );
        })}
        {grand === 0 && (
          <text x="110" y="115" textAnchor="middle" fontSize="11" fill={isDark ? "#64748b" : "#94a3b8"}>No transactions</text>
        )}
      </svg>
      <div className="qf-orbital-labels">
        {rings.map(r => (
          <div key={r.key} className="qf-ring-label" onClick={() => {}}>
            <span className="qf-ring-dot" style={{ background: r.color }}></span>
            <span>{r.label}: {INR(r.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
