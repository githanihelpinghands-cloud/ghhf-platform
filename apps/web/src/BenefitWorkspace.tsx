import YojanaBusinessApplications from "./YojanaBusinessApplications";
import "./adminYojana.css";
import {useLocation} from "react-router-dom";
import {printReport} from "./printReport";
import {useWorkspaceClosure} from "./WorkspaceClosure";
﻿import React,{useEffect,useState} from "react";

const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
type RecordRow=Record<string,unknown>;
type Action={label:string;path:string;fields:string[]};

const hisActions:Action[]=[
  {label:"Create benefit rule",path:"/his/rules",fields:["rule_key","title","calculation_type","calculation_config","eligibility_config","effective_from","effective_until"]},
  {label:"Approve benefit rule",path:"/his/rules/:id/approve",fields:["id"]},
  {label:"Preview benefit",path:"/his/preview",fields:["claimant_id","rule_id","inputs"]},
  {label:"Submit claim for user",path:"/his/claims",fields:["claimant_id","rule_id","inputs"]},
  {label:"Verify claim",path:"/his/claims/:id/verify",fields:["id","reason","inputs_verified"]},
  {label:"Decide claim",path:"/his/claims/:id/decision",fields:["id","status","reason"]}
];
const yojanaActions:Action[]=[
  {label:"Create scheme",path:"/yojana/schemes",fields:["scheme_key","title","description","eligibility_config","starts_on","ends_on"]},
  {label:"Configure draft scheme",path:"/yojana/schemes/:id/configuration",fields:["id","eligibility_config"]},
  {label:"Approve scheme",path:"/yojana/schemes/:id/approve",fields:["id"]},
  {label:"Register beneficiary",path:"/yojana/schemes/:id/beneficiaries",fields:["id","user_id","eligibility_data"]},
  {label:"Review beneficiary",path:"/yojana/schemes/:id/beneficiaries/:user/decision",fields:["id","user","status","reason"]},
  {label:"Create fundraising campaign",path:"/yojana/campaigns",fields:["scheme_id","campaign_key","title","target_amount","starts_at","ends_at","donation_campaign_id"]},
  {label:"Approve fundraising campaign",path:"/yojana/campaigns/:id/approve",fields:["id"]},
  {label:"Allocate posted donation",path:"/yojana/campaigns/:id/allocations",fields:["id","financial_transaction_id","amount"]}
];
const yojanaSchemes = {"Beti Padhao Yojana":"BETI_PADHAO","Shaadi Yojana":"SHAADI"} as const;
export const yojanaPages = ["Yojana Overview", ...Object.keys(yojanaSchemes), "All Yojana Applications", "Pending Applications", "Approved Applications", "Rejected Applications", "Yojana Settings"];
const configs=new Set(["calculation_config","eligibility_config","inputs","eligibility_data"]);
const choices:Record<string,string[]>={
  calculation_type:["FIXED","PERCENTAGE","TARGET","SLAB"],
  status:["ELIGIBLE","INELIGIBLE","APPROVED","REJECTED"]
};
const optional=new Set(["effective_until","starts_on","ends_on","starts_at","ends_at","target_amount","donation_campaign_id"]);

export default function BenefitWorkspace({token,his,pageName="",roleCode="ADMIN"}:{token:string;his:boolean;pageName?:string;roleCode?:string}){
  const location=useLocation();
  const linked=new URLSearchParams(location.search);
  const record=linked.get("record") ?? "";
  const scheme=linked.get("scheme") ?? "";
  const applicant=linked.get("applicant") ?? "";
  const admin=roleCode==="ADMIN";
  const schemeKey=yojanaSchemes[pageName as keyof typeof yojanaSchemes];
  const applicationList=pageName.includes("Applications");
  const presetStatus=pageName.split(" ")[0].toUpperCase();
  const fixedStatus=["PENDING","APPROVED","REJECTED"].includes(presetStatus)?presetStatus:"";
  const closureAvailable=useWorkspaceClosure(token,his&&admin);
  const actions=his?(closureAvailable?hisActions:[
    ...hisActions.slice(0,4),
    {label:"Review claim",path:"/his/claims/:id/decision",fields:["id","status","reason","inputs_verified"]}
  ]):yojanaActions;
  const [action,setAction]=useState(0);
  const [personalRules,setPersonalRules]=useState<RecordRow[]>([]);
  const [personalRule,setPersonalRule]=useState("");
  const [result,setResult]=useState<RecordRow|null>(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [selected,setSelected]=useState(applicationList||his&&(!!pageName||!!record)?1:0);
  const [page,setPage]=useState(1);
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState(fixedStatus);
  const [date,setDate]=useState("");
  const [detail,setDetail]=useState<{title:string;rows:RecordRow[]}|null>(null);
  const [evidencePath,setEvidencePath]=useState("");
  const [total,setTotal]=useState<number|null>(null);
  const [role,setRole]=useState("");
  const [rows,setRows]=useState<RecordRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [refresh,setRefresh]=useState(0);
  const paths=his?["/his/rules","/his/claims"]:["/yojana/schemes","/yojana/beneficiaries","/yojana/campaigns"];
  const labels=his?["Benefit rules","Claims"]:["Schemes","Beneficiaries","Fundraising campaigns"];
  const definition=actions[action];
  const path=paths[selected];
  async function request(path:string,options:RequestInit={}){
    const response=await fetch(api+path,{...options,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"}});
    const data=await response.json();
    if(!response.ok)throw new Error(data.message||"Request failed");
    return data;
  }
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");
    const query=new URLSearchParams({page:String(page),pageSize:"25",q:search,status,since:date,role,
      ...(path==="/yojana/schemes"&&schemeKey?{scheme_key:schemeKey}:{}),
      ...(path==="/yojana/beneficiaries"?{scheme,applicant}:{}),
      ...(path==="/his/claims"?{record}:{})});
    request(path+"?"+query)
      .then(data=>{if(active){setRows(data.rows);setTotal(data.total??null);}})
      .catch(reason=>{if(active)setError(reason.message);})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[path,page,token,refresh,search,status,date,role,scheme,applicant,record,schemeKey]);
  useEffect(()=>{
    if(!his||admin)return;
    let live=true;request("/his/rules?pageSize=100").then(data=>{if(live)setPersonalRules(data.rows.filter((row:RecordRow)=>(row.eligibility_config as {roles?:string[]})?.roles?.includes(roleCode)));})
      .catch(e=>{if(live)setError(e.message);});return()=>{live=false;};
  },[his,admin,roleCode,token]);
  const columns=Object.keys(rows[0]||{});
  async function show(title:string,target:string,evidence=false){
    setError("");setEvidencePath("");
    try{
      const data=await request(target);
      setDetail({title,rows:data.rows});
      if(evidence)setEvidencePath(target);
    }catch(reason){setError(reason instanceof Error?reason.message:"Unable to open record");}
  }
  async function download(id:string,name:string){
    try {
      const response=await fetch(api+"/benefit-evidence/"+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token}});
      if(!response.ok)throw new Error("Evidence unavailable");
      save(await response.blob(),name);
    }catch(reason){setError(reason instanceof Error?reason.message:"Download failed");}
  }
  function save(blob:Blob,name:string){
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;anchor.download=name;anchor.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportRows(records:RecordRow[],name:string) {
    const keys=Object.keys(records[0]||{});
    const quote=(value:unknown)=>{
      const raw=typeof value==="object"?JSON.stringify(value):String(value??"");
      return '"'+(/^[=+@\-\t\r]/.test(raw)?"'":"")+raw.replaceAll('"','""')+'"';
    };
    const csv=[keys.map(quote).join(","),...records.map(row=>keys.map(key=>quote(row[key])).join(","))].join("\r\n");
    save(new Blob([csv],{type:"text/csv;charset=utf-8"}),name+".csv");
  }
  return <>
    {!his&&!admin&&["My Applications","Yojana Overview"].includes(pageName)&&<div className="admin-yojana-r7"><YojanaBusinessApplications token={token}/></div>}
    {!his && (pageName==="Yojana Overview"||schemeKey) && <section className="panel broadcast-form">
      <h2>{schemeKey ? pageName : "Foundation Yojana schemes"}</h2>
      <p>Applications open after the Foundation configures eligibility, application authority and evidence requirements.</p>
    </section>}
    <div className="panel broadcast-tools">
      <label>Records<select value={selected} onChange={event=>{setSelected(Number(event.target.value));setPage(1);setDetail(null);setEvidencePath("");setStatus("");setRole("");}}>
        {labels.map((label,index)=> (his||admin||index!==2)&&<option key={label} value={index}>{label}</option>)}
      </select></label>
      <label>Search<input value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}}/></label>
      <label>Status<select value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}>
        <option value="">All statuses</option>
        {["DRAFT","PENDING","ELIGIBLE","INELIGIBLE","APPROVED","REJECTED","ACTIVE","PAUSED","COMPLETED","CANCELLED","ARCHIVED"].map(item=><option key={item}>{item}</option>)}
      </select></label>
      <label>Created from<input type="date" value={date} onChange={event=>{setDate(event.target.value);setPage(1);}}/></label>
      {path==="/his/claims"&&<label>Claimant role<select value={role} onChange={event=>{setRole(event.target.value);setPage(1);}}>
        <option value="">All roles</option>{["SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"].map(item=><option key={item}>{item}</option>)}
      </select></label>}
      <button className="secondary" disabled={!rows.length||loading} onClick={()=>exportRows(rows,labels[selected].replaceAll(" ","-"))}>Export current page CSV</button>
      <button className="secondary" disabled={!rows.length||loading} onClick={()=>printReport(labels[selected],rows)}>Print current page</button>
      {total!==null&&<p>{total.toLocaleString()} matching records</p>}
      {loading?<p>Loading records…</p>:!rows.length?<p>No records found.</p>:<div className="table-scroll"><table>
        <thead><tr>{columns.map(column=><th key={column}>{column.replaceAll("_"," ")}</th>)}<th>Details</th></tr></thead>
        <tbody>{rows.map((row,index)=><tr key={String(row.id||index)}>{columns.map(column=><td key={column}>{typeof row[column]==="object"?JSON.stringify(row[column]):String(row[column]??"")}</td>)}<td>
          {path==="/yojana/schemes" && row.status==="ACTIVE" && !["BETI_PADHAO","SHAADI"].includes(String(row.scheme_key)) && !admin && (row.eligibility_config as {application?:{self_service?:boolean}})?.application?.self_service && <button className="secondary" onClick={async()=>{
            if(!window.confirm("Submit your application to this Foundation scheme?"))return;
            try{await request("/yojana/schemes/"+row.id+"/beneficiaries",{method:"POST",body:"{}"});setSelected(1);setPage(1);setRefresh(value=>value+1);}
            catch(reason){setError(reason instanceof Error?reason.message:"Application failed");}
          }}>Apply for myself</button>}
          {path==="/yojana/schemes" && admin && ["APPROVED","ACTIVE","PAUSED"].includes(String(row.status)) && <button className="secondary" onClick={async()=>{
            try{await request("/yojana/schemes/"+row.id+"/availability",{method:"POST",body:JSON.stringify({active:row.status!=="ACTIVE"})});setRefresh(value=>value+1);}
            catch(reason){setError(reason instanceof Error?reason.message:"Scheme update failed");}
          }}>{row.status==="ACTIVE"?"Pause applications":"Open applications"}</button>}
          {path==="/his/rules"&&<button className="secondary" onClick={()=>void show("Rule version history","/his/rules?rule_key="+encodeURIComponent(String(row.rule_key)))}>Versions</button>}
          {path==="/his/claims"&&<>
            <button className="secondary" onClick={()=>void show("Claim history","/his/claims/"+row.id+"/history")}>History</button>
            <button className="secondary" onClick={()=>void show("Claim evidence","/his/claims/"+row.id+"/evidence",true)}>Evidence</button>
          </>}
          {path==="/yojana/beneficiaries"&&<>
            <button className="secondary" onClick={()=>void show("Beneficiary history","/yojana/schemes/"+row.scheme_id+"/beneficiaries/"+row.user_id+"/history")}>History</button>
            <button className="secondary" onClick={()=>void show("Beneficiary evidence","/yojana/schemes/"+row.scheme_id+"/beneficiaries/"+row.user_id+"/evidence",true)}>Evidence</button>
          </>}
          {path==="/yojana/campaigns"&&<button className="secondary" onClick={()=>void show("Allocations and reconciliation references","/yojana/campaigns/"+row.id+"/allocations")}>Allocations</button>}
        </td></tr>)}</tbody>
      </table></div>}
      <button className="secondary" disabled={loading||page===1} onClick={()=>setPage(page-1)}>Previous</button>
      <button className="secondary" disabled={loading||(total===null?rows.length<25:page*25>=total)} onClick={()=>setPage(page+1)}>Next</button>
    </div>
    {detail&&<section className="panel broadcast-form">
      <h3>{detail.title}</h3>
      <button className="secondary" onClick={()=>{setDetail(null);setEvidencePath("");}}>Close details</button>
      {!detail.rows.length&&<p>No records found.</p>}
      {detail.rows.map((row,index)=><article key={String(row.id||index)}>
        {evidencePath?<button className="secondary" onClick={()=>void download(String(row.id),String(row.original_name))}>Download {String(row.original_name)}</button>:
          <dl>{Object.entries(row).map(([key,value])=><React.Fragment key={key}><dt>{key.replaceAll("_"," ")}</dt><dd>{typeof value==="object"?JSON.stringify(value):String(value??"")}</dd></React.Fragment>)}</dl>}
      </article>)}
      {!evidencePath&&!!detail.rows.length&&<button className="secondary" onClick={()=>exportRows(detail.rows,"benefit-details")}>Export details CSV</button>}
      {!evidencePath&&!!detail.rows.length&&<button className="secondary" onClick={()=>printReport(detail.title,detail.rows)}>Print details</button>}
      {evidencePath&&<form onSubmit={async event=>{
        event.preventDefault();setSaving(true);setError("");
        const form=event.currentTarget;
        const file=new FormData(form).get("evidence");
        try {
          if(!(file instanceof File)||!file.size||file.size>5242880)throw new Error("Select a file of up to 5 MB");
          const base64=await new Promise<string>((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(reader.error);
            reader.readAsDataURL(file);
          });
          await request(evidencePath,{method:"POST",body:JSON.stringify({original_name:file.name,mime_type:file.type,data_base64:base64})});
          form.reset();await show(detail.title,evidencePath,true);
        }catch(reason){setError(reason instanceof Error?reason.message:"Evidence upload failed");}
        finally{setSaving(false);}
      }}><label>Supporting evidence<input name="evidence" type="file" required accept="application/pdf,image/png,image/jpeg,image/webp"/></label>
      <button className="primary" disabled={saving}>Upload evidence</button></form>}
    </section>}
    {error&&<p role="alert">{error}</p>}
    {his&&!admin&&<form className="panel broadcast-form" onSubmit={async e=>{
      e.preventDefault();const data=new FormData(e.currentTarget);setSaving(true);setError("");
      try{await request("/his/claims",{method:"POST",body:JSON.stringify({rule_id:personalRule,inputs:data.has("claim_value")?{value:data.get("claim_value")}:{}})});
        setSelected(1);setRefresh(n=>n+1);}
      catch(e){setError((e as Error).message);}finally{setSaving(false);}
    }}><h3>Submit My Claim</h3><label>Approved benefit rule<select required value={personalRule} onChange={e=>setPersonalRule(e.target.value)}>
      <option value="">Select a rule</option>{personalRules.map(row=><option key={String(row.id)} value={String(row.id)}>{String(row.title)}</option>)}</select></label>
      {personalRule&&personalRules.find(rule=>rule.id===personalRule)?.calculation_type!=="FIXED"&&<label>Qualifying value<input name="claim_value" type="number" min="0" step="0.01" required/></label>}
      {!personalRules.length&&<p>No approved HIS claim rule is available for your role.</p>}
      <button className="primary" disabled={saving||!personalRule}>Submit claim</button>
    </form>}
    {admin&&<><section className="panel broadcast-form"><label>Action<select value={action} disabled={saving} onChange={event=>{setAction(Number(event.target.value));setResult(null);}}>
      {actions.map((item,index)=><option key={item.label} value={index}>{item.label}</option>)}
    </select></label></section>
    <form className="panel broadcast-form" key={action} onSubmit={async event=>{
      event.preventDefault();setSaving(true);setError("");setResult(null);
      try {
        const form=new FormData(event.currentTarget);
        const body:RecordRow={};
        let target=definition.path;
        for(const field of definition.fields){
          const value=String(form.get(field)||"").trim();
          if(field==="inputs_verified"){body[field]=value==="on";continue;}
          if(!value&&optional.has(field))continue;
          if(target.includes(":"+field)){target=target.replace(":"+field,encodeURIComponent(value));continue;}
          body[field]=configs.has(field)?JSON.parse(value):field.endsWith("_at")?new Date(value).toISOString():value;
        }
        setResult(await request(target,{method:"POST",body:JSON.stringify(body)}));
        setRefresh(value=>value+1);
      }catch(reason){setError(reason instanceof Error?reason.message:"Action failed");}
      finally{setSaving(false);}
    }}>
      {definition.fields.map(field=><label key={field}>{field.replaceAll("_"," ")}
        {configs.has(field)?<textarea required name={field} placeholder={!his&&field==="eligibility_config" ? '{"roles":[],"application":{"self_service":false,"admin_on_behalf":false,"required_documents":0}}' : "JSON object"}/>:
          choices[field]?<select required name={field}><option value="">Select</option>{choices[field].filter(option=>!his||!option.endsWith("ELIGIBLE")).map(option=><option key={option}>{option}</option>)}</select>:
          <input name={field} required={!optional.has(field)&&field!=="inputs_verified"} type={field.endsWith("_on")||field.startsWith("effective_")?"date":field.endsWith("_at")?"datetime-local":field==="inputs_verified"?"checkbox":"text"}/>}
      </label>)}
      <button className="primary" disabled={saving}>{definition.label}</button>
      {result&&<dl>{Object.entries(result).map(([key,value])=><React.Fragment key={key}><dt>{key.replaceAll("_"," ")}</dt><dd>{String(value??"")}</dd></React.Fragment>)}</dl>}
    </form></>}
  </>;
}
