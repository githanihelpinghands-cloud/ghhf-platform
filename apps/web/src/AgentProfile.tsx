import React, { useEffect, useState } from "react";
import { Copy, Share2 } from "lucide-react";

interface AgentProfileProps {
  request: any;
  token: string;
  onRefresh: () => void;
  user: any;
}

function InfoCard({ title, children, icon, borderColor }: { title: string; children: React.ReactNode; icon?: string; borderColor?: string }) {
  return (
    <div className="info-card" style={{ borderTopColor: borderColor || "#1a5c2e" }}>
      <div className="card-header">
        {icon && <span className="card-icon">{icon}</span>}
        <h3>{title}</h3>
      </div>
      <div className="card-content">{children}</div>
    </div>
  );
}

function DetailRow({ label, value, mask, copyable }: { label: string; value: string | null | undefined; mask?: boolean; copyable?: boolean }) {
  const displayValue = value ? (mask ? "••••" + value.slice(-4) : value) : "—";
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className="detail-value">
        {displayValue}
        {copyable && value && (
          <button className="copy-icon" onClick={() => navigator.clipboard.writeText(value)} title="Copy">📋</button>
        )}
      </span>
    </div>
  );
}

function MaskedValue({ value, maskLength = 4 }: { value: string | null | undefined; maskLength?: number }) {
  if (!value) return <span className="empty-value">—</span>;
  const masked = "•".repeat(Math.max(0, value.length - maskLength)) + value.slice(-maskLength);
  return <span className="masked-value">{masked}</span>;
}

export function AgentProfile({ request, token, onRefresh, user }: AgentProfileProps) {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview"); // overview, account, basic, bank
  const [referral, setReferral] = useState<any>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    if (user?.role_code === "SUB_AGENT") return;
    request("/api/agent/referral").then((r: any) => setReferral(r)).catch(() => setReferral(null));
  }, [request, user?.role_code]);

  const referralUrl = referral?.referralLink || "";
  const copyReferral = () => { if (referralUrl) navigator.clipboard.writeText(referralUrl); };
  const shareReferral = async () => {
    if (referralUrl && (navigator as any).share) {
      try { await (navigator as any).share({ title: "GHHF Referral", text: "Join GHHF", url: referralUrl }); return; } catch {}
    }
    setShareOpen(true);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    request("/api/agent/profile")
      .then((result: any) => {
        if (active) setProfile(result);
      })
      .catch((err: any) => {
        if (active) setError(err.message || "Failed to load profile");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [request]);

  const handleUpdateProfile = async (field: string, value: string) => {
    try {
      await request("/api/agent/profile", {
        method: "PATCH",
        body: JSON.stringify({ [field]: value })
      });
      onRefresh();
    } catch (err: any) {
      alert(err.message || "Failed to update profile");
    }
  };

  if (loading) return <div className="loading">Loading profile...</div>;
  if (error) return <div className="error" role="alert">{error}</div>;
  if (!profile) return <div className="error">Profile not found</div>;

  const { accountDetails, basicDetails, bankDetails, kycDocuments } = profile;

  return (
    <section className="panel agent-profile">
      <header className="panel-header">
        <h2>Profile</h2>
        <div className="header-actions">
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      <div className="profile-layout">
        {/* LEFT COLUMN - Profile Photo & Account Details */}
        <aside className="profile-left-column">
          <div className="profile-card">
            <div className="profile-photo">
              {user?.full_name?.charAt(0).toUpperCase()}
            </div>
            <h3>{user?.full_name}</h3>
            <p className="agent-id">Registration ID: {accountDetails?.agentNumber || "N/A"}</p>
            <p className={`account-status ${accountDetails?.accountStatus === "ACTIVE" ? "active" : "inactive"}`}>
              {accountDetails?.accountStatus || "Unknown"}
            </p>
            <p className="agent-code">Agent Code: {accountDetails?.agentNumber || "N/A"}</p>
            <p className="joining-date">Joining Date: {accountDetails?.joiningDate ? new Date(accountDetails.joiningDate).toLocaleDateString("en-IN") : "N/A"}</p>
          </div>

          <InfoCard title="Account Details" icon="📋" borderColor="#1a5c2e">
            <DetailRow label="Agent ID" value={accountDetails?.agentId} />
            <DetailRow label="Registration ID" value={accountDetails?.agentNumber} />
            <DetailRow label="Agent Level" value={accountDetails?.agentLevel} />
            <DetailRow label="State" value={accountDetails?.state} />
            <DetailRow label="District" value={accountDetails?.district} />
            <DetailRow label="Block" value={accountDetails?.block} />
            <DetailRow label="Village" value={accountDetails?.village} />
            <DetailRow label="Joining Date" value={accountDetails?.joiningDate} />
            <DetailRow label="Account Status" value={accountDetails?.accountStatus} />
          </InfoCard>
          {profile?.parentAgent && (
          <InfoCard title="Parent Agent (Read-Only)" icon="👤" borderColor="#0284C7">
            <DetailRow label="Parent Agent Name" value={profile.parentAgent.name || "Parent Agent not assigned"} />
            <DetailRow label="Registration ID" value={profile.parentAgent.registrationId || "—"} />
            <DetailRow label="Contact" value={profile.parentAgent.phone || "—"} />
            <DetailRow label="Assigned Area" value={profile.parentAgent.area || "—"} />
            <DetailRow label="Relationship Status" value={profile.parentAgent.relationshipStatus || "—"} />
          </InfoCard>
          )}
        </aside>

        {/* MIDDLE COLUMN - Basic Details */}
        <main className="profile-middle-column">
          <InfoCard title="Basic Details" icon="👤" borderColor="#2d7d3f">
            <DetailRow label="Name" value={basicDetails?.name} />
            <DetailRow label="Phone" value={basicDetails?.phone} />
            <DetailRow label="Email" value={basicDetails?.email} copyable />
            <DetailRow label="Father Name" value={basicDetails?.fatherName} />
            <DetailRow label="Mother Name" value={basicDetails?.motherName} />
            <DetailRow label="Gender" value={basicDetails?.gender} />
            <DetailRow label="Category" value={basicDetails?.category} />
            <DetailRow label="Religion" value={basicDetails?.religion} />
            <DetailRow label="Nationality" value={basicDetails?.nationality} />
            <DetailRow label="Address" value={basicDetails?.address} />
            <DetailRow label="Aadhaar Number" value={basicDetails?.aadhaarNumber} mask={true} />
            <DetailRow label="PAN Number" value={basicDetails?.panNumber} mask={true} />
          </InfoCard>

          {kycDocuments?.length > 0 && (
            <InfoCard title="KYC Documents" icon="📄" borderColor="#3a9d4a">
              <div className="kyc-list">
                {kycDocuments.map((doc: any) => (
                  <div key={doc.documentType} className="kyc-item">
                    <span className="kyc-type">{doc.documentType}</span>
                    <span className={`kyc-status ${doc.status.toLowerCase()}`}>{doc.status}</span>
                    {doc.reviewedAt && <span className="kyc-reviewed">Reviewed: {new Date(doc.reviewedAt).toLocaleDateString("en-IN")}</span>}
                    {doc.reviewReason && <span className="kyc-reason">{doc.reviewReason}</span>}
                  </div>
                ))}
              </div>
            </InfoCard>
          )}
        </main>

        {/* RIGHT COLUMN - Bank Details */}
        <aside className="profile-right-column">
          <InfoCard title="Bank Details" icon="🏦" borderColor="#0d9488">
            {bankDetails ? (
              <>
                <DetailRow label="Bank Name" value={bankDetails.bankName} />
                <DetailRow label="Branch" value={bankDetails.branch} />
                <DetailRow label="Account Holder" value={bankDetails.accountHolder} />
                <DetailRow label="Account Number" value={bankDetails.accountNumber} mask={true} copyable />
                <DetailRow label="IFSC Code" value={bankDetails.ifscCode} copyable />
              </>
            ) : (
              <div className="no-data">Bank details not configured. Contact ADMIN to update.</div>
            )}
          </InfoCard>

          {user?.role_code !== "SUB_AGENT" && (
          <InfoCard title="My Referral" icon="🔗" borderColor="#0284C7">
            {referral?.registrationCode ? (
              <>
                <DetailRow label="Referral Code" value={referral.registrationCode} copyable />
                <div className="referral-actions">
                  <button className="secondary" onClick={copyReferral} disabled={!referralUrl}><Copy size={14} /> Copy Referral</button>
                  <button className="secondary" onClick={shareReferral} disabled={!referralUrl}><Share2 size={14} /> Share Referral</button>
                </div>
                {!referralUrl && <div className="no-data">Public registration link is not configured yet. Share is limited to your referral code.</div>}
              </>
            ) : (
              <div className="no-data">Referral information is not available.</div>
            )}
          </InfoCard>
          )}

          <div className="security-notice">
            <h4>🔒 Security Notice</h4>
            <ul>
              <li>Sensitive information (Aadhaar, PAN, Account Number) is masked</li>
              <li>Bank details are view-only; contact ADMIN for updates</li>
              <li>KYC documents require ADMIN approval</li>
              <li>Identity/bank detail editing permissions not enabled</li>
            </ul>
          </div>
        </aside>
      </div>

      {shareOpen && (
        <div className="modal-overlay" onClick={() => setShareOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header"><h3>Share Referral</h3><button className="close-btn" onClick={() => setShareOpen(false)}>✕</button></header>
            <div className="modal-body">
              <p>Share your referral link:</p>
              <div className="filters"><div className="filter-group"><input type="text" readOnly value={referralUrl} /></div></div>
              <div className="form-actions">
                <button className="secondary" onClick={() => setShareOpen(false)}>Close</button>
                <button className="primary" onClick={copyReferral} disabled={!referralUrl}><Copy size={14} /> Copy Link</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}