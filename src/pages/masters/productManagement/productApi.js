// Connects the Product Management page to this ERP's API.
//
// The page works with snake_case product objects (code, name, brand_id, image_urls…).
// The backend stores camelCase fields (productCode, itemName, brand, images…). The two
// mapping functions below are the only place that knows both shapes.
import api from '../../../config/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';

// ── Units: the form shows "Sq Ft", products have always been saved as "SqFt" ──
const UNIT_TO_FORM = { SqFt: 'Sq Ft', SqMtr: 'Sq Mtr' };
const UNIT_TO_API = { 'Sq Ft': 'SqFt', 'Sq Mtr': 'SqMtr' };
export const unitToForm = (unit) => UNIT_TO_FORM[unit] || unit || '';
const unitToApi = (unit) => UNIT_TO_API[unit] || unit;

const idOf = (value) => (value && typeof value === 'object' ? value._id : value) || '';
const refOf = (value) => (value && typeof value === 'object' ? { _id: value._id, name: value.name } : value || null);

/** Backend product → page product. */
export function toPageProduct(p = {}) {
  const specs = p.specifications && typeof p.specifications === 'object' ? p.specifications : {};
  return {
    _id: p._id,
    id: p._id,
    code: p.productCode || '',
    name: p.itemName || '',
    alias: p.aliasName || '',
    description: p.description || '',
    hsn_code: p.hsnCode || '',
    brand_id: refOf(p.brand),
    brand_name: p.brand?.name || '',
    category_id: refOf(p.category),
    category_name: p.category?.name || '',
    sub_category_id: refOf(p.subcategory),
    sub_category_name: p.subcategory?.name || '',
    unit: unitToForm(p.unit),
    gst_percent: p.gst,
    size: p.tileSize || '',
    finish: p.finish || '',
    color: p.colour || '',
    surface: p.surface || '',
    thickness: p.thickness || '',
    grade: p.grade || '',
    tile_type: p.tileType || '',
    application: p.applicationArea || '',
    anti_skid: p.antiSkidRating || '',
    origin: p.countryOfOrigin || '',
    manufacturer: p.manufacturer || '',
    barcode: p.barcode || '',
    design: p.design || '',
    collection: p.collection || '',
    pcs_per_box: p.piecesPerBox || '',
    sqft_per_box: p.sqftPerBox || '',
    weight_per_box: p.weightPerBox || '',
    purchase_price: p.purchaseRate || 0,
    landing_cost: p.landingCost || 0,
    mrp: p.mrp || 0,
    retail_rate: p.retailRate || 0,
    wholesale_rate: p.wholesaleRate || 0,
    dealer_rate: p.dealerRate || 0,
    project_rate: p.projectRate || 0,
    min_selling_rate: p.minimumSellingRate || 0,
    min_stock_level: p.minStockLevel ?? null,
    reorder_level: p.reorderLevel ?? null,
    is_active: p.status !== 'inactive',
    status_raw: p.status,
    sales_type: p.salesType || 'Regular Sale',
    product_type: p.productType || 'Regular Product',
    new_arrival: !!p.isNewArrival,
    featured: !!p.isFeatured,
    category_type: p.categoryType || '',
    attributes: { ...specs },
    image_urls: p.images || [],
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    shared_with_all: p.sharedWithAll !== false,
    allowed_company_codes: p.allowedCompanyCodes || [],
    company_columns: p.companyColumns || {},
  };
}

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** Page payload → backend body. Only fields present in the payload are sent. */
export function toApiProduct(payload = {}, current = null) {
  const map = {
    name: 'itemName', alias: 'aliasName', description: 'description', hsn_code: 'hsnCode',
    gst_percent: 'gst', size: 'tileSize', finish: 'finish', color: 'colour', surface: 'surface',
    thickness: 'thickness', grade: 'grade', tile_type: 'tileType', application: 'applicationArea',
    anti_skid: 'antiSkidRating', origin: 'countryOfOrigin', manufacturer: 'manufacturer', barcode: 'barcode',
    design: 'design', collection: 'collection', purchase_price: 'purchaseRate', mrp: 'mrp',
    sales_type: 'salesType', new_arrival: 'isNewArrival', featured: 'isFeatured', category_type: 'categoryType',
    code: 'productCode',
  };
  const body = {};
  Object.entries(map).forEach(([from, to]) => { if (has(payload, from)) body[to] = payload[from]; });
  if (has(payload, 'brand_id')) body.brand = payload.brand_id || null;
  if (has(payload, 'category_id')) body.category = payload.category_id || undefined;
  if (has(payload, 'sub_category_id')) body.subcategory = payload.sub_category_id || null;
  if (has(payload, 'unit')) body.unit = unitToApi(payload.unit);
  if (has(payload, 'pcs_per_box')) body.piecesPerBox = payload.pcs_per_box || 0;
  if (has(payload, 'sqft_per_box')) body.sqftPerBox = payload.sqft_per_box || 0;
  if (has(payload, 'weight_per_box')) body.weightPerBox = payload.weight_per_box || 0;
  if (has(payload, 'min_stock_level')) body.minStockLevel = payload.min_stock_level ?? 0;
  if (has(payload, 'reorder_level')) body.reorderLevel = payload.reorder_level ?? 0;
  if (has(payload, 'is_active')) {
    // A draft stays a draft when it is saved as "Active"; only Inactive changes it.
    body.status = payload.is_active ? (current?.status_raw === 'draft' ? 'draft' : 'active') : 'inactive';
  }
  if (has(payload, 'attributes')) {
    body.specifications = payload.attributes || {};
    // Keep the fixed spec columns used by the website in step with the form.
    if (payload.attributes?.water_absorption !== undefined) body.waterAbsorption = String(payload.attributes.water_absorption);
    if (payload.attributes?.breaking_strength !== undefined) body.breakingStrength = String(payload.attributes.breaking_strength);
  }
  if (has(payload, 'opening_stock')) {
    body.openingStock = payload.opening_stock;
    body.openingWarehouse = payload.warehouse_id;
  }
  return body;
}

async function uploadImages(files = []) {
  const realFiles = files.filter((f) => f && typeof f !== 'string');
  if (!realFiles.length) return [];
  const formData = new FormData();
  realFiles.forEach((file) => formData.append('images', file));
  const res = await api.post('/products/upload-images', formData);
  return res?.data || [];
}

export const productApi = {
  // Same contract the page uses: one page at a time, with pagination.hasNext.
  // The backend returns at most 100 products per page.
  async listAll({ page = 1 } = {}) {
    // `context` lets the server apply the sales-executive column setting to this page's data only.
    const res = await api.get('/products', { params: { page, limit: 100, sortBy: 'createdAt', order: 'desc', context: 'product-master' } });
    const totalPages = res?.pagination?.totalPages || 1;
    return { data: { products: (res?.data || []).map(toPageProduct), pagination: { hasNext: page < totalPages } } };
  },
  // Products here are not owned by separate companies, so every product uses the shared taxonomy.
  getCompanyTaxonomy: () => taxonomyApi.load().then((data) => ({ data })),
  getProductTaxonomy: () => taxonomyApi.load().then((data) => ({ data })),
  async get(id) {
    const res = await api.get(`/products/${id}`, { params: { context: 'product-master' } });
    return { data: toPageProduct(res?.data || {}) };
  },
  async save(id, payload, current) {
    const { imageFiles, image_urls: existing, ...rest } = payload;
    const body = toApiProduct(rest, current);
    if (!id && !body.category) {
      return { success: false, message: 'Select a Category. Every product in this ERP must belong to a category.' };
    }
    if (imageFiles !== undefined || existing !== undefined) {
      const uploaded = await uploadImages(imageFiles || []);
      body.images = [...(existing || []), ...uploaded];
    }
    const res = id ? await api.put(`/products/${id}`, body) : await api.post('/products', body);
    return { success: res?.success !== false, message: res?.message, data: res?.data ? toPageProduct(res.data) : null };
  },
  delete: (id) => api.delete(`/products/${id}`),
  updateAccess: (id, data) => api.patch(`/products/${id}/access`, data),
  async getRecycleBin({ search } = {}) {
    const res = await api.get('/system/recycle-bin', { params: { module: 'product', limit: 100, ...(search ? { search } : {}) } });
    const data = (res?.data || []).map((item) => {
      const p = item.data || {};
      return {
        _id: item._id,
        name: p.itemName || item.recordTitle,
        code: p.productCode || item.recordCode,
        size: p.tileSize || '',
        finish: p.finish || '',
        image_urls: p.images || [],
        deleted_at: item.deletedAt,
      };
    });
    return { data };
  },
  restore: (id) => api.post(`/system/recycle-bin/${id}/restore`),
};

export const companyApi = {
  async list(params = {}) {
    const res = await api.get('/masters/companies', { params });
    const rows = Array.isArray(res?.data) ? res.data : (res?.data?.companies || []);
    return {
      data: {
        companies: rows.map((c) => ({
          _id: c._id,
          name: c.tradeName || c.legalName,
          company_code: c.companyCode || c.gstin || '',
          biz_type: c.bizType || c.businessType || '',
        })),
      },
    };
  },
};

// ── Category tree / brands ────────────────────────────────────────────────
export const taxonomyApi = {
  async load() {
    const res = await api.get('/products/filter-options');
    const d = res?.data || {};
    return {
      brands: (d.brands || []).map((b) => ({ _id: b._id, name: b.name })),
      departments: d.departments || [],
      categories: (d.categories || []).map((c) => ({ _id: c._id, name: c.name, parent_id: null, department: c.parent || null })),
      subCategories: (d.subcategories || []).map((s) => ({ _id: s._id, name: s.name, parent_id: String(s.parent || s.category || '') })),
    };
  },
  createNode: (data) => api.post('/category-setup/nodes', data),
  deleteNode: (id) => api.delete(`/category-setup/nodes/${id}`),
  createBrand: (data) => api.post('/category-setup/brands', data),
  deleteBrand: (id) => api.delete(`/category-setup/brands/${id}`),
};

export const warehouseApi = {
  async list() {
    const res = await api.get('/masters/warehouses', { params: { limit: 500 } });
    const rows = Array.isArray(res?.data) ? res.data : [];
    return rows.map((w) => ({ _id: w._id, name: w.name, warehouse_code: w.warehouseCode || '', is_active: w.status === 'active' }));
  },
};

// ── Permissions in the shape the page expects ─────────────────────────────
export const MODULES = { PRODUCTS: 'products' };
const ACTION_PERMISSIONS = {
  create: ['products.create', 'product.master'],
  edit: ['products.update', 'product.master'],
  delete: ['products.delete', 'product.master'],
  view_deleted: ['products.delete', 'product.master', 'recycle.bin'],
  restore: ['products.delete', 'product.master', 'recycle.bin'],
  export: ['product.master', 'products.create', 'products.update', 'products.delete'],
};
const FEATURE_PERMISSIONS = { bulk_import: ['products.create', 'product.master'] };

export default function usePermissions() {
  const { hasAnyPermission } = useAuth();
  return {
    canPerform: (_module, action) => hasAnyPermission(ACTION_PERMISSIONS[action] || []),
    hasFeature: (feature) => hasAnyPermission(FEATURE_PERMISSIONS[feature] || []),
  };
}
