import {Overlay} from "./Overlay";
import {financialPage,showFinancialRecord} from "./financialFixtureView";
import {allowCampaignFixture,qaFixtureControl,showQaFixtures,subscribeQaFixtures} from "./qaCampaignPresentation";
import AgentFund from "./AgentFund";
import {exportFinanceRows,totalsByCurrency} from "./financeReporting";
import {printReport} from "./printReport";
import {ProfileLink} from "./AdminProfile";
import {FinancialActivationStatus,type FinancialActivationState} from "./FinancialActivation";
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from "react";
import {useLocation} from "react-router-dom";
import {consumeDonationIntent,linkedCampaignId,QA_CAMPAIGN_SUPPRESSION_EVENT} from "./campaignPopupQueue";
import {Plus,Search,RefreshCw,X,Printer,ShieldCheck,Upload,ReceiptText,WalletCards} from "lucide-react";

const BASE=(import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api/finance";
type Row=Record<string,any>;
const readinessLabels:Record<string,string>={
  accounts:"Approved ledger accounts",opening_balances:"Opening balances",mappings:"Approved posting mappings",
  payment_methods:"Manual payment methods",settings:"Currency, limits and receipt prefix",
  agent_configuration:"Agent receivable configuration",restricted_runtime:"Restricted database runtime",
  journal_integrity:"Posted journal balance",integration_locks:"Integration locks",
  independent_officer_permissions:"Independent officer permissions",genuine_officer_confirmation:"Genuine officer confirmation",
  protected_write_gateway_qualification:"Protected write gateway qualification",recovery_qualification:"Recovery qualification"
};

const permissionOptions=[
  "finance.transactions.read","finance.evidence.submit","finance.transactions.verify",
  "finance.transactions.approve","finance.ledger.read","finance.receipts.read",
  "finance.reconciliation.read","finance.reconciliation.verify",
  "finance.agent_funds.read","finance.agent_funds.write","finance.agent_funds.reconcile",
  "finance.collection.reject","finance.donation.reject"
];

export default function Financial({name,token,adminId}:{name:string;token:string;adminId:string}) {
  const location=useLocation();
  const fixtureView=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const previousFixtureView=useRef(fixtureView);
  const campaignId=name==="Donations"?linkedCampaignId(location.search):null;
  const collectionNames=["All Collections","Approved Collections","Pending Collections","Rejected Collections","Collection Reports"];
  const isCollection=collectionNames.includes(name);
  const isDonation=name==="Donations"||name==="Print Donation Slip"||name==="Donations & Collections";
  const isAgent=name==="Agent Fund";
  const isSettings=name==="Financial Settings";
  const isActivation=name==="Financial Activation";
  const isPrint=name==="Print Donation Slip";
  const isCombined=name==="Donations & Collections";
  const kind=isCollection?"collections":"donations";

  const [rows,setRows]=useState<Row[]>([]);
  const [stats,setStats]=useState<Row[]>([]);
  const [settings,setSettings]=useState<Row|null>(null);
  const [readiness,setReadiness]=useState<FinancialActivationState|null>(null);
  const [accounts,setAccounts]=useState<Row[]>([]);
  const [mappings,setMappings]=useState<Row[]>([]);
  const [methods,setMethods]=useState<Row[]>([]);
  const [accountants,setAccountants]=useState<Row[]>([]);
  const [receipts,setReceipts]=useState<Row[]>([]);
  const [query,setQuery]=useState("");
  const scopedStatus=name==="Approved Collections"?"APPROVED":name==="Pending Collections"?"IN_REVIEW":name==="Rejected Collections"?"REJECTED":"";
  const [status,setStatus]=useState(scopedStatus);
  const [page,setPage]=useState(1);
  const [total,setTotal]=useState(0);
  const [lastPage,setLastPage]=useState(1);
  const [evidence,setEvidence]=useState<Row[]>([]);
  const [detailsLoading,setDetailsLoading]=useState(false);
  const loadSequence=useRef(0);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [drawer,setDrawer]=useState(false);
  const [linkedFinance,setLinkedFinance]=useState<"checking"|"enabled"|"locked">("checking");
  const [selected,setSelected]=useState<Row|null>(null);
  const [payerPhoto,setPayerPhoto]=useState("");
  const [photoFile,setPhotoFile]=useState<File|null>(null);
  const [photoAttested,setPhotoAttested]=useState(false);
  const [form,setForm]=useState<Row>({});
  const [reason,setReason]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [clearanceEvidence,setClearanceEvidence]=useState(false);
  const [permissionUser,setPermissionUser]=useState("");
  const [permissionCode,setPermissionCode]=useState(permissionOptions[0]);
  const [permissionReason,setPermissionReason]=useState("");

  useEffect(()=>{
    setPayerPhoto("");setPhotoFile(null);setPhotoAttested(false);
    if(!drawer||!isCollection||!selected?.id||!selected.photo_available)return;
    const controller=new AbortController();
    let url="";
    void fetch(BASE+"/collections/"+selected.id+"/payer-photo",{
      headers:{Authorization:"Bearer "+token},signal:controller.signal
    }).then(async response=>{
      if(!response.ok)return;
      const blob=await response.blob();
      if(!controller.signal.aborted){url=URL.createObjectURL(blob);setPayerPhoto(url);}
    }).catch(()=>{});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[drawer,isCollection,selected?.id,selected?.photo_available,selected?.photo_revision,token]);

  async function uploadPayerPhoto(row:Row){
    if(!photoFile||!photoAttested)return;
    setBusy(true);setError("");
    try {
      const response=await fetch(BASE+"/collections/"+row.id+"/payer-photo",{method:"PUT",body:photoFile,
        headers:{Authorization:"Bearer "+token,"Content-Type":photoFile.type,"X-Actual-Payer-Photo":"true"}});
      const result=await response.json();
      if(!response.ok)throw new Error(result.message||"Photo upload failed");
      setSelected(current=>current?.id===row.id?{...current,photo_available:true,photo_revision:Date.now()}:current);
      setMessage("Verified payer photograph saved");await load();
    } catch(reason){setError(reason instanceof Error?reason.message:"Photo upload failed");}
    finally{setBusy(false);}
  }

  async function request(path:string,options:RequestInit={}) {
    const fixtureOption=fixtureView&&(!options.method||options.method==="GET")?
      (path.includes("?")?"&":"?")+"includeFixtures=true":"";
    const response=await fetch(BASE+path+fixtureOption,{
      ...options,
      headers:{
        Authorization:`Bearer ${token}`,
        "Content-Type":"application/json",
        ...(options.headers||{})
      }
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message||`Request failed (${response.status})`);
    return data;
  }

  async function load() {
    const sequence=++loadSequence.current;
    const active=()=>sequence===loadSequence.current;
    const visible=(group:"collections"|"donations",row:Row)=>showFinancialRecord(group,row.id,fixtureView)&&allowCampaignFixture(row.campaign_id);
    const list=(group:"collections"|"donations")=>financialPage<Row>(page,25,(number,size)=>request("/"+group+"?"+new URLSearchParams({page:String(number),pageSize:String(size),q:query,...(status?{status}:{})})),row=>visible(group,row),qaFixtureControl&&!fixtureView,active);
    setLoading(true); setError("");
    try {
      if(isActivation){
        const result=await request("/readiness");
        if(active())setReadiness(result);
        return;
      }
      if(isSettings) {
        const [s,a,m,p,u,r]=await Promise.all([
          request("/settings"),request("/accounts"),request("/account-mappings"),
          request("/payment-methods"),request("/accountant-permissions"),request("/readiness")
        ]);
        if(!active())return;
        setSettings(s);setAccounts((a.rows||[]).filter((row:Row)=>showFinancialRecord("accounts",row.id,fixtureView)));
        setMappings((m.rows||[]).filter((row:Row)=>showFinancialRecord("mappings",row.id,fixtureView)));
        setMethods(p.rows||[]);setAccountants((u.rows||[]).filter((row:Row)=>showFinancialRecord("employees",row.id,fixtureView)));
        setReadiness(r);
        return;
      }
      if(isPrint) {
        const data=await request("/receipts");
        const authorized=data.rows.filter((row:Row)=>showFinancialRecord("receipts",row.id,fixtureView));
        const details:Row[]=[];
        for(let start=0;start<authorized.length;start+=8){
          if(sequence!==loadSequence.current)return;
          const batch=await Promise.all(authorized.slice(start,start+8).map((row:Row)=>request("/receipts/"+row.id)));
          details.push(...batch.filter(row=>row.record_type==="DONATION"));
        }
        if(sequence===loadSequence.current)setReceipts(details);
        return;
      }
      if(isAgent) {
        const result=await request("/agent-funds");
        if(active())setRows((result.rows||[]).filter((row:Row)=>showFinancialRecord("agents",row.agent_id,fixtureView)));
        return;
      }
      if(isCombined) {
        const [c,d]=await Promise.all([list("collections"),list("donations")]);
        if(sequence!==loadSequence.current)return;
        setTotal(c.total+d.total);setLastPage(Math.max(1,Math.ceil(Math.max(c.total,d.total)/25)));
        setRows([
          ...((c.rows||[]).map((r:Row)=>({...r,_entity:"Collection"}))),
          ...((d.rows||[]).map((r:Row)=>({...r,_entity:"Donation"})))
        ]);
        const summary=await request("/stats");
        if(sequence===loadSequence.current)setStats(summary.rows||[]);
        return;
      }
      const data=await list(kind);
      if(sequence!==loadSequence.current)return;
      setRows(data.rows||[]);setTotal(data.total);setLastPage(Math.max(1,Math.ceil(data.total/25)));
      const summary=await request("/"+kind+"/stats");
      if(sequence===loadSequence.current)setStats(summary.rows||[]);
    } catch(e) {if(sequence===loadSequence.current){setError((e as Error).message);if(isActivation)setReadiness(null);}}
    finally {if(sequence===loadSequence.current)setLoading(false);}
  }

  useEffect(()=>{void load();return ()=>{loadSequence.current++;};},
    [token,isPrint?1:page,isPrint?"":query,status,name,fixtureView]);

  useEffect(()=>{
    if(previousFixtureView.current===fixtureView)return;
    previousFixtureView.current=fixtureView;
    setPage(1);setSelected(null);setDrawer(false);setEvidence([]);setFile(null);
  },[fixtureView]);

  const matchingReceipts=receipts.filter(row=>showFinancialRecord("receipts",row.id,fixtureView)).filter(row=>[row.receipt_number,row.recipient_name,row.transaction_identifier].some(value=>String(value??"").toLowerCase().includes(query.toLowerCase())));
  const receiptPage=matchingReceipts.slice((page-1)*25,page*25);
  const pageLimit=isPrint?Math.max(1,Math.ceil(matchingReceipts.length/25)):lastPage;
  const pagination=<div className="pagination">
    <span>{isPrint?matchingReceipts.length:total} matching records � Page {page} of {pageLimit}{isCombined?" � 25 per record type":""}</span>
    <button className="secondary" type="button" disabled={loading||page<=1} onClick={()=>setPage(value=>value-1)}>Previous</button>
    <button className="secondary" type="button" disabled={loading||page>=pageLimit} onClick={()=>setPage(value=>value+1)}>Next</button>
  </div>;
  const presentationRows=rows.filter(row=>showFinancialRecord(row._entity==="Collection"||isCollection?"collections":"donations",row.id,fixtureView)&&allowCampaignFixture(row.campaign_id));
  const reportRows=(records:Row[])=>records.map(row=>({
    type:row._entity??(isCollection?"Collection":"Donation"),reference:row.reference,
    amount:row.amount,currency:row.currency,status:row.status,date:row.collected_at??row.donated_at,
    category:row.category??row.purpose,campaign_id:row.campaign_id,
    ...(isCollection?{collection_id:row.id,payer:row.payer_name,payer_id:row.payer_id,
      collector:row.collector_name,collector_id:row.collector_id,collector_phone:row.collector_phone,
      parent_agent:row.parent_agent_name,parent_agent_id:row.parent_agent_id,parent_agent_phone:row.parent_agent_phone,
      payment_method:row.payment_method,pending_reason:row.pending_reason,evidence_count:row.evidence_count,
      verified_at:row.verified_at,approved_at:row.approved_at,approver:row.approver_name,receipt:row.receipt_number}: {})
  }));

  async function openRecord(row:Row){
    const entity=row._entity==="Donation"?"donations":row._entity==="Collection"?"collections":kind;
    setError("");setReason("");setPhotoAttested(false);setFile(null);setEvidence([]);setSelected(row);setDrawer(true);setDetailsLoading(true);
    try {
      const [detail,files]=await Promise.all([request("/"+entity+"/"+row.id),request("/"+entity+"/"+row.id+"/evidence")]);
      setSelected(current=>current?.id===row.id?{...detail,_entity:row._entity}:current);
      setEvidence(files.rows||[]);
    }catch(reason){setError(reason instanceof Error?reason.message:"Record details unavailable");}
    finally{setDetailsLoading(false);}
  }

  useEffect(()=>{
    const record=new URLSearchParams(location.search).get("record");
    if(isCollection && record && /^[0-9a-f-]{36}$/i.test(record)) void openRecord({id:record});
  },[isCollection,location.search,token]);

  async function downloadEvidence(row:Row){
    try{
      const response=await fetch(BASE+"/evidence/"+encodeURIComponent(row.id),{headers:{Authorization:"Bearer "+token}});
      if(!response.ok)throw new Error("Evidence download was denied or unavailable.");
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement("a");link.href=url;link.download=row.original_name||"financial-evidence";link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(reason){setError(reason instanceof Error?reason.message:"Evidence download failed");}
  }

  const openCreate=useCallback((linkedId:string|null=null)=>{
    setSelected(null);
    setForm(isCollection?
      {collector_id:"",payer_id:"",amount:"",category:"",payment_method:"CASH",payment_reference:"",collected_at:"",description:""}:
      {donor_name:"",donor_user_id:"",amount:"",purpose:"",payment_method:"CASH",payment_reference:"",donated_at:"",notes:"",...(linkedId?{campaign_id:linkedId}:{})});
    setReason("");setError("");setDrawer(true);
  },[isCollection]);

  useEffect(()=>{
    if(campaignId&&consumeDonationIntent(location.state,campaignId))openCreate(campaignId);
  },[campaignId,location.state,openCreate]);

  const formCampaignId=form.campaign_id;
  useEffect(()=>{
    if(!formCampaignId)return;
    const closeLinked=()=>{setDrawer(false);setForm({});};
    window.addEventListener(QA_CAMPAIGN_SUPPRESSION_EVENT,closeLinked);
    return ()=>window.removeEventListener(QA_CAMPAIGN_SUPPRESSION_EVENT,closeLinked);
  },[formCampaignId]);
  useEffect(()=>{
    if(!formCampaignId)return;
    if(formCampaignId!==campaignId){setDrawer(false);setForm({});return;}
    let active=true;
    setLinkedFinance("checking");
    request("/settings")
      .then(value=>{if(active)setLinkedFinance(value.internal_finance_enabled===true?"enabled":"locked");})
      .catch(()=>{if(active)setLinkedFinance("locked");});
    return ()=>{active=false;};
  },[formCampaignId,campaignId,token]);

  async function createRecord(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {
      if(form.campaign_id){
        if(form.campaign_id!==campaignId)throw new Error("The linked campaign changed. Reopen the donation form.");
        const finance=await request("/settings");
        if(finance.internal_finance_enabled!==true){
          setLinkedFinance("locked");
          throw new Error("Campaign donation recording is unavailable.");
        }
      }
      const body={...form};
      Object.keys(body).forEach(k=>{if(body[k]==="")delete body[k];});
      await request(`/${kind}`,{method:"POST",body:JSON.stringify(body)});
      setMessage("Record created");setDrawer(false);await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function action(row:Row,operation:"verify"|"approve"|"reject") {
    if(operation==="reject"&&!reason.trim()){setError("A rejection reason is required");return;}
    const cheque=operation==="verify"&&row.payment_method==="CHEQUE";
    if(!window.confirm(cheque?"Confirm bank evidence proves this cheque cleared?":`Confirm ${operation} this transaction?`))return;
    setBusy(true);setError("");
    try {
      await request(`/${row._entity==="Donation"?"donations":row._entity==="Collection"?"collections":kind}/${row.id}/${operation}`,{
        method:"POST",body:JSON.stringify(operation==="reject"?{reason}:{cheque_cleared:cheque,payer_photo_attested:operation==="verify"&&photoAttested})
      });
      setMessage(`Transaction ${operation}d`);setDrawer(false);await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function uploadEvidence(row:Row) {
    if(!file){setError("Select evidence first");return;}
    setBusy(true);setError("");
    try {
      const entity=row._entity==="Donation"?"donations":row._entity==="Collection"?"collections":kind;
      const query=new URLSearchParams({filename:file.name});
      if(row.payment_method==="CHEQUE"&&clearanceEvidence)query.set("kind","CHEQUE_CLEARANCE");
      const response=await fetch(`${BASE}/${entity}/${row.id}/evidence?${query}`,{
        method:"PUT",headers:{Authorization:`Bearer ${token}`,"Content-Type":file.type},body:file
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.message||"Evidence upload failed");
      setMessage("Evidence submitted");setFile(null);setClearanceEvidence(false);setDrawer(false);
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function saveSettings(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {
      if(!settings)throw new Error("Financial settings unavailable");
      const data=await request("/settings",{method:"PATCH",body:JSON.stringify({
        currency:settings.currency,collection_limit:Number(settings.collection_limit),
        donation_limit:Number(settings.donation_limit),receipt_prefix:settings.receipt_prefix
      })});
      setSettings({...settings,...data});setMessage("Financial settings saved");
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function createAccount(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {
      await request("/accounts",{method:"POST",body:JSON.stringify(form)});
      setMessage("Financial account created");setDrawer(false);await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function createMapping(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {
      await request("/account-mappings",{method:"POST",body:JSON.stringify(form)});
      setMessage("Accounting mapping prepared for activation");setDrawer(false);await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function grantSelected(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {
      if(!permissionUser)throw new Error("Select an employee");
      await request(`/accountant-permissions/${permissionUser}`,{
        method:"POST",body:JSON.stringify({permission_code:permissionCode,reason:permissionReason.trim()})
      });
      setPermissionReason("");setMessage("Financial permission granted");await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function revokePermission(userId:string,code:string) {
    if(!window.confirm(`Revoke ${code}?`))return;
    setBusy(true);setError("");
    try {
      await request(`/accountant-permissions/${userId}/${encodeURIComponent(code)}?reason=${encodeURIComponent("ADMIN individual permission revocation")}`,{method:"DELETE"});
      setMessage("Financial permission revoked");await load();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  async function changeConfigStatus(path:string,row:Row,label:string){
    const active=!row.active;
    if(!window.confirm((active?"Activate ":"Deactivate ")+label+" with owner approval?"))return;
    setBusy(true);setError("");setMessage("");
    try{
      await request(path+"/"+row.id,{method:"PATCH",body:JSON.stringify({active})});
      setMessage(label+" configuration updated");await load();
    }catch(reason){setError(reason instanceof Error?reason.message:"Configuration update failed");}
    finally{setBusy(false);}
  }

  if(isActivation)return <FinancialActivationStatus state={readiness} loading={loading} error={error} onRefresh={()=>void load()} labels={readinessLabels}/>;
  if(isSettings) return <section className="panel">
    <header className="panel-header"><div><h2>Financial Settings</h2><p>ADMIN-only accounts, mappings, methods and individual employee permissions</p><a className="secondary" href="#/admin/financial-activation">Financial Activation status</a></div>
      <button className="primary" onClick={()=>{setForm({});setDrawer(true);}}><Plus size={16}/> Add account</button>
    </header>
    {loading?<div className="module-empty">Loading...</div>:<>
      {error&&<p className="m05-error">{error}</p>}{message&&<p className="m05-message">{message}</p>}
      {settings&&<form className="m05-drawer" onSubmit={saveSettings}>
        <label>Currency<input value={settings.currency||"INR"} maxLength={3} onChange={e=>setSettings({...settings,currency:e.target.value.toUpperCase()})}/></label>
        <label>Collection limit<input type="number" step="0.01" value={settings.collection_limit||""} onChange={e=>setSettings({...settings,collection_limit:e.target.value})}/></label>
        <label>Donation limit<input type="number" step="0.01" value={settings.donation_limit||""} onChange={e=>setSettings({...settings,donation_limit:e.target.value})}/></label>
        <label>Receipt prefix<input required maxLength={20} value={settings.receipt_prefix||""} onChange={e=>setSettings({...settings,receipt_prefix:e.target.value.toUpperCase()})}/></label>
        {([
          ["Internal posting", settings.internal_finance_enabled],
          ["Live Finance setting", settings.live_finance_enabled],
          ["Live Finance feature flag", settings.feature_flag_enabled],
          ["Payment gateway flag", settings.payment_gateway_enabled]
        ] as const).map(([label,flag])=><label key={label}>{label}
          <input value={flag===true?"Enabled":flag===false?"Disabled":"Unknown"} readOnly/>
        </label>)}
        {settings.live_finance_enabled!==settings.feature_flag_enabled &&
          <p role="alert">Live Finance controls disagree. Review the stored settings before proceeding.</p>}
        <button className="secondary" disabled={busy}>Save limits and receipt prefix</button>
      </form>}
      <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>Account</th><th>Type</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>{accounts.map(a=><tr key={a.id}><td>{a.code} - {a.name}</td><td>{a.account_type}</td><td>{a.opening_balance}</td><td>{a.active?"Active":"Inactive"} <button type="button" className="secondary" disabled={busy} onClick={()=>void changeConfigStatus("/accounts",a,"account "+a.code)}>{a.active?"Deactivate":"Activate"}</button></td></tr>)}</tbody></table></div>
      <section className="broadcast-tools" aria-label="Financial activation readiness">
        {settings?.recentIncentives && <details><summary>Incentive history · Available across wallets ₹{settings.availableTotal}</summary>
          <ol>{settings.recentIncentives.map((row:Row,i:number)=><li key={i}>
            {new Date(row.created_at).toLocaleString("en-IN")} · {row.entry_type.replaceAll("_"," ")} {row.component} · {row.currency} {row.amount} · {row.status}
          </li>)}</ol>{!settings.recentIncentives.length && <p>No incentive entries.</p>}
        </details>}
        <h3>Internal finance activation readiness</h3>
        {readiness?<><p role="status">{readiness.active?"Internal manual finance enabled":readiness.ready?"Configuration checks passed":"Activation prerequisites pending"}</p>
          <ul>{Object.entries(readiness.checks).map(([key,passed])=><li key={key}>
            {readinessLabels[key]||key} - {passed?"Passed":"Pending"}
          </li>)}</ul></>:<p role="status">Readiness checks unavailable.</p>}
      </section>
      <h3 style={{margin:"20px 0 8px"}}>Accounting mappings</h3>
      <div className="m05-toolbar"><button className="secondary" onClick={()=>{setForm({record_type:"COLLECTION",payment_method:"CASH",reason:""});setDrawer(true);}}>Prepare mapping</button></div>
      <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>Record</th><th>Category</th><th>Method</th><th>Debit</th><th>Credit</th><th>Status</th></tr></thead>
        <tbody>{mappings.length?mappings.map(m=><tr key={m.id}><td>{m.record_type}</td><td>{m.category}</td><td>{m.payment_method}</td><td>{m.debit_account_code}</td><td>{m.credit_account_code}</td><td>{m.active?"Active":"Prepared"} <button type="button" className="secondary" disabled={busy} onClick={()=>void changeConfigStatus("/account-mappings",m,"mapping "+m.category)}>{m.active?"Deactivate":"Activate"}</button></td></tr>):<tr><td colSpan={6}>No mappings prepared</td></tr>}</tbody></table></div>
      <h3 style={{margin:"20px 0 8px"}}>Manual payment methods</h3>
      <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>Method</th><th>Manual only</th><th>Status</th></tr></thead>
        <tbody>{methods.map(m=><tr key={m.id}><td>{m.name}</td><td>{m.manual_only?"Yes":"No"}</td><td>{m.active?"Active":"Inactive"} {m.manual_only&&<button type="button" className="secondary" disabled={busy} onClick={()=>void changeConfigStatus("/payment-methods",m,m.name)}>{m.active?"Deactivate":"Activate"}</button>}</td></tr>)}</tbody></table></div>
      <h3 style={{margin:"20px 0 8px"}}>Employee financial permissions</h3>
      <form className="m05-toolbar" onSubmit={grantSelected}>
        <select value={permissionUser} onChange={e=>setPermissionUser(e.target.value)}><option value="">Select EMPLOYEE</option>{accountants.map(a=><option key={a.id} value={a.id}>{a.full_name} - {a.designation||"Employee"}</option>)}</select>
        <select value={permissionCode} onChange={e=>setPermissionCode(e.target.value)}>{permissionOptions.map(p=><option key={p}>{p}</option>)}</select>
        <input aria-label="Reason for financial permission grant" placeholder="Approval reference or reason" required maxLength={500} value={permissionReason} onChange={e=>setPermissionReason(e.target.value)}/>
        <button className="primary" disabled={busy||!permissionUser||!permissionReason.trim()}>Grant permission</button>
      </form>
      <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>Employee</th><th>Current finance permissions</th></tr></thead>
        <tbody>{accountants.map(a=><tr key={a.id}><td>{a.full_name}</td><td>{(a.permissions||[]).map((p:Row)=><button key={p.permission_code} className="secondary" style={{margin:"2px"}} onClick={()=>revokePermission(a.id,p.permission_code)} title="Click to revoke">{p.permission_code} ×</button>)}</td></tr>)}</tbody></table></div>
    </>}
    {drawer&&<Overlay label="Financial record" busy={busy} onClose={()=>setDrawer(false)}><aside className="drawer"><header><h2>{form.record_type?"Prepare accounting mapping":"Create financial account"}</h2><button className="icon-button" onClick={()=>setDrawer(false)}><X/></button></header>
      {form.record_type?<form className="overlay-form m05-drawer" onSubmit={createMapping}><div className="overlay-form-body">
        <label>Record type<select value={form.record_type||"COLLECTION"} onChange={e=>setForm({...form,record_type:e.target.value})}><option>COLLECTION</option><option>DONATION</option></select></label>
        <label>Category<input value={form.category||""} onChange={e=>setForm({...form,category:e.target.value})} required/></label>
        <label>Payment method<select value={form.payment_method||"CASH"} onChange={e=>setForm({...form,payment_method:e.target.value})}><option>CASH</option><option>BANK_TRANSFER</option><option>UPI_RECORDED</option><option>CHEQUE</option></select></label>
        <label>Debit account<select value={form.debit_account_id||""} onChange={e=>setForm({...form,debit_account_id:e.target.value})} required><option value="">Select</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.code}</option>)}</select></label>
        <label>Credit account<select value={form.credit_account_id||""} onChange={e=>setForm({...form,credit_account_id:e.target.value})} required><option value="">Select</option>{accounts.filter(a=>a.active).map(a=><option key={a.id} value={a.id}>{a.code}</option>)}</select></label>
        <label>Owner-approved reason<textarea value={form.reason||""} onChange={e=>setForm({...form,reason:e.target.value})} required/></label>
        {error&&<p style={{color:"#dc2626"}}>{error}</p>}</div><footer className="m05-form-actions">
          <button type="button" className="secondary" disabled={busy} onClick={()=>setDrawer(false)}>Cancel</button><button className="primary" disabled={busy}>Prepare mapping</button>
        </footer>
      </form>:<form className="overlay-form m05-drawer" onSubmit={createAccount}><div className="overlay-form-body">
        <label>Account code<input value={form.code||""} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})} required/></label>
        <label>Account name<input value={form.name||""} onChange={e=>setForm({...form,name:e.target.value})} required/></label>
        <label>Account type<select value={form.account_type||"CASH"} onChange={e=>setForm({...form,account_type:e.target.value})}><option>CASH</option><option>BANK</option><option>AGENT_RECEIVABLE</option><option>DONATION_INCOME</option><option>COLLECTION_CLEARING</option><option>OTHER</option></select></label>
        <label>Opening balance<input type="number" step="0.01" required value={form.opening_balance??""} onChange={e=>setForm({...form,opening_balance:e.target.value})}/></label>
        {error&&<p style={{color:"#dc2626"}}>{error}</p>}</div><footer className="m05-form-actions">
          <button type="button" className="secondary" disabled={busy} onClick={()=>setDrawer(false)}>Cancel</button><button className="primary" disabled={busy}>Create account</button>
        </footer>
      </form>}
    </aside></Overlay>}
  </section>;

  if(isPrint) return <section className="panel">
    <header className="panel-header"><div><h2>Print Donation Slip</h2><p>Authorized approved receipts only</p></div><button className="secondary" onClick={load}><RefreshCw size={16}/> Refresh</button></header>
    {error&&<p className="m05-error">{error}</p>}
    <div className="m05-toolbar">
      <input aria-label="Search donation receipts" placeholder="Receipt, transaction or recipient" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
      <button className="secondary" disabled={loading||!receiptPage.length} onClick={()=>exportFinanceRows("donation-receipts-page-"+page,receiptPage)}>Export current page CSV</button>
    </div>
    <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>Receipt</th><th>Transaction</th><th>Recipient</th><th>Amount</th><th>Date</th><th>Print</th></tr></thead>
      <tbody>{loading?<tr><td colSpan={6}>Loading...</td></tr>:receiptPage.length?receiptPage.map(r=><tr key={r.id}><td>{r.receipt_number}</td><td>{r.transaction_identifier}</td><td>{r.recipient_name}</td><td>{r.amount}</td><td>{new Date(r.approval_date||r.transaction_date).toLocaleDateString()}</td><td><button className="secondary" type="button" onClick={()=>{setSelected(r);setDrawer(true);}}><Printer size={15}/> Preview</button></td></tr>):<tr><td colSpan={6}>No approved receipts</td></tr>}</tbody></table></div>
    {pagination}
    {drawer&&selected&&<Overlay label="Financial record" busy={busy} onClose={()=>setDrawer(false)}><aside className="drawer"><header><h2>Donation receipt</h2><button className="icon-button" onClick={()=>setDrawer(false)}><X/></button></header><div className="m05-drawer"><h2>GITHANII HELPING HANDS FOUNDATION</h2><p><strong>Receipt:</strong> {selected.receipt_number}</p><p><strong>Transaction:</strong> {selected.transaction_identifier}</p><p><strong>Recipient:</strong> {selected.recipient_name}</p><p><strong>Amount:</strong> {selected.amount}</p><p><strong>Payment method:</strong> {selected.payment_method||"—"}</p><p><strong>Approval date:</strong> {new Date(selected.approval_date||selected.transaction_date).toLocaleString()}</p><button className="primary" onClick={()=>printReport("Githanii Helping Hands Foundation � Donation receipt",[{
      receipt_number:selected.receipt_number,transaction:selected.transaction_identifier,recipient:selected.recipient_name,
      amount:selected.amount,payment_method:selected.payment_method,approved_at:selected.approval_date
    }])}><Printer size={16}/> Print / Save PDF</button></div></aside></Overlay>}
  </section>;

  if(isAgent) return <section className="panel">
    <header className="panel-header"><div><h2>Agent Fund</h2><p>Agent-isolated balances, custody and reconciled deposits</p></div><button className="secondary" onClick={load}><RefreshCw size={16}/> Refresh</button></header>
    {error&&<p className="m05-error">{error}</p>}
    {loading&&!rows.length?<p role="status">Loading agents�</p>:<AgentFund key={String(fixtureView)} agents={rows.filter(row=>showFinancialRecord("agents",row.agent_id,fixtureView))} token={token} request={request} onRefresh={()=>void load()}/>}
  </section>;

  return <section className="panel">
    <header className="panel-header"><div><h2>{name}</h2><p>{isCollection?"Payer photograph, payment evidence and ADMIN review":"Donation recording and approval"}</p></div>
      {!isCombined&&!scopedStatus&&<button className="primary" onClick={()=>openCreate()}><Plus size={16}/> New record</button>}
    </header>
    <div className="m05-toolbar">
      <label className="m05-search"><Search size={16}/><input value={query} aria-label="Search transactions" onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="Search reference or category"/></label>
      {!scopedStatus&&<select aria-label="Transaction status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option><option value="PENDING">Pending</option><option value="VERIFIED">Verified</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select>}
      <button className="secondary" onClick={load}><RefreshCw size={16}/> Refresh</button>
    </div>
    <div className="m05-toolbar"><button className="secondary" disabled={loading||!presentationRows.length} onClick={()=>exportFinanceRows("financial-records-page-"+page,reportRows(presentationRows))}>Export current page CSV</button>
      <button className="secondary" disabled={loading||!presentationRows.length} onClick={()=>printReport(name,reportRows(presentationRows))}>Print current page</button></div>
    <p className="muted">Current page totals by currency: {totalsByCurrency(presentationRows).map(item=>item.currency+" "+item.amount).join(" � ")||"No records"}</p>
    {message&&<p className="m05-message">{message}</p>}{error&&<p className="m05-error">{error}</p>}
    <div className="metric-strip">{(!qaFixtureControl||fixtureView)&&stats.map(s=><div className="metric" key={`${s.entity||""}-${s.status}`}><div className="metric-label">{s.entity?`${s.entity} ${s.status}`:s.status}</div><strong>{s.count}</strong><small>All records for this status</small></div>)}</div>
    <div className="m05-table-wrap"><table className="m05-table"><thead><tr>{isCombined&&<th>Type</th>}<th>Reference</th>{isCollection&&<><th>Payer</th><th>Collector</th><th>Parent agent</th><th>Review</th></>}<th>Amount</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
      <tbody>{loading?<tr><td colSpan={isCollection?9:isCombined?6:5}>Loading...</td></tr>:presentationRows.length?presentationRows.map(r=><tr key={r.id}>
        {isCombined&&<td>{r._entity}</td>}<td>{r.reference}</td>
        {isCollection&&<><td><ProfileLink id={r.payer_id}>{r.payer_name}</ProfileLink></td>
          <td><ProfileLink id={r.collector_id}>{r.collector_name}</ProfileLink><br/>{r.collector_role} {r.collector_phone}<br/>{r.collector_id}</td>
          <td><ProfileLink id={r.parent_agent_id}>{r.parent_agent_name}</ProfileLink><br/>{r.parent_agent_phone}<br/>{r.parent_agent_id}</td>
          <td>{r.pending_reason||(r.legacy_photo_exception?"Legacy photograph exception":r.receipt_number||"")}<br/>
            {r.payment_method} · {r.evidence_count} evidence file(s)</td></>}
        <td>{r.currency||"INR"} {r.amount}</td><td><span className={`m05-status ${String(r.status).toLowerCase()}`}>{r.status}</span></td>
        <td>{new Date(r.collected_at||r.donated_at||r.created_at).toLocaleString()}
          {isCollection&&["PENDING","VERIFIED"].includes(r.status)&&<><br/>{Math.max(0,Math.floor((Date.now()-new Date(r.created_at).getTime())/3600000))} hours pending</>}</td>
        <td>
          {r.status==="PENDING"&&<button className="secondary" onClick={()=>isCollection?openRecord(r):action(r,"verify")}>Verify</button>}
          {r.status==="VERIFIED"&&(!isCollection||r.created_by!==adminId)&&<button className="secondary" onClick={()=>isCollection?openRecord(r):action(r,"approve")}><ShieldCheck size={15}/> Approve</button>}
          {["PENDING","VERIFIED"].includes(r.status)&&<button className="secondary" onClick={()=>{setSelected(r);setReason("");setDrawer(true);}}>Reject</button>}
          <button className="secondary" onClick={()=>void openRecord(r)}><Upload size={15}/> Details and evidence</button>
        </td>
      </tr>):<tr><td colSpan={isCollection?9:isCombined?6:5}>No financial records</td></tr>}</tbody>
    </table></div>
    {pagination}
    {drawer&&<Overlay label="Financial record" busy={busy} onClose={()=>setDrawer(false)}><aside className="drawer"><header><div><span className="eyebrow muted">FINANCIAL WORKSPACE</span><h2>{selected?(selected.status==="APPROVED"?"Approved record":"Record actions"):(isCollection?"Create collection":"Create donation")}</h2></div><button className="icon-button" onClick={()=>setDrawer(false)}><X/></button></header>
      {!selected?<form className="overlay-form m05-drawer" onSubmit={createRecord}><div className="overlay-form-body">
        {isCollection?<><label>Collector identifier<input value={form.collector_id||""} onChange={e=>setForm({...form,collector_id:e.target.value})}/></label><label>Payer/member identifier<input value={form.payer_id||""} onChange={e=>setForm({...form,payer_id:e.target.value})}/></label><label>Amount<input type="number" step="0.01" value={form.amount||""} onChange={e=>setForm({...form,amount:e.target.value})} required/></label><label>Category<input value={form.category||""} onChange={e=>setForm({...form,category:e.target.value})} required/></label><label>Payment method<select value={form.payment_method||"CASH"} onChange={e=>setForm({...form,payment_method:e.target.value})}><option>CASH</option><option>BANK_TRANSFER</option><option>UPI_RECORDED</option><option>CHEQUE</option></select></label><label>Remarks<textarea value={form.description||""} onChange={e=>setForm({...form,description:e.target.value})}/></label></>:<>
        <label>Donor name<input value={form.donor_name||""} onChange={e=>setForm({...form,donor_name:e.target.value})} required/></label><label>Existing member identifier<input value={form.donor_user_id||""} onChange={e=>setForm({...form,donor_user_id:e.target.value})}/></label><label>Amount<input type="number" step="0.01" value={form.amount||""} onChange={e=>setForm({...form,amount:e.target.value})} required/></label><label>Donation category<input value={form.purpose||""} onChange={e=>setForm({...form,purpose:e.target.value})} required/></label>{form.campaign_id&&<label>Campaign identifier<input value={form.campaign_id} readOnly/></label>}<label>Payment method<select value={form.payment_method||"CASH"} onChange={e=>setForm({...form,payment_method:e.target.value})}><option>CASH</option><option>BANK_TRANSFER</option><option>UPI_RECORDED</option><option>CHEQUE</option></select></label><label>Payment reference<input value={form.payment_reference||""} onChange={e=>setForm({...form,payment_reference:e.target.value})}/></label><label>Remarks<textarea value={form.notes||""} onChange={e=>setForm({...form,notes:e.target.value})}/></label></>}
        {form.campaign_id&&linkedFinance!=="enabled"&&<p role="status">{linkedFinance==="checking"?"Checking financial availability...":"Campaign donation recording is unavailable."}</p>}
        {isCollection&&<label>Payment reference<input value={form.payment_reference||""} maxLength={120}
          required={form.payment_method!=="CASH"} onChange={e=>setForm({...form,payment_reference:e.target.value})}/></label>}
        {isCollection&&!form.payer_id&&<label>Unregistered payer name<input required maxLength={150} value={form.donor_name||""} onChange={e=>setForm({...form,donor_name:e.target.value})}/></label>}
        {error&&<p style={{color:"#dc2626"}}>{error}</p>}</div>
        <footer className="m05-form-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setDrawer(false)}>Cancel</button>
          <button className="primary" disabled={busy||Boolean(form.campaign_id&&linkedFinance!=="enabled")} type="submit">{busy?"Saving...":"Create record"}</button></footer>
      </form>:<div className="m05-drawer">
        {detailsLoading&&<p role="status">Loading transaction details�</p>}
        <dl>{["id","reference","status","amount","currency","payment_method","payment_reference","payer_name","donor_name","collector_id","collector_phone","parent_agent_id","parent_agent_phone","category","purpose","campaign_id","collected_at","verified_at","approved_at","approver_name","receipt_number","pending_reason","review_reason"].filter(key=>selected[key]!=null).map(key=>
          <React.Fragment key={key}><dt>{key.replaceAll("_"," ")}</dt><dd>{String(selected[key])}</dd></React.Fragment>)}</dl>
        {evidence.map(row=><button type="button" className="secondary" key={row.id} onClick={()=>void downloadEvidence(row)}>Download {row.original_name||"evidence"}</button>)}
        {isCollection&&<>
          {payerPhoto?<img src={payerPhoto} alt="Verified payer photograph" style={{maxWidth:"100%",maxHeight:240,objectFit:"contain"}}/>:
            <p>{selected.legacy_photo_exception?"Legacy documentation exception. No photograph was preserved.":"No verified payer photograph available."}</p>}
          {selected.status==="PENDING"&&<>
            <label>Payer photograph<input type="file" accept="image/jpeg,image/png" onChange={e=>setPhotoFile(e.target.files?.[0]||null)}/></label>
            <label><input type="checkbox" checked={photoAttested} onChange={e=>setPhotoAttested(e.target.checked)}/> {selected.photo_requires_attestation?"I verified the submitted photograph identifies the actual payer":"This is the actual payer photograph"}</label>
            <button className="secondary" disabled={busy||!photoFile||!photoAttested} onClick={()=>uploadPayerPhoto(selected)}>Save payer photograph</button>
            <button className="primary" disabled={busy||detailsLoading||(!selected.photo_available || selected.photo_requires_attestation&&!photoAttested)} onClick={()=>action(selected,"verify")}>Verify collection</button>
          </>}
          {selected.status==="VERIFIED"&&selected.created_by===adminId&&<p>You cannot approve your own collection.</p>}
          {selected.status==="VERIFIED"&&selected.created_by!==adminId&&<button className="primary" disabled={busy||detailsLoading||!selected.photo_preserved} onClick={()=>action(selected,"approve")}>Confirm final approval</button>}
          {selected.receipt_id&&<button className="secondary" onClick={async()=>{
            try{const receipt=await request("/receipts/"+selected.receipt_id);printReport("Collection receipt",[receipt]);}
            catch(reason){setError(reason instanceof Error?reason.message:"Receipt unavailable");}
          }}>Print receipt</button>}
          {selected.verification_history?.length>0&&<ul>{selected.verification_history.map((event:Row,index:number)=>
            <li key={index}>{event.action} · {event.actor||"System"} · {new Date(event.created_at).toLocaleString()} {event.reason}</li>)}</ul>}
        </>}
        <label>Rejection reason<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Mandatory if rejecting"/></label>
        {(isCollection||selected._entity==="Collection")&&selected.status!=="PENDING"?<p>Evidence uploads close after the pending stage.</p>:<>
        <label>Supporting evidence<input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
        {selected.payment_method==="CHEQUE"&&<label><input type="checkbox" checked={clearanceEvidence}
          onChange={e=>setClearanceEvidence(e.target.checked)}/> This file is bank clearance evidence</label>}
        <button className="secondary" disabled={busy||detailsLoading} onClick={()=>uploadEvidence(selected)}><Upload size={15}/> Submit evidence</button></>}
        {error&&<p role="alert">{error}</p>}
        {["PENDING","VERIFIED"].includes(selected.status)&&<button className="secondary" disabled={busy} onClick={()=>action(selected,"reject")}>Reject record</button>}
      </div>}
    </aside></Overlay>}
  </section>;
}
