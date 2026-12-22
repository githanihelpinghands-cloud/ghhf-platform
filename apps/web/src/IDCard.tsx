import React, { useEffect, useRef, useState } from "react";
import { Printer, Download, RefreshCw, ShieldCheck, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import { printDocument } from "./documentPrint";
import { downloadIdCardPdf, IdCardPdfData } from "./pdfCard";

interface IDCardProps {
  request: any;
  token: string;
  onRefresh: () => void;
  user: any;
}

const FOUNDATION_NAME = "GITHANII HELPING HANDS FOUNDATION";
const TAGLINE = "Seva • Samman • Samriddhi";

function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id="ghhfLogo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#059669" /><stop offset="1" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#ghhfLogo)" />
      <path d="M32 14c-6 8-14 10-14 20a14 14 0 0028 0c0-10-8-12-14-20z" fill="#fff" opacity=".95" />
      <path d="M22 34h20M32 26v18" stroke="#059669" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function IDCard({ request, onRefresh, user }: IDCardProps) {
  const [idCard, setIdCard] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scale, setScale] = useState(1);
  const [fs, setFs] = useState(false);
  const [printMode, setPrintMode] = useState<"actual" | "enlarged">("actual");
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    request("/api/agent/documents/id-card")
      .then((r: any) => { if (active) setIdCard(r); })
      .catch((e: any) => { if (active) setError(e.message || "Failed to load ID Card"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);

  const ph = idCard?.placeholders || {};
  const isDraft = idCard?.isDraft !== false;
  const accountStatus = ph.ACCOUNT_STATUS || "ACTIVE";
  const regId = ph.AGENT_NUMBER || "—";
  const name = ph.AGENT_NAME || user?.full_name || "—";
  const designation = ph.AGENT_LEVEL || "Agent";
  const area = ph.AREA_NAME || "Not Assigned";
  const issueDate = ph.ISSUE_DATE || (ph.JOINING_DATE || "—");
  const validity = ph.VALID_TO || "—";
  const refNo = `GHHF/ID/${regId}`;

  const pdfData: IdCardPdfData = {
    name, regId, designation, area, issueDate, validity,
    status: isDraft ? "DRAFT" : accountStatus,
    isDraft, foundationName: FOUNDATION_NAME, tagline: TAGLINE,
    refNo, office: "Not configured", contact: "Not configured",
  };

  const buildPrintHtml = () => {
    const pair = document.querySelector(".idcard-pair");
    if (!pair) return "";
    const clone = pair.cloneNode(true) as HTMLElement;
    clone.style.transform = "none";
    return clone.outerHTML;
  };
  const cardW = printMode === "actual" ? "85.6mm" : "130mm";
  const cardH = printMode === "actual" ? "53.98mm" : "81.98mm";
  const printCss = `
    .idcard-pair{display:flex;gap:10mm;justify-content:center;}
    .idcard-cr80{width:${cardW};height:${cardH};border-radius:10px;overflow:hidden;font-family:Arial,sans-serif;color:#075e55;position:relative;box-shadow:none;print-color-adjust:exact;-webkit-print-color-adjust:exact;}
    .idcard-accent{position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,#059669,#0284C7);}
    .idcard-head{display:flex;align-items:center;gap:8px;padding:8px 10px 4px;}
    .idcard-org strong{font-size:9.5px;color:#075e55;}
    .idcard-org span{font-size:6.5px;color:#0284c7;}
    .idcard-body{display:flex;gap:8px;padding:2px 10px;}
    .idcard-photo{width:46px;height:56px;border-radius:6px;background:linear-gradient(135deg,#059669,#0284C7);display:flex;align-items:center;justify-content:center;}
    .idcard-initials{color:#fff;font-size:24px;font-weight:800;}
    .idcard-fields label{font-size:5.5px;color:#0284c7;}
    .idcard-fields b{font-size:7.5px;color:#075e55;}
    .idcard-foot{position:absolute;left:10px;right:10px;bottom:6px;display:flex;justify-content:space-between;font-size:6px;}
    .idcard-watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900;color:rgba(2,132,199,.12);transform:rotate(-18deg);}
    .idcard-back{background:linear-gradient(135deg,#e1f8f4,#a5dcff);padding:8px 10px;display:flex;flex-direction:column;}
    .idcard-back-title{font-size:8px;font-weight:800;color:#075e55;text-align:center;}
    .idcard-back-body{flex:1;font-size:6.5px;color:#0b3b36;line-height:1.3;}
    .idcard-back-foot{display:flex;justify-content:space-between;font-size:6px;color:#0284c7;}
    .idcard-sign-line{width:80px;border-top:1px solid #075e55;display:block;}
  `;
  const handlePrint = () => printDocument({ html: buildPrintHtml(), css: printCss, title: `GHHF ID Card ${regId}`, pageSize: "A4 portrait" });
  const handleDownload = () => downloadIdCardPdf(pdfData);
  const toggleFs = async () => {
    const el = stageRef.current?.parentElement;
    if (!el) return;
    try { if (!document.fullscreenElement) { await el.requestFullscreen(); setFs(true); } else { await document.exitFullscreen(); setFs(false); } } catch {}
  };

  if (loading) return <div className="loading">Loading ID Card…</div>;
  if (error) return <div className="error" role="alert">{error}</div>;
  if (!idCard) return <div className="error">ID Card data not available</div>;

  return (
    <section className="panel agent-id-card">
      <header className="panel-header">
        <h2>ID Card</h2>
        <div className="header-actions">
          <button className={printMode === "actual" ? "primary" : "secondary"} onClick={() => setPrintMode("actual")} title="Print at actual CR80 size">Actual Size</button>
          <button className={printMode === "enlarged" ? "primary" : "secondary"} onClick={() => setPrintMode("enlarged")} title="Print enlarged for review">Enlarged</button>
          <button className="secondary" onClick={() => setScale(1)} title="Fit to view"><Minimize2 size={15} /> Fit</button>
          <button className="secondary" onClick={() => setScale(s => Math.min(2, s + 0.2))} title="Zoom in"><ZoomIn size={15} /></button>
          <button className="secondary" onClick={() => setScale(s => Math.max(0.4, s - 0.2))} title="Zoom out"><ZoomOut size={15} /></button>
          <button className="secondary" onClick={toggleFs} title="Full screen"><Maximize2 size={15} /> {fs ? "Exit" : "Full"}</button>
          <button className="secondary" onClick={handlePrint}><Printer size={15} /> Print</button>
          <button className="secondary" onClick={handleDownload}><Download size={15} /> Download PDF</button>
          <button className="secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>

      {isDraft && (
        <div className="draft-notice">
          <span className="draft-badge">DRAFT</span>
          <p>{idCard?.notice || "This card is a draft. Official issuance requires ADMIN approval."}</p>
        </div>
      )}

      <div className="idcard-stage" ref={stageRef}>
        <div className="idcard-scaled" style={{ transform: `scale(${scale})` }}>
          <div className="idcard-pair">
            {/* Front */}
            <div className="idcard-cr80 idcard-front">
              <div className="idcard-accent" />
              <div className="idcard-head">
                <Logo />
                <div className="idcard-org"><strong>{FOUNDATION_NAME}</strong><span>{TAGLINE}</span></div>
              </div>
              <div className="idcard-body">
                <div className="idcard-photo"><span className="idcard-initials">{name.charAt(0)}</span></div>
                <div className="idcard-fields">
                  <div><label>Name</label><b>{name}</b></div>
                  <div><label>Reg. ID</label><b>{regId}</b></div>
                  <div><label>Designation</label><b>{designation}</b></div>
                  <div><label>Area</label><b>{area}</b></div>
                  <div><label>Issued</label><b>{issueDate}</b></div>
                  <div><label>Valid</label><b>{validity}</b></div>
                </div>
              </div>
              <div className="idcard-foot">
                <div className="idcard-verify"><ShieldCheck size={12} /><span>ID: {regId}</span></div>
                <div className="idcard-sign"><span className="idcard-sign-line" /><small>Authorized Signatory</small></div>
              </div>
              {isDraft && <div className="idcard-watermark">DRAFT</div>}
            </div>

            {/* Back */}
            <div className="idcard-cr80 idcard-back">
              <div className="idcard-accent" />
              <div className="idcard-back-title">{FOUNDATION_NAME}</div>
              <div className="idcard-back-body">
                <p><b>Usage:</b> Property of GHHF. Valid only while status is ACTIVE.</p>
                <p>If found, please return to the nearest GHHF office.</p>
                <div className="idcard-back-reg">Office: Not configured</div>
                <div className="idcard-back-reg">Contact: Not configured</div>
              </div>
              <div className="idcard-back-foot"><span>Ref: {refNo}</span>{isDraft && <span className="idcard-back-draft">DRAFT</span>}</div>
              {isDraft && <div className="idcard-watermark">DRAFT</div>}
            </div>
          </div>
        </div>
      </div>

      <p className="idcard-note">
        CR80 · 85.60 × 53.98 mm · front and back. Office/contact shown only when configured. A QR verification code is not shown because no secure verification endpoint is configured.
      </p>
    </section>
  );
}

export default IDCard;