import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./identityCards.css";

const origin = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/, "");
const roles = ["SUB_ADMIN","AGENT","SUB_AGENT","EMPLOYEE","MEMBER"];
const fields = ["logo","english","hindi","registration","address","phone","email","website"] as const;
const labels = ["Official logo data URL","English Foundation name","Hindi Foundation name","Registration number",
  "Registered office address","Official contact number","Official email","Official website"];

async function request(token: string, path: string, method = "GET", payload?: object) {
  const response = await fetch(`${origin}/api/identity-cards${path}`, {
    method, headers: {Authorization:`Bearer ${token}`, ...(payload ? {"Content-Type":"application/json"} : {})},
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Object.assign(new Error(error.message || "The identity card request failed. Please try again."),
      {privateCardDetails:error.privateCardDetails});
  }
  return response;
}

type Card = {state: string; cardId?: string; missing: string[]; version?: number; templateVersion?: number; issuedAt?: string; qrStatus?: "internal" | "public"};
const states: Record<string,string> = {
  ready:"Identity card ready", approval_pending:"Eligibility approval pending",
  incomplete:"Profile information incomplete", revoked:"Identity card revoked. Contact ADMIN.",
  upgrade_pending:"An approved template upgrade is pending.", eligible:"Eligible for automatic issuance"
};

function CardDocument({token,path,draft,draftSettings}: {token: string; path: string; draft?: boolean; draftSettings?: object}) {
  const [pdf,setPdf] = useState("");
  const [previewError,setPreviewError] = useState(false);
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const [error,setError] = useState("");
  useEffect(() => {
    let current = true;
    let url = "";
    setPdf("");
    setError("");
    request(token,path,draftSettings ? "POST" : "GET",draftSettings).then((r) => r.blob()).then((blob) => {
      if (current) {
        url = URL.createObjectURL(blob);
        setPdf(url);
      }
    }).catch((e: Error) => { if (current) setError(e.message); });
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  },[token,path,draftSettings]);
  useEffect(() => {
    if (!pdf) return;
    let current = true;
    let teardown: (() => Promise<void>) | undefined;
    setPreviewError(false);
    void (async () => {
      const {getDocument,GlobalWorkerOptions} = await import("pdfjs-dist");
      if (!current) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      const task = getDocument({url:pdf, isEvalSupported:false});
      teardown = () => task.destroy();
      const document = await task.promise;
      if (document.numPages !== 2) throw new Error("Unexpected card page count");
      for (const [index,reference] of [front,back].entries()) {
        const page = await document.getPage(index+1);
        const canvas = reference.current;
        if (!current || !canvas) return;
        const viewport = page.getViewport({scale:4});
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({canvas,viewport}).promise;
      }
    })().catch(() => { if (current) setPreviewError(true); });
    return () => { current = false; void teardown?.().catch(() => {}); };
  },[pdf]);
  if (error) return <p role="alert">{error}</p>;
  if (!pdf) return <p role="status">Loading card document…</p>;
  return <div className="identity-document">
    {!draft && <div className="identity-actions">
      <a className="secondary" href={pdf} download="identity-card.pdf">Download ID Card PDF</a>
      <a className="secondary" href={pdf} target="_blank" rel="noreferrer">Open PDF to print</a>
    </div>}
    {previewError && <p role="alert">{draft ? "Draft preview unavailable." : "Preview unavailable. Open the PDF to view or print both sides."}</p>}
    <div className="identity-previews">
      <section><h3>Front</h3><canvas ref={front} role="img" aria-label="Card front PDF"/></section>
      <section><h3>Back</h3><canvas ref={back} role="img" aria-label="Card back PDF"/></section>
    </div>
  </div>;
}

export function IdentityCardWorkspace({token}: {token: string}) {
  const [card,setCard] = useState<Card>();
  const [error,setError] = useState("");
  const [addressDetails,setAddressDetails] = useState<{residentialAddress?:string; foundationAddress?:string}>();
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setError("");
    setAddressDetails(undefined);
    setCard(undefined);
    request(token,"/me/ensure","POST").then((r) => r.json()).then((result) => {
      if (current) setCard(result);
    }).catch((e: Error & {privateCardDetails?:typeof addressDetails}) => {
      if (current) {
        setError(e.message);
        setAddressDetails(e.privateCardDetails);
      }
    });
    return () => { current = false; };
  },[token,attempt]);
  return <section className="identity-workspace">
    <h2>Identity Card</h2>
    {error ? <div role="alert"><p>{error}</p>{addressDetails && <dl>
      <dt>Cardholder address</dt><dd>{addressDetails.residentialAddress || "Not Provided"}</dd>
      <dt>Foundation registered office</dt><dd>{addressDetails.foundationAddress || "Not configured"}</dd>
    </dl>}<button onClick={() => setAttempt(attempt+1)}>Retry generation</button></div> :
      !card ? <p role="status">Preparing your Identity Card…</p> : <>
        <p role="status">{states[card.state]}</p>
        {!!card.missing?.length && <ul>{card.missing.map((field) => <li key={field}>{field}</li>)}</ul>}
        {card.state === "ready" && card.cardId && <>
          <p>Issued {card.issuedAt ? new Date(card.issuedAt).toLocaleDateString("en-IN") : "date unavailable"} · Version {card.version}</p>
          <p>{card.templateVersion ? `Branding version ${card.templateVersion}` : "Standard Foundation template"}</p>
          <p>{card.qrStatus === "public" ? "Public QR verification" : "Internal QR verification"}</p>
          <CardDocument token={token} path={`/pdf/${card.cardId}`}/>
        </>}
      </>}
  </section>;
}

type Settings = Partial<Record<(typeof fields)[number],string>> & {
  terms?: Record<string,string[]>; verificationBase?: string; publicEndpointVerified?: boolean;
};
type Row = Card & {id:string; full_name:string; number?:string; role_code:string; designation?:string; hasBirthDate:boolean; hasAddress:boolean};
type AdminData = {items:Row[]; total:number; settings:Settings; version:number|null; missingBranding:string[];
  overview: {role_code:string; eligible:number; issued:number; pending:number; revoked:number; incomplete:number}[]};
type History = {cards:{id:string; version:number; template_version?:number; status:string; issued_at:string}[];
  events:{action:string; metadata:{reason?:string}; created_at:string}[]};

export function IdentityCardManagement({token}: {token: string}) {
  const [data,setData] = useState<AdminData>();
  const [form,setForm] = useState<Settings>({});
  const [role,setRole] = useState("");
  const [status,setStatus] = useState("");
  const [search,setSearch] = useState(()=>new URLSearchParams(window.location.hash.split("?")[1]).get("name")??"");
  const [page,setPage] = useState(1);
  const [revision,refresh] = useState(0);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [preview,setPreview] = useState("");
  const [draftRole,setDraftRole] = useState("");
  const [draft,setDraft] = useState<{role:string; settings:Settings}>();
  const [history,setHistory] = useState<History>();
  const [selected,setSelected] = useState<{id:string; action:string}>();
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [verificationReference,setVerificationReference] = useState("");
  const [verificationResult,setVerificationResult] = useState("");
  const [correction,setCorrection] = useState<Row>();
  async function correctProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!correction) return;
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries([...fields].filter(([,value]) => String(value).trim()));
    setError("");
    try {
      await request(token,"/admin/"+correction.id+"/profile","PATCH",values);
      setCorrection(undefined);
      setNotice("Profile corrected.");
      refresh((value) => value+1);
    } catch (e) { setError((e as Error).message); }
  }
  async function verifyReference(event: FormEvent) {
    event.preventDefault();
    setVerificationResult("");
    try {
      const result = await (await request(token,"/admin/verify","POST",{reference:verificationReference})).json();
      setVerificationResult(`${result.valid ? "Valid current card" : "Invalid card"} · ${result.role} · ${result.status} · version ${result.version}`);
    } catch (e) { setVerificationResult((e as Error).message); }
  }
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      request(token,`/admin?${new URLSearchParams({role,status,search,page:String(page)})}`)
        .then((r) => r.json()).then((result) => { if (current) setData(result); })
        .catch((e: Error) => { if (current) setError(e.message); });
    },200);
    return () => { current = false; clearTimeout(timer); };
  },[token,role,status,search,page,revision]);
  useEffect(() => {
    if (data) setForm({...data.settings,publicEndpointVerified:!!data.settings.verificationBase});
  },[data?.version]);
  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const values = Object.fromEntries(fields.map((field) => [field,form[field] ?? ""]));
      const terms = Object.fromEntries(roles.map((key) => [key,form.terms?.[key] ?? []]));
      await request(token,"/admin/settings","PUT",{...form,...values,terms});
      setNotice("Branding saved.");
      refresh((value) => value+1);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function runAction(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await request(token,`/admin/${selected.id}/${selected.action}`,"POST",{reason});
      setSelected(undefined);
      setPreview("");
      setHistory(undefined);
      setReason("");
      setNotice("Card record updated.");
      refresh((value) => value+1);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function showHistory(id: string) {
    setError("");
    try { setHistory(await (await request(token,`/admin/${id}/history`)).json()); }
    catch (e) { setError((e as Error).message); }
  }
  return <section className="identity-workspace">
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!data ? <p>Loading identity card records…</p> : <>
      <h2>Identity Card Overview</h2>
      <form onSubmit={verifyReference} className="identity-actions">
        <label>Internal QR reference
          <input required value={verificationReference} autoComplete="off" maxLength={51}
            onChange={(event) => setVerificationReference(event.target.value)}/>
        </label>
        <button>Verify card</button>
        {verificationResult && <p role="status">{verificationResult}</p>}
      </form>
      <div className="identity-scroll"><table><thead><tr>{["Role","Eligible","Issued","Pending eligibility","Revoked","Incomplete"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.overview.map((row) => <tr key={row.role_code}><th>{row.role_code.replaceAll("_"," ")}</th>
          <td>{row.eligible}</td><td>{row.issued}</td><td>{row.pending}</td><td>{row.revoked}</td><td>{row.incomplete}</td></tr>)}</tbody>
        <tfoot><tr><th>Total</th>{(["eligible","issued","pending","revoked","incomplete"] as const).map((key) =>
          <td key={key}>{data.overview.reduce((sum,row) => sum+row[key],0)}</td>)}</tr></tfoot>
      </table></div>
      <h2>All Identity Cards</h2>
      <div className="identity-actions">
        <label>Search <input value={search} onChange={(event) => {setSearch(event.target.value);setPage(1);}} placeholder="Name or ID"/></label>
        <label>Role <select value={role} onChange={(event) => {setRole(event.target.value);setPage(1);}}>
          <option value="">All roles</option>{roles.map((key) => <option key={key}>{key}</option>)}</select></label>
        <label>Status <select value={status} onChange={(event) => {setStatus(event.target.value);setPage(1);}}>
          <option value="">All statuses</option><option value="ready">Issued</option><option value="pending">Pending</option><option value="revoked">Revoked</option>
        </select></label>
      </div>
      <div className="identity-scroll"><table>
        <thead><tr>{["Name","ID","Role","Designation","Status","Issued","Version","Actions"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.items.map((row) => <tr key={row.id}><td>{row.full_name}</td><td>{row.number}</td>
          <td>{row.role_code}</td><td>{row.designation}</td><td>{states[row.state]}</td>
          <td>{row.issuedAt && new Date(row.issuedAt).toLocaleDateString("en-IN")}</td>
          <td>{row.version && <>{row.version} ({row.templateVersion ? `template ${row.templateVersion}` : "legacy"})</>}</td>
          <td><div className="identity-actions">
            {row.cardId && <button onClick={() => setPreview(row.cardId!)}>View PDF</button>}
            <button onClick={() => void showHistory(row.id)}>History</button>
            <button onClick={() => setCorrection(row)}>Correct card profile</button>
            {(!row.hasBirthDate || !row.hasAddress) && <small>{[!row.hasBirthDate && "Date of birth missing",!row.hasAddress && "Address missing"].filter(Boolean).join(" ? ")}</small>}
            {(row.state === "ready" ? ["regenerate","revoke"] : row.state === "revoked" ? ["reissue"] : []).map((action) =>
              <button key={action} onClick={() => {setSelected({id:row.id,action});setReason("");}}>{action}</button>)}
          </div></td></tr>)}</tbody>
      </table></div>
      <div className="identity-actions"><button disabled={page<=1} onClick={() => setPage(page-1)}>Previous</button>
        <span>Page {page} · {data.total} records</span><button disabled={page*25>=data.total} onClick={() => setPage(page+1)}>Next</button></div>
      {correction && <form key={correction.id} onSubmit={correctProfile} className="identity-settings">
        <h3>Correct card profile for {correction.full_name}</h3>
        <label>Date of birth<input type="date" name="dateOfBirth"/></label>
        <label>Residential address<textarea name="residentialAddress" maxLength={500}/></label>
        <label>Audit reason<input name="reason" required minLength={5} maxLength={500}/></label>
        <button>Save profile correction</button><button type="button" onClick={() => setCorrection(undefined)}>Cancel</button>
      </form>}
      {selected && <form onSubmit={runAction}><label>Audit reason for {selected.action}
        <input required minLength={5} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)}/></label>
        <button disabled={busy}>Confirm</button><button type="button" onClick={() => setSelected(undefined)}>Cancel</button>
      </form>}
      {history && <section><h3>Card version and audit history</h3>
        <button onClick={() => setHistory(undefined)}>Close history</button>
        <ul>{history.cards.map((card) => <li key={card.id}>Version {card.version} · {card.status} ({card.template_version ? `template ${card.template_version}` : "legacy"}){" "}
          <button onClick={() => setPreview(card.id)}>View historical PDF</button></li>)}</ul>
        <ul>{history.events.map((event,index) => <li key={index}>{new Date(event.created_at).toLocaleString("en-IN")} · {event.action} · {event.metadata.reason}</li>)}</ul>
      </section>}
      {preview && <section><button onClick={() => setPreview("")}>Close PDF</button><CardDocument token={token} path={`/pdf/${preview}`}/></section>}
      <details><summary>Identity Card Settings {data.version && `· Version ${data.version}`}</summary>
        <p>{data.missingBranding.length ? `Optional branding to configure ${data.missingBranding.join(", ")}.` : "Branding fields are configured."}</p>
        {!data.settings.verificationBase && <p>Public QR verification awaits a verified HTTPS endpoint.</p>}
        <label>Draft template preview <select value={draftRole} onChange={(event) => setDraftRole(event.target.value)}>
          <option value="">Select a role</option>{roles.map((key) => <option key={key}>{key}</option>)}
        </select></label>
        <button type="button" disabled={!draftRole} onClick={() => setDraft({role:draftRole,settings:form})}>Preview draft</button>
        {draft && <CardDocument token={token} path={`/admin/preview/${draft.role}`} draft draftSettings={draft.settings}/>}
        <form onSubmit={saveSettings} className="identity-settings">
          {fields.map((key,index) => <label key={key}>{labels[index]}
            <input value={form[key] ?? ""} onChange={(event) => setForm({...form,[key]:event.target.value})}/></label>)}
          <label>HTTPS verification endpoint<input type="url" value={form.verificationBase ?? ""}
            onChange={(event) => setForm({...form,verificationBase:event.target.value,publicEndpointVerified:false})}/></label>
          <label><input type="checkbox" checked={!!form.publicEndpointVerified}
            onChange={(event) => setForm({...form,publicEndpointVerified:event.target.checked})}/> The public endpoint is verified</label>
          {roles.map((key) => <label key={key}>{key} approved terms, one per line<textarea
            value={form.terms?.[key]?.join("\n") ?? ""}
            onChange={(event) => setForm({...form,terms:{...form.terms,[key]:event.target.value.split("\n")}})}/></label>)}
          <button disabled={busy}>Save optional branding</button>
        </form>
      </details>
    </>}
  </section>;
}
