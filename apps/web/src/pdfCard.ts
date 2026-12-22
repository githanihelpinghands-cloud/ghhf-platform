export interface IdCardPdfData {
  name: string;
  regId: string;
  designation: string;
  area: string;
  issueDate: string;
  validity: string;
  status: string;
  isDraft: boolean;
  foundationName: string;
  tagline: string;
  refNo: string;
  office: string;
  contact: string;
}

const PT = 72 / 25.4;
const CR80_W = 85.6 * PT;
const CR80_H = 53.98 * PT;
const A4_W = 595.28;
const A4_H = 841.89;

function esc(s: string): string {
  return String(s ?? "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function color(r: number, g: number, b: number): string {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
}

function rect(x: number, y: number, w: number, h: number, fill: string, stroke?: string): string {
  let s = `q ${fill} rg ${x} ${y} ${w} ${h} re f Q\n`;
  if (stroke) s += `q ${stroke} RG 1 w ${x} ${y} ${w} ${h} re S Q\n`;
  return s;
}

function text(x: number, y: number, size: number, rgb: string, value: string, bold = false): string {
  const font = bold ? "F2" : "F1";
  return `BT /${font} ${size} Tf ${rgb} rg 1 0 0 1 ${x} ${y} Tm (${esc(value)}) Tj ET\n`;
}

function drawCard(x: number, y: number, d: IdCardPdfData, back: boolean): string {
  const emerald = color(5, 150, 105);
  const teal = color(7, 94, 86);
  const blue = color(2, 132, 199);
  const white = color(255, 255, 255);
  const dark = color(18, 62, 70);
  const sub = color(82, 113, 122);
  const gold = color(180, 140, 40);
  let s = "";
  s += rect(x, y, CR80_W, CR80_H, white, emerald);
  s += rect(x, y + CR80_H - 16, CR80_W, 16, emerald);
  if (back) {
    s += text(x + 8, y + CR80_H - 11, 7.5, white, d.foundationName, true);
    s += text(x + 8, y + CR80_H - 30, 6.5, dark, "Card usage instructions:", true);
    s += text(x + 8, y + CR80_H - 40, 6, sub, "This card is property of GHHF and remains valid");
    s += text(x + 8, y + CR80_H - 48, 6, sub, "only while the holder's status is ACTIVE.");
    s += text(x + 8, y + CR80_H - 58, 6, sub, "If found, please return to the nearest office.");
    s += text(x + 8, y + 30, 6, dark, `Office: ${d.office}`);
    s += text(x + 8, y + 22, 6, dark, `Contact: ${d.contact}`);
    s += text(x + 8, y + 12, 6, blue, `Ref: ${d.refNo}`);
    if (d.isDraft) s += text(x + CR80_W - 52, y + 12, 8, gold, "DRAFT", true);
  } else {
    s += rect(x + 8, y + CR80_H - 66, 40, 46, teal);
    s += text(x + 20, y + CR80_H - 46, 20, white, (d.name || "A").charAt(0).toUpperCase(), true);
    s += text(x + 54, y + CR80_H - 24, 7.5, teal, d.foundationName, true);
    s += text(x + 54, y + CR80_H - 33, 5.5, blue, d.tagline);
    const rows: [string, string][] = [
      ["Name", d.name],
      ["Reg. ID", d.regId],
      ["Designation", d.designation],
      ["Area", d.area],
      ["Issued", d.issueDate],
      ["Valid", d.validity],
    ];
    let ry = y + CR80_H - 44;
    rows.forEach(([k, v]) => {
      s += text(x + 8, ry, 5, sub, `${k}:`);
      s += text(x + 44, ry, 5.5, dark, v);
      ry -= 8;
    });
    s += text(x + 8, y + 10, 5.5, blue, `ID: ${d.regId}`);
    s += text(x + CR80_W - 70, y + 10, 5, sub, "Authorized Signatory");
    s += text(x + CR80_W - 70, y + 6, 5, gold, d.status);
    if (d.isDraft) s += text(x + CR80_W / 2 - 20, y + CR80_H / 2, 22, color(220, 200, 120), "DRAFT", true);
  }
  return s;
}

export function generateIdCardPdf(d: IdCardPdfData): Blob {
  const gap = 30;
  const topY = A4_H - 40 - CR80_H;
  const backY = topY - CR80_H - gap;
  let content = "";
  content += drawCard(40, topY, d, false);
  content += drawCard(40, backY, d, true);

  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W} ${A4_H}] ` +
      `/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`
  );
  objects.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}

export function downloadIdCardPdf(d: IdCardPdfData): void {
  const blob = generateIdCardPdf(d);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `GHHF-ID-CARD-${d.regId || "AGENT"}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}