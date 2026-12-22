import { createRequire } from "node:module";
import QRCode from "qrcode";
import { foundationLogo, foundationName } from "./foundationBranding.js";

const requireWeb = createRequire(new URL("../../web/package.json", import.meta.url));
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const image = (source, className, alt) => source
  ? `<img class="${className}" src="${escape(source)}" alt="${alt}">` : "";

export const titles = {
  SUB_ADMIN: "SUB-ADMIN", AGENT: "AGENT", SUB_AGENT: "SUB-AGENT",
  EMPLOYEE: "EMPLOYEE", MEMBER: "MEMBERSHIP"
};

let browserPromise;
function browser() {
  if (!browserPromise) {
    browserPromise = requireWeb("playwright").chromium.launch({channel: "chrome", headless: true})
      .then((instance) => {
        instance.once("disconnected", () => { browserPromise = undefined; });
        return instance;
      }).catch((error) => {
        browserPromise = undefined;
        throw error;
      });
  }
  return browserPromise;
}

function verificationSvg(url) {
  const {modules} = QRCode.create(url,{errorCorrectionLevel:"M"});
  const quiet = 4;
  const size = modules.size + quiet * 2;
  const blocks = [];
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row,col)) blocks.push(`M${col+quiet} ${row+quiet}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-label="Verification QR code">
    <rect width="${size}" height="${size}" fill="white"/><path fill="black" d="${blocks.join("")}"/></svg>`;
}

export const rendererRevision = 5;
const displayDate = (date) => date?.split("-").reverse().join("-") || "Not Provided";

function trimToCR80(pdf) {
  // Chrome rounds paper dimensions to device pixels. Trim its small right/bottom
  // bleed without moving bytes, so the existing PDF cross-reference stays valid.
  const width = (85.60 * 72 / 25.4).toFixed(5);
  const height = (53.98 * 72 / 25.4).toFixed(5);
  let pages = 0;
  const source = pdf.toString("latin1");
  const trimmed = source.replace(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g, (box, w, h) => {
    const replacement = `/MediaBox [0 0 ${width} ${height}]`;
    if (Number(w) < Number(width) || Number(h) < Number(height) || Number(w) - Number(width) > .5 ||
        Number(h) - Number(height) > .5 || replacement.length > box.length) {
      throw new Error("Unexpected paper size from the identity card renderer");
    }
    pages++;
    return replacement.padEnd(box.length);
  });
  if (pages !== 2) throw new Error("Unexpected page count from the identity card renderer");
  return Buffer.from(trimmed,"latin1");
}

export async function renderIdentityCard(profile, settings, url, {draft = false} = {}) {
  const title = `${titles[profile.role_code]} IDENTITY CARD`;
  const brand = `<header>${image(foundationLogo, "logo", "Foundation logo")}
    <div class="brand fit"><div><b>${escape(settings.english || foundationName)}</b>
    <div lang="hi">${escape(settings.hindi)}</div></div></div></header>`;
  const details = [
    ["Identification",profile.number], ["Designation",profile.designation || titles[profile.role_code]],
    ["Date of birth",displayDate(profile.birth_date)], ["Mobile",profile.phone],
    ["Joined / registered",profile.joined && displayDate(profile.joined)]
  ].filter(([,value]) => value).map(([label,value]) => `<dt>${label}</dt><dd>${escape(value)}</dd>`).join("");
  const terms = (settings.terms?.[profile.role_code] ?? []).map((term) => `<li>${escape(term)}</li>`).join("");
  const contacts = [["Phone",settings.phone],["Email",settings.email],["Web",settings.website]]
    .filter(([,value]) => value).map(([label,value]) => `<div><b>${label}</b><span>${escape(value)}</span></div>`).join("");
  const waves = `<svg class="waves" viewBox="0 0 856 539.8" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#D4AF37" d="M469 0H856V124H599C533 124 500 89 469 0Z"/>
    <path fill="#064B32" d="M481 0H856V115H599C536 115 508 81 481 0Z"/>
    <path fill="#087443" d="M665 0H856V115H727C783 77 750 23 665 0Z"/>
    <circle cx="510" cy="325" r="99" fill="none" stroke="#087443" stroke-opacity=".07" stroke-width="5"/>
    <circle cx="510" cy="325" r="82" fill="none" stroke="#087443" stroke-opacity=".07" stroke-width="2"/>
  </svg>`;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>
    @page { size:85.60mm 53.98mm; margin:0; }
    * { box-sizing:border-box; }
    body { margin:0; font:2.25mm/1.19 Arial,"Nirmala UI",Mangal,sans-serif; color:#10251C; }
    section { width:85.7mm; height:54mm; position:relative; background:#F8FAF9; }
    section + section { break-before:page; }
    .waves { position:absolute; inset:0; width:100%; height:100%; }
    header { position:absolute; top:2.4mm; left:3.8mm; width:44mm; height:10mm; display:flex; align-items:center; gap:1.7mm; }
    .logo { flex:none; width:8.5mm; height:8.5mm; object-fit:contain; }
    .watermark { position:absolute; top:20mm; left:39mm; width:18mm; height:18mm; object-fit:contain; opacity:.055; }
    .brand { flex:1; min-width:0; height:100%; align-content:center; overflow-wrap:anywhere; }
    .brand b { color:#064B32; font-size:1.18em; }
    .title { position:absolute; right:3.5mm; top:3.1mm; width:27mm; color:white;
      font-size:2.45mm; font-weight:700; text-align:right; letter-spacing:.08mm; }
    .front { position:absolute; inset:15mm 3.8mm 8.3mm; display:grid;
      grid-template-columns:17mm minmax(0,1fr) 18mm; grid-template-rows:minmax(0,1fr);
      gap:2.4mm; align-items:center; }
    .front.without-qr { grid-template-columns:19mm minmax(0,1fr); gap:4mm; }
    .frame { height:23mm; border:.5mm solid #D4AF37; padding:.55mm; background:#fff; border-radius:1.4mm; }
    .photo,.placeholder { width:100%; height:100%; border-radius:.55mm; }
    .photo { object-fit:cover; display:block; }
    .placeholder { background:#e5efe9; color:#36594a; display:grid; place-content:center; text-align:center; }
    .identity { min-width:0; height:100%; align-content:center; overflow-wrap:anywhere; }
    h1 { margin:0 0 1.2mm; color:#064B32; font-size:1.42em; line-height:1.08; }
    dl { display:grid; grid-template-columns:max-content minmax(0,1fr); gap:.55mm 1.2mm; margin:0; }
    dt { color:#087443; font-weight:700; } dd { margin:0; }
    .qr { text-align:center; font-weight:700; color:#064B32; font-size:1.85mm; }
    .qr svg { display:block; width:18mm; height:18mm; margin-bottom:.65mm; }
    footer { position:absolute; bottom:0; width:100%; color:white; background:#064B32;
      border-top:.65mm solid #D4AF37; border-top-right-radius:12mm 5mm; padding:.8mm 3.8mm; }
    .registration { height:6.6mm; align-content:center; overflow-wrap:anywhere; }
    .registration b { color:#f5de8b; }
    h2 { position:absolute; margin:0; top:14mm; left:3.8mm; font-size:2.65mm; color:#064B32; letter-spacing:.15mm; }
    .back-content { position:absolute; inset:14mm 4mm 7mm; display:grid; grid-template-rows:minmax(0,1fr) auto; gap:1mm; }
    .back-content.with-contacts { bottom:11mm; }
    .addresses { display:grid; grid-template-columns:1fr 1fr; gap:3mm; min-height:0; }
    .address-block { overflow-wrap:anywhere; min-width:0; border-top:.3mm solid #D4AF37; padding-top:.7mm; }
    .address-block strong,.terms strong { display:block; color:#064B32; margin-bottom:.45mm; }
    .address-block span { white-space:pre-line; }
    .terms { overflow-wrap:anywhere; max-height:10mm; }
    ol { margin:0; padding-left:3.6mm; } li { margin-bottom:.4mm; }
    li::marker { color:#087443; font-weight:700; }
    address { height:8.5mm; font-style:normal; overflow-wrap:anywhere; align-content:center; font-size:1.9mm; }
    address div div { display:grid; grid-template-columns:8mm minmax(0,1fr); gap:1mm; }
    address b { color:#f5de8b; }
    .draft { position:absolute; right:3.8mm; bottom:7mm; color:#064B32; font-weight:bold; font-size:1.65mm; }
    .back-draft { bottom:15mm; }
    </style>
    <section>${waves}${image(foundationLogo,"watermark","")}${brand}<div class="title">${title}</div><div class="front${url ? "" : " without-qr"}">
      <div class="frame">${image(profile.photo, "photo", "Approved profile photograph") || '<div class="placeholder">No photo</div>'}</div>
      <div class="identity fit"><div><h1>${escape(profile.full_name)}</h1><dl>${details}</dl></div></div>
      ${url ? `<div class="qr">${verificationSvg(url)}${url.startsWith("GHHF-ID:") ? "Internal verification" : "Scan to verify"}</div>` : ""}
    </div>${draft ? '<div class="draft">DRAFT | NOT OFFICIALLY ISSUED</div>' : ""}
    <footer class="registration fit"><div>${settings.registration ? `<b>Foundation registration</b> ${escape(settings.registration)}` : "GHHF | Identity Card"}</div></footer></section>
    <section>${waves}${image(foundationLogo,"watermark","")}${brand}<div class="title">${title}</div>
      <div class="back-content${contacts ? " with-contacts" : ""}"><div class="addresses">
        <div class="address-block fit"><div><strong>Cardholder address</strong><span>${escape(profile.residential_address || "Not Provided")}</span></div></div>
        <div class="address-block fit"><div><strong>Foundation registered office</strong><span>${escape(settings.address || "Not configured")}</span></div></div>
      </div><div class="terms fit"><div>${terms ? `<strong>Terms &amp; conditions</strong><ol>${terms}</ol>` :
        "<strong>Card use</strong>Present this card to identify yourself in your Foundation role."}</div></div></div>
      ${draft ? '<div class="draft back-draft">DRAFT | NOT OFFICIALLY ISSUED</div>' : ""}
      ${contacts ? `<footer><address class="fit"><div>${contacts}</div></address></footer>` :
        '<footer class="registration fit"><div>GHHF | Identity Card</div></footer>'}</section>`;
  const context = await (await browser()).newContext({offline:true});
  try {
    const page = await context.newPage();
    await page.setContent(html, {timeout:10000});
    await page.evaluate(() => document.fonts.ready);
    const problem = await page.evaluate(() => {
      for (const img of document.images) {
        if (img.naturalWidth) continue;
        if (img.classList.contains("photo")) {
          const placeholder = document.createElement("div");
          placeholder.className = "placeholder";
          placeholder.textContent = "No photo";
          img.replaceWith(placeholder);
        } else img.remove();
      }
      for (const box of document.querySelectorAll(".fit")) {
        const content = box.firstElementChild;
        const style = getComputedStyle(box);
        const height = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const width = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        let size = parseFloat(getComputedStyle(box).fontSize);
        while ((content.offsetHeight > height || content.scrollWidth > width) && size > 6.5) {
          size = Math.max(6.5, size - .25);
          box.style.fontSize = `${size}px`;
        }
        if (content.offsetHeight > height || content.scrollWidth > width) {
          return `Card content exceeds the ${box.classList[0]} print area.`;
        }
      }
    });
    if (problem) throw Object.assign(new Error(problem), {status:422});
    return trimToCR80(await page.pdf({preferCSSPageSize:true, printBackground:true, timeout:10000}));
  } finally {
    await context.close();
  }
}
