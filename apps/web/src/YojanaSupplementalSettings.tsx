import {useEffect,useState} from "react";
type Document={key:string;name:string;mandatory:boolean;mime:string};
type Request=(path:string,body?:unknown)=>Promise<any>;
export default function YojanaSupplementalSettings({id,request}:{id:string;request:Request}){
  const endpoint="/yojana/admin/schemes/"+id+"/closure-settings";
  const [amount,setAmount]=useState("");
  const [enabled,setEnabled]=useState(false);
  const [months,setMonths]=useState("");
  const [documents,setDocuments]=useState<Document[]>([]);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(true);
  useEffect(()=>{let live=true;setBusy(true);request(endpoint).then(data=>{
    if(live){setAmount(data.authorized_amount??"");setEnabled(data.supplemental_policy.enabled??false);setMonths(String(data.supplemental_policy.membership_months??""));setDocuments(data.supplemental_policy.documents??[]);}
  }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setBusy(false);});return()=>{live=false;};},[endpoint,request]);
  const update=(index:number,patch:Partial<Document>)=>setDocuments(items=>items.map((item,i)=>i===index?{...item,...patch}:item));
  return <form className="ay-panel" onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");setMessage("");
    try{await request(endpoint,{authorized_amount:amount,enabled,membership_months:months===""?null:Number(months),documents});setMessage("Settings saved.");}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }}><h3>Monetary approval and supplemental policy</h3>
    <p>Intake follows the scheme status and application window. Supplemental requirements apply to new drafts.</p>
    <fieldset disabled={busy}>
      <div className="ay-grid"><label>Authorized amount override in INR<input type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label>Additional minimum membership in calendar months<input type="number" min={0} max={120} value={months} onChange={e=>setMonths(e.target.value)}/></label></div>
      <p>A blank override uses the saved scheme amount, if available.</p>
      <label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Enable supplemental policy</label>
      {documents.map((item,index)=><section className="ay-document ay-grid" key={index}>
        <label>Requirement name<input value={item.name} required onChange={e=>update(index,{name:e.target.value})}/></label>
        <label>Requirement code<input value={item.key} required pattern="extra_[a-z0-9_]+" onChange={e=>update(index,{key:e.target.value})}/></label>
        <label>Accepted file type<select value={item.mime} onChange={e=>update(index,{mime:e.target.value})}>{["application/pdf","image/jpeg","image/png","image/webp"].map(type=><option key={type}>{type}</option>)}</select></label>
        <label><input type="checkbox" checked={item.mandatory} onChange={e=>update(index,{mandatory:e.target.checked})}/>Mandatory</label>
        <button className="secondary" type="button" onClick={()=>setDocuments(items=>items.filter((_,i)=>i!==index))}>Remove requirement</button>
      </section>)}
      <div className="ay-actions"><button type="button" className="secondary" disabled={documents.length>=15} onClick={()=>setDocuments(items=>[...items,{key:"extra_",name:"",mime:"application/pdf",mandatory:false}])}>Add requirement</button>
        <button className="primary">Save settings</button></div>
    </fieldset>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  </form>;
}
