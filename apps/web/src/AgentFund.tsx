import React,{useEffect,useState} from "react";
import {exportFinanceRows} from "./financeReporting";
type Row=Record<string,any>;
type FinanceRequest=(path:string,options?:RequestInit)=>Promise<any>;
const sections=["transactions","custody","deposits","reconciliations"] as const;
type Section=typeof sections[number];
const columns:Record<Section,string[]>={
  transactions:["occurred_at","reference","transaction_type","direction","amount","currency","reconciliation_id"],
  custody:["created_at","collection_id","amount","status","confirmed_at"],
  deposits:["submitted_at","reference_number","payment_method","amount","status","reconciled_at"],
  reconciliations:["period_start","period_end","statement_balance","ledger_balance","variance","status","notes"]
};

export default function AgentFund({agents,request,token,onRefresh}:{agents:Row[];request:FinanceRequest;token:string;onRefresh:()=>void}) {
  const [agentId,setAgentId]=useState("");
  const [section,setSection]=useState<Section>("transactions");
  const [rows,setRows]=useState<Row[]>([]);
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [editor,setEditor]=useState<"custody"|"deposits"|"reconciliations"|null>(null);
  const [depositFiles,setDepositFiles]=useState<Record<string,Row[]>>({});
  const base="/agent-funds/"+encodeURIComponent(agentId);
  const selected=agents.find(agent=>agent.agent_id===agentId);
  useEffect(()=>{
    let active=true;
    setRows([]);
    setError("");
    if(!agentId){setLoading(false);return;}
    setLoading(true);
    request(section==="reconciliations"?"/agent-funds/reconciliations":base+"/"+section)
      .then(result=>{if(active)setRows(result.rows.filter((row:Row)=>row.agent_id===agentId));})
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Unable to load agent fund");})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[agentId,section,refresh]);
  const matches=rows.filter(row=>columns[section].some(key=>String(row[key]??"").toLowerCase().includes(query.toLowerCase())));
  const visible=matches.slice((page-1)*25,page*25);
  async function mutate(path:string,body:Record<string,unknown>,success:string){
    setBusy(true);setError("");setMessage("");
    try{
      await request(path,{method:"POST",body:JSON.stringify(body)});
      setMessage(success);setEditor(null);setRefresh(value=>value+1);onRefresh();
    }catch(reason){setError(reason instanceof Error?reason.message:"Agent fund update failed");}
    finally{setBusy(false);}
  }
  function action(row:Row){
    if(section==="custody"&&row.status==="DECLARED")return ["Confirm custody",base+"/custody/"+row.id+"/confirm"];
    if(section==="deposits"&&row.status==="SUBMITTED")return ["Verify deposit",base+"/deposits/"+row.id+"/verify"];
    if(section==="deposits"&&row.status==="VERIFIED")return ["Reconcile deposit",base+"/deposits/"+row.id+"/reconcile"];
    return null;
  }
  return <section className="panel broadcast-tools">
    <h3>Agent fund activity</h3>
    <div className="m05-toolbar">
      <label>Agent <select value={agentId} disabled={busy} onChange={event=>{setAgentId(event.target.value);setPage(1);setEditor(null);}}>
        <option value="">Select an agent</option>{agents.map(agent=><option key={agent.agent_id} value={agent.agent_id}>{agent.full_name} {agent.agent_number?("("+agent.agent_number+")"):""}</option>)}
      </select></label>
      <label>Activity <select value={section} disabled={busy} onChange={event=>{setSection(event.target.value as Section);setPage(1);setEditor(null);}}>
        {sections.map(item=><option key={item} value={item}>{item}</option>)}
      </select></label>
      {agentId&&<><input aria-label="Search agent activity" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/>
        <button type="button" className="secondary" disabled={loading||!visible.length} onClick={()=>exportFinanceRows("agent-fund-"+section,visible.map(row=>Object.fromEntries(columns[section].map(key=>[key,row[key]]))))}>Export current page CSV</button>
        {section!=="transactions"&&<button type="button" className="secondary" disabled={busy} onClick={()=>setEditor(section)}>{section==="custody"?"Declare custody":section==="deposits"?"Submit deposit":"Prepare reconciliation"}</button>}</>}
    </div>
    {!agents.length&&<p role="status">No agent accounts in this view.</p>}
    {selected&&<div className="profile-row-actions"><p><ProfileLink id={selected.agent_id}>{selected.full_name}</ProfileLink> · Recorded balance {selected.balance} · {selected.transaction_count} transactions</p>
      <ProfileLink className="secondary" id={selected.agent_id}>View Profile</ProfileLink></div>}
    {error&&<p className="m05-error" role="alert">{error}</p>}{message&&<p className="m05-message" role="status">{message}</p>}
    {editor&&<form className="broadcast-form" onSubmit={event=>{
      event.preventDefault();
      const body=Object.fromEntries(Array.from(new FormData(event.currentTarget)).filter(([,value])=>value!==""));
      void mutate(editor==="reconciliations"?"/agent-funds/reconciliations":base+"/"+editor,
        editor==="reconciliations"?{...body,agent_id:agentId}:body,"Agent fund record saved");
    }}>
      {editor==="reconciliations"?<>
        <label>Period start<input name="period_start" type="date" required/></label>
        <label>Period end<input name="period_end" type="date" required/></label>
        <label>Statement balance<input name="statement_balance" type="number" step=".01" required/></label>
        <label>Notes<textarea name="notes" maxLength={1000}/></label>
      </>:<>
        <label>Amount<input name="amount" type="number" min=".01" step=".01" required/></label>
        {editor==="custody"?<label>Collection ID<input name="collection_id"/></label>:<>
          <label>Payment method<select name="payment_method" required><option value="">Select</option><option>CASH</option><option>BANK_TRANSFER</option><option>UPI_RECORDED</option><option>CHEQUE</option></select></label>
          <label>Deposit reference<input name="reference_number" maxLength={120} required/></label>
        </>}
      </>}
      <button className="primary" disabled={busy}>Save</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>setEditor(null)}>Cancel</button>
    </form>}
    {agentId&&<>
      <div className="table-scroll"><table className="m05-table"><thead><tr>{columns[section].map(key=><th key={key}>{key.replaceAll("_"," ")}</th>)}<th>Actions</th></tr></thead>
        <tbody>{visible.map(row=>{const command=action(row);return <tr key={row.id}>
          {columns[section].map(key=><td key={key}>{String(row[key]??"")}</td>)}
          <td>{command&&<button type="button" className="secondary" disabled={busy} onClick={()=>{
            const cheque=command[0]==="Verify deposit"&&row.payment_method==="CHEQUE";
            if(window.confirm(cheque?"Confirm bank evidence proves this cheque cleared?":command[0]+"?")){
              void mutate(command[1],cheque?{cheque_cleared:true}:{},"Agent fund status updated");
            }
          }}>{command[0]}</button>}
          {section==="deposits"&&Object.hasOwn(row,"cheque_cleared_at")&&<details>
            <summary>Deposit evidence</summary>
            {row.status==="SUBMITTED"&&<form onSubmit={async event=>{
              event.preventDefault();
              const form=event.currentTarget;
              const data=new FormData(form);
              const file=data.get("file");
              if(!(file instanceof File)||!file.size)return;
              const query=new URLSearchParams({filename:file.name});
              if(data.get("clearance"))query.set("kind","CHEQUE_CLEARANCE");
              setBusy(true);setError("");
              try{
                const endpoint=base+"/deposits/"+row.id+"/evidence";
                await request(endpoint+"?"+query,{method:"PUT",headers:{"Content-Type":file.type},body:file});
                setDepositFiles(previous=>{const next={...previous};delete next[row.id];return next;});
                setMessage("Deposit evidence attached");form.reset();
              }catch(error){setError((error as Error).message);}
              finally{setBusy(false);}
            }}>
              <label>Supporting file<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required/></label>
              {row.payment_method==="CHEQUE"&&<label><input type="checkbox" name="clearance"/> Bank clearance evidence</label>}
              <button className="secondary" disabled={busy}>Attach evidence</button>
            </form>}
            <button type="button" className="secondary" onClick={async()=>{
              try{
                const result=await request(base+"/deposits/"+row.id+"/evidence");
                setDepositFiles(previous=>({...previous,[row.id]:result.rows}));
              }catch(error){setError((error as Error).message);}
            }}>List evidence files</button>
            {depositFiles[row.id]?.map(file=><button type="button" className="secondary" key={file.id} onClick={async()=>{
              try{
                const origin=import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001";
                const response=await fetch(origin+"/api/finance"+base+"/deposits/"+row.id+"/evidence/"+file.id,{headers:{Authorization:"Bearer "+token}});
                if(!response.ok)throw new Error("Unable to download deposit evidence");
                const url=URL.createObjectURL(await response.blob());
                const link=document.createElement("a");link.href=url;link.download=file.original_name;link.click();
                setTimeout(()=>URL.revokeObjectURL(url),1000);
              }catch(error){setError((error as Error).message);}
            }}>{file.original_name}</button>)}
          </details>}</td>
        </tr>;})}</tbody>
      </table></div>
      {!visible.length&&<p role="status">{loading?"Loading agent activity…":"No matching records."}</p>}
      <div className="pagination"><span>{matches.length} records · Page {page}</span>
        <button type="button" className="secondary" disabled={loading||page===1} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <button type="button" className="secondary" disabled={loading||page*25>=matches.length} onClick={()=>setPage(value=>value+1)}>Next</button>
      </div>
    </>}
  </section>;
}
import {ProfileLink} from "./AdminProfile";
