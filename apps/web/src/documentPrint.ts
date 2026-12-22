export interface PrintDocOptions {
  html: string;
  css?: string;
  title: string;
  pageSize: string;
  autoPrint?: boolean;
}

function buildDocument(opts: PrintDocOptions): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${opts.title}</title>
  <style>
    @page { size: ${opts.pageSize}; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
    body { display: block !important; width: auto !important; height: auto !important; overflow: visible !important; }
    .print-root { display: flex; justify-content: center; align-items: flex-start; gap: 10mm; padding: 12mm; background: #fff; }
    ${opts.css || ""}
    .no-print { display: none !important; }
  </style></head>
  <body><div class="print-root">${opts.html}</div></body></html>`;
}

function waitForAssets(win: Window): Promise<void> {
  return new Promise((resolve) => {
    const doc = win.document;
    const imgs = Array.from(doc.images) as HTMLImageElement[];
    const pending = imgs.filter((i) => !i.complete);
    const fonts = (doc as any).fonts?.ready ?? Promise.resolve();
    Promise.all([
      fonts,
      ...pending.map(
        (img) =>
          new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          })
      ),
    ]).then(() => setTimeout(resolve, 150));
  });
}

// A4 at 96dpi
const A4_PX_W = 794;
const A4_PX_H = 1123;

export async function printDocument(opts: PrintDocOptions): Promise<void> {
  const html = buildDocument(opts);
  const iframe = document.createElement("iframe");
  // Properly sized off-screen iframe so the print layout viewport is real A4,
  // not 0x0 (which caused miniature/scaled output).
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = `${A4_PX_W}px`;
  iframe.style.height = `${A4_PX_H}px`;
  iframe.style.border = "0";
  iframe.style.background = "#fff";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);
  const win = iframe.contentWindow as Window;
  win.document.open();
  win.document.write(html);
  win.document.close();
  await waitForAssets(win);
  win.focus();
  win.print();
  setTimeout(() => iframe.remove(), 2000);
}

export async function openPrintWindow(opts: PrintDocOptions): Promise<void> {
  const html = buildDocument(opts);
  const win = window.open("", "_blank", "width=900,height=1200");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  await waitForAssets(win);
  if (opts.autoPrint !== false) {
    win.focus();
    setTimeout(() => win.print(), 250);
  }
}