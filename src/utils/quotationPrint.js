import getImageUrl from './imageUrl.js';
import { packOf } from './productPack.js';
import { QUOTATION_TERMS, extraQuotationTerms } from './quotationTerms.js';

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const below100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const below1000 = (n) => {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? below100(rest) : ''].filter(Boolean).join(' ');
};

// Indian numbering (crore / lakh / thousand). Example: 1234567.5 -> "Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only".
export function amountInWords(amount) {
  const value = Math.abs(Number(amount) || 0);
  let rupees = Math.floor(value);
  let paise = Math.round((value - rupees) * 100);
  if (paise === 100) { rupees += 1; paise = 0; }
  const parts = [];
  let rest = rupees;
  const crore = Math.floor(rest / 10000000); rest %= 10000000;
  const lakh = Math.floor(rest / 100000); rest %= 100000;
  const thousand = Math.floor(rest / 1000); rest %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  const rupeeWords = parts.length ? parts.join(' ') : 'Zero';
  const paiseWords = paise ? ` and ${below100(paise)} Paise` : '';
  return `Rupees ${rupeeWords}${paiseWords} Only`;
}

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const money = (value) => num(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (value) => num(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const dateText = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const joinParts = (parts, sep = ', ') => parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(sep);
const lines = (value) => esc(value).replace(/\r?\n/g, '<br>');

function pickCompany(branch) {
  const list = Array.isArray(branch?.companies) ? branch.companies.filter((c) => c && typeof c === 'object') : [];
  const active = list.filter((c) => c.status !== 'inactive');
  const pool = active.length ? active : list;
  return pool.find((c) => c.isDefault) || pool[0] || null;
}

// Builds the complete printable HTML document for a quotation (A4 portrait).
export function buildQuotationPrintHtml(q) {
  const branch = q.branch && typeof q.branch === 'object' ? q.branch : {};
  const company = pickCompany(branch) || {};
  const dealer = q.dealer && typeof q.dealer === 'object' ? q.dealer : {};
  const items = Array.isArray(q.items) ? q.items : [];

  const companyName = company.tradeName || company.legalName || branch.legalName || branch.name || 'BDM Tiles';
  const legalLine = company.legalName && company.legalName !== companyName ? company.legalName : '';
  const branchAddress = joinParts([branch.address, branch.city, branch.state, branch.pinCode]) ||
    joinParts([company.address, company.city, company.state, company.pinCode]);
  const phone = branch.phone || company.phone;
  const email = branch.email || company.email;
  const gstin = company.gstin || branch.gstin;
  const pan = company.pan || branch.pan;
  const website = company.website;
  const logoSrc = company.logoUrl || company.logo || branch.logo || '';
  const sellerState = branch.state || company.state;

  const isInter = items.some((i) => num(i.igst) > 0);
  const taxable = items.reduce((s, i) => s + num(i.taxableAmount), 0);
  const gross = items.reduce((s, i) => s + num(i.rate) * num(i.quantity), 0);
  const itemDiscountTotal = Math.max(0, gross - taxable);

  // Line amounts already include GST; the PDF shows no separate GST section.
  const itemsTotal = items.reduce((s, i) => s + num(i.totalAmount), 0);

  const charges = [
    ['Freight', q.freightCharges], ['Loading', q.loadingCharges],
    ['Installation', q.installationCharges], ['Other charges', q.otherCharges],
  ].filter(([, a]) => num(a) > 0);

  const billName = q.dealerName || dealer.businessName || q.customerName || '-';
  const billAddress = joinParts([dealer.address, dealer.city, dealer.state]) || q.customerAddress || '';
  const deliveryAddress = joinParts([q.customerAddress, q.deliveryLocation?.text, q.deliveryPincode ? `PIN ${q.deliveryPincode}` : '']);
  const showShip = Boolean(deliveryAddress) && deliveryAddress.trim() !== billAddress.trim();
  const placeOfSupply = dealer.state || (!isInter ? sellerState : '') || '';
  const mobile = q.customerPhone || dealer.mobile;
  const customerEmail = q.customerEmail || dealer.email;
  const customerType = q.customerType || (dealer._id || q.dealerCode ? 'dealer' : '');

  const kv = (label, value) => (value ? `<div><span class="k">${esc(label)}:</span> ${esc(value)}</div>` : '');

  // The PDF shows no discount and no GST, so each line shows its final price per unit
  // (amount / qty): Qty x Rate = Amount, and the per-piece / per-sq.ft rates follow from it.
  const finalRate = (item) => (num(item.quantity) > 0 ? num(item.totalAmount) / num(item.quantity) : num(item.rate));
  // Product picture: the one saved on the line, else the product's first image.
  const imageOf = (item) => {
    const p = item.product && typeof item.product === 'object' ? item.product : {};
    const src = item.productImage || (Array.isArray(p.images) ? p.images.find(Boolean) : '') || '';
    return src ? getImageUrl(src) : '';
  };
  // Sq.ft for a line: stored item.sqft, else boxes x SQFT / BOX, else the qty itself when the unit is sq.ft.
  const sqftInfo = (item) => {
    const p = item.product && typeof item.product === 'object' ? item.product : {};
    const perBox = packOf(p).sqftPerBox;
    const unit = String(item.unit || '').toLowerCase().replace(/[^a-z]/g, '');
    const isSqftUnit = ['sqft', 'sft', 'squarefeet', 'squarefoot'].includes(unit);
    let sqft = num(item.sqft);
    if (!(sqft > 0)) sqft = isSqftUnit ? num(item.quantity) : (perBox > 0 ? num(item.quantity) * perBox : 0);
    const rate = finalRate(item);
    const ratePerSqft = isSqftUnit ? rate : (perBox > 0 ? rate / perBox : 0);
    return { sqft, ratePerSqft, perBox };
  };
  const totalSqft = items.reduce((s, i) => s + sqftInfo(i).sqft, 0);
  // Piece and sq.ft prices are printed only when the customer asked for them
  // (the "Show Pc / Box price" / "Show Sq.ft price" buttons on the quotation).
  const showPc = q.priceDisplay?.pcPrice === true;
  const showSqft = q.priceDisplay?.sqftPrice === true;
  const pcInfo = (item) => {
    const p = item.product && typeof item.product === 'object' ? item.product : {};
    const perBox = packOf(p).pcsPerBox;
    return perBox > 0
      ? { pcs: num(item.quantity) * perBox, ratePerPc: finalRate(item) / perBox, perBox }
      : { pcs: 0, ratePerPc: 0, perBox: 0 };
  };

  const rows = items.map((item, idx) => {
    const p = item.product && typeof item.product === 'object' ? item.product : {};
    const { sqft, ratePerSqft, perBox } = sqftInfo(item);
    const pc = pcInfo(item);
    const sub = joinParts([p.tileSize, p.finish, item.shade, p.brand?.name], ' · ');
    const img = imageOf(item);
    return `<tr>
      <td class="c">${idx + 1}</td>
      <td class="c">${img ? `<img class="pimg" src="${esc(img)}" alt="" crossorigin="anonymous" onerror="this.style.display='none'">` : '<div class="pimg none"></div>'}</td>
      <td class="b">${esc(item.productCode || p.productCode)}</td>
      <td><div class="pn">${esc(item.productName || p.itemName)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</td>
      <td class="r">${qty(item.quantity)}</td>
      <td class="c">${esc(item.unit)}</td>
      ${showPc ? `<td class="r">${pc.pcs > 0 ? qty(Math.round(pc.pcs * 100) / 100) : '-'}${pc.perBox > 0 ? `<div class="sub">${qty(pc.perBox)} / box</div>` : ''}</td>` : ''}
      ${showSqft ? `<td class="r">${sqft > 0 ? qty(Math.round(sqft * 100) / 100) : '-'}${perBox > 0 ? `<div class="sub">${qty(perBox)} / box</div>` : ''}</td>` : ''}
      <td class="r">${money(finalRate(item))}</td>
      ${showPc ? `<td class="r">${pc.ratePerPc > 0 ? money(pc.ratePerPc) : '-'}</td>` : ''}
      ${showSqft ? `<td class="r">${ratePerSqft > 0 ? money(ratePerSqft) : '-'}</td>` : ''}
      <td class="r b">${money(item.totalAmount)}</td>
    </tr>`;
  }).join('');

  const logoHtml = logoSrc
    ? `<img class="logo" src="${esc(getImageUrl(logoSrc))}" alt="" onerror="this.style.display='none'">`
    : '';
  const preparedBy = joinParts([q.createdBy?.name, q.createdBy?.phone], ' · ');
  const title = `Quotation-${q.quotationNumber}-${joinParts([billName]).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; color: #222; line-height: 1.35; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .head { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #FF5F03; padding-bottom: 10px; }
  .seller { display: flex; gap: 10px; align-items: flex-start; flex: 1; }
  .logo { max-width: 70px; max-height: 70px; object-fit: contain; }
  .co { font-size: 17pt; font-weight: 700; color: #111; line-height: 1.15; }
  .small { font-size: 8.5pt; color: #555; }
  .doc { text-align: right; min-width: 220px; }
  .doc .t { font-size: 20pt; font-weight: 700; color: #FF5F03; letter-spacing: 1px; }
  .doc div { font-size: 9pt; }
  .k { color: #777; }
  .parties { display: flex; gap: 10px; margin: 10px 0; }
  .box { flex: 1; border: 1px solid #ddd; border-radius: 3px; padding: 7px 9px; }
  .box h4 { font-size: 8pt; text-transform: uppercase; letter-spacing: .5px; color: #FF5F03; margin-bottom: 3px; }
  .box .nm { font-weight: 700; font-size: 10.5pt; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 4px; }
  table.items th { background: #f1f1f1; border: 1px solid #bbb; padding: 4px 3px; font-size: 7.5pt; text-transform: uppercase; color: #444; }
  table.items td { border: 1px solid #ccc; padding: 4px 4px; font-size: 8.5pt; vertical-align: top; }
  table.items thead { display: table-header-group; }
  table.items tr { page-break-inside: avoid; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .b { font-weight: 700; }
  .pn { font-weight: 700; } .sub { font-size: 7.5pt; color: #666; }
  .pimg { width: 48px; height: 48px; object-fit: cover; border: 1px solid #ddd; border-radius: 3px; display: block; margin: 0 auto; }
  .pimg.none { background: #f3f3f3; }
  table.items td.c { vertical-align: middle; }
  .below { display: flex; gap: 14px; margin-top: 10px; page-break-inside: avoid; }
  .left { flex: 1.2; } .right { flex: 1; }
  .sec { margin-bottom: 8px; } .sec h4 { font-size: 8pt; text-transform: uppercase; color: #FF5F03; margin-bottom: 2px; }
  .words { font-weight: 600; }
  .tot { border: 1px solid #ccc; }
  .row { display: flex; justify-content: space-between; padding: 3px 8px; font-size: 9pt; border-bottom: 1px solid #eee; }
  .grand { background: #FF5F03; color: #fff; font-weight: 700; font-size: 11pt; border: 0; padding: 6px 8px; }
  .foot { margin-top: 18px; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid; }
  .sign { text-align: right; } .sign .line { margin-top: 42px; border-top: 1px solid #555; padding-top: 3px; font-size: 8.5pt; }
  .note { text-align: center; font-size: 7.5pt; color: #888; margin-top: 10px; }
</style></head><body>
<div class="head">
  <div class="seller">${logoHtml}<div>
    <div class="co">${esc(companyName)}</div>
    ${legalLine ? `<div class="small">${esc(legalLine)}</div>` : ''}
    <div class="small"><strong>${esc(joinParts([branch.name, branch.branchCode ? `(${branch.branchCode})` : ''], ' '))}</strong></div>
    ${branchAddress ? `<div class="small">${esc(branchAddress)}</div>` : ''}
    <div class="small">${esc(joinParts([phone ? `Ph: ${phone}` : '', email ? `Email: ${email}` : '', website], '  |  '))}</div>
  </div></div>
  <div class="doc">
    <div class="t">QUOTATION</div>
    ${kv('Quotation No.', q.quotationNumber)}
    ${kv('Date', dateText(q.quotationDate))}
    ${kv('Valid Until', dateText(q.validUntil))}
    ${kv('Prepared by', preparedBy)}
    ${kv('Status', String(q.effectiveStatus || q.status || '').replace(/_/g, ' '))}
  </div>
</div>
<div class="parties">
  <div class="box"><h4>Bill To</h4>
    <div class="nm">${esc(billName)}</div>
    ${kv('Contact', q.customerName && q.customerName !== billName ? q.customerName : dealer.ownerName)}
    ${kv('Mobile', mobile)}${kv('Email', customerEmail)}
    ${billAddress ? `<div>${lines(billAddress)}</div>` : ''}
    ${kv('Customer Type', customerType ? customerType.charAt(0).toUpperCase() + customerType.slice(1) : '')}
  </div>
  ${showShip ? `<div class="box"><h4>Ship To / Delivery</h4>
    <div class="nm">${esc(billName)}</div>
    <div>${lines(deliveryAddress)}</div>
    ${num(q.deliveryDistanceKm) > 0 ? kv('Distance', `${qty(q.deliveryDistanceKm)} km`) : ''}
  </div>` : (num(q.deliveryDistanceKm) > 0 ? `<div class="box"><h4>Delivery</h4>${kv('Distance', `${qty(q.deliveryDistanceKm)} km`)}</div>` : '')}
</div>
<table class="items">
  <thead><tr>
    <th style="width:4%">S.No</th><th style="width:10%">Image</th><th style="width:11%">Product Code</th><th>Product Name / Description</th>
    <th style="width:6%">Qty</th><th style="width:5%">Unit</th>
    ${showPc ? '<th style="width:7%">Pcs</th>' : ''}${showSqft ? '<th style="width:8%">Sq.ft</th>' : ''}<th style="width:9%">Rate</th>
    ${showPc ? '<th style="width:8%">Rate / Pc</th>' : ''}${showSqft ? '<th style="width:8%">Rate / Sq.ft</th>' : ''}<th style="width:11%">Amount</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="below">
  <div class="left">
    <div class="sec"><h4>Amount in Words</h4><div class="words">${esc(amountInWords(q.grandTotal))}</div></div>
    <div class="sec"><h4>Terms &amp; Conditions</h4><ol class="small" style="margin:0;padding-left:16px">${QUOTATION_TERMS.map((t) => `<li style="margin-bottom:2px">${esc(t)}</li>`).join('')}</ol>
      ${extraQuotationTerms(q.termsAndConditions) ? `<div class="small" style="margin-top:4px"><strong>Additional terms:</strong><br>${lines(extraQuotationTerms(q.termsAndConditions))}</div>` : ''}</div>
    ${q.remarks ? `<div class="sec"><h4>Remarks</h4><div class="small">${lines(q.remarks)}</div></div>` : ''}
    ${company.bankName || company.bankAccountNumber ? `<div class="sec"><h4>Bank Details</h4><div class="small">${esc(joinParts([company.bankName, company.bankAccountNumber ? `A/c ${company.bankAccountNumber}` : '', company.bankIfsc ? `IFSC ${company.bankIfsc}` : '', company.bankBranch], ' | '))}</div></div>` : ''}
  </div>
  <div class="right"><div class="tot">
    ${showSqft && totalSqft > 0 ? `<div class="row"><span>Total Area</span><span>${qty(Math.round(totalSqft * 100) / 100)} sq.ft</span></div>` : ''}
    <div class="row"><span>Sub Total</span><span>${money(itemsTotal)}</span></div>
    ${charges.map(([label, amount]) => `<div class="row"><span>${label}</span><span>${money(amount)}</span></div>`).join('')}
    ${num(q.roundOff) !== 0 ? `<div class="row"><span>Round off</span><span>${money(q.roundOff)}</span></div>` : ''}
    <div class="row grand"><span>GRAND TOTAL</span><span>&#8377; ${money(q.grandTotal)}</span></div>
  </div></div>
</div>
<div class="foot">
  <div class="small">E. &amp; O.E.</div>
  <div class="sign"><div class="b">For ${esc(companyName)}</div><div class="line">Authorised Signatory</div></div>
</div>
<div class="note">This is a computer-generated quotation.</div>
</body></html>`;
}
