import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {Overlay} from "./Overlay";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./MemberVerificationWorkspace.css";

const origin=(import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/,"");
const categories:Record<string,string>={IDENTITY_PROOF:"Identity proof",ADDRESS_PROOF:"Address proof",PHOTOGRAPH:"Photograph",OTHER:"Other"};
const extensions:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png"};
type DocumentRow={id:string;document_type:string;original_name:string;mime_type:string;status:string;review_reason:string|null};
type Workspace={
  member:{id:string;full_name:string;membership_number:string|null;email:string;phone:string|null;created_at:string;registering_agent:string|null;registering_sub_agent:string|null};
  eligibility:{registered:boolean;active:boolean;verificationStatus:string|null;category:string;documents:{approved:number;pending:number;rejected:number;approved_other:number};blockers:string[];eligible:boolean};
  documents:DocumentRow[];
  history:{id:string;action:string;created_at:string;reason:string|null;reviewer:string|null;document_type:string|null}[];
};
type Preview={document:DocumentRow;url:string};
const date=(value:string)=>new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});

function PdfPreview({url,onRendered}:{url:string;onRendered:()=>void}) {
  const [pageNumber,setPageNumber]=useState(1);
  const [total,setTotal]=useState(0);
  const [error,setError]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    let current=true;
    let dispose:(()=>void)|undefined;
    let cancel:(()=>void)|undefined;
    setError("");
    void (async()=>{
      const {getDocument,GlobalWorkerOptions}=await import("pdfjs-dist");
      if(!current)return;
      GlobalWorkerOptions.workerSrc=workerUrl;
      const task=getDocument({url,isEvalSupported:false,enableXfa:false});
      dispose=()=>{void task.destroy().catch(()=>{});};
      const pdf=await task.promise;
      if(!current)return;
      setTotal(pdf.numPages);
      const page=await pdf.getPage(pageNumber);
      if(!current||!canvas.current)return;
      const viewport=page.getViewport({scale:1});
      const target=canvas.current;
      target.width=Math.ceil(viewport.width);
      target.height=Math.ceil(viewport.height);
      const render=page.render({canvas:target,viewport});
      cancel=()=>render.cancel();
      await render.promise;
      if(current)onRendered();
    })().catch(()=>{if(current)setError("Preview is unavailable. You can still download the document.");});
    return ()=>{current=false;cancel?.();dispose?.();};
  },[url,pageNumber,onRendered]);
  return <>
    {error&&<p role="alert">{error}</p>}
    <canvas ref={canvas} role="img" aria-label={`PDF page ${pageNumber}`} hidden={Boolean(error)}/>
    {total>1&&<div className="kyc-actions">
      <button type="button" className="secondary" disabled={pageNumber===1} onClick={()=>setPageNumber(n=>n-1)}>Previous page</button>
      <span>Page {pageNumber} of {total}</span>
      <button type="button" className="secondary" disabled={pageNumber===total} onClick={()=>setPageNumber(n=>n+1)}>Next page</button>
    </div>}
  </>;
}

export default function MemberVerificationWorkspace({memberId,token,close,onChanged}:{
  memberId:string;token:string;close:()=>void;onChanged:()=>void;
}) {
  const [data,setData]=useState<Workspace>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [category,setCategory]=useState("IDENTITY_PROOF");
  const [preview,setPreview]=useState<Preview>();
  const [previewReady,setPreviewReady]=useState(false);
  const markPreviewReady=useCallback(()=>setPreviewReady(true),[]);
  const [photo,setPhoto]=useState("");
  const [review,setReview]=useState<{id:string;decision:"APPROVED"|"REJECTED"}>();
  const [remarks,setRemarks]=useState("");
  const [decision,setDecision]=useState<"VERIFIED"|"REJECTED">("VERIFIED");
  const file=useRef<HTMLInputElement>(null);
  const request=useCallback(async(path:string,options:RequestInit={})=>{
    const response=await fetch(origin+"/api/admin/master05"+path,{
      ...options,headers:{Authorization:"Bearer "+token,...options.headers},
    });
    if(!response.ok) {
      const problem=await response.json().catch(()=>({}));
      throw new Error(problem.message || `Request failed (${response.status}).`);
    }
    return response;
  },[token]);
  const load=useCallback(async(signal?:AbortSignal)=>{
    const response=await request("/users/"+memberId+"/verification-workspace",{signal});
    const snapshot:Workspace=await response.json();
    if(snapshot.member.id!==memberId) throw new Error("The workspace response belongs to a different Member.");
    if(!signal?.aborted)setData(snapshot);
    return snapshot;
  },[memberId,request]);
  useEffect(()=>{
    const controller=new AbortController();
    void load(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[load]);
  const downloadPath=(id:string)=>`/kyc/${id}/download?member=${encodeURIComponent(memberId)}`;
  const photoId=data?.documents.find(d=>d.document_type==="PHOTOGRAPH"&&d.status==="APPROVED"&&d.mime_type.startsWith("image/"))?.id;
  useEffect(()=>{
    if(!photoId){setPhoto("");return;}
    const controller=new AbortController();
    let objectUrl="";
    void request(`/kyc/${photoId}/download?member=${encodeURIComponent(memberId)}`,{signal:controller.signal})
      .then(response=>response.blob()).then(blob=>{
        if(controller.signal.aborted)return;
        objectUrl=URL.createObjectURL(blob);
        setPhoto(objectUrl);
      }).catch(()=>{if(!controller.signal.aborted)setPhoto("");});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[memberId,photoId,request]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);

  const post = (path:string,body:object)=>request(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  async function change(action:()=>Promise<Response>,message:string,expectedCategory?:string) {
    setError("");setNotice("");setBusy(true);
    try {
      const response=await action();
      const receipt=expectedCategory?await response.json():null;
      if(expectedCategory&&(!receipt?.id||receipt.user_id!==memberId||
          receipt.document_type!==expectedCategory||receipt.status!=="PENDING")) {
        throw new Error("The server did not confirm the selected category and Member. Refresh the workspace before retrying.");
      }
      onChanged();
      setReview(undefined);
      const snapshot=await load().catch(()=>{
        throw new Error("The server saved the change, but the workspace could not refresh. Reopen it before retrying.");
      });
      if(receipt&&!snapshot.documents.some(document=>document.id===receipt.id&&document.document_type===expectedCategory)) {
        throw new Error("The saved document could not be confirmed in this Member workspace. Reopen it before retrying.");
      }
      setNotice(message);
      return true;
    } catch(e) {
      setError((e as Error).message);
      return false;
    } finally {setBusy(false);}
  }

  async function upload(event:FormEvent) {
    event.preventDefault();
    const document=file.current?.files?.[0];
    if(!document)return;
    if(document.size>5242880){setError("Maximum file size is 5 MB.");return;}
    const query=new URLSearchParams({type:category,filename:document.name});
    const saved=await change(()=>request(`/kyc/upload/${memberId}?${query}`,{
      method:"POST",headers:{"Content-Type":"application/octet-stream"},body:document,
    }),`Uploaded as ${categories[category]} and awaiting review.`,category);
    if(saved){if(file.current)file.current.value="";setCategory("IDENTITY_PROOF");}
  }
  async function openDocument(document:DocumentRow,download=false) {
    setError("");setBusy(true);
    try {
      const response=await request(downloadPath(document.id)+(download?"":"&purpose=category-preview"));
      const bytes=await response.arrayBuffer();
      const type=extensions[document.mime_type]?document.mime_type:"application/octet-stream";
      const url=URL.createObjectURL(new Blob([bytes],{type}));
      if(!download){setPreviewReady(false);setPreview({document,url});return;}
      const anchor=window.document.createElement("a");
      anchor.href=url;
      anchor.download=`kyc-${document.id}.${extensions[type] ?? "bin"}`;
      anchor.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }

  return <Overlay kind="modal" label="Member verification workspace" editable={false} busy={busy} onClose={close}>
    <article className="kyc-workspace">
      <header className="kyc-workspace-header"><h2>Member verification</h2>
        <button type="button" className="secondary" disabled={busy} onClick={close}>Close</button></header>
      {error&&<p className="error" role="alert">{error}</p>}
      {notice&&<p className="kyc-notice" role="status">{notice}</p>}
      {!data ? error?<button type="button" className="secondary" onClick={()=>{setError("");void load().catch(e=>setError(e.message));}}>Retry</button>:
        <p role="status">Loading member records…</p> : <>
        <div className="kyc-columns">
          <section className="kyc-section" aria-label="Member profile">
            {photo?<img className="kyc-photo" src={photo} alt="Approved member photograph"/>:<div className="kyc-no-photo">No approved photograph</div>}
            <h3>{data.member.full_name}</h3>
            <dl>
              <dt>Membership number</dt><dd>{data.member.membership_number ?? "Not recorded"}</dd>
              <dt>Status</dt><dd>{data.eligibility.verificationStatus ?? "Not recorded"} <span aria-hidden="true">·</span> {data.eligibility.active?"Active account":"Inactive account"}</dd>
              <dt>Registered</dt><dd>{date(data.member.created_at)}</dd>
              <dt>Email</dt><dd>{data.member.email}</dd>
              <dt>Phone</dt><dd>{data.member.phone ?? "Not provided"}</dd>
              {data.member.registering_agent&&<><dt>Registering agent</dt><dd>{data.member.registering_agent}</dd></>}
              {data.member.registering_sub_agent&&<><dt>Registering sub-agent</dt><dd>{data.member.registering_sub_agent}</dd></>}
            </dl>
          </section>
          <section className="kyc-section" aria-label="KYC documents">
            <h3>KYC documents</h3>
            <form className="kyc-form" onSubmit={upload}>
              <label>Document category<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>
                {Object.entries(categories).map(([value,label])=><option key={value} value={value}>{label}</option>)}
              </select></label>
              <label>Document file<input ref={file} type="file" disabled={busy} required accept=".pdf,.jpg,.jpeg,.png"/></label>
              <button type="submit" className="primary" disabled={busy}>Upload document</button>
              <p>Selected category: <strong>{categories[category]}</strong></p>
            </form>
            {!data.documents.length&&<p>No documents uploaded.</p>}
            <ul className="kyc-documents">{data.documents.map(document=><li key={document.id}>
              <strong>{categories[document.document_type] ?? document.document_type}</strong>
              <span>{document.original_name} <span aria-hidden="true">·</span> {document.status}</span>
              {document.review_reason&&<p>{document.review_reason}</p>}
              <div className="kyc-actions">
                <button type="button" className="secondary" disabled={busy} onClick={()=>void openDocument(document)}>Preview</button>
                <button type="button" className="secondary" disabled={busy} onClick={()=>void openDocument(document,true)}>Download</button>
                {document.status==="PENDING" && <>
                  <button type="button" className="secondary" disabled={busy} onClick={()=>setReview({id:document.id,decision:"APPROVED"})}>Approve</button>
                  <button type="button" className="secondary" disabled={busy} onClick={()=>setReview({id:document.id,decision:"REJECTED"})}>Reject</button>
                </>}
              </div>
              {review?.id===document.id&&<form className="kyc-form" key={review.decision} onSubmit={event=>{
                event.preventDefault();
                const reason=String(new FormData(event.currentTarget).get("reason")??"");
                void change(()=>post(`/kyc/${document.id}/review?member=${encodeURIComponent(memberId)}`,{decision:review.decision,reason}),"Document review saved.");
              }}>
                <label>{review.decision==="APPROVED"?"Approval reason":"Rejection reason"}
                  <textarea name="reason" required maxLength={500}/></label>
                <div className="kyc-actions">
                  <button type="submit" className="primary" disabled={busy}>Confirm document review</button>
                  <button type="button" className="secondary" disabled={busy} onClick={()=>setReview(undefined)}>Cancel document review</button>
                </div>
              </form>}
            </li>)}</ul>
            {preview&&<section className="kyc-preview" aria-label="Document preview">
              <div className="kyc-actions"><strong>{preview.document.original_name}</strong>
                <button type="button" className="secondary" onClick={()=>setPreview(undefined)}>Close preview</button></div>
              {preview.document.mime_type==="application/pdf"?<PdfPreview key={preview.url} url={preview.url} onRendered={markPreviewReady}/>:
                preview.document.mime_type.startsWith("image/")?<img src={preview.url} alt="Uploaded document" onLoad={markPreviewReady}/>:<p>Download this file to open it.</p>}
              {previewReady&&data.eligibility.verificationStatus!=="VERIFIED"&&<form className="kyc-form" onSubmit={event=>{
                event.preventDefault();
                const values=new FormData(event.currentTarget);
                const correctedCategory=String(values.get("category")??"");
                void change(()=>post(`/kyc/${preview.document.id}/category?member=${encodeURIComponent(memberId)}`,{
                  category:correctedCategory,previousCategory:preview.document.document_type,
                  previousStatus:preview.document.status,reason:values.get("reason"),confirmed:values.get("confirmed")==="on",
                }),"Category corrected. The document is pending review.",correctedCategory).then(saved=>{if(saved)setPreview(undefined);});
              }}>
                <h4>Correct document category</h4>
                <p>Current category: {categories[preview.document.document_type]}. Correction returns this document to pending review.</p>
                <label>Correct category<select name="category" required defaultValue="">
                  <option value="" disabled>Select category</option>
                  {Object.entries(categories).filter(([value])=>value!==preview.document.document_type)
                    .map(([value,label])=><option key={value} value={value}>{label}</option>)}
                </select></label>
                <label>Correction reason<textarea name="reason" required maxLength={500}/></label>
                <label className="kyc-confirmation"><input name="confirmed" type="checkbox" required/> I reviewed the preview and confirm this category.</label>
                <button type="submit" className="secondary" disabled={busy}>Confirm category correction</button>
              </form>}
            </section>}
          </section>
          <section className="kyc-section" aria-label="Verification checklist">
            <h3>Verification checklist</h3>
            <dl>
              <dt>Registration</dt><dd>{data.eligibility.registered?"Complete":"Incomplete"}</dd>
              <dt>Identity proof</dt><dd>{data.eligibility.documents.approved} approved <span aria-hidden="true">·</span> {data.eligibility.documents.pending} pending <span aria-hidden="true">·</span> {data.eligibility.documents.rejected} rejected</dd>
              <dt>Other approved documents</dt><dd>{data.eligibility.documents.approved_other}</dd>
            </dl>
            {data.eligibility.blockers.length?<ul>{data.eligibility.blockers.map(blocker=><li key={blocker}>{blocker}</li>)}</ul>:
              <p>Approved identity proof is available. The Member decision is ready.</p>}
            {data.eligibility.verificationStatus!=="VERIFIED"&&<form className="kyc-form" onSubmit={event=>{
              event.preventDefault();
              void change(()=>post(`/users/${memberId}/verify`,{decision,reason:remarks}),"Member decision recorded.").then(saved=>{if(saved)setRemarks("");});
            }}>
              <label>Member decision<select value={decision} onChange={e=>setDecision(e.target.value==="REJECTED"?"REJECTED":"VERIFIED")}>
                <option value="VERIFIED">Verify membership</option><option value="REJECTED">Reject membership</option>
              </select></label>
              <label>Decision remarks<textarea required maxLength={500} value={remarks} onChange={e=>setRemarks(e.target.value)}/></label>
              <button type="submit" className="primary" disabled={busy||(decision==="VERIFIED"?!data.eligibility.eligible:data.eligibility.verificationStatus==="REJECTED")}>
                {decision==="VERIFIED"?"Verify member":"Reject member"}
              </button>
            </form>}
          </section>
        </div>
        <section className="kyc-section kyc-history" aria-label="Verification history">
          <h3>Verification history</h3>
          {data.history.length?<ol>{data.history.map(item=><li key={item.id}>
            <strong>{item.action.toLowerCase().replaceAll("_"," ")}</strong>{item.document_type&&<> <span aria-hidden="true">·</span> {categories[item.document_type]}</>}
            <span> {date(item.created_at)}{item.reviewer&&<> <span aria-hidden="true">·</span> {item.reviewer}</>}</span>
            {item.reason&&<p>{item.reason}</p>}
          </li>)}</ol>:<p>No verification events recorded.</p>}
        </section>
      </>}
    </article>
  </Overlay>;
}
