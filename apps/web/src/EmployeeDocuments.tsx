import { useEffect, useState } from "react";
import { downloadEmployeeDocument } from "./employeeDownload";
import { employeeRequest } from "./api";
import { IdCard, FileText, File, Download, Printer, ShieldCheck, Eye, Image as ImageIcon, User, Building2, MapPin } from "lucide-react";
import "./EmployeeDashboard.css";

const views = {
  "employee-id-card": { title: "Employee ID Card", type: "id_card", format: "CR80" },
  "appointment-letter": { title: "Appointment Letter", type: "appointment_letter", format: "A4" },
} as const;
type Tab = keyof typeof views;
type EmployeeDocument = {
  id: string;
  title: string;
  document_type: string;
  document_reference: string;
  issued_at: string | null;
};

function formatIssued(issued_at: string | null) {
  return issued_at ? new Date(issued_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—";
}

function DocumentPreview({ documentId, fileName }: { documentId: string; fileName: string }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const token = localStorage.getItem("ghhf_employee_token") ?? "";
        const response = await fetch(
          (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/, "") +
            "/api/employee/documents/" + encodeURIComponent(documentId) + "/download",
          { headers: { Authorization: "Bearer " + token } }
        );
        if (!response.ok) throw new Error("Document preview unavailable.");
        const blob = await response.blob();
        if (active) setPreviewUrl(URL.createObjectURL(blob));
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load document preview.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [documentId]);

  if (error) return <div className="employee-doc-error">{error}</div>;
  if (loading) return <div className="employee-doc-loading">Loading document preview…</div>;
  if (!previewUrl) return null;

  return (
    <div className="employee-doc-preview">
      <embed src={previewUrl} type="application/pdf" width="100%" height="100%" />
    </div>
  );
}

function DocumentActions({ document, onDownload, onPrint }: { document: EmployeeDocument; onDownload: () => void; onPrint: () => void }) {
  return (
    <div className="employee-doc-actions">
      <button type="button" className="employee-doc-btn primary" onClick={onDownload}>
        <Download size={16} /> Download PDF
      </button>
      <button type="button" className="employee-doc-btn secondary" onClick={onPrint}>
        <Printer size={16} /> Print
      </button>
    </div>
  );
}

type CardIdentity={name:string;number:string;designation:string;joiningDate:string};
type CardStatus={state:"ready"|"eligible"|"incomplete"|"approval_pending"|"revoked";card:EmployeeDocument|null;identity:CardIdentity|null;missing:string[]};

function CR80IdCardVisual({document,identity}:{document:EmployeeDocument;identity:CardIdentity|null}){
  const ref=document.document_reference;
  const issued=formatIssued(document.issued_at);

  return (
    <div className="employee-cr80-pair">
      {/* Front */}
      <div className="employee-cr80-card employee-cr80-front">
        <div className="employee-cr80-accent" />
        <div className="employee-cr80-head">
          <div className="employee-cr80-logo">
            <Building2 size={24} />
          </div>
          <div className="employee-cr80-org">
            <strong className="employee-cr80-org-name">GITHANII HELPING HANDS FOUNDATION</strong>
            <span className="employee-cr80-org-tagline">Seva • Samman • Samriddhi</span>
          </div>
        </div>
        <div className="employee-cr80-body">
          <div className="employee-cr80-photo">
            <User size={34} />
          </div>
          <div className="employee-cr80-fields">
                        <div><label>Name</label><b className="employee-cr80-field-value">{identity?.name??document.title}</b></div>
            {identity&&<>
              <div><label>Employee ID</label><b className="employee-cr80-field-value">{identity.number}</b></div>
              <div><label>Designation</label><b className="employee-cr80-field-value">{identity.designation}</b></div>
              <div><label>Joining date</label><b className="employee-cr80-field-value">{identity.joiningDate}</b></div>
            </>}
            <div><label>Reference</label><b className="employee-cr80-field-value">{ref}</b></div>
            <div><label>Issued</label><b className="employee-cr80-field-value">{issued}</b></div>
            <div><label>Status</label><b className="employee-cr80-field-value employee-cr80-status-active">ACTIVE</b></div>
          </div>
        </div>
        <div className="employee-cr80-foot">
          <div className="employee-cr80-verify">
            <ShieldCheck size={12} />
            <span>{ref}</span>
          </div>
          <div className="employee-cr80-sign">
            <span className="employee-cr80-sign-line" />
            <small>Authorized Signatory</small>
          </div>
        </div>
      </div>

      {/* Back */}
      <div className="employee-cr80-card employee-cr80-back">
        <div className="employee-cr80-accent" />
        <div className="employee-cr80-back-title">GITHANII HELPING HANDS FOUNDATION</div>
        <div className="employee-cr80-back-body">
          <p><b>Usage:</b> Property of GHHF. Valid only while status is ACTIVE.</p>
          <p>If found, please return to the nearest GHHF office.</p>
          
          
        </div>
        <div className="employee-cr80-back-foot">
          <span>Ref: {ref}</span>
        </div>
      </div>
    </div>
  );
}

function IssuancePending({ type }: { type: string }) {
  const messages: Record<string, string> = {
    appointment_letter: "No Appointment Letter has been issued. ADMIN will issue your appointment letter upon confirmation of employment.",
  };
  return (
    <div className="employee-doc-pending">
      <div className="employee-doc-pending-icon">
        <ShieldCheck size={48} />
      </div>
      <h3>Issuance Pending</h3>
      <p>{messages[type] || "No documents of this type have been issued."}</p>
      <p className="employee-doc-pending-note">Contact ADMIN to request document issuance.</p>
    </div>
  );
}

export default function EmployeeDocuments({ activeTab = "employee-id-card" }: { activeTab?: Tab }) {
  const [documents, setDocuments] = useState<EmployeeDocument[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);
  const view = views[activeTab];
  const [cardStatus,setCardStatus]=useState<CardStatus|null>(null);
  const [retry,setRetry]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    setDocuments(null);
    setCardStatus(null);
    setPreviewDoc(null);
    setError("");
    setMessage("");
    async function load(){
      if(activeTab!=="employee-id-card"){
        return (await employeeRequest<{documents:EmployeeDocument[]}>("/employee/documents",{signal})).documents;
      }
      let status=await employeeRequest<CardStatus>("/employee/id-card/status",{signal});
      if(status.state==="eligible"){
        try{
          await employeeRequest("/employee/id-card/generate",{method:"POST",body:"{}",signal});
        }catch(failure){
          if(signal.aborted)throw failure;
          const updated=await employeeRequest<CardStatus>("/employee/id-card/status",{signal});
          if(updated.state==="eligible")throw failure;
        }
        status=await employeeRequest<CardStatus>("/employee/id-card/status",{signal});
        if(status.state==="eligible")throw new Error("Card issuance did not complete.");
      }
      if(!signal.aborted)setCardStatus(status);
      return status.card?[status.card]:[];
    }
    void load().then(result=>{if(!signal.aborted)setDocuments(result);},failure=>{
      if(!signal.aborted)setError(activeTab==="employee-id-card"
        ?"We could not generate or load your Employee ID Card. Please try again."
        :failure instanceof Error?failure.message:"Unable to load documents.");
    });
    return ()=>controller.abort();
  },[activeTab,retry]);

  const visible = documents?.filter((document) => document.document_type === view.type);

  const handleDownload = (document: EmployeeDocument) => {
    setMessage("");
    void downloadEmployeeDocument(document.id).catch((failure) => setMessage(failure.message));
  };

  const handlePreview = (document: EmployeeDocument) => {
    setPreviewDoc(document);
  };

  const handlePrint = () => {
    if (!previewDoc) return;
    const opened = window.open("about:blank", "_blank");
    if (!opened) { setMessage("Allow pop-ups to open the printable PDF."); return; }
    opened.opener = null;
    const token = localStorage.getItem("ghhf_employee_token") ?? "";
    void fetch((import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001").replace(/\/$/, "") +
      "/api/employee/documents/" + encodeURIComponent(previewDoc.id) + "/download",
      {headers:{Authorization:"Bearer "+token}})
      .then(async response=>{
        if(!response.ok) throw new Error("Printable PDF unavailable.");
        const url=URL.createObjectURL(await response.blob());
        opened.location.replace(url);
      }).catch(error=>{opened.close();setMessage(error.message);});
  };

  const handleClosePreview = () => {
    setPreviewDoc(null);
  };

  if (previewDoc) {
    return (
      <section className="employee-page employee-doc-preview-page">
        <header className="employee-page-header">
          <button type="button" className="employee-doc-back" onClick={handleClosePreview}>
            <Eye size={20} /> Back to documents
          </button>
          <h1>{previewDoc.title}</h1>{message&&<p role="alert">{message}</p>}
          <p>Official document preview · {previewDoc.document_reference}</p>
        </header>
        <div className="employee-doc-preview-container">
          <DocumentPreview documentId={previewDoc.id} fileName={previewDoc.title} />
        </div>
        <div className="employee-doc-preview-footer">
          <div className="employee-doc-preview-meta">
            <dl>
              <div><dt>Reference</dt><dd>{previewDoc.document_reference}</dd></div>
              <div><dt>Type</dt><dd>{view.title}</dd></div>
              <div><dt>Issued on</dt><dd>{formatIssued(previewDoc.issued_at)}</dd></div>
            </dl>
          </div>
          <DocumentActions document={previewDoc} onDownload={() => handleDownload(previewDoc)} onPrint={handlePrint} />
        </div>
      </section>
    );
  }

  return (
    <section className="employee-page">
      <header className="employee-page-header">
        <h1>{view.title}</h1>
        <p>Official documents issued for your employee account.</p>
      </header>
      <div className="employee-section">
        {message && <p role="alert">{message}</p>}
        {error ? (
          <div role="alert">{error} {activeTab==="employee-id-card"&&<button type="button" onClick={()=>setRetry(value=>value+1)}>Retry</button>}</div>
        ) : !visible ? (
          <p role="status">{activeTab==="employee-id-card"?"Generating your Employee ID Card…":"Loading documents…"}</p>
        ) : visible.length === 0 ? (
                    activeTab==="employee-id-card"?<div role="status" className="employee-doc-pending">
            {cardStatus?.state==="incomplete"?<>
              <h3>Profile information incomplete</h3>
              <ul>{cardStatus.missing.map(field=><li key={field}>{field}</li>)}</ul>
            </>:cardStatus?.state==="revoked"?<h3>ID card revoked — contact ADMIN</h3>:<h3>Employment approval pending</h3>}
          </div>:<IssuancePending type={view.type} />
        ) : (
          <>
            <h2 className="employee-doc-section-title">{view.title} ({view.format})</h2>
            <div className="employee-doc-grid">
              {visible.map((document) => (
                <article key={document.id} className="employee-doc-card">
                  {document.document_type === "id_card" ? (
                    <><p role="status">Employee ID Card ready.</p><CR80IdCardVisual document={document} identity={cardStatus?.identity??null}/></>
                  ) : null}
                  <div className="employee-doc-card-header">
                    <h3>{document.title}</h3>
                    <span className="employee-doc-format-badge">{view.format}</span>
                  </div>
                  <dl className="employee-doc-meta">
                    <div><dt>Reference</dt><dd>{document.document_reference}</dd></div>
                    <div><dt>Issued on</dt><dd>{formatIssued(document.issued_at)}</dd></div>
                  </dl>
                  <div className="employee-doc-card-actions">
                    <button type="button" className="employee-doc-btn primary" onClick={() => handlePreview(document)}>
                      <Eye size={16} /> Preview
                    </button>
                    <button type="button" className="employee-doc-btn secondary" onClick={() => handleDownload(document)}>
                      <Download size={16} /> Download
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export { IssuancePending, DocumentPreview };