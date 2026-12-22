import React, { useEffect, useState } from "react";

interface AgentTeamProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function AgentTeam({ request, token, onRefresh }: AgentTeamProps) {
  const [summary, setSummary] = useState({ totalTeam: 0, fixedTeam: 0, regularTeam: 0 });
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all"); // all, fixed, regular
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

  const fetchSummary = async () => {
    try {
      const result = await request("/api/agent/team/summary");
      setSummary(result);
    } catch (err) {
      console.error("Failed to fetch team summary:", err);
    }
  };

  const fetchMembers = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
        type,
        ...(search && { q: search })
      });
      const result = await request(`/api/agent/team?${params}`);
      setMembers(result.rows);
      setTotal(result.total);
    } catch (err: any) {
      setError(err.message || "Failed to load members");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
    fetchMembers();
  }, [page, type, search]);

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
      fetchSummary();
      fetchMembers();
      onRefresh();
    } catch (err: any) {
      setError(err.message || "Failed to add member");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("en-IN");
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      VERIFIED: "success",
      UNVERIFIED: "warning",
      REJECTED: "danger",
      PENDING: "info"
    };
    return <span className={`badge ${colors[status] || "default"}`}>{status}</span>;
  };

  return (
    <section className="panel agent-team">
      <header className="panel-header">
        <h2>My Team</h2>
        <div className="header-actions">
          <button className="primary" onClick={() => setShowAddMember(true)}>➕ Add Member</button>
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      {/* Summary Cards */}
      <div className="summary-cards">
        <div className="summary-card">
          <h4>Total Team</h4>
          <div className="value">{summary.totalTeam.toLocaleString("en-IN")}</div>
        </div>
        <div className="summary-card">
          <h4>Fixed Team</h4>
          <div className="value">{summary.fixedTeam.toLocaleString("en-IN")}</div>
          <p className="subtitle">Direct Members</p>
        </div>
        <div className="summary-card">
          <h4>Regular Team</h4>
          <div className="value">{summary.regularTeam.toLocaleString("en-IN")}</div>
          <p className="subtitle">Indirect Members</p>
        </div>
      </div>

      {/* Filters */}
      <div className="filters">
        <div className="filter-group">
          <label>View:</label>
          <select value={type} onChange={e => { setType(e.target.value); setPage(1); }}>
            <option value="all">All Members</option>
            <option value="fixed">Fixed Team (Direct)</option>
            <option value="regular">Regular Team (Indirect)</option>
          </select>
        </div>
        <div className="filter-group">
          <input
            type="search"
            placeholder="Search by name, member ID, phone..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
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
                  <th>Member ID</th>
                  <th>Name</th>
                  <th>Phone</th>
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
                    <td>{member.membership_number}</td>
                    <td>
                      <a href="#" onClick={e => { e.preventDefault(); /* Navigate to member profile */ }}>
                        {member.member_name}
                      </a>
                    </td>
                    <td>{member.phone || "—"}</td>
                    <td>{formatDate(member.registration_date)}</td>
                    <td><span className={`type-badge ${member.member_type === "DIRECT" ? "direct" : "indirect"}`}>{member.member_type}</span></td>
                    <td>
                      {member.registering_agent_name}
                      {member.registering_sub_agent_name && <><br/>{member.registering_sub_agent_name} (Sub-Agent)</>}
                    </td>
                    <td>{getStatusBadge(member.kyc_status || "UNVERIFIED")}</td>
                    <td>
                      <button className="icon-btn" title="View Profile">👁️</button>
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