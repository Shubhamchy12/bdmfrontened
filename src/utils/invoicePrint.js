// Printable GST Tax Invoice in the standard Tally layout used by the business
// (sample: "INVOICE 503 FIRE CLAY.pdf"): seller, Consignee (Ship to), Buyer (Bill to),
// the reference grid, goods with HSN / Part No. / Rate (Incl. of Tax) / Rate / per / Amount,
// OUTPUT CGST / SGST (or IGST) and round off as ledger lines, amount in words,
// the HSN-wise tax summary, declaration and signatory.
import { amountInWords } from './quotationPrint.js';

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const r2 = (value) => Math.round(num(value) * 100) / 100;
const money = (value) => num(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyText = (value) => num(value).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
const pct = (value) => `${num(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
const dateText = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const mon = d.toLocaleString('en-GB', { month: 'short' });
  return `${String(d.getDate()).padStart(2, '0')}-${mon}-${String(d.getFullYear()).slice(-2)}`;
};
const joinParts = (parts, sep = ', ') => parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(sep);
const lines = (value) => esc(value).replace(/\r?\n/g, '<br>');
// "Rupees One Thousand ... Only" -> "INR One Thousand ... Only" (as printed by Tally).
const inrWords = (amount) => amountInWords(amount).replace(/^Rupees /, 'INR ').replace(' Paise ', ' paise ');
// State code from a GSTIN ("29ABHFP..." -> "29").
const stateCodeOf = (gstin, fallback = '') => fallback || (/^\d{2}/.test(String(gstin || '')) ? String(gstin).slice(0, 2) : '');

function pickCompany(branch) {
  const list = Array.isArray(branch?.companies) ? branch.companies.filter((c) => c && typeof c === 'object') : [];
  const active = list.filter((c) => c.status !== 'inactive');
  const pool = active.length ? active : list;
  return pool.find((c) => c.isDefault) || pool[0] || null;
}

export function buildInvoicePrintHtml(inv) {
  const branch = inv.branch && typeof inv.branch === 'object' ? inv.branch : {};
  const company = pickCompany(branch) || {};
  const items = Array.isArray(inv.items) ? inv.items : [];
  const isInter = Boolean(inv.isInterState) || items.some((i) => num(i.igst) > 0);

  // Seller: what was saved on the invoice, else the branch's company.
  const savedSeller = inv.sellerName && inv.sellerName !== 'BDM GRANIMARMO PRIVATE LIMITED' ? inv.sellerName : '';
  const sellerName = savedSeller || company.tradeName || company.legalName || inv.sellerName || branch.legalName || branch.name || '';
  const sellerAddress = inv.sellerAddress || joinParts([company.address || branch.address, company.city || branch.city]);
  const sellerGstin = inv.sellerGstin || company.gstin || branch.gstin || '';
  const sellerState = inv.sellerState || company.state || branch.state || '';
  const sellerCode = stateCodeOf(sellerGstin, inv.sellerStateCode || company.stateCode || branch.stateCode);

  const buyerAddress = joinParts([inv.buyerAddress, inv.buyerCity, inv.buyerState]);
  const buyerCode = stateCodeOf(inv.buyerGstin, inv.buyerStateCode);
  const shipAddress = inv.deliveryAddress || buyerAddress;
  const partyBlock = (title, address) => `
    <div class="party">
      <div class="lbl">${title}</div>
      <div class="nm">${esc(inv.buyerName)}</div>
      ${address ? `<div>${lines(address)}</div>` : ''}
      ${inv.buyerPhone ? `<div>Ph: ${esc(inv.buyerPhone)}</div>` : ''}
      ${inv.buyerGstin ? `<div>GSTIN/UIN&nbsp;&nbsp;: ${esc(inv.buyerGstin)}</div>` : ''}
      ${inv.buyerState || buyerCode ? `<div>State Name&nbsp;&nbsp;: ${esc(inv.buyerState)}${buyerCode ? `, Code : ${esc(buyerCode)}` : ''}</div>` : ''}
    </div>`;

  // Reference grid (right side), as in Tally.
  const dispatchNo = (inv.dispatchNumbers || []).filter(Boolean).join(', ');
  const orderDate = inv.salesOrder && typeof inv.salesOrder === 'object' ? inv.salesOrder.orderDate : null;
  const orderNo = inv.orderNumber || inv.salesOrder?.orderNumber || '';
  const cell = (label, value) => `<td><div class="k">${label}</div><div class="v">${value ? esc(value) : '&nbsp;'}</div></td>`;
  const grid = `
    <table class="ref">
      <tr>${cell('Invoice No.', inv.invoiceNumber)}${cell('Dated', dateText(inv.invoiceDate))}</tr>
      <tr>${cell('Delivery Note', dispatchNo)}${cell('Mode/Terms of Payment', inv.paymentTerms)}</tr>
      <tr>${cell('Reference No. &amp; Date.', orderNo ? joinParts([orderNo, orderDate ? `dt. ${dateText(orderDate)}` : ''], '  ') : '')}${cell('Other References', inv.remarks)}</tr>
      <tr>${cell('Buyer\'s Order No.', orderNo)}${cell('Dated', dateText(orderDate))}</tr>
      <tr>${cell('Dispatch Doc No.', dispatchNo)}${cell('Delivery Note Date', dateText(inv.stockDispatchedAt))}</tr>
      <tr>${cell('Dispatched through', inv.transportMode || inv.transporterName)}${cell('Destination', inv.buyerCity)}</tr>
      <tr>${cell('Bill of Lading/LR-RR No.', joinParts([inv.lrNumber, inv.lrDate ? `dt. ${dateText(inv.lrDate)}` : ''], '  '))}${cell('Motor Vehicle No.', inv.vehicleNumber)}</tr>
      <tr><td colspan="2" class="tall"><div class="k">Terms of Delivery</div><div class="v">${inv.eWayBillNo ? `E-Way Bill: ${esc(inv.eWayBillNo)}` : '&nbsp;'}</div></td></tr>
    </table>`;

  // Goods. Rate = rate per unit before discount, without tax; Rate (Incl. of Tax) adds the GST %;
  // Amount = taxable value of the line (after discount).
  const goodsRows = items.map((item, idx) => {
    const unit = String(item.unit || 'Box').toUpperCase();
    const inclRate = num(item.rate) * (1 + num(item.gstPercentage) / 100);
    const extra = joinParts([item.shade ? `Shade: ${item.shade}` : '', item.batch ? `Batch: ${item.batch}` : '',
      num(item.sqft) > 0 ? `${r2(item.sqft)} sq.ft` : ''], ' · ');
    return `<tr class="good">
      <td class="c">${idx + 1}</td>
      <td><div class="b">${esc(item.productName)}</div>${extra ? `<div class="sub">${esc(extra)}</div>` : ''}</td>
      <td class="c">${esc(item.hsnCode)}</td>
      <td class="c">${esc(item.productCode)}</td>
      <td class="r b">${qtyText(item.quantity)} ${esc(unit)}</td>
      <td class="r">${money(inclRate)}</td>
      <td class="r">${money(item.rate)}</td>
      <td class="c">${esc(unit)}</td>
      <td class="r b">${money(item.taxableAmount)}</td>
    </tr>`;
  }).join('');

  // Ledger lines under the goods (OUTPUT CGST / SGST or IGST, charges, round off).
  const ledger = (label, amount) => `<tr class="led"><td></td><td class="r b">${label}</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="r">${money(amount)}</td></tr>`;
  const totalCgst = num(inv.totalCgst) || items.reduce((s, i) => s + num(i.cgst), 0);
  const totalSgst = num(inv.totalSgst) || items.reduce((s, i) => s + num(i.sgst), 0);
  const totalIgst = num(inv.totalIgst) || items.reduce((s, i) => s + num(i.igst), 0);
  const ledgerRows = [
    ...(isInter ? [ledger('OUTPUT IGST', totalIgst)] : [ledger('OUTPUT CGST', totalCgst), ledger('OUTPUT SGST', totalSgst)]),
    ...[['FREIGHT', inv.freightCharges], ['LOADING', inv.loadingCharges], ['INSTALLATION', inv.installationCharges], ['OTHER CHARGES', inv.otherCharges]]
      .filter(([, a]) => num(a) > 0).map(([l, a]) => ledger(l, a)),
    ...(num(inv.roundOff) !== 0 ? [ledger('ROUND OFF', inv.roundOff)] : []),
  ].join('');
  const totalQtyByUnit = items.reduce((map, i) => {
    const u = String(i.unit || 'Box').toUpperCase();
    map[u] = (map[u] || 0) + num(i.quantity);
    return map;
  }, {});
  const totalQty = Object.entries(totalQtyByUnit).map(([u, q]) => `${qtyText(q)} ${esc(u)}`).join('<br>');

  // HSN-wise tax summary.
  const hsnMap = new Map();
  items.forEach((i) => {
    const key = `${i.hsnCode || '-'}|${num(i.gstPercentage)}`;
    const row = hsnMap.get(key) || { hsn: i.hsnCode || '-', rate: num(i.gstPercentage), taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    row.taxable += num(i.taxableAmount);
    row.cgst += num(i.cgst);
    row.sgst += num(i.sgst);
    row.igst += num(i.igst);
    hsnMap.set(key, row);
  });
  const hsnRows = [...hsnMap.values()];
  const sum = (k) => hsnRows.reduce((s, r) => s + r[k], 0);
  const taxTotal = isInter ? sum('igst') : sum('cgst') + sum('sgst');
  const hsnTable = isInter ? `
    <table class="hsn">
      <tr><th rowspan="2">HSN/SAC</th><th rowspan="2">Taxable<br>Value</th><th colspan="2">Integrated Tax</th><th rowspan="2">Total<br>Tax Amount</th></tr>
      <tr><th>Rate</th><th>Amount</th></tr>
      ${hsnRows.map((r) => `<tr><td>${esc(r.hsn)}</td><td class="r">${money(r.taxable)}</td><td class="c">${pct(r.rate)}</td><td class="r">${money(r.igst)}</td><td class="r">${money(r.igst)}</td></tr>`).join('')}
      <tr class="b"><td class="r">Total</td><td class="r">${money(sum('taxable'))}</td><td></td><td class="r">${money(sum('igst'))}</td><td class="r">${money(sum('igst'))}</td></tr>
    </table>` : `
    <table class="hsn">
      <tr><th rowspan="2">HSN/SAC</th><th rowspan="2">Taxable<br>Value</th><th colspan="2">CGST</th><th colspan="2">SGST/UTGST</th><th rowspan="2">Total<br>Tax Amount</th></tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>
      ${hsnRows.map((r) => `<tr><td>${esc(r.hsn)}</td><td class="r">${money(r.taxable)}</td><td class="c">${pct(r.rate / 2)}</td><td class="r">${money(r.cgst)}</td><td class="c">${pct(r.rate / 2)}</td><td class="r">${money(r.sgst)}</td><td class="r">${money(r.cgst + r.sgst)}</td></tr>`).join('')}
      <tr class="b"><td class="r">Total</td><td class="r">${money(sum('taxable'))}</td><td></td><td class="r">${money(sum('cgst'))}</td><td></td><td class="r">${money(sum('sgst'))}</td><td class="r">${money(sum('cgst') + sum('sgst'))}</td></tr>
    </table>`;

  const bank = company.bankName || company.bankAccountNumber
    ? `<div class="bank"><div class="u">Company's Bank Details</div>
        ${company.bankName ? `<div>Bank Name : <b>${esc(company.bankName)}</b></div>` : ''}
        ${company.bankAccountNumber ? `<div>A/c No. : <b>${esc(company.bankAccountNumber)}</b></div>` : ''}
        ${company.bankIfsc || company.bankBranch ? `<div>Branch &amp; IFS Code : <b>${esc(joinParts([company.bankBranch, company.bankIfsc], ' & '))}</b></div>` : ''}
      </div>` : '';

  const title = `Invoice-${inv.invoiceNumber}-${String(inv.buyerName || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 8.5pt; color: #000; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { text-align: center; font-size: 12pt; font-weight: 700; margin-bottom: 3px; }
  .frame { border: 1px solid #000; }
  .top { display: flex; border-bottom: 1px solid #000; }
  .left { width: 52%; border-right: 1px solid #000; }
  .right { width: 48%; }
  .seller, .party { padding: 4px 5px; border-bottom: 1px solid #000; }
  .party:last-child { border-bottom: 0; }
  .seller .nm, .party .nm { font-weight: 700; font-size: 9.5pt; }
  .lbl { font-size: 7.5pt; }
  table { width: 100%; border-collapse: collapse; }
  table.ref td { border-bottom: 1px solid #000; border-left: 1px solid #000; padding: 2px 4px; vertical-align: top; width: 50%; height: 30px; }
  table.ref tr td:first-child { border-left: 0; }
  table.ref tr:last-child td { border-bottom: 0; }
  table.ref td.tall { height: 48px; }
  table.ref .k { font-size: 7.5pt; }
  table.ref .v { font-weight: 700; }
  table.goods th { border-bottom: 1px solid #000; border-left: 1px solid #000; padding: 3px 3px; font-weight: 400; font-size: 7.5pt; text-align: center; }
  table.goods th:first-child, table.goods td:first-child { border-left: 0; }
  table.goods td { border-left: 1px solid #000; padding: 3px 4px; vertical-align: top; }
  table.goods tr.good td { padding-top: 5px; }
  table.goods tr.fill td { height: 30px; }
  table.goods tr.tot td { border-top: 1px solid #000; border-bottom: 1px solid #000; font-weight: 700; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b { font-weight: 700; }
  .sub { font-size: 7.5pt; font-style: italic; }
  .words { display: flex; justify-content: space-between; padding: 4px 5px; border-bottom: 1px solid #000; }
  .words .w { font-weight: 700; font-size: 9pt; }
  table.hsn th { border-bottom: 1px solid #000; border-left: 1px solid #000; padding: 2px 3px; font-weight: 400; font-size: 7.5pt; text-align: center; }
  table.hsn td { border-bottom: 1px solid #000; border-left: 1px solid #000; padding: 2px 4px; }
  table.hsn tr th:first-child, table.hsn tr td:first-child { border-left: 0; }
  table.hsn tr:first-child th:first-child { border-left: 0; }
  .taxwords { padding: 4px 5px; }
  .taxwords b { font-size: 9pt; }
  .bank { padding: 2px 5px 4px; margin-left: 52%; font-size: 8pt; }
  .bank .u { text-decoration: underline; }
  .foot { display: flex; border-top: 1px solid #000; }
  .decl { width: 52%; padding: 4px 5px; border-right: 1px solid #000; }
  .decl .u { text-decoration: underline; }
  .sign { width: 48%; padding: 4px 5px; text-align: right; display: flex; flex-direction: column; justify-content: space-between; min-height: 70px; }
  .note { text-align: center; font-size: 7.5pt; margin-top: 3px; }
  tr { page-break-inside: avoid; }
</style></head><body>
<h1>Tax Invoice</h1>
<div class="frame">
  <div class="top">
    <div class="left">
      <div class="seller">
        <div class="nm">${esc(sellerName)}</div>
        ${sellerAddress ? `<div>${lines(sellerAddress)}</div>` : ''}
        ${sellerGstin ? `<div>GSTIN/UIN: ${esc(sellerGstin)}</div>` : ''}
        ${sellerState || sellerCode ? `<div>State Name :&nbsp; ${esc(sellerState)}${sellerCode ? `, Code : ${esc(sellerCode)}` : ''}</div>` : ''}
      </div>
      ${partyBlock('Consignee (Ship to)', shipAddress)}
      ${partyBlock('Buyer (Bill to)', buyerAddress)}
    </div>
    <div class="right">${grid}</div>
  </div>
  <table class="goods">
    <thead><tr>
      <th style="width:4%">Sl<br>No.</th><th>Description of Goods</th><th style="width:9%">HSN/SAC</th><th style="width:11%">Part No.</th>
      <th style="width:9%">Quantity</th><th style="width:9%">Rate<br>(Incl. of Tax)</th><th style="width:8%">Rate</th><th style="width:5%">per</th><th style="width:11%">Amount</th>
    </tr></thead>
    <tbody>
      ${goodsRows}
      ${ledgerRows}
      <tr class="fill"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="tot"><td></td><td class="r">Total</td><td></td><td></td><td class="r">${totalQty}</td><td></td><td></td><td></td><td class="r">&#8377; ${money(inv.grandTotal)}</td></tr>
    </tbody>
  </table>
  <div class="words">
    <div><div class="lbl">Amount Chargeable (in words)</div><div class="w">${esc(inrWords(inv.grandTotal))}</div></div>
    <div class="lbl">E. &amp; O.E</div>
  </div>
  ${hsnTable}
  <div class="taxwords">Tax Amount (in words)&nbsp; : &nbsp;<b>${esc(inrWords(r2(taxTotal)))}</b></div>
  ${bank}
  <div class="foot">
    <div class="decl">
      <div class="u">Declaration</div>
      <div>We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
    </div>
    <div class="sign">
      <div class="b">for ${esc(sellerName)}</div>
      <div>Authorised Signatory</div>
    </div>
  </div>
</div>
<div class="note">This is a Computer Generated Invoice</div>
</body></html>`;
}
