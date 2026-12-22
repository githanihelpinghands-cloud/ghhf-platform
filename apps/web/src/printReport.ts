export function printReport(title: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;

  const frame = document.createElement("iframe");
  frame.title = "Printable report";
  frame.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0";
  document.body.append(frame);

  const view = frame.contentWindow;
  const report = frame.contentDocument;
  if (!view || !report) {
    frame.remove();
    return;
  }

  report.title = title;
  const style = report.createElement("style");
  style.textContent = `
    @page { size: landscape; margin: 12mm; }
    body { font: 11pt system-ui, sans-serif; color: #111; }
    .report-foundation { font-weight: 700; margin: 0 0 4px; }
    h1 { margin: 0 0 12px; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { border: 1px solid #aaa; padding: 4px; text-align: left; overflow-wrap: anywhere; }
    th { background: #eee; }
  `;
  report.head.append(style);
  const foundation = report.createElement("p");
  foundation.className = "report-foundation";
  foundation.textContent = "GITHANII HELPING HANDS FOUNDATION";
  const heading = report.createElement("h1");
  heading.textContent = title;
  report.body.append(foundation, heading);

  const table = report.createElement("table");
  const columns = Object.keys(rows[0]);
  const header = table.createTHead().insertRow();
  for (const column of columns) {
    const cell = report.createElement("th");
    cell.scope = "col";
    cell.textContent = column.replaceAll("_", " ");
    header.append(cell);
  }
  const tbody = table.createTBody();
  for (const row of rows) {
    const line = tbody.insertRow();
    for (const column of columns) {
      const value = row[column];
      line.insertCell().textContent = value !== null && typeof value === "object"
        ? JSON.stringify(value)
        : String(value ?? "");
    }
  }
  report.body.append(table);
  view.addEventListener("afterprint", () => frame.remove(), {once: true});
  view.focus();
  view.print();
}
