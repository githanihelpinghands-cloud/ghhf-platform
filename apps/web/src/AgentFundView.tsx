import React, { useEffect, useState } from "react";
import { RefreshCw, Download, Wallet, TrendingUp, Banknote, Clock, CheckCircle2, XCircle, FileText } from "lucide-react";

interface AgentFundViewProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function AgentFundView({ request, onRefresh }: AgentFundViewProps) {
  const [fund, setFund] = useState<any>(null);
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const generation = React.useRef(0);
  const load = async () => {
    const current = ++generation.current;
    setLoading(true); setError(""); setUnavailable(false);
    try {
      const params = new URLSearchParams({ pageSize: "100", ...(status && { status }), ...(from && { from }), ...(to && { to }) });
      const [f, c] = await Promise.all([
        request("/api/agent/fund"),
        request(`/api/agent/collections?${params}`),
      ]);
      if (current !== generation.current) return;
      if (!f) { setUnavailable(true); setFund(null); } else setFund(f);
      setCollections(c.rows || []);
    } catch (e: any) {
      if (current !== generation.current) return;
      setFund(null); setCollections([]); setUnavailable(true); setError(e.message || "Balance unavailable");
    } finally { if (current === generation.current) setLoading(false); }
  };

  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => { generation.current++; window.removeEventListener("focus", load); };
  }, [request, status, from, to]);

  const money = (v: any) => {
    if (v === null || v === undefined || v === "") return null; // unconfigured
    const n = typeof v === "string" ? parseFloat(v) : v;
    if (!isFinite(n)) return "unavailable";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
  };
  const fmtDate = (d: string) => d ? new Date(d).toLocaleDateString("en-IN", {timeZone:"Asia/Kolkata"}) : "—";
  const walletCard = (label: string, value: any, icon: any) => {
    const Icon = icon;
    const m = money(value);
    return (
      <div className="wallet-card" key={label}>
        <span className="label"><Icon size={14} /> {label}</span>
        {m === null ? <span className="amount balance-unavailable">Awaiting Activation</span>
          : m === "unavailable" ? <span className="amount balance-unavailable">Balance Unavailable</span>
          : <span className="amount">{m}</span>}
      </div>
    );
  };

  const exportCsv = () => {
    const rows = [["Reference", "Amount", "Category", "Status", "Date"], ...collections.map(c => [c.reference, c.amount, c.category, c.status, c.collected_at])];
    const csv = rows.map(r => r.map(x => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "fund-history.csv"; a.click();
  };

  const summary = fund?.collection_summary;
  if (loading) return <div className="loading">Loading fund data…</div>;

  return (
    <section className="panel agent-fund-view">
      <header className="panel-header">
        <h2>Fund Management</h2>
        <div className="header-actions">
          <button className="secondary" onClick={exportCsv}><Download size={15} /> Export CSV</button>
          <button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>

      {unavailable && <div className="error" role="alert">Balance Unavailable — we couldn’t verify fund data. <button className="secondary" onClick={load}>Retry</button></div>}
      {error && unavailable && <div className="form-error">{error}</div>}

      <div className="wallet-grid">
        {walletCard("Fund Wallet", fund?.total_fund, Wallet)}
        {walletCard("Income Wallet", undefined, TrendingUp)}
        {walletCard("Payout Wallet", undefined, Banknote)}
        {walletCard("Withdrawal Wallet", undefined, Clock)}
      </div>

      <div className="section-header"><h4>My collections · All time</h4></div>
      <div className="wallet-grid">
        <div className="wallet-card"><span className="label">Collection count</span><span className="amount">{summary?.totalCount ?? "—"}</span></div>
        {walletCard("Total submitted", summary?.totalSubmitted, Banknote)}
        {walletCard("Pending", summary?.pendingAmount, Clock)}
        {walletCard("Verified", summary?.verifiedAmount, CheckCircle2)}
        {walletCard("Approved", summary?.approvedAmount, CheckCircle2)}
        {walletCard("Rejected", summary?.rejectedAmount, XCircle)}
      </div>

      <div className="inc-notice" style={{ marginTop: 16 }}>
        <FileText size={15} /> Fund requests and wallet transfers are awaiting financial activation. Income, Payout and Withdrawal wallets are not yet configured.
      </div>

      <div className="section-header"><h4>Fund History · Includes assigned custody</h4></div>
      <div className="filters">
        <div className="filter-group"><select aria-label="Collection status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{["PENDING","VERIFIED","APPROVED","REJECTED"].map(s => <option key={s}>{s}</option>)}</select></div>
        <div className="filter-group"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="filter-group"><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>
      <div className="table-container">
        {collections.length === 0 ? (
          <div className="empty-state"><p>{unavailable ? "History unavailable." : "No fund transactions found."}</p></div>
        ) : (
          <table className="data-table">
            <thead><tr><th>Reference</th><th>Amount</th><th>Category</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {collections.map(c => (
                <tr key={c.id}>
                  <td>{c.reference || "—"}</td>
                  <td>{money(c.amount) ?? "—"}</td>
                  <td>{c.category || "—"}</td>
                  <td><span className={`badge ${c.status === "APPROVED" ? "success" : c.status === "PENDING" ? "warning" : c.status === "REJECTED" ? "danger" : "info"}`}>{c.status || "—"}</span></td>
                  <td>{fmtDate(c.collected_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default AgentFundView;