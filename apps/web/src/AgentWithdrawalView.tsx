import React, { useEffect, useState } from "react";
import {RefreshCw,Eye,FilePlus,X,Check,ArrowRight} from "lucide-react";

interface AgentWithdrawalViewProps {
  request: any;
  parent?: boolean; token: string;
  onRefresh: () => void; onOpenWallet?:()=>void;
}

export function AgentWithdrawalView({ request, parent:canReviewNetwork, onRefresh,onOpenWallet }: AgentWithdrawalViewProps) {
  const [showNetwork,setShowNetwork]=useState(false);
  const parent=!!canReviewNetwork&&showNetwork;
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("");
  const [showSubmitWithdrawal, setShowSubmitWithdrawal] = useState(false);
  const [formData, setFormData] = useState({
    requested_amount: "",
    reason: "",
    bank_name: "",
    bank_branch: "",
    account_holder_name: "",
    account_number: "",
    ifsc_code: ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [requestKey,setKey]=useState(()=>crypto.randomUUID());
  const [selectedWithdrawal, setSelectedWithdrawal] = useState<any>(null);

  const fetchWithdrawals = async () => {
    setLoading(true);
    setError("");
    try {
      const endpoint = parent ? "/api/agent/sub-agents/withdrawal-requests" : "/api/agent/withdrawal";
      // For Agent viewing sub-agent withdrawals: /api/agent/sub-agents/withdrawal-requests
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
        ...(status && { status })
      });
      const result = await request(`${endpoint}?${params}`);
      setWithdrawals(result.rows);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message || "Failed to load withdrawals");
    } finally {
      setLoading(false);
    }
  };










  useEffect(() => {
    fetchWithdrawals();

  }, [page, status,parent]);

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const files=new FormData(e.currentTarget as HTMLFormElement);
      const documents:Record<string,string>={};
      let size=0;
      for(const type of ["PAN_CARD","AADHAAR_CARD","BANK_ACCOUNT"]){
        const file=files.get(type);
        if(!(file instanceof File)||!file.size||file.size>5242880||(size+=file.size)>5800000) throw Error("Select three documents within the upload limits.");
        documents[type]=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(",")[1]);
          reader.onerror=()=>reject(Error("Cannot read document"));
          reader.readAsDataURL(file);
        });
      }
      await request("/api/agent/withdrawal", {
        method: "POST",
        body: JSON.stringify({
          request_key:requestKey, documents,
          requested_amount: parseFloat(formData.requested_amount),
          reason: formData.reason,
          bank_name: formData.bank_name,
          bank_branch: formData.bank_branch,
          account_holder_name: formData.account_holder_name,
          account_number: formData.account_number,
          ifsc_code: formData.ifsc_code
        })
      });
      setKey(crypto.randomUUID());
      setShowSubmitWithdrawal(false);
      setFormData({
        requested_amount: "",
        reason: "",
        bank_name: "",
        bank_branch: "",
        account_holder_name: "",
        account_number: "",
        ifsc_code: ""
      });
      fetchWithdrawals();
      onRefresh();
    } catch (err: any) {
      setError(err.message || "Failed to submit withdrawal request");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewWithdrawal = async (withdrawalId: string) => {
    try {
      const result = await request(`/api/agent/withdrawal/${withdrawalId}/audit`);
      setSelectedWithdrawal({ ...withdrawals.find(w => w.id === withdrawalId), audit: result });
    } catch (err: any) {
      alert(err.message || "Failed to load withdrawal details");
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "\u2014";
    return new Date(dateStr).toLocaleDateString("en-IN");
  };

  const formatCurrency = (value: number | string) => {
    if (value === null || value === undefined || value === "") return "\u2014";
    const num = typeof value === "string" ? parseFloat(value) : value;
    if (!isFinite(num)) return "\u2014";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(num);
  };

  const getStatusBadge = (status: string, ownWallet = false) => {
    const colors: Record<string, string> = {
      SUBMITTED: "info",
      PARENT_REVIEW: "warning",
      ADMIN_REVIEW: "warning",
      ADMIN_APPROVED: "success",
      ADMIN_REJECTED: "danger",
      PARENT_FINAL_APPROVAL: "warning",
      PARENT_FINAL_REJECTED: "danger",
      APPROVED_FOR_PAYMENT: "success",
      PAID: "success",
      CANCELLED: "default"
    };
    return <span className={`badge ${colors[status] || "default"}`}>{ownWallet && status === "SUBMITTED" ? "Pending Review" : ownWallet && status === "ADMIN_APPROVED" ? "Approved \u2014 Awaiting Manual Payment" : status}</span>;
  };

  const getWorkflowStep = (status: string, ownWallet = false) => {
    const steps = ownWallet ? [{key:"SUBMITTED",label:"Pending Review"},{key:"ADMIN_APPROVED",label:"Approved \u2014 Awaiting Manual Payment"},{key:"PAID",label:"Paid"}] : [
      { key: "SUBMITTED", label: "Submitted by Sub-Agent" },
      { key: "PARENT_REVIEW", label: "Parent Agent Review" },
      { key: "ADMIN_REVIEW", label: "ADMIN Review" },
      { key: "ADMIN_APPROVED", label: "ADMIN Approved" },
      { key: "PARENT_FINAL_APPROVAL", label: "Parent Agent Final Approval" },
      { key: "APPROVED_FOR_PAYMENT", label: "Approved for Payment" },
      { key: "PAID", label: "Paid" }
    ];
    const currentIndex = steps.findIndex(s => s.key === status);
    return steps.map((step, index) => (
      <div key={step.key} className={`workflow-step ${index <= currentIndex ? "completed" : ""} ${index === currentIndex ? "current" : ""}`}>
        <div className="step-marker">{index <= currentIndex ? <Check size={16} aria-hidden="true"/> : index + 1}</div>
        <div className="step-label">{step.label}</div>
      </div>
    ));
  };

  return (
    <section className="panel agent-withdrawal-view">
      <header className="panel-header">
        <h2>{parent?"Sub-Agent Withdrawal Requests":"My Withdrawal History"}</h2>{canReviewNetwork&&<div role="group" aria-label="Withdrawal scope" style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}><button type="button" aria-pressed={!parent} onClick={()=>{setShowNetwork(false);setPage(1)}}>My withdrawals</button><button type="button" aria-pressed={parent} onClick={()=>{setShowNetwork(true);setPage(1)}}>Sub-Agent requests</button></div>}
        <div className="header-actions">
{canReviewNetwork&&!parent&&<button className="primary" onClick={onOpenWallet}>Request Withdrawal</button>}
{!canReviewNetwork&&!parent && (<button type="button" className="primary" onClick={()=>setShowSubmitWithdrawal(true)}><FilePlus size={16} aria-hidden="true"/> Submit Withdrawal Request</button>)}
          <button type="button" className="secondary" aria-label="Refresh withdrawals" onClick={()=>{void fetchWithdrawals();onRefresh()}}><RefreshCw size={16} aria-hidden="true"/> Refresh</button>
        </div>
      </header>

      {!parent&&canReviewNetwork&&<p>Agent own-wallet requests go directly to ADMIN. Approved requests await manual payment.</p>}
      {/* Workflow Explanation */}
      {(!canReviewNetwork||parent)&&<div className="workflow-info">
        <h4>Withdrawal Approval Workflow</h4>
        <div className="workflow-steps">
          <div className="workflow-step completed"><div className="step-marker">1</div><div className="step-label">Sub-Agent Submits Request</div></div>
          <div className="workflow-arrow"><ArrowRight size={16} aria-hidden="true"/></div>
          <div className="workflow-step"><div className="step-marker">2</div><div className="step-label">Parent Agent Reviews & Forwards to ADMIN</div></div>
          <div className="workflow-arrow"><ArrowRight size={16} aria-hidden="true"/></div>
          <div className="workflow-step"><div className="step-marker">3</div><div className="step-label">ADMIN Verifies & Approves/Rejects</div></div>
          <div className="workflow-arrow"><ArrowRight size={16} aria-hidden="true"/></div>
          <div className="workflow-step"><div className="step-marker">4</div><div className="step-label">Parent Agent Final Approval</div></div>
          <div className="workflow-arrow"><ArrowRight size={16} aria-hidden="true"/></div>
          <div className="workflow-step"><div className="step-marker">5</div><div className="step-label">Payment Processing</div></div>
        </div>
        <p className="workflow-note"><strong>Note:</strong> Parent Agent cannot give final approval before ADMIN approval. Final approval is not payment completion.</p>
      </div>}
      {/* Status Filter Tabs */}
      <div className="filter-tabs">
        <button 
          className={status === "" ? "active" : ""} 
          onClick={() => { setStatus(""); setPage(1); }}
        >All</button>
        <button 
          className={status === "SUBMITTED" ? "active" : ""} 
          onClick={() => { setStatus("SUBMITTED"); setPage(1); }}
        >Submitted</button>
        <button 
          className={status === "PARENT_REVIEW" ? "active" : ""} 
          onClick={() => { setStatus("PARENT_REVIEW"); setPage(1); }}
        >Parent Review</button>
        <button 
          className={status === "ADMIN_REVIEW" ? "active" : ""} 
          onClick={() => { setStatus("ADMIN_REVIEW"); setPage(1); }}
        >ADMIN Review</button>
        <button 
          className={status === "ADMIN_APPROVED" ? "active" : ""} 
          onClick={() => { setStatus("ADMIN_APPROVED"); setPage(1); }}
        >ADMIN Approved</button>
        <button 
          className={status === "APPROVED_FOR_PAYMENT" ? "active" : ""} 
          onClick={() => { setStatus("APPROVED_FOR_PAYMENT"); setPage(1); }}
        >Ready for Payment</button>
        <button 
          className={status === "PAID" ? "active" : ""} 
          onClick={() => { setStatus("PAID"); setPage(1); }}
        >Paid</button>
      </div>

      {/* Withdrawals Table */}
      <div className="table-container">
        {loading ? (
          <div className="loading">Loading withdrawals...</div>
        ) : error ? (
          <div className="error" role="alert">{error}</div>
        ) : withdrawals.length === 0 ? (
          <div className="empty-state">
            <p>No withdrawal requests found.</p>
{!parent && (            <button className="primary" onClick={() => { setShowSubmitWithdrawal(true);  }}>Submit First Request</button>)}
          </div>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Parent Reviewed</th>
                  <th>ADMIN Reviewed</th>
                  <th>Final Approved</th>
                  <th>Paid</th>
                  <th>Payment Ref</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map(w => (
                  <tr key={w.id}>
                    <td>{w.id.slice(0, 8)}...</td>
                    <td>{formatCurrency(w.requested_amount)}</td>
                    <td>{w.reason}</td>
                    <td>{getStatusBadge(w.status, !w.parent_agent_id)}</td>
                    <td>{formatDate(w.created_at)}</td>
                    <td>{!w.parent_agent_id ? "Not applicable" : w.parent_agent_reviewed_at ? formatDate(w.parent_agent_reviewed_at) : "\u2014"}</td>
                    <td>{w.admin_reviewed_at ? formatDate(w.admin_reviewed_at) : "\u2014"}</td>
                    <td>{w.parent_final_approved_at ? formatDate(w.parent_final_approved_at) : "\u2014"}</td>
                    <td>{w.paid_at ? formatDate(w.paid_at) : "\u2014"}</td>
                    <td>{w.payment_reference || "\u2014"}</td>
                    <td>
                      <button type="button" className="icon-btn" aria-label="View Details" onClick={() => handleViewWithdrawal(w.id)} title="View Details"><Eye size={18} aria-hidden="true"/></button>
                    </td>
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

      {/* Withdrawal Detail Modal */}
      {selectedWithdrawal && (
        <div className="modal-overlay" onClick={() => setSelectedWithdrawal(null)}>
          <div className="modal modal-large" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>Withdrawal Request Details</h3>
              <button type="button" className="close-btn" aria-label="Close withdrawal details" onClick={() => setSelectedWithdrawal(null)}><X size={18} aria-hidden="true"/></button>
            </header>
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-section">
                  <h4>Request Information</h4>
                  <div className="detail-row"><span>Request ID:</span> <strong>{selectedWithdrawal.id}</strong></div>
                  <div className="detail-row"><span>Amount:</span> <strong>{formatCurrency(selectedWithdrawal.requested_amount)}</strong></div>
                  <div className="detail-row"><span>Reason:</span> <strong>{selectedWithdrawal.reason}</strong></div>
                  <div className="detail-row"><span>Status:</span> <strong>{getStatusBadge(selectedWithdrawal.status, !selectedWithdrawal.parent_agent_id)}</strong></div>
                  <div className="detail-row"><span>Created:</span> <strong>{formatDate(selectedWithdrawal.created_at)}</strong></div>
                </div>
                <div className="detail-section">
                  <h4>Bank Details</h4>
                  <div className="detail-row"><span>Bank Name:</span> <strong>{selectedWithdrawal.bank_name}</strong></div>
                  <div className="detail-row"><span>Branch:</span> <strong>{selectedWithdrawal.bank_branch || "\u2014"}</strong></div>
                  <div className="detail-row"><span>Account Holder:</span> <strong>{selectedWithdrawal.account_holder_name}</strong></div>
                  <div className="detail-row"><span>Account Number:</span> <strong>{selectedWithdrawal.account_number ? "\u2022\u2022\u2022\u2022" + selectedWithdrawal.account_number.slice(-4) : "\u2014"}</strong></div>
                  <div className="detail-row"><span>IFSC Code:</span> <strong>{selectedWithdrawal.ifsc_code}</strong></div>
                </div>
                <div className="detail-section">
                  <h4>Documents</h4>
                  <div className="detail-row"><span>PAN Card:</span> <strong>{selectedWithdrawal.pan_card_document_id ? "Uploaded" : "Not provided"}</strong></div>
                  <div className="detail-row"><span>Aadhaar Card:</span> <strong>{selectedWithdrawal.aadhaar_card_document_id ? "Uploaded" : "Not provided"}</strong></div>
                  <div className="detail-row"><span>Bank Account:</span> <strong>{selectedWithdrawal.bank_account_document_id ? "Uploaded" : "Not provided"}</strong></div>
                </div>
              </div>

              <div className="workflow-tracking">
                <h4>Workflow Progress</h4>
                <div className="workflow-steps-vertical">
                  {getWorkflowStep(selectedWithdrawal.status, !selectedWithdrawal.parent_agent_id)}
                </div>

                {selectedWithdrawal.audit && selectedWithdrawal.audit.length > 0 && (
                  <div className="audit-history">
                    <h4>Audit History</h4>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Actor</th>
                          <th>Role</th>
                          <th>Action</th>
                          <th>From Status</th>
                          <th>To Status</th>
                          <th>Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedWithdrawal.audit.map((a: any) => (
                          <tr key={a.id}>
                            <td>{formatDate(a.created_at)}</td>
                            <td>{a.actor_name}</td>
                            <td>{a.actor_role}</td>
                            <td>{a.action}</td>
                            <td>{a.from_status || "\u2014"}</td>
                            <td>{a.to_status}</td>
                            <td>{a.reason || "\u2014"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Submit Withdrawal Modal */}
      {showSubmitWithdrawal && (
        <div className="modal-overlay" onClick={() => setShowSubmitWithdrawal(false)}>
          <div className="modal" style={{maxHeight:"90dvh",overflowY:"auto"}} onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>Submit Withdrawal Request</h3>
              <button type="button" className="close-btn" aria-label="Close withdrawal request" onClick={()=>setShowSubmitWithdrawal(false)}><X size={18} aria-hidden="true"/></button>
            </header>
            <form onSubmit={handleSubmitWithdrawal}>
              <div className="form-section">
                <h4>Request Details</h4>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Requested Amount *</label>
                    <input type="number" step="0.01" min="1" required value={formData.requested_amount} onChange={e => setFormData({...formData, requested_amount: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>Reason for Withdrawal *</label>
                    <textarea required value={formData.reason} onChange={e => setFormData({...formData, reason: e.target.value})} rows={3} placeholder="Provide reason for withdrawal..." />
                  </div>
                </div>
              </div>

              <div className="form-section">
                <h4>Required documents</h4>
                <p>PDF, PNG or JPEG. Up to 5 MB each and 5.8 MB combined.</p>
                {Object.entries({PAN_CARD:"PAN card",AADHAAR_CARD:"Aadhaar card",BANK_ACCOUNT:"Bank account proof"}).map(([key,label])=>
                  <label key={key}>{label}<input type="file" required name={key} accept="application/pdf,image/png,image/jpeg"/></label>)}






























              </div>

              <div className="form-section">
                <h4>Bank Account Details for Payment</h4>
                <div className="form-grid">
                  <div className="form-group">
                    <label>Bank Name *</label>
                    <input type="text" required value={formData.bank_name} onChange={e => setFormData({...formData, bank_name: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>Branch</label>
                    <input type="text" value={formData.bank_branch} onChange={e => setFormData({...formData, bank_branch: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>Account Holder Name *</label>
                    <input type="text" required value={formData.account_holder_name} onChange={e => setFormData({...formData, account_holder_name: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>Account Number *</label>
                    <input type="text" required value={formData.account_number} onChange={e => setFormData({...formData, account_number: e.target.value})} />
                  </div>
                  <div className="form-group">
                    <label>IFSC Code *</label>
                    <input type="text" required value={formData.ifsc_code} onChange={e => setFormData({...formData, ifsc_code: e.target.value})} />
                  </div>
                </div>
              </div>

              {error && <div className="form-error">{error}</div>}
              <div className="form-actions">
                <button type="button" className="secondary" onClick={() => setShowSubmitWithdrawal(false)}>Cancel</button>
                <button type="submit" className="primary" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit Withdrawal Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
