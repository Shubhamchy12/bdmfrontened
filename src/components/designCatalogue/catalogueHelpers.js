// Pure helpers for the "Design Catalogue PDF (With Images)" import.
// No React and no network calls, so the rules here are easy to read and test.

export const UNITS = ['Sq Ft', 'Sq Mtr', 'Piece', 'Box', 'Nos'];
export const GST_OPTIONS = ['0', '5', '12', '18', '28'];
export const MAX_IMAGES = 10;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// A draft carrying any of these flags must be ticked as "checked" before it can be saved.
export const REVIEW_FLAGS = new Set(['placeholder_name', 'name_missing', 'low_name_confidence', 'room_pairing_unverified', 'room_name_mismatch']);

// Card fields that start from the "defaults for all designs" panel.
export const BATCH_FIELDS = [
  'collection', 'size', 'thickness', 'color', 'grade', 'tile_type', 'application',
  'pcs_per_box', 'sqft_per_box', 'weight_per_box', 'mrp', 'gst_percent', 'unit', 'opening_stock',
];

export const lower = (s) => String(s || '').trim().toLowerCase();

// Same arithmetic as the Add Product form, so box coverage matches what staff would get by hand.
export function calcSqftPerBox(size, pcsPerBox) {
  if (!size) return '';
  const m = String(size).toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x\u00d7]\s*(\d+(?:\.\d+)?)/);
  const pcs = parseFloat(pcsPerBox);
  if (!m || !pcs || pcs <= 0) return '';
  const w = parseFloat(m[1]);
  const h = parseFloat(m[2]);
  if (!w || !h) return '';
  return (((w / 304.8) * (h / 304.8)) * pcs).toFixed(2);
}

/** Find the suggested Category / Sub-category / Brand by name. Never creates anything. */
export function suggestTaxonomy(tax) {
  const cats = (tax.categories || []).filter((c) => lower(c.name) === 'wall decor & art');
  const sub = (tax.subCategories || []).find((s) => lower(s.name) === 'wall art' && cats.some((c) => String(c._id) === String(s.parent_id)));
  const category = cats.find((c) => String(c._id) === String(sub?.parent_id)) || cats[0] || null;
  const brand = (tax.brands || []).find((b) => lower(b.name) === 'bishnoi') || null;
  return {
    category_id: category?._id || '',
    sub_category_id: sub?._id || '',
    brand_id: brand?._id || '',
    found: { category: !!category, sub: !!sub, brand: !!brand },
  };
}

export function makeBatch(defaults = {}, tax = {}) {
  const t = suggestTaxonomy(tax);
  const str = (v) => (v === undefined || v === null ? '' : String(v));
  return {
    product_type: 'tiles',
    category_id: t.category_id,
    sub_category_id: t.sub_category_id,
    brand_id: t.brand_id,
    unit: 'Box',
    gst_percent: '18',
    // Read from the PDF. Never guessed: a wrong size is worse than an empty one.
    collection: str(defaults.collection),
    size: str(defaults.size),
    thickness: str(defaults.thickness),
    color: '',
    grade: '',
    tile_type: '',
    application: '',
    pcs_per_box: str(defaults.pcs_per_box),
    sqft_per_box: str(defaults.sqft_per_box),
    weight_per_box: str(defaults.weight_per_box),
    mrp: '0',
    opening_stock: '0',
    warehouse_id: '',
    _found: t.found,
  };
}

export const needsReview = (card) => (card.flags || []).some((f) => REVIEW_FLAGS.has(f.code));

export function makeCard(draft, batch) {
  const base = {};
  BATCH_FIELDS.forEach((k) => { base[k] = batch[k] ?? ''; });
  const name = draft.fields?.name || '';
  // Values printed on this design's own page win over the shared defaults, and stay put when
  // a default is changed (they count as the design's own value).
  const own = {};
  ['size', 'thickness', 'collection'].forEach((k) => { if (draft.fields?.[k]) own[k] = String(draft.fields[k]); });
  const sizeSqft = own.size ? calcSqftPerBox(own.size, base.pcs_per_box) : '';
  return {
    id: draft.id,
    pages: draft.pages,
    flags: draft.flags || [],
    ...base,
    ...own,
    ...(sizeSqft ? { sqft_per_box: sizeSqft } : {}),
    name,
    design: draft.fields?.design || name,
    surface: draft.fields?.surface || '',
    description: draft.fields?.description || '',
    images: (draft.images || []).map((i) => ({ id: i.id, kind: i.kind, label: i.label })),
    removed: [],
    included: true,
    reviewed: !(draft.flags || []).some((f) => REVIEW_FLAGS.has(f.code)),
    touched: Object.fromEntries(Object.keys(own).map((k) => [k, true])),
    status: 'idle', // idle | saving | saved | error
    error: '',
    savedCode: '',
  };
}

/** Change one field on a card, keeping name -> design and size/pieces -> sqft in step. */
export function applyField(card, key, value, touch = true) {
  const next = { ...card, [key]: value };
  if (touch) next.touched = { ...card.touched, [key]: true };
  if (key === 'name' && !next.touched.design) next.design = value;
  if ((key === 'size' || key === 'pcs_per_box') && !next.touched.sqft_per_box) {
    const sq = calcSqftPerBox(next.size, next.pcs_per_box);
    if (sq !== '') next.sqft_per_box = sq;
  }
  return next;
}

const isBlank = (v) => v === '' || v === null || v === undefined;
const badNumber = (v, max) => !isBlank(v) && (!Number.isFinite(Number(v)) || Number(v) < 0 || (max !== undefined && Number(v) > max));

/** Problems that stop a design being saved. Empty array = ready. */
export function cardProblems(card, { dupInfo, nameCount, hasWarehouse }) {
  const out = [];
  if (!String(card.name || '').trim()) out.push('Enter the product name.');
  if (dupInfo) out.push(`A product named "${card.name.trim()}" already exists${dupInfo.code ? ` (${dupInfo.code})` : ''}. Rename this design or exclude it.`);
  if (nameCount > 1) out.push('Another design in this import has the same name. Rename one of them.');
  if (needsReview(card) && !card.reviewed) out.push('Check the details marked above, then tick "I have checked this design".');
  if (!card.images.length) out.push('Add at least one image.');
  if (badNumber(card.pcs_per_box)) out.push('Pieces per box must be 0 or more.');
  if (badNumber(card.sqft_per_box)) out.push('Sqft per box must be 0 or more.');
  if (badNumber(card.weight_per_box)) out.push('Weight per box must be 0 or more.');
  if (badNumber(card.mrp)) out.push('Price must be 0 or more.');
  if (badNumber(card.gst_percent, 28)) out.push('GST must be between 0 and 28.');
  if (badNumber(card.opening_stock)) out.push('Opening stock must be 0 or more.');
  else if (Number(card.opening_stock) > 0 && !hasWarehouse) out.push('Choose a warehouse (in the defaults panel) for the opening stock.');
  if (!card.unit) out.push('Choose a unit.');
  return out;
}

/** Problems with the shared defaults (category, brand and so on). */
export function batchProblems(batch, subCategoriesOfCategory) {
  const out = [];
  if (!batch.product_type) out.push('Choose the product type.');
  if (!batch.category_id) out.push('Choose the category.');
  if (batch.category_id && subCategoriesOfCategory.length > 0 && !batch.sub_category_id) out.push('Choose the sub-category.');
  if (!batch.brand_id) out.push('Choose the brand.');
  return out;
}

/** The exact payload shape the Add Product form passes to productApi.save. */
export function buildProductPayload(card, batch, imageUrls) {
  const num = (v) => (isBlank(v) ? null : parseFloat(v));
  const payload = {
    name: card.name.trim(),
    alias: '',
    brand_id: batch.brand_id || null,
    category_id: batch.category_id || null,
    sub_category_id: batch.sub_category_id || null,
    unit: card.unit,
    gst_percent: parseFloat(card.gst_percent) || 18,
    description: card.description || '',
    hsn_code: '',
    size: card.size || '',
    finish: '',
    color: card.color || '',
    surface: card.surface || '',
    thickness: card.thickness || '',
    grade: card.grade || '',
    tile_type: card.tile_type || '',
    application: card.application || '',
    anti_skid: '',
    origin: '',
    manufacturer: '',
    barcode: '',
    design: (card.design || card.name).trim(),
    collection: card.collection || '',
    pcs_per_box: num(card.pcs_per_box) || null,
    sqft_per_box: num(card.sqft_per_box) || null,
    weight_per_box: num(card.weight_per_box) || null,
    purchase_price: 0,
    mrp: parseFloat(card.mrp) || 0,
    min_stock_level: null,
    reorder_level: null,
    is_active: true,
    sales_type: 'Regular Sale',
    product_type: 'Regular Product',
    new_arrival: false,
    featured: false,
    category_type: batch.product_type,
    attributes: {},
    image_urls: imageUrls,
    imageFiles: [],
  };
  const stock = Number(card.opening_stock);
  if (!isBlank(card.opening_stock) && stock > 0) {
    payload.opening_stock = stock;
    payload.warehouse_id = batch.warehouse_id;
  }
  return payload;
}
