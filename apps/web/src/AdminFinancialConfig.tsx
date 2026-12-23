import React, { useEffect, useState } from "react";
import { Save, RotateCcw, ShieldCheck, Info } from "lucide-react";

interface Props { name?: string; token: string; }

const DRAFT_KEY = "ghhf_admin_fund_config_draft";

export function AdminFinancialConfig({ token }: Props) {
  const [draft, setDraft] = useState<any>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try { const raw = localStorage.getItem(DRAFT_KEY); if (raw) setDraft(JSON.parse(raw)); } catch {}
  }, []);

  const set = (k: string, v: any) => { setDraft((d: any) => ({ ...d, [k]: v })); setSaved(false); };
  const saveDraft = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); setSaved(true); } catch {} };
  const reset = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} setDraft({}); setSaved(false); };

  return (
    <section className="panel admin-fund-config">
      <header className="panel-header">
        <h2><ShieldCheck size={20} /> Financial Policy Drafts (ADMIN)</h2>
        <div className="header-actions">
          <button className="secondary" onClick={reset}><RotateCcw size={15} /> Reset</button>
          <button className="primary" onClick={saveDraft}><Save size={15} /> Save Draft</button>
        </div>
      </header>

      <div className="inc-notice">
        <Info size={15} /> Draft configuration only. Unconfirmed financial policies are not activated. Monetary calculation base remains unresolved and requires owner confirmation.
      </div>

      {saved && <div className="form-hint">Draft saved locally. No policy has been activated.</div>}

      <div className="form-section">
        <h4>Agent Fund Allocation</h4>
        <div className="form-grid">
          <div className="form-group"><label>Fund allocation % (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.fundAllocationPct ?? ""} onChange={e => set("fundAllocationPct", e.target.value)} /></div>
          <div className="form-group"><label>Income wallet % (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.incomePct ?? ""} onChange={e => set("incomePct", e.target.value)} /></div>
          <div className="form-group"><label>Payout wallet % (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.payoutPct ?? ""} onChange={e => set("payoutPct", e.target.value)} /></div>
          <div className="form-group"><label>Withdrawal wallet % (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.withdrawalPct ?? ""} onChange={e => set("withdrawalPct", e.target.value)} /></div>
        </div>
      </div>

      <div className="form-section">
        <h4>Wallet Transfer Rules</h4>
        <div className="form-grid">
          <div className="form-group"><label>Fund → Incentive relationship (draft)</label><input type="text" placeholder="Unconfirmed" value={draft.fundIncentiveRel ?? ""} onChange={e => set("fundIncentiveRel", e.target.value)} /></div>
          <div className="form-group"><label>Transfer approval policy (draft)</label><input type="text" placeholder="Unconfirmed" value={draft.transferPolicy ?? ""} onChange={e => set("transferPolicy", e.target.value)} /></div>
        </div>
      </div>

      <div className="form-section">
        <h4>Withdrawal Limits</h4>
        <div className="form-grid">
          <div className="form-group"><label>Minimum withdrawal (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.minWithdrawal ?? ""} onChange={e => set("minWithdrawal", e.target.value)} /></div>
          <div className="form-group"><label>Maximum withdrawal (draft)</label><input type="number" step="0.01" placeholder="Unconfirmed" value={draft.maxWithdrawal ?? ""} onChange={e => set("maxWithdrawal", e.target.value)} /></div>
          <div className="form-group"><label>Payment authorization policy (draft)</label><input type="text" placeholder="Unconfirmed" value={draft.paymentAuth ?? ""} onChange={e => set("paymentAuth", e.target.value)} /></div>
        </div>
      </div>

      <div className="form-section">
        <h4>Owner-Confirmed Incentive Rules (read-only)</h4>
        <ul className="form-hint">
          <li>First month = exactly 30 days</li>
          <li>Direct Agent: 10% within 30 days, 5% afterward, no Member cap</li>
          <li>Initial Sub-Agent: Parent 1%, Sub-Agent 9% (one-time)</li>
          <li>Sub-Agent Members: first 19 eligible at 9%, Member 20 onward 5%, after 30 days 5%</li>
          <li>Parent Agent: 1% on eligible Sub-Agent Member additions</li>
          <li>Incentives earned only after eligible payment verification and approval</li>
          <li>Monetary calculation base: unresolved (owner confirmation required)</li>
        </ul>
      </div>
    </section>
  );
}

export default AdminFinancialConfig;
