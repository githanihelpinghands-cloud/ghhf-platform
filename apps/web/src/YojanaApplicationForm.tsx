import {useEffect,useState,type ChangeEvent} from "react";
import {Overlay} from "./Overlay";
import "./yojanaApplicationForm.css";

const origin=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
const stages=["Applicant Information","Beneficiary Information","Supporting Documents","Bank Account Details","Preview and Declaration"];
const labels:Record<string,string>={beneficiary_aadhaar:"Beneficiary Aadhaar",parent_aadhaar:"Parent Aadhaar",membership_id:"Foundation membership ID",birth_certificate:"Birth certificate",beneficiary_photo:"Beneficiary photograph",bank_details:"Bank account details evidence",bride_aadhaar:"Bride Aadhaar",groom_aadhaar:"Groom Aadhaar",bride_age_proof:"Bride age proof",groom_age_proof:"Groom age proof",invitation:"Marriage invitation",income_certificate:"Income certificate"};
const initialBank={holder:"",bank:"",branch:"",account:"",confirmation:"",ifsc:""};
const filesAllowed=["application/pdf","image/jpeg","image/png","image/webp"];
type Profile={id:string;full_name:string;registration_id:string|null;role_code:string;phone:string|null;email:string;address:string|null;activated_on:string|null;parent_agent:string|null;parent_registration_id:string|null};
type Person={id:string;foundation_reference:string;beneficiary_name:string;birth_date:string;relationship:string;age:number;draft_id:string|null;lifetime_received:boolean};
type Rule={key:string;name:string;mandatory:boolean;mime:string};
type Proposal={name:string;birth_date:string;relationship:string};
type Intake={applicant:Profile;beneficiaries:Person[];pending?:{draft_id:string;beneficiary_proposal:Proposal};rule:{initial:string[];months:number};supplemental:Rule[]};
type BankSummary=Omit<typeof initialBank,"account"|"confirmation">&{last_four:string};
type Evidence={id:string;requirement:string;mime_type:string};
type Details={id:string;status:string;eligibility_issue:string|null;membership_pending:boolean;identity_pending:boolean;beneficiary_proposal:Proposal|null;form_details:{education?:string;groom_name?:string;venue?:string}|null;bank_summary:BankSummary|null;documents:Evidence[];planned_marriage:string|null;groom_birth_date:string|null;supplemental_documents:Rule[]};
const emptyProposal={name:"",birth_date:"",relationship:"PARENT"};
const membershipPending="Membership verification pending — your application will be reviewed by the Foundation.";
const display=(value:string|null|undefined)=>value||"Unavailable";
const pretty=(value:string)=>value.replaceAll("_"," ");

function Applicant({profile}:{profile:Profile}){
  const fields=[["Full name",profile.full_name],["Registration ID",profile.registration_id],["Registered role",pretty(profile.role_code)],["Mobile number",profile.phone],["Email",profile.email],["Residential address",profile.address],["Verified membership activation date",profile.activated_on],["Parent Agent",profile.parent_agent],["Parent Agent registration ID",profile.parent_registration_id]];
  return <dl className="yf-values">{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>)}</dl>;
}
function Beneficiary({person,shaadi}:{person:Person;shaadi:boolean}){
  return <dl className="yf-values">
    <div><dt>{shaadi?"Bride’s full name":"Daughter’s full name"}</dt><dd>{person.beneficiary_name}</dd></div>
    <div><dt>Date of birth</dt><dd>{person.birth_date}</dd></div><div><dt>Age</dt><dd>{person.age} years</dd></div>
    <div><dt>Relationship</dt><dd>{pretty(person.relationship)}</dd></div>
    <div><dt>Verified Foundation beneficiary reference</dt><dd>{person.foundation_reference}</dd></div>
  </dl>;
}

export default function YojanaApplicationForm({token,scheme,schemeId,title,open,onClose,onSubmitted}:{
  token:string;scheme:"BETI_PADHAO"|"SHAADI";schemeId:string;title:string;open:boolean;onClose:()=>void;onSubmitted:()=>void;
}){
  const shaadi=scheme==="SHAADI";
  const [data,setData]=useState<Intake|null>(null);
  const [detail,setDetail]=useState<Details|null>(null);
  const [selected,setSelected]=useState("");
  const [proposal,setProposal]=useState<Proposal>(emptyProposal);
  const [step,setStep]=useState(0);
  const [busy,setBusy]=useState(false);
  const [issue,setIssue]=useState("");
  const [notice,setNotice]=useState("");
  const [consent,setConsent]=useState(false);
  const [education,setEducation]=useState("");
  const [groom,setGroom]=useState("");
  const [groomBirth,setGroomBirth]=useState("");
  const [marriage,setMarriage]=useState("");
  const [venue,setVenue]=useState("");
  const [bank,setBank]=useState(initialBank);
  const [preview,setPreview]=useState<{url:string;mime:string;label:string}|null>(null);
  const [progress,setProgress]=useState<{key:string;percent:number}|null>(null);
  const person=data?.beneficiaries.find(item=>item.id===selected);
  const path="/yojana/applications";
  async function request(endpoint:string,method="GET",body?:unknown){
    const response=await fetch(origin+endpoint,{method,cache:"no-store",headers:{Authorization:"Bearer "+token,...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.message||"The application request failed.");
    return result;
  }
  useEffect(()=>{
    let live=true;
    request("/yojana/application-intake/"+scheme).then(async (result:Intake)=>{
      if(!live)return;
      setData(result);
      const drafts=[...result.beneficiaries.filter(item=>item.draft_id),...(result.pending?[{id:"pending",draft_id:result.pending.draft_id}]:[])];
      let remembered:string|null=null;
      try{remembered=sessionStorage.getItem("yojana-draft:"+result.applicant.id+":"+schemeId);}catch{}
      const draft=drafts.find(item=>item.draft_id===remembered)??(drafts.length===1?drafts[0]:null);
      if(draft){
        const saved=await request(path+"/"+draft.draft_id);
        if(live){setSelected(draft.id);hydrate(saved);}
      }else if(!result.beneficiaries.length)setSelected("pending");
    })
      .catch(error=>{if(live)setIssue(error.message);});
    return()=>{live=false;};
  },[scheme,token]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  useEffect(()=>{document.querySelector(".yf-content")?.scrollTo(0,0);},[step]);
  const supplemental=detail?.supplemental_documents??data?.supplemental??[];
  const requirements=[...(data?.rule.initial??[]).map(key=>({key,name:labels[key]??pretty(key),mandatory:true,mime:""})),...supplemental];
  const missing=requirements.filter(item=>item.mandatory&&!detail?.documents.some(file=>file.requirement===item.key));
  const membershipIsPending=detail?.membership_pending??(!!data&&!data.applicant.activated_on);
  const unverified=selected==="pending";
  const beneficiaryReady=!!person||unverified&&!!proposal.name.trim()&&!!proposal.birth_date;
  function hydrate(saved:Details){
    setDetail(saved);setProposal(saved.beneficiary_proposal??emptyProposal);setEducation(saved.form_details?.education??"");setGroom(saved.form_details?.groom_name??"");
    setGroomBirth(saved.groom_birth_date??"");setMarriage(saved.planned_marriage??"");setVenue(saved.form_details?.venue??"");
    setBank(saved.bank_summary?{...initialBank,holder:saved.bank_summary.holder,bank:saved.bank_summary.bank,branch:saved.bank_summary.branch,ifsc:saved.bank_summary.ifsc}:initialBank);
  }
  function rememberDraft(id:string){
    if(data)try{sessionStorage.setItem("yojana-draft:"+data.applicant.id+":"+schemeId,id);}catch{}
  }
  async function run(work:()=>Promise<void>){
    setBusy(true);setIssue("");setNotice("");
    try{await work();}catch(error){setIssue((error as Error).message);}finally{setBusy(false);}
  }
  async function choose(id:string){
    setSelected(id);setDetail(null);setProposal(emptyProposal);setGroom("");setEducation("");setGroomBirth("");setMarriage("");setVenue("");setBank(initialBank);setConsent(false);
    const existing=id==="pending"?data?.pending?.draft_id:data?.beneficiaries.find(item=>item.id===id)?.draft_id;
    if(existing)await run(async()=>{hydrate(await request(path+"/"+existing));rememberDraft(existing);});
  }
  async function getDraft(){
    if(detail)return detail.id;
    if(!beneficiaryReady||!data)throw new Error("Select a verified beneficiary or enter the beneficiary details for verification.");
    if(person?.lifetime_received)throw new Error("The beneficiary already received this lifetime entitlement.");
    if(shaadi&&(!groom.trim()||!groomBirth||!marriage))throw new Error("Enter the groom’s full name and date of birth, and the proposed marriage date.");
    const saved=await request(path,"POST",{scheme_id:schemeId,applicant_id:data.applicant.id,beneficiary_id:person?.id,beneficiary_proposal:unverified?proposal:undefined,detailed_form:true,groom_birth_date:groomBirth,planned_marriage:marriage});
    setData(current=>current&&({...current,pending:unverified?{draft_id:saved.id,beneficiary_proposal:proposal}:current.pending,
      beneficiaries:current.beneficiaries.map(item=>item.id===person?.id?{...item,draft_id:saved.id}:item)}));
    setDetail(await request(path+"/"+saved.id));
    return saved.id as string;
  }
  async function saveBeneficiary(){
    const id=await getDraft();
    await request(path+"/"+id+"/form-details","POST",{education,groom_name:groom,groom_birth_date:groomBirth,planned_marriage:marriage,venue,beneficiary_proposal:unverified?proposal:undefined});
    setDetail(await request(path+"/"+id));
    rememberDraft(id);
  }
  async function saveBank(){
    if(!detail)return;
    const fieldsEntered=bank.account||bank.confirmation||!detail.bank_summary||
      (["holder","bank","branch","ifsc"] as const).some(key=>bank[key]!==detail.bank_summary?.[key]);
    if(!fieldsEntered)return;
    await request(path+"/"+detail.id+"/form-details","POST",{bank_details:{...bank,ifsc:bank.ifsc.trim().toUpperCase()}});
    setBank(value=>({...value,account:"",confirmation:""}));
    setDetail(await request(path+"/"+detail.id));
  }
  function upload(event:ChangeEvent<HTMLInputElement>,rule:Rule){
    const file=event.target.files?.[0];event.target.value="";
    if(!detail||!file)return;
    const accepted=rule.mime?[rule.mime]:rule.key.endsWith("photo")?filesAllowed.filter(type=>type.startsWith("image/")):filesAllowed;
    if(!accepted.includes(file.type)||!file.size||file.size>5242880){setIssue("Choose an allowed file type up to 5 MB for "+rule.name+".");return;}
    const id=detail.id;
    void run(async()=>{
      setProgress({key:rule.key,percent:0});
      try{
        const content=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(",")[1]);
          reader.onerror=()=>reject(new Error("The selected file could not be read."));
          reader.readAsDataURL(file);
        });
        await new Promise<void>((resolve,reject)=>{
          const xhr=new XMLHttpRequest();
          xhr.open("POST",origin+path+"/"+id+"/documents");
          xhr.setRequestHeader("Authorization","Bearer "+token);
          xhr.setRequestHeader("Content-Type","application/json");
          xhr.timeout=60000;
          xhr.upload.onprogress=update=>{if(update.lengthComputable)setProgress({key:rule.key,percent:Math.floor(update.loaded*100/update.total)});};
          xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300)resolve();else{
            let message="The document could not be uploaded.";
            try{message=JSON.parse(xhr.responseText).message||message;}catch{}
            reject(new Error(message));
          }};
          xhr.onerror=xhr.ontimeout=()=>reject(new Error("The upload connection was interrupted."));
          xhr.send(JSON.stringify({requirement:rule.key,mime_type:file.type,data_base64:content}));
        });
        setDetail(await request(path+"/"+id));
        setNotice(rule.name+" uploaded.");
      }finally{setProgress(null);}
    });
  }
  function viewFile(file:Evidence,label:string){
    void run(async()=>{
      const res=await fetch(origin+path+"/"+detail?.id+"/documents/"+file.id,{cache:"no-store",headers:{Authorization:"Bearer "+token}});
      if(!res.ok)throw new Error("Secure preview is unavailable.");
      const blob=await res.blob();
      setPreview({url:URL.createObjectURL(blob),mime:file.mime_type,label});
    });
  }
  function evidenceList(bankOnly:boolean,readOnly=false){
    return <ul className="yf-documents">{requirements.filter(item=>readOnly||(item.key==="bank_details")===bankOnly).map(rule=>{
      const file=detail?.documents.find(item=>item.requirement===rule.key);
      const accept=rule.mime|| (rule.key.endsWith("photo")?"image/jpeg,image/png,image/webp":filesAllowed.join(","));
      return <li key={rule.key}><strong>{rule.name}</strong><span>{file?"Uploaded":rule.mandatory?"Required · missing":"Optional"}</span>
        {progress?.key===rule.key&&<progress max="100" value={progress.percent} aria-label={"Uploading "+rule.name}/>}
        {!readOnly&&<label>{file?"Replace":"Select file"}<input type="file" aria-label={rule.name} accept={accept} disabled={busy||!detail} onChange={e=>upload(e,rule)}/></label>}
        {file&&<div className="ay-actions"><button className="secondary" disabled={busy} onClick={()=>viewFile(file,rule.name)}>Preview {rule.name}</button>
          {!readOnly&&detail?.status==="DRAFT"&&<button className="secondary" disabled={busy} onClick={()=>void run(async()=>{
            await request(path+"/"+detail.id+"/documents/"+file.id,"DELETE");setDetail(await request(path+"/"+detail.id));
          })}>Remove {rule.name}</button>}</div>}
      </li>;
    })}</ul>;
  }
  function next(){
    void run(async()=>{
      if(step===1)await saveBeneficiary();
      if(step===3)await saveBank();
      setConsent(false);setPreview(null);setStep(step+1);
    });
  }
  function saveDraft(){
    void run(async()=>{
      if(step===1||!detail)await saveBeneficiary();
      if(step===3&&(bank.account||bank.confirmation))await saveBank();
      setNotice("Draft saved. Select this beneficiary to resume after reopening the workspace.");
    });
  }
  return <Overlay label={title+" application"} kind="modal" editable={false} busy={busy} onClose={onClose}>
    <section className="yf-workspace admin-yojana-r7">
      <header className="yf-heading"><div><p>Yojana application</p><h2>{title}</h2></div><button className="secondary" disabled={busy} onClick={onClose}>Cancel</button></header>
      <ol className="yf-progress" aria-label="Application progress">{stages.map((label,index)=><li key={label} aria-current={step===index?"step":undefined}>{index+1}. {label}</li>)}</ol>
      <div className="yf-content"><section className="ay-panel"><h3>{stages[step]}</h3>
        {!data&&!issue&&<p role="status">Loading your registered applicant information…</p>}
        {data&&step===0&&<Applicant profile={data.applicant}/>}
        {data&&step===1&&<>
          <label>Foundation beneficiary<select aria-label="Verified Foundation beneficiary" value={selected} disabled={busy} onChange={e=>void choose(e.target.value)}><option value="">Select or enter a beneficiary</option>
            {data.beneficiaries.map(item=><option key={item.id} value={item.id}>{item.beneficiary_name}{item.draft_id?" · Resume draft":item.lifetime_received?" · Benefit already received":""}</option>)}
            <option value="pending">{data.pending?"Resume beneficiary details pending verification":"Enter beneficiary details for verification"}</option></select></label>
          {person&&<Beneficiary person={person} shaadi={shaadi}/>}
          {unverified&&<div className="ay-grid"><label>{shaadi?"Bride’s full name":"Daughter’s full name"}<input maxLength={150} value={proposal.name} onChange={e=>setProposal({...proposal,name:e.target.value})}/></label>
            <label>Beneficiary date of birth<input type="date" value={proposal.birth_date} onChange={e=>setProposal({...proposal,birth_date:e.target.value})}/></label>
            <label>Relationship<select value={proposal.relationship} onChange={e=>setProposal({...proposal,relationship:e.target.value})}><option value="PARENT">Parent</option><option value="LEGAL_GUARDIAN">Legal guardian</option></select></label></div>}
          {(person||unverified)&&<>{shaadi?<div className="ay-grid">
            <label>Groom’s full name<input value={groom} maxLength={150} onChange={e=>setGroom(e.target.value)}/></label>
            <label>Groom’s date of birth<input type="date" value={groomBirth} onChange={e=>setGroomBirth(e.target.value)}/></label>
            <label>Proposed marriage date<input type="date" value={marriage} onChange={e=>setMarriage(e.target.value)}/></label>
            <label>Marriage venue (optional)<input value={venue} maxLength={250} onChange={e=>setVenue(e.target.value)}/></label>
          </div>:<label>Education information (optional)<input value={education} maxLength={250} onChange={e=>setEducation(e.target.value)}/></label>}</>}
        </>}
        {data&&step===2&&evidenceList(false)}
        {data&&step===3&&<>{detail?.bank_summary&&<p>Saved account ending in {detail.bank_summary.last_four}. Enter and confirm a full account number to change saved bank details.</p>}
          <div className="ay-grid">{([["holder","Account holder name"],["bank","Bank name"],["branch","Branch"],["account","Account number"],["confirmation","Confirm account number"],["ifsc","IFSC code"]] as const).map(([key,label])=>
            <label key={key}>{label}<input autoComplete="off" type={key==="account"||key==="confirmation"?"password":"text"} inputMode={key==="account"||key==="confirmation"?"numeric":"text"} maxLength={key==="account"||key==="confirmation"?18:key==="ifsc"?11:150} value={bank[key]} onChange={e=>setBank(value=>({...value,[key]:e.target.value}))}/></label>)}</div>
          {evidenceList(true)}</>}
        {data&&step===4&&detail&&(person||detail.beneficiary_proposal)&&<>
          <h4>Applicant</h4><Applicant profile={data.applicant}/><h4>Beneficiary</h4>{person?<Beneficiary person={person} shaadi={shaadi}/>:
            <p>{detail.beneficiary_proposal?.name} · {detail.beneficiary_proposal?.birth_date} · {pretty(detail.beneficiary_proposal?.relationship??"")} · Identity verification pending</p>}
          {shaadi?<p>Groom {detail.form_details?.groom_name} · born {detail.groom_birth_date} · proposed marriage {detail.planned_marriage}{detail.form_details?.venue?" · "+detail.form_details.venue:""}</p>:
            detail.form_details?.education&&<p>Education {detail.form_details.education}</p>}
          <h4>Eligibility and scheme rules</h4><p>{data.rule.months} calendar months of verified membership. One lifetime benefit per eligible beneficiary. {shaadi?"Apply before marriage. Legal marriage ages apply. Post-marriage evidence is collected separately.":"Ages 3 through 12 inclusive."}</p>
          <p>{detail.eligibility_issue||(detail.membership_pending||detail.identity_pending?"Eligibility will be assessed once verification is complete.":"Recorded dates meet the scheme eligibility checks.")}</p>
          <h4>Bank details</h4><p>{detail.bank_summary?detail.bank_summary.holder+" · "+detail.bank_summary.bank+" · "+detail.bank_summary.branch+" · "+detail.bank_summary.ifsc+" · ending in "+detail.bank_summary.last_four:"Bank details are missing."}</p>
          <h4>Document checklist</h4>{evidenceList(false,true)}
          <label className="yf-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I declare the information is accurate and consent to Foundation review of this application and the supplied evidence.</label>
        </>}
        {preview&&<section className="yf-preview"><h4>{preview.label}</h4><button className="secondary" onClick={()=>setPreview(null)}>Close document preview</button>
          {preview.mime.startsWith("image/")?<img src={preview.url} alt={preview.label}/>:<iframe sandbox="" src={preview.url} title={preview.label}/>}</section>}
        {membershipIsPending&&<p role="status">{membershipPending}</p>}
        {unverified&&<p role="status">Beneficiary identity verification pending — the Foundation will review the submitted details and evidence.</p>}
        {person?.lifetime_received&&<p role="alert">The beneficiary already received this lifetime entitlement.</p>}
        {!open&&<p role="status">Applications are closed. Your saved draft remains available.</p>}
      </section></div>
      <footer className="yf-footer">
        {issue&&<p role="alert">{issue}</p>}{notice&&<p role="status">{notice}</p>}
        <div className="ay-actions">
          <button className="secondary" disabled={busy||!step} onClick={()=>{setIssue("");setConsent(false);setPreview(null);setStep(step-1);}}>Previous</button>
          <button className="secondary" disabled={busy||!beneficiaryReady||!!person?.lifetime_received||!open&&!detail} onClick={saveDraft}>Save Draft</button>
          {step<4?<button className="primary" disabled={busy||!data||step===1&&(!beneficiaryReady||!!person?.lifetime_received||!open&&!detail)} onClick={next}>Next</button>:<>
            <button className="secondary" disabled={busy} onClick={()=>{setConsent(false);setPreview(null);setStep(1);}}>Edit Application</button>
            <button className="primary" disabled={busy||!open||!consent||!!missing.length||!!detail?.eligibility_issue||!detail?.bank_summary} onClick={()=>void run(async()=>{
              await request(path+"/"+detail?.id+"/transition","POST",{action:"SUBMIT",declared:consent});
              onSubmitted();
            })}>Confirm Submission</button>
          </>}
        </div>
      </footer>
    </section>
  </Overlay>;
}
