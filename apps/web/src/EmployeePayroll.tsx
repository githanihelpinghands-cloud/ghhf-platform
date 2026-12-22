import {useEffect,useState} from "react";
import {employeeRequest} from "./api";
import {saveEmployeeFile} from "./employeeDownload";

const titles={"salary-overview":"Salary Overview","salary-history":"Salary History",
  "salary-slips":"Salary Slips","salary-deductions":"Salary Deductions"} as const;
type Tab=keyof typeof titles;
type Salary={id:string;salary_month:string;basic_salary:string;allowances:string;approved_incentive_components:string;
  recorded_deductions:string;gross_earnings:string;net_earnings:string;payment_status:string};
const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const amount=(value:string)=>money.format(Number(value));
const fields=[
  ["Basic salary","basic_salary"],["Allowances","allowances"],["Approved incentives","approved_incentive_components"],
  ["Recorded deductions","recorded_deductions"],["Gross earnings","gross_earnings"],["Net earnings","net_earnings"]
] as const;

function saveSlip(record:Salary){
  const rows=["Salary month,Basic,Allowances,Approved incentives,Deductions,Gross,Net",
    [record.salary_month,...fields.map(([,field])=>record[field])].join(",")];
  saveEmployeeFile(new Blob([rows.join("\n")],{type:"text/csv;charset=utf-8"}),"salary-slip-"+record.salary_month+".csv");
}

export default function EmployeePayroll({activeTab="salary-overview"}:{activeTab?:Tab}){
  const [history,setHistory]=useState<Salary[]|null>(null);
  const [error,setError]=useState("");
  const [month,setMonth]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    void employeeRequest<{history:Salary[]}>("/employee/salary",{signal:controller.signal})
      .then(result=>setHistory(result.history),failure=>{
        if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:"Unable to load salary records.");
      });
    return ()=>controller.abort();
  },[]);
  const salary=history?.find(record=>record.salary_month===month)??history?.[0];
  const visible=activeTab==="salary-deductions"?history?.filter(record=>Number(record.recorded_deductions)>0):history;
  return <section className="employee-page">
    <header className="employee-page-header"><h1>{titles[activeTab]}</h1><p>Approved salary records for your employee account.</p></header>
    <div className="employee-section">
      {error?<p role="alert">{error}</p>:!history?<p role="status">Loading salary records…</p>:!salary?<p>No approved salary records are available.</p>:
        activeTab==="salary-overview"?<>
          <label className="employee-filter">Salary month <select value={salary.salary_month} onChange={event=>setMonth(event.target.value)}>
            {history.map(record=><option key={record.id} value={record.salary_month}>{record.salary_month}</option>)}
          </select></label>
          <dl className="employee-record-grid">{fields.map(([label,field])=><div className="employee-record-card" key={field}>
            <dt>{label}</dt><dd>{amount(salary[field])}</dd>
          </div>)}</dl>
        </>:visible?.length===0?<p>No recorded deductions.</p>:
          <div className="employee-table-container"><table>
            <thead><tr><th>Month</th>
              {activeTab==="salary-deductions"?<th>Recorded deductions</th>:<><th>Gross earnings</th><th>Net earnings</th></>}
              {activeTab==="salary-history"&&<th>Payment status</th>}
              {activeTab==="salary-slips"&&<th>Salary slip</th>}
            </tr></thead>
            <tbody>{visible?.map(record=><tr key={record.id}><td>{record.salary_month}</td>
              {activeTab==="salary-deductions"?<td>{amount(record.recorded_deductions)}</td>:<>
                <td>{amount(record.gross_earnings)}</td><td>{amount(record.net_earnings)}</td>
              </>}
              {activeTab==="salary-history"&&<td>{record.payment_status.replaceAll("_"," ")}</td>}
              {activeTab==="salary-slips"&&<td><button type="button" onClick={()=>saveSlip(record)}>Download salary slip</button></td>}
            </tr>)}</tbody>
          </table></div>}
    </div>
  </section>;
}
