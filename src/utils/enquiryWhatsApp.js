// Product enquiry -> WhatsApp, shared by the Product Enquiries page and the accounts popup.

// WhatsApp message: bold is *asterisks*; lines with no value are left out.
// The image URL goes first so WhatsApp can show the picture as a link preview
// (a link cannot attach an image).
export const buildEnquiryMessage = (enquiry) => {
  const p = enquiry.productSnapshot || {};
  const lines = [];
  if (p.imageUrl) lines.push(p.imageUrl, '');
  if (p.name) lines.push(`*${String(p.name).toUpperCase()}*`);
  if (p.code) lines.push(`*Product Code* - ${p.code}`);
  if (p.colour) lines.push(`*Colour* - ${p.colour}`);
  if (p.dimension) lines.push(`*Dimension* - ${p.dimension}`);
  if (p.finish) lines.push(`*Finish* - ${p.finish}`);
  if (p.brand) lines.push(`*Brand* - ${p.brand}`);
  if (p.features) lines.push('*Features*', String(p.features).trim());
  if (Number(p.mrp) > 0) lines.push(`*MRP* - \u20B9 ${Number(p.mrp).toFixed(2)}`);
  if (p.knowMoreUrl) lines.push(`*Know More* - ${p.knowMoreUrl}`);
  if (Number(enquiry.quantity) > 0) {
    lines.push(`Qty: ${enquiry.quantity} box${Number(enquiry.sqft) > 0 ? ` (${enquiry.sqft} sq.ft)` : ''}`);
  }
  if (enquiry.customerName) lines.push(`Customer: ${enquiry.customerName}`);
  if (enquiry.reply?.repliedAt) lines.push('', `*Reply* - ${replySummary(enquiry.reply)}`);
  return lines.join('\n');
};

// Accounts' reply: labels and a one-line summary, shared by accounts and sales screens.
export const AVAILABILITY = {
  in_stock: { label: 'Available', color: 'green' },
  partial: { label: 'Partly available', color: 'gold' },
  on_order: { label: 'On order', color: 'blue' },
  out_of_stock: { label: 'Out of stock', color: 'red' },
  discontinued: { label: 'Discontinued', color: 'default' },
};
// What accounts can answer now ("Partly available" needed a different quantity, which accounts no longer sets).
export const REPLY_CHOICES = ['in_stock', 'on_order', 'out_of_stock', 'discontinued'];
export const PRICE_UNITS = { box: 'box', sqft: 'sq.ft', piece: 'pc', unit: 'unit' };
export const deliveryDateText = (value) => new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const inr = (v) => `\u20B9${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export function replySummary(reply = {}) {
  return [AVAILABILITY[reply.availability]?.label || 'Answered', replyDetails(reply)].filter(Boolean).join(' · ');
}
// Qty, price, delivery and note, without the availability label.
export function replyDetails(reply = {}) {
  const parts = [];
  if (Number(reply.availableQty) > 0) parts.push(`${reply.availableQty} box available`);
  if (Number(reply.price) > 0) parts.push(`${inr(reply.price)} / ${PRICE_UNITS[reply.priceUnit] || 'box'}`);
  if (reply.deliveryDate) parts.push(`delivery by ${deliveryDateText(reply.deliveryDate)}`);
  else if (Number(reply.deliveryDays) > 0) parts.push(`delivery in ${reply.deliveryDays} day${Number(reply.deliveryDays) === 1 ? '' : 's'}`);
  if (reply.note) parts.push(reply.note);
  return parts.join(' · ');
}

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / blocked clipboard: hidden textarea + execCommand.
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
};

/**
 * Opens WhatsApp for an enquiry. Call straight from a click handler so the browser
 * allows the new tab.
 * - With a saved group invite link: opens that group and copies the message, so the
 *   accountant only pastes (WhatsApp links cannot pre-fill text into a group).
 * - Without one: opens WhatsApp with the message filled in; the accountant picks the group.
 * Returns 'group-copied', 'group-not-copied' or 'picker'.
 */
export const sendEnquiryToWhatsApp = async (enquiry, groupLink) => {
  const text = buildEnquiryMessage(enquiry);
  if (groupLink) {
    // Start copying before the new tab takes focus; the clipboard needs a focused page.
    const copying = copyText(text);
    window.open(groupLink, '_blank', 'noopener,noreferrer');
    return (await copying) ? 'group-copied' : 'group-not-copied';
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  return 'picker';
};

export const whatsappResultMessage = (result) => ({
  'group-copied': 'WhatsApp group opened. Message copied: paste it in the group (Ctrl+V) and send.',
  'group-not-copied': 'WhatsApp group opened, but the message could not be copied. Use "Copy message" and paste it.',
  picker: 'WhatsApp opened with the message: choose the group and send.',
}[result] || '');
