import React, { useEffect, useState } from "react";
import { RefreshCw, History, Wallet as WalletIcon, TrendingUp, Clock, CheckCircle2, Lock, LogOut, Users, Network, CreditCard, Plus, FileText, X } from "lucide-react";

interface IncentiveWalletProps {
  request: any;
  token: string;
  onRefresh: () => void;
}

export function IncentiveWallet({ request, onRefresh }: IncentiveWalletProps) {
  const [wallet, setWallet] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [withdrawalForm, setWithdrawalForm] = useState({
    requested_amount: "",
    reason: "",bank_name:"",account_holder_name:"",account_number:"",ifsc_code:""
  });
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const [withdrawalError, setWithdrawalError] = useState("");
  const [correctionId,setCorrectionId]=useState<string|null>(null);
  const [requestKey,setRequestKey]=useState(()=>crypto.randomUUID());

  const load = async () => {
    setLoading(true); setError(""); setUnavailable(false);
    try {
      const [wal, tx, history] = await Promise.all([
        request("/api/agent/wallet"),
        request("/api/agent/wallet/transactions?limit=100"),
        request("/api/agent/withdrawal?pageSize=100"),
      ]);
      if (!wal || !wal.wallet) { setUnavailable(true); setWallet(null); }
      else {
        setWallet(wal.wallet);
        setWithdrawals(history.rows || []);
      }
      setTransactions(tx.rows || []);
    } catch (e: any) {
      setUnavailable(true);
      setError(e.message || "Balance unavailable");
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const fmt = (v: any) => {
    if (v === null || v === undefined || v === "") return "—";
    const n = typeof v === "string" ? parseFloat(v) : v;
    if (!isFinite(n)) return "—";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
  };
  const fmtDate = (d: string) => d ? new Date(d).toLocaleString("en-IN") : "—";
  const fmtDateShort = (d: string) => d ? new Date(d).toLocaleDateString("en-IN") : "—";

  const available = wallet?.availableBalance ?? 0;
  const lastUpdate = transactions[0]?.created_at || null;

  // Registration Incentive Breakdown
  const regDirectMember = Number(wallet?.registrationDirectMemberEarnings ?? 0);
  const regNetwork = Number(wallet?.registrationNetworkEarnings ?? 0);
  const regSubAgentReg = Number(wallet?.registrationSubAgentRegistrationEarnings ?? 0);
  const regTotal = regDirectMember + regNetwork + regSubAgentReg;

  // Collection Incentive Breakdown
  const collDirectAgent = Number(wallet?.collectionDirectAgentEarnings ?? 0);
  const collSubAgent = Number(wallet?.collectionSubAgentEarnings ?? 0);
  const collParentAgent = Number(wallet?.collectionParentAgentEarnings ?? 0);
  const collTotal = collDirectAgent + collSubAgent + collParentAgent;

  // Member-linked breakdown
  const directMemberEarnings = Number(wallet?.directMemberEarnings ?? 0);
  const networkEarnings = Number(wallet?.networkEarnings ?? 0);

  const openWithdrawalModal = () => {
    setCorrectionId(null);
    setRequestKey(crypto.randomUUID());
    setWithdrawalError("");
    setWithdrawalForm({ requested_amount: "", reason: "",bank_name:"",account_holder_name:"",account_number:"",ifsc_code:"" });
    setShowWithdrawalModal(true);
  };

  const openCorrection=async(w:any)=>{try{const d=await request('/api/agent/withdrawal/'+w.id+'/bank-details');const b=d.bank_details;if(!b)throw Error('Bank details unavailable');setCorrectionId(w.id);setWithdrawalError('');setWithdrawalForm({requested_amount:String(w.requested_amount),reason:w.reason||'Correction',bank_name:b.bank_name||'',account_holder_name:b.account_holder_name||'',account_number:b.account_number||'',ifsc_code:b.ifsc_code||''});setShowWithdrawalModal(true)}catch(e:any){setWithdrawalError(e.message)}};
  const closeWithdrawalModal = () => setShowWithdrawalModal(false);

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingWithdrawal(true);
    setWithdrawalError("");
    try {
      const requestedAmount = parseFloat(withdrawalForm.requested_amount);
      if (!requestedAmount || requestedAmount <= 0) throw Error("Enter a valid withdrawal amount.");
      if(!correctionId&&requestedAmount>Number(available))throw Error("Requested amount exceeds the available balance.");
      await request(correctionId?"/api/agent/withdrawal/"+correctionId+"/correct":"/api/agent/withdrawal", {
        method: "POST",
        body: JSON.stringify({
          request_key:requestKey,bank_name:withdrawalForm.bank_name,account_holder_name:withdrawalForm.account_holder_name,account_number:withdrawalForm.account_number,ifsc_code:withdrawalForm.ifsc_code,
          requested_amount: requestedAmount,
          reason: withdrawalForm.reason || "Withdrawal request"
        })
      });
      setShowWithdrawalModal(false);
      await load();
      onRefresh();
    } catch (err: any) {
      setWithdrawalError(err.message || "Failed to submit withdrawal request");
    } finally {
      setSubmittingWithdrawal(false);
    }
  };

  if (loading) return <div className="loading">Loading wallet…</div>;

  if (unavailable || !wallet) {
    return (
      <section className="panel">
        <header className="panel-header"><h2>My Incentive Wallet</h2></header>
        <div className="empty-state">
          <p className="balance-unavailable">Balance unavailable</p>
          <p>We couldn't verify your wallet balance right now.</p>
          <button className="primary" onClick={load}><RefreshCw size={15} /> Retry</button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
      </section>
    );
  }

  return (
    <section className="panel agent-incentive-wallet">
      <header className="panel-header">
        <h2>My Incentive Wallet</h2>
        <div className="header-actions"><button className="secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div>
      </header>

      <div className="wallet-primary">
        <span className="label"><WalletIcon size={16} /> Available Balance</span>
        <span className="amount">{fmt(available)}</span>
        <span className="desc">Last updated: {fmtDate(lastUpdate)}</span>
        <div className="actions">
          <button className="primary" onClick={openWithdrawalModal}><Plus size={14} /> Request Withdrawal</button>
          <button onClick={load}><History size={15} /> Refresh History</button>
        </div>
      </div>

      {/* Registration Incentives Section */}
      <div className="section-header"><h4><Users size={16} /> Registration Incentives</h4></div>
      <div className="wallet-grid" style={{ marginTop: 8, marginBottom: 16 }}>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Direct Member Registrations</span><span className="amount">{fmt(regDirectMember)}</span><span className="desc">Agent 10%/5% on new member registrations</span></div>
        <div className="wallet-card"><span className="label"><Users size={14} /> Sub-Agent Member Registrations</span><span className="amount">{fmt(regNetwork)}</span><span className="desc">Sub-Agent 9%/4% (first 20/30 days), Parent 1%</span></div>
        <div className="wallet-card"><span className="label"><CheckCircle2 size={14} /> Sub-Agent Registrations</span><span className="amount">{fmt(regSubAgentReg)}</span><span className="desc">Separate scheme disabled</span></div>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Total Registration</span><span className="amount">{fmt(regTotal)}</span><span className="desc">All registration incentives combined</span></div>
      </div>

      {/* Collection Incentives Section */}
      <div className="section-header"><h4><CreditCard size={16} /> Regular Collection Incentives</h4></div>
      <div className="wallet-grid" style={{ marginTop: 8, marginBottom: 16 }}>
        {([["Sponsor share",wallet.sponsorShare],["Collector share",wallet.collectorShare],["Same sponsor and collector",wallet.combinedShare],["Earlier unsplit credits",wallet.legacyShare]] as const).map(([name,value]) =>
          <div className="wallet-card" key={name}><span className="label">{name}</span><span className="amount">{fmt(value)}</span></div>)}
        <div className="wallet-card"><span className="label"><Network size={14} /> Parent Agent Network (Collections)</span><span className="amount">{fmt(collParentAgent)}</span><span className="desc">Additional 1% on Sub-Agent collections</span></div>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Total Collections</span><span className="amount">{fmt(collTotal)}</span><span className="desc">All collection incentives combined</span></div>
      </div>

      {/* Legacy Combined View (for backward compatibility) */}
      <div className="section-header"><h4>Combined Summary (Legacy View)</h4></div>
      <div className="wallet-grid" style={{ marginTop: 8, marginBottom: 16 }}>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Lifetime Earnings</span><span className="amount">{fmt(wallet.lifetimeEarnings)}</span><span className="desc">All-time earned incentives</span></div>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Direct Member</span><span className="amount">{fmt(directMemberEarnings)}</span><span className="desc">Direct Member incentives</span></div>
        <div className="wallet-card"><span className="label"><TrendingUp size={14} /> Network</span><span className="amount">{fmt(networkEarnings)}</span><span className="desc">Sub-Agent network incentives</span></div>
        <div className="wallet-card"><span className="label"><Clock size={14} /> Pending</span><span className="amount">{fmt(wallet.pendingBalance)}</span><span className="desc">Not yet withdrawable</span></div>
        <div className="wallet-card"><span className="label"><CheckCircle2 size={14} /> Approved</span><span className="amount">{fmt(wallet.approvedBalance)}</span><span className="desc">Approved balance</span></div>
        <div className="wallet-card"><span className="label"><Lock size={14} /> Reserved</span><span className="amount">{fmt(wallet.reservedWithdrawalAmount)}</span><span className="desc">Reserved for withdrawal</span></div>
        <div className="wallet-card"><span className="label"><LogOut size={14} /> Total Withdrawn</span><span className="amount">{fmt(wallet.totalWithdrawn)}</span><span className="desc">Paid withdrawals</span></div>
      </div>

      {/* Withdrawal History Section */}
      <div className="section-header"><h4><FileText size={16} /> Withdrawal History</h4></div>
      <div className="table-container">
        {withdrawals.length === 0 ? (
          <div className="empty-state"><p>No withdrawal requests yet.</p></div>
        ) : (
          <table className="data-table">
            <thead><tr><th>Request Date</th><th>Amount</th><th>Status</th><th>Payment Date</th><th>Reference</th></tr></thead>
            <tbody>
              {withdrawals.map(w => (
                <tr key={w.id}>
                  <td>{fmtDateShort(w.created_at)}</td>
                  <td>{fmt(w.requested_amount)}</td>
                  <td><span className={`badge ${w.status === "PAID" ? "success" : w.status === "ADMIN_APPROVED" ? "warning" : w.status === "ADMIN_REJECTED" ? "danger" : "info"}`}>{w.status==='SUBMITTED'&&w.correction_required?'Returned for correction':w.status==='SUBMITTED'?'Pending Review':w.status==='ADMIN_APPROVED'?'Approved \u2014 Awaiting Manual Payment':w.status}</span>{w.bank_warning&&<small>IFSC format needs ADMIN review</small>}{w.status==='SUBMITTED'&&w.correction_required&&<><p>{w.correction_reason}</p><button type="button" onClick={()=>void openCorrection(w)}>Correct bank details</button></>}</td>
                  <td>{w.paid_at ? fmtDateShort(w.paid_at) : "—"}</td>
                  <td>{w.payment_reference || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="section-header"><h4>Transaction History</h4></div>
      <div className="table-container">
        {transactions.length === 0 ? (
          <div className="empty-state"><p>No transactions yet.</p></div>
        ) : (
          <table className="data-table">
            <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead>
            <tbody>
              {transactions.map(t => (
                <tr key={t.id}>
                  <td>{fmtDate(t.created_at)}</td>
                  <td>{t.entry_type.replaceAll("_"," ")} {t.calculation_basis?.component && <strong> · {t.calculation_basis.component}</strong>}</td>
                  <td>{fmt(t.amount)}</td>
                  <td><span className={`badge ${t.status === "APPROVED" ? "success" : t.status === "PENDING" ? "warning" : t.status === "REJECTED" ? "danger" : "info"}`}>{t.status}</span></td>
                  <td>{t.source_entity_id?.slice(0, 8) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Request Withdrawal Modal */}
      {showWithdrawalModal && (
        <div className="modal-overlay" onClick={closeWithdrawalModal}>
          <div className="modal" style={{ maxWidth: "420px" }} onClick={e => e.stopPropagation()}>
            <header className="modal-header">
              <h3>Request Withdrawal</h3>
              <button className="close-btn" onClick={closeWithdrawalModal}><X size={20} /></button>
            </header>
            <div className="modal-body">
              {withdrawalError && <div className="error" role="alert">{withdrawalError}</div>}
              <form onSubmit={handleSubmitWithdrawal}>
                <p>Available now: <strong data-current-available>{fmt(available)}</strong></p>
                <p>Withdrawal amount: <strong data-requested-amount>{fmt(withdrawalForm.requested_amount||0)}</strong></p>
                <p>Remaining available after reservation: <strong data-remaining-available>{fmt(correctionId?Number(available):Number(available)-Number(withdrawalForm.requested_amount||0))}</strong></p>
                <div className="form-group">
                  <label>Requested Amount (₹) *</label>
                  <input aria-label="Withdrawal amount" readOnly={!!correctionId} type="number" step="0.01" min="1" max={correctionId?undefined:Number(available)} required value={withdrawalForm.requested_amount} onChange={e => setWithdrawalForm({...withdrawalForm, requested_amount: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Reason for Withdrawal</label>
                  <textarea value={withdrawalForm.reason} onChange={e => setWithdrawalForm({...withdrawalForm, reason: e.target.value})} rows={3} placeholder="Optional reason..." />
                </div>
                {([['bank_name','Bank name'],['account_holder_name','Account holder'],['account_number','Bank account number'],['ifsc_code','IFSC code']] as const).map(([field,label])=><div className="form-group" key={field}><label>{label}<input maxLength={field==="ifsc_code"?128:field==="account_number"?30:field==="account_holder_name"?150:100} aria-label={label} required value={withdrawalForm[field]} onChange={e=>setWithdrawalForm({...withdrawalForm,[field]:e.target.value})}/></label></div>)}
                {withdrawalForm.ifsc_code&&!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(withdrawalForm.ifsc_code)&&<p role="status">IFSC format looks unusual. You can submit it for ADMIN review.</p>}
                <div className="form-actions">
                  <button type="button" className="secondary" onClick={closeWithdrawalModal}>Cancel</button>
                  <button type="submit" className="primary" disabled={submittingWithdrawal}>
                    {submittingWithdrawal ? "Submitting…" : "Submit Withdrawal Request"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default IncentiveWallet;
