import {useEffect,useState} from "react";
import {employeeRequest} from "./api";

type Incentive={id:string;rule_name:string;calculated_amount:string;approval_status:string;approval_at:string|null};
type Tab="my-incentives"|"incentive-history";
const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});

export default function EmployeeIncentives({activeTab="my-incentives"}:{activeTab?:Tab}){
  const [items,setItems]=useState<Incentive[]|null>(null);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    void employeeRequest<{incentives:Incentive[]}>("/employee/incentives",{signal:controller.signal})
      .then(result=>setItems(result.incentives),failure=>{
        if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:"Unable to load incentives.");
      });
    return ()=>controller.abort();
  },[]);
  const visible=items?.filter(item=>activeTab==="my-incentives"?item.approval_status==="approved":!status||item.approval_status===status);
  return <section className="employee-page">
    <header className="employee-page-header"><h1>{activeTab==="my-incentives"?"My Incentives":"Incentive History"}</h1>
      <p>Incentive records calculated for your employee account.</p></header>
    <div className="employee-section">
      {activeTab==="incentive-history"&&<label className="employee-filter">Status <select value={status} onChange={event=>setStatus(event.target.value)}>
        <option value="">All</option><option value="approved">Approved</option><option value="pending">Pending</option><option value="rejected">Rejected</option>
      </select></label>}
      {error?<p role="alert">{error}</p>:!visible?<p role="status">Loading incentives…</p>:visible.length===0?<p>No incentives in this view.</p>:
        <div className="employee-table-container"><table>
          <thead><tr><th>Incentive rule</th><th>Amount</th><th>Status</th><th>Approved on</th></tr></thead>
          <tbody>{visible.map(item=><tr key={item.id}>
            <td>{item.rule_name}</td><td>{money.format(Number(item.calculated_amount))}</td>
            <td><span className="status-badge">{item.approval_status}</span></td>
            <td>{item.approval_at?new Date(item.approval_at).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"}):"—"}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>
  </section>;
}
