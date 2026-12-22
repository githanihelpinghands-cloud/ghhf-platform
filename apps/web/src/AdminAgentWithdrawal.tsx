import {useEffect,useState} from "react";
import {Wallet,Clock,RefreshCw,History,X,LayoutDashboard} from "lucide-react";
import {CmsDialog} from "./CmsDialog";
import {NavLink} from "react-router-dom";

const origin=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001").replace(/\/$/,"");
const api=origin+"/api/agent/admin/withdrawal";
const statusColor:any={"SUBMITTED":"#6b7280","ADMIN_REVIEW":"#f59e0b","ADMIN_APPROVED":"#3b82f6","ADMIN_REJECTED":"#ef4444","PAID":"#10b981"};
const statusLabel=(w:any)=>w.status==='SUBMITTED'&&w.correction_required?'Returned for correction':w.status==='SUBMITTED'?'Pending Review':w.status==='ADMIN_APPROVED'?'Approved \u2014 Awaiting Manual Payment':w.status;

function fmtDate(value:string|null|undefined){
  if(!value)return "—";
  return new Date(value).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"});
}
function fmtDateTime(value:string|null|undefined){
  if(!value)return "—";
  return new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
}
function fmtAmount(value:any){
  const n=parseFloat(value??0);
  if(!isFinite(n))return "—";
  return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(n);
}

function DetailModal({withdrawal,onClose,onApprove,onReject,onPay,onReturn,token,busy}:{withdrawal:any;onClose:()=>void;onApprove:(reason:string)=>void;onReject:(reason:string)=>void;onReturn:(reason:string)=>void;token:string;onPay:(data:{payment_method:string;payment_reference:string;payment_evidence:string})=>void;busy:boolean}){
  const [payForm,setPayForm]=useState({payment_method:"",payment_reference:"",payment_evidence:"",reauthPassword:""});
  const [confirmed,setConfirmed]=useState(false);
  const [actionReason,setActionReason]=useState("");
  const [review,setReview]=useState<any>(null);
  const [bank,setBank]=useState<any>(null);
  const [bankError,setBankError]=useState("");
  useEffect(()=>{const ctl=new AbortController();fetch(`${origin}/api/agent/withdrawal/${withdrawal.id}/bank-details`,{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:ctl.signal}).then(async r=>{if(!r.ok)throw Error('Bank details unavailable');const d=await r.json();setBank(d.bank_details);setReview(d.review_context)}).catch(e=>{if(e.name!=='AbortError')setBankError('Bank details unavailable')});return()=>ctl.abort()},[withdrawal.id,token]);
  return (
    <CmsDialog title={"Withdrawal Request #"+withdrawal.id.slice(0,8)} onClose={onClose} busy={busy} actions={withdrawal.status==="ADMIN_APPROVED"?(<div className="form-actions" style={{marginTop:12}}>
                <button type="button" className="secondary" disabled={busy} onClick={()=>onClose()}>Cancel</button>
                <button type="button" className="primary" disabled={busy||!payForm.payment_method||!payForm.payment_reference||!payForm.payment_evidence.trim()||!payForm.reauthPassword||!confirmed} onClick={()=>{onPay(payForm);setPayForm(current=>({...current,reauthPassword:""}));setConfirmed(false);}}>Record Payment & Mark Paid</button>
              </div>):review?.can_review?(<div className="form-actions" style={{marginTop:12}}>
                <button type="button" className="secondary" disabled={busy} onClick={()=>onClose()}>Cancel</button>
                <button type="button" className="secondary" disabled={busy} onClick={()=>onReject(actionReason)}>Reject</button>
                {!withdrawal.parent_agent_id&&<button type="button" disabled={busy||withdrawal.correction_required||!actionReason.trim()} onClick={()=>onReturn(actionReason)}>Return for correction</button>}
                <button type="button" className="primary" disabled={busy||!review?.can_approve||!!bankError} onClick={()=>onApprove(actionReason)}>Approve → Awaiting Manual Payment</button>
              </div>):<button type="button" onClick={onClose}>Close</button>}>
<div className="modal-body">
          {withdrawal.bank_warning&&<p role="status">IFSC format looks unusual. Review the submitted bank details before deciding.</p>}
          {withdrawal.status==='SUBMITTED'&&withdrawal.correction_required&&<p>Awaiting Agent correction: {withdrawal.correction_reason}</p>}
          {bankError&&<p role="alert">{bankError}</p>}
          {bank&&<details open><summary>Submitted bank details (unverified)</summary><p>Bank: {bank.bank_name}</p><p>Account holder: {bank.account_holder_name}</p><p>Account: {bank.account_number}</p><p>IFSC: <span data-submitted-ifsc>{bank.ifsc_code}</span></p></details>}
          <div className="detail-grid">
            <div className="detail-row"><span>Agent:</span><strong>{withdrawal.agent_name}</strong></div>
            <div className="detail-row"><span>Amount:</span><strong>{fmtAmount(withdrawal.requested_amount)}</strong></div>
            <div className="detail-row"><span>Reason:</span><strong>{withdrawal.reason}</strong></div>
            <div className="detail-row"><span>Status:</span><span className="badge" style={{background:statusColor[withdrawal.status]||"#6b7280",color:"#fff"}}>{statusLabel(withdrawal)}</span></div>
            <div className="detail-row"><span>Requested:</span><strong>{fmtDateTime(withdrawal.created_at)}</strong></div>
            <div className="detail-row"><span>Admin Reviewed:</span><strong>{fmtDateTime(withdrawal.admin_reviewed_at)}</strong></div>
            <div className="detail-row"><span>Admin Review Reason:</span><strong>{withdrawal.admin_review_reason||"—"}</strong></div>
            <div className="detail-row"><span>Paid At:</span><strong>{fmtDateTime(withdrawal.paid_at)}</strong></div>
            <div className="detail-row"><span>Payment Method:</span><strong>{withdrawal.payment_method||"—"}</strong></div>
            <div className="detail-row"><span>Payment Reference:</span><strong>{withdrawal.payment_reference||"—"}</strong></div>
            <div className="detail-row"><span>Payment Evidence:</span><strong>{withdrawal.payment_evidence||"—"}</strong></div>
            <div className="detail-row"><span>Remaining Available:</span><strong data-admin-available>{withdrawal.remaining_available_balance==null?"Unavailable":fmtAmount(withdrawal.remaining_available_balance)}</strong></div>
            <div className="detail-row"><span>Reserved:</span><strong>{fmtAmount(withdrawal.reserved_withdrawal_amount||0)}</strong></div>
            <div className="detail-row"><span>Total Withdrawn:</span><strong>{fmtAmount(withdrawal.total_withdrawn||0)}</strong></div>
          </div>

          {withdrawal.status==="ADMIN_APPROVED" && (
            <div className="form-section" style={{marginTop:20,borderTop:"1px solid #e5e7eb",paddingTop:16}}>
              <h4>Record Manual Payment</h4>
              <p>Enter payment details after the Foundation has paid manually.</p>
              <div className="form-grid">
                <div className="form-group"><label>Payment Method *</label><select aria-label="Payment method" required value={payForm.payment_method} onChange={e=>setPayForm({...payForm,payment_method:e.target.value})}><option value="">Select method</option><option value="BANK_TRANSFER">Bank transfer</option></select></div>
                <div className="form-group"><label>Payment Reference *</label><input required value={payForm.payment_reference} onChange={e=>setPayForm({...payForm,payment_reference:e.target.value})} placeholder="Transaction reference"/></div>
                <div className="form-group"><label>Payment Evidence / Notes</label><input value={payForm.payment_evidence} onChange={e=>setPayForm({...payForm,payment_evidence:e.target.value})} placeholder="Cheque number, UTR, etc."/></div>
                <div className="form-group"><label htmlFor="payment-reauth">Confirm ADMIN password</label><input id="payment-reauth" type="password" autoComplete="current-password" value={payForm.reauthPassword} onChange={e=>setPayForm({...payForm,reauthPassword:e.target.value})}/></div>
                <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I confirm this payment was completed and the evidence is correct.</label>
              </div>
              
            </div>
          )}

          {review?.can_review && (
            <div className="form-section" style={{marginTop:20,borderTop:"1px solid #e5e7eb",paddingTop:16}}>
              <h4>Admin Review</h4>{review?.direct_admin_review&&<p>Agent own-wallet request. Direct ADMIN review; no Parent Agent step.</p>}
              <p>Approve or reject this withdrawal request.</p>
              <div className="form-group"><label>Review Reason</label><textarea value={actionReason} onChange={e=>setActionReason(e.target.value)} rows={3} placeholder="Enter reason for approval or rejection..."/></div>
              
            </div>
          )}
        </div>
    </CmsDialog>
  );
}

export default function AdminAgentWithdrawal({token}:{token:string}){
  const [rows,setRows]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [statusFilter,setStatusFilter]=useState("ALL");
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [pageSize,setPageSize]=useState(25);
  const [selected,setSelected]=useState<any|null>(null);
  const [busy,setBusy]=useState(false);
  const [showModal,setShowModal]=useState(false);

  async function load(){
    setLoading(true);setError("");
    try{
      const params=new URLSearchParams({page:String(page),pageSize:String(pageSize)});
      if(statusFilter!=="ALL")params.set("status",statusFilter);
      const res=await fetch(api+"?"+params,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      if(!res.ok)throw new Error("Failed to load withdrawal requests");
      const data=await res.json();
      setRows(data.rows||[]);
      setTotal(Number(data.total||0));
    }catch(e:any){setError(e.message||"Unable to load withdrawal requests");}finally{setLoading(false);}
  }

  useEffect(()=>{void load();},[token,page,pageSize,statusFilter]);

  const handleApprove=async(reason:string)=>{
    if(!selected)return;
    setBusy(true);
    try{
      const res=await fetch(`${origin}/api/agent/withdrawal/${selected.id}/admin-review`,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action:"approve",reason})});
      if(!res.ok){const d=await res.json().catch(()=>({}));throw new Error(d.message||"Approval failed");}
      setShowModal(false);setSelected(null);void load();
    }catch(e:any){setError(e.message||"Approval failed");}finally{setBusy(false);}
  };

  const handleReject=async(reason:string)=>{
    if(!selected)return;
    setBusy(true);
    try{
      const res=await fetch(`${origin}/api/agent/withdrawal/${selected.id}/admin-review`,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action:"reject",reason})});
      if(!res.ok){const d=await res.json().catch(()=>({}));throw new Error(d.message||"Rejection failed");}
      setShowModal(false);setSelected(null);void load();
    }catch(e:any){setError(e.message||"Rejection failed");}finally{setBusy(false);}
  };

  const handleReturn=async(reason:string)=>{if(!selected)return;setBusy(true);try{const r=await fetch(origin+'/api/agent/withdrawal/'+selected.id+'/return-correction',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({reason})});if(!r.ok)throw Error('Unable to return request');setShowModal(false);setSelected(null);void load()}catch(e:any){setError(e.message)}finally{setBusy(false)}};
  const handlePay=async(data:{payment_method:string;payment_reference:string;payment_evidence:string})=>{
    if(!selected)return;
    setBusy(true);
    try{
      const res=await fetch(`${origin}/api/agent/withdrawal/${selected.id}/manual-payment`,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({...data,confirmAction:'pay:'+selected.id})});
      if(!res.ok){const d=await res.json().catch(()=>({}));throw new Error(d.message||"Payment recording failed");}
      setShowModal(false);setSelected(null);void load();
    }catch(e:any){setError(e.message||"Payment recording failed");}finally{setBusy(false);}
  };

  const filtered=rows.filter(r=>statusFilter==="ALL"||r.status===statusFilter);
  const totalPages=Math.ceil(total/pageSize)||1;

  return (
    <div className="page-enter">
      <div className="module-heading">
        <div>
          <span className="eyebrow muted">ADMINISTRATION WORKSPACE</span>
          <h1>Agent Withdrawals</h1>
          <p>GITHANII HELPING HANDS FOUNDATION</p>
        </div>
        <NavLink className="secondary" to="/admin/overview"><LayoutDashboard size={17}/> Mission Control</NavLink>
      </div>

      {error&&<div className="error" role="alert">{error}</div>}

      <div className="m05-toolbar" style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",marginBottom:16}}>
        <label>Status
          <select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}>
            <option value="ALL">All</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="ADMIN_REVIEW">Admin Review</option>
            <option value="ADMIN_APPROVED">Awaiting Manual Payment</option>
            <option value="ADMIN_REJECTED">Rejected</option>
            <option value="PAID">Paid</option>
          </select>
        </label>
        <button className="secondary" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button>
        <span style={{marginLeft:"auto"}}>Total: {total} requests</span>
      </div>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th>Agent</th><th>Amount</th><th>Remaining Available</th><th>Status</th><th>Requested</th><th>Paid</th><th>Reference</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading?<tr key="loading"><td colSpan={8}>Loading withdrawal requests…</td></tr>:
            filtered.length===0?<tr key="empty"><td colSpan={7}>No withdrawal requests found.</td></tr>:
            filtered.map(w=><tr key={w.id}>
              <td>{w.agent_name}</td>
              <td>{fmtAmount(w.requested_amount)}</td><td>{w.remaining_available_balance==null?"Unavailable":fmtAmount(w.remaining_available_balance)}</td>
              <td><span className="badge" style={{background:statusColor[w.status]||"#6b7280",color:"#fff"}}>{statusLabel(w)}</span>{w.bank_warning&&<small>IFSC requires review</small>}</td>
              <td>{fmtDateTime(w.created_at)}</td>
              <td>{w.paid_at?fmtDateTime(w.paid_at):"—"}</td>
              <td>{w.payment_reference||"—"}</td>
              <td>
                <button type="button" className="icon-btn" title="View Details" onClick={()=>{setSelected(w);setShowModal(true);}}>👁️</button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>

      {total>0&&(
        <div className="pagination">
          <span>Page {page} of {totalPages}</span>
          <button type="button" className="secondary" disabled={loading||page===1} onClick={()=>setPage(p=>p-1)}>Previous</button>
          <button type="button" className="secondary" disabled={loading||page>=totalPages} onClick={()=>setPage(p=>p+1)}>Next</button>
        </div>
      )}

      {showModal&&selected&&<DetailModal
        withdrawal={selected}
        onClose={()=>{setShowModal(false);setSelected(null);}}
        onApprove={handleApprove}
        onReject={handleReject}
        onPay={handlePay}
          onReturn={handleReturn} token={token}
        busy={busy}
      />}
    </div>
  );
}
