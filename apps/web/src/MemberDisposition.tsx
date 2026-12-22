import {useEffect,useState,type FormEvent} from "react";
import {Overlay} from "./Overlay";

const origin=import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001";
type Candidate={id:string;full_name:string;membership_number:string;revision:string};
type Preview=Candidate&{status:string;action:"DELETED"|"ARCHIVED"|"BLOCKED";
    documents:unknown[];counts:Record<string,number>;protectedRecords:{reference:string;count:number}[]};
type History={id:string;action:string;membership_number:string;reason:string;administrator:string|null};
type Outcome={outcome:"DELETED"|"ARCHIVED"|"BLOCKED"};

export default function MemberDisposition({memberId,token,close,onChanged}:{
    memberId?:string;token:string;close:()=>void;onChanged:()=>void;
}){
    const [member,setMember]=useState<Preview>();
    const [members,setMembers]=useState<Candidate[]>([]);
    const [history,setHistory]=useState<History[]>([]);
    const [selected,setSelected]=useState<string[]>([]);
    const [results,setResults]=useState<Outcome[]>();
    const [photo,setPhoto]=useState("");
    const [error,setError]=useState("");
    const [busy,setBusy]=useState(false);
    const path=memberId?"/users/"+memberId+"/disposition":"/rejected-disposition";
    const headers={Authorization:"Bearer "+token};
    const url=origin+"/api/admin/master05"+path;
    useEffect(()=>{
        const controller=new AbortController();
        let objectUrl="";
        void fetch(url,{headers:{Authorization:"Bearer "+token},signal:controller.signal})
            .then(async response=>{
                const data=await response.json();
                if(!response.ok)throw new Error(data.message);
                if(memberId)setMember(data);else{setMembers(data.members);setHistory(data.history);}
            }).catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
        if(memberId)void fetch(origin+"/api/admin/profiles/"+memberId+"/photo",{
            headers:{Authorization:"Bearer "+token},signal:controller.signal
        }).then(async response=>{
            if(response.ok){
                const blob=await response.blob();
                if(!controller.signal.aborted){objectUrl=URL.createObjectURL(blob);setPhoto(objectUrl);}
            }
        }).catch(()=>{});
        return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
    },[memberId,token,url]);
    async function submit(event:FormEvent<HTMLFormElement>){
        event.preventDefault();
        const fields=new FormData(event.currentTarget);
        const selection=members.filter(candidate=>fields.get("scope")==="all"||selected.includes(candidate.id));
        setBusy(true);setError("");
        try{
            const response=await fetch(url,{method:"POST",headers:{...headers,"Content-Type":"application/json"},
                body:JSON.stringify({selection,confirmation:fields.get("confirmation"),reason:fields.get("reason"),expectedAction:member?.action})});
            const data=await response.json();
            if(!response.ok)throw new Error(data.message);
            setResults(memberId?[data]:data.results);
            onChanged();
        }catch(reason){setError((reason as Error).message);}
        finally{setBusy(false);}
    }
    return <Overlay kind="modal" label={memberId?"Delete Member":"Manage rejected Members"} editable={false} busy={busy} onClose={close}>
      <section className="kyc-workspace">
        <header className="kyc-workspace-header"><h2>{memberId?"Delete Member":"Manage rejected Members"}</h2>
          <button type="button" className="secondary" disabled={busy} onClick={close}>Close</button>
        </header>
        {error&&<p className="error" role="alert">{error}</p>}
        {results?<p role="status">{results.filter(row=>row.outcome==="DELETED").length} deleted · {results.filter(row=>row.outcome==="ARCHIVED").length} archived · {results.filter(row=>row.outcome==="BLOCKED").length} blocked.</p>:
        <form className="kyc-form" onSubmit={submit}>
          {memberId?member&&<>
            {photo?<img className="kyc-photo" src={photo} alt="Approved member photograph"/>:<p>No approved photograph</p>}
            <h3>{member.full_name}</h3>
            <p>{member.membership_number} · {member.status}</p>
            <ul><li>{member.documents.length} KYC documents</li>
                <li>{member.counts.transactions} financial transactions</li><li>{member.counts.receipts} receipts</li>
                <li>{member.counts.claims} claims</li><li>{member.counts.applications} scheme applications</li></ul>
            <p>{member.action==="DELETED"?"Eligible for permanent deletion.":member.action==="ARCHIVED"?
                "Protected records require archival.": "This Member is already archived."}</p>
            {member.action==="ARCHIVED"&&<ul>{member.protectedRecords.map(item=><li key={item.reference}>{item.reference.split(".")[1].replaceAll("_"," ")} ({item.count})</li>)}</ul>}
          </>:<>
            <p>{members.length} inactive rejected Members. Protected dependencies are checked before changes are committed.</p>
            <label><input type="checkbox" checked={members.length>0&&selected.length===members.length}
                onChange={event=>setSelected(event.target.checked?members.map(candidate=>candidate.id):[])}/> Select all rejected Members</label>
            <div>{members.map(candidate=><label key={candidate.id}><input type="checkbox" checked={selected.includes(candidate.id)}
                onChange={event=>setSelected(current=>event.target.checked?[...current,candidate.id]:current.filter(id=>id!==candidate.id))}/>
                {candidate.membership_number} · {candidate.full_name}</label>)}</div>
            <label>Scope<select name="scope"><option value="selected">Delete selected</option><option value="all">Delete all rejected Members</option></select></label>
          </>}
          {(memberId?member&&member.action!=="BLOCKED":members.length>0)&&<>
            <label>Deletion reason<textarea name="reason" required maxLength={500}/></label>
            <label>Enter {member?.membership_number??"DELETE REJECTED"} to confirm<input name="confirmation" required autoComplete="off"/></label>
            <button className="m05-delete-button" disabled={busy}>{member?.action==="ARCHIVED"?"Archive Member":memberId?"Delete Member":"Confirm rejected Member cleanup"}</button>
          </>}
        </form>}
        {!memberId&&history.length>0&&<details><summary>Recent rejected Member cleanup history</summary><ul>{history.map(event=><li key={event.id}>{event.membership_number} · {event.action==="MEMBER_DELETED"?"Deleted":"Archived"} · {event.administrator??"Managed cleanup"} · {event.reason}</li>)}</ul></details>}
      </section>
    </Overlay>;
}
