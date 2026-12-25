// Pack info (pieces per box, sq.ft per box) for a product, whatever shape it arrives in.
//
// The Product model stores these as top-level `piecesPerBox` / `sqftPerBox` (the values
// Product Master shows as PCS / BOX and SQFT / BOX). Other responses and the Product Master
// page use different names (`pcs_per_box`, `pcsPerBox`, nested `packaging`, item-type
// attributes...), so every quotation screen reads pack info through `packOf`.
import api from '../config/api.js';

const positive = (value) => {
  if (value === null || value === undefined || value === '') return 0;
  const number = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''));
  return Number.isFinite(number) && number > 0 ? number : 0;
};
const firstPositive = (values) => {
  for (const value of values) {
    const number = positive(value);
    if (number > 0) return number;
  }
  return 0;
};
const objectOf = (value) => {
  if (!value || typeof value !== 'object') return {};
  if (value instanceof Map) return Object.fromEntries(value);
  return value;
};

/** { pcsPerBox, sqftPerBox } — numbers, 0 when unknown. */
export function packOf(product) {
  const p = objectOf(product);
  const sources = [
    p,
    objectOf(p.packing),
    objectOf(p.packaging),
    objectOf(p.pack),
    objectOf(p.specifications),
    objectOf(p.itemAttributes),
    objectOf(p.attributes),
  ];
  const pick = (keys) => firstPositive(sources.flatMap((source) => keys.map((key) => source[key])));
  let pcsPerBox = pick(['piecesPerBox', 'pcsPerBox', 'pcs_per_box', 'pieces_per_box', 'piecesPerbox', 'pcsBox', 'pkg']);
  let sqftPerBox = pick(['sqftPerBox', 'sqft_per_box', 'sqFtPerBox', 'coveragePerBox', 'boxCoverage', 'coverage_per_box', 'coverage']);
  // Product Master often leaves PCS / BOX and SQFT / BOX empty. Work them out from
  // what is there: "Pack of 18 Pcs" in the name, and the tile size (mm x mm) x pieces.
  if (!pcsPerBox) pcsPerBox = pcsFromName(p.itemName || p.productName || p.name);
  if (!sqftPerBox) {
    const sqftPerPiece = sqftFromTileSize(p.tileSize || p.size);
    if (sqftPerPiece > 0) sqftPerBox = Math.round(sqftPerPiece * (pcsPerBox || 1) * 100) / 100;
  }
  return { pcsPerBox, sqftPerBox };
}

// "1 Inch Extension Nipples (Pack of 18 Pcs)" -> 18; "Set of 4 Nos" -> 4; "12 Pcs" -> 12.
function pcsFromName(name) {
  const text = String(name || '');
  const match = text.match(/(?:pack|set|box)\s*of\s*(\d+(?:\.\d+)?)/i)
    || text.match(/(\d+(?:\.\d+)?)\s*(?:pcs|pc|pieces|piece|nos|no\.s)\b/i);
  return match ? positive(match[1]) : 0;
}

// Tile size in mm ("600x1200", "600 X 600 MM") -> sq.ft per piece. 1 sq.ft = 92903.04 mm².
// Sizes given in inches ("24x48 in") or feet ("2x4 ft") are converted too.
function sqftFromTileSize(size) {
  const text = String(size || '').toLowerCase();
  const match = text.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!(a > 0 && b > 0)) return 0;
  if (/\b(ft|feet)\b/.test(text)) return a * b;
  if (/\b(in|inch|inches)\b|"/.test(text)) return (a * b) / 144;
  if (/\bcm\b/.test(text)) return (a * 10 * b * 10) / 92903.04;
  return (a * b) / 92903.04; // default: millimetres
}

/** True when both pack values are known. */
export const hasFullPack = (pack) => positive(pack?.pcsPerBox) > 0 && positive(pack?.sqftPerBox) > 0;

// GET /products/:id is served by the deployed backend and returns the full product document,
// the same data Product Master reads. Cached per id for the session.
const productCache = new Map();
export function fetchProductDetails(id) {
  const key = String(id || '');
  if (!key) return Promise.resolve(null);
  if (!productCache.has(key)) {
    const request = api.get(`/products/${key}`, { silent: true })
      .then((response) => response?.data || null)
      .catch(() => {
        productCache.delete(key);   // allow a retry later
        return null;
      });
    productCache.set(key, request);
  }
  return productCache.get(key);
}
