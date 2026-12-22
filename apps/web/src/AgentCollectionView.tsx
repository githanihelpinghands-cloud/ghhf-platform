import {useLocation} from "react-router-dom";
import {Overlay} from "./Overlay";
import React, { useEffect, useRef, useState } from "react";

interface AgentCollectionViewProps {
  request: any;
  user: {full_name?: string; agent_number?: string} | null;
  onRefresh: () => void;
}

function currentLocalTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0,16);
}

export function AgentCollectionView({ request, user, onRefresh }: AgentCollectionViewProps) {
  const record=new URLSearchParams(useLocation().search).get("record");
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState(""); // all, PENDING, VERIFIED, APPROVED, REJECTED
  const [search, setSearch] = useState("");
  const [showAddCollection, setShowAddCollection] = useState(false);
  const [formData, setFormData] = useState({
    payer_id: "",
    donor_name: "",
    amount: "",
    category: "",
    payment_method: "CASH",
    payment_reference: "",
    collected_at: currentLocalTime(),
    description: ""
  });
  const [evidence, setEvidence] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const submission = useRef({body: "", key: ""});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [payers, setPayers] = useState<any[]>([]);
  const [payerSearch, setPayerSearch] = useState("");
  const [payerError, setPayerError] = useState("");
  const selectedPayer = useRef<any>(null);

  const fetchCollections = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        ...(record && {record}),
        pageSize: pageSize.toString(),
        ...(status && { status }),
        ...(search && { q: search })
      });
      const result = await request(`/api/agent/collections?${params}`);
      setCollections(result.rows);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message || "Failed to load collections");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCollections();
  }, [page, status, search, record]);

  useEffect(() => {
    if (!showAddCollection) return;
    const controller = new AbortController();
    setPayerError("");
    const params = new URLSearchParams({type:"all",pageSize:"100",q:payerSearch});
    request("/api/agent/members?" + params,{signal:controller.signal})
      .then((result:any) => { if (!controller.signal.aborted) setPayers(result.rows); })
      .catch((error:Error) => { if (!controller.signal.aborted) setPayerError(error.message); });
    return () => controller.abort();
  }, [showAddCollection, payerSearch, request]);

  const handleAddCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError("");
    try {
      async function encode(file: File | null) {
        if (!file) return undefined;
        if (file.size > 2_625_000) throw new Error("Each attachment must be at most 2.5 MiB.");
        const data_base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error("Unable to read " + file.name));
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(file);
        });
        return {original_name: file.name, mime_type: file.type, data_base64};
      }
      const body = JSON.stringify({...formData, payer_id: formData.payer_id || undefined,
        collected_at: new Date(formData.collected_at).toISOString(), evidence: await encode(evidence), photo: await encode(photo)});
      if (submission.current.body !== body) submission.current = {body, key: crypto.randomUUID()};
      await request("/api/agent/collections", {method: "POST", body, headers: {"Idempotency-Key": submission.current.key}});
      submission.current = {body: "", key: ""};
      setEvidence(null); setPhoto(null); setPayerSearch(""); selectedPayer.current=null;
      setShowAddCollection(false);
      setFormData({
        payer_id: "",
        donor_name: "",
        amount: "",
        category: "",
        payment_method: "CASH",
        payment_reference: "",
        collected_at: currentLocalTime(),
        description: ""
      });
      fetchCollections();
      onRefresh();
    } catch (err: any) {
      setFormError(err.message || "Failed to add collection");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-IN");
  };

  const formatCurrency = (value: number | string) => {
    if (value === null || value === undefined || value === "") return "—";
    const num = typeof value === "string" ? parseFloat(value) : value;
    if (!isFinite(num)) return "—";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(num);
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      PENDING: "warning",
      VERIFIED: "info",
      APPROVED: "success",
      REJECTED: "danger",
      CANCELLED: "default"
    };
    return <span className={`badge ${colors[status] || "default"}`}>{status}</span>;
  };

  const statusTabs = [
    { value: "", label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "VERIFIED", label: "Verified" },
    { value: "APPROVED", label: "Approved" },
    { value: "REJECTED", label: "Rejected" }
  ];

  return (
    <section className="panel agent-collection-view">
      <header className="panel-header">
        <h2>Collection</h2>
        <div className="header-actions">
          <button className="primary" onClick={() => { setFormError(""); setShowAddCollection(true); }}>➕ Add Collection</button>
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      {/* Status Filter Tabs */}
      <div className="filter-tabs">
        {statusTabs.map(tab => (
          <button
            key={tab.value}
            className={status === tab.value ? "active" : ""}
            onClick={() => { setStatus(tab.value); setPage(1); }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="filters">
        <div className="filter-group">
          <input
            type="search"
            placeholder="Search by reference, category, donor name..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      {/* Collections Table */}
      <div className="table-container">
        {loading ? (
          <div className="loading">Loading collections...</div>
        ) : error ? (
          <div className="error" role="alert">{error}</div>
        ) : collections.length === 0 ? (
          <div className="empty-state">
            <p>No collections found.</p>
            <button className="primary" onClick={() => { setFormError(""); setShowAddCollection(true); }}>Add First Collection</button>
          </div>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Collector</th>
                  <th>Payer/Donor</th>
                  <th>Amount</th>
                  <th>Category</th>
                  <th>Payment Method</th>
                  <th>Payment Ref</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Review Reason</th>
                </tr>
              </thead>
              <tbody>
                {collections.map(c => (
                  <tr key={c.id}>
                    <td>{c.reference}</td>
                    <td>{c.collector_id}</td>
                    <td>{c.donor_name || c.payer_id || "—"}</td>
                    <td>{formatCurrency(c.amount)}</td>
                    <td>{c.category}</td>
                    <td>{c.payment_method}</td>
                    <td>{c.payment_reference || "—"}</td>
                    <td>{formatDate(c.collected_at)}</td>
                    <td>{getStatusBadge(c.status)}</td>
                    <td>{c.review_reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination">
              <span>Page {page} of {Math.ceil(total / pageSize)} ({total} total)</span>
              <button className="secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <button className="secondary" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </>
        )}
      </div>

      {/* Add Collection Modal */}
      {showAddCollection && (
        <Overlay label="Add new collection" busy={submitting} onClose={() => setShowAddCollection(false)}>
          <div className="drawer">
            <header>
              <h3>Add New Collection</h3>
              <button type="button" className="secondary" aria-label="Close form" onClick={() => setShowAddCollection(false)}>Close</button>
            </header>
            <form className="overlay-form" onSubmit={handleAddCollection}>
              <div className="overlay-form-body form-grid">
                <div className="form-group">
                  <label>Category *</label>
                  <select required value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                    <option value="">Select Category</option>
                    <option value="REGISTRATION">Initial membership fee</option>
                    <option value="RENEWAL">Membership renewal</option>
                    <option value="REGULAR">Regular collection</option>
                    <option value="RECURRING">Recurring collection</option>
                    <option value="DONATION">Donation</option>
                    <option value="DEATH_DONATION">Death Donation</option>
                    <option value="KANYA_DONATION">Kanya Donation</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Payment Method *</label>
                  <select required value={formData.payment_method} onChange={e => setFormData({...formData, payment_method: e.target.value})}>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="UPI_RECORDED">UPI (Recorded)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Amount *</label>
                  <input type="number" step="0.01" min="0.01" required value={formData.amount} onChange={e => setFormData({...formData, amount: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Collector</label>
                  <p>{user?.full_name} {user?.agent_number && "(" + user.agent_number + ")"}</p>
                </div>
                <div className="form-group">
                  <label>Find a member<input type="search" value={payerSearch} onChange={e=>setPayerSearch(e.target.value)} placeholder="Name or membership number"/></label>
                  {payerError&&<p role="alert">{payerError}</p>}
                  <label>Payer
                  <select value={formData.payer_id} onChange={e => {
                    selectedPayer.current=payers.find(p=>p.member_id===e.target.value) ?? null;
                    setFormData({...formData, payer_id:e.target.value});
                  }}>
                    <option value="">External payer</option>
                    {selectedPayer.current&&!payers.some(p=>p.member_id===selectedPayer.current.member_id)&&<option value={selectedPayer.current.member_id}>{selectedPayer.current.member_name}</option>}
                    {payers.map((p: any) => <option key={p.member_id} value={p.member_id}>{p.member_name} ({p.membership_number})</option>)}
                  </select></label>
                </div>
                <div className="form-group">
                  <label>Donor Name (External)</label>
                  <input type="text" required={!formData.payer_id} disabled={!!formData.payer_id} value={formData.donor_name} onChange={e => setFormData({...formData, donor_name: e.target.value})} placeholder="For non-member donors" />
                </div>
                <div className="form-group">
                  <label>Payment Reference</label>
                  <input type="text" required={formData.payment_method !== "CASH"} value={formData.payment_reference} onChange={e => setFormData({...formData, payment_reference: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Collection Date *</label>
                  <input type="datetime-local" required value={formData.collected_at} onChange={e => setFormData({...formData, collected_at: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <textarea value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} rows={2} />
                </div>
                <label>Payment evidence<input type="file" required accept="application/pdf,image/jpeg,image/png" onChange={e => setEvidence(e.target.files?.[0] || null)} /></label>
                <label>Payer photograph<input type="file" required={!formData.payer_id} accept="image/jpeg,image/png" onChange={e => setPhoto(e.target.files?.[0] || null)} />
                  <small>An approved member photograph can be used when no file is selected.</small></label>
                {formError && <p role="alert" className="form-error">{formError}</p>}
              </div>
              <div className="m05-form-actions">
                <button type="button" className="secondary" onClick={() => setShowAddCollection(false)}>Cancel</button>
                <button type="submit" className="primary" disabled={submitting}>
                  {submitting ? "Adding..." : "Add Collection"}
                </button>
              </div>
            </form>
          </div>
        </Overlay>
      )}
    </section>
  );
}
