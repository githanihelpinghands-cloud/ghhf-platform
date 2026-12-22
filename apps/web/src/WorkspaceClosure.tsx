import {useEffect,useState} from "react";

const origin=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/workspaces";
const policies=[
  ["death-claim","Death Claim"],
  ["event-cancellation","Event cancellation (retain bookings and alert affected users)"],
  ["complaint-reopening","Administrator complaint reopening"]
];
type Policy={enabled:boolean;eligibility?:string;amount?:string};
type Evidence={id:string;original_name:string};

export function useWorkspaceClosure(token:string,enabled:boolean){
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController();
    call("/settings/closure-policies",token,{signal:controller.signal})
      .then(()=>setAvailable(true)).catch(()=>{if(!controller.signal.aborted)setAvailable(false);});
    return ()=>controller.abort();
  },[token,enabled]);
  return enabled&&available;
}

async function call(path:string,token:string,options:RequestInit={}){
  const response=await fetch(origin+path,{...options,headers:{Authorization:"Bearer "+token,...options.headers}});
  if(!response.ok){
    const message=await response.json().catch(()=>({}));
    throw new Error(message.message||`Request failed (${response.status})`);
  }
  return response;
}

export function ClosurePolicies({token}:{token:string}){
  const [values,setValues]=useState<Record<string,Policy>>({});
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    call("/settings/closure-policies",token).then(r=>r.json()).then(data=>{
      if(active){setValues(Object.fromEntries(data.rows.map((row:{policy_key:string;configuration:Policy})=>[row.policy_key,row.configuration])));setReady(true);}
    }).catch(error=>{if(active)setNotice(error.message);});
    return ()=>{active=false;};
  },[token]);
  return <section className="admin-safety-note">
    <h3>Claim and service policies</h3>
    {notice&&<p role="status">{notice}</p>}
    {ready&&policies.map(([key,label])=>{
      const policy=values[key]??{enabled:false};
      return <form key={key} onSubmit={async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const data=new FormData(form);
        setBusy(true);setNotice("");
        try {
          await call("/settings/closure-policies/"+key,token,{method:"PUT",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({configuration:policy,reason:data.get("reason")})});
          form.reset();setNotice(label+" saved.");
        }catch(error){setNotice((error as Error).message);}finally{setBusy(false);}
      }}>
        <fieldset disabled={busy}>
          <legend>{label}</legend>
          <label><input type="checkbox" checked={policy.enabled} onChange={event=>setValues({...values,[key]:{...policy,enabled:event.target.checked}})}/> Enabled</label>
          {key==="death-claim"&&<>
            <label>Approved eligibility criteria<textarea value={policy.eligibility??""} required={policy.enabled}
              onChange={event=>setValues({...values,[key]:{...policy,eligibility:event.target.value}})}/></label>
            <label>Approved amount (INR)<input inputMode="decimal" value={policy.amount??""} required={policy.enabled}
              onChange={event=>setValues({...values,[key]:{...policy,amount:event.target.value}})}/></label>
          </>}
          <label>Owner approval reference<input name="reason" required maxLength={500}/></label>
          <button className="secondary">Save policy</button>
        </fieldset>
      </form>;
    })}
  </section>;
}

export function WorkspaceEvidence({path,token,canUpload}:{path:string;token:string;canUpload:boolean}){
  const [rows,setRows]=useState<Evidence[]>([]);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;
    call(path,token).then(r=>r.json()).then(data=>{if(active)setRows(data.rows||[]);})
      .catch(error=>{if(active)setNotice(error.message);});
    return ()=>{active=false;};
  },[path,token,refresh]);
  return <section className="admin-history">
    <h3>Private supporting evidence</h3>
    {notice&&<p role="status">{notice}</p>}
    {rows.map(file=><button key={file.id} type="button" className="secondary" onClick={async()=>{
      try {
        const response=await call(path+"/"+encodeURIComponent(file.id),token);
        const url=URL.createObjectURL(await response.blob());
        const link=document.createElement("a");link.href=url;link.download=file.original_name;link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }catch(error){setNotice((error as Error).message);}
    }}>Download {file.original_name}</button>)}
    {canUpload&&<form onSubmit={async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const file=new FormData(form).get("evidence");
      if(!(file instanceof File)||!file.size)return;
      setBusy(true);setNotice("");
      try {
        await call(path,token,{method:"POST",headers:{"Content-Type":file.type,"X-File-Name":encodeURIComponent(file.name)},body:file});
        form.reset();setRefresh(value=>value+1);
      }catch(error){setNotice((error as Error).message);}finally{setBusy(false);}
    }}>
      <label>Evidence file<input name="evidence" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required/></label>
      <button className="secondary" disabled={busy}>Upload evidence</button>
    </form>}
  </section>;
}
