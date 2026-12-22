import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Printer, Download, RefreshCw, ZoomIn, ZoomOut, Maximize2, Minimize2 } from "lucide-react";
import { printDocument, openPrintWindow } from "./documentPrint";

interface AppointmentLetterProps {
  request: any;
  token: string;
  onRefresh: () => void;
  user: any;
}

const FOUNDATION_NAME = "GITHANII HELPING HANDS FOUNDATION";
const A4W = 794;   // 210mm @96dpi
const A4H = 1123;  // 297mm @96dpi

function Logo() {
  return (
    <svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
      <defs>
        <linearGradient id="ghhfLogoL" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#059669" /><stop offset="1" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#ghhfLogoL)" />
      <path d="M32 14c-6 8-14 10-14 20a14 14 0 0028 0c0-10-8-12-14-20z" fill="#fff" opacity=".95" />
      <path d="M22 34h20M32 26v18" stroke="#059669" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function AppointmentLetter({ request, onRefresh, user }: AppointmentLetterProps) {
  const [letter, setLetter] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"page" | "width" | "zoom">("page");
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(0.5);
  const [fitWidth, setFitWidth] = useState(0.5);
  const [fs, setFs] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    request("/api/agent/documents/appointment-letter")
      .then((r: any) => { if (active) setLetter(r); })
      .catch((e: any) => { if (active) setError(e.message || "Failed to load Appointment Letter"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request]);

  // Recalculate fit scale from actual available stage size.
  useLayoutEffect(() => {
    if (mode === "zoom") return;
    const el = stageRef.current;
    if (!el) return;
    const calc = () => {
      const availW = el.clientWidth - 24;
      const availH = el.clientHeight - 24;
      if (availW <= 0 || availH <= 0) return;
      setFitWidth(Math.min(1, availW / A4W));
      setFitScale(Math.min(availW / A4W, availH / A4H));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    window.addEventListener("resize", calc);
    return () => { ro.disconnect(); window.removeEventListener("resize", calc); };
  }, [mode, letter, fs]);

  const ph = letter?.placeholders || {};
  const isDraft = letter?.isDraft !== false;
  const ref = ph.APPOINTMENT_REF || `GHHF/APPT/${new Date().getFullYear()}/${ph.AGENT_NUMBER || "—"}`;
  const issueDate = ph.ISSUE_DATE || new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  const scale = mode === "page" ? fitScale : mode === "width" ? fitWidth : zoom;
  const scaledW = A4W * scale;
  const scaledH = A4H * scale;

  const buildPrintHtml = () => {
    const doc = document.querySelector(".appt-letter-a4");
    if (!doc) return "";
    const clone = doc.cloneNode(true) as HTMLElement;
    clone.style.transform = "none";
    clone.style.width = "210mm";
    clone.style.height = "auto";
    clone.style.minHeight = "297mm";
    clone.style.boxShadow = "none";
    return clone.outerHTML;
  };
  const printCss = `
    .appt-letter-a4{width:210mm;min-height:297mm;padding:20mm;box-sizing:border-box;font-family:"Times New Roman",serif;font-size:12pt;line-height:1.6;color:#0b3b36;background:#fff;}
    .appt-letterhead{display:flex;align-items:center;justify-content:center;gap:14px;}
    .appt-letterhead h1{margin:0;font-size:18pt;color:#075e55;}
    .appt-tagline{margin:2px 0 0;font-size:10pt;color:#0284c7;text-align:center;}
    .appt-rule{border:none;border-top:2px solid #059669;margin:14px 0;}
    .appt-dateref{text-align:right;font-size:11pt;margin-bottom:18px;}
    .appt-name{font-weight:bold;font-size:13pt;margin:4px 0;}
    .appt-subject{font-weight:bold;text-decoration:underline;text-align:center;margin:18px 0 10px;}
    .appt-content p{margin:8px 0;text-align:justify;}
    .appt-content ul{margin:8px 0;padding-left:20px;}
    .appt-closing{margin-top:26px;}
    .appt-sign-line{width:200px;border-top:1px solid #0b3b36;display:block;}
    .appt-footer{margin-top:26px;padding-top:12px;border-top:1px solid #cbd5e1;}
    .appt-disclaimer{font-style:italic;font-size:9pt;color:#475569;}
    .appt-watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:120px;font-weight:900;color:rgba(2,132,199,.08);transform:rotate(-30deg);letter-spacing:20px;}
    .appt-letter-a4{position:relative;}
  `;
  const docTitle = `Appointment Letter - ${ph.AGENT_NUMBER || user?.id || "Agent"}`;
  const handlePrint = () => printDocument({ html: buildPrintHtml(), css: printCss, title: docTitle, pageSize: "A4 portrait" });
  const handleDownload = () => openPrintWindow({ html: buildPrintHtml(), css: printCss, title: docTitle, pageSize: "A4 portrait" });
  const toggleFs = async () => {
    const el = stageRef.current?.parentElement;
    if (!el) return;
    try { if (!document.fullscreenElement) { await el.requestFullscreen(); setFs(true); } else { await document.exitFullscreen(); setFs(false); } } catch {}
  };

  if (loading) return <div className="loading">Loading Appointment Letter…</div>;
  if (error) return <div className="error" role="alert">{error}</div>;
  if (!letter) return <div className="error">Appointment Letter data not available</div>;

  return (
    <section className="panel agent-appointment-letter">
      <header className="panel-header">
        <h2>Appointment Letter</h2>
        <div className="header-actions">
          <button className="secondary" onClick={handlePrint}><Printer size={15} /> Print</button>
          <button className="secondary" onClick={handleDownload}><Download size={15} /> Download PDF</button>
          <button className="secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>

      {isDraft && (
        <div className="draft-notice">
          <span className="draft-badge">DRAFT</span>
          <p>{letter?.notice || "This is a draft. Official signatures and validity require ADMIN approval."}</p>
        </div>
      )}

      <div className="doc-toolbar">
        <button aria-label="Fit Page" className={mode === "page" ? "active" : ""} onClick={() => setMode("page")}><Maximize2 size={14} /> Fit Page</button>
        <button aria-label="Fit Width" className={mode === "width" ? "active" : ""} onClick={() => setMode("width")}><Minimize2 size={14} /> Fit Width</button>
        <button aria-label="Zoom In" onClick={() => { setMode("zoom"); setZoom(z => (mode === "zoom" ? z : scale) + 0.2); }}><ZoomIn size={14} /></button>
        <span className="doc-zoom">{mode === "width" ? "Fit Width" : `${Math.round((mode === "zoom" ? zoom : fitScale) * 100)}%`}</span>
        <button aria-label="Zoom Out" onClick={() => { setMode("zoom"); setZoom(z => (mode === "zoom" ? z : scale) - 0.2); }}><ZoomOut size={14} /></button>
        <button onClick={toggleFs}><Maximize2 size={14} /> {fs ? "Exit" : "Full Screen"}</button>
      </div>

      <div className={`doc-stage ${mode === "zoom" ? "zoomed" : "fit-page"}`} ref={stageRef}>
        <div className="doc-scaled-box" style={{ width: scaledW, height: scaledH }}>
          <div className="doc-scaler" style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: A4W, height: A4H }}>
            <div className="appt-letter-a4">
              <div className="appt-letterhead">
                <Logo />
                <div><h1>{FOUNDATION_NAME}</h1><p className="appt-tagline">Seva • Samman • Samriddhi</p></div>
              </div>
              <hr className="appt-rule" />
              <div className="appt-dateref"><p>Date: {issueDate}</p><p>Ref: {ref}</p></div>
              <p>To,</p>
              <p className="appt-name">{ph.AGENT_NAME || "—"}</p>
              {ph.AGENT_ADDRESS && <p className="appt-addr">{ph.AGENT_ADDRESS}</p>}
              <p className="appt-subject">Subject: Appointment as {ph.AGENT_LEVEL || "Agent"} (Registration ID: {ph.AGENT_NUMBER || "—"})</p>
              <div className="appt-content">
                <p>Dear {ph.AGENT_NAME || "Agent"},</p>
                <p>We are pleased to inform you that you have been appointed as a <strong>{ph.AGENT_LEVEL || "Agent"}</strong> with {FOUNDATION_NAME}, effective from <strong>{ph.JOINING_DATE || "—"}</strong>.</p>
                <p>Your registration ID is <strong>{ph.AGENT_NUMBER || "—"}</strong> and you will be operating in the <strong>{ph.AREA_NAME || "Not Assigned"}</strong> area.</p>
                <p>As an appointed agent, you are expected to:</p>
                <ul>
                  <li>Promote the Foundation’s mission of Seva, Samman and Samriddhi</li>
                  <li>Register members and facilitate their participation in Foundation programs</li>
                  <li>Maintain accurate records and follow all Foundation guidelines</li>
                  <li>Uphold the highest standards of integrity and service</li>
                </ul>
                <p>This appointment is subject to the terms and conditions of the GHHF Agent Policy and may be reviewed periodically.</p>
                <p>We welcome you to the GHHF family and look forward to your valuable contribution.</p>
              </div>
              <div className="appt-closing">
                <p>Yours sincerely,</p>
                <div className="appt-sign"><span className="appt-sign-line" /><p><strong>{ph.AUTHORIZED_SIGNATORY_NAME || "Authorized Signatory"}</strong></p><p>{ph.AUTHORIZED_SIGNATORY_TITLE || "Director, GHHF"}</p><p>{FOUNDATION_NAME}</p></div>
              </div>
              <div className="appt-footer"><p className="appt-disclaimer">{isDraft ? "DRAFT — " : ""}Official signatures and validity period require ADMIN approval.</p></div>
              {isDraft && <div className="appt-watermark">DRAFT</div>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AppointmentLetter;