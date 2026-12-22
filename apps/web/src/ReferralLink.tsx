import React, { useEffect, useState } from "react";

interface ReferralLinkProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function ReferralLink({ request, token, onRefresh }: ReferralLinkProps) {
  const [referral, setReferral] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    request("/api/agent/referral")
      .then((result: any) => {
        if (active) setReferral(result);
      })
      .catch((err: any) => {
        if (active) setError(err.message || "Failed to load referral details");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [request]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(""), 2000);
    });
  };

  if (loading) return <div className="loading">Loading referral details...</div>;
  if (error) return <div className="error" role="alert">{error}</div>;
  if (!referral) return <div className="error">Referral details not available</div>;

  return (
    <section className="panel referral-link-panel">
      <header className="panel-header">
        <h2>Referral Link & Registration Code</h2>
        <div className="header-actions">
          <button className="secondary" onClick={onRefresh}>🔄 Refresh</button>
        </div>
      </header>

      <div className="referral-cards">
        <div className="referral-card">
          <h4>Registration Code</h4>
          <div className="referral-value code-value">{referral.registrationCode}</div>
          <button
            className="secondary"
            onClick={() => handleCopy(referral.registrationCode, "code")}
          >
            {copied === "code" ? "✓ Copied" : "📋 Copy Code"}
          </button>
        </div>

        <div className="referral-card">
          <h4>Referral Link</h4>
          <div className="referral-value link-value">{referral.referralLink}</div>
          <button
            className="secondary"
            onClick={() => handleCopy(referral.referralLink, "link")}
          >
            {copied === "link" ? "✓ Copied" : "📋 Copy Link"}
          </button>
        </div>
      </div>

      <div className="referral-instructions">
        <h4>How to use your referral</h4>
        <ul>
          <li>Share your referral link with prospective members and sub-agents.</li>
          <li>Share your registration code so new registrations are attributed to you.</li>
          <li>Registrations made through your link are tracked to your network.</li>
          <li>Direct member registrations generate incentives per the configured rules.</li>
        </ul>
      </div>

      <div className="config-notice">
        <h4>⚠️ Configuration Required</h4>
        <p>Incentive generation from referrals is queued but not posted until incentive rules are activated by ADMIN.</p>
      </div>
    </section>
  );
}

export default ReferralLink;