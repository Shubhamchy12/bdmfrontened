// Product table columns shared by Product Master and the quotation product browser, so both
// show the same columns, labels and cell values. Products here are in the Product Master
// (snake_case) shape produced by toPageProduct() in pages/masters/productManagement/productApi.js.
import { Package } from 'lucide-react';
import { resolveUploadUrl } from '../../config/api.js';
import { splitProductCode } from '../../utils/productCode.js';

export const ALL_COLUMNS = [
  { key: 'image', label: 'Image' },
  { key: 'code', label: 'Product Code' },
  { key: 'name', label: 'Product Name' },
  { key: 'owner', label: 'Owner' },
  { key: 'ownerCode', label: 'Owner Code' },
  { key: 'ownerType', label: 'Owner Type' },
  { key: 'addedBy', label: 'Added By (User)' },
  { key: 'brand', label: 'Brand' },
  { key: 'category', label: 'Category' },
  { key: 'subcategory', label: 'Uses' },
  { key: 'collection', label: 'Collection' },
  { key: 'size', label: 'Size' },
  { key: 'finish', label: 'Finish' },
  { key: 'surface', label: 'Surface' },
  { key: 'thickness', label: 'Thickness' },
  { key: 'tileType', label: 'Type' },
  { key: 'grade', label: 'Grade' },
  { key: 'packing', label: 'Packing' },
  { key: 'unit', label: 'Unit' },
  { key: 'gst', label: 'GST %' },
  { key: 'hsn', label: 'HSN Code' },
  { key: 'mrp', label: 'MRP' },
  { key: 'purchase', label: 'Purchase Price' },
  { key: 'retail', label: 'Retail Rate' },
  { key: 'wholesale', label: 'Wholesale Rate' },
  { key: 'status', label: 'Status' },
];
// Always visible to sales executives (and not switchable in the owner's dialog). Mirrors
// `locked` in BDMTILES-Backend/config/productColumns.js.
export const LOCKED_COLUMNS = ['code', 'name'];
export const COL_LABEL = Object.fromEntries(ALL_COLUMNS.map((c) => [c.key, c.label]));
export const COL_ALIGN = { packing: 'center', unit: 'center', gst: 'center', mrp: 'right', purchase: 'right', retail: 'right', wholesale: 'right' };
export const DEFAULT_COLS = ['image', 'code', 'name', 'owner', 'brand', 'category', 'subcategory', 'size', 'finish', 'unit', 'gst', 'mrp', 'status'];

export function creatorTypeOf(product = {}) {
  if (product.created_by_type) return product.created_by_type;

  const creatorRole = String(product.created_by?.role || '').toLowerCase();
  if (creatorRole.includes('retail')) return 'Retailer';
  if (creatorRole.includes('whole')) return 'Wholesaler';
  if (creatorRole.includes('admin')) return 'Admin';

  const companyType = String(product.company_id?.biz_type || '').toLowerCase();
  if (companyType.includes('retail')) return 'Retailer';
  if (companyType.includes('whole')) return 'Wholesaler';

  // RPD is a reliable RetailerApp legacy prefix. PRD is shared by Admin and
  // Wholesaler creation flows, so it must never be used to infer Admin.
  if (String(product.code || '').toUpperCase().startsWith('RPD-')) return 'Retailer';
  return 'Unknown';
}

export function creatorLabelOf(product = {}) {
  const type = creatorTypeOf(product);
  const name = String(product.created_by?.name || '').trim();
  return name ? `${type} · ${name}` : type;
}

const fmtP = (v) => {
  const n = parseFloat(v) || 0;
  return n > 0 ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—';
};

// Compact size like 600x1200x9MM (no spaces, lowercase x, MM suffix).
export const compactSize = (size) => (size
  ? `${String(size).trim().replace(/\s+/g, '').replace(/[×xX*]/g, 'x').replace(/mm$/i, '').replace(/[^0-9x.]/gi, '').replace(/x+$/, '')}MM`
  : '');

const dash = <span style={{ color: 'var(--text-light)', fontSize: 12 }}>—</span>;
const boxOr = (val) => (val ? <span className="pm-box">{val}</span> : dash);

/** The location part of the code ("KCT-3"), shown in its own column after Product Code. */
export function renderLocationCell(p) {
  const { location } = splitProductCode(p.code);
  return location
    ? <span className="pm-box" style={{ fontWeight: 700, color: '#0F2B5B' }}>{location}</span>
    : <span style={{ color: 'var(--text-muted)' }}>—</span>;
}

/**
 * Cell content for one column. `status` renders the read-only badge; Product Master
 * passes its own clickable Continue/Discontinue button instead where the user may edit.
 */
export function renderProductCell(key, p, { CheckIcon, CrossIcon } = {}) {
  const owner = p.company_id && typeof p.company_id === 'object' ? p.company_id : null;
  const addedBy = creatorTypeOf(p);
  const creatorName = String(p.created_by?.name || '').trim();
  const brandName = p.brand_name || p.brand_id?.name || '';
  const catName = p.category_name || p.category_id?.name || '';
  // "Uses" column: the sub-category, else the product's Uses / application area
  // (imported "Uses" values are stored as applicationArea).
  const subName = p.sub_category_name || p.sub_category_id?.name || p.application || '';
  const sizeVal = compactSize(p.size);
  const packing = [p.pcs_per_box ? `${p.pcs_per_box} pcs` : null, p.sqft_per_box ? `${parseFloat(p.sqft_per_box).toFixed(2)} sqft` : null].filter(Boolean).join(' · ');
  const thumb = (p.image_urls || []).filter(Boolean)[0];

  switch (key) {
    case 'image':
      return thumb
        ? <img className="pm-thumb" src={resolveUploadUrl(thumb)} alt="" />
        : <div className="pm-thumb" style={{ background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Package size={14} style={{ color: 'var(--text-light)' }} /></div>;
    case 'code': return <span className="pm-code">{splitProductCode(p.code).code || '—'}</span>;
    case 'name': return <span className="pm-name">{p.name || '—'}</span>;
    case 'owner':
      return (
        <span className="pm-box" style={{ maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-block' }} title={owner?.name || (p.is_platform_product ? '' : 'Own company')}>
          {owner?.name || (p.is_platform_product ? '—' : 'Own company')}
        </span>
      );
    case 'ownerCode': return boxOr(owner?.company_code);
    case 'ownerType': return boxOr(owner?.biz_type);
    case 'addedBy': return boxOr(creatorName || (addedBy !== 'Unknown' ? addedBy : ''));
    case 'brand': return boxOr(brandName);
    case 'category': return boxOr(catName);
    case 'subcategory': return boxOr(subName);
    case 'collection': return boxOr(p.collection);
    case 'size':
      return sizeVal
        ? <span className="pm-box pm-size">{sizeVal.split('x').map((part, pi, arr) => (
          <span key={pi}>{part}{pi < arr.length - 1 && <span className="pm-x">x</span>}</span>
        ))}</span>
        : dash;
    case 'finish': return boxOr(p.finish);
    case 'surface': return boxOr(p.surface);
    case 'thickness': return boxOr(p.thickness);
    case 'tileType': return boxOr(p.tile_type);
    case 'grade': return boxOr(p.grade);
    case 'packing': return boxOr(packing);
    case 'unit': return boxOr(p.unit);
    case 'gst': return boxOr(p.gst_percent != null ? `${p.gst_percent}%` : '');
    case 'hsn': return boxOr(p.hsn_code);
    case 'mrp': return fmtP(p.mrp) !== '—' ? <span className="pm-box">{fmtP(p.mrp)}</span> : dash;
    case 'purchase': return fmtP(p.purchase_price || p.purchase_rate) !== '—' ? <span className="pm-box">{fmtP(p.purchase_price || p.purchase_rate)}</span> : dash;
    case 'retail': return fmtP(p.retail_rate) !== '—' ? <span className="pm-box">{fmtP(p.retail_rate)}</span> : dash;
    case 'wholesale': return fmtP(p.wholesale_rate) !== '—' ? <span className="pm-box">{fmtP(p.wholesale_rate)}</span> : dash;
    case 'status': {
      const active = p.is_active !== false;
      return (
        <span className={`pm-status ${active ? 'on' : 'off'}`}>
          {active ? (CheckIcon && <CheckIcon size={11} />) : (CrossIcon && <CrossIcon size={11} />)}
          {active ? 'Active' : 'Inactive'}
        </span>
      );
    }
    default: return dash;
  }
}
