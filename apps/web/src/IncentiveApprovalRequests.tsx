import React, { useEffect, useState } from "react";
import { Search, Download, RefreshCw, TrendingUp, Users, Network, Clock, CheckCircle2 } from "lucide-react";

interface IncentiveApprovalRequestsProps {
  request: any;
  token: string;
  onRefresh: () => void;
  viewMode?: "details" | "requests";
}

export function IncentiveApprovalRequests({ request, onRefresh, viewMode = "requests" }: IncentiveApprovalRequestsProps) {
  const [requests, setRequests] = useState<any[]>([]);
  const [summary, setSummary] = useState<any[]>([]);
  const [wallet, setWallet] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const fetchData = async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: page.toString(), pageSize: pageSize.toString(), ...(status && { status }) });
      const [list, sum, wal] = await Promise.all([
        request(`/api/agent/incentive-approval-requests?${params}`),
        request("/api/agent/incentive-approval-requests?pageSize=200"),
        request("/api/agent/wallet").catch(() => null),
      ]);
      setRequests(list.rows || []);
      setTotal(list.total || 0);
      setSummary(sum.rows || []);
      setWallet(wal?.wallet || null);
    } catch (e: any) {
      setError(e.message || "Failed to load incentive data");
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [page, status]);

  const fmt = (v: any) => {
    if (v === null || v === undefined || v === "") return "—";
    const n = typeof v === "string" ? parseFloat(v) : v;
    if (!isFinite(n)) return "—";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
  };
  const fmtDate = (d: string) => d ? new Date(d).toLocaleDateString("en-IN") : "—";
  const count = (s: string) => summary.filter(r => r.status === s).length;
  const filtered = requests.filter(r => !search || JSON.stringify(r).toLowerCase().includes(search.toLowerCase()));

  const exportCsv = () => {
    const rows = [["Type", "Amount", "Status", "Date", "Reference"], ...filtered.map(r => [r.entry_type, r.amount, r.status, r.created_at, r.membership_number || r.id])];
    const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "incentive-requests.csv"; a.click();
  };

  if (viewMode === "details") {
    const lifetime = wallet?.lifetimeEarnings ?? 0;
    const pending = wallet?.pendingBalance ?? 0;
    const approved = wallet?.approvedBalance ?? 0;
    return (
      <section className="panel incentive-details">
        <header className="panel-header">
          <h2>Incentive Details</h2>
          <div className="header-actions"><button className="secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button></div>
        </header>

        <div className="inc-notice">
          Incentive activation is pending ADMIN approval. Earnings shown are based on eligible, verified registrations only.
        </div>

        <div className="inc-grid">
          <div className="inc-card">
            <h4><TrendingUp size={16} /> Direct Member Registration</h4>
            <div className="rate">10% / 5%</div>
            <div className="sub">First 30 days: Agent 10%, Foundation 90% · After 30 days: Agent 5%, Foundation 95% · No Member cap</div>
          </div>
          <div className="inc-card">
            <h4><Network size={16} /> Parent Agent Network (Registration)</h4>
            <div className="rate">1%</div>
            <div className="sub">Parent Agent receives 1% on all Sub-Agent Member registrations</div>
          </div>
          <div className="inc-card">
            <h4><Users size={16} /> Sub-Agent Member Registration</h4>
            <div className="rate">9% / 4%</div>
            <div className="sub">First 30 days: Members 1-20 at 9%, Members 21+ at 4% · Parent 1% · Foundation 90%/95% · After 30 days: Sub-Agent 4%, Parent 1%, Foundation 95%</div>
          </div>
          <div className="inc-card">
            <h4><CheckCircle2 size={16} /> Initial Sub-Agent Registration</h4>
            <div className="rate">9%</div>
            <div className="sub">New Sub-Agent 9% · Parent Agent 1% · Foundation 90% · One-time only</div>
          </div>
          <div className="inc-card">
            <h4><TrendingUp size={16} /> Direct Agent Collection</h4>
            <div className="rate">5% / 2.5%</div>
            <div className="sub">First 30 days: Agent 5%, Foundation 95% · After 30 days: Agent 2.5%, Foundation 97.5%</div>
          </div>
          <div className="inc-card">
            <h4><Network size={16} /> Parent Agent Network (Collection)</h4>
            <div className="rate">1%</div>
            <div className="sub">Parent Agent receives additional 1% on Sub-Agent collections</div>
          </div>
          <div className="inc-card">
            <h4><Users size={16} /> Sub-Agent Collection</h4>
            <div className="rate">5% / 2.5%</div>
            <div className="sub">First 30 days: Sub-Agent 5%, Parent 1%, Foundation 94% · After 30 days: Sub-Agent 2.5%, Parent 1%, Foundation 96.5% · No 20-Member threshold</div>
          </div>
        </div>

        <div className="wallet-grid" style={{ marginTop: 16 }}>
          <div className="wallet-card"><span className="label">Lifetime Earnings</span><span className="amount">{fmt(lifetime)}</span><span className="desc">All-time earned incentives</span></div>
          <div className="wallet-card"><span className="label">Pending</span><span className="amount">{fmt(pending)}</span><span className="desc">Awaiting verification/approval</span></div>
          <div className="wallet-card"><span className="label">Approved</span><span className="amount">{fmt(approved)}</span><span className="desc">Approved, not yet withdrawn</span></div>
          <div className="wallet-card"><span className="label">Members</span><span className="amount">{summary.length}</span><span className="desc">Incentive records in view</span></div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel incentive-approval-requests">
      <header className="panel-header">
        <h2>Incentive Approval Center</h2>
        <div className="header-actions">
          <button className="secondary" onClick={exportCsv}><Download size={15} /> Export CSV</button>
          <button className="secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>

      <div className="count-row">
        <div className="count-chip"><div className="n">{count("PENDING")}</div><div className="l">Pending Review</div></div>
        <div className="count-chip"><div className="n">{count("APPROVED")}</div><div className="l">Approved</div></div>
        <div className="count-chip"><div className="n">{count("REJECTED")}</div><div className="l">Rejected</div></div>
        <div className="count-chip"><div className="n">{summary.length}</div><div className="l">Total Records</div></div>
      </div>

      <div className="filters">
        <div className="filter-group"><div className="agent-search"><Search size={16} /><input type="search" placeholder="Search requests…" value={search} onChange={e => setSearch(e.target.value)} /></div></div>
      </div>

      <div className="table-container">
        {loading ? <div className="loading">Loading…</div> : error ? <div className="error" role="alert">{error}</div> : filtered.length === 0 ? (
          <div className="empty-state"><p>No incentive requests found.</p></div>
        ) : (
          <>
            <table className="data-table">
              <thead><tr><th>Requester</th><th>Reference</th><th>Type</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id}>
                    <td>{r.source_name || "—"}</td>
                    <td>{r.membership_number || r.id?.slice(0, 8) || "—"}</td>
                    <td>{r.entry_type}</td>
                    <td>{fmt(r.amount)}</td>
                    <td>{fmtDate(r.created_at)}</td>
                    <td><span className={`badge ${r.status === "APPROVED" ? "success" : r.status === "PENDING" ? "warning" : r.status === "REJECTED" ? "danger" : "info"}`}>{r.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination">
              <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))} ({total} total)</span>
              <button className="secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <button className="secondary" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default IncentiveApprovalRequests;