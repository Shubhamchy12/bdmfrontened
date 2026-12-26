// GST credit note (Section 34 / Rule 53(1A) CGST Rules) as printable HTML.
// Carries the mandatory particulars: supplier name/address/GSTIN, the words "CREDIT NOTE",
// serial number and date, recipient name/address/GSTIN (or state for unregistered),
// original invoice number and date, taxable value, GST rate and CGST/SGST/IGST amounts,
// plus reason, place of supply and a signature block.
import { amountInWords } from './quotationPrint.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const money = (v) => r2(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateText = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

export const REASON_TEXT = {
  damaged: 'Goods returned: damaged',
  wrong_product: 'Goods returned: wrong product supplied',
  quality_issue: 'Goods returned: quality / defect',
  excess: 'Goods returned: excess quantity supplied',
  shade_mismatch: 'Goods returned: shade mismatch',
  other: 'Goods returned',
};

// Value-only credit notes (no goods returned).
export const FINANCIAL_REASON_TEXT = {
  price_difference: 'Rate / price difference on the original invoice',
  post_sale_discount: 'Post-sale discount / rebate',
  excess_charged: 'Excess amount charged in the original invoice',
  rate_correction: 'Correction of GST rate charged',
  deficiency: 'Deficient / short supply',
  other: 'Reduction in value of the original supply',
};

/**
 * Last date to issue / declare a credit note for an invoice under Section 34(2):
 * 30 November after the end of the invoice's financial year (April–March), or the
 * date the annual return (GSTR-9) for that year was filed, whichever is earlier.
 * `annualReturnDates` is { "2025-26": "2026-10-15" } from GST settings.
 */
export function invoiceFinancialYear(invoiceDate) {
  if (!invoiceDate) return null;
  const d = new Date(invoiceDate);
  if (Number.isNaN(d.getTime())) return null;
  const start = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function creditNoteDeadline(invoiceDate, annualReturnDates = {}) {
  const fy = invoiceFinancialYear(invoiceDate);
  if (!fy) return null;
  const fyEndYear = Number(fy.slice(0, 4)) + 1; // FY ends 31 Mar fyEndYear
  const nov30 = new Date(fyEndYear, 10, 30, 23, 59, 59);
  const filed = annualReturnDates?.[fy];
  if (filed && /^\d{4}-\d{2}-\d{2}$/.test(filed)) {
    const [y, m, day] = filed.split('-').map(Number);
    const filedAt = new Date(y, m - 1, day, 23, 59, 59);
    if (filedAt < nov30) return filedAt;
  }
  return nov30;
}

/** Which rule set the deadline: 'annual_return' when GSTR-9 was filed before 30 Nov. */
export function creditNoteDeadlineBasis(invoiceDate, annualReturnDates = {}) {
  const deadline = creditNoteDeadline(invoiceDate, annualReturnDates);
  if (!deadline) return null;
  return deadline.getMonth() === 10 && deadline.getDate() === 30 ? 'nov30' : 'annual_return';
}

/** Per-line and total GST split for a sales return / credit note. */
export function creditNoteTaxes(cn) {
  const inter = Boolean(cn.invoice?.isInterState);
  const lines = (cn.items || []).map((item) => {
    const taxable = num(item.taxableAmount) || r2(num(item.rate) * num(item.returnQty) - num(item.discountAmount) - num(item.schemeDiscount));
    const gstRate = num(item.gstPercentage);
    const gst = num(item.gstAmount) || r2((taxable * gstRate) / 100);
    return {
      ...item,
      taxable: r2(taxable),
      gstRate,
      gst: r2(gst),
      igst: inter ? r2(gst) : 0,
      cgst: inter ? 0 : r2(gst / 2),
      sgst: inter ? 0 : r2(gst - r2(gst / 2)),
      total: num(item.totalAmount) || r2(taxable + gst),
    };
  });
  const sum = (key) => r2(lines.reduce((s, l) => s + num(l[key]), 0));
  return { inter, lines, taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), gst: sum('gst'), total: sum('total') };
}

export function buildCreditNoteHtml(cn) {
  const inv = cn.invoice || {};
  const dealer = cn.dealer || {};
  const t = creditNoteTaxes(cn);
  const grand = num(cn.grandTotal) || t.total;
  const roundOff = r2(grand - t.total);
  const financial = cn.noteKind === 'financial';
  const reasons = financial
    ? (FINANCIAL_REASON_TEXT[cn.noteReason] || FINANCIAL_REASON_TEXT.other)
    : [...new Set((cn.items || []).map((i) => REASON_TEXT[i.reason] || REASON_TEXT.other))].join('; ');
  const docNo = cn.creditNoteNumber || cn.returnNumber;
  const docDate = cn.creditNoteDate || cn.approvalDate || cn.returnDate;
  const buyerName = inv.buyerName || cn.dealerName || dealer.businessName || '-';
  const buyerAddress = inv.buyerAddress || [dealer.address, dealer.city, dealer.state].filter(Boolean).join(', ');
  const buyerGstin = inv.buyerGstin || dealer.gstin || '';
  const buyerState = [inv.buyerState || dealer.state, inv.buyerStateCode ? `(${inv.buyerStateCode})` : ''].filter(Boolean).join(' ');
  const sellerState = [inv.sellerState, inv.sellerStateCode ? `(${inv.sellerStateCode})` : ''].filter(Boolean).join(' ');
  const draft = !cn.creditNoteNumber || ['draft', 'approved'].includes(cn.status);
  const reversed = cn.status === 'reversed';

  const rows = t.lines.map((l, i) => `<tr>
    <td class="c">${i + 1}</td>
    <td>${esc(l.productCode)}</td>
    <td><b>${esc(l.productName)}</b>${l.shade || l.batch ? `<div class="sub">${esc([l.shade && `Shade ${l.shade}`, l.batch && `Batch ${l.batch}`].filter(Boolean).join(' · '))}</div>` : ''}</td>
    <td class="c">${esc(l.hsnCode)}</td>
    <td class="r">${num(l.returnQty) > 0 ? `${esc(l.returnQty)} ${esc(l.unit)}` : '-'}</td>
    <td class="r">${money(l.rate)}</td>
    <td class="r">${money(l.taxable)}</td>
    <td class="c">${esc(l.gstRate)}%</td>
    ${t.inter ? `<td class="r">${money(l.igst)}</td>` : `<td class="r">${money(l.cgst)}</td><td class="r">${money(l.sgst)}</td>`}
    <td class="r b">${money(l.total)}</td>
  </tr>`).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Credit Note ${esc(docNo)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; color: #222; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .head { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #7c3aed; padding-bottom: 10px; }
  .co { font-size: 16pt; font-weight: 700; }
  .small { font-size: 8.5pt; color: #555; }
  .doc { text-align: right; min-width: 230px; }
  .doc .t { font-size: 19pt; font-weight: 700; color: #7c3aed; letter-spacing: 1px; }
  .k { color: #777; }
  .parties { display: flex; gap: 10px; margin: 10px 0; }
  .box { flex: 1; border: 1px solid #ddd; border-radius: 3px; padding: 7px 9px; }
  .box h4 { font-size: 8pt; text-transform: uppercase; color: #7c3aed; margin-bottom: 3px; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items th { background: #f3f0ff; border: 1px solid #bbb; padding: 4px 3px; font-size: 7.5pt; text-transform: uppercase; color: #444; }
  table.items td { border: 1px solid #ccc; padding: 4px; font-size: 8.5pt; vertical-align: top; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b { font-weight: 700; } .sub { font-size: 7.5pt; color: #666; }
  .below { display: flex; gap: 14px; margin-top: 10px; }
  .left { flex: 1.2; } .right { flex: 1; }
  .tot { border: 1px solid #ccc; }
  .row { display: flex; justify-content: space-between; padding: 3px 8px; font-size: 9pt; border-bottom: 1px solid #eee; }
  .grand { background: #7c3aed; color: #fff; font-weight: 700; font-size: 11pt; border: 0; padding: 6px 8px; }
  .sec { margin-bottom: 8px; } .sec h4 { font-size: 8pt; text-transform: uppercase; color: #7c3aed; margin-bottom: 2px; }
  .foot { margin-top: 20px; display: flex; justify-content: space-between; align-items: flex-end; }
  .sign { text-align: right; } .sign .line { margin-top: 42px; border-top: 1px solid #555; padding-top: 3px; font-size: 8.5pt; }
  .stamp { display: inline-block; margin-top: 4px; padding: 2px 8px; border: 2px solid #dc2626; color: #dc2626; font-weight: 700; font-size: 9pt; }
  .note { text-align: center; font-size: 7.5pt; color: #888; margin-top: 10px; }
</style></head><body>
<div class="head">
  <div>
    <div class="co">${esc(inv.sellerName || 'BDM GRANIMARMO PRIVATE LIMITED')}</div>
    ${inv.sellerAddress ? `<div class="small">${esc(inv.sellerAddress)}</div>` : ''}
    <div class="small">${esc([inv.sellerGstin ? `GSTIN: ${inv.sellerGstin}` : '', sellerState ? `State: ${sellerState}` : ''].filter(Boolean).join('  |  '))}</div>
  </div>
  <div class="doc">
    <div class="t">CREDIT NOTE</div>
    <div><span class="k">Credit Note No.:</span> <b>${esc(docNo)}</b></div>
    <div><span class="k">Date:</span> ${dateText(docDate)}</div>
    <div><span class="k">Return No.:</span> ${esc(cn.returnNumber)}</div>
    ${draft ? '<div class="stamp">DRAFT – NOT ISSUED</div>' : ''}${reversed ? '<div class="stamp">REVERSED</div>' : ''}
  </div>
</div>
<div class="parties">
  <div class="box"><h4>Issued To (Recipient)</h4>
    <div class="b">${esc(buyerName)}</div>
    ${buyerAddress ? `<div>${esc(buyerAddress)}</div>` : ''}
    <div>${esc([buyerGstin ? `GSTIN: ${buyerGstin}` : 'Unregistered', buyerState ? `State: ${buyerState}` : ''].filter(Boolean).join('  |  '))}</div>
    ${inv.buyerPhone || dealer.mobile ? `<div><span class="k">Mobile:</span> ${esc(inv.buyerPhone || dealer.mobile)}</div>` : ''}
  </div>
  <div class="box"><h4>Against Original Tax Invoice</h4>
    <div><span class="k">Invoice No.:</span> <b>${esc(inv.invoiceNumber || cn.invoiceNumber || '-')}</b></div>
    <div><span class="k">Invoice Date:</span> ${dateText(inv.invoiceDate)}</div>
    ${cn.orderNumber ? `<div><span class="k">Sales Order:</span> ${esc(cn.orderNumber)}</div>` : ''}
    <div><span class="k">Place of Supply:</span> ${esc(buyerState || sellerState || '-')}</div>
    <div><span class="k">Tax type:</span> ${t.inter ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}</div>
  </div>
</div>
<table class="items">
  <thead><tr>
    <th style="width:4%">#</th><th style="width:10%">Code</th><th>Description</th><th style="width:7%">HSN</th>
    <th style="width:8%">Qty</th><th style="width:8%">Rate</th><th style="width:10%">Taxable</th><th style="width:5%">GST%</th>
    ${t.inter ? '<th style="width:9%">IGST</th>' : '<th style="width:8%">CGST</th><th style="width:8%">SGST</th>'}
    <th style="width:10%">Total</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="below">
  <div class="left">
    <div class="sec"><h4>Reason for Credit Note</h4><div>${esc(reasons || 'Goods returned')}</div></div>
    <div class="sec"><h4>Amount in Words</h4><div class="b">${esc(amountInWords(grand))}</div></div>
    <div class="sec"><h4>Adjustment</h4><div>${esc(cn.adjustmentType === 'refund' ? 'Refund to customer' : cn.adjustmentType === 'replacement' ? 'Replacement goods' : 'Adjusted against the invoice / account balance')}</div></div>
    ${cn.remarks ? `<div class="sec"><h4>Remarks</h4><div class="small">${esc(cn.remarks)}</div></div>` : ''}
  </div>
  <div class="right"><div class="tot">
    <div class="row"><span>Taxable Value</span><span>${money(t.taxable)}</span></div>
    ${t.inter ? `<div class="row"><span>IGST</span><span>${money(t.igst)}</span></div>` : `<div class="row"><span>CGST</span><span>${money(t.cgst)}</span></div><div class="row"><span>SGST</span><span>${money(t.sgst)}</span></div>`}
    ${roundOff ? `<div class="row"><span>Round off</span><span>${money(roundOff)}</span></div>` : ''}
    <div class="row grand"><span>CREDIT NOTE TOTAL</span><span>&#8377; ${money(grand)}</span></div>
  </div></div>
</div>
<div class="foot">
  <div class="small">Issued under Section 34 of the CGST Act, 2017.<br>Recipient to reverse input tax credit, if availed, for this value.</div>
  <div class="sign"><div class="b">For ${esc(inv.sellerName || 'BDM GRANIMARMO PRIVATE LIMITED')}</div><div class="line">Authorised Signatory</div></div>
</div>
<div class="note">This is a computer-generated credit note.</div>
</body></html>`;
}

export function printCreditNote(cn) {
  const win = window.open('', '_blank', 'width=900,height=1000');
  if (!win) return false;
  win.document.open();
  win.document.write(buildCreditNoteHtml(cn));
  win.document.close();
  win.focus();
  setTimeout(() => { try { win.print(); } catch { /* user can print manually */ } }, 400);
  return true;
}
