import MemberDisposition from "./MemberDisposition";
import MemberVerificationWorkspace from "./MemberVerificationWorkspace";
import AgentPhotographReviewWorkspace from "./AgentPhotographReviewWorkspace";
import {useLocation} from "react-router-dom";
import {Overlay} from "./Overlay";
import React, {useEffect,useState} from "react";
import {ProfileLink} from "./AdminProfile";
import {
    Plus,Search,RefreshCw,Upload,
    ShieldCheck,X,Download,
    ChevronLeft,ChevronRight
} from "lucide-react";

const BASE = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api/admin/master05";

type Row = Record<string,any>;

const blank = {
    full_name:"",
    email:"",
    password:"",
    phone:"",
    date_of_birth:"",
    address:"",
    district:"",
    state:"",
    postal_code:"",
    registered_via_agent_id:""
};

export default function Master05({
    name,token
}: {
    name:string;
    token:string;
}) {
    const isKyc = name === "KYC Documents";
    const location = useLocation();
    const scopedMember = isKyc ? new URLSearchParams(location.search).get("member") : null;

    const [rows,setRows] = useState<Row[]>([]);
    const [total,setTotal] = useState(0);
    const [page,setPage] = useState(1);
    const [query,setQuery] = useState("");
    const [filter,setFilter] = useState(
        name==="Verified Users" ? "VERIFIED" :
        name==="Unverified Users" ? "NOT_VERIFIED" : "ALL"
    );

    const [loading,setLoading] = useState(true);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const [message,setMessage] = useState("");
    const [version,setVersion] = useState(0);
    const [registrationAgents,setRegistrationAgents]=useState<Row[]>([]);

    const [mode,setMode] = useState("");
    const [selected,setSelected] = useState<Row|null>(null);
    const [form,setForm] = useState({...blank});
    const [workspaceMember,setWorkspaceMember]=useState<string>();
const [agentWorkspace,setAgentWorkspace]=useState<{documentId:string;agentId:string} | null>(null);
    const [disposition,setDisposition]=useState<{memberId?:string}>();
    const [reason,setReason] = useState("");
    const [decision,setDecision] = useState("");
    const [memberId,setMemberId] = useState("");
    const [members,setMembers] = useState<Row[]>([]);
    const [memberSearch,setMemberSearch] = useState("");
    const [documentType,setDocumentType] = useState("IDENTITY_PROOF");
    const [file,setFile] = useState<File|null>(null);

    async function request(path:string,options:RequestInit={}) {
        const response = await fetch(BASE+path,{
            ...options,
            headers:{
                Authorization:`Bearer ${token}`,
                "Content-Type":"application/json",
                ...(options.headers || {})
            }
        });

        if (!response.ok) {
            const data = await response.json().catch(()=>({}));
            throw new Error(data.message || `Request failed (${response.status})`);
        }

        return response;
    }

    useEffect(()=>{
        let active=true;

        setLoading(true);
        setError("");

        const path = isKyc
            ? `/kyc?status=${filter}&page=${page}${scopedMember ? "&member="+encodeURIComponent(scopedMember) : ""}`
            : `/users?status=${filter}&page=${page}&q=${encodeURIComponent(query)}`;

        request(path)
            .then(r=>r.json())
            .then(data=>{
                if(active) {
                    setRows(data.rows);
                    setTotal(data.total);
                }
            })
            .catch(e=>{if(active)setError(e.message)})
            .finally(()=>{if(active)setLoading(false)});

        return ()=>{active=false};
    },[token,isKyc,filter,page,query,version,scopedMember]);


    useEffect(()=>{
        if(mode!=="upload")return;

        let active=true;

        request(`/users?status=ALL&q=${encodeURIComponent(memberSearch)}`)
            .then(r=>r.json())
            .then(data=>{if(active)setMembers(data.rows)})
            .catch(e=>{if(active)setError(e.message)});

        return ()=>{active=false};
    },[mode,memberSearch,token]);

    function close() {
        if(busy)return;
        setMode("");
        setSelected(null);
        setReason("");
        setFile(null);
    }

    function openCreate() {
        setForm({...blank});
        setSelected(null);
        setError("");
        setMode("create");
    }

    function openEdit(row:Row) {
        setSelected(row);
        setForm({
            ...blank,
            full_name:row.full_name || "",
            email:row.email || "",
            password:"",
            phone:row.phone || "",
            date_of_birth:row.date_of_birth || "",
            address:row.address || "",
            district:row.district || "",
            state:row.state || "",
            postal_code:row.postal_code || ""
        });
        setMode("edit");
    }

    function openUpload(row?:Row) {
        setMemberId(row?.id || "");
        setMemberSearch("");
        setDocumentType("IDENTITY_PROOF");
        setFile(null);
        setMode("upload");
    }

    function review(row:Row,value:string) {
        setSelected(row);
        setDecision(value);
        setReason("");
        setMode("review");
    }

    async function perform(work:()=>Promise<void>,success:string) {
        setBusy(true);
        setError("");
        setMessage("");

        try {
            await work();
            setMessage(success);
            setMode("");
            setSelected(null);
            setFile(null);
            setVersion(v=>v+1);
        } catch(e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    async function submit(e:React.FormEvent) {
        e.preventDefault();

        await perform(async()=>{
            if(mode==="create") {
                const response=await request("/users",{
                    method:"POST",
                    body:JSON.stringify(form)
                });
                const created=await response.json();
                setWorkspaceMember(created.id);
            }

            if(mode==="edit") {
                await request(`/users/${selected?.id}`,{
                    method:"PATCH",
                    body:JSON.stringify(form)
                });
            }

            if(mode==="review") {
                const path=`/kyc/${selected?.id}/review`;

                await request(path,{
                    method:"POST",
                    body:JSON.stringify({decision,reason})
                });
            }

            if(mode==="upload") {
                if(!file || !memberId) {
                    throw new Error("Select a member and document");
                }

                if(file.size>5242880) {
                    throw new Error("Maximum file size is 5 MB");
                }

                const response=await request(
                    `/kyc/upload/${memberId}?type=${documentType}&filename=${encodeURIComponent(file.name)}`,
                    {
                        method:"POST",
                        headers:{"Content-Type":"application/octet-stream"},
                        body:file
                    }
                );
                const saved=await response.json();
                if(!saved.id||saved.user_id!==memberId||saved.document_type!==documentType||saved.status!=="PENDING") {
                    throw new Error("The server did not confirm the selected document category and Member. Refresh before retrying.");
                }
            }
        },mode==="upload"?`Document uploaded as ${documentType.replaceAll("_"," ").toLowerCase()}.`:"Operation completed successfully");
    }

    async function download(row:Row) {
        try {
            const response=await request(`/kyc/${row.id}/download`);
            const blob=await response.blob();
            const url=URL.createObjectURL(blob);
            const a=document.createElement("a");
            const ext=row.mime_type==="application/pdf" ? "pdf" :
                row.mime_type==="image/png" ? "png" : "jpg";

            a.href=url;
            a.download=`kyc-${row.id}.${ext}`;
            a.click();

            setTimeout(()=>URL.revokeObjectURL(url),1000);
        } catch(e) {
            setError((e as Error).message);
        }
    }

    const fields=[
        ["full_name","Full name","text"],
        ["email","Email address","email"],
        ["password","Initial password","password"],
        ["phone","Phone number","tel"],
        ["date_of_birth","Date of birth","date"],
        ["address","Address","text"],
        ["district","District","text"],
        ["state","State","text"],
        ["postal_code","PIN code","text"]
    ] as const;

    return <section className="panel m05">
        <header className="panel-header">
            <div>
                <span className="eyebrow muted">PEOPLE OPERATIONS</span>
                <h2>{name}</h2>
                <p>Authorized member and document management</p>
            </div>

            <button className="primary" onClick={()=>
                isKyc ? openUpload() : openCreate()
            }>
                {isKyc ? <Upload size={17}/> : <Plus size={17}/>}
                {isKyc ? "Upload document" : "Register member"}
            </button>
        </header>

        {error && <div className="error" role="alert">{error}</div>}
        {message && <div className="m05-success" role="status">{message}</div>}

        <div className="m05-toolbar">
            {!isKyc && <div className="table-search">
                <Search size={17}/>
                <input
                    placeholder="Search name, email or membership..."
                    value={query}
                    onChange={e=>{
                        setQuery(e.target.value);
                        setPage(1);
                    }}
                />
            </div>}

            <select value={filter} onChange={e=>{
                setFilter(e.target.value);
                setPage(1);
            }}>
                {(isKyc
                    ? ["ALL","PENDING","APPROVED","REJECTED"]
                    : ["ALL","NOT_VERIFIED","UNVERIFIED","VERIFIED","REJECTED"]
                ).map(s=><option key={s} value={s}>{s==="NOT_VERIFIED"?"All unverified members":!isKyc&&s==="REJECTED"?"Rejected Members":s}</option>)}
            </select>

            <button className="secondary" onClick={()=>setVersion(v=>v+1)}>
                <RefreshCw size={16}/> Refresh
            </button>

            {!isKyc&&filter==="REJECTED"&&<button type="button" className="m05-delete-button" onClick={()=>setDisposition({})}>Manage rejected Members</button>}
            <span className="muted">{total} records</span>
        </div>

        <div className={isKyc?"table-scroll":"table-scroll m05-verification-table"}>
            <table>
                <thead><tr>
                    {!isKyc&&<th scope="col" className="m05-verification-column">Verification</th>}
                    <th>Member</th>
                    <th>Membership number</th>
                    <th>{isKyc?"Document":"Email"}</th>
                    <th>{isKyc?"File size":"Phone"}</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr></thead>

                <tbody>
                    {rows.map(row=><tr key={row.id}>
                        {!isKyc&&<td className="m05-verification-column">
                            <button type="button" className="m05-verification-button" onClick={()=>setWorkspaceMember(row.id)}>
                                {row.status==="VERIFIED"?"View Verification":"Verify Member"}
                            </button>
                            <button type="button" className="m05-delete-button" onClick={()=>setDisposition({memberId:row.id})}>Delete Member</button>
                        </td>}
                        <td><ProfileLink id={isKyc?row.user_id:row.id}>{row.full_name}</ProfileLink></td>
                        <td>{row.membership_number}</td>
                        <td>{isKyc?row.document_type:row.email}</td>
                        <td>{isKyc
                            ? (row.file_size == null ? "—" : `${Math.ceil(row.file_size/1024)} KB`)
                            : row.phone || "—"}</td>
                        <td><span className={`m05-status ${row.status.toLowerCase()}`}>
                            {row.status}
                        </span></td>

                        <td><div className="m05-actions">
                            {isKyc ? <>
                                {(row.role_code === "AGENT" || row.role_code === "SUB_AGENT") && row.document_type === "PHOTOGRAPH" ? (
                                    <button className={row.verification_status==="VERIFIED"?"secondary":"primary"} onClick={()=>setAgentWorkspace({documentId:row.id,agentId:row.user_id})}>Review Photograph</button>
                                ) : (
                                    <button className={row.verification_status==="VERIFIED"?"secondary":"primary"} onClick={()=>setWorkspaceMember(row.user_id)}>{row.verification_status==="VERIFIED"?"Review KYC":"Verify Member"}</button>
                                )}
                                <button className="secondary" onClick={()=>download(row)}>
                                    <Download size={14}/> Download
                                </button>

                                {row.status==="PENDING" && <>
                                    <button className="secondary" onClick={()=>review(row,"APPROVED")}>Approve</button>
                                    <button className="secondary" onClick={()=>review(row,"REJECTED")}>Reject</button>
                                </>}
                            </> : <>
                                <ProfileLink className="secondary" id={row.id}>View Profile</ProfileLink>
                                <button className="secondary" onClick={()=>openEdit(row)}>Edit</button>
                            </>}
                        </div></td>
                    </tr>)}
                </tbody>
            </table>

            {!rows.length && <div className="empty-state">
                {loading?"Loading records...":error?"Records unavailable":"No matching records"}
            </div>}
        </div>

        <div className="pagination">
            <span>Page {page} of {Math.max(1,Math.ceil(total/25))}</span>

            <div>
                <button className="secondary" disabled={page<=1}
                    onClick={()=>setPage(p=>p-1)}>
                    <ChevronLeft size={16}/> Previous
                </button>

                <button className="secondary" disabled={page*25>=total}
                    onClick={()=>setPage(p=>p+1)}>
                    Next <ChevronRight size={16}/>
                </button>
            </div>
        </div>

        {mode && <Overlay label="Member form" busy={busy} onClose={close}>
            <aside className="drawer m05-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="Member management"
                onClick={e=>e.stopPropagation()}>

                <header>
                    <div>
                        <span className="eyebrow muted">MEMBER WORKSPACE</span>
                        <h2>{
                            mode==="create"?"Register member":
                            mode==="edit"?"Edit member":
                            mode==="upload"?"Upload KYC document":
                            "Record review decision"
                        }</h2>
                    </div>

                    <button className="icon-button" onClick={close}
                        aria-label="Close form" disabled={busy}><X/></button>
                </header>

                {error && <div className="error" role="alert">{error}</div>}

                <form className="overlay-form" onSubmit={submit}>
                  <div className="overlay-form-body">
                    {(mode==="create"||mode==="edit") && <>
                        {fields.filter(([key])=>
                            mode!=="edit" || key!=="password"
                        ).map(([key,label,type])=>
                            <label key={key}>
                                {label}
                                <input
                                    type={type}
                                    value={form[key]}
                                    readOnly={mode==="edit"&&key==="email"}
                                    required={["full_name","email","password"].includes(key)}
                                    minLength={key==="password"?12:undefined}
                                    autoComplete={key==="password"?"new-password":"off"}
                                    onChange={e=>setForm(v=>({...v,[key]:e.target.value}))}
                                />
                            </label>
                        )}

                        {mode==="create"&&<label>Registering agent or sub-agent
                            <select value={form.registered_via_agent_id||""} onFocus={()=>{
                                void fetch(BASE.replace("master05","master0607")+"/agents",{headers:{Authorization:"Bearer "+token}})
                                    .then(async response=>{if(!response.ok)throw new Error("Agent directory unavailable");return response.json();})
                                    .then(data=>setRegistrationAgents(data.rows.filter((row:Row)=>row.active)))
                                    .catch(reason=>setError(reason.message));
                            }} onChange={event=>setForm({...form,registered_via_agent_id:event.target.value})}>
                                <option value="">No registering agent recorded</option>
                                {registrationAgents.map(agent=><option key={agent.id} value={agent.id}>{agent.full_name} ({agent.agent_number})</option>)}
                            </select>
                        </label>}
                        {mode==="create" && <p className="muted">
                            The member account remains inactive until verified.
                        </p>}
                    </>}

                    {mode==="upload" && <>
                        <label>Find member
                            <input value={memberSearch}
                                placeholder="Search member name or email"
                                onChange={e=>setMemberSearch(e.target.value)}/>
                        </label>

                        <label>Select member
                            <select required value={memberId}
                                onChange={e=>setMemberId(e.target.value)}>
                                <option value="">Choose member</option>

                                {memberId&&!members.some(m=>m.id===memberId)&&
                                    <option value={memberId}>Selected member</option>}

                                {members.map(m=>
                                    <option key={m.id} value={m.id}>
                                        {m.full_name} — {m.membership_number}
                                    </option>
                                )}
                            </select>
                        </label>

                        <label>Document category
                            <select value={documentType}
                                onChange={e=>setDocumentType(e.target.value)}>
                                <option>IDENTITY_PROOF</option>
                                <option>ADDRESS_PROOF</option>
                                <option>PHOTOGRAPH</option>
                                <option>OTHER</option>
                            </select>
                        </label>

                        <label>Document file
                            <input type="file"
                                accept=".pdf,.jpg,.jpeg,.png"
                                required
                                onChange={e=>setFile(e.target.files?.[0]||null)}/>
                        </label>

                        <p className="muted">PDF, JPEG or PNG. Maximum 5 MB.</p>
                    </>}

                    {mode==="review" && <>
                        <div className="m05-review">
                            <ShieldCheck size={24}/>
                            <strong>{decision}</strong>
                            <p>{selected?.full_name}</p>
                        </div>

                        <label>Reason for decision
                            <textarea required maxLength={500}
                                value={reason}
                                onChange={e=>setReason(e.target.value)}/>
                        </label>
                    </>}

                  </div>
                    <div className="m05-form-actions">
                        <button type="button" className="secondary"
                            onClick={close} disabled={busy}>Cancel</button>

                        <button className="primary" disabled={busy}>
                            {busy?"Processing...":"Confirm and save"}
                        </button>
                    </div>
                </form>
            </aside>
        </Overlay>}
        {disposition&&<MemberDisposition memberId={disposition.memberId} token={token} close={()=>setDisposition(undefined)} onChanged={()=>setVersion(v=>v+1)}/>}
        {workspaceMember&&<MemberVerificationWorkspace key={workspaceMember} memberId={workspaceMember} token={token}
            close={()=>setWorkspaceMember(undefined)} onChanged={()=>setVersion(v=>v+1)}/>}
{agentWorkspace&&<AgentPhotographReviewWorkspace documentId={agentWorkspace.documentId} agentId={agentWorkspace.agentId} token={token}
            close={()=>setAgentWorkspace(null)} onChanged={()=>setVersion(v=>v+1)}/>}
    </section>;
}
