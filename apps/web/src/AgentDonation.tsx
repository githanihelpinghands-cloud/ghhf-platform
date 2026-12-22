import {useLocation} from "react-router-dom";
import React, { useEffect, useState } from "react";
import { PlusCircle, FileText, Megaphone, TrendingUp, History, RefreshCw, Download, Search, Upload } from "lucide-react";

interface Props { request: any; token: string; onRefresh: () => void; }

const M17 = "/api/master17";

function inr(v: any): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? parseFloat(v) : v;
  if (!isFinite(n)) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
}
const fmtDate = (d: any) => (d ? new Date(d).toLocaleDateString("en-IN") : "—");
const statusBadge = (s: string) => {
  const m: Record<string, string> = { DRAFT: "default", PENDING: "warning", APPROVED: "success", REJECTED: "danger", ACTIVE: "success", COMPLETED: "info", CANCELLED: "default" };
  return <span className={`badge ${m[s] || "default"}`}>{s}</span>;
};

export function RaiseDonationRequest({ request, onRefresh }: Props) {
  const [form, setForm] = useState({ title: "", purpose: "", description: "", requested_amount: "", starts_at: "", ends_at: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [fileSaved, setFileSaved] = useState(false);
  const set = (k: string, v: string) => { if (!draftId) setForm(f => ({ ...f, [k]: v })); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(""); setMsg("");
    try {
      let id = draftId;
      if (!id) {
        const created = await request(M17 + "/donations/requests", {
          method: "POST",
          body: JSON.stringify({ ...form, starts_at: new Date(form.starts_at).toISOString(), ends_at: new Date(form.ends_at).toISOString() }),
        });
        id = created.id as string;
        setDraftId(id);
      }
      if (file && !fileSaved) {
        const data_base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("Unable to read supporting file"));
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(file);
        });
        await request(M17 + "/donations/requests/" + id + "/files", {
          method: "POST", body: JSON.stringify({original_name: file.name, mime_type: file.type, data_base64}),
        });
        setFileSaved(true);
      }
      const submitted = await request(M17 + "/donations/requests/" + id + "/submit", {method: "POST", body: "{}"});
      if (submitted.status !== "PENDING") throw new Error("Check the current status in My Donation Requests.");
      setDraftId(null);
      setFileSaved(false);
      setMsg("Donation request submitted for ADMIN approval.");
      setForm({ title: "", purpose: "", description: "", requested_amount: "", starts_at: "", ends_at: "" });
      setFile(null);
      onRefresh();
    } catch (e: any) { setErr(e.message || "Failed to submit"); } finally { setBusy(false); }
  };
  return (
    <section className="panel">
      <header className="panel-header"><h2><PlusCircle size={18} /> Raise Donation Request</h2></header>
      <p className="form-hint">Submit a fundraising request. ADMIN reviews and activates campaigns; Agents cannot select the audience or approve their own request.</p>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="form-group"><label>Campaign Title *</label><input required value={form.title} onChange={e => set("title", e.target.value)} maxLength={200} /></div>
          <div className="form-group"><label>Purpose *</label><input required value={form.purpose} onChange={e => set("purpose", e.target.value)} maxLength={1000} /></div>
          <div className="form-group"><label>Target Amount (INR) *</label><input type="number" step="0.01" min="0.01" required value={form.requested_amount} onChange={e => set("requested_amount", e.target.value)} /></div>
          <div className="form-group"><label>Starts At *</label><input type="datetime-local" required value={form.starts_at} onChange={e => set("starts_at", e.target.value)} /></div>
          <div className="form-group"><label>Ends At *</label><input type="datetime-local" required value={form.ends_at} onChange={e => set("ends_at", e.target.value)} /></div>
          <div className="form-group"><label>Supporting Document / Photo</label><input type="file" disabled={busy || fileSaved} accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setFile(e.target.files?.[0] || null)} /></div>
        </div>
        <div className="form-group"><label>Description *</label><textarea required rows={4} value={form.description} onChange={e => set("description", e.target.value)} maxLength={10000} /></div>
        {err && <div className="form-error">{err}</div>}
        {msg && <div className="form-hint">{msg}</div>}
        <div className="form-actions"><button className="primary" disabled={busy}><Upload size={15} /> {busy ? "Submitting…" : "Submit Request"}</button></div>
      </form>
    </section>
  );
}

export function MyDonationRequests({ request }: Props) {
  const record=new URLSearchParams(useLocation().search).get("record");
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const load = async () => {
    setLoading(true); setErr("");
    try {
      const p = new URLSearchParams({ page: String(page), pageSize: "25", ...(status && { status }), ...(q && { q }), ...(record && {record}) });
      const r = await request(`${M17}/donations/requests?${p}`);
      setRows(r.rows || []); setTotal(r.total || 0);
    } catch (e: any) { setErr(e.message || "Failed"); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [page, status, q, record]);
  const [submittingDraft, setSubmittingDraft] = useState(false);
  async function submitDraft(id: string) {
    if (!window.confirm("Submit this saved draft for Admin review?")) return;
    setSubmittingDraft(true);
    setErr("");
    try {
      await request(M17 + "/donations/requests/" + id + "/submit", {method: "POST", body: "{}"});
      await load();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Unable to submit the draft");
    } finally { setSubmittingDraft(false); }
  }
  const exportCsv = () => {
    const data = [["ID", "Title", "Amount", "Status", "Submitted"], ...rows.map(r => [r.id, r.title, r.requested_amount, r.status, r.submitted_at])];
    const csv = data.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "my-donation-requests.csv"; a.click();
  };
  return (
    <section className="panel">
      <header className="panel-header"><h2><FileText size={18} /> My Donation Requests</h2><div className="header-actions"><button className="secondary" onClick={exportCsv}><Download size={15} /> CSV</button><button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div></header>
      <div className="filters">
        <div className="filter-group"><div className="agent-search"><Search size={16} /><input placeholder="Search…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} /></div></div>
        <div className="filter-group"><select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{["DRAFT","PENDING","APPROVED","REJECTED"].map(s => <option key={s}>{s}</option>)}</select></div>
      </div>
      {loading ? <div className="loading">Loading…</div> : err ? <div className="error">{err}</div> : rows.length === 0 ? <div className="empty-state">No donation requests yet.</div> : (
        <div className="table-container"><table className="data-table"><thead><tr><th>Title</th><th>Amount</th><th>Status</th><th>Submitted</th><th>Approved</th><th>Reason</th></tr></thead><tbody>
          {rows.map(r => <tr key={r.id}><td>{r.title}</td><td>{inr(r.requested_amount)}</td><td>{statusBadge(r.status)}{r.status === "DRAFT" && <button className="secondary" disabled={submittingDraft} onClick={() => submitDraft(r.id)}>Submit draft</button>}</td><td>{fmtDate(r.submitted_at)}</td><td>{fmtDate(r.approved_at)}</td><td>{r.decision_reason || "—"}</td></tr>)}
        </tbody></table><div className="pagination"><span>Page {page} ({total} total)</span><button className="secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Prev</button><button className="secondary" disabled={page*25>=total} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
      )}
    </section>
  );
}

export function ActiveDonationCampaigns({ request }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const load = async () => {
    setLoading(true); setErr("");
    try { const r = await request(`${M17}/donations/campaigns`); setRows(r.rows || r || []); } catch (e: any) { setErr(e.message || "Failed"); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  return (
    <section className="panel">
      <header className="panel-header"><h2><Megaphone size={18} /> Active Donation Campaigns</h2><div className="header-actions"><button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div></header>
      {loading ? <div className="loading">Loading…</div> : err ? <div className="error">{err}</div> : rows.length === 0 ? <div className="empty-state">No active campaigns.</div> : (
        <div className="ao-charts">{rows.map(c => {
          const target = parseFloat(c.target_amount) || 0; const raised = parseFloat(c.approved_amount ?? c.raised_amount) || 0; const pct = target > 0 ? Math.min(100, (raised / target) * 100) : 0;
          return <div className="ao-panel" key={c.id}><div className="ao-panel-head"><h3>{c.title}</h3>{statusBadge(c.status)}</div><p className="form-hint">{c.purpose}</p><div className="progress-bar"><span style={{ width: `${pct}%` }} /></div><div className="ao-status-grid" style={{ marginTop: 10 }}><div><span>Raised</span><strong>{inr(raised)}</strong></div><div><span>Target</span><strong>{inr(target)}</strong></div><div><span>Remaining</span><strong>{inr(Math.max(0, target - raised))}</strong></div><div><span>Deadline</span><strong>{fmtDate(c.ends_at)}</strong></div></div></div>;
        })}</div>
      )}
    </section>
  );
}

export function DonationProgress({ request }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const load = async () => {
    setLoading(true); setErr("");
    try { const r = await request(`${M17}/donations/requests?pageSize=100`); setRows(r.rows || []); } catch (e: any) { setErr(e.message || "Failed"); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const count = (s: string) => rows.filter(r => r.status === s).length;
  const totalAmount = rows.filter(r => r.status === "APPROVED").reduce((a, r) => a + (parseFloat(r.requested_amount) || 0), 0);
  return (
    <section className="panel">
      <header className="panel-header"><h2><TrendingUp size={18} /> Donation Progress</h2><div className="header-actions"><button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div></header>
      {loading ? <div className="loading">Loading…</div> : err ? <div className="error">{err}</div> : (
        <div className="ao-kpis">
          {[{ l: "Total Requests", v: rows.length }, { l: "Pending", v: count("PENDING") }, { l: "Approved", v: count("APPROVED") }, { l: "Rejected", v: count("REJECTED") }].map(k => <div className="ao-kpi teal" key={k.l}><div className="ao-kpi-body"><span className="ao-kpi-label">{k.l}</span><span className="ao-kpi-value">{k.v}</span></div></div>)}
        </div>
      )}
      <div className="inc-notice" style={{ marginTop: 12 }}>Total approved request value: {inr(totalAmount)}. Campaign donations are not Agent incentive earnings.</div>
    </section>
  );
}

export function DonationHistory({ request }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const load = async () => {
    setLoading(true); setErr("");
    try { const r = await request(`${M17}/donations/requests?pageSize=100`); setRows(r.rows || []); } catch (e: any) { setErr(e.message || "Failed"); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const exportCsv = () => {
    const data = [["Title", "Amount", "Status", "Submitted", "Approved"], ...rows.map(r => [r.title, r.requested_amount, r.status, r.submitted_at, r.approved_at])];
    const csv = data.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "donation-history.csv"; a.click();
  };
  return (
    <section className="panel">
      <header className="panel-header"><h2><History size={18} /> Donation History</h2><div className="header-actions"><button className="secondary" onClick={exportCsv}><Download size={15} /> CSV</button><button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div></header>
      {loading ? <div className="loading">Loading…</div> : err ? <div className="error">{err}</div> : rows.length === 0 ? <div className="empty-state">No donation history.</div> : (
        <div className="table-container"><table className="data-table"><thead><tr><th>Title</th><th>Amount</th><th>Status</th><th>Submitted</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td>{r.title}</td><td>{inr(r.requested_amount)}</td><td>{statusBadge(r.status)}</td><td>{fmtDate(r.submitted_at)}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}