import {useCallback,useEffect,useState,type FormEvent} from "react";
import {Overlay} from "./Overlay";
import "./MemberVerificationWorkspace.css";

const origin=(import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/,"");

type Workspace={
  agent:{id:string;full_name:string;email:string;role_code:string;agent_number:string};
  document:{id:string;document_type:string;original_name:string;mime_type:string;file_size:number;status:string;review_reason:string|null;reviewed_at:string|null;created_at:string};
};

export default function AgentPhotographReviewWorkspace({documentId,agentId,token,close,onChanged}:{documentId:string;agentId:string;token:string;close:()=>void;onChanged:()=>void}) {
  const [data,setData]=useState<Workspace>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [reason,setReason]=useState("");
  const [photo,setPhoto]=useState("");
  const request=useCallback(async(path:string,options:RequestInit={})=>{
    const response=await fetch(origin+"/api/admin/master05"+path,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});
    if(!response.ok){const problem=await response.json().catch(()=>({}));throw new Error(problem.message || `Request failed (${response.status}).`);}
    return response;
  },[token]);
  const load=useCallback(async()=>{
    const response=await request(`/kyc/${documentId}/agent-workspace?agent=${encodeURIComponent(agentId)}`);
    const snapshot:Workspace=await response.json();
    setData(snapshot);
    return snapshot;
  },[agentId,documentId,request]);
  useEffect(()=>{void load().catch(e=>setError(e.message));},[load]);

useEffect(() => {
  const controller = new AbortController();
  let objectUrl = "";

  async function loadPhoto() {
    try {
      const workspace = data ?? await load();
      if (controller.signal.aborted) return;

      const response = await request(
        `/kyc/${documentId}/download?member=${encodeURIComponent(agentId)}`,
        { signal: controller.signal }
      );

      const rawBlob = await response.blob();
      if (controller.signal.aborted) return;

      const typedBlob = new Blob([rawBlob], {
        type: workspace.document.mime_type
      });

      objectUrl = URL.createObjectURL(typedBlob);
      setPhoto(objectUrl);
    } catch {
      if (!controller.signal.aborted) setPhoto("");
    }
  }

  void loadPhoto();

  return () => {
    controller.abort();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}, [agentId, documentId, request, data, load]);

  async function review(decision:"APPROVED"|"REJECTED") {
    setError("");setNotice("");setBusy(true);
    try {
      if(decision==="REJECTED" && !reason.trim()) throw new Error("Rejection reason is required.");
      await request(`/kyc/${documentId}/agent-review`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({agentId,decision,reason:reason.trim()})});
      onChanged();
      await load().catch(()=>{});
      setNotice("Document review recorded.");
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  const doc=data?.document;
  const reviewed=doc?.status!=="PENDING";
  return <Overlay kind="modal" label="Agent photograph review" editable={false} busy={busy} onClose={close}>
    <article className="kyc-workspace">
      <header className="kyc-workspace-header"><h2>Agent photograph review</h2>
        <button type="button" className="secondary" disabled={busy} onClick={close}>Close</button></header>
      {error&&<p className="error" role="alert">{error}</p>}
      {notice&&<p className="kyc-notice" role="status">{notice}</p>}
      {!data ? <p role="status">Loading agent photograph…</p> : <>
        <div className="kyc-columns">
          <section className="kyc-section">
            {photo ? <img className="kyc-photo" src={photo} alt="Agent photograph"/> : <div className="kyc-no-photo">No photograph preview</div>}
            <h3>{data.agent.full_name}</h3>
            <dl>
              <dt>Agent number</dt><dd>{data.agent.agent_number}</dd>
              <dt>Role</dt><dd>{data.agent.role_code}</dd>
              <dt>Email</dt><dd>{data.agent.email}</dd>
              <dt>Filename</dt><dd>{doc?.original_name}</dd>
              <dt>MIME type</dt><dd>{doc?.mime_type}</dd>
              <dt>File size</dt><dd>{doc?.file_size} bytes</dd>
              <dt>Status</dt><dd>{doc?.status}</dd>
              {doc?.review_reason && <><dt>Rejection reason</dt><dd>{doc.review_reason}</dd></>}
            </dl>
          </section>
          <section className="kyc-section">
            {reviewed ? <p role="status">This photograph has already been reviewed.</p> :
              <form className="kyc-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void review("REJECTED");}}>
                <label>Rejection reason<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
                <div className="kyc-actions">
                  <button type="button" className="primary" disabled={busy} onClick={()=>void review("APPROVED")}>Approve</button>
                  <button type="submit" className="secondary" disabled={busy || !reason.trim()}>Reject</button>
                </div>
              </form>}
          </section>
        </div>
      </>}
    </article>
  </Overlay>;
}