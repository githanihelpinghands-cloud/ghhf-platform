import React, { useEffect, useState } from "react";

interface AgentSubAgentsProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function AgentSubAgents({ request, token, onRefresh }: AgentSubAgentsProps) {
  const [subAgents, setSubAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(""); // all, active, inactive
  const [showAddSubAgent, setShowAddSubAgent] = useState(false);
  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    date_of_birth: "",
    phone: "",
    address: "",
    area_id: "",
    level_id: ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [selectedSubAgent, setSelectedSubAgent] = useState<any>(null);
  const [areas, setAreas] = useState<any[]>([]);
  const [levels, setLevels] = useState<any[]>([]);

  const fetchSubAgents = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
        ...(search && { q: search }),
        ...(status && { status })
      });
      const result = await request(`/api/agent/sub-agents?${params}`);
      setSubAgents(result.rows);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message || "Failed to load sub-agents");
    } finally {
      setLoading(false);
    }
  };

  const fetchAreasAndLevels = async () => {
    try {
      const [areasResult, levelsResult] = await Promise.all([
        request("/api/agent/areas"),
        request("/api/agent/levels")
      ]);
      setAreas(areasResult.rows || areasResult);
      setLevels(levelsResult.rows || levelsResult);
    } catch (err) {
      console.error("Failed to fetch areas/levels:", err);
    }
  };

  useEffect(() => {
    fetchSubAgents();
    fetchAreasAndLevels();
  }, [page, status, search]);

  const handleAddSubAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await request("/api/agent/sub-agents", {
        method: "POST",
        body: JSON.stringify(formData)
      });
      setShowAddSubAgent(false);
      setFormData({
        full_name: "",
        email: "",
        password: "",
    date_of_birth: "",
        phone: "",
        address: "",
        area_id: "",
        level_id: ""
      });
      fetchSubAgents();
      onRefresh();
    } catch (err: any) {
      setError(err.message || "Failed to add sub-agent");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewSubAgent = async (subAgentId: string) => {
    try {
      const result = await request(`/api/agent/sub-agents/${subAgentId}`);
      setSelectedSubAgent(result);
    } catch (err: any) {
      alert(err.message || "Failed to load sub-agent details");
    }
  };

  const handleViewIncentiveReport = async (subAgentId: string) => {
    try {
      const result = await request(`/api/agent/sub-agents/${subAgentId}/incentive-report`);
      setSelectedSubAgent({ ...selectedSubAgent, incentiveReport: result });
    } catch (err: any) {
      alert(err.message || "Failed to load incentive report");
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

  const getStatusBadge = (active: boolean) => {
    return <span className={`badge ${active ? "success" : "danger"}`}>{active ? "Active" : "Inactive"}</span>;
  };

  const getKycBadge = (status: string) => {
    const colors: Record<string, string> = {
      VERIFIED: "success",
      UNVERIFIED: "warning",
      REJECTED: "danger",
      PENDING: "info"
    };
    return <span className={`badge ${colors[status] || "default"}`}>{status}</span>;
  };

  return (
    <section className="panel agent-sub-agents">
      <header className="panel-header">
        <h2>My Sub-Agents</h2>
        <div className="header-actions">
          <button className="primary" onClick={() => { setShowAddSubAgent(true); fetchAreasAndLevels(); }}>➕ Add Sub-Agent</button>
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      {/* Filter Tabs */}
      <div className="filter-tabs">
        <button 
          className={status === "" ? "active" : ""} 
          onClick={() => { setStatus(""); setPage(1); }}
        >All Sub-Agents</button>
        <button 
          className={status === "active" ? "active" : ""} 
          onClick={() => { setStatus("active"); setPage(1); }}
        >Active Sub-Agents</button>
      </div>

      {/* Filters */}
      <div className="filters">
        <div className="filter-group">
          <input
            type="search"
            placeholder="Search by name, agent number, email..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      {/* Sub-Agents Table */}
      <div className="table-container">
        {loading ? (
          <div className="loading">Loading sub-agents...</div>
        ) : error ? (
          <div className="error" role="alert">{error}</div>
        ) : subAgents.length === 0 ? (
          <div className="empty-state">
            <p>No sub-agents found.</p>
            <button className="primary" onClick={() => { setShowAddSubAgent(true); fetchAreasAndLevels(); }}>Add First Sub-Agent</button>
          </div>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>Agent Number</th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Joining Date</th>
                  <th>Status</th>
                  <th>KYC Status</th>
                  <th>Members</th>
                  <th>Incentive Earned</th>
                  <th>Available Balance</th>
                  <th>Pending Withdrawals</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {subAgents.map(sa => (
                  <tr key={sa.sub_agent_id}>
                    <td>
                      <div className="member-avatar">{sa.sub_agent_name?.charAt(0).toUpperCase()}</div>
                    </td>
                    <td>{sa.agent_number}</td>
                    <td>
                      <a href="#" onClick={e => { e.preventDefault(); handleViewSubAgent(sa.sub_agent_id); }}>
                        {sa.sub_agent_name}
                      </a>
                    </td>
                    <td>{sa.phone || "—"}</td>
                    <td>{sa.email || "—"}</td>
                    <td>{formatDate(sa.joining_date)}</td>
                    <td>{getStatusBadge(sa.sub_agent_active)}</td>
                    <td>{getKycBadge(sa.kyc_status || "UNVERIFIED")}</td>
                    <td>{sa.registered_members || 0}</td>
                    <td>{formatCurrency(sa.total_incentive_earned || 0)}</td>
                    <td>{formatCurrency(sa.available_incentive_balance || 0)}</td>
                    <td>
                      {sa.pending_withdrawals || 0} 
                      {sa.pending_withdrawal_amount > 0 && (
                        <span className="text-danger"> ({formatCurrency(sa.pending_withdrawal_amount)})</span>
                      )}
                    </td>
                    <td>
                      <button className="icon-btn" onClick={() => handleViewSubAgent(sa.sub_agent_id)} title="View Profile">👁️</button>
                      <button className="icon-btn" onClick={() => handleViewIncentiveReport(sa.sub_agent_id)} title="Incentive Report">📊</button>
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

      {/* Sub-Agent Detail Modal */}
      {selectedSubAgent && (
        <div className="modal-overlay" onClick={() => setSelectedSubAgent(null)}>
          <div className="modal modal-xl" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>{selectedSubAgent.subAgent?.sub_agent_name || "Sub-Agent Details"}</h3>
              <button className="close-btn" onClick={() => setSelectedSubAgent(null)}>✕</button>
            </header>
            <div className="modal-body">
              <div className="member-detail-tabs">
                <button className="tab active">Profile</button>
                <button className="tab">Incentive Report</button>
                <button className="tab">Incentive Approval Requests</button>
                <button className="tab">Approval History</button>
                <button className="tab">Withdrawals</button>
                <button className="tab">Members</button>
              </div>
              
              <div className="tab-content">
                {/* Profile Tab */}
                <div className="tab-panel active">
                  <div className="detail-grid">
                    <div className="detail-section">
                      <h4>Basic Information</h4>
                      <div className="detail-row"><span>Agent Number:</span> <strong>{selectedSubAgent.subAgent?.agent_number}</strong></div>
                      <div className="detail-row"><span>Name:</span> <strong>{selectedSubAgent.subAgent?.sub_agent_name}</strong></div>
                      <div className="detail-row"><span>Phone:</span> <strong>{selectedSubAgent.subAgent?.phone || "—"}</strong></div>
                      <div className="detail-row"><span>Email:</span> <strong>{selectedSubAgent.subAgent?.email || "—"}</strong></div>
                      <div className="detail-row"><span>Address:</span> <strong>{selectedSubAgent.subAgent?.address || "—"}</strong></div>
                      <div className="detail-row"><span>Joining Date:</span> <strong>{formatDate(selectedSubAgent.subAgent?.joining_date)}</strong></div>
                      <div className="detail-row"><span>Status:</span> <strong>{selectedSubAgent.subAgent?.sub_agent_active ? "Active" : "Inactive"}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>Parent Agent Information</h4>
                      <div className="detail-row"><span>Parent Agent:</span> <strong>{selectedSubAgent.subAgent?.parent_agent_name || "—"}</strong></div>
                      <div className="detail-row"><span>Parent Agent Email:</span> <strong>{selectedSubAgent.subAgent?.parent_agent_email || "—"}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>KYC Status</h4>
                      <div className="detail-row"><span>KYC:</span> <strong>{getKycBadge(selectedSubAgent.subAgent?.kyc_status || "UNVERIFIED")}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>Incentive Summary</h4>
                      <div className="detail-row"><span>Total Incentive Earned:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.total_incentive_earned || 0)}</strong></div>
                      <div className="detail-row"><span>Direct Member Incentives:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.direct_member_incentives || 0)}</strong></div>
                      <div className="detail-row"><span>Network Incentives:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.network_incentives || 0)}</strong></div>
                      <div className="detail-row"><span>Pending Balance:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.pending_incentive_balance || 0)}</strong></div>
                      <div className="detail-row"><span>Approved Balance:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.approved_incentive_balance || 0)}</strong></div>
                      <div className="detail-row"><span>Available Balance:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.available_incentive_balance || 0)}</strong></div>
                      <div className="detail-row"><span>Reserved for Withdrawal:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.reserved_withdrawal_amount || 0)}</strong></div>
                      <div className="detail-row"><span>Total Withdrawn:</span> <strong>{formatCurrency(selectedSubAgent.subAgent?.total_withdrawn || 0)}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>First Month Progress</h4>
                      <div className="detail-row"><span>First Month End:</span> <strong>{selectedSubAgent.subAgent?.first_month_end ? formatDate(selectedSubAgent.subAgent.first_month_end) : "—"}</strong></div>
                      <div className="detail-row"><span>Members This Month:</span> <strong>{selectedSubAgent.subAgent?.sub_agent_member_count_first_month || 0} (first 19 at 9%)</strong></div>
                      <div className="detail-row"><span>Total Members:</span> <strong>{selectedSubAgent.subAgent?.total_sub_agent_member_count || 0}</strong></div>
                    </div>
                  </div>
                </div>

                {/* Incentive Report Tab */}
                <div className="tab-panel">
                  {selectedSubAgent.incentiveReport ? (
                    <div className="incentive-report">
                      {/* Registration Incentive Summary */}
                      <h4>Registration Incentives</h4>
                      <div className="wallet-grid" style={{ marginBottom: 16 }}>
                        <div className="wallet-card"><span className="label">Direct Member Registrations</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.registration_direct_member_earnings || 0)}</span><span className="desc">Agent 10%/5% on new member registrations</span></div>
                        <div className="wallet-card"><span className="label">Sub-Agent Member Registrations</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.registration_network_earnings || 0)}</span><span className="desc">Sub-Agent 9%/4% (first 20/30 days), Parent 1%</span></div>
                        <div className="wallet-card"><span className="label">Sub-Agent Registrations</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.registration_sub_agent_registration_earnings || 0)}</span><span className="desc">One-time 9% for new Sub-Agent + Parent 1%</span></div>
                      </div>
                      
                      {/* Collection Incentive Summary */}
                      <h4>Regular Collection Incentives</h4>
                      <div className="wallet-grid" style={{ marginBottom: 16 }}>
                        <div className="wallet-card"><span className="label">Direct Agent Collections</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.collection_direct_agent_earnings || 0)}</span><span className="desc">Agent 5%/2.5% on regular collections</span></div>
                        <div className="wallet-card"><span className="label">Sub-Agent Collections</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.collection_sub_agent_earnings || 0)}</span><span className="desc">Sub-Agent 5%/2.5% + Parent 1% on collections</span></div>
                        <div className="wallet-card"><span className="label">Parent Agent Network (Collections)</span><span className="amount">{formatCurrency(selectedSubAgent.incentiveReport.walletBreakdown?.collection_parent_agent_earnings || 0)}</span><span className="desc">Additional 1% on Sub-Agent collections</span></div>
                      </div>

                      <h4>Incentive Summary by Type</h4>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Entry Type</th>
                            <th>Count</th>
                            <th>Total Amount</th>
                            <th>Currency</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSubAgent.incentiveReport.summary?.map((s: any) => (
                            <tr key={s.entry_type + s.status}>
                              <td>{s.entry_type}</td>
                              <td>{s.count}</td>
                              <td>{formatCurrency(s.total_amount)}</td>
                              <td>{s.currency}</td>
                              <td><span className={`badge ${s.status === "APPROVED" ? "success" : s.status === "PENDING" ? "warning" : "danger"}`}>{s.status}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <h4>Monthly Breakdown</h4>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Entry Type</th>
                            <th>Total Amount</th>
                            <th>Count</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSubAgent.incentiveReport.monthly?.map((m: any) => (
                            <tr key={m.month + m.entry_type}>
                              <td>{formatDate(m.month)}</td>
                              <td>{m.entry_type}</td>
                              <td>{formatCurrency(m.total_amount)}</td>
                              <td>{m.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <h4>Member Registration Incentives</h4>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Member</th>
                            <th>Member ID</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Date</th>
                            <th>Calculation Basis</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSubAgent.incentiveReport.memberIncentives?.map((i: any) => (
                            <tr key={i.id}>
                              <td>{i.member_name}</td>
                              <td>{i.membership_number}</td>
                              <td>{formatCurrency(i.amount)}</td>
                              <td><span className={`badge ${i.status === "APPROVED" ? "success" : i.status === "PENDING" ? "warning" : "danger"}`}>{i.status}</span></td>
                              <td>{formatDate(i.created_at)}</td>
                              <td>{i.calculation_basis ? JSON.stringify(i.calculation_basis) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <h4>Regular Collection Incentives</h4>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Member</th>
                            <th>Member ID</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Date</th>
                            <th>Collection Category</th>
                            <th>Calculation Basis</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedSubAgent.incentiveReport.collectionIncentives?.map((i: any) => (
                            <tr key={i.id}>
                              <td>{i.member_name}</td>
                              <td>{i.membership_number}</td>
                              <td>{formatCurrency(i.amount)}</td>
                              <td><span className={`badge ${i.status === "APPROVED" ? "success" : i.status === "PENDING" ? "warning" : "danger"}`}>{i.status}</span></td>
                              <td>{formatDate(i.created_at)}</td>
                              <td>{i.collection_category || "—"}</td>
                              <td>{i.calculation_basis ? JSON.stringify(i.calculation_basis) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <button className="primary" onClick={() => handleViewIncentiveReport(selectedSubAgent.subAgent?.sub_agent_id)}>
                      Load Incentive Report
                    </button>
                  )}
                </div>

                {/* Incentive Approval Requests Tab */}
                <div className="tab-panel">
                  {selectedSubAgent.incentiveReport?.incentiveApprovalRequests ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Date</th>
                          <th>Description</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSubAgent.incentiveReport.incentiveApprovalRequests.map((i: any) => (
                          <tr key={i.id}>
                            <td>{i.entry_type}</td>
                            <td>{formatCurrency(i.amount)}</td>
                            <td><span className={`badge ${i.status === "APPROVED" ? "success" : i.status === "PENDING" ? "warning" : "danger"}`}>{i.status}</span></td>
                            <td>{formatDate(i.created_at)}</td>
                            <td>{i.description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p>No incentive approval requests</p>
                  )}
                </div>

                {/* Approval History Tab */}
                <div className="tab-panel">
                  <p>Approval history will be displayed here</p>
                </div>

                {/* Withdrawals Tab */}
                <div className="tab-panel">
                  {selectedSubAgent.subAgent?.withdrawals?.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Amount</th>
                          <th>Reason</th>
                          <th>Status</th>
                          <th>Created</th>
                          <th>Parent Reviewed</th>
                          <th>Admin Reviewed</th>
                          <th>Final Approved</th>
                          <th>Paid</th>
                          <th>Payment Ref</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSubAgent.subAgent.withdrawals.map((w: any) => (
                          <tr key={w.id}>
                            <td>{formatCurrency(w.requested_amount)}</td>
                            <td>{w.reason}</td>
                            <td><span className={`badge ${["ADMIN_APPROVED", "APPROVED_FOR_PAYMENT", "PAID"].includes(w.status) ? "success" : w.status === "ADMIN_REJECTED" || w.status === "PARENT_FINAL_REJECTED" ? "danger" : "warning"}`}>{w.status}</span></td>
                            <td>{formatDate(w.created_at)}</td>
                            <td>{w.parent_agent_reviewed_at ? formatDate(w.parent_agent_reviewed_at) : "—"}</td>
                            <td>{w.admin_reviewed_at ? formatDate(w.admin_reviewed_at) : "—"}</td>
                            <td>{w.parent_final_approved_at ? formatDate(w.parent_final_approved_at) : "—"}</td>
                            <td>{w.paid_at ? formatDate(w.paid_at) : "—"}</td>
                            <td>{w.payment_reference || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p>No withdrawal requests</p>
                  )}
                </div>

                {/* Members Tab */}
                <div className="tab-panel">
                  {selectedSubAgent.subAgent?.members?.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Member ID</th>
                          <th>Name</th>
                          <th>Membership Number</th>
                          <th>Registration Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedSubAgent.subAgent.members.map((m: any) => (
                          <tr key={m.user_id}>
                            <td>{m.user_id}</td>
                            <td>{m.full_name}</td>
                            <td>{m.membership_number}</td>
                            <td>{formatDate(m.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p>No registered members</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Sub-Agent Modal */}
      {showAddSubAgent && (
        <div className="modal-overlay" onClick={() => setShowAddSubAgent(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>Add New Sub-Agent</h3>
              <button className="close-btn" onClick={() => setShowAddSubAgent(false)}>✕</button>
            </header>
            <form onSubmit={handleAddSubAgent}>
              <div className="form-grid">
                <div className="form-group">
                  <label>Full Name *</label>
                  <input type="text" required value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Email *</label>
                  <input type="email" required value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Password *</label>
                  <input type="password" required minLength={8} value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Date of birth <input type="date" required value={formData.date_of_birth} onChange={e => setFormData({...formData,date_of_birth:e.target.value})}/></label>
                  <label>Phone</label>
                  <input type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Address</label>
                  <textarea value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} rows={2} />
                </div>
                <div className="form-group">
                  <label>Area</label>
                  <select value={formData.area_id} onChange={e => setFormData({...formData, area_id: e.target.value})}>
                    <option value="">Select Area</option>
                    {areas.map((a: any) => <option key={a.id} value={a.id}>{a.name} ({a.area_type})</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Agent Level</label>
                  <select value={formData.level_id} onChange={e => setFormData({...formData, level_id: e.target.value})}>
                    <option value="">Select Level</option>
                    {levels.map((l: any) => <option key={l.id} value={l.id}>{l.name} (Rank: {l.rank})</option>)}
                  </select>
                </div>
              </div>
              {error && <div className="form-error">{error}</div>}
              <div className="form-actions">
                <button type="button" className="secondary" onClick={() => setShowAddSubAgent(false)}>Cancel</button>
                <button type="submit" className="primary" disabled={submitting}>
                  {submitting ? "Adding..." : "Add Sub-Agent"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}