import { buildQuotationPrintHtml } from './quotationPrint.js';

const safePart = (value) => String(value || '')
  .replace(/[^A-Za-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 40);

export const quotationPdfFileName = (q) => {
  const parts = ['Quotation', safePart(q?.quotationNumber), safePart(q?.dealerName || q?.customerName)].filter(Boolean);
  return `${parts.join('-')}.pdf`;
};

// Renders the same HTML as "Print PDF" in a hidden iframe and returns an A4 PDF Blob.
// html2pdf.js is loaded on demand so it stays out of the main bundle.
export async function generateQuotationPdfBlob(q) {
  const { default: html2pdf } = await import('html2pdf.js');
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  try {
    const doc = iframe.contentDocument;
    doc.open();
    doc.write(buildQuotationPrintHtml(q));
    doc.close();
    // Let layout, fonts and images settle before capturing.
    if (doc.fonts?.ready) await doc.fonts.ready.catch(() => {});
    await Promise.all(Array.from(doc.images).map((img) => (
      img.complete ? null : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; })
    )));
    const blob = await html2pdf()
      .set({
        margin: [12, 12, 12, 12],
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, windowWidth: 794, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] },
      })
      .from(doc.body)
      .outputPdf('blob');
    return blob;
  } finally {
    iframe.remove();
  }
}
