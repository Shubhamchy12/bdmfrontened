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
  return {
    pcsPerBox: pick(['piecesPerBox', 'pcsPerBox', 'pcs_per_box', 'pieces_per_box', 'piecesPerbox', 'pcsBox', 'pkg']),
    sqftPerBox: pick(['sqftPerBox', 'sqft_per_box', 'sqFtPerBox', 'coveragePerBox', 'boxCoverage', 'coverage_per_box', 'coverage']),
  };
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
