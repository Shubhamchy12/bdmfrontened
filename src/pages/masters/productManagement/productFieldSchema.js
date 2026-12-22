// Field definitions for the Product Management form.
//
// The product type chosen in Step 1 decides which specification fields the form shows.
// Each field says where its value lives:
//   storeIn: 'column'      → a fixed product field (size, finish, colour, ...)
//   storeIn: 'attributes'  → a type-specific value kept in the product's specifications
// `section` groups fields under a heading; `required` blocks saving when empty.

const TILE_SIZES = [
  '300x300', '300x450', '300x600', '400x400', '450x900',
  '600x600', '600x1200', '800x800', '800x1600',
  '1000x1000', '1200x1200', '1200x2400', '800x2400', '1200x1800', '400x1200', '300x900', '300x1200', '75x300', '75x150', '200x200',
]
const TILE_FINISHES = ['Glossy', 'Matte', 'Satin', 'Anti-Skid', 'Polished', 'Rustic', 'Textured', 'Natural', 'Carving', 'Sugar', 'Lapato', 'High Gloss']
const STONE_FINISHES = ['Polished', 'Honed', 'Flamed', 'Leather', 'Brushed', 'Sandblasted', 'Natural', 'Lappato']
const SURFACES = ['Polished', 'Unpolished', 'Matt', 'Glossy', 'Rough', 'Structured']
const GRADES = ['A', 'B', 'C']
const TILE_TYPES = ['Floor Tile', 'Wall Tile', 'Floor & Wall', 'Outdoor', 'Pool Tile', 'Mosaic', 'Subway', 'Ceramic', 'Vitrified', 'GVT', 'PGVT', 'Double Charge', 'Full Body', 'Porcelain']
const APPLICATIONS = ['Living Room', 'Bedroom', 'Bathroom', 'Kitchen', 'Outdoor', 'Commercial', 'Swimming Pool', 'Floor', 'Wall', 'Parking', 'Elevation']
const ANTI_SKIDS = ['R9', 'R10', 'R11', 'R12', 'R13', 'Non Slip', 'Normal']
const ORIGINS = ['India', 'Italy', 'Spain', 'China', 'Portugal', 'Brazil', 'Turkey', 'UAE', 'Vietnam', 'Indonesia']
const STONE_FORMS = ['Slab', 'Tile', 'Cut to Size', 'Block']

const col = (key, label, extra = {}) => ({ key, label, storeIn: 'column', ...extra })
const attr = (key, label, extra = {}) => ({ key, label, storeIn: 'attributes', ...extra })
const num = { type: 'number' }

export const PRODUCT_FIELD_SCHEMA = {
  tiles: [
    col('size', 'Tile Size', { options: TILE_SIZES, section: 'Size & Finish', placeholder: 'e.g. 600x1200' }),
    col('finish', 'Finish', { options: TILE_FINISHES, section: 'Size & Finish' }),
    col('surface', 'Surface', { options: SURFACES, section: 'Size & Finish' }),
    col('thickness', 'Thickness', { options: ['6mm', '8mm', '9mm', '10mm', '12mm', '15mm', '20mm'], section: 'Size & Finish' }),
    col('color', 'Colour', { section: 'Size & Finish' }),
    col('grade', 'Grade', { options: GRADES, section: 'Size & Finish' }),
    col('tile_type', 'Tile Type', { options: TILE_TYPES, section: 'Size & Finish' }),
    col('application', 'Application', { options: APPLICATIONS, section: 'Size & Finish' }),
    col('anti_skid', 'Anti Skid', { options: ANTI_SKIDS, section: 'Size & Finish' }),
    col('origin', 'Origin', { options: ORIGINS, section: 'Size & Finish' }),
    attr('piece_length_mm', 'Piece Length', { ...num, unit: 'mm', section: 'Piece Dimensions' }),
    attr('piece_width_mm', 'Piece Width', { ...num, unit: 'mm', section: 'Piece Dimensions' }),
    attr('area_per_piece_sqft', 'Area / Piece', { ...num, unit: 'sqft', section: 'Piece Dimensions', placeholder: 'auto-calculated' }),
    attr('water_absorption', 'Water Absorption', { section: 'Piece Dimensions', placeholder: 'e.g. <0.5%' }),
    attr('breaking_strength', 'Breaking Strength', { section: 'Piece Dimensions', placeholder: 'e.g. 2000N' }),
    col('design', 'Design', { section: 'Packing & Collection' }),
    col('collection', 'Collection', { section: 'Packing & Collection' }),
    col('pcs_per_box', 'Pcs / Box', { ...num, section: 'Packing & Collection' }),
    col('sqft_per_box', 'Sqft / Box', { ...num, unit: 'sqft', section: 'Packing & Collection', placeholder: 'auto-calculated' }),
    col('weight_per_box', 'Weight / Box', { ...num, unit: 'kg', section: 'Packing & Collection' }),
    attr('boxes_per_pallet', 'Boxes / Pallet', { ...num, section: 'Packing & Collection' }),
    attr('sqft_per_pallet', 'Sqft / Pallet', { ...num, unit: 'sqft', section: 'Packing & Collection', placeholder: 'auto-calculated' }),
  ],
  granite: [
    col('tile_type', 'Product Form', { options: STONE_FORMS, section: 'Stone Details' }),
    col('finish', 'Finish', { options: STONE_FINISHES, section: 'Stone Details' }),
    col('color', 'Colour', { section: 'Stone Details' }),
    col('thickness', 'Thickness', { options: ['15mm', '16mm', '18mm', '20mm', '25mm', '30mm'], section: 'Stone Details', placeholder: 'e.g. 18mm' }),
    col('grade', 'Grade', { options: GRADES, section: 'Stone Details' }),
    col('origin', 'Origin', { options: ORIGINS, section: 'Stone Details' }),
    col('application', 'Application', { options: APPLICATIONS, section: 'Stone Details' }),
    attr('length_mm', 'Length', { ...num, unit: 'mm', section: 'Slab Dimensions' }),
    attr('width_mm', 'Width', { ...num, unit: 'mm', section: 'Slab Dimensions' }),
    attr('area_per_piece', 'Area / Piece', { ...num, unit: 'sqft', section: 'Slab Dimensions', placeholder: 'auto-calculated' }),
    attr('density', 'Density', { ...num, unit: 'kg/m³', section: 'Slab Dimensions', placeholder: '2700' }),
    attr('pcs_per_crate', 'Pcs / Crate', { ...num, section: 'Packing' }),
    attr('sqft_per_crate', 'Sqft / Crate', { ...num, unit: 'sqft', section: 'Packing', placeholder: 'auto-calculated' }),
    attr('weight_per_crate', 'Weight / Crate', { ...num, unit: 'kg', section: 'Packing', placeholder: 'auto-calculated' }),
    col('design', 'Design', { section: 'Packing' }),
    col('collection', 'Collection', { section: 'Packing' }),
  ],
  stone_block: [
    col('tile_type', 'Stone Type', { options: ['Granite', 'Marble', 'Sandstone', 'Limestone', 'Quartzite'], section: 'Block Details' }),
    col('color', 'Colour', { section: 'Block Details' }),
    col('grade', 'Grade', { options: GRADES, section: 'Block Details' }),
    col('origin', 'Origin', { options: ORIGINS, section: 'Block Details' }),
    attr('quarry', 'Quarry', { section: 'Block Details' }),
    attr('gross_length_mm', 'Gross Length', { ...num, unit: 'mm', section: 'Gross Dimensions' }),
    attr('gross_width_mm', 'Gross Width', { ...num, unit: 'mm', section: 'Gross Dimensions' }),
    attr('gross_height_mm', 'Gross Height', { ...num, unit: 'mm', section: 'Gross Dimensions' }),
    attr('gross_cbm', 'Gross CBM', { ...num, unit: 'm³', section: 'Gross Dimensions', placeholder: 'auto-calculated' }),
    attr('gross_weight_tons', 'Gross Weight', { ...num, unit: 'tons', section: 'Gross Dimensions', placeholder: 'auto-calculated' }),
    attr('net_length_mm', 'Net Length', { ...num, unit: 'mm', section: 'Net Dimensions' }),
    attr('net_width_mm', 'Net Width', { ...num, unit: 'mm', section: 'Net Dimensions' }),
    attr('net_height_mm', 'Net Height', { ...num, unit: 'mm', section: 'Net Dimensions' }),
    attr('net_cbm', 'Net CBM', { ...num, unit: 'm³', section: 'Net Dimensions', placeholder: 'auto-calculated' }),
    attr('net_weight_tons', 'Net Weight', { ...num, unit: 'tons', section: 'Net Dimensions', placeholder: 'auto-calculated' }),
    attr('density', 'Density', { ...num, unit: 'kg/m³', section: 'Net Dimensions', placeholder: '2700' }),
  ],
  sanitaryware: [
    col('tile_type', 'Item Type', { options: ['Wash Basin', 'Water Closet', 'Urinal', 'Bathtub', 'Faucet', 'Shower', 'Cistern', 'Accessory'], section: 'Item Details' }),
    col('color', 'Colour', { section: 'Item Details' }),
    col('finish', 'Finish', { options: ['Glossy', 'Matte', 'Chrome', 'Brushed', 'Gold', 'Black'], section: 'Item Details' }),
    col('size', 'Size', { section: 'Item Details', placeholder: 'e.g. 600x400' }),
    attr('material', 'Material', { options: ['Ceramic', 'Vitreous China', 'Brass', 'Stainless Steel', 'Acrylic', 'PVC'], section: 'Item Details' }),
    attr('mounting_type', 'Mounting Type', { options: ['Wall Mounted', 'Floor Mounted', 'Table Top', 'Under Counter', 'Pedestal'], section: 'Item Details' }),
    attr('warranty_years', 'Warranty', { ...num, unit: 'years', section: 'Item Details' }),
    col('design', 'Design', { section: 'Packing' }),
    col('collection', 'Collection', { section: 'Packing' }),
    col('weight_per_box', 'Weight / Box', { ...num, unit: 'kg', section: 'Packing' }),
  ],
  blocks: [
    col('tile_type', 'Block Type', { options: ['AAC Block', 'Solid Block', 'Hollow Block', 'Fly Ash Brick', 'Red Brick', 'Paver'], section: 'Block Details' }),
    col('size', 'Size', { section: 'Block Details', placeholder: 'e.g. 600x200x150' }),
    col('grade', 'Grade', { options: GRADES, section: 'Block Details' }),
    attr('compressive_strength', 'Compressive Strength', { section: 'Block Details', placeholder: 'e.g. 4 N/mm²' }),
    attr('density', 'Density', { ...num, unit: 'kg/m³', section: 'Block Details' }),
    attr('pcs_per_cbm', 'Pcs / CBM', { ...num, section: 'Packing' }),
    col('weight_per_box', 'Weight / Piece', { ...num, unit: 'kg', section: 'Packing' }),
  ],
  non_sanitary: [
    col('tile_type', 'Item Type', { section: 'Item Details' }),
    col('size', 'Size / Pack Size', { section: 'Item Details' }),
    col('color', 'Colour', { section: 'Item Details' }),
    attr('material', 'Material', { section: 'Item Details' }),
    col('weight_per_box', 'Weight / Unit', { ...num, unit: 'kg', section: 'Item Details' }),
  ],
  other: [
    col('size', 'Size', { section: 'Item Details' }),
    col('color', 'Colour', { section: 'Item Details' }),
    col('finish', 'Finish', { section: 'Item Details' }),
    col('weight_per_box', 'Weight / Unit', { ...num, unit: 'kg', section: 'Item Details' }),
  ],
}
PRODUCT_FIELD_SCHEMA.marble = PRODUCT_FIELD_SCHEMA.granite

const TYPE_LABELS = {
  tiles: 'Tiles',
  granite: 'Granite',
  marble: 'Marble',
  stone_block: 'Natural Stone Block',
  sanitaryware: 'Sanitaryware',
  blocks: 'Blocks & Bricks',
  non_sanitary: 'Building Material',
  other: 'Other Product',
}
const SHORT_LABELS = {
  tiles: 'tile', granite: 'granite', marble: 'marble', stone_block: 'stone block',
  sanitaryware: 'sanitaryware', blocks: 'block', non_sanitary: 'material', other: 'product',
}

export const PRODUCT_TYPES = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))

export const CATEGORY_DEFAULT_UNIT = {
  tiles: 'Box',
  granite: 'Sq Ft',
  marble: 'Sq Ft',
  stone_block: 'Nos',
  sanitaryware: 'Piece',
  blocks: 'Nos',
  non_sanitary: 'Nos',
  other: 'Nos',
}

// Guess the product type from category / sub-category names.
const MATCHERS = [
  ['stone_block', /\bblock(s)?\b.*\b(stone|granite|marble)|\b(stone|granite|marble)\b.*\bblock/i],
  ['granite', /granite/i],
  ['marble', /marble|onyx|travertine/i],
  ['tiles', /tile|vitrified|ceramic|gvt|pgvt|porcelain|mosaic|double charge|full body/i],
  ['sanitaryware', /sanitary|basin|closet|faucet|tap|shower|bath|urinal|cistern/i],
  ['blocks', /\bblock|brick|aac|paver/i],
  ['non_sanitary', /cement|sand|aggregate|steel|tmt|adhesive|grout|plumb|pipe|paint|hardware|electrical/i],
]
export function matchCategoryType(...names) {
  const text = names.filter(Boolean).join(' ')
  if (!text) return ''
  const hit = MATCHERS.find(([, re]) => re.test(text))
  return hit ? hit[0] : 'other'
}

export const fieldsForType = (type) => PRODUCT_FIELD_SCHEMA[type] || (type ? PRODUCT_FIELD_SCHEMA.other : [])
export const labelForType = (type) => TYPE_LABELS[type] || 'Product'
export const shortLabelForType = (type) => SHORT_LABELS[type] || 'product'
export const humanizeKey = (key) => String(key || '')
  .replace(/_/g, ' ')
  .replace(/\b(mm|cbm|sqft|kg)\b/gi, (m) => m.toUpperCase())
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^./, (c) => c.toUpperCase())
