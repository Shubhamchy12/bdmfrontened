// Product codes are saved as "<location> <code>", e.g. "KCT-3 BDM-134" (where the product is
// kept, then its code). The last word is the product code; anything before it is the location.
// Display only: the saved code is unchanged, so search, quotations and imports keep working.
export function splitProductCode(raw) {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  const cut = text.lastIndexOf(' ');
  if (cut < 0) return { code: text, location: '' };
  return { code: text.slice(cut + 1), location: text.slice(0, cut).replace(/-+$/, '') };
}
