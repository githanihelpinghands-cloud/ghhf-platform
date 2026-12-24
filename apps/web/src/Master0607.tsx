import {Overlay} from "./Overlay";
import {ProfileLink,ProfileThumbnail} from "./AdminProfile";
import {Link} from "react-router-dom";
import React,{useEffect,useState} from "react";
import {
    Plus,Search,RefreshCw,X,ShieldCheck,
    Users,MapPin,Layers,History,Briefcase
} from "lucide-react";

const BASE=(import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api/admin/master0607";

type Row=Record<string,any>;
type Field={
    key:string;
    label:string;
    type?:string;
    required?:boolean;
    options?:{value:string;label:string}[];
    createOnly?:boolean;
    editOnly?:boolean;
};

const configs:Record<string,{endpoint:string;columns:string[];editable:boolean}>={
    "Agent Management":{
        endpoint:"agents",
        columns:["photo_available","agent_number","full_name","role_code","area_name","level_name","active"],
        editable:true
    },
    "Agent Level":{
        endpoint:"levels",
        columns:["code","name","rank","assigned_agents","active"],
        editable:true
    },
    "Area Management":{
        endpoint:"areas",
        columns:["code","name","area_type","parent_name","active"],
        editable:true
    },
    "Employee Management":{
        endpoint:"employees",
        columns:["employee_number","full_name","designation","department","active"],
        editable:true
    },
    "Employee List":{
        endpoint:"employees",
        columns:["employee_number","full_name","email","designation","phone","active"],
        editable:true
    },
    "Employee Designations":{
        endpoint:"designations",
        columns:["name","assigned_employees","active"],
        editable:true
    },
    "Employee Report":{
        endpoint:"employee-report",
        columns:["designation","total","active","inactive"],
        editable:false
    },
    "Permission History":{
        endpoint:"permission-history",
        columns:["full_name","permission_code","action","changed_by","reason","created_at"],
        editable:false
    }
};

function AgentProfileLink({id,children,className}:{id?:string|null;children:React.ReactNode;className?:string}){
  return id?<Link className={className} to={"/admin/agent-profile/"+encodeURIComponent(id)}>{children||id}</Link>:<>{children||"Unavailable"}</>;
}

function label(key:string) {
    return key.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
}

function display(value:any) {
    if(value===true)return "Active";
    if(value===false)return "Inactive";
    if(value==null||value==="")return "—";
    return String(value);
}

export default function Master0607({
    name,token
}:{name:string;token:string}) {
    const permissionPage=name==="Permission Management";

    const [history,setHistory]=useState(false);

    const config=history&&name==="Agent Level"
        ? {
            endpoint:"level-history",
            columns:["full_name","previous_level","new_level","changed_by","reason","created_at"],
            editable:false
        }
        : configs[name];

    const endpoint=permissionPage?"permission-users":config?.endpoint;

    const [rows,setRows]=useState<Row[]>([]);
    const [refs,setRefs]=useState<Record<string,Row[]>>({});
    const [catalog,setCatalog]=useState<Row[]>([]);
    const [grants,setGrants]=useState<string[]>([]);
    const [target,setTarget]=useState(()=>permissionPage?new URLSearchParams(window.location.hash.split("?")[1]).get("user")??"":"");
    const [permissionQuery,setPermissionQuery]=useState(()=>permissionPage?new URLSearchParams(window.location.hash.split("?")[1]).get("user")??"":"");
    const [permissionSearchEnabled,setPermissionSearchEnabled]=useState(false);
    const [permissionReason,setPermissionReason]=useState("");
    const [query,setQuery]=useState("");
    const [page,setPage]=useState(1);
    const [version,setVersion]=useState(0);
    const [loading,setLoading]=useState(true);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState("");
    const [message,setMessage]=useState("");
    const [drawer,setDrawer]=useState(false);
    const [editing,setEditing]=useState<Row|null>(null);
    const [form,setForm]=useState<Row>({});
    const [photoFile,setPhotoFile]=useState<File|null>(null);
    const [photoPreview,setPhotoPreview]=useState<string>("");

    async function request(path:string,options:RequestInit={}) {
        const response=await fetch(BASE+path,{
            ...options,
            headers:{
                Authorization:`Bearer ${token}`,
                "Content-Type":"application/json",
                ...(options.headers||{})
            }
        });

        const data=await response.json().catch(()=>({}));

        if(!response.ok) {
            throw new Error(data.message||`Request failed (${response.status})`);
        }

        return data;
    }

    useEffect(()=>{
        let alive=true;

        setLoading(true);
        setError("");

        const params=permissionPage&&permissionQuery.trim()
            ? "?"+new URLSearchParams({q:permissionQuery.trim()}).toString()
            : "";
        const timer=window.setTimeout(()=>{
            request("/"+endpoint+params)
                .then(data=>{
                    if(!alive)return;
                    setRows(data.rows||[]);
                    if(permissionPage)setPermissionSearchEnabled(data.searchEnabled===true);
                })
                .catch(e=>{if(alive){setRows([]);setError(e.message);}})
                .finally(()=>{if(alive)setLoading(false)});
        },params?200:0);

        return ()=>{alive=false;window.clearTimeout(timer);};
    },[endpoint,version,token,permissionPage,permissionQuery]);

    useEffect(()=>{
        let alive=true;

        const keys=["areas","levels","agents","designations"];

        Promise.all(keys.map(async key=>{
            const result=await request("/"+key);
            return [key,result.rows||[]] as const;
        })).then(values=>{
            if(alive)setRefs(Object.fromEntries(values));
        }).catch(e=>{
            if(alive)setError(e.message);
        });

        if(permissionPage) {
            request("/permission-catalog")
                .then(data=>{if(alive)setCatalog(data.rows||[])})
                .catch(e=>{if(alive)setError(e.message)});
        }

        return ()=>{alive=false};
    },[version,token,permissionPage]);

    useEffect(()=>{
        let alive=true;
        setGrants([]);

        if(target) {
            request("/permissions/"+target)
                .then(data=>{
                    if(alive)setGrants(
                        data.rows.map((r:Row)=>r.permission_code)
                    );
                })
                .catch(e=>{if(alive)setError(e.message)});
        }

        return ()=>{alive=false};
    },[target,version,token]);

    function options(key:string,nameKey="name") {
        return (refs[key]||[])
            .filter(r=>r.active)
            .map(r=>({value:r.id,label:r[nameKey]}));
    }

    const accountFields:Field[]=[
        {key:"full_name",label:"Full name",required:true},
        {key:"email",label:"Email",type:"email",required:true,createOnly:true},
        {key:"password",label:"Initial password",type:"password",required:true,createOnly:true},
        {key:"phone",label:"Phone",type:"tel"},
        {key:"date_of_birth",label:"Date of birth",type:"date",required:true,createOnly:true},
        {key:"address",label:"Address",type:"textarea"}
    ];

    const fields:Field[]=
        endpoint==="agents"?[
            ...accountFields,
            {key:"role_code",label:"Agent role",required:true,createOnly:true,
                options:[
                    {value:"AGENT",label:"Agent"},
                    {value:"SUB_AGENT",label:"Sub-agent"}
                ]},
            {key:"area_id",label:"Area",options:options("areas")},
            {key:"level_id",label:"Agent level",options:options("levels")},
            {key:"parent_agent_id",label:"Parent agent",
                options:(refs.agents||[])
                    .filter(r=>r.active&&r.role_code==="AGENT"&&r.id!==editing?.id)
                    .map(r=>({value:r.id,label:r.full_name}))}
        ]:endpoint==="employees"?[
            ...accountFields,
            {key:"designation_id",label:"Designation",required:true,
                options:options("designations")},
            {key:"department",label:"Department"},
            {key:"joining_date",label:"Joining date",type:"date"}
        ]:endpoint==="areas"?[
            {key:"code",label:"Area code",required:true,createOnly:true},
            {key:"name",label:"Area name",required:true},
            {key:"area_type",label:"Area type",required:true,createOnly:true,
                options:["STATE","DISTRICT","BLOCK","CITY","VILLAGE","OTHER"]
                    .map(v=>({value:v,label:label(v.toLowerCase())}))},
            {key:"parent_id",label:"Parent area",
                options:options("areas").filter(r=>r.value!==editing?.id)}
        ]:endpoint==="levels"?[
            {key:"code",label:"Level code",required:true,createOnly:true},
            {key:"name",label:"Level name",required:true},
            {key:"rank",label:"Level rank",type:"number",required:true}
        ]:[
            {key:"name",label:"Designation name",required:true}
        ];

    if(editing) {
        fields.push(
            {key:"active",label:"Account or record status",type:"checkbox",editOnly:true},
            {key:"reason",label:"Reason for change",type:"textarea",required:true,editOnly:true}
        );
    }

    function open(row:Row|null=null) {
        setEditing(row);
        setForm(row?{...row,reason:""}:{
            role_code:"AGENT",
            area_type:"DISTRICT",
            rank:1,
            active:false
        });
        setPhotoFile(null);
        setPhotoPreview("");
        setError("");
        setDrawer(true);
    }

    async function save(e:React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");

        try {
            const payload:Row={};

            for(const f of fields) {
                if(editing&&f.createOnly)continue;
                if(!editing&&f.editOnly)continue;

                payload[f.key]=f.type==="checkbox"
                    ? Boolean(form[f.key])
                    : form[f.key]??"";
            }

            if(endpoint==="agents"&&!editing&&form.photograph_base64) {
                payload.photograph_base64=form.photograph_base64;
                payload.photograph_mime_type=form.photograph_mime_type;
                payload.photograph_filename=form.photograph_filename;
            }

            await request(
                "/"+endpoint+(editing?"/"+editing.id:""),
                {
                    method:editing?"PATCH":"POST",
                    body:JSON.stringify(payload)
                }
            );

            setDrawer(false);
            setForm({});
            setEditing(null);
            setMessage("Record saved successfully");
            setVersion(v=>v+1);
        } catch(e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    async function changePermission(permission:string,action:string) {
        if(!target||!permissionReason.trim()) {
            setError("Select a user and enter a reason");
            return;
        }

        setBusy(true);
        setError("");

        try {
            const result=await request("/permissions/"+target,{
                method:"POST",
                body:JSON.stringify({
                    permission_code:permission,
                    action,
                    reason:permissionReason
                })
            });

            setMessage(result.message);
            setPermissionReason("");
            setVersion(v=>v+1);
        } catch(e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }

    const filtered=rows.filter(row=>
        Object.values(row).some(value=>
            String(value??"").toLowerCase().includes(query.toLowerCase())
        )
    );

    const visible=filtered.slice((page-1)*20,page*20);

    const Icon=permissionPage?ShieldCheck:
        endpoint==="areas"?MapPin:
        endpoint==="levels"?Layers:
        endpoint==="employees"?Briefcase:Users;

    return <section className="panel m67">
        <header className="panel-header">
            <div>
                <span className="eyebrow muted">ORGANIZATIONAL OPERATIONS</span>
                <h2><Icon size={22}/> {name}</h2>
                <p>Foundation administration and operational controls</p>
            </div>

            <div className="m67-actions">
                {name==="Agent Level"&&
                    <button className="secondary" onClick={()=>{
                        setHistory(v=>!v);
                        setPage(1);
                    }}>
                        <History size={16}/>
                        {history?"Agent levels":"Assignment history"}
                    </button>}

                {!permissionPage&&config?.editable&&
                    <button className="primary" onClick={()=>open()}>
                        <Plus size={16}/> Create record
                    </button>}
            </div>
        </header>

        {error&&<div className="error" role="alert">{error}</div>}
        {message&&<div className="m05-success" role="status">{message}</div>}

        {permissionPage?<div className="m67-permissions">
            <div className="m67-card">
                <h3>Individual access control</h3>

                {permissionSearchEnabled&&<label>Find employee or sub-admin
                    <input type="search" maxLength={200} value={permissionQuery}
                        placeholder="Name, email or user ID"
                        onChange={e=>{
                            setTarget("");
                            setPermissionQuery(e.target.value);
                        }}/>
                </label>}

                <label>Employee or Sub-admin
                    <select value={target} disabled={loading} onChange={e=>setTarget(e.target.value)}>
                        <option value="">{loading?"Loading users…":rows.length?"Select authorized user":"No matching users"}</option>
                        {rows.map(r=>
                            <option key={r.id} value={r.id}>
                                {r.full_name} — {r.role_code}
                            </option>
                        )}
                    </select>
                </label>

                <label>Reason for permission change
                    <textarea value={permissionReason}
                        maxLength={500}
                        onChange={e=>setPermissionReason(e.target.value)}/>
                </label>

                <p className="muted">
                    Designations do not grant access automatically.
                    Financial and administrative write permissions are not enabled here.
                </p>
            </div>

            <div className="m67-card">
                <h3>Qualified directory permissions</h3>

                {catalog.map(p=>{
                    const granted=grants.includes(p.code);

                    return <div className="m67-permission-row" key={p.code}>
                        <div>
                            <strong>{p.description}</strong>
                            <small>{p.code}</small>
                        </div>

                        <button
                            className={granted?"secondary":"primary"}
                            disabled={busy||!target}
                            onClick={()=>changePermission(
                                p.code,granted?"REVOKE":"GRANT"
                            )}>
                            {granted?"Revoke":"Grant"}
                        </button>
                    </div>;
                })}
            </div>
        </div>:<>
            <div className="m67-summary">
                <div className="m67-card">
                    <span className="muted">Loaded records</span>
                    <strong>{rows.length}</strong>
                </div>

                <div className="m67-card">
                    <span className="muted">Matching records</span>
                    <strong>{filtered.length}</strong>
                </div>

                {rows.some(r=>typeof r.active==="boolean")&&
                    <div className="m67-card">
                        <span className="muted">Active records</span>
                        <strong>{rows.filter(r=>r.active===true).length}</strong>
                    </div>}
            </div>

            <div className="m05-toolbar">
                <div className="table-search">
                    <Search size={16}/>
                    <input placeholder="Search records..."
                        value={query}
                        onChange={e=>{
                            setQuery(e.target.value);
                            setPage(1);
                        }}/>
                </div>

                <button className="secondary" onClick={()=>setVersion(v=>v+1)}>
                    <RefreshCw size={16}/> Refresh
                </button>
            </div>

            <div className="table-scroll">
                <table>
                    <thead><tr>
                        {config?.columns.map(c=><th key={c}>{c==="photo_available"?"Photograph":label(c)}</th>)}
                        {(config?.editable||config?.endpoint==="employees")&&<th>Actions</th>}
                    </tr></thead>

                    <tbody>
                        {visible.map((row,i)=>
                            <tr key={row.id||i}>
                                {config?.columns.map(c=>
                                    <td key={c}>
                                        {c==="photo_available"?<ProfileThumbnail id={row.id} token={token} name={row.full_name} available={row.photo_available}/>:
                                          (endpoint==="agents"||endpoint==="employees")&&["full_name","agent_number","employee_number"].includes(c)?
                                          (endpoint==="agents"?<AgentProfileLink id={row.id}>{row[c]}</AgentProfileLink>:<ProfileLink id={row.id}>{row[c]}</ProfileLink>):typeof row[c]==="boolean"?
                                            <span className={
                                                "m05-status "+(row[c]?"verified":"rejected")
                                            }>{display(row[c])}</span>
                                            :display(row[c])}
                                    </td>
                                )}

                                {(config?.editable||endpoint==="employees")&&<td><div className="profile-row-actions">
                                    {(endpoint==="agents")&&<AgentProfileLink id={row.id} className="secondary">View Profile</AgentProfileLink>}
                                    {(endpoint==="employees")&&<ProfileLink id={row.id} className="secondary">View Profile</ProfileLink>}
                                    {config?.editable&&<button className="secondary" onClick={()=>open(row)}>
                                        Manage
                                    </button>}
                                </div></td>}
                            </tr>
                        )}
                    </tbody>
                </table>

                {!visible.length&&<div className="empty-state">
                    {loading?"Loading records...":error?"Records unavailable":"No matching records"}
                </div>}
            </div>

            <div className="pagination">
                <span>Page {page} of {Math.max(1,Math.ceil(filtered.length/20))}</span>

                <div className="m67-actions">
                    <button className="secondary" disabled={page<=1}
                        onClick={()=>setPage(p=>p-1)}>Previous</button>
                    <button className="secondary" disabled={page*20>=filtered.length}
                        onClick={()=>setPage(p=>p+1)}>Next</button>
                </div>
            </div>
        </>}

        {drawer&&<Overlay label={editing?"Manage record":"Create record"} busy={busy} onClose={()=>setDrawer(false)}>

            <aside className="drawer m05-drawer m67-drawer"
                role="dialog" aria-modal="true"
                aria-label={editing?"Edit record":"Create record"}
                onClick={e=>e.stopPropagation()}>

                <header>
                    <div>
                        <span className="eyebrow muted">{name}</span>
                        <h2>{editing?"Manage record":"Create record"}</h2>
                    </div>

                    <button className="icon-button"
                        disabled={busy}
                        aria-label="Close"
                        onClick={()=>setDrawer(false)}><X/></button>
                </header>

                {error&&<div className="error">{error}</div>}

                <form className="overlay-form" onSubmit={save}>
                  <div className="overlay-form-body">
                    {fields.filter(f=>
                        !(editing&&f.createOnly)&&!(!editing&&f.editOnly)
                    ).map(f=><label key={f.key}>
                        {f.label}

                        {f.options?<select
                            required={f.required}
                            value={form[f.key]??""}
                            onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}>
                            <option value="">Select {f.label.toLowerCase()}</option>

                            {form[f.key]&&!f.options.some(o=>o.value===form[f.key])&&
                                <option value={form[f.key]}>Current selection</option>}

                            {f.options.map(o=>
                                <option key={o.value} value={o.value}>{o.label}</option>
                            )}
                        </select>:f.type==="textarea"?<textarea
                            required={f.required}
                            maxLength={500}
                            value={form[f.key]??""}
                            onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}
                        />:f.type==="checkbox"?<input
                            type="checkbox"
                            checked={Boolean(form[f.key])}
                            onChange={e=>setForm(v=>({...v,[f.key]:e.target.checked}))}
                        />:<input
                            required={f.required}
                            type={f.type||"text"}
                            min={f.type==="number"?1:undefined}
                            max={f.type==="number"?9999:undefined}
                            minLength={f.type==="password"?12:undefined}
                            autoComplete={f.type==="password"?"new-password":"off"}
                            value={form[f.key]??""}
                            onChange={e=>setForm(v=>({...v,[f.key]:e.target.value}))}
                        />}
                    </label>)}

                    {!editing&&endpoint==="agents"&&<label key="photograph">
                        Photograph (optional)
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={event=>{
                                const file=event.target.files?.[0]||null;
                                setPhotoFile(file);
                                if(file) {
                                    if(file.size>5242880){setError("Maximum file size is 5 MB.");event.target.value="";setPhotoFile(null);setPhotoPreview("");return;}
                                    const url=URL.createObjectURL(file);
                                    setPhotoPreview(url);
                                    const reader=new FileReader();
                                    reader.onload=()=>{
                                        const result=reader.result as string;
                                        const base64=result.split(",")[1]||"";
                                        setForm(v=>({...v,photograph_base64:base64,photograph_mime_type:file.type,photograph_filename:file.name}));
                                    };
                                    reader.readAsDataURL(file);
                                    setError("");
                                } else {
                                    setPhotoFile(null);
                                    setPhotoPreview("");
                                    setForm(v=>{
                                        const {photograph_base64,photograph_mime_type,photograph_filename,...rest}=v;
                                        return rest;
                                    });
                                }
                            }}
                        />
                        {photoPreview&&<img src={photoPreview} alt="Photograph preview" style={{maxWidth:"200px",maxHeight:"200px",marginTop:"8px",display:"block"}}/>}
                        {photoFile&&<span className="muted">{photoFile.name} ({(photoFile.size/1024).toFixed(1)} KB)</span>}
                    </label>}

                    {!editing&&["agents","employees"].includes(endpoint)&&
                        <p className="muted">
                            New accounts remain inactive until an administrator activates them.
                        </p>}

                  </div>
                    <div className="m05-form-actions">
                        <button type="button" className="secondary"
                            disabled={busy} onClick={()=>setDrawer(false)}>Cancel</button>

                        <button className="primary" disabled={busy}>
                            {busy?"Saving...":"Save record"}
                        </button>
                    </div>
                </form>
            </aside>
        </Overlay>}
    </section>;
}
