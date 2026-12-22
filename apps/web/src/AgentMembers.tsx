import React, { useEffect, useState } from "react";

interface AgentMembersProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function AgentMembers({ request, token, onRefresh }: AgentMembersProps) {
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all"); // all, direct, indirect
  const [kycStatus, setKycStatus] = useState("");
  const [showAddMember, setShowAddMember] = useState(false);
  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    phone: "",
    date_of_birth: "",
    address: "",
    district: "",
    state: "",
    postal_code: ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [selectedMember, setSelectedMember] = useState<any>(null);

  const fetchMembers = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
        type,
        ...(search && { q: search }),
        ...(kycStatus && { kyc_status: kycStatus })
      });
      const result = await request(`/api/agent/members?${params}`);
      setMembers(result.rows);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message || "Failed to load members");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMembers();
  }, [page, type, search, kycStatus]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await request("/api/agent/team/members", {
        method: "POST",
        body: JSON.stringify(formData)
      });
      setShowAddMember(false);
      setFormData({
        full_name: "",
        email: "",
        password: "",
        phone: "",
        date_of_birth: "",
        address: "",
        district: "",
        state: "",
        postal_code: ""
      });
      fetchMembers();
      onRefresh();
    } catch (err: any) {
      setError(err.message || "Failed to add member");
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewMember = async (memberId: string) => {
    try {
      const result = await request(`/api/agent/members/${memberId}`);
      setSelectedMember(result);
    } catch (err: any) {
      alert(err.message || "Failed to load member details");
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
      VERIFIED: "success",
      UNVERIFIED: "warning",
      REJECTED: "danger",
      PENDING: "info",
      APPROVED: "success"
    };
    return <span className={`badge ${colors[status] || "default"}`}>{status}</span>;
  };

  return (
    <section className="panel agent-members">
      <header className="panel-header">
        <h2>My Members</h2>
        <div className="header-actions">
          <button className="primary" onClick={() => setShowAddMember(true)}>➕ Add Member</button>
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      {/* Type Filter Tabs */}
      <div className="filter-tabs">
        <button 
          className={type === "all" ? "active" : ""} 
          onClick={() => { setType("all"); setPage(1); }}
        >All Members</button>
        <button 
          className={type === "direct" ? "active" : ""} 
          onClick={() => { setType("direct"); setPage(1); }}
        >Direct Members</button>
        <button 
          className={type === "indirect" ? "active" : ""} 
          onClick={() => { setType("indirect"); setPage(1); }}
        >Indirect Members</button>
        <button 
          className={type === "collection-history" ? "active" : ""} 
          onClick={() => { setType("collection-history"); setPage(1); }}
        >Collection History</button>
      </div>

      {/* Filters */}
      <div className="filters">
        <div className="filter-group">
          <input
            type="search"
            placeholder="Search by name, member ID, phone, email..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
        <div className="filter-group">
          <select value={kycStatus} onChange={e => { setKycStatus(e.target.value); setPage(1); }}>
            <option value="">All KYC Status</option>
            <option value="UNVERIFIED">Unverified</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>
      </div>

      {/* Members Table */}
      <div className="table-container">
        {loading ? (
          <div className="loading">Loading members...</div>
        ) : error ? (
          <div className="error" role="alert">{error}</div>
        ) : members.length === 0 ? (
          <div className="empty-state">
            <p>No members found.</p>
            <button className="primary" onClick={() => setShowAddMember(true)}>Add First Member</button>
          </div>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>Member ID</th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Registration Date</th>
                  <th>Type</th>
                  <th>Registered Via</th>
                  <th>KYC Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map(member => (
                  <tr key={member.member_id}>
                    <td>
                      <div className="member-avatar">{member.member_name?.charAt(0).toUpperCase()}</div>
                    </td>
                    <td>{member.membership_number}</td>
                    <td>
                      <a href="#" onClick={e => { e.preventDefault(); handleViewMember(member.member_id); }}>
                        {member.member_name}
                      </a>
                    </td>
                    <td>{member.phone || "—"}</td>
                    <td>{member.email || "—"}</td>
                    <td>{formatDate(member.registration_date)}</td>
                    <td>
                      <span className={`type-badge ${member.member_type === "DIRECT" ? "direct" : "indirect"}`}>
                        {member.member_type}
                      </span>
                    </td>
                    <td>
                      {member.registering_agent_name}
                      {member.registering_sub_agent_name && (
                        <>
                          <br />
                          <small>{member.registering_sub_agent_name} (Sub-Agent)</small>
                        </>
                      )}
                    </td>
                    <td>{getStatusBadge(member.kyc_status || "UNVERIFIED")}</td>
                    <td>
                      <button className="icon-btn" onClick={() => handleViewMember(member.member_id)} title="View Profile">👁️</button>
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

      {/* Member Detail Modal */}
      {selectedMember && (
        <div className="modal-overlay" onClick={() => setSelectedMember(null)}>
          <div className="modal modal-large" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>{selectedMember.member?.member_name || "Member Details"}</h3>
              <button className="close-btn" onClick={() => setSelectedMember(null)}>✕</button>
            </header>
            <div className="modal-body">
              <div className="member-detail-tabs">
                <button className="tab active">Profile</button>
                <button className="tab">Collections</button>
                <button className="tab">Donations</button>
                <button className="tab">Incentives</button>
                <button className="tab">KYC Documents</button>
              </div>
              
              <div className="tab-content">
                {/* Profile Tab */}
                <div className="tab-panel active">
                  <div className="detail-grid">
                    <div className="detail-section">
                      <h4>Basic Information</h4>
                      <div className="detail-row"><span>Member ID:</span> <strong>{selectedMember.member?.membership_number}</strong></div>
                      <div className="detail-row"><span>Name:</span> <strong>{selectedMember.member?.member_name}</strong></div>
                      <div className="detail-row"><span>Phone:</span> <strong>{selectedMember.member?.phone || "—"}</strong></div>
                      <div className="detail-row"><span>Email:</span> <strong>{selectedMember.member?.email || "—"}</strong></div>
                      <div className="detail-row"><span>Registration Date:</span> <strong>{formatDate(selectedMember.member?.registration_date)}</strong></div>
                      <div className="detail-row"><span>Status:</span> <strong>{selectedMember.member?.member_active ? "Active" : "Inactive"}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>Network Information</h4>
                      <div className="detail-row"><span>Member Type:</span> <strong>{selectedMember.member?.member_type}</strong></div>
                      <div className="detail-row"><span>Registering Agent:</span> <strong>{selectedMember.member?.registering_agent_name || "—"}</strong></div>
                      <div className="detail-row"><span>Registering Sub-Agent:</span> <strong>{selectedMember.member?.registering_sub_agent_name || "—"}</strong></div>
                      <div className="detail-row"><span>Parent Agent:</span> <strong>{selectedMember.member?.parent_agent_name || "—"}</strong></div>
                      <div className="detail-row"><span>KYC Status:</span> <strong>{selectedMember.member?.kyc_status || "UNVERIFIED"}</strong></div>
                    </div>
                    <div className="detail-section">
                      <h4>Financial Summary</h4>
                      <div className="detail-row"><span>Total Collections:</span> <strong>{selectedMember.member?.total_collections || 0}</strong></div>
                      <div className="detail-row"><span>Approved Amount:</span> <strong>{formatCurrency(selectedMember.member?.approved_collection_amount || 0)}</strong></div>
                      <div className="detail-row"><span>Pending Amount:</span> <strong>{formatCurrency(selectedMember.member?.pending_collection_amount || 0)}</strong></div>
                      <div className="detail-row"><span>Rejected Amount:</span> <strong>{formatCurrency(selectedMember.member?.rejected_collection_amount || 0)}</strong></div>
                      <div className="detail-row"><span>Total Donations:</span> <strong>{selectedMember.member?.total_donations || 0}</strong></div>
                      <div className="detail-row"><span>Approved Donations:</span> <strong>{formatCurrency(selectedMember.member?.approved_donation_amount || 0)}</strong></div>
                      <div className="detail-row"><span>Incentive Generated:</span> <strong>{formatCurrency(selectedMember.member?.incentive_contribution || 0)}</strong></div>
                    </div>
                  </div>
                </div>

                {/* Collections Tab */}
                <div className="tab-panel">
                  {selectedMember.collections?.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Reference</th>
                          <th>Amount</th>
                          <th>Category</th>
                          <th>Payment Method</th>
                          <th>Date</th>
                          <th>Status</th>
                          <th>Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedMember.collections.map((c: any) => (
                          <tr key={c.id}>
                            <td>{c.reference}</td>
                            <td>{formatCurrency(c.amount)}</td>
                            <td>{c.category}</td>
                            <td>{c.payment_method}</td>
                            <td>{formatDate(c.collected_at)}</td>
                            <td><span className={`badge ${c.status === "APPROVED" ? "success" : c.status === "PENDING" ? "warning" : c.status === "REJECTED" ? "danger" : "info"}`}>{c.status}</span></td>
                            <td>{c.receipt_number || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="empty-state">No collection history</p>
                  )}
                </div>

                {/* Donations Tab */}
                <div className="tab-panel">
                  {selectedMember.donations?.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Reference</th>
                          <th>Amount</th>
                          <th>Purpose</th>
                          <th>Payment Method</th>
                          <th>Date</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedMember.donations.map((d: any) => (
                          <tr key={d.id}>
                            <td>{d.reference}</td>
                            <td>{formatCurrency(d.amount)}</td>
                            <td>{d.purpose}</td>
                            <td>{d.payment_method}</td>
                            <td>{formatDate(d.donated_at)}</td>
                            <td><span className={`badge ${d.status === "APPROVED" ? "success" : d.status === "PENDING" ? "warning" : d.status === "REJECTED" ? "danger" : "info"}`}>{d.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="empty-state">No donation history</p>
                  )}
                </div>

                {/* Incentives Tab */}
                <div className="tab-panel">
                  {selectedMember.incentives?.length > 0 ? (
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
                        {selectedMember.incentives.map((i: any) => (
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
                    <p className="empty-state">No incentive records</p>
                  )}
                </div>

                {/* KYC Documents Tab */}
                <div className="tab-panel">
                  {selectedMember.kycDocuments?.length > 0 ? (
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Document Type</th>
                          <th>Status</th>
                          <th>Original Name</th>
                          <th>Reviewed At</th>
                          <th>Review Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedMember.kycDocuments.map((k: any) => (
                          <tr key={k.documentType}>
                            <td>{k.document_type}</td>
                            <td><span className={`badge ${k.status === "APPROVED" ? "success" : k.status === "PENDING" ? "warning" : "danger"}`}>{k.status}</span></td>
                            <td>{k.original_name}</td>
                            <td>{k.reviewed_at ? formatDate(k.reviewed_at) : "—"}</td>
                            <td>{k.review_reason || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="empty-state">No KYC documents</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {showAddMember && (
        <div className="modal-overlay" onClick={() => setShowAddMember(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>Add New Member</h3>
              <button className="close-btn" onClick={() => setShowAddMember(false)}>✕</button>
            </header>
            <form onSubmit={handleAddMember}>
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
                  <label>Phone</label>
                  <input type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Date of Birth</label>
                  <input type="date" value={formData.date_of_birth} onChange={e => setFormData({...formData, date_of_birth: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Address</label>
                  <textarea value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} rows={2} />
                </div>
                <div className="form-group">
                  <label>District</label>
                  <input type="text" value={formData.district} onChange={e => setFormData({...formData, district: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>State</label>
                  <input type="text" value={formData.state} onChange={e => setFormData({...formData, state: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Postal Code</label>
                  <input type="text" value={formData.postal_code} onChange={e => setFormData({...formData, postal_code: e.target.value})} />
                </div>
              </div>
              {error && <div className="form-error">{error}</div>}
              <div className="form-actions">
                <button type="button" className="secondary" onClick={() => setShowAddMember(false)}>Cancel</button>
                <button type="submit" className="primary" disabled={submitting}>
                  {submitting ? "Adding..." : "Add Member"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}