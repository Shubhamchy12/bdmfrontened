import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Plus, Search, Trash2, Package, Eye, Edit2, X, ChevronDown, RotateCcw, Layers, CheckCircle, XCircle, ChevronLeft, ChevronRight, Download, Lock, Users, Globe, Upload, Ban, Printer } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import usePermissions, { MODULES, productApi, companyApi } from './productApi'
import { useAuth } from '../../../context/AuthContext.jsx'
import api, { resolveUploadUrl } from '../../../config/api.js'
import BulkUploadProducts from './BulkUploadProducts'
import {
  fieldsForType, matchCategoryType, labelForType, humanizeKey,
  CATEGORY_DEFAULT_UNIT, PRODUCT_FIELD_SCHEMA, PRODUCT_TYPES, shortLabelForType,
} from './productFieldSchema'
import './productManagement.css'

const PAGE_SIZE = 10

// ── Constants ─────────────────────────────────────────────────
// Calculate Sqft/Box from a tile size string (e.g. "300x300", in mm) and pcs per box.
// 1 sq ft = 304.8mm x 304.8mm, so tile area (sqft) = (W/304.8) * (H/304.8).
function calcSqftPerBox(size, pcsPerBox) {
  if (!size) return ''
  const m = String(size).toLowerCase().match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/)
  const pcs = parseFloat(pcsPerBox)
  if (!m || !pcs || pcs <= 0) return ''
  const w = parseFloat(m[1]), h = parseFloat(m[2])
  if (!w || !h) return ''
  const tileSqft = (w / 304.8) * (h / 304.8)
  return (tileSqft * pcs).toFixed(2)
}

const UNITS      = ['Sq Ft','Sq Mtr','Piece','Box','Nos']
const GST_OPTS   = ['0','5','12','18','28']

function creatorTypeOf(product = {}) {
  if (product.created_by_type) return product.created_by_type

  const creatorRole = String(product.created_by?.role || '').toLowerCase()
  if (creatorRole.includes('retail')) return 'Retailer'
  if (creatorRole.includes('whole')) return 'Wholesaler'
  if (creatorRole.includes('admin')) return 'Admin'

  const companyType = String(product.company_id?.biz_type || '').toLowerCase()
  if (companyType.includes('retail')) return 'Retailer'
  if (companyType.includes('whole')) return 'Wholesaler'

  // RPD is a reliable RetailerApp legacy prefix. PRD is shared by Admin and
  // Wholesaler creation flows, so it must never be used to infer Admin.
  if (String(product.code || '').toUpperCase().startsWith('RPD-')) return 'Retailer'
  return 'Unknown'
}

function creatorLabelOf(product = {}) {
  const type = creatorTypeOf(product)
  const name = String(product.created_by?.name || '').trim()
  return name ? `${type} · ${name}` : type
}

const EMPTY_FORM = {
  code:'', name:'', alias:'', description:'', hsn_code:'',
  brand_id:'', category_id:'', sub_category_id:'',
  unit:'Box', gst_percent:'18',
  size:'', finish:'', color:'', surface:'', thickness:'', grade:'',
  tile_type:'', application:'', anti_skid:'', origin:'', manufacturer:'', barcode:'',
  design:'', collection:'', pcs_per_box:'', sqft_per_box:'', weight_per_box:'',
  purchase_rate:'', landing_cost:'', mrp:'', retail_rate:'', wholesale_rate:'',
  retail_discount:'', wholesale_discount:'',
  status:'Active', sales_type:'Regular Sale', product_type:'Regular Product',
  new_arrival: false, featured: false,
  min_stock_level:'', reorder_level:'',
  explicit_product_type: '',
  attributes: {},
  // New products only: stock put into the chosen warehouse when the product is saved.
  opening_stock:'', warehouse_id:'',
}

function imgUrl(p) {
  if (!p) return null
  return resolveUploadUrl(p)
}

// ── Generate & print full product details sheet ───────────────
function downloadProduct(p) {
  const v = (x) => (x && String(x).trim()) ? String(x).trim() : null

  const row = (label, value) => value
    ? `<tr><td class="lbl">${label}</td><td class="val">${value}</td></tr>`
    : ''

  const priceCard = (label, value) => {
    const n = parseFloat(value) || 0
    if (n <= 0) return ''
    return `<div class="price-card"><div class="pc-label">${label}</div><div class="pc-value">₹${n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</div></div>`
  }

  const chip = (label, value) => v(value)
    ? `<div class="chip"><div class="chip-label">${label}</div><div class="chip-value">${value}</div></div>`
    : ''

  const flag = (label, on) =>
    `<div class="flag ${on ? 'flag-on' : 'flag-off'}">${on ? '✓' : '✗'} ${label}</div>`

  const imgTags = (p.image_urls || []).filter(Boolean).slice(0, 6).map(u =>
    `<img src="${imgUrl(u)}" class="prod-img" alt="product" />`
  ).join('')

  // Determine product type for section labels & field names
  const effCatType = p.category_type || matchCategoryType(p.category_name || p.category_id?.name) || 'other'
  const isStoneProduct = ['granite','marble','stone_block'].includes(effCatType)
  const isBlockProduct = ['stone_block'].includes(effCatType)

  const specSectionTitle = (() => {
    if (effCatType === 'granite')     return 'Granite Specifications'
    if (effCatType === 'marble')      return 'Marble Specifications'
    if (effCatType === 'stone_block') return 'Stone Block Specifications'
    if (effCatType === 'tiles')       return 'Tile Specifications'
    if (effCatType === 'sanitaryware')return 'Sanitaryware Specifications'
    if (effCatType === 'blocks')      return 'Block Specifications'
    if (effCatType === 'non_sanitary')return 'Item Specifications'
    return 'Product Specifications'
  })()

  const sizeLabel = isBlockProduct ? 'Block Size'
                  : isStoneProduct ? 'Slab / Tile Size'
                  : 'Tile Size'
  const typeLabel = isBlockProduct ? 'Stone Type'
                  : isStoneProduct ? 'Product Form'
                  : 'Tile Type'
  const packUnit  = isStoneProduct ? 'Crate' : 'Box'

  const attrLabel = (key) => {
    for (const list of Object.values(PRODUCT_FIELD_SCHEMA)) {
      const def = list.find(f => f.key === key)
      if (def) return def.unit ? `${def.label} (${def.unit})` : def.label
    }
    return humanizeKey(key)
  }

  const attrChips = (() => {
    if (!p.attributes || typeof p.attributes !== 'object') return ''
    const entries = Object.entries(p.attributes).filter(([, val]) => v(val))
    if (entries.length === 0) return ''
    const sectionTitle = `${labelForType(p.category_type || matchCategoryType(p.category_name || p.category_id?.name))} Specifications`
    const chipsHtml = entries.map(([key, val]) => chip(attrLabel(key), String(val))).join('')
    return `<div class="section">
  <div class="section-title">${sectionTitle}</div>
  <div class="chips">${chipsHtml}</div>
</div>`
  })()

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Product - ${p.name || 'Details'}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 13px; color: #1a2540; background: #fff; padding: 32px 40px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #FD5C02; padding-bottom: 14px; margin-bottom: 22px; }
  .header-left h1 { font-size: 20px; font-weight: 800; color: #01152D; }
  .header-left .code { font-size: 12px; font-family: monospace; color: #FD5C02; font-weight: 700; margin-top: 3px; background: #FFF3EC; padding: 2px 10px; border-radius: 5px; display: inline-block; }
  .header-right { text-align: right; }
  .badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 700; }
  .badge-active { background: #ECFDF5; color: #059669; }
  .badge-inactive { background: #F1F5F9; color: #64748B; }
  .print-date { font-size: 11px; color: #64748B; margin-top: 4px; }
  .section { margin-bottom: 20px; }
  .section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; color: #FD5C02; border-bottom: 1px solid #E2E8F0; padding-bottom: 5px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; }
  .lbl { width: 180px; padding: 6px 8px; font-size: 12px; color: #64748B; font-weight: 600; vertical-align: top; border-bottom: 1px solid #F1F5F9; }
  .val { padding: 6px 8px; font-size: 13px; color: #1a2540; font-weight: 500; border-bottom: 1px solid #F1F5F9; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 7px 12px; min-width: 130px; }
  .chip-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #64748B; margin-bottom: 2px; }
  .chip-value { font-size: 13px; font-weight: 700; color: #1a2540; }
  .price-grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .price-card { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 14px; min-width: 150px; text-align: center; }
  .price-card:first-child { background: #FFF3EC; border-color: #FD5C02; }
  .pc-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #64748B; margin-bottom: 4px; }
  .price-card:first-child .pc-label { color: #FD5C02; }
  .pc-value { font-size: 17px; font-weight: 800; color: #1a2540; }
  .price-card:first-child .pc-value { color: #FD5C02; }
  .flags { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
  .flag { padding: 5px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
  .flag-on  { background: #ECFDF5; color: #059669; }
  .flag-off { background: #F1F5F9; color: #94A3B8; }
  .img-row { display: flex; gap: 10px; flex-wrap: wrap; }
  .prod-img { width: 120px; height: 120px; object-fit: cover; border-radius: 10px; border: 1px solid #E2E8F0; }
  .footer { margin-top: 32px; border-top: 1px solid #E2E8F0; padding-top: 10px; font-size: 11px; color: #94A3B8; display: flex; justify-content: space-between; }
  @media print { body { padding: 20px; } }
</style>
</head>
<body>

<div class="header">
  <div class="header-left">
    <h1>${v(p.name) || 'Product Details'}</h1>
    ${v(p.code) ? `<span class="code">${p.code}</span>` : ''}
    ${v(p.alias) ? `<div style="font-size:12px;color:#64748B;margin-top:4px;">Alias: ${p.alias}</div>` : ''}
  </div>
  <div class="header-right">
    <span class="badge ${p.is_active !== false ? 'badge-active' : 'badge-inactive'}">${p.is_active !== false ? 'Active' : 'Inactive'}</span>
    <div class="print-date">Printed: ${new Date().toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' })}</div>
  </div>
</div>

<!-- Basic Information -->
<div class="section">
  <div class="section-title">Basic Information</div>
  <table>
    ${row('Brand',          v(p.brand_name)       || v(p.brand_id?.name))}
    ${row('Category',       v(p.category_name)    || v(p.category_id?.name))}
    ${row('Sub-Category',   v(p.sub_category_name)|| v(p.sub_category_id?.name))}
    ${row('Unit',           v(p.unit))}
    ${row('GST %',          p.gst_percent ? p.gst_percent + '%' : null)}
    ${row('HSN Code',       v(p.hsn_code))}
    ${row('Description',    v(p.description))}
    ${row('Product Type',   v(p.product_type))}
    ${row('Sales Type',     v(p.sales_type))}
  </table>
</div>

<!-- Product Specifications (column fields) -->
${(v(p.size)||v(p.finish)||v(p.color)||v(p.surface)||v(p.thickness)||v(p.grade)||v(p.tile_type)||v(p.application)||v(p.anti_skid)||v(p.origin)||v(p.manufacturer)||v(p.barcode)) ? `
<div class="section">
  <div class="section-title">${specSectionTitle}</div>
  <div class="chips">
    ${chip(sizeLabel,      p.size ? p.size.toUpperCase() + ' MM' : null)}
    ${chip('Finish',       p.finish)}
    ${chip('Colour',       p.color)}
    ${chip('Surface',      p.surface)}
    ${chip('Thickness',    p.thickness)}
    ${chip('Grade',        p.grade)}
    ${chip(typeLabel,      p.tile_type)}
    ${chip('Application',  p.application)}
    ${chip('Anti Skid',    p.anti_skid)}
    ${chip('Origin',       p.origin)}
    ${chip('Manufacturer', p.manufacturer)}
    ${chip('Barcode',      p.barcode)}
  </div>
</div>` : ''}

${attrChips}

<!-- Packing -->
${(v(p.design)||v(p.collection)||v(p.pcs_per_box)||v(p.sqft_per_box)||v(p.weight_per_box)) ? `
<div class="section">
  <div class="section-title">${isStoneProduct ? 'Packing &amp; Details' : 'Packing &amp; Collection'}</div>
  <div class="chips">
    ${chip('Design',            p.design)}
    ${chip('Collection',        p.collection)}
    ${chip('Pcs / ' + packUnit,    p.pcs_per_box    ? String(p.pcs_per_box) : null)}
    ${chip('Sqft / ' + packUnit,   p.sqft_per_box   ? parseFloat(p.sqft_per_box).toFixed(2) + ' Sq.Ft' : null)}
    ${chip('Weight / ' + packUnit, p.weight_per_box ? parseFloat(p.weight_per_box).toFixed(2) + ' Kg'   : null)}
  </div>
</div>` : ''}

<!-- Sales & Product Type -->
${(v(p.sales_type) || v(p.product_type)) ? `
<div class="section">
  <div class="section-title">Sales &amp; Product Type</div>
  <div class="chips">
    ${chip('Sales Type',   p.sales_type)}
    ${chip('Product Type', p.product_type)}
  </div>
</div>` : ''}

<!-- Pricing -->
<div class="section">
  <div class="section-title">Pricing</div>
  <div class="price-grid">
    ${priceCard('MRP',             p.mrp)}
    ${priceCard('Retail Rate',     p.retail_price  || p.retail_rate)}
    ${priceCard('Dealer Rate',     p.dealer_price  || p.dealer_rate)}
    ${priceCard('Wholesale Rate',  p.wholesale_rate)}
    ${priceCard('Project Rate',    p.project_rate)}
    ${priceCard('Purchase Rate',   p.purchase_price || p.purchase_rate)}
    ${priceCard('Landing Cost',    p.landing_cost)}
    ${priceCard('Min Selling Rate',p.min_selling_rate)}
  </div>
  ${(parseFloat(p.min_stock_level)>0||parseFloat(p.reorder_level)>0) ? `
  <table style="margin-top:10px;max-width:400px;">
    ${row('Min Stock Level', v(p.min_stock_level))}
    ${row('Reorder Level',   v(p.reorder_level))}
  </table>` : ''}
</div>

<!-- Flags -->
<div class="section">
  <div class="section-title">Product Flags</div>
  <div class="flags">
    ${flag('New Arrival',    !!p.new_arrival)}
    ${flag('Featured',       !!p.featured)}
  </div>
</div>

<!-- Images -->
${(p.image_urls||[]).filter(Boolean).length > 0 ? `
<div class="section">
  <div class="section-title">Product Images</div>
  <div class="img-row">${imgTags}</div>
</div>` : ''}

<div class="footer">
  <span>Product Code: ${v(p.code) || '-'}  |  Brand: ${v(p.brand_name) || '-'}  |  Category: ${v(p.category_name) || '-'}</span>
  <span>${p.created_at ? 'Created: ' + new Date(p.created_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) : ''}</span>
</div>

<script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`

  // Download as .html file — no new tab, no print popup
  const blob = new Blob([html], { type: 'text/html' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = "Product_" + (p.code || '') + "_" + (p.name || 'product').replace(/[^a-z0-9]/gi, '_').toLowerCase() + ".html"
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// ── Searchable Dropdown Component ─────────────────────────────
function SearchableSelect({ label, required, placeholder, value, onChange, options, disabled, onCreate, createLabel = 'Add', onDelete }) {
  const [open, setOpen]   = useState(false)
  const [q, setQ]         = useState('')
  const [creating, setCreating] = useState(false)
  const ref               = useRef()

  const selected = options.find(o => o.value === value)
  const filtered = options.filter(o =>
    (o.label || '').toLowerCase().includes(q.toLowerCase())
  )

  // Show an inline "+ Add" row when the typed text doesn't already exist.
  const trimmed = q.trim()
  const existsExact = options.some(o => (o.label || '').trim().toLowerCase() === trimmed.toLowerCase())
  const canCreate = !!onCreate && trimmed.length > 0 && !existsExact

  // Close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const pick = (val) => { onChange(val); setOpen(false); setQ('') }

  const handleCreate = async () => {
    if (!canCreate || creating) return
    setCreating(true)
    try {
      const newVal = await onCreate(trimmed)
      if (newVal) pick(newVal)
      else { setOpen(false); setQ('') }
    } finally {
      setCreating(false)
    }
  }

  return (
    <div ref={ref} style={{ position:'relative' }}>
      {label && (
        <label className="form-label">
          {label}{required && <span style={{ color:'var(--danger)' }}> *</span>}
        </label>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => { if (!disabled) { setOpen(o => !o); setQ('') } }}
        style={{
          width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between',
          padding:'8px 11px', border:'1px solid var(--border)', borderRadius:7,
          background: disabled ? 'var(--bg)' : 'var(--surface)',
          fontSize:13, color: selected ? 'var(--text)' : 'var(--text-muted)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          outline:'none', transition:'border-color .15s',
          ...(open && { borderColor:'#FD5C02', boxShadow:'0 0 0 3px rgba(253,92,2,.12)' }),
        }}
      >
        <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1, textAlign:'left' }}>
          {selected ? selected.label : (placeholder || `Search ${label || ''}...`)}
        </span>
        <ChevronDown size={14} style={{ flexShrink:0, marginLeft:6, color:'var(--text-muted)',
          transform: open ? 'rotate(180deg)' : 'none', transition:'transform .15s' }} />
      </button>
      {open && (
        <div style={{
          position:'absolute', top:'100%', left:0, right:0, zIndex:999, marginTop:2,
          background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8,
          boxShadow:'0 8px 24px rgba(0,0,0,.12)', overflow:'hidden',
        }}>
          <div style={{ padding:'8px 8px 4px' }}>
            <input
              autoFocus
              className="form-control"
              style={{ fontSize:12, padding:'6px 9px' }}
              placeholder="Type to search..."
              value={q}
              onChange={e => setQ(e.target.value)}
              onClick={e => e.stopPropagation()}
            />
          </div>
          <div style={{ maxHeight:200, overflowY:'auto' }}>
            <div
              style={{ padding:'7px 14px', fontSize:13, color:'var(--text-muted)', cursor:'pointer' }}
              onMouseDown={() => pick('')}
            >— None —</div>
            {filtered.length === 0 && !canCreate && (
              <div style={{ padding:'10px 14px', fontSize:12, color:'var(--text-muted)' }}>
                {onCreate ? 'Type a name above, then click “+ Add” to create it' : 'No results'}
              </div>
            )}
            {filtered.map(o => (
              <div
                key={o.value}
                onMouseDown={() => pick(o.value)}
                style={{
                  padding:'7px 14px', fontSize:13, cursor:'pointer',
                  background: o.value === value ? 'var(--primary-light)' : 'transparent',
                  color: o.value === value ? 'var(--primary)' : 'var(--text)',
                  fontWeight: o.value === value ? 600 : 400,
                  display:'flex', alignItems:'center', justifyContent:'space-between', gap:8,
                }}
                onMouseEnter={e => { if (o.value !== value) e.currentTarget.style.background='var(--bg)' }}
                onMouseLeave={e => { if (o.value !== value) e.currentTarget.style.background='transparent' }}
              >
                <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1 }}>{o.label}</span>
                {onDelete && (
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${o.label}`}
                    onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(o.value, o.label) }}
                    style={{
                      display:'flex', alignItems:'center', justifyContent:'center',
                      width:22, height:22, flexShrink:0, padding:0,
                      background:'transparent', border:'none', borderRadius:5,
                      color:'var(--text-muted)', cursor:'pointer',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background='#fef2f2'; e.currentTarget.style.color='#dc2626' }}
                    onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='var(--text-muted)' }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
            {canCreate && (
              <div
                onMouseDown={(e) => { e.preventDefault(); handleCreate() }}
                style={{
                  padding:'9px 14px', fontSize:13, cursor: creating ? 'wait' : 'pointer',
                  borderTop:'1px solid var(--border)', color:'var(--primary)', fontWeight:600,
                  display:'flex', alignItems:'center', gap:6, background:'var(--primary-light)',
                }}
              >
                <Plus size={14} />
                {creating ? 'Adding…' : <>{createLabel} “{trimmed}”</>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Custom-option store (persists admin-added dropdown values) ──
// Options the admin adds for a spec field are saved per field key in
// localStorage so they survive reloads without a backend change.
const CUSTOM_OPTS_KEY = 'pm_custom_field_options_v1'
function loadCustomOptions() {
  try { return JSON.parse(localStorage.getItem(CUSTOM_OPTS_KEY)) || {} }
  catch { return {} }
}
function saveCustomOptions(map) {
  try { localStorage.setItem(CUSTOM_OPTS_KEY, JSON.stringify(map)) } catch { /* ignore quota */ }
}

// ── Editable searchable dropdown (add + delete custom options) ──
// Same UX as SearchableSelect, plus:
//   • an "Add new" row to append a custom value
//   • a delete (×) icon on custom (admin-added) options
// `fieldKey` scopes the persisted custom options.
function EditableSelect({ label, required, placeholder, value, onChange, baseOptions = [], fieldKey }) {
  const [open, setOpen] = useState(false)
  const [q, setQ]       = useState('')
  const [adding, setAdding] = useState('')
  const [custom, setCustom] = useState(() => loadCustomOptions()[fieldKey] || [])
  const ref = useRef()

  // Merge base (schema) options with admin-added custom ones (deduped).
  const baseValues = baseOptions.map(o => (typeof o === 'string' ? o : o.value))
  const merged = [
    ...baseOptions.map(o => (typeof o === 'string' ? { value: o, label: o, custom: false } : { ...o, custom: false })),
    ...custom.filter(c => !baseValues.includes(c)).map(c => ({ value: c, label: c, custom: true })),
  ]
  // Ensure the current value is always present/selectable.
  if (value && !merged.some(o => o.value === value)) merged.unshift({ value, label: value, custom: false })

  const filtered = merged.filter(o => (o.label || '').toLowerCase().includes(q.toLowerCase()))
  const selected = merged.find(o => o.value === value)

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const persist = (nextCustom) => {
    setCustom(nextCustom)
    const map = loadCustomOptions()
    map[fieldKey] = nextCustom
    saveCustomOptions(map)
  }

  const addOption = () => {
    const val = adding.trim()
    if (!val) return
    if (!custom.includes(val) && !baseValues.includes(val)) persist([...custom, val])
    onChange(val)
    setAdding(''); setOpen(false); setQ('')
  }

  const deleteOption = (val, e) => {
    e.stopPropagation()
    persist(custom.filter(c => c !== val))
    if (value === val) onChange('')
  }

  const pick = (val) => { onChange(val); setOpen(false); setQ('') }

  return (
    <div ref={ref} style={{ position:'relative' }}>
      {label && (
        <label className="form-label">
          {label}{required && <span style={{ color:'var(--danger)' }}> *</span>}
        </label>
      )}
      <button
        type="button"
        onClick={() => { setOpen(o => !o); setQ('') }}
        style={{
          width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between',
          padding:'8px 11px', border:'1px solid var(--border)', borderRadius:7,
          background:'var(--surface)', fontSize:13,
          color: selected ? 'var(--text)' : 'var(--text-muted)', cursor:'pointer',
          outline:'none', transition:'border-color .15s',
          ...(open && { borderColor:'#FD5C02', boxShadow:'0 0 0 3px rgba(253,92,2,.12)' }),
        }}
      >
        <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', flex:1, textAlign:'left' }}>
          {selected ? selected.label : (placeholder || `Select ${label || ''}...`)}
        </span>
        <ChevronDown size={14} style={{ flexShrink:0, marginLeft:6, color:'var(--text-muted)',
          transform: open ? 'rotate(180deg)' : 'none', transition:'transform .15s' }} />
      </button>
      {open && (
        <div style={{
          position:'absolute', top:'100%', left:0, right:0, zIndex:999, marginTop:2,
          background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8,
          boxShadow:'0 8px 24px rgba(0,0,0,.12)', overflow:'hidden',
        }}>
          <div style={{ padding:'8px 8px 4px' }}>
            <input
              autoFocus className="form-control" style={{ fontSize:12, padding:'6px 9px' }}
              placeholder="Type to search..." value={q}
              onChange={e => setQ(e.target.value)} onClick={e => e.stopPropagation()}
            />
          </div>
          <div style={{ maxHeight:180, overflowY:'auto' }}>
            <div style={{ padding:'7px 14px', fontSize:13, color:'var(--text-muted)', cursor:'pointer' }}
              onMouseDown={() => pick('')}>— None —</div>
            {filtered.length === 0 && (
              <div style={{ padding:'10px 14px', fontSize:12, color:'var(--text-muted)' }}>No results</div>
            )}
            {filtered.map(o => (
              <div key={o.value}
                onMouseDown={() => pick(o.value)}
                style={{
                  display:'flex', alignItems:'center', justifyContent:'space-between', gap:6,
                  padding:'7px 10px 7px 14px', fontSize:13, cursor:'pointer',
                  background: o.value === value ? 'var(--primary-light)' : 'transparent',
                  color: o.value === value ? 'var(--primary)' : 'var(--text)',
                  fontWeight: o.value === value ? 600 : 400,
                }}
                onMouseEnter={e => { if (o.value !== value) e.currentTarget.style.background='var(--bg)' }}
                onMouseLeave={e => { if (o.value !== value) e.currentTarget.style.background='transparent' }}
              >
                <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{o.label}</span>
                {o.custom && (
                  <span title="Delete this option" onMouseDown={(e) => deleteOption(o.value, e)}
                    style={{ flexShrink:0, display:'inline-flex', alignItems:'center', justifyContent:'center',
                      width:18, height:18, borderRadius:4, color:'var(--danger)' }}>
                    <Trash2 size={12}/>
                  </span>
                )}
              </div>
            ))}
          </div>
          {/* Add new option */}
          <div style={{ display:'flex', gap:6, padding:8, borderTop:'1px solid var(--border)', background:'var(--bg)' }}
            onMouseDown={e => e.stopPropagation()}>
            <input
              className="form-control" style={{ fontSize:12, padding:'6px 9px', flex:1 }}
              placeholder="Add new option..." value={adding}
              onChange={e => setAdding(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addOption() } }}
              onClick={e => e.stopPropagation()}
            />
            <button type="button" className="btn btn-primary btn-sm" style={{ padding:'4px 10px' }}
              onClick={addOption} disabled={!adding.trim()}>
              <Plus size={13}/>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Simple dropdown (native select styled) ────────────────────
function SelectField({ label, required, value, onChange, options, placeholder, disabled }) {
  return (
    <div>
      {label && (
        <label className="form-label">
          {label}{required && <span style={{ color:'var(--danger)' }}> *</span>}
        </label>
      )}
      <div style={{ position:'relative' }}>
        <select
          disabled={disabled}
          value={value}
          onChange={e => onChange(e.target.value)}
          style={{
            width:'100%', padding:'8px 32px 8px 11px',
            border:'1px solid var(--border)', borderRadius:7,
            background: disabled ? 'var(--bg)' : 'var(--surface)',
            fontSize:13, color: value ? 'var(--text)' : 'var(--text-muted)',
            appearance:'none', cursor: disabled ? 'not-allowed' : 'pointer',
            outline:'none',
          }}
          onFocus={e => { e.target.style.borderColor='#FD5C02'; e.target.style.boxShadow='0 0 0 3px rgba(253,92,2,.12)' }}
          onBlur={e => { e.target.style.borderColor='var(--border)'; e.target.style.boxShadow='none' }}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map(o => (
            <option key={typeof o === 'string' ? o : o.value} value={typeof o === 'string' ? o : o.value}>
              {typeof o === 'string' ? o : o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={14} style={{
          position:'absolute', right:10, top:'50%', transform:'translateY(-50%)',
          color:'var(--text-muted)', pointerEvents:'none',
        }} />
      </div>
    </div>
  )
}

// ── Image Picker ──────────────────────────────────────────────
function ImagePicker({ existingUrls = [], onFilesChange, onRemoveExisting, resetKey, initialFiles = [] }) {
  const inputRef = useRef()
  const [previews, setPreviews] = useState(() =>
    initialFiles.map(f => ({ file: f, url: typeof f === 'string' ? f : (f ? URL.createObjectURL(f) : '') }))
  )

  useEffect(() => {
    previews.forEach(p => { try { URL.revokeObjectURL(p.url) } catch { /* ignore */ } })
    setPreviews([])
  }, [resetKey])

  useEffect(() => () => {
    previews.forEach(p => { try { URL.revokeObjectURL(p.url) } catch { /* ignore */ } })
  }, [])

  const handlePick = (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    const added = files.map(f => ({ file: f, url: URL.createObjectURL(f) }))
    setPreviews(prev => {
      const all = [...prev, ...added]
      onFilesChange(all.map(p => p.file))
      return all
    })
    e.target.value = ''
  }
  const removeNew = (idx) => {
    setPreviews(prev => {
      const target = prev[idx]
      if (target) { try { URL.revokeObjectURL(target.url) } catch { /* ignore */ } }
      const u = prev.filter((_, i) => i !== idx)
      onFilesChange(u.map(p => p.file))
      return u
    })
  }
  return (
    <div>
      <label className="form-label">Product Images</label>
      <p style={{ fontSize:11, color:'var(--text-muted)', marginBottom:8 }}>
        Upload product images (JPG, PNG, WEBP). Max 5MB each, up to 10 images.
      </p>
      <div style={{ display:'flex', flexWrap:'wrap', gap:10 }}>
        {existingUrls.map((url, i) => (
          <div key={`ex-${i}`} style={{ position:'relative', width:80, height:80 }}>
            <img src={imgUrl(url)} alt="product" loading="lazy"
              onError={(e) => { e.currentTarget.style.opacity = '0.3' }}
              style={{ width:80, height:80, objectFit:'cover', borderRadius:8, border:'1px solid var(--border)', background:'var(--bg)' }} />
            <button type="button" onClick={() => onRemoveExisting(i)}
              style={{ position:'absolute', top:-6, right:-6, background:'var(--danger)', border:'none', borderRadius:'50%', width:20, height:20, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'#fff', padding:0 }}>
              <X style={{ width:11 }} />
            </button>
          </div>
        ))}
        {previews.map((p, i) => (
          <div key={`new-${i}-${p.url.length}`} style={{ position:'relative', width:80, height:80 }}>
            <img src={p.url} alt="preview" loading="lazy"
              style={{ width:80, height:80, objectFit:'cover', borderRadius:8, border:'2px dashed var(--primary)', background:'var(--bg)' }} />
            <button type="button" onClick={() => removeNew(i)}
              style={{ position:'absolute', top:-6, right:-6, background:'var(--danger)', border:'none', borderRadius:'50%', width:20, height:20, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'#fff', padding:0 }}>
              <X style={{ width:11 }} />
            </button>
          </div>
        ))}
        <button type="button" onClick={() => inputRef.current?.click()}
          style={{ width:80, height:80, border:'2px dashed var(--border)', borderRadius:8, background:'var(--bg)', cursor:'pointer', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, color:'var(--text-muted)' }}>
          <Plus style={{ width:22 }} />
          <span style={{ fontSize:11 }}>Add</span>
        </button>
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple style={{ display:'none' }} onChange={handlePick} />
    </div>
  )
}

// ── Section Header inside form ────────────────────────────────
function FormSection({ title }) {
  return (
    <div style={{ margin:'20px 0 14px', borderBottom:'2px solid var(--border)', paddingBottom:6 }}>
      <span style={{ fontSize:12, fontWeight:700, letterSpacing:'.06em', textTransform:'uppercase', color:'var(--text-muted)' }}>
        {title}
      </span>
    </div>
  )
}

// ── Price Input ───────────────────────────────────────────────
function PriceInput({ label, required, value, onChange, placeholder }) {
  return (
    <div>
      {label && (
        <label className="form-label">
          {label}{required && <span style={{ color:'var(--danger)' }}> *</span>}
        </label>
      )}
      <div style={{ position:'relative' }}>
        <span style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', fontSize:13, color:'var(--text-muted)', pointerEvents:'none' }}>₹</span>
        <input
          type="number" min="0" step="0.01"
          className="form-control"
          style={{ paddingLeft:24 }}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder || '0.00'}
        />
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// PRODUCT FORM MODAL
// ══════════════════════════════════════════════════════════════
function formFromProduct(editProduct) {
  const explicitType =
    editProduct.category_type && PRODUCT_FIELD_SCHEMA[editProduct.category_type]
      ? editProduct.category_type
      : matchCategoryType(
          editProduct.category_id?.name || editProduct.category_name,
          editProduct.sub_category_id?.name || editProduct.sub_category_name,
        )
  return {
    code:              editProduct.code              || '',
    name:              editProduct.name              || '',
    alias:             editProduct.alias             || '',
    description:       editProduct.description       || '',
    hsn_code:          editProduct.hsn_code          || '',
    brand_id:          editProduct.brand_id?._id     || editProduct.brand_id     || '',
    category_id:       editProduct.category_id?._id  || editProduct.category_id  || '',
    sub_category_id:   editProduct.sub_category_id?._id || editProduct.sub_category_id || '',
    unit:              editProduct.unit              || 'Box',
    gst_percent:       String(editProduct.gst_percent ?? '18'),
    size:              editProduct.size              || '',
    finish:            editProduct.finish            || '',
    color:             editProduct.color             || '',
    surface:           editProduct.surface           || '',
    thickness:         editProduct.thickness         || '',
    grade:             editProduct.grade             || '',
    tile_type:         editProduct.tile_type         || '',
    application:       editProduct.application       || '',
    anti_skid:         editProduct.anti_skid         || '',
    origin:            editProduct.origin            || '',
    manufacturer:      editProduct.manufacturer      || '',
    barcode:           editProduct.barcode           || '',
    design:            editProduct.design            || '',
    collection:        editProduct.collection        || '',
    pcs_per_box:       editProduct.pcs_per_box       || '',
    sqft_per_box:      editProduct.sqft_per_box      || '',
    weight_per_box:    editProduct.weight_per_box    || '',
    purchase_rate:     editProduct.purchase_price    || editProduct.purchase_rate || '',
    landing_cost:      editProduct.landing_cost      || '',
    mrp:               editProduct.mrp               || '',
    retail_rate:       editProduct.retail_price      || editProduct.retail_rate  || '',
    wholesale_rate:    editProduct.wholesale_rate    || '',
    retail_discount:   editProduct.retail_discount   || '',
    wholesale_discount:editProduct.wholesale_discount|| '',
    status:            editProduct.is_active !== false ? 'Active' : 'Inactive',
    sales_type:        editProduct.sales_type        || 'Regular Sale',
    product_type:      editProduct.product_type      || 'Regular Product',
    new_arrival:       !!editProduct.new_arrival,
    featured:          !!editProduct.featured,
    min_stock_level:   editProduct.min_stock_level != null ? String(editProduct.min_stock_level) : '',
    reorder_level:     editProduct.reorder_level   != null ? String(editProduct.reorder_level)   : '',
    explicit_product_type: explicitType,
    attributes:        (editProduct.attributes && typeof editProduct.attributes === 'object') ? { ...editProduct.attributes } : {},
  }
}

function ProductFormModal({ editProduct, brands, categories, subCategories, warehouses = [], onSave, onClose, saving, onCreateCategory, onCreateBrand, onCreateSubCategory, onDeleteCategory, onDeleteBrand, onDeleteSubCategory }) {
  const [form, setForm]         = useState(() => (editProduct ? formFromProduct(editProduct) : EMPTY_FORM))
  const [errors, setErrors]     = useState({})
  const [imageFiles, setImageFiles]         = useState([])
  const [existingImages, setExistingImages] = useState(() => editProduct?.image_urls || [])
  const [imgResetKey, setImgResetKey]       = useState(0)
  // Admin-defined extra specifications (label + value) beyond the schema fields.
  const [customSpecs, setCustomSpecs]       = useState([])

  // Filter subcategories based on selected category
  const filteredSubs = subCategories.filter(s => {
    const pid = s.parent_id?.toString() || s.category_id?.toString()
    return pid === form.category_id
  })

  // Resolve the selected category / sub-category names, then infer the
  // category "type" that decides which dynamic fields to show.
  // If the user explicitly picked a product type, that wins over inference.
  const selectedCatName = (() => {
    const c = categories.find(x => String(x._id || x.id) === String(form.category_id))
    return c?.name || editProduct?.category_id?.name || editProduct?.category_name || ''
  })()
  const selectedSubName = (() => {
    const s = subCategories.find(x => String(x._id || x.id) === String(form.sub_category_id))
    return s?.name || editProduct?.sub_category_id?.name || editProduct?.sub_category_name || ''
  })()
  const inferredType = matchCategoryType(selectedCatName, selectedSubName)
  const categoryType = form.explicit_product_type || inferredType
  const dynamicFields = fieldsForType(categoryType)

  // ── Natural Stone Block auto-computation helpers ─────────────────
  // CBM (m³) = L(mm) × W(mm) × H(mm) ÷ 1e9
  const cbmFromMm = (l, w, h) => {
    const a = parseFloat(l), b = parseFloat(w), c = parseFloat(h)
    if (!(a > 0 && b > 0 && c > 0)) return ''
    return ((a * b * c) / 1e9).toFixed(4)
  }
  // Tons = CBM × Density(kg/m³) ÷ 1000   (density default 2700 for stone)
  const tonsFromCbmAndDensity = (cbm, density) => {
    const v = parseFloat(cbm), d = parseFloat(density) || 2700
    if (!(v > 0)) return ''
    return ((v * d) / 1000).toFixed(3)
  }

  // A category must be picked before the spec fields are meaningful.
  // Without a category, the Product Type decides the specification fields.
  const categoryChosen = !!form.category_id || !!form.explicit_product_type

  // Gate: the rest of the form only appears once Category, Sub-Category and Brand
  // are chosen. Sub-Category is only required when the picked category actually
  // has sub-categories defined.
  const categoryHasSubs = !!form.category_id && filteredSubs.length > 0
  // Sub-category is required only when the category actually has sub-categories.
  // Exception: when EDITING an existing product that was saved WITHOUT a
  // sub-category, don't block the form — otherwise such products can never be
  // edited (the "Preview & Save" button stays disabled forever).
  const subCategorySatisfied =
    !categoryHasSubs ||
    !!form.sub_category_id ||
    (!!editProduct && !editProduct.sub_category_id)
  const selectionComplete =
    !!editProduct ||   // editing: always show full form immediately
    (
      !!form.explicit_product_type &&
      !!form.brand_id &&
      subCategorySatisfied
    )

  // Set a dynamic field's value. Column-backed fields live on form[key];
  // attributes-backed fields live on form.attributes[key].
  // For stone_block fields, auto-compute CBM & tonnage when dims/density change.
  // NOTE: categoryType is read INSIDE the setForm updater callback to avoid a
  // stale-closure infinite re-render (setForm always runs against latest state).
  const setDynamic = useCallback((field, val) => {
    if (field.storeIn === 'attributes') {
      setForm(f => {
        const explicitType = f.explicit_product_type
        const catName = (() => {
          try {
            const c = categories.find(x => String(x._id || x.id) === String(f.category_id))
            return c?.name || ''
          } catch { return '' }
        })()
        const subName = (() => {
          try {
            const s = subCategories.find(x => String(x._id || x.id) === String(f.sub_category_id))
            return s?.name || ''
          } catch { return '' }
        })()
        const ct = explicitType || matchCategoryType(catName, subName)
        const attrs = { ...(f.attributes || {}), [field.key]: val }
        // ── stone_block auto-compute ──────────────────────────────
        if (ct === 'stone_block') {
          const grossCbm = cbmFromMm(
            attrs.gross_length_mm ?? f.attributes?.gross_length_mm,
            attrs.gross_width_mm  ?? f.attributes?.gross_width_mm,
            attrs.gross_height_mm ?? f.attributes?.gross_height_mm,
          )
          if (grossCbm !== '') attrs.gross_cbm = grossCbm
          const netCbm = cbmFromMm(
            attrs.net_length_mm ?? f.attributes?.net_length_mm,
            attrs.net_width_mm  ?? f.attributes?.net_width_mm,
            attrs.net_height_mm ?? f.attributes?.net_height_mm,
          )
          if (netCbm !== '') attrs.net_cbm = netCbm
          const density = attrs.density ?? f.attributes?.density
          if (grossCbm !== '') {
            const gw = tonsFromCbmAndDensity(grossCbm, density)
            if (gw !== '') attrs.gross_weight_tons = gw
          }
          if (netCbm !== '') {
            const nw = tonsFromCbmAndDensity(netCbm, density)
            if (nw !== '') attrs.net_weight_tons = nw
          }
          // If only density changes, re-compute weights using existing CBMs
          if (field.key === 'density') {
            const existingGrossCbm = grossCbm !== '' ? grossCbm : (attrs.gross_cbm ?? f.attributes?.gross_cbm)
            const existingNetCbm   = netCbm   !== '' ? netCbm   : (attrs.net_cbm   ?? f.attributes?.net_cbm)
            const gw2 = tonsFromCbmAndDensity(existingGrossCbm, density)
            const nw2 = tonsFromCbmAndDensity(existingNetCbm, density)
            if (gw2 !== '') attrs.gross_weight_tons = gw2
            if (nw2 !== '') attrs.net_weight_tons   = nw2
          }
        }
        // ── tiles auto-compute: Area / piece + sqft / pallet ───
        if (ct === 'tiles') {
          const lmm = parseFloat(attrs.piece_length_mm ?? f.attributes?.piece_length_mm)
          const wmm = parseFloat(attrs.piece_width_mm  ?? f.attributes?.piece_width_mm)
          if (lmm > 0 && wmm > 0) {
            attrs.area_per_piece_sqft = ((lmm / 304.8) * (wmm / 304.8)).toFixed(3)
          }
          const bpp = parseFloat(attrs.boxes_per_pallet ?? f.attributes?.boxes_per_pallet)
          const spb = parseFloat(f.sqft_per_box)
          if (bpp > 0 && spb > 0) {
            attrs.sqft_per_pallet = (bpp * spb).toFixed(2)
          }
        }
        // ── granite + marble auto-compute ────────────────────────
        if (ct === 'granite' || ct === 'marble') {
          const lmm = parseFloat(attrs.length_mm ?? f.attributes?.length_mm)
          const wmm = parseFloat(attrs.width_mm  ?? f.attributes?.width_mm)
          if (lmm > 0 && wmm > 0) {
            attrs.area_per_piece = ((lmm / 304.8) * (wmm / 304.8)).toFixed(3)
          }
          const ppp = parseFloat(attrs.pcs_per_crate ?? f.attributes?.pcs_per_crate)
          const app = parseFloat(attrs.area_per_piece ?? f.attributes?.area_per_piece)
          if (ppp > 0 && app > 0) {
            attrs.sqft_per_crate = (ppp * app).toFixed(2)
          }
          const tkStr = (f.thickness || '').toString()
          const tk = parseFloat(tkStr) || 0
          const density = parseFloat(attrs.density ?? f.attributes?.density) || 2700
          if (ppp > 0 && app > 0 && tk > 0) {
            const volM3PerPiece = (app * 0.092903) * (tk / 1000)
            attrs.weight_per_crate = (ppp * volM3PerPiece * density).toFixed(1)
          }
        }
        return { ...f, attributes: attrs }
      })
    } else {
      setForm(f => {
        const next = { ...f, [field.key]: val }
        if (field.key === 'size' || field.key === 'pcs_per_box') {
          next.sqft_per_box = calcSqftPerBox(next.size, next.pcs_per_box)
        }
        return next
      })
    }
  }, [categories, subCategories])

  const getDynamic = (field) =>
    field.storeIn === 'attributes'
      ? (form.attributes?.[field.key] ?? '')
      : (form[field.key] ?? '')

  // Populate form on edit
  useEffect(() => {
    if (editProduct) {
      const next = formFromProduct(editProduct)
      setForm(next)
      setExistingImages(editProduct.image_urls || [])
      const attrs = (editProduct.attributes && typeof editProduct.attributes === 'object') ? editProduct.attributes : {}
      const schemaKeys = new Set(fieldsForType(next.explicit_product_type).map(f => f.key))
      setCustomSpecs(
        Object.entries(attrs)
          .filter(([k]) => !schemaKeys.has(k))
          .map(([k, v]) => ({ label: humanizeKey(k), value: String(v ?? '') }))
      )
    } else {
      setForm(EMPTY_FORM)
      setExistingImages([])
      setCustomSpecs([])
    }
    setErrors({})
    setImageFiles([])
    setImgResetKey(k => k + 1)
  }, [editProduct?._id || editProduct?.id])

  const set = useCallback((field, val) => setForm(f => {
    const next = { ...f, [field]: val }
    // Auto-calculate Sqft/Box when tile size or pcs/box changes.
    // Always overwrite (including clearing) so a stale value is never left behind.
    if (field === 'size' || field === 'pcs_per_box') {
      next.sqft_per_box = calcSqftPerBox(next.size, next.pcs_per_box)
    }
    // Auto-calculate rates from MRP + discount %.
    const RATE_DISCOUNTS = {
      retail_rate:    'retail_discount',
      wholesale_rate: 'wholesale_discount',
    }
    const applyDiscount = (rateField, discField) => {
      const mrp  = parseFloat(next.mrp)
      const disc = parseFloat(next[discField])
      if (mrp > 0 && disc >= 0 && next[discField] !== '' && next[discField] != null) {
        next[rateField] = (mrp * (1 - disc / 100)).toFixed(2)
      }
    }
    // When a discount field changes, recompute its own rate.
    for (const [rateField, discField] of Object.entries(RATE_DISCOUNTS)) {
      if (field === discField) applyDiscount(rateField, discField)
    }
    // When MRP changes, recompute every rate that has a discount % set.
    if (field === 'mrp') {
      for (const [rateField, discField] of Object.entries(RATE_DISCOUNTS)) {
        applyDiscount(rateField, discField)
      }
    }
    return next
  }), [])

  const validate = () => {
    const e = {}
    if (!form.name.trim()) e.name = 'Product name is required'
    if (!form.brand_id)    e.brand_id = 'Brand is required'
    // Category is optional (older / imported products may have none).
    if (categoryHasSubs && !form.sub_category_id && !(editProduct && !editProduct.sub_category_id)) {
      e.sub_category_id = 'Sub-category is required'
    }
    if (!form.unit)        e.unit = 'Unit is required'
    // A bare number here is a quantity typed in the wrong box; stock goes in Opening Stock.
    else if (/^\s*\d+(\.\d+)?\s*$/.test(String(form.unit))) {
      e.unit = editProduct
        ? 'Unit is the unit of measure (Box, Sq Ft, Piece…), not a quantity. Change stock in Inventory › Stock (In / Out).'
        : 'Unit is the unit of measure (Box, Sq Ft, Piece…), not a quantity. Put the quantity in Opening Stock below.'
    }
    if (!form.explicit_product_type) e.explicit_product_type = 'Product Type is required'

    // Required category-specific fields.
    dynamicFields.forEach(f => {
      if (!f.required) return
      const val = getDynamic(f)
      if (val === '' || val == null) e[`dyn_${f.key}`] = `${f.label} is required`
    })

    const minStock = form.min_stock_level
    if (minStock !== '' && minStock !== null && minStock !== undefined) {
      if (!Number.isFinite(Number(minStock)) || Number(minStock) < 0) {
        e.min_stock_level = 'Enter a valid number (0 or more)'
      }
    }
    const reorder = form.reorder_level
    if (reorder !== '' && reorder !== null && reorder !== undefined) {
      if (!Number.isFinite(Number(reorder)) || Number(reorder) < 0) {
        e.reorder_level = 'Enter a valid number (0 or more)'
      }
    }
    // Opening stock (new products only): a quantity above 0 needs a warehouse.
    if (!editProduct) {
      const qty = form.opening_stock
      if (qty !== '' && qty != null) {
        if (!Number.isFinite(Number(qty)) || Number(qty) < 0) e.opening_stock = 'Enter a valid quantity (0 or more)'
        else if (Number(qty) > 0 && !form.warehouse_id) e.warehouse_id = 'Select the warehouse for the opening stock'
      }
    }
    return e
  }

  // Collect the attributes-backed dynamic fields for the current category type,
  // plus any admin-added custom specifications. Empty values are dropped.
  const buildAttributesPayload = () => {
    const out = {}
    dynamicFields.forEach(f => {
      if (f.storeIn !== 'attributes') return
      const raw = form.attributes?.[f.key]
      if (raw === '' || raw == null) return
      out[f.key] = f.type === 'number' ? (parseFloat(raw) || 0) : raw
    })
    // Custom specs — label becomes a snake_case key.
    customSpecs.forEach(({ label, value }) => {
      const key = String(label || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
      if (!key || value === '' || value == null) return
      out[key] = value
    })
    return out
  }

  const handleSave = async () => {
    const e = validate()
    if (Object.keys(e).length) {
      setErrors(e)
      // Surface the block instead of failing silently. Show which required
      // fields are missing and jump to the first one so the user can fix it.
      const msgs = Object.values(e)
      try {
        const firstKey = Object.keys(e)[0]
        const el = document.querySelector(`[name="${firstKey}"]`) ||
                   document.getElementById(`field-${firstKey}`)
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      } catch { /* ignore */ }
      alert('Please complete these required fields:\n\n• ' + msgs.join('\n• '))
      return
    }

    // Build a plain object - productApi handles the image upload when imageFiles is present.
    const payload = {
      name:            form.name.trim(),
      alias:           form.alias.trim(),
      brand_id:        form.brand_id        || null,
      category_id:     form.category_id     || null,
      sub_category_id: form.sub_category_id || null,
      unit:            form.unit,
      gst_percent:     parseFloat(form.gst_percent) || 18,
      description:     form.description,
      hsn_code:        form.hsn_code,
      size:            form.size,
      finish:          form.finish,
      color:           form.color,
      surface:         form.surface,
      thickness:       form.thickness,
      grade:           form.grade,
      tile_type:       form.tile_type,
      application:     form.application,
      anti_skid:       form.anti_skid,
      origin:          form.origin,
      manufacturer:    form.manufacturer,
      barcode:         form.barcode,
      design:          form.design,
      collection:      form.collection,
      pcs_per_box:     form.pcs_per_box    ? parseFloat(form.pcs_per_box)     : null,
      sqft_per_box:    form.sqft_per_box   ? parseFloat(form.sqft_per_box)    : null,
      weight_per_box:  form.weight_per_box ? parseFloat(form.weight_per_box)  : null,
      purchase_price:  parseFloat(form.purchase_rate)    || 0,
      mrp:             parseFloat(form.mrp)              || 0,
      min_stock_level: form.min_stock_level !== '' && form.min_stock_level != null ? parseFloat(form.min_stock_level) : null,
      reorder_level:   form.reorder_level   !== '' && form.reorder_level   != null ? parseFloat(form.reorder_level)   : null,
      is_active:       form.status === 'Active',
      sales_type:      form.sales_type,
      product_type:    form.product_type,
      new_arrival:     form.new_arrival,
      featured:        form.featured,
      category_type:   form.explicit_product_type || categoryType,
      attributes:      buildAttributesPayload(),
      image_urls:      existingImages,
      imageFiles:      imageFiles,
    }

    if (!editProduct) {
      if (form.code.trim()) payload.code = form.code.trim()
      // The backend creates the stock record in this warehouse together with the product.
      const qty = Number(form.opening_stock)
      if (form.opening_stock !== '' && qty > 0) {
        payload.opening_stock = qty
        payload.warehouse_id  = form.warehouse_id
      }
    }

    await onSave(payload)
  }

  // Ensure the currently-saved category/brand ref stays selectable in edit mode.
  const withCurrentReference = (opts, reference, current) => {
    const value = String(current || reference?._id || reference?.id || '').trim()
    if (!value || opts.some(option => String(option.value) === value)) return opts
    const label = typeof reference === 'object' && reference?.name ? reference.name : value
    return [{ value, label }, ...opts]
  }

  const brandOpts = withCurrentReference(
    brands.map(b => ({ value: b._id || b.id, label: b.name })),
    editProduct?.brand_id,
    form.brand_id
  )
  const catOpts = withCurrentReference(
    categories.filter(c => !c.parent_id).map(c => ({ value: c._id || c.id, label: c.name })),
    editProduct?.category_id,
    form.category_id
  )
  const subCatOpts = withCurrentReference(
    filteredSubs.map(s => ({ value: s._id || s.id, label: s.name })),
    editProduct?.sub_category_id,
    form.sub_category_id
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        style={{ maxWidth: 1200, width: '96vw', maxHeight: '96vh', overflowY: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header" style={{ position:'sticky', top:0, background:'var(--surface)', zIndex:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <Package size={18} style={{ color:'var(--primary)' }} />
            <span className="modal-title">{editProduct ? 'Edit Product' : 'Add New Product'}</span>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <button className="btn btn-secondary btn-sm" type="button"
              onClick={() => { setForm(EMPTY_FORM); setErrors({}); setImgResetKey(k=>k+1); setImageFiles([]); setExistingImages([]); setCustomSpecs([]) }}>
              Clear Form
            </button>
            <button className="modal-close" onClick={onClose}><X size={16} /></button>
          </div>
        </div>

        <div className="modal-body" style={{ padding:'24px 28px' }}>

          {/* ── STEP 1: PRODUCT TYPE + CATEGORY → SUB-CATEGORY → BRAND (required first) ── */}
          <FormSection title="Step 1 · Select Product Type, Category, Sub-Category & Brand" />
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr 1fr', gap:16 }}>
            {/* Product Type */}
            <div>
              <SelectField
                label="Product Type" required
                placeholder="Choose a product type"
                value={form.explicit_product_type}
                onChange={v => {
                  setForm(f => ({
                    ...f,
                    explicit_product_type: v,
                    // Preselect a sensible default unit for this product type (only when adding / not editing).
                    unit: editProduct ? f.unit : (CATEGORY_DEFAULT_UNIT[v] || f.unit),
                  }))
                }}
                options={PRODUCT_TYPES}
              />
              {errors.explicit_product_type && <span className="form-error">{errors.explicit_product_type}</span>}
              {form.explicit_product_type && (
                <div style={{ fontSize:11, color:'var(--primary)', marginTop:4, fontWeight:600 }}>
                  Form will show {shortLabelForType(form.explicit_product_type)}-specific fields
                </div>
              )}
            </div>
            {/* Category */}
            <div>
              <SearchableSelect
                label="Category"
                placeholder="Search categories..."
                value={form.category_id}
                onChange={v => {
                  const c = categories.find(x => String(x._id || x.id) === String(v))
                  const t = matchCategoryType(c?.name)
                  setForm(f => ({
                    ...f,
                    category_id: v,
                    sub_category_id: '',
                    // If user hasn't manually picked a product type, auto-suggest from category name.
                    explicit_product_type: f.explicit_product_type || t,
                    unit: editProduct ? f.unit : (CATEGORY_DEFAULT_UNIT[f.explicit_product_type || t] || f.unit),
                  }))
                }}
                options={catOpts}
                onCreate={onCreateCategory}
                createLabel="Add category"
                onDelete={onDeleteCategory
                  ? async (id, name) => {
                      const ok = await onDeleteCategory(id, name)
                      if (ok && String(form.category_id) === String(id)) {
                        setForm(f => ({ ...f, category_id: '', sub_category_id: '' }))
                      }
                    }
                  : undefined}
              />
              {errors.category_id && <span className="form-error">{errors.category_id}</span>}
            </div>
            {/* Subcategory */}
            <div>
              <SearchableSelect
                label={`Sub-Category${categoryHasSubs ? ' *' : ''}`}
                placeholder={form.category_id ? 'Search or add subcategory...' : 'Select a category first'}
                value={form.sub_category_id}
                onChange={v => set('sub_category_id', v)}
                options={subCatOpts}
                disabled={!form.category_id}
                onCreate={form.category_id && onCreateSubCategory
                  ? (name) => onCreateSubCategory(name, form.category_id)
                  : undefined}
                createLabel="Add sub-category"
                onDelete={onDeleteSubCategory
                  ? async (id, name) => {
                      const ok = await onDeleteSubCategory(id, name)
                      if (ok && String(form.sub_category_id) === String(id)) {
                        setForm(f => ({ ...f, sub_category_id: '' }))
                      }
                    }
                  : undefined}
              />
              {errors.sub_category_id && <span className="form-error">{errors.sub_category_id}</span>}
            </div>
            {/* Brand */}
            <div>
              <SearchableSelect
                label="Brand" required
                placeholder="Search brands..."
                value={form.brand_id}
                onChange={v => set('brand_id', v)}
                options={brandOpts}
                onCreate={onCreateBrand}
                createLabel="Add brand"
                onDelete={onDeleteBrand
                  ? async (id, name) => {
                      const ok = await onDeleteBrand(id, name)
                      if (ok && String(form.brand_id) === String(id)) {
                        setForm(f => ({ ...f, brand_id: '' }))
                      }
                    }
                  : undefined}
              />
              {errors.brand_id && <span className="form-error">{errors.brand_id}</span>}
            </div>
          </div>

          {!selectionComplete && !editProduct && (
            <div style={{
              marginTop:16, padding:'16px 18px', background:'var(--bg)',
              border:'1px dashed var(--border)', borderRadius:8, fontSize:13, color:'var(--text-muted)',
            }}>
              Please select <strong>Product Type</strong>{categoryHasSubs ? <>, <strong>Sub-Category</strong></> : ''} and <strong>Brand</strong> to continue adding the product details (Category is optional).
            </div>
          )}

          {selectionComplete && (<>

          {/* ── STEP 2: PRODUCT DETAILS ── */}
          <FormSection title="Step 2 · Product Details" />
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:16, marginTop:0 }}>
            <div>
              <label className="form-label">Product Code</label>
              <input className="form-control" placeholder="Will be auto-generated if left empty"
                value={form.code} onChange={e => set('code', e.target.value)} disabled={!!editProduct} />
            </div>
            {/*Product Name*/}
            <div>
              <label className="form-label">Product Name <span style={{ color:'var(--danger)' }}>*</span></label>
              <input name="name" className={`form-control${errors.name ? ' error' : ''}`} placeholder="Enter product name"
                value={form.name} onChange={e => set('name', e.target.value)} />
              {errors.name && <span className="form-error">{errors.name}</span>}
            </div>
            {/* HSN Code */}
            <div>
              <label className="form-label">HSN Code</label>
              <input className="form-control" placeholder="Enter HSN code (optional)"
                value={form.hsn_code} onChange={e => set('hsn_code', e.target.value)} />
            </div>
          </div>

          <div style={{ display:'grid', gridTemplateColumns:'1fr 2fr 1fr 1fr', gap:14, marginTop:14 }}>
            {/* Alias */}
            <div>
              <label className="form-label">Alias Name (optional)</label>
              <input className="form-control" placeholder="Enter alias / alternate name"
                value={form.alias} onChange={e => set('alias', e.target.value)} />
            </div>
            {/* Description */}
            <div>
              <label className="form-label">Description</label>
              <input className="form-control" placeholder="Enter product description"
                value={form.description} onChange={e => set('description', e.target.value)} />
            </div>
            {/* Unit */}
            <div>
              <SelectField
                label="Unit" required
                value={form.unit}
                onChange={v => set('unit', v)}
                options={UNITS.includes(form.unit) || !form.unit ? UNITS : [form.unit, ...UNITS]}
              />
              {errors.unit && <span className="form-error">{errors.unit}</span>}
            </div>
            {/* GST % */}
            <SelectField
              label="GST %"
              value={form.gst_percent}
              onChange={v => set('gst_percent', v)}
              options={GST_OPTS.map(g => ({ value: g, label: g + '%' }))}
            />
          </div>

          {/* ── DYNAMIC CATEGORY-SPECIFIC SPECIFICATIONS ── */}
          <FormSection title={categoryChosen ? `${labelForType(categoryType)} Specifications` : 'Specifications'} />
          {!categoryChosen ? (
            <div style={{
              padding:'16px 18px', background:'var(--bg)', border:'1px dashed var(--border)',
              borderRadius:8, fontSize:13, color:'var(--text-muted)',
            }}>
              Select a <strong>Category</strong> above to load the relevant specification fields for this product.
            </div>
          ) : (
            <>
              <div style={{ fontSize:12, color:'var(--text-muted)', marginBottom:10 }}>
                Fields below are tailored to <strong>{labelForType(categoryType)}</strong>. Required fields are marked *.
              </div>

              {(() => {
                // ── Group fields by their `section` property and render ──
                //    a FormSection heading whenever the section changes.
                //    Fields without a section property are placed at the start.
                const groups = []
                let currentSection = null
                let currentFields = []
                dynamicFields.forEach(f => {
                  const section = f.section || null
                  if (section !== currentSection) {
                    if (currentFields.length > 0 || currentSection != null) {
                      groups.push({ section: currentSection, fields: currentFields })
                    }
                    currentSection = section
                    currentFields = [f]
                  } else {
                    currentFields.push(f)
                  }
                })
                if (currentFields.length > 0 || currentSection != null) {
                  groups.push({ section: currentSection, fields: currentFields })
                }
                return groups.map((group, gi) => (
                  <div key={gi} style={{ marginBottom: gi < groups.length - 1 ? 4 : 0 }}>
                    {group.section && (
                      <FormSection title={group.section} />
                    )}
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:16 }}>
                      {group.fields.map(f => {
                        const val = getDynamic(f)
                        const errKey = `dyn_${f.key}`
                        if (f.type !== 'number') {
                          return (
                            <div key={f.key}>
                              <EditableSelect
                                label={f.label + (f.required ? ' *' : '')}
                                placeholder={f.placeholder || f.label}
                                value={val}
                                onChange={v => setDynamic(f, v)}
                                baseOptions={f.options || []}
                                fieldKey={`${categoryType}.${f.key}`}
                              />
                              {errors[errKey] && <span className="form-error">{errors[errKey]}</span>}
                            </div>
                          )
                        }
                        return (
                          <div key={f.key}>
                            <label className="form-label">
                              {f.label}{f.required && <span style={{ color:'var(--danger)' }}> *</span>}
                              {f.unit && <span style={{ fontWeight:400, color:'var(--text-muted)', fontSize:11 }}> ({f.unit})</span>}
                            </label>
                            <input
                              className={`form-control${errors[errKey] ? ' error' : ''}`}
                              type="number"
                              min="0"
                              step="any"
                              placeholder={f.placeholder || f.label}
                              value={val}
                              onChange={e => setDynamic(f, e.target.value)}
                            />
                            {errors[errKey] && <span className="form-error">{errors[errKey]}</span>}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))
              })()}

              {/* Common trade identifiers, shown for every category */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:14, marginTop:14 }}>
                <div>
                  <label className="form-label">Manufacturer</label>
                  <input className="form-control" placeholder="If different from brand" value={form.manufacturer} onChange={e=>set('manufacturer',e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Barcode / EAN</label>
                  <input className="form-control" placeholder="Barcode/EAN" value={form.barcode} onChange={e=>set('barcode',e.target.value)} />
                </div>
              </div>

              {/* ── ADMIN-ADDED CUSTOM SPECIFICATIONS ── */}
              <div style={{ marginTop:18 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
                  <span style={{ fontSize:12, fontWeight:700, color:'var(--text)' }}>Additional Specifications</span>
                  <button type="button" className="btn btn-secondary btn-sm" style={{ gap:6 }}
                    onClick={() => setCustomSpecs(list => [...list, { label:'', value:'' }])}>
                    <Plus size={13}/> Add Specification
                  </button>
                </div>
                {customSpecs.length === 0 ? (
                  <div style={{ fontSize:12, color:'var(--text-muted)' }}>
                    Need a field that isn't listed above? Click <strong>Add Specification</strong> to add your own (e.g. Batch No, Shade, Warranty).
                  </div>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    {customSpecs.map((spec, idx) => (
                      <div key={idx} style={{ display:'grid', gridTemplateColumns:'1fr 1fr auto', gap:10, alignItems:'center' }}>
                        <input className="form-control" placeholder="Specification name (e.g. Shade)"
                          value={spec.label}
                          onChange={e => setCustomSpecs(list => list.map((s,i) => i===idx ? { ...s, label:e.target.value } : s))} />
                        <input className="form-control" placeholder="Value (e.g. Dark)"
                          value={spec.value}
                          onChange={e => setCustomSpecs(list => list.map((s,i) => i===idx ? { ...s, value:e.target.value } : s))} />
                        <button type="button" title="Remove specification"
                          className="btn btn-ghost btn-xs" style={{ color:'var(--danger)' }}
                          onClick={() => setCustomSpecs(list => list.filter((_,i) => i!==idx))}>
                          <Trash2 size={14}/>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* PRICING */}
          <FormSection title="Pricing" />
          <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:16 }}>
            <PriceInput label="Purchase Rate"   value={form.purchase_rate}   onChange={v=>set('purchase_rate',v)} />
            <PriceInput label="MRP"             value={form.mrp}             onChange={v=>set('mrp',v)} />
          </div>

          {/* OPENING STOCK — new products only; editing stock is done in Inventory */}
          {!editProduct && (() => {
            const activeWarehouses = warehouses.filter(w => w.is_active !== false)
            return (<>
              <FormSection title="Opening Stock" />
              {activeWarehouses.length === 0 ? (
                <div style={{ fontSize:12.5, color:'#9A3412', background:'#FFF7ED', border:'1px solid #FED7AA', borderRadius:8, padding:'10px 12px' }}>
                  No active warehouse yet. Add one in Master Management › Warehouse Master to put opening stock in while creating a product.
                  You can still save the product now and add stock later.
                </div>
              ) : (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:16 }}>
                  <div>
                    <label className="form-label">Opening Stock{form.unit ? ` (${form.unit})` : ''}</label>
                    <input type="number" min="0" step="any" name="opening_stock"
                      className={`form-control${errors.opening_stock ? ' error' : ''}`}
                      placeholder="0 = no stock yet"
                      value={form.opening_stock}
                      onChange={e => {
                        const v = e.target.value
                        set('opening_stock', v)
                        // Only one warehouse: choose it for the user.
                        if (Number(v) > 0 && !form.warehouse_id && activeWarehouses.length === 1) set('warehouse_id', String(activeWarehouses[0]._id))
                      }} />
                    {errors.opening_stock && <span className="form-error">{errors.opening_stock}</span>}
                  </div>
                  <div>
                    <label className="form-label">Warehouse {Number(form.opening_stock) > 0 && <span style={{ color:'var(--danger)' }}>*</span>}</label>
                    <select name="warehouse_id" className={`form-control${errors.warehouse_id ? ' error' : ''}`}
                      value={form.warehouse_id} onChange={e => set('warehouse_id', e.target.value)}>
                      <option value="">Select warehouse</option>
                      {activeWarehouses.map(w => (
                        <option key={w._id} value={w._id}>{w.name}{w.warehouse_code ? ` (${w.warehouse_code})` : ''}</option>
                      ))}
                    </select>
                    {errors.warehouse_id && <span className="form-error">{errors.warehouse_id}</span>}
                  </div>
                  <div style={{ gridColumn:'1 / -1', fontSize:11.5, color:'var(--text-muted)' }}>
                    This quantity goes into the selected warehouse as soon as the product is saved and shows in Inventory › Stock Dashboard.
                  </div>
                </div>
              )}
            </>)
          })()}

          </>)}

          {/* ── IMAGES ── Always rendered OUTSIDE selectionComplete gate so preview state survives re-renders */}
          <FormSection title="Product Images" />
          <ImagePicker
            existingUrls={existingImages}
            onFilesChange={setImageFiles}
            onRemoveExisting={idx => setExistingImages(p => p.filter((_,i)=>i!==idx))}
            resetKey={imgResetKey}
            initialFiles={imageFiles}
          />

        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ position:'sticky', bottom:0, background:'var(--surface)', zIndex:10 }}>
          <button className="btn btn-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="button" disabled={saving || !selectionComplete} onClick={handleSave}
            style={{ minWidth:120 }} title={!selectionComplete ? 'Select Product Type, Category, Sub-Category and Brand first' : ''}>
            {saving ? 'Saving...' : 'Preview & Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// PRODUCT DETAIL VIEW MODAL — clean full-detail layout
// ══════════════════════════════════════════════════════════════
// Opens Sticker Print with this product ticked. Printing needs products.update or grn.entry.
const stickerPrintPath = (p) => `/sticker-print?productId=${encodeURIComponent(p._id || p.id)}`
const STICKER_PRINT_PERMISSIONS = ['products.update', 'grn.entry']

// Sales executives see only the fields of the columns the owner allowed. Fields with no column
// of their own (colour, origin, attributes, stock levels...) are hidden for them as well.
function maskProductForColumns(p, allowed) {
  if (!p) return p
  const has = (k) => allowed.has(k)
  const out = { ...p }
  if (!has('image')) out.image_urls = []
  if (!has('owner') && !has('ownerCode') && !has('ownerType')) out.company_id = null
  if (!has('brand')) { out.brand_name = ''; out.brand_id = null }
  if (!has('category')) { out.category_name = ''; out.category_id = null }
  if (!has('subcategory')) { out.sub_category_name = ''; out.sub_category_id = null }
  if (!has('collection')) out.collection = ''
  if (!has('size')) out.size = ''
  if (!has('finish')) out.finish = ''
  if (!has('surface')) out.surface = ''
  if (!has('thickness')) out.thickness = ''
  if (!has('tileType')) out.tile_type = ''
  if (!has('grade')) out.grade = ''
  if (!has('packing')) { out.pcs_per_box = ''; out.sqft_per_box = ''; out.weight_per_box = '' }
  if (!has('unit')) out.unit = ''
  if (!has('gst')) out.gst_percent = null
  if (!has('hsn')) out.hsn_code = ''
  if (!has('mrp')) out.mrp = 0
  if (!has('purchase')) { out.purchase_price = 0; out.purchase_rate = 0 }
  Object.assign(out, {
    color: '', application: '', anti_skid: '', origin: '', manufacturer: '', barcode: '', design: '',
    attributes: {}, min_stock_level: null, reorder_level: null,
  })
  return out
}

function ProductViewModal({ product: rawProduct, loading, onClose, onEdit, canEdit, canExport, allowedColumns }) {
  const [imgIdx, setImgIdx] = useState(0)
  const navigate = useNavigate()
  const { hasAnyPermission } = useAuth()
  if (!rawProduct) return null
  const p = allowedColumns ? maskProductForColumns(rawProduct, allowedColumns) : rawProduct
  const show = (key) => !allowedColumns || allowedColumns.has(key)

  const images = (p.image_urls || []).filter(Boolean)
  const v   = (x) => (x && String(x).trim()) ? String(x).trim() : null
  const fmtN = (n) => {
    const num = parseFloat(n) || 0
    return num > 0 ? `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null
  }
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }) : null

  // Determine product type for section labels & field names
  const effCatType = p.category_type || matchCategoryType(p.category_name || p.category_id?.name) || 'other'
  const isStoneProduct = ['granite','marble','stone_block'].includes(effCatType)
  const isBlockProduct = ['stone_block'].includes(effCatType)

  // Spec section title, icon, and labels based on product type
  const specSectionTitle = (() => {
    if (effCatType === 'granite')     return { icon:'🪨', title:'Granite Specifications' }
    if (effCatType === 'marble')      return { icon:'💠', title:'Marble Specifications' }
    if (effCatType === 'stone_block') return { icon:'🧱', title:'Stone Block Specifications' }
    if (effCatType === 'tiles')       return { icon:'🔲', title:'Tile Specifications' }
    if (effCatType === 'sanitaryware')return { icon:'🚿', title:'Sanitaryware Specifications' }
    if (effCatType === 'blocks')      return { icon:'🧱', title:'Block Specifications' }
    if (effCatType === 'non_sanitary')return { icon:'🛠️', title:'Item Specifications' }
    return { icon:'📋', title:'Product Specifications' }
  })()

  // Size label varies by product type
  const sizeLabel = isBlockProduct ? 'Block Size'
                  : isStoneProduct ? 'Slab / Tile Size'
                  : 'Tile Size'
  const typeLabel = isBlockProduct ? 'Stone Type'
                  : isStoneProduct ? 'Product Form'
                  : 'Tile Type'
  // Packing unit: crate for stone, box for tiles
  const packUnit = isStoneProduct ? 'Crate' : 'Box'

  // Map an attribute key to a friendly label using the schema, with a unit suffix
  // when defined; falls back to a humanized key.
  const attrLabel = (key) => {
    for (const list of Object.values(PRODUCT_FIELD_SCHEMA)) {
      const def = list.find(f => f.key === key)
      if (def) return def.unit ? `${def.label} (${def.unit})` : def.label
    }
    return humanizeKey(key)
  }

  // ── helpers ──
  const SectionTitle = ({ icon, title }) => (
    <div style={{ display:'flex', alignItems:'center', gap:7, padding:'14px 0 8px', borderBottom:'2px solid var(--border)', marginBottom:12 }}>
      <span style={{ fontSize:14 }}>{icon}</span>
      <span style={{ fontSize:12, fontWeight:800, textTransform:'uppercase', letterSpacing:'.07em', color:'var(--text-muted)' }}>{title}</span>
    </div>
  )

  const Field = ({ label, value, mono, highlight, showEmpty }) => {
    const has = !!v(value)
    if (!has && !showEmpty) return null
    return (
      <div style={{ minWidth:0 }}>
        <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.06em', color:'var(--text-muted)', marginBottom:3 }}>{label}</div>
        <div style={{
          fontSize: highlight ? 14 : 13,
          fontWeight: highlight ? 700 : 500,
          color: has ? 'var(--text)' : 'var(--text-light)',
          fontFamily: mono ? 'monospace' : 'inherit',
          wordBreak: 'break-word',
        }}>{has ? value : '—'}</div>
      </div>
    )
  }

  const PriceBox = ({ label, value, primary }) => {
    const txt = fmtN(value)
    if (!txt) return null
    return (
      <div style={{
        background: primary ? '#FFF3EC' : 'var(--bg)',
        border: `1px solid ${primary ? '#FD5C02' : 'var(--border)'}`,
        borderRadius: 10, padding:'12px 14px', textAlign:'center',
      }}>
        <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.06em', color: primary ? '#FD5C02' : 'var(--text-muted)', marginBottom:4 }}>{label}</div>
        <div style={{ fontSize:17, fontWeight:800, color: primary ? '#FD5C02' : 'var(--text)' }}>{txt}</div>
      </div>
    )
  }

  // pricing array — only show non-zero
  const prices = [
    { label:'MRP',            value: p.mrp,                                primary: true },
    { label:'Purchase Rate',  value: p.purchase_price || p.purchase_rate },
  ].filter(x => (parseFloat(x.value) || 0) > 0)

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth:900, width:'100%', maxHeight:'92vh', overflowY:'auto' }}
        onClick={e => e.stopPropagation()}>

        {/* ── Sticky Header ── */}
        <div className="modal-header" style={{ position:'sticky', top:0, background:'var(--surface)', zIndex:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:0, flex:1 }}>
            <Package size={18} style={{ color:'var(--primary)', flexShrink:0 }}/>
            <div style={{ minWidth:0 }}>
              <div style={{ fontSize:15, fontWeight:800, color:'var(--text)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.name}</div>
              {p.code && (
                <span style={{ fontSize:11, fontFamily:'monospace', color:'var(--primary)', background:'rgba(253,92,2,.08)', padding:'1px 8px', borderRadius:5 }}>{p.code}</span>
              )}
            </div>
          </div>
          <div style={{ display:'flex', gap:7, flexShrink:0 }}>
            {canExport && (
              <button className="btn btn-sm" onClick={() => downloadProduct(p)}
                style={{ background:'var(--info)', color:'#fff', gap:5 }}>
                <Download size={13}/> Download
              </button>
            )}
            {canEdit && (
              <button className="btn btn-sm btn-secondary" onClick={() => onEdit(p)} style={{ gap:5 }}>
                <Edit2 size={13}/> Edit
              </button>
            )}
            <button className="modal-close" onClick={onClose}><X size={16}/></button>
          </div>
        </div>
        {/* Loading bar — shows while fetching full data */}
        {loading && (
          <div style={{ height:3, background:'var(--border)', position:'relative', overflow:'hidden' }}>
            <div style={{ position:'absolute', height:'100%', width:'40%', background:'var(--primary)',
              animation:'slideBar 1s ease-in-out infinite alternate',
              borderRadius:2 }}/>
          </div>
        )}
        <style>{`@keyframes slideBar{from{left:-40%}to{left:100%}}`}</style>

        <div className="modal-body" style={{ padding:'20px 22px' }}>
          {/* ── Top: Image + Basic Info side by side ── */}
          <div style={{ display:'grid', gridTemplateColumns:'200px 1fr', gap:20, marginBottom:4 }}>

            {/* Image Gallery */}
            <div>
              {show('image') && <div style={{
                width:'100%', aspectRatio:'1/1', borderRadius:10,
                background:'var(--bg)', border:'1px solid var(--border)',
                overflow:'hidden', position:'relative',
              }}>
                {images.length > 0
                  ? <img src={imgUrl(images[imgIdx])} alt={p.name}
                      style={{ width:'100%', height:'100%', objectFit:'cover' }}/>
                  : <div style={{ width:'100%', height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', gap:6 }}>
                      <Package size={36} style={{ opacity:.2 }}/>
                      <span style={{ fontSize:11 }}>No image</span>
                    </div>
                }
                {images.length > 1 && (
                  <>
                    <button onClick={() => setImgIdx(i => (i-1+images.length)%images.length)}
                      style={{ position:'absolute', left:4, top:'50%', transform:'translateY(-50%)', background:'rgba(0,0,0,.4)', border:'none', borderRadius:'50%', width:24, height:24, color:'#fff', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <ChevronLeft size={13}/>
                    </button>
                    <button onClick={() => setImgIdx(i => (i+1)%images.length)}
                      style={{ position:'absolute', right:4, top:'50%', transform:'translateY(-50%)', background:'rgba(0,0,0,.4)', border:'none', borderRadius:'50%', width:24, height:24, color:'#fff', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <ChevronRight size={13}/>
                    </button>
                    <div style={{ position:'absolute', bottom:5, left:'50%', transform:'translateX(-50%)', display:'flex', gap:4 }}>
                      {images.map((_,i) => (
                        <div key={i} onClick={() => setImgIdx(i)} style={{ width:6, height:6, borderRadius:'50%', background: i===imgIdx ? '#FD5C02' : 'rgba(255,255,255,.6)', cursor:'pointer' }}/>
                      ))}
                    </div>
                  </>
                )}
              </div>}
              {/* Thumbnails */}
              {images.length > 1 && (
                <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginTop:7 }}>
                  {images.map((u,i) => (
                    <img key={i} src={imgUrl(u)} alt="" onClick={() => setImgIdx(i)}
                      style={{ width:40, height:40, objectFit:'cover', borderRadius:6, cursor:'pointer',
                        border: `2px solid ${i===imgIdx ? '#FD5C02' : 'var(--border)'}` }}/>
                  ))}
                </div>
              )}
              {/* Status badge */}
              <div style={{ marginTop:10, display:'flex', flexDirection:'column', gap:6 }}>
                {show('status') && (
                  <span className={`badge ${p.is_active !== false ? 'badge-green' : 'badge-gray'}`} style={{ alignSelf:'flex-start' }}>
                    {p.is_active !== false ? '● Active' : '● Inactive'}
                  </span>
                )}
                {!allowedColumns && v(p.product_type) && <span className="badge badge-blue" style={{ alignSelf:'flex-start', fontSize:11 }}>{p.product_type}</span>}
                {!allowedColumns && v(p.sales_type)   && <span className="badge badge-purple" style={{ alignSelf:'flex-start', fontSize:11 }}>{p.sales_type}</span>}
              </div>
            </div>

            {/* Basic Info grid */}
            <div>
              <SectionTitle icon="📋" title="Basic Information" />
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'10px 16px' }}>
                <Field label="Product Code"  value={v(p.code)}                                       mono highlight showEmpty />
                <Field label="Product Name"  value={v(p.name)}                                       highlight showEmpty />
                <Field label="Alias"         value={v(p.alias)} showEmpty />
                <Field label="Owner Company" value={v(p.company_id?.name)} />
                <Field label="Company Type"  value={v(p.company_id?.biz_type)} />
                {show('addedBy') && <Field label="Added By"      value={creatorLabelOf(p)} highlight />}
                {show('brand') && <Field label="Brand"         value={v(p.brand_name)    || v(p.brand_id?.name)} showEmpty />}
                {show('category') && <Field label="Category"      value={v(p.category_name) || v(p.category_id?.name)} showEmpty />}
                {show('subcategory') && <Field label="Sub-Category"  value={v(p.sub_category_name) || v(p.sub_category_id?.name)} showEmpty />}
                {show('unit') && <Field label="Unit"          value={v(p.unit)} showEmpty />}
                {show('gst') && <Field label="GST %"         value={p.gst_percent != null ? `${p.gst_percent}%` : null} showEmpty />}
                {show('hsn') && <Field label="HSN Code"      value={v(p.hsn_code)} showEmpty />}
              </div>
              {v(p.description) && (
                <div style={{ marginTop:10 }}>
                  <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.06em', color:'var(--text-muted)', marginBottom:3 }}>Description</div>
                  <div style={{ fontSize:13, color:'var(--text)', lineHeight:1.5, background:'var(--bg)', padding:'8px 12px', borderRadius:7, border:'1px solid var(--border)' }}>{p.description}</div>
                </div>
              )}
            </div>
          </div>

          {/* ── Product Type-Specific Specifications from columns ── */}
          {(v(p.size)||v(p.finish)||v(p.color)||v(p.surface)||v(p.thickness)||v(p.grade)||v(p.tile_type)||v(p.application)||v(p.anti_skid)||v(p.origin)||v(p.manufacturer)||v(p.barcode)) && (
            <div>
              <SectionTitle icon={specSectionTitle.icon} title={specSectionTitle.title} />
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'10px 16px' }}>
                <Field label={sizeLabel}       value={p.size ? p.size.toUpperCase()+' MM' : null} />
                <Field label="Finish"          value={v(p.finish)} />
                <Field label="Colour"          value={v(p.color)} />
                <Field label="Surface"         value={v(p.surface)} />
                <Field label="Thickness"       value={v(p.thickness)} />
                <Field label="Grade"           value={v(p.grade)} />
                <Field label={typeLabel}       value={v(p.tile_type)} />
                <Field label="Application"     value={v(p.application)} />
                <Field label="Anti Skid"       value={v(p.anti_skid)} />
                <Field label="Origin"          value={v(p.origin)} />
                <Field label="Manufacturer"    value={v(p.manufacturer)} />
                <Field label="Barcode / EAN"   value={v(p.barcode)} />
              </div>
            </div>
          )}

          {/* ── Packing & Collection ── */}
          {(v(p.design)||v(p.collection)||v(p.pcs_per_box)||v(p.sqft_per_box)||v(p.weight_per_box)) && (
            <div>
              <SectionTitle icon="📦" title={isStoneProduct ? `Packing & Details` : `Packing & Collection`} />
              <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:'10px 16px' }}>
                <Field label="Design"                 value={v(p.design)} />
                <Field label="Collection"             value={v(p.collection)} />
                <Field label={`Pcs / ${packUnit}`}    value={p.pcs_per_box    ? String(p.pcs_per_box)                                    : null} />
                <Field label={`Sqft / ${packUnit}`}   value={p.sqft_per_box   ? `${parseFloat(p.sqft_per_box).toFixed(2)} Sq.Ft`          : null} />
                <Field label={`Weight / ${packUnit}`} value={p.weight_per_box ? `${parseFloat(p.weight_per_box).toFixed(2)} Kg`           : null} />
              </div>
            </div>
          )}

          {/* ── Additional (category-specific) Specifications from attributes ── */}
          {p.attributes && typeof p.attributes === 'object' && Object.keys(p.attributes).filter(k => v(p.attributes[k])).length > 0 && (
            <div>
              <SectionTitle icon="🧩" title={`${labelForType(p.category_type || matchCategoryType(p.category_name || p.category_id?.name))} Specifications`} />
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'10px 16px' }}>
                {Object.entries(p.attributes)
                  .filter(([, val]) => v(val))
                  .map(([key, val]) => (
                    <Field key={key} label={attrLabel(key)} value={String(val)} />
                  ))}
              </div>
            </div>
          )}

          {/* ── Pricing ── */}
          {prices.length > 0 && (
            <div>
              <SectionTitle icon="₹" title="Pricing" />
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10 }}>
                {prices.map(px => <PriceBox key={px.label} label={px.label} value={px.value} primary={px.primary}/>)}
              </div>
              {(parseFloat(p.min_stock_level)>0 || parseFloat(p.reorder_level)>0) && (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'10px 16px', marginTop:12 }}>
                  {parseFloat(p.min_stock_level)>0 && <Field label="Min Stock Level" value={String(p.min_stock_level)}/>}
                  {parseFloat(p.reorder_level)>0    && <Field label="Reorder Level"   value={String(p.reorder_level)}/>}
                </div>
              )}
            </div>
          )}

          {/* ── Timestamps ── */}
          {(p.created_at || p.updated_at) && (
            <div style={{ marginTop:14, paddingTop:10, borderTop:'1px solid var(--border)', display:'flex', gap:20 }}>
              {fmtDate(p.created_at) && <span style={{ fontSize:11, color:'var(--text-muted)' }}>Created: {fmtDate(p.created_at)}</span>}
              {fmtDate(p.updated_at) && <span style={{ fontSize:11, color:'var(--text-muted)' }}>Updated: {fmtDate(p.updated_at)}</span>}
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="modal-footer" style={{ position:'sticky', bottom:0, background:'var(--surface)', zIndex:10 }}>
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          {!p.is_platform_product && hasAnyPermission(STICKER_PRINT_PERMISSIONS) && (
            <button className="btn btn-sm btn-secondary" onClick={() => navigate(stickerPrintPath(p))} style={{ gap:5 }}>
              <Printer size={13}/> Print Sticker
            </button>
          )}
          {canExport && (
            <button className="btn btn-sm" onClick={() => downloadProduct(p)}
              style={{ background:'var(--info)', color:'#fff', gap:5 }}>
              <Download size={13}/> Download Sheet
            </button>
          )}
          {canEdit && (
            <button className="btn btn-primary" onClick={() => onEdit(p)}>
              <Edit2 size={13}/> Edit Product
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function RecycleBinModal({ onClose, onRestored, canRestore }) {
  const [items,   setItems]   = useState([])
  const [loading, setLoading] = useState(true)
  const [search,  setSearch]  = useState('')
  const [busy,    setBusy]    = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await productApi.getRecycleBin({ search })
      const data = res?.data
      setItems(Array.isArray(data) ? data : Array.isArray(res) ? res : [])
    } catch { setItems([]) }
    finally { setLoading(false) }
  }, [search])

  useEffect(() => { load() }, [load])

  const handleRestore = async (id) => {
    if (!canRestore) return
    setBusy(id)
    try {
      await productApi.restore(id)
      setItems(p => p.filter(x => (x._id || x.id) !== id))
      onRestored()
    } catch (e) { alert('Restore failed: ' + (e?.message || 'Error')) }
    finally { setBusy(null) }
  }

  const fmtDate = (d) => d
    ? new Date(d).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' })
    : '—'

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth:720, width:'100%', maxHeight:'88vh', overflowY:'auto' }}
        onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="modal-header" style={{ position:'sticky', top:0, background:'var(--surface)', zIndex:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <Trash2 size={16} style={{ color:'var(--danger)' }}/>
            <span className="modal-title">Recycle Bin</span>
            <span style={{ fontSize:11, color:'var(--text-muted)', background:'var(--bg)', padding:'2px 8px', borderRadius:10 }}>
              {items.length} item{items.length !== 1 ? 's' : ''}
            </span>
          </div>
          <button className="modal-close" onClick={onClose}><X size={16}/></button>
        </div>

        <div className="modal-body">
          {/* Search */}
          <div className="search-bar" style={{ marginBottom:14 }}>
            <Search size={14}/>
            <input placeholder="Search deleted products…" value={search}
              onChange={e => setSearch(e.target.value)}/>
          </div>

          {loading && (
            <div style={{ textAlign:'center', padding:40 }}><div className="spinner"/></div>
          )}

          {!loading && items.length === 0 && (
            <div className="empty-state" style={{ padding:'40px 20px' }}>
              <div className="empty-state-icon">🗑️</div>
              <h3>Recycle Bin is empty</h3>
              <p>Deleted products will appear here and can be restored.</p>
            </div>
          )}

          {!loading && items.length > 0 && (
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              {items.map(p => {
                const id     = p._id || p.id
                const isBusy = busy === id
                const thumb  = (p.image_urls || []).filter(Boolean)[0]
                return (
                  <div key={id} style={{
                    display:'flex', alignItems:'center', gap:12,
                    padding:'12px 14px', background:'var(--bg)',
                    borderRadius:10, border:'1px solid var(--border)',
                  }}>
                    {/* Thumbnail */}
                    {thumb
                      ? <img src={imgUrl(thumb)} alt="" style={{ width:48, height:48, borderRadius:7, objectFit:'cover', flexShrink:0, border:'1px solid var(--border)' }}/>
                      : <div style={{ width:48, height:48, borderRadius:7, background:'var(--border)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                          <Package size={18} style={{ color:'var(--text-muted)' }}/>
                        </div>
                    }

                    {/* Info */}
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontWeight:700, fontSize:13 }}>{p.name}</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2, display:'flex', gap:8, flexWrap:'wrap' }}>
                        {p.code         && <span style={{ fontFamily:'monospace', color:'var(--primary)' }}>{p.code}</span>}
                        {p.brand_name   && <span>{p.brand_name}</span>}
                        {p.category_name && <span>{p.category_name}</span>}
                        {p.size         && <span>{p.size.toUpperCase()}</span>}
                        {p.finish       && <span>{p.finish}</span>}
                      </div>
                      <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:2 }}>
                        Deleted: {fmtDate(p.deleted_at)}
                      </div>
                    </div>

                    {/* Actions */}
                    {canRestore && (
                      <div style={{ display:'flex', gap:6, flexShrink:0 }}>
                        <button
                          className="btn btn-sm"
                          disabled={isBusy}
                          onClick={() => handleRestore(id)}
                          style={{ background:'var(--success)', color:'#fff', fontSize:12, gap:5 }}
                        >
                          <RotateCcw size={12}/> {isBusy ? '…' : 'Restore'}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ position:'sticky', bottom:0, background:'var(--surface)', zIndex:10 }}>
          <span style={{ fontSize:12, color:'var(--text-muted)', flex:1 }}>
            Restore a deleted product to return it to the products list
          </span>
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// SHARED DETAILS PICKER — which product details each granted company may see
// (enforced by the backend; a company with no saved choice sees every detail)
// ══════════════════════════════════════════════════════════════
const SHARE_COLUMN_OPTIONS = [
  { key:'image', label:'Image' }, { key:'code', label:'Product Code' }, { key:'name', label:'Product Name', locked:true },
  { key:'brand', label:'Brand' }, { key:'category', label:'Category' }, { key:'size', label:'Size / Thickness' },
  { key:'surface', label:'Surface / Finish' }, { key:'packing', label:'Packing' }, { key:'tax', label:'GST / HSN' },
  { key:'price', label:'Price' }, { key:'description', label:'Description' }, { key:'stock', label:'Stock' },
  { key:'owner', label:'Owner' },
]
const SHARE_KEYS = SHARE_COLUMN_OPTIONS.map(o => o.key)

function SharedColumnsPicker({ codes, companies, value, onChange }) {
  const [open, setOpen] = useState(null)
  if (!codes.length) return null
  const colsOf = code => value[code] || SHARE_KEYS
  const nameOf = code => companies.find(c => String(c.company_code || '').trim().toUpperCase() === code)?.name || ''
  const setFor = (list, key, on) => {
    const next = { ...value }
    list.forEach(code => {
      const cur = new Set(colsOf(code))
      if (on) cur.add(key); else cur.delete(key)
      next[code] = SHARE_KEYS.filter(k => cur.has(k))
    })
    onChange(next)
  }
  const grid = (list) => (
    <div style={{ display:'grid', gridTemplateColumns:'repeat(3, minmax(0,1fr))', gap:'6px 12px' }}>
      {SHARE_COLUMN_OPTIONS.map(o => {
        const n = list.filter(code => colsOf(code).includes(o.key)).length
        const checked = !!o.locked || n === list.length
        return (
          <label key={o.key} style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, cursor: o.locked ? 'default' : 'pointer', color: o.locked ? 'var(--text-muted)' : 'var(--text)' }}>
            <input type="checkbox" checked={checked} disabled={!!o.locked}
              ref={el => { if (el) el.indeterminate = !o.locked && n > 0 && n < list.length }}
              onChange={() => setFor(list, o.key, !checked)}/>
            {o.label}
          </label>
        )
      })}
    </div>
  )
  return (
    <div style={{ marginTop:14, border:'1px solid var(--border)', borderRadius:8, padding:12 }}>
      <div style={{ fontSize:13, fontWeight:700, color:'var(--text)' }}>
        Details shared {codes.length > 1 ? `with all ${codes.length} selected companies` : `with ${nameOf(codes[0]) || codes[0]}`}
      </div>
      <div style={{ fontSize:11, color:'var(--text-muted)', margin:'2px 0 10px' }}>
        Unticked details stay hidden from {codes.length > 1 ? 'these companies' : 'this company'}. Product name is always shown.
      </div>
      {grid(codes)}
      {codes.length > 1 && (
        <div style={{ marginTop:12, borderTop:'1px solid var(--border)', paddingTop:8 }}>
          <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:4 }}>Different details for one company:</div>
          {codes.map(code => (
            <div key={code} style={{ padding:'4px 0' }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:12 }}>
                <span style={{ fontFamily:'monospace', fontWeight:700 }}>{code}</span>
                <span style={{ flex:1, minWidth:0, color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{nameOf(code)}</span>
                <span style={{ color:'var(--text-muted)' }}>{colsOf(code).length} of {SHARE_KEYS.length}</span>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setOpen(open === code ? null : code)}>{open === code ? 'Done' : 'Customize'}</button>
              </div>
              {open === code && <div style={{ padding:'8px 0 4px' }}>{grid([code])}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// BULK ACCESS MODAL — assign visibility for multiple products at once
// ══════════════════════════════════════════════════════════════
function BulkAccessModal({ productIds, products, onClose, onSaved, onError }) {
  const [companies,     setCompanies]     = useState([])
  const [loading,       setLoading]       = useState(true)
  const [saving,        setSaving]        = useState(false)
  const [search,        setSearch]        = useState('')
  const [sharedWithAll, setSharedWithAll] = useState(true)
  const [selected,      setSelected]      = useState(new Set())
  const [cols,          setCols]          = useState({})   // code → shared detail keys
  const defaultCols = () => SHARE_KEYS

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res  = await companyApi.list({ limit: 200 })
        const list = res?.data?.companies || res?.companies || []
        if (alive) setCompanies(list)
      } catch (e) {
        if (alive) onError?.(e?.message || 'Failed to load companies.')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [onError])

  const toggle = (code) => {
    const upper = String(code || '').trim().toUpperCase()
    if (!upper) return
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(upper)) next.delete(upper)
      else next.add(upper)
      return next
    })
    setCols(c => (c[upper] ? c : { ...c, [upper]: defaultCols(upper) }))
  }

  const filtered = companies.filter(c => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return (
      String(c.company_code || '').toLowerCase().includes(q) ||
      String(c.name || '').toLowerCase().includes(q)
    )
  })

  const save = async () => {
    setSaving(true)
    try {
      const payload = {
        shared_with_all:       sharedWithAll,
        allowed_company_codes: sharedWithAll ? [] : Array.from(selected),
        company_columns: sharedWithAll ? {} : Object.fromEntries(Array.from(selected).map(c => [c, cols[c] || defaultCols(c)])),
      }
      // Update all selected products one by one
      await Promise.all(productIds.map(id => productApi.updateAccess(id, payload)))
      onSaved?.()
    } catch (e) {
      onError?.(e?.message || 'Failed to update access.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth:600, width:'100%' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:36, height:36, borderRadius:'50%', background:'#EFF6FF', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <Lock size={18} style={{ color:'#3B82F6' }}/>
            </div>
            <div>
              <span className="modal-title">Bulk Access Control</span>
              <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                Applying to {productIds.length} product{productIds.length !== 1 ? 's' : ''}
                {products.length <= 5 && products.length > 0
                  ? ': ' + products.map(p => p.name).join(', ')
                  : ''}
              </div>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}><X size={16}/></button>
        </div>

        <div className="modal-body" style={{ paddingTop:14 }}>
          {/* Visibility mode */}
          <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:14 }}>
            <label style={{ display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer', padding:'10px 12px', border:`1px solid ${sharedWithAll ? '#3B82F6' : 'var(--border)'}`, borderRadius:8, background: sharedWithAll ? '#EFF6FF' : 'var(--card)' }}>
              <input type="radio" name="bulk_access_mode" checked={sharedWithAll} onChange={() => setSharedWithAll(true)} style={{ marginTop:2 }}/>
              <span>
                <span style={{ fontSize:13, fontWeight:700, color:'var(--text)', display:'flex', alignItems:'center', gap:6 }}>
                  <Globe size={14} style={{ color:'#3B82F6' }}/> Visible to everyone
                </span>
                <span style={{ display:'block', fontSize:11, color:'var(--text-muted)' }}>All registered companies can see these products.</span>
              </span>
            </label>
            <label style={{ display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer', padding:'10px 12px', border:`1px solid ${!sharedWithAll ? '#7C3AED' : 'var(--border)'}`, borderRadius:8, background: !sharedWithAll ? '#F5F3FF' : 'var(--card)' }}>
              <input type="radio" name="bulk_access_mode" checked={!sharedWithAll} onChange={() => setSharedWithAll(false)} style={{ marginTop:2 }}/>
              <span>
                <span style={{ fontSize:13, fontWeight:700, color:'var(--text)', display:'flex', alignItems:'center', gap:6 }}>
                  <Lock size={14} style={{ color:'#7C3AED' }}/> Only selected companies
                </span>
                <span style={{ display:'block', fontSize:11, color:'var(--text-muted)' }}>Only companies you pick below can see these products.</span>
              </span>
            </label>
          </div>

          {/* Company picker — only when restricted mode */}
          {!sharedWithAll && (
            <>
              <div style={{ position:'relative', marginBottom:10 }}>
                <Search size={14} style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)' }}/>
                <input
                  className="form-input"
                  placeholder="Search companies by name or code…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft:32 }}
                />
              </div>

              {loading ? (
                <div style={{ textAlign:'center', padding:'20px 0', color:'var(--text-muted)', fontSize:13 }}>Loading companies…</div>
              ) : filtered.length === 0 ? (
                <div style={{ textAlign:'center', padding:'20px 0', color:'var(--text-muted)', fontSize:13 }}>No companies found.</div>
              ) : (
                <div style={{ maxHeight:300, overflowY:'auto', border:'1px solid var(--border)', borderRadius:8 }}>
                  {filtered.map(c => {
                    const code = String(c.company_code || '').toUpperCase()
                    const isSelected = selected.has(code)
                    return (
                      <label
                        key={c._id || c.id}
                        style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 14px', cursor:'pointer', borderBottom:'1px solid var(--border)', background: isSelected ? '#F5F3FF' : 'transparent' }}
                      >
                        <input type="checkbox" checked={isSelected} onChange={() => toggle(code)} />
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontSize:13, fontWeight:600, color:'var(--text)' }}>{c.name}</div>
                          <div style={{ fontSize:11, color:'var(--text-muted)', display:'flex', gap:8 }}>
                            <span>{c.company_code}</span>
                            <span style={{ color:'#7C3AED' }}>{c.biz_type}</span>
                          </div>
                        </div>
                        {isSelected && <CheckCircle size={16} style={{ color:'#7C3AED', flexShrink:0 }}/>}
                      </label>
                    )
                  })}
                </div>
              )}

              {selected.size > 0 && (
                <div style={{ marginTop:8, fontSize:12, color:'#7C3AED', fontWeight:600 }}>
                  {selected.size} {selected.size !== 1 ? 'companies' : 'company'} selected
                </div>
              )}

              <SharedColumnsPicker codes={Array.from(selected)} companies={companies} value={cols} onChange={setCols}/>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || (!sharedWithAll && selected.size === 0)}>
            {saving ? 'Saving…' : `Apply to ${productIds.length} Product${productIds.length !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// PRODUCT ACCESS MODAL — assign product visibility by company code
// ══════════════════════════════════════════════════════════════
function ProductAccessModal({ product, onClose, onSaved, onError }) {
  const [companies, setCompanies] = useState([])
  const [loading, setLoading]     = useState(true)
  const [saving, setSaving]       = useState(false)
  const [search, setSearch]       = useState('')
  const [sharedWithAll, setSharedWithAll] = useState(product?.shared_with_all !== false)
  // Set of allowed company codes (UPPERCASE).
  const [selected, setSelected]   = useState(() => {
    const codes = Array.isArray(product?.allowed_company_codes) ? product.allowed_company_codes : []
    return new Set(codes.map(c => String(c || '').trim().toUpperCase()).filter(Boolean))
  })
  // code → shared detail keys (starts from what was saved on the product)
  const [cols, setCols] = useState(() => ({ ...(product?.company_columns || {}) }))
  const defaultCols = (code) => product?.company_columns?.[code] || SHARE_KEYS

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res = await companyApi.list({ limit: 200 })
        const list = res?.data?.companies || res?.companies || []
        if (alive) setCompanies(list)
      } catch (e) {
        if (alive) onError?.(e?.message || 'Failed to load companies.')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [onError])

  const toggle = (code) => {
    const upper = String(code || '').trim().toUpperCase()
    if (!upper) return
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(upper)) next.delete(upper)
      else next.add(upper)
      return next
    })
    setCols(c => (c[upper] ? c : { ...c, [upper]: defaultCols(upper) }))
  }

  const filtered = companies.filter(c => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return (
      String(c.company_code || '').toLowerCase().includes(q) ||
      String(c.name || '').toLowerCase().includes(q) ||
      String(c.biz_type || '').toLowerCase().includes(q)
    )
  })

  const save = async () => {
    setSaving(true)
    try {
      await productApi.updateAccess(product._id || product.id, {
        shared_with_all: sharedWithAll,
        allowed_company_codes: sharedWithAll ? [] : Array.from(selected),
        company_columns: sharedWithAll ? {} : Object.fromEntries(Array.from(selected).map(c => [c, cols[c] || defaultCols(c)])),
      })
      onSaved?.()
    } catch (e) {
      onError?.(e?.message || 'Failed to update access.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560, width:'100%' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:36, height:36, borderRadius:'50%', background:'#EFF6FF', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <Lock size={18} style={{ color:'#3B82F6' }}/>
            </div>
            <div>
              <span className="modal-title">Manage Product Access</span>
              <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                {product?.name} {product?.code ? `· ${product.code}` : ''}
              </div>
            </div>
          </div>
          <button className="modal-close" onClick={onClose}><X size={16}/></button>
        </div>

        <div className="modal-body" style={{ paddingTop:14 }}>
          {/* Visibility mode */}
          <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:14 }}>
            <label style={{ display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer', padding:'10px 12px', border:`1px solid ${sharedWithAll ? '#3B82F6' : 'var(--border)'}`, borderRadius:8, background: sharedWithAll ? '#EFF6FF' : '#fff' }}>
              <input type="radio" name="access_mode" checked={sharedWithAll} onChange={() => setSharedWithAll(true)} style={{ marginTop:2 }}/>
              <span style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                <Globe size={16} style={{ color:'#3B82F6', marginTop:1 }}/>
                <span>
                  <span style={{ fontSize:13, fontWeight:700, color:'var(--text)' }}>Visible to everyone</span>
                  <span style={{ display:'block', fontSize:11, color:'var(--text-muted)' }}>All companies can see this product.</span>
                </span>
              </span>
            </label>
            <label style={{ display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer', padding:'10px 12px', border:`1px solid ${!sharedWithAll ? '#3B82F6' : 'var(--border)'}`, borderRadius:8, background: !sharedWithAll ? '#EFF6FF' : '#fff' }}>
              <input type="radio" name="access_mode" checked={!sharedWithAll} onChange={() => setSharedWithAll(false)} style={{ marginTop:2 }}/>
              <span style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                <Users size={16} style={{ color:'#3B82F6', marginTop:1 }}/>
                <span>
                  <span style={{ fontSize:13, fontWeight:700, color:'var(--text)' }}>Only selected companies</span>
                  <span style={{ display:'block', fontSize:11, color:'var(--text-muted)' }}>Only companies whose unique code you select below can see this product.</span>
                </span>
              </span>
            </label>
          </div>

          {!sharedWithAll && (
            <>
              <div style={{ position:'relative', marginBottom:10 }}>
                <Search size={14} style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)' }}/>
                <input
                  className="input"
                  placeholder="Search by code, name or type…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  style={{ paddingLeft:30, width:'100%' }}
                />
              </div>

              <div style={{ fontSize:11, color:'var(--text-muted)', marginBottom:6 }}>
                {selected.size} {selected.size === 1 ? 'company' : 'companies'} selected
              </div>

              <div style={{ maxHeight:280, overflowY:'auto', border:'1px solid var(--border)', borderRadius:8 }}>
                {loading ? (
                  <div style={{ padding:20, textAlign:'center', fontSize:12, color:'var(--text-muted)' }}>Loading companies…</div>
                ) : filtered.length === 0 ? (
                  <div style={{ padding:20, textAlign:'center', fontSize:12, color:'var(--text-muted)' }}>No companies found.</div>
                ) : (
                  filtered.map(c => {
                    const code = String(c.company_code || '').trim().toUpperCase()
                    const checked = code && selected.has(code)
                    return (
                      <label key={c._id} style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 12px', borderBottom:'1px solid var(--border)', cursor: code ? 'pointer' : 'not-allowed', background: checked ? '#F0F9FF' : '#fff' }}>
                        <input type="checkbox" checked={!!checked} disabled={!code} onChange={() => toggle(code)}/>
                        <span style={{ flex:1, minWidth:0 }}>
                          <span style={{ display:'flex', alignItems:'center', gap:8 }}>
                            <span style={{ fontSize:12, fontWeight:700, color:'var(--text)', fontFamily:'monospace' }}>{code || '— no code —'}</span>
                            {c.biz_type && <span style={{ fontSize:10, padding:'1px 6px', borderRadius:4, background:'#F1F5F9', color:'#475569', fontWeight:700 }}>{c.biz_type}</span>}
                          </span>
                          <span style={{ display:'block', fontSize:11, color:'var(--text-muted)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{c.name}</span>
                        </span>
                      </label>
                    )
                  })
                )}
              </div>

              <SharedColumnsPicker codes={Array.from(selected)} companies={companies} value={cols} onChange={setCols}/>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save Access'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════
// MAIN PAGE
// ══════════════════════════════════════════════════════════════
const ALL_COLUMNS = [
  { key:'image',      label:'Image' },
  { key:'code',       label:'Product Code' },
  { key:'name',       label:'Product Name' },
  { key:'owner',      label:'Owner' },
  { key:'ownerCode',  label:'Owner Code' },
  { key:'ownerType',  label:'Owner Type' },
  { key:'addedBy',    label:'Added By (User)' },
  { key:'brand',      label:'Brand' },
  { key:'category',   label:'Category' },
  { key:'subcategory', label:'Uses' },
  { key:'collection', label:'Collection' },
  { key:'size',       label:'Size' },
  { key:'finish',     label:'Finish' },
  { key:'surface',    label:'Surface' },
  { key:'thickness',  label:'Thickness' },
  { key:'tileType',   label:'Type' },
  { key:'grade',      label:'Grade' },
  { key:'packing',    label:'Packing' },
  { key:'unit',       label:'Unit' },
  { key:'gst',        label:'GST %' },
  { key:'hsn',        label:'HSN Code' },
  { key:'mrp',        label:'MRP' },
  { key:'purchase',   label:'Purchase Price' },
  { key:'retail',     label:'Retail Rate' },
  { key:'wholesale',  label:'Wholesale Rate' },
  { key:'status',     label:'Status' },
]
// Always visible to sales executives (and not switchable in the owner's dialog). Mirrors
// `locked` in BDMTILES-Backend/config/productColumns.js. The Actions/View column is not a
// data column, so it is always rendered.
const LOCKED_COLUMNS = ['code', 'name']
const COL_LABEL = Object.fromEntries(ALL_COLUMNS.map(c => [c.key, c.label]))
const COL_ALIGN = { packing:'center', unit:'center', gst:'center', mrp:'right', purchase:'right', retail:'right', wholesale:'right' }
const DEFAULT_COLS = ['image','code','name','owner','brand','category','subcategory','size','finish','unit','gst','mrp','status']

export default function ProductManagement({
  products = [], categories = [], subCategories = [], brands = [], warehouses = [],
  addProduct, updateProduct, loadingData,
  addCategory, addBrand, addSubCategory,
  deleteCategory, deleteBrand, deleteSubCategory,
  fetchAll,
  // mode: 'admin' (default) shows only Admin-created products.
  //       'external' shows only Wholesaler/Retailer-created products (read-only view).
  mode = 'admin',
}) {
  const { canPerform, hasFeature } = usePermissions()
  const { user, hasAnyPermission } = useAuth()
  const navigate = useNavigate()
  const canPrintSticker = hasAnyPermission(STICKER_PRINT_PERMISSIONS)
  const isSuperAdmin = ['super_admin', 'owner'].includes(user?.role)
  const mayCreate = canPerform(MODULES.PRODUCTS, 'create')
  const mayEdit = canPerform(MODULES.PRODUCTS, 'edit')
  const mayDelete = canPerform(MODULES.PRODUCTS, 'delete')
  const mayViewDeleted = canPerform(MODULES.PRODUCTS, 'view_deleted')
  const mayRestore = canPerform(MODULES.PRODUCTS, 'restore')
  const mayExport = canPerform(MODULES.PRODUCTS, 'export')

  const [search,       setSearch]       = useState('')
  const [page,         setPage]         = useState(1)
  const [showAll,      setShowAll]      = useState(false)   // "View all products" toggle
  // columnOrder = ordered list of the columns the user has chosen to show.
  const [columnOrderRaw, setColumnOrder] = useState(() => DEFAULT_COLS)

  // ── Sales Executive column visibility (set by owner/admin, stored on the server) ──
  const isSalesExec = user?.role === 'sales_executive'
  const canManageSeColumns = ['owner', 'super_admin', 'admin'].includes(user?.role)
  const [seColumns, setSeColumns] = useState(null)          // null = not loaded yet
  useEffect(() => {
    if (!isSalesExec) return
    let cancelled = false
    api.get('/products/sales-executive-columns', { silent: true })
      .then(res => { if (!cancelled) setSeColumns(res?.data?.columns || res?.columns || LOCKED_COLUMNS) })
      .catch(() => { if (!cancelled) setSeColumns(LOCKED_COLUMNS) })   // fail closed: identity columns only
    return () => { cancelled = true }
  }, [isSalesExec])
  // null for everyone except sales executives.
  const allowedColumns = useMemo(
    () => (isSalesExec ? new Set([...(seColumns || []), ...LOCKED_COLUMNS]) : null),
    [isSalesExec, seColumns]
  )
  const pickerColumns = allowedColumns ? ALL_COLUMNS.filter(c => allowedColumns.has(c.key)) : ALL_COLUMNS
  // The personal column choice can only narrow what a sales executive is allowed to see.
  const columnOrder = useMemo(
    () => (allowedColumns ? columnOrderRaw.filter(k => allowedColumns.has(k)) : columnOrderRaw),
    [allowedColumns, columnOrderRaw]
  )

  const [seModalOpen, setSeModalOpen] = useState(false)
  const [seDraft, setSeDraft] = useState([])
  const [seSaving, setSeSaving] = useState(false)
  const [seError, setSeError] = useState('')
  const openSeModal = async () => {
    setSeError(''); setSeModalOpen(true); setSeDraft(ALL_COLUMNS.map(c => c.key))
    try {
      const res = await api.get('/products/sales-executive-columns', { silent: true })
      setSeDraft([...new Set([...(res?.data?.columns || res?.columns || ALL_COLUMNS.map(c => c.key)), ...LOCKED_COLUMNS])])
    } catch (e) { setSeError(e?.message || 'Could not load the saved setting.') }
  }
  const toggleSeDraft = (key) => {
    if (LOCKED_COLUMNS.includes(key)) return
    setSeDraft(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])
  }
  const saveSeColumns = async () => {
    setSeSaving(true); setSeError('')
    try {
      const res = await api.put('/products/sales-executive-columns', { columns: seDraft })
      if (res?.success === false) throw new Error(res.message || 'Save failed')
      setSeModalOpen(false)
      fire('Sales executive columns saved')
    } catch (e) { setSeError(e?.response?.data?.message || e?.message || 'Save failed') }
    finally { setSeSaving(false) }
  }
  // Excel-like resizing: per-column widths (px) and a uniform row height (px).
  const [colWidths, setColWidths] = useState({})   // { key: widthPx }
  const [rowHeight, setRowHeight] = useState(36)
  const resizeRef = useRef(null)  // active drag info
  const startColResize = (key, e) => {
    e.preventDefault(); e.stopPropagation()
    const th = e.currentTarget.closest('th')
    resizeRef.current = { type:'col', key, startX: e.clientX, startW: th ? th.offsetWidth : 120 }
    const move = (ev) => {
      const r = resizeRef.current; if (!r) return
      const w = Math.max(48, r.startW + (ev.clientX - r.startX))
      setColWidths(prev => ({ ...prev, [r.key]: w }))
    }
    const up = () => { resizeRef.current = null; document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up) }
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up)
  }
  const startRowResize = (e) => {
    e.preventDefault(); e.stopPropagation()
    resizeRef.current = { type:'row', startY: e.clientY, startH: rowHeight }
    const move = (ev) => {
      const r = resizeRef.current; if (!r) return
      setRowHeight(Math.max(28, Math.min(120, r.startH + (ev.clientY - r.startY))))
    }
    const up = () => { resizeRef.current = null; document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up) }
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up)
  }
  const visibleCols = { has: (k) => columnOrder.includes(k), size: columnOrder.length }
  const [colPickerOpen, setColPickerOpen] = useState(false)
  const [colSearch, setColSearch] = useState('')
  const colPickerRef = useRef(null)
  const toggleCol = (key) => setColumnOrder(prev =>
    prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])
  const moveCol = (key, dir) => setColumnOrder(prev => {
    const i = prev.indexOf(key)
    const j = i + dir
    if (i < 0 || j < 0 || j >= prev.length) return prev
    const next = [...prev]
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  })
  useEffect(() => {
    if (!colPickerOpen) return
    const handler = (e) => { if (colPickerRef.current && !colPickerRef.current.contains(e.target)) setColPickerOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [colPickerOpen])


  const [filterBrand,  setFilterBrand]  = useState('')
  const [filterCat,    setFilterCat]    = useState('')
  const [filterSubCat, setFilterSubCat] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterSize,   setFilterSize]   = useState('')
  const [filterFinish, setFilterFinish] = useState('')
  const [filterType,   setFilterType]   = useState('')
  const [filterApp,    setFilterApp]    = useState('')
  const [filterOwner,     setFilterOwner]     = useState('')   // external: product owner company
  const [filterWarehouse, setFilterWarehouse] = useState('')   // external: warehouse holding stock
  const [showModal,    setShowModal]    = useState(false)
  const [editItem,     setEditItem]     = useState(null)
  const [viewItem,     setViewItem]     = useState(null)
  const [viewLoading,  setViewLoading]  = useState(false)
  const [showBin,      setShowBin]      = useState(false)
  const [showBulk,     setShowBulk]     = useState(false)
  const [saving,       setSaving]       = useState(false)
  const [toast,        setToast]        = useState({ msg:'', type:'success' })
  const [adminProducts, setAdminProducts] = useState(null)
  const [adminLoading,  setAdminLoading]  = useState(false)
  const [adminError,    setAdminError]    = useState('')
  const [editTaxonomy,  setEditTaxonomy]  = useState(null)
  const [accessTarget,  setAccessTarget]  = useState(null)  // product whose access is being managed
  const [selectedIds,   setSelectedIds]   = useState(new Set())  // bulk selection
  const [showBulkAccess, setShowBulkAccess] = useState(false)

  const loadAdminProducts = useCallback(async () => {
    if (!isSuperAdmin) {
      setAdminProducts(null)
      setAdminError('')
      return
    }
    setAdminLoading(true)
    setAdminError('')
    try {
      const allProducts = []
      let page = 1
      let hasNext = false
      do {
        const response = await productApi.listAll({ page, limit: 500 })
        const payload = response?.data || response
        allProducts.push(...(Array.isArray(payload?.products) ? payload.products : []))
        hasNext = payload?.pagination?.hasNext === true
        page += 1
      } while (hasNext)
      setAdminProducts(allProducts)
    } catch (error) {
      console.error('[Products] Failed to load Super Admin catalogue:', error)
      const message = error?.message || 'Could not load the product catalogue.'
      setAdminError(message)
    } finally {
      setAdminLoading(false)
    }
  }, [isSuperAdmin])

  useEffect(() => { loadAdminProducts() }, [loadAdminProducts])

  // Partner Products for a company: also the admin products the Super Admin gave it access to
  // (Products → Access). Read-only here.
  const [grantedProducts, setGrantedProducts] = useState([])
  useEffect(() => {
    if (isSuperAdmin || mode !== 'external') return
    let cancelled = false
    api.get('/products', { params: { limit: 100 } })
      .then(res => {
        const list = res?.data || []
        if (!cancelled) setGrantedProducts(list.filter(p => p.is_platform_product))
      })
      .catch(() => { /* keep own list */ })
    return () => { cancelled = true }
  }, [isSuperAdmin, mode])

  const rawCatalog = isSuperAdmin
    ? (Array.isArray(adminProducts) ? adminProducts : [])
    : products
  const partnerGranted = !isSuperAdmin && mode === 'external' ? grantedProducts : []
  // Split the catalogue by who created each product:
  //   'admin'    → Admin-created products only (this is the main Products page)
  //   'external' → Wholesaler / Retailer app products only (separate page)
  const catalogProducts = rawCatalog.filter(p => {
    const t = creatorTypeOf(p)
    const isExternal = t === 'Wholesaler' || t === 'Retailer'
    return mode === 'external' ? isExternal : !isExternal
  }).concat(partnerGranted)
  // ── Company view ─────────────────────────────────────────────
  // Every product belongs to one company (its brand: BDM TILES, Parryware, JK ...). The page
  // shows one company at a time, BDM first; the others stay hidden until picked. Products
  // without a company are listed under "Unassigned" so they are never lost.
  const companyView = mode !== 'external'
  const UNASSIGNED = '__unassigned__'
  // "All Companies": every company's products in one list.
  const ALL_COMPANIES = '__all__'
  const [company, setCompany] = useState('')
  const brandIdOfProduct = (p) => String(p.brand_id?._id || p.brand_id || '')
  const companyOptions = useMemo(() => {
    if (!companyView) return []
    const names = new Map(brands.map(b => [String(b._id || b.id), b.name]))
    const counts = new Map()
    for (const p of catalogProducts) {
      const id = brandIdOfProduct(p) || UNASSIGNED
      counts.set(id, (counts.get(id) || 0) + 1)
      if (id !== UNASSIGNED && !names.has(id)) names.set(id, p.brand_id?.name || p.brand_name || 'Unknown company')
    }
    const isBdm = (n) => /^bdm\b/i.test(String(n || '').trim())
    const opts = [...counts.keys()].filter(id => id !== UNASSIGNED).map(id => ({ value: id, name: names.get(id) || 'Unknown company', count: counts.get(id) }))
    opts.sort((a, b) => (isBdm(b.name) - isBdm(a.name)) || a.name.localeCompare(b.name))
    // BDM is listed even before it has products, because it is the default view.
    const bdmBrand = brands.find(b => isBdm(b.name))
    if (bdmBrand && !opts.some(o => o.value === String(bdmBrand._id || bdmBrand.id))) opts.unshift({ value: String(bdmBrand._id || bdmBrand.id), name: bdmBrand.name, count: 0 })
    if (counts.get(UNASSIGNED)) opts.push({ value: UNASSIGNED, name: 'Unassigned (no company)', count: counts.get(UNASSIGNED) })
    if (opts.length) opts.unshift({ value: ALL_COMPANIES, name: 'All Companies', count: catalogProducts.length })
    return opts
  }, [companyView, brands, catalogProducts]) // eslint-disable-line react-hooks/exhaustive-deps
  // Default: BDM. If the chosen company disappears (e.g. its last product deleted), go back to BDM.
  useEffect(() => {
    if (!companyView || !companyOptions.length) return
    if (company && companyOptions.some(o => o.value === company)) return
    // Default stays the first real company (BDM), not "All Companies".
    setCompany((companyOptions.find(o => o.value !== ALL_COMPANIES) || companyOptions[0]).value)
  }, [companyView, companyOptions, company])
  const selectedCompany = companyOptions.find(o => o.value === company) || null
  const showingAllCompanies = company === ALL_COMPANIES
  // The rest of the page (stats, filters, table) only ever sees the selected company's products.
  const companyProducts = companyView
    ? (showingAllCompanies
      ? catalogProducts
      : company ? catalogProducts.filter(p => (brandIdOfProduct(p) || UNASSIGNED) === company) : [])
    : catalogProducts
  const productTableLoading = isSuperAdmin ? adminLoading : loadingData
  const currentCompanyId = user?.company_id?._id || user?.company_id || ''
  const isOwnedProduct = (product) => {
    if (!isSuperAdmin) return true
    const ownerCompanyId = product?.company_id?._id || product?.company_id || ''
    return Boolean(currentCompanyId) && String(ownerCompanyId) === String(currentCompanyId)
  }
  const canManageProduct = (product) => !product?.is_platform_product && (isSuperAdmin || isOwnedProduct(product))

  const fire = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg:'', type:'success' }), 3200)
  }

  const topLevelCats = categories.filter(c => !c.parent_id)

  const filteredSubs = subCategories.filter(s => {
    const pid = s.parent_id?.toString() || s.category_id?.toString()
    return pid === filterCat
  })

  // unique values for dynamic filter dropdowns
  const uniqueSizes  = [...new Set(companyProducts.map(p => p.size).filter(Boolean))].sort()
  const uniqueFinish = [...new Set(companyProducts.map(p => p.finish).filter(Boolean))].sort()
  const uniqueTypes  = [...new Set(companyProducts.map(p => p.tile_type).filter(Boolean))].sort()
  const uniqueApps   = [...new Set(companyProducts.map(p => p.application).filter(Boolean))].sort()
  // ── Owner / warehouse aware filter options (external products page) ──
  const isExt = mode === 'external'
  const ownerIdOf = (p) => String(p.company_id?._id || p.company_id || '')
  const uniqOpts = (list) => {
    const seen = new Map()
    list.forEach(o => { if (o.value && o.label && !seen.has(o.value)) seen.set(o.value, o) })
    return [...seen.values()].sort((a, b) => String(a.label).localeCompare(String(b.label)))
  }
  const scopedProducts = (isExt && filterOwner) ? companyProducts.filter(p => ownerIdOf(p) === filterOwner) : companyProducts
  const ownerOpts = isExt ? uniqOpts(catalogProducts.map(p => ({
    value: ownerIdOf(p),
    label: p.company_id?.name ? `${p.company_id.name}${p.company_id.company_code ? ` (${p.company_id.company_code})` : ''}` : '',
  }))) : []
  // Only brands that at least one listed product actually uses (no empty brands in the filter).
  const brandNameById = new Map(brands.map(b => [String(b._id || b.id), b.name]))
  const brandOpts = uniqOpts(scopedProducts.map(p => {
    const id = String(p.brand_id?._id || p.brand_id || '')
    return { value: id, label: p.brand_id?.name || brandNameById.get(id) || p.brand_name || '' }
  }))
  const catOpts = isExt
    ? uniqOpts(scopedProducts.map(p => ({ value: String(p.category_id?._id || p.category_id || ''), label: p.category_id?.name || p.category_name || '' })))
    : topLevelCats.map(c => ({ value: c._id || c.id, label: c.name }))
  const subOpts = isExt
    ? uniqOpts(scopedProducts
        .filter(p => String(p.category_id?._id || p.category_id || '') === filterCat)
        .map(p => ({ value: String(p.sub_category_id?._id || p.sub_category_id || ''), label: p.sub_category_id?.name || p.sub_category_name || '' })))
    : filteredSubs.map(s => ({ value: s._id || s.id, label: s.name }))
  const warehouseOpts = isExt
    ? uniqOpts(scopedProducts.flatMap(p => (p.warehouses || []).map(w => ({ value: String(w._id), label: w.name || w.warehouse_code || '' }))))
    : []

  const activeFilters = [filterBrand, filterCat, filterSubCat, filterStatus,
    filterSize, filterFinish, filterType, filterApp, filterOwner, filterWarehouse].filter(Boolean).length

  const clearAll = () => {
    setSearch(''); setFilterBrand(''); setFilterCat(''); setFilterSubCat('')
    setFilterStatus(''); setFilterSize(''); setFilterFinish('')
    setFilterType(''); setFilterApp(''); setFilterOwner(''); setFilterWarehouse('')
  }

  const filtered = companyProducts.filter(p => {
    const q = search.toLowerCase()
    const owner = p.company_id && typeof p.company_id === 'object' && (p.company_id.name || p.company_id.company_code)
      ? p.company_id
      : null
    if (q && !((p.name||'').toLowerCase().includes(q) ||
               (p.code||'').toLowerCase().includes(q) ||
               (p.brand_name||p.brand_id?.name||'').toLowerCase().includes(q) ||
               (p.category_name||p.category_id?.name||'').toLowerCase().includes(q) ||
               (owner?.name||'').toLowerCase().includes(q) ||
               (owner?.company_code||'').toLowerCase().includes(q))) return false
    const bid = p.brand_id?._id    || p.brand_id    || ''
    const cid = p.category_id?._id || p.category_id || ''
    const sid = p.sub_category_id?._id || p.sub_category_id || ''
    if (filterBrand  && bid !== filterBrand)  return false
    if (filterCat    && cid !== filterCat)    return false
    if (filterSubCat && sid !== filterSubCat) return false
    if (filterStatus === 'active' && p.is_active === false) return false
    if (filterStatus === 'discontinued' && p.is_active !== false) return false
    if (filterStatus === 'hidden' && !(p.is_hidden === true || p.hidden === true || p.is_visible === false)) return false
    if (filterSize   && (p.size   ||'').toLowerCase() !== filterSize.toLowerCase())   return false
    if (filterFinish && (p.finish ||'').toLowerCase() !== filterFinish.toLowerCase()) return false
    if (filterType   && (p.tile_type   ||'').toLowerCase() !== filterType.toLowerCase())   return false
    if (filterApp    && (p.application ||'').toLowerCase() !== filterApp.toLowerCase())    return false
    if (filterOwner  && String(p.company_id?._id || p.company_id || '') !== filterOwner) return false
    if (filterWarehouse && !(p.warehouses || []).some(w => String(w._id) === filterWarehouse)) return false
    return true
  })

  // ── Pagination (10 rows per page) ──────────────────────────
  const total       = filtered.length
  const pageSize    = showAll ? Math.max(total, 1) : PAGE_SIZE
  const totalPages  = Math.max(1, Math.ceil(total / pageSize))
  const safePage    = Math.min(page, totalPages)
  const paged       = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  // Reset to the first page whenever the search text or any filter changes,
  // so the user never lands on an out-of-range page after narrowing results.
  useEffect(() => { setPage(1) }, [company, search, filterBrand, filterCat, filterSubCat, filterStatus, filterSize, filterFinish, filterType, filterApp, filterOwner, filterWarehouse])
  // Another company's filters do not carry over (its sizes, finishes ... are different).
  useEffect(() => {
    setFilterBrand(''); setFilterSize(''); setFilterFinish(''); setFilterType(''); setFilterApp('')
    setSelectedIds(new Set())
  }, [company])

  // ── Bulk "Select All" helpers ──────────────────────────────
  // Selects every product currently shown after filters (across all pages).
  const selectAllRef        = useRef(null)
  const allFilteredIds      = filtered.map(p => p._id || p.id)
  const selectedInFiltered  = allFilteredIds.filter(id => selectedIds.has(id)).length
  const allSelected        = allFilteredIds.length > 0 && selectedInFiltered === allFilteredIds.length
  const someSelected        = selectedInFiltered > 0 && selectedInFiltered < allFilteredIds.length
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])
  const toggleSelectAll = () => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (allSelected) allFilteredIds.forEach(id => next.delete(id))
      else allFilteredIds.forEach(id => next.add(id))
      return next
    })
  }

  const openAdd = () => {
    if (!mayCreate) return fire('You have view-only access. Product creation is not allowed.', 'error')
    setEditItem(null); setShowModal(true)
  }
  const openEdit = async (p) => {
    if (!mayEdit) return fire('You do not have permission to edit products.', 'error')
    if (!canManageProduct(p)) return fire('You cannot edit this product.', 'error')

    setEditTaxonomy(null)
    if (isSuperAdmin && !isOwnedProduct(p)) {
      const ownerCompanyId = p?.company_id?._id || p?.company_id
      const productId = p?._id || p?.id
      try {
        const response = ownerCompanyId
          ? await productApi.getCompanyTaxonomy(ownerCompanyId)
          : await productApi.getProductTaxonomy(productId)
        const payload = response?.data || response
        setEditTaxonomy({
          brands: Array.isArray(payload?.brands) ? payload.brands : [],
          categories: Array.isArray(payload?.categories) ? payload.categories : [],
          subCategories: Array.isArray(payload?.subCategories) ? payload.subCategories : [],
        })
      } catch (error) {
        const message = error?.message || 'Could not load the owner company taxonomy.'
        return fire(message, 'error')
      }
    }

    setEditItem(p); setViewItem(null); setShowModal(true)
  }
  const openRecycleBin = () => {
    if (!mayViewDeleted) return fire('You do not have permission to view deleted products.', 'error')
    setShowBin(true)
  }
  const openView   = async (p) => {
    // Show modal immediately with list data, then fetch full details
    setViewItem(p)
    if (p?.is_platform_product) return   // shared admin product: the list row is all this company may see
    setViewLoading(true)
    try {
      const id  = p._id || p.id
      const res = await productApi.get(id)
      const full = res?.data || res
      if (full) setViewItem(full)
    } catch { /* keep showing list data on error */ }
    finally { setViewLoading(false) }
  }
  const closeModal = ()  => { setShowModal(false); setEditItem(null); setEditTaxonomy(null) }
  const closeView  = ()  => { setViewItem(null); setViewLoading(false) }

  const handleSave = async (payload) => {
    const requiredActionAllowed = editItem ? mayEdit : mayCreate
    if (!requiredActionAllowed) return fire('You do not have permission for this product action.', 'error')
    if (editItem && !canManageProduct(editItem)) return fire('You cannot edit this product.', 'error')
    setSaving(true)
    try {
      const res = editItem
        ? await updateProduct?.(editItem._id || editItem.id, payload, editItem)
        : await addProduct?.(payload)
      if (res?.success === false) { fire(`Error: ${res.message}`, 'error'); return }
      if (isSuperAdmin) await loadAdminProducts()
      fire(editItem ? 'Product updated successfully' : 'Product created successfully')
      closeModal()
    } catch (err) {
      fire(`Error: ${err.message || 'Something went wrong'}`, 'error')
    } finally { setSaving(false) }
  }

  const handleDiscontinue = async (product) => {
    if (!mayEdit) return fire('You do not have permission to discontinue products.', 'error')
    if (!canManageProduct(product)) return fire('You cannot manage this product.', 'error')
    const id = product._id || product.id
    setSaving(true)
    try {
      const result = await updateProduct?.(id, { is_active: false }, product)
      if (result?.success === false) throw new Error(result.message || 'Product update failed')
      if (isSuperAdmin) await loadAdminProducts()
      fire('Product discontinued')
    } catch (err) {
      fire(`Error: ${err.message || 'Could not discontinue product'}`, 'error')
      if (isSuperAdmin) await loadAdminProducts()
    } finally { setSaving(false) }
  }

  // Reactivate (continue) a discontinued product.
  const handleContinue = async (product) => {
    if (!mayEdit) return fire('You do not have permission to change products.', 'error')
    if (!canManageProduct(product)) return fire('You cannot manage this product.', 'error')
    const id = product._id || product.id
    setSaving(true)
    try {
      const result = await updateProduct?.(id, { is_active: true }, product)
      if (result?.success === false) throw new Error(result.message || 'Product update failed')
      if (isSuperAdmin) await loadAdminProducts()
      fire('Product continued (Active)')
    } catch (err) {
      fire(`Error: ${err.message || 'Could not continue product'}`, 'error')
      if (isSuperAdmin) await loadAdminProducts()
    } finally { setSaving(false) }
  }

  const fmtP = (v) => {
    const n = parseFloat(v) || 0
    return n > 0 ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits:2 })}` : '—'
  }

  // inline filter select — polished look
  const FS = ({ val, setVal, opts, ph }) => (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <select
        value={val}
        onChange={e => setVal(e.target.value)}
        style={{
          fontSize: 12,
          padding: '7px 28px 7px 12px',
          border: val ? '1.5px solid #FD5C02' : '1.5px solid var(--border)',
          borderRadius: 8,
          appearance: 'none',
          cursor: 'pointer',
          outline: 'none',
          background: val ? '#FFF3EC' : 'var(--surface)',
          color: val ? '#D94B00' : 'var(--text-muted)',
          fontWeight: val ? 700 : 500,
          minWidth: 110,
          boxShadow: val ? '0 0 0 3px rgba(253,92,2,0.10)' : 'var(--shadow)',
          transition: 'all 0.15s',
        }}
      >
        <option value="" style={{ color: 'var(--text-muted)' }}>{ph}</option>
        {opts.map(o => (
          <option key={typeof o === 'string' ? o : o.value} value={typeof o === 'string' ? o : o.value} style={{ color: 'var(--text)' }}>
            {typeof o === 'string' ? o : o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={11}
        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: val ? '#FD5C02' : 'var(--text-muted)' }}
      />
    </div>
  )

  const chipX = (label, onClear) => (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 8px 3px 10px',
      borderRadius: 20,
      fontSize: 11, fontWeight: 600,
      background: '#FFF3EC',
      color: '#D94B00',
      border: '1px solid #FED7B8',
    }}>
      {label}
      <button
        onClick={onClear}
        style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#D94B00', lineHeight: 1, padding: '0 1px', fontSize: 14, display: 'flex', alignItems: 'center' }}
      >×</button>
    </span>
  )

  return (
    <div className="pm-root">
      {/* Breadcrumb */}
      <div className="breadcrumb">
        <span>Product Setup</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-active">Products</span>
      </div>

      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">{mode === 'external' ? 'Wholesaler / Retailer Products' : 'Product Management'}</div>
          <div className="page-desc">
            {mode === 'external'
              ? 'Products added by wholesalers and retailers from their apps (read-only)'
              : 'Manage your complete product catalogue with pricing and specifications'}
          </div>
        </div>
        <div className="page-header-actions">
          {mode !== 'external' && mayViewDeleted && (
            <button className="btn btn-secondary" onClick={openRecycleBin} style={{ gap:6 }}>
              <Trash2 size={14} style={{ color:'var(--danger)' }}/> Recycle Bin
            </button>
          )}
          {mode !== 'external' && hasFeature('bulk_import') && (
            <button className="btn btn-secondary" onClick={() => setShowBulk(true)} style={{ gap:6 }}>
              <Upload size={14}/> Import (Excel / PDF)
            </button>
          )}
          {mode !== 'external' && mayCreate && (
            <button className="btn btn-primary" onClick={openAdd}>
              <Plus size={14}/> New Product
            </button>
          )}
        </div>
      </div>

      {showBulk && (
        <BulkUploadProducts
          onClose={() => setShowBulk(false)}
          onDone={async () => {
            // Refresh product list and close modal once refresh is done.
            if (isSuperAdmin) {
              await loadAdminProducts()
            } else {
              await fetchAll?.()
            }
            setShowBulk(false)
          }}
        />
      )}

      {isSuperAdmin && adminError ? (
        <div style={{
          display:'flex', alignItems:'center', justifyContent:'space-between', gap:12,
          background:'#FEF2F2', color:'#991B1B', border:'1px solid #FECACA',
          borderRadius:10, padding:'11px 14px', marginBottom:16,
        }}>
          <div>
            <div style={{ fontSize:13, fontWeight:800 }}>Could not load all company products</div>
            <div style={{ fontSize:12, marginTop:2 }}>{adminError}</div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={loadAdminProducts} disabled={adminLoading}>
            {adminLoading ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      ) : null}

      {/* Company selector: one company's products at a time */}
      {companyView && (
        <div className="card" data-testid="company-bar" style={{ marginBottom: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderLeft: '4px solid #FF5F03' }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Company</span>
          <select
            aria-label="Company"
            value={company}
            onChange={e => setCompany(e.target.value)}
            disabled={!companyOptions.length}
            style={{ minWidth: 260, height: 36, padding: '0 10px', borderRadius: 8, border: '1.5px solid #FF5F03', fontSize: 14, fontWeight: 700, color: 'var(--text)', background: '#FFF7F2', cursor: 'pointer' }}
          >
            {!companyOptions.length && <option value="">No company yet</option>}
            {companyOptions.map(o => <option key={o.value} value={o.value}>{o.name} ({o.count})</option>)}
          </select>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {showingAllCompanies
              ? <>Showing <b style={{ color: 'var(--text)' }}>all companies</b>: {selectedCompany?.count || 0} products from {companyOptions.length - 1} compan{companyOptions.length - 1 === 1 ? 'y' : 'ies'}.</>
              : selectedCompany
              ? <>Showing only <b style={{ color: 'var(--text)' }}>{selectedCompany.name}</b> products: {selectedCompany.count}.{companyOptions.length > 2 ? ` ${companyOptions.length - 2} other compan${companyOptions.length - 2 === 1 ? 'y is' : 'ies are'} hidden.` : ''}</>
              : 'Add or import products to see them here, company by company.'}
          </span>
          {companyOptions.length > 2 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
              {companyOptions.slice(0, 9).map(o => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setCompany(o.value)}
                  style={{
                    padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    border: `1px solid ${o.value === company ? '#FF5F03' : 'var(--border)'}`,
                    background: o.value === company ? '#FF5F03' : 'var(--surface)',
                    color: o.value === company ? '#fff' : 'var(--text)',
                  }}
                >{o.name} · {o.count}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stats */}
      {(() => {
        const STAT_STYLES = {
          all:      { bg: '#EFF6FF', iconBg: '#DBEAFE', iconColor: '#2563EB', textColor: '#1D4ED8', borderColor: '#BFDBFE' },
          active:   { bg: '#ECFDF5', iconBg: '#D1FAE5', iconColor: '#059669', textColor: '#047857', borderColor: '#A7F3D0' },
          discontinued: { bg: '#FEF2F2', iconBg: '#FEE2E2', iconColor: '#DC2626', textColor: '#B91C1C', borderColor: '#FECACA' },
        }
        const stats = [
          { label: 'Total Products', val: companyProducts.length,                                            type: 'all'      },
          { label: 'Active',         val: companyProducts.filter(p => p.is_active !== false).length,  type: 'active'   },
          { label: 'Discontinued',   val: companyProducts.filter(p => p.is_active === false).length,  type: 'discontinued' },
        ]
        return (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
            {stats.map(s => {
              const st = STAT_STYLES[s.type]
              const isSelected = s.type === 'all' ? !filterStatus : filterStatus === s.type
              return (
                <div
                  key={s.label}
                  onClick={() => {
                    if (s.type === 'all') setFilterStatus('')
                    else setFilterStatus(prev => prev === s.type ? '' : s.type)
                    document.querySelector('.table-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  style={{
                    background:   isSelected ? st.iconBg : st.bg,
                    border:       `1.5px solid ${isSelected ? st.iconColor : st.borderColor}`,
                    borderRadius: 10,
                    padding:      '13px 15px',
                    cursor:       'pointer',
                    display:      'flex',
                    alignItems:   'center',
                    gap:          11,
                    boxShadow:    isSelected ? `0 0 0 3px ${st.borderColor}` : 'var(--shadow)',
                    transition:   'all 0.15s',
                  }}
                >
                  <div style={{ width: 40, height: 40, borderRadius: 9, flexShrink: 0, background: st.iconBg, border: `1px solid ${st.borderColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Package size={17} style={{ color: st.iconColor }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: st.textColor, marginBottom: 2 }}>{s.label}</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: st.textColor, lineHeight: 1 }}>{s.val}</div>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })()}

      {/* ── FILTER BAR ── */}
      <div className="card" style={{ marginBottom: 14 }}>
        {/* Top row — search + primary filters */}
        <div style={{ padding: '12px 16px', borderBottom: activeFilters > 0 ? '1px solid var(--border)' : 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>

          {/* Search */}
          <div className="search-bar" style={{ flex: '1 1 240px', maxWidth: 320 }}>
            <Search size={15} />
            <input placeholder="Search products by name or code…" value={search} onChange={e => setSearch(e.target.value)} />
            {search && (
              <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: 0 }}>
                <X size={12} />
              </button>
            )}
          </div>

          {/* Divider */}
          <div style={{ width: 1, height: 24, background: 'var(--border)', flexShrink: 0 }} />

          {/* Filters label */}
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', flexShrink: 0 }}>Filters:</span>

          {isExt && (
            <FS val={filterOwner} setVal={v => { setFilterOwner(v); setFilterBrand(''); setFilterCat(''); setFilterSubCat(''); setFilterWarehouse('') }} ph="Owner"
              opts={ownerOpts} />
          )}

          {/* On the main page the company selector above replaces the brand filter,
              except under "All Companies", where narrowing by brand is still useful. */}
          {(!companyView || showingAllCompanies) && (
            <FS val={filterBrand} setVal={setFilterBrand} ph="Brand"
              opts={brandOpts} />
          )}

          <FS val={filterCat} setVal={v => { setFilterCat(v); setFilterSubCat('') }} ph="Category"
            opts={catOpts} />

          {filterCat && (
            <FS val={filterSubCat} setVal={setFilterSubCat} ph="Subcategory"
              opts={subOpts} />
          )}

          {isExt && (
            <FS val={filterWarehouse} setVal={setFilterWarehouse} ph="Warehouse"
              opts={warehouseOpts} />
          )}

          <FS val={filterStatus} setVal={setFilterStatus} ph="Status"
            opts={[
              { value: '', label: 'All Products' },
              { value: 'active', label: 'Live Active Product' },
              { value: 'discontinued', label: 'Discontinued Product' },
              { value: 'hidden', label: 'Hidden Product' },
            ]} />

          <FS val={filterSize} setVal={setFilterSize} ph="Tile Size"
            opts={uniqueSizes.map(s => ({ value: s, label: s.toUpperCase() + ' MM' }))} />

          <FS val={filterFinish} setVal={setFilterFinish} ph="Finish"
            opts={uniqueFinish} />

          <FS val={filterType} setVal={setFilterType} ph="Tile Type"
            opts={uniqueTypes} />

          <FS val={filterApp} setVal={setFilterApp} ph="Application"
            opts={uniqueApps} />

          {(search || activeFilters > 0) && (
            <button
              onClick={clearAll}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '6px 12px', borderRadius: 7, fontSize: 12, fontWeight: 600,
                background: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA',
                cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.13s',
              }}
            >
              <RotateCcw size={12} /> Clear {activeFilters > 0 ? `(${activeFilters})` : ''}
            </button>
          )}
        </div>

        {/* Active filter chips */}
        {activeFilters > 0 && (
          <div style={{ padding: '8px 16px', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginRight: 2 }}>Active:</span>
            {filterOwner  && chipX(`Owner: ${ownerOpts.find(o => o.value === filterOwner)?.label || filterOwner}`, () => { setFilterOwner(''); setFilterBrand(''); setFilterCat(''); setFilterSubCat(''); setFilterWarehouse('') })}
            {filterBrand  && chipX(`Brand: ${brandOpts.find(o => o.value === filterBrand)?.label || filterBrand}`,          () => setFilterBrand(''))}
            {filterCat    && chipX(`Category: ${catOpts.find(o => o.value === filterCat)?.label || filterCat}`,     () => { setFilterCat(''); setFilterSubCat('') })}
            {filterSubCat && chipX(`Sub: ${subOpts.find(o => o.value === filterSubCat)?.label || filterSubCat}`,    () => setFilterSubCat(''))}
            {filterStatus && chipX(`Status: ${filterStatus}`,   () => setFilterStatus(''))}
            {filterSize   && chipX(`Size: ${filterSize}`,       () => setFilterSize(''))}
            {filterFinish && chipX(`Finish: ${filterFinish}`,   () => setFilterFinish(''))}
            {filterType   && chipX(`Type: ${filterType}`,       () => setFilterType(''))}
            {filterApp    && chipX(`Area: ${filterApp}`,        () => setFilterApp(''))}
            {filterWarehouse && chipX(`Warehouse: ${warehouseOpts.find(o => o.value === filterWarehouse)?.label || filterWarehouse}`, () => setFilterWarehouse(''))}
          </div>
        )}
      </div>

      {/* ── TABLE CARD ── */}
      <div className="card">
        <div className="card-header" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
          <span className="card-title" style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
            All Products
            <span style={{
              fontSize:11.5, fontWeight:800, color:'#1E2D4A', background:'#F4F6FA',
              border:'1px solid #000', padding:'2px 10px', borderRadius:4, letterSpacing:'.2px',
            }}>
              {filtered.length}{filtered.length !== companyProducts.length ? ` of ${companyProducts.length}` : ''}
            </span>
          </span>
          <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
            {/* View all products on one page / back to 10 per page */}
            <button
              type="button"
              onClick={() => { setShowAll(v => !v); setPage(1) }}
              style={{
                display:'inline-flex', alignItems:'center', gap:6, fontSize:12.5, fontWeight:700,
                padding:'6px 12px', borderRadius:6, cursor:'pointer', whiteSpace:'nowrap',
                border:'1px solid #FD5C02',
                background: showAll ? '#FD5C02' : '#FFF3EC',
                color: showAll ? '#fff' : '#FD5C02',
              }}
            >
              {showAll ? `Showing all ${total} · Show 10 per page` : `View All Products (${total})`}
            </button>
            {/* Row height — drag to make rows taller / shorter (like Excel) */}
            <div
              onMouseDown={startRowResize}
              title="Drag up/down to change row height"
              style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12, fontWeight:700, color:'#1E2D4A', padding:'6px 11px', border:'1px solid #000', borderRadius:6, background:'#F4F6FA', cursor:'ns-resize', userSelect:'none' }}
            >
              ⭥ Row Height
            </div>
            {canManageSeColumns && (
              <button
                type="button"
                onClick={openSeModal}
                title="Choose which Product Master columns sales executives can see"
                style={{
                  display:'inline-flex', alignItems:'center', gap:7, fontSize:12.5, fontWeight:700, color:'#1E2D4A',
                  padding:'6px 12px', border:'1px solid #000', borderRadius:6, background:'#F4F6FA', cursor:'pointer',
                }}
              >
                <Users size={14}/> Sales Executive Columns
              </button>
            )}
            {/* Column picker — choose which individual fields show as columns */}
            <div ref={colPickerRef} style={{ position:'relative' }}>
              <button
                type="button"
                onClick={() => setColPickerOpen(o => !o)}
                style={{
                  display:'inline-flex', alignItems:'center', gap:7, fontSize:12.5, fontWeight:700, color:'#1E2D4A',
                  padding:'6px 12px', border:'1px solid #000', borderRadius:6, background:'#F4F6FA', cursor:'pointer',
                }}
              >
                <Layers size={14}/> View Columns ({visibleCols.size})
                <ChevronDown size={13}/>
              </button>
              {colPickerOpen && (
                <div style={{
                  position:'absolute', top:'calc(100% + 6px)', right:0, zIndex:50,
                  width:300, maxHeight:420, overflowY:'auto',
                  background:'#fff', border:'1px solid #000', borderRadius:8, boxShadow:'0 10px 30px rgba(1,21,45,.18)',
                }}>
                  <div style={{ padding:'9px 11px', borderBottom:'1px solid #E6EBF2', position:'sticky', top:0, background:'#F4F6FA', zIndex:1 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:7, padding:'6px 10px', border:'1px solid #000', borderRadius:999, background:'#fff', marginBottom:8 }}>
                      <Search size={13} style={{ color:'var(--text-light)' }}/>
                      <input
                        autoFocus
                        placeholder="Search fields…"
                        value={colSearch}
                        onChange={e => setColSearch(e.target.value)}
                        style={{ border:'none', outline:'none', background:'none', flex:1, fontSize:12.5, color:'#1E2D4A' }}
                      />
                      {colSearch && <X size={12} style={{ cursor:'pointer', color:'var(--text-light)' }} onClick={() => setColSearch('')}/>}
                    </div>
                    <div style={{ display:'flex', gap:8 }}>
                      <button type="button" onClick={() => setColumnOrder(pickerColumns.map(c => c.key))}
                        style={{ flex:1, fontSize:11, fontWeight:700, padding:'5px 8px', border:'1px solid #000', borderRadius:5, background:'#fff', cursor:'pointer', color:'#1E2D4A' }}>Select All</button>
                      <button type="button" onClick={() => setColumnOrder(['name'])}
                        style={{ flex:1, fontSize:11, fontWeight:700, padding:'5px 8px', border:'1px solid #000', borderRadius:5, background:'#fff', cursor:'pointer', color:'#1E2D4A' }}>Clear</button>
                    </div>
                  </div>

                  {/* Selected columns — shown in order, with up/down controls */}
                  <div style={{ padding:'6px 10px 3px', fontSize:10.5, fontWeight:800, letterSpacing:'.4px', color:'#94A3B8', textTransform:'uppercase' }}>Shown columns (drag order)</div>
                  {columnOrder.length === 0 && <div style={{ padding:'4px 12px 8px', fontSize:12, color:'var(--text-light)' }}>None selected</div>}
                  {columnOrder.map((key, idx) => (
                    <div key={key} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 10px', borderBottom:'1px solid #F1F5F9' }}>
                      <span style={{ minWidth:22, fontWeight:800, color:'#1E2D4A' }}>{idx + 1}.</span>
                      <span style={{ flex:1, fontSize:12.5, fontWeight:700, color:'#1E2D4A' }}>{COL_LABEL[key]}</span>
                      <button type="button" title="Move up" disabled={idx === 0} onClick={() => moveCol(key, -1)}
                        style={{ border:'1px solid #000', borderRadius:5, background:'#F4F6FA', cursor: idx===0?'not-allowed':'pointer', opacity: idx===0?.4:1, padding:'1px 6px', fontWeight:800 }}>↑</button>
                      <button type="button" title="Move down" disabled={idx === columnOrder.length - 1} onClick={() => moveCol(key, 1)}
                        style={{ border:'1px solid #000', borderRadius:5, background:'#F4F6FA', cursor: idx===columnOrder.length-1?'not-allowed':'pointer', opacity: idx===columnOrder.length-1?.4:1, padding:'1px 6px', fontWeight:800 }}>↓</button>
                      <button type="button" title="Remove" onClick={() => toggleCol(key)}
                        style={{ border:'1px solid #000', borderRadius:5, background:'#FEF2F2', color:'#DC2626', cursor:'pointer', padding:'1px 7px', fontWeight:800 }}>×</button>
                    </div>
                  ))}

                  {/* Hidden columns — click to add to the end (filtered by search) */}
                  {(() => {
                    const q = colSearch.trim().toLowerCase()
                    const hidden = pickerColumns.filter(c => !columnOrder.includes(c.key) && c.label.toLowerCase().includes(q))
                    if (!hidden.length) return null
                    return (
                      <>
                        <div style={{ padding:'8px 10px 3px', fontSize:10.5, fontWeight:800, letterSpacing:'.4px', color:'#94A3B8', textTransform:'uppercase' }}>Add columns</div>
                        {hidden.map(c => (
                          <label key={c.key} style={{ display:'flex', alignItems:'center', gap:9, padding:'6px 12px', fontSize:12.5, fontWeight:600, color:'#1E2D4A', cursor:'pointer', borderBottom:'1px solid #F1F5F9' }}>
                            <input type="checkbox" checked={false} onChange={() => toggleCol(c.key)} style={{ cursor:'pointer' }}/>
                            {c.label}
                          </label>
                        ))}
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
          {/* Select All — selects every product in the current (filtered) list */}
          <label
            style={{
              display:'flex', alignItems:'center', gap:7, cursor:'pointer',
              fontSize:12.5, fontWeight:600, color:'var(--text)', userSelect:'none',
              padding:'5px 10px', border:'1px solid var(--border)', borderRadius:8,
              background: allSelected ? 'var(--primary-light, #FFF3EC)' : 'var(--surface)',
              transition:'background .15s',
            }}
          >
            <input
              ref={selectAllRef}
              type="checkbox"
              title="Select all products"
              aria-label="Select all products"
              checked={allSelected}
              onChange={toggleSelectAll}
              style={{ cursor:'pointer' }}
            />
            Select All{selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ''}
          </label>
          </div>
        </div>

        {/* Slim single-line rows so all 10 products of the page show with little scrolling */}
        <style>{`
          /* ═══ Compact product table — navy header + boxed values ═══ */
          .table-wrap.pm-compact { max-height: calc(100vh - 230px); overflow-y: auto; }
          .pm-compact table { border-collapse: separate; border-spacing: 0; }
          .pm-compact td, .pm-compact th { text-overflow: ellipsis; }

          .pm-compact thead th {
            padding: 9px 12px !important;
            background: #333333 !important;
            color: #FFFFFF !important;
            font-size: 10px; font-weight: 800; letter-spacing: .6px;
            border: none !important;
            position: sticky; top: 0; z-index: 2;
          }
          .pm-compact thead th:first-child { border-radius: 10px 0 0 10px; }
          .pm-compact thead th:last-child  { border-radius: 0 10px 10px 0; }

          /* each row is one full-width box with a black border */
          .pm-compact tbody tr {
            background: #F7F9FC;
            transition: box-shadow .13s, transform .06s;
          }
          .pm-compact tbody tr:hover { box-shadow: 0 4px 14px rgba(1,21,45,.14); transform: translateY(-1px); }
          /* Excel-style gridlines on every cell — Arial, regular, centered, black text */
          .pm-compact td {
            padding: 4px 10px; font-size: 12px; line-height: 1.2;
            font-family: Arial, Helvetica, sans-serif; font-weight: 400;
            text-align: center !important; color: #000 !important;
            white-space: nowrap; vertical-align: middle;
            background: #fff !important;
            border-right: 1px solid #C7CFDA !important;
            border-bottom: 1px solid #C7CFDA !important;
            overflow: hidden;
          }
          /* force EVERY element inside a cell to dark-black bold Arial */
          .pm-compact td, .pm-compact td * {
            color: #000 !important;
            font-family: Arial, Helvetica, sans-serif !important;
            font-weight: 700 !important;
            font-size: 13.5px !important;
            -webkit-font-smoothing: antialiased;
          }
          .pm-compact td .pm-box, .pm-compact td .pm-name, .pm-compact td .pm-code,
          .pm-compact td .pm-val, .pm-compact td .pm-idx, .pm-compact td .pm-status, .pm-compact td .pm-stack, .pm-compact td .pm-spec {
            justify-content: center; align-items: center; text-align: center; margin: 0 auto;
          }
          /* smaller "x" separator in the Size value (e.g. 600x1200x9MM) */
          .pm-compact td .pm-x { font-size: 12px !important; font-weight: 800 !important; color: #000 !important; margin: 0 !important; }
          .pm-compact td .pm-box.pm-size { gap: 0 !important; }
          .pm-compact th { font-family: Arial, Helvetica, sans-serif; text-align: center !important; }
          .pm-compact td:first-child { border-left: 1px solid #C7CFDA !important; }
          .pm-compact tbody tr:first-child td { border-top: 1px solid #C7CFDA !important; }
          /* round only the outer corners of the whole table body */
          .pm-compact tbody tr:first-child td:first-child { border-top-left-radius: 10px; }
          .pm-compact tbody tr:first-child td:last-child  { border-top-right-radius: 10px; }
          .pm-compact tbody tr:last-child td:first-child  { border-bottom-left-radius: 10px; }
          .pm-compact tbody tr:last-child td:last-child   { border-bottom-right-radius: 10px; }
          .pm-compact tbody tr:hover td { background: #FFF8F3 !important; }
          /* header gridlines to match the Excel grid */
          .pm-compact thead th { border-right: 1px solid rgba(255,255,255,.18) !important; }
          .pm-compact thead th:last-child { border-right: none !important; }

          /* Excel look: plain text in cells, gridlines do the separating */
          .pm-box, .pm-box.sm, .pm-box.brand, .pm-box.owner, .pm-spec, .pm-code, .pm-val, .pm-name {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 0; border: none; background: none;
            font-size: 12px; font-weight: 600; color: #1E2D4A;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
          }
          .pm-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
          .pm-compact .pm-thumb { width: 30px !important; height: 30px !important; border-radius: 4px !important; border: 1px solid #CBD5E1; }

          .pm-code { font-family: monospace; font-weight: 700; color: #000; }
          .pm-val { flex-direction: column; align-items: center; gap: 1px; }
          .pm-idx { justify-content: center; min-width: 20px; font-weight: 700; color: #64748B; }

          /* status — colored text so Active/Inactive stands out */
          .pm-status { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; }
          .pm-status.on  { color:#059669; }
          .pm-status.off { color:#DC2626; }

          /* status toggle button — Discontinue (active) / Continue (inactive) */
          .pm-compact td .pm-toggle {
            display:inline-flex; align-items:center; gap:5px; cursor:pointer;
            padding:5px 12px; border-radius:7px; font-size:11.5px !important; font-weight:800 !important;
            font-family: Arial, Helvetica, sans-serif !important; border:1px solid;
          }
          .pm-compact td .pm-toggle.on  { background:#FEF2F2 !important; color:#DC2626 !important; border-color:#FCA5A5 !important; }
          .pm-compact td .pm-toggle.off { background:#ECFDF5 !important; color:#059669 !important; border-color:#6EE7B7 !important; }
          .pm-compact td .pm-toggle.on *,  .pm-compact td .pm-toggle.on svg  { color:#DC2626 !important; }
          .pm-compact td .pm-toggle.off *, .pm-compact td .pm-toggle.off svg { color:#059669 !important; }
          .pm-compact td .pm-toggle:disabled { opacity:.6; cursor:default; }

          /* smaller row checkboxes */
          .pm-compact td input[type="checkbox"],
          .pm-compact thead th input[type="checkbox"] { width: 13px; height: 13px; cursor: pointer; }
        `}</style>

        {(() => {
          // Each field is its own column, rendered in the user-chosen order.
          const colCount = 2 + columnOrder.length + 1 // checkbox + # + chosen cols + actions
          return (
        <div className="table-wrap pm-compact">
          <table>
            <thead>
              <tr>
                <th style={{ width:36 }}>
                  <input
                    type="checkbox"
                    title="Select all matching products"
                    aria-label="Select all matching products"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>#</th>
                {columnOrder.map(key => (
                  <th key={key} className={COL_ALIGN[key] === 'right' ? 'col-right' : undefined}
                      style={{
                        ...(COL_ALIGN[key] === 'center' ? { textAlign:'center' } : {}),
                        ...(colWidths[key] ? { width: colWidths[key], minWidth: colWidths[key], maxWidth: colWidths[key] } : {}),
                        position:'relative',
                      }}>
                    {COL_LABEL[key]}
                    {/* drag handle to resize this column */}
                    <span
                      onMouseDown={(e) => startColResize(key, e)}
                      title="Drag to resize column"
                      style={{ position:'absolute', top:0, right:0, width:7, height:'100%', cursor:'col-resize', zIndex:3 }}
                    />
                  </th>
                ))}
                <th className="col-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {productTableLoading && (
                <tr><td colSpan={colCount} style={{ textAlign:'center', padding:32 }}>
                  <div className="spinner"/>
                </td></tr>
              )}

              {!productTableLoading && paged.map((p, i) => {
                const id      = p._id || p.id
                const thumb   = (p.image_urls || []).filter(Boolean)[0]
                const owner     = p.company_id && typeof p.company_id === 'object' ? p.company_id : null
                const canManage = canManageProduct(p)
                const addedBy   = creatorTypeOf(p)
                const creatorName = String(p.created_by?.name || '').trim()
                const brandName = p.brand_name || p.brand_id?.name || ''
                const catName   = p.category_name || p.category_id?.name || ''
                const subName   = p.sub_category_name || p.sub_category_id?.name || ''
                // Compact size like 600x1200x9MM (no spaces, lowercase x, MM suffix)
                const sizeVal = p.size
                  ? String(p.size).trim().replace(/\s+/g, '').replace(/[×xX*]/g, 'x').replace(/mm$/i, '').replace(/[^0-9x.]/gi, '').replace(/x+$/,'') + 'MM'
                  : ''
                const packing   = [p.pcs_per_box ? `${p.pcs_per_box} pcs` : null, p.sqft_per_box ? `${parseFloat(p.sqft_per_box).toFixed(2)} sqft` : null].filter(Boolean).join(' · ')
                const dash = <span style={{ color:'var(--text-light)', fontSize:12 }}>—</span>
                const boxOr = (val) => val ? <span className="pm-box">{val}</span> : dash
                return (
                  <tr key={id} className={p.is_active !== false ? 'pm-on' : 'pm-off'} style={{ height: rowHeight, background: selectedIds.has(id) ? '#FFF4EC' : undefined }}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(id)}
                        onChange={e => {
                          setSelectedIds(prev => {
                            const next = new Set(prev)
                            if (e.target.checked) next.add(id)
                            else next.delete(id)
                            return next
                          })
                        }}
                      />
                    </td>
                    <td><span className="pm-idx">{(safePage - 1) * pageSize + i + 1}</span></td>

                    {/* Columns rendered in the user-chosen order */}
                    {columnOrder.map(key => {
                      const align = COL_ALIGN[key]
                      const tdProps = {
                        className: align === 'right' ? 'col-right' : undefined,
                        style: {
                          ...(align === 'center' ? { textAlign:'center' } : {}),
                          ...(colWidths[key] ? { width: colWidths[key], minWidth: colWidths[key], maxWidth: colWidths[key] } : {}),
                        },
                      }
                      let content
                      switch (key) {
                        case 'image':
                          content = thumb
                            ? <img className="pm-thumb" src={imgUrl(thumb)} alt=""/>
                            : <div className="pm-thumb" style={{ background:'var(--bg)', display:'flex', alignItems:'center', justifyContent:'center' }}><Package size={14} style={{ color:'var(--text-light)' }}/></div>
                          break
                        case 'code':   content = <span className="pm-code">{p.code || '—'}</span>; break
                        case 'name':   content = <span className="pm-name">{p.name || '—'}</span>; break
                        case 'owner':  content = <span className="pm-box" style={{ maxWidth:150, overflow:'hidden', textOverflow:'ellipsis', display:'inline-block' }} title={owner?.name || (p.is_platform_product ? '' : 'Own company')}>{owner?.name || (p.is_platform_product ? '—' : 'Own company')}</span>; break
                        case 'ownerCode':  content = boxOr(owner?.company_code); break
                        case 'ownerType':  content = boxOr(owner?.biz_type); break
                        case 'addedBy':    content = boxOr(creatorName || (addedBy !== 'Unknown' ? addedBy : '')); break
                        case 'brand':      content = boxOr(brandName); break
                        case 'category':   content = boxOr(catName); break
                        case 'subcategory': content = boxOr(subName); break
                        case 'collection': content = boxOr(p.collection); break
                        case 'size':
                          content = sizeVal
                            ? <span className="pm-box pm-size">{sizeVal.split('x').map((part, pi, arr) => (
                                <span key={pi}>{part}{pi < arr.length - 1 && <span className="pm-x">x</span>}</span>
                              ))}</span>
                            : dash
                          break
                        case 'finish':     content = boxOr(p.finish); break
                        case 'surface':    content = boxOr(p.surface); break
                        case 'thickness':  content = boxOr(p.thickness); break
                        case 'tileType':   content = boxOr(p.tile_type); break
                        case 'grade':      content = boxOr(p.grade); break
                        case 'packing':    content = boxOr(packing); break
                        case 'unit':       content = boxOr(p.unit); break
                        case 'gst':        content = boxOr(p.gst_percent != null ? `${p.gst_percent}%` : ''); break
                        case 'hsn':        content = boxOr(p.hsn_code); break
                        case 'mrp':        content = fmtP(p.mrp) !== '—' ? <span className="pm-box">{fmtP(p.mrp)}</span> : dash; break
                        case 'purchase':   content = fmtP(p.purchase_price || p.purchase_rate) !== '—' ? <span className="pm-box">{fmtP(p.purchase_price || p.purchase_rate)}</span> : dash; break
                        case 'retail':     content = fmtP(p.retail_rate) !== '—' ? <span className="pm-box">{fmtP(p.retail_rate)}</span> : dash; break
                        case 'wholesale':  content = fmtP(p.wholesale_rate) !== '—' ? <span className="pm-box">{fmtP(p.wholesale_rate)}</span> : dash; break
                        case 'status': {
                          const active = p.is_active !== false
                          const canToggle = mode !== 'external' && mayEdit && canManageProduct(p)
                          content = canToggle ? (
                            <button
                              type="button"
                              className={`pm-toggle ${active ? 'on' : 'off'}`}
                              disabled={saving}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (active) { if (window.confirm(`Discontinue "${p.name}"? It will be marked Inactive.`)) handleDiscontinue(p) }
                                else        { if (window.confirm(`Continue "${p.name}"? It will be marked Active.`)) handleContinue(p) }
                              }}
                              title={active ? 'Click to Discontinue' : 'Click to Continue'}
                            >
                              {active ? <Ban size={12}/> : <CheckCircle size={12}/>}
                              {active ? 'Discontinue' : 'Continue'}
                            </button>
                          ) : (
                            <span className={`pm-status ${active ? 'on' : 'off'}`}>
                              {active ? <CheckCircle size={11}/> : <XCircle size={11}/>}
                              {active ? 'Active' : 'Inactive'}
                            </span>
                          )
                          break
                        }
                        default:           content = dash
                      }
                      return <td key={key} {...tdProps}>{content}</td>
                    })}

                    {/* Actions */}
                    <td className="col-right">
                      <div className="table-actions" style={{ justifyContent:'flex-end' }}>
                        <button className="btn btn-ghost btn-xs" title="View Full Details" onClick={()=>openView(p)} style={{ color:'#059669' }}>
                          <Eye size={13}/>
                        </button>
                        {mode !== 'external' && canPrintSticker && !p.is_platform_product && (
                          <button className="btn btn-ghost btn-xs" title="Print Sticker" onClick={()=>navigate(stickerPrintPath(p))} style={{ color:'#7C3AED' }}>
                            <Printer size={13}/>
                          </button>
                        )}
                        {mode !== 'external' && mayEdit && canManage && (
                          <button className="btn btn-ghost btn-xs" title="Edit" onClick={()=>openEdit(p)} style={{ color:'#3B82F6' }}>
                            <Edit2 size={13}/>
                          </button>
                        )}
                        {mode !== 'external' && isSuperAdmin && addedBy !== 'Wholesaler' && addedBy !== 'Retailer' && (
                          <button
                            className="btn btn-xs"
                            title={p.shared_with_all === false ? `Access restricted to ${(p.allowed_company_codes || []).length} company code(s)` : 'Visible to everyone — click to restrict'}
                            onClick={()=>setAccessTarget(p)}
                            style={{
                              display:'inline-flex', alignItems:'center', gap:4,
                              padding:'3px 8px', borderRadius:6, fontSize:11, fontWeight:700,
                              border:'1px solid ' + (p.shared_with_all === false ? '#7C3AED' : '#CBD5E1'),
                              background: p.shared_with_all === false ? '#7C3AED' : '#F1F5F9',
                              color: p.shared_with_all === false ? '#fff' : '#475569',
                              whiteSpace:'nowrap',
                            }}
                          >
                            <Lock size={12}/>
                            {p.shared_with_all === false ? `Access (${(p.allowed_company_codes || []).length})` : 'Access'}
                          </button>
                        )}
                        {mayExport && (
                          <button className="btn btn-ghost btn-xs" title="Download Product Sheet"
                            style={{ color:'var(--info)' }} onClick={()=>downloadProduct(p)}>
                            <Download size={13}/>
                          </button>
                        )}
                        {mode !== 'external' && mayEdit && canManage && p.is_active !== false && (
                          <button
                            className="btn btn-ghost btn-xs"
                            title="Discontinue product"
                            aria-label={`Discontinue ${p.name}`}
                            disabled={saving}
                            style={{ color:'#DC2626' }}
                            onClick={() => handleDiscontinue(p)}
                          >
                            <Ban size={13}/>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}

              {!productTableLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={colCount}>
                    <div className="table-empty">
                      <div className="table-empty-icon"><Package style={{ width:20 }}/></div>
                      <div style={{ fontWeight:600, color:'var(--text)' }}>No products found</div>
                      <div style={{ marginTop:3 }}>{(search || activeFilters > 0)
                        ? 'Try adjusting your search or filters.'
                        : mayCreate
                          ? 'Click "New Product" to add your first product.'
                          : 'No products are available for you to view.'
                      }</div>
                      {activeFilters > 0 && (
                        <button className="btn btn-secondary btn-sm" onClick={clearAll} style={{ marginTop:10 }}>
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
          )
        })()}

        {/* ── Bulk selection floating bar ──────────────────────────── */}
        {selectedIds.size > 0 && (
          <div style={{
            position:'fixed', bottom:24, left:'50%', transform:'translateX(-50%)',
            background:'#1E2D4A', color:'#fff', borderRadius:12, padding:'12px 20px',
            display:'flex', alignItems:'center', gap:14, boxShadow:'0 8px 32px rgba(0,0,0,0.35)',
            zIndex:200, minWidth:340,
          }}>
            <div style={{ fontSize:14, fontWeight:700 }}>
              {selectedIds.size} product{selectedIds.size !== 1 ? 's' : ''} selected
            </div>
            {mode !== 'external' && mayEdit && (
              <button
                className="btn btn-sm"
                style={{ background:'#DC2626', color:'#fff', gap:6, fontWeight:700 }}
                disabled={saving}
                onClick={async () => {
                  const selectedProducts = catalogProducts.filter(p => selectedIds.has(p._id || p.id))
                  const toDiscontinue = selectedProducts.filter(p => p.is_active !== false && canManageProduct(p))
                  if (!toDiscontinue.length) return fire('Select an active product you can manage.', 'error')
                  setSaving(true)
                  try {
                    for (const product of toDiscontinue) {
                      const result = await updateProduct?.(product._id || product.id, { is_active: false }, product)
                      if (result?.success === false) throw new Error(result.message || 'Product update failed')
                    }
                    if (isSuperAdmin) await loadAdminProducts()
                    setSelectedIds(new Set())
                    fire(`${toDiscontinue.length} product${toDiscontinue.length === 1 ? '' : 's'} discontinued`)
                  } catch (err) {
                    fire(`Error: ${err.message || 'Could not discontinue products'}`, 'error')
                    if (isSuperAdmin) await loadAdminProducts()
                  } finally { setSaving(false) }
                }}
              >
                {saving ? 'Discontinuing…' : 'Discontinue'}
              </button>
            )}
            {mode !== 'external' && mayDelete && (
              <button
                className="btn btn-sm"
                style={{ background:'#7F1D1D', color:'#fff', gap:6, fontWeight:700 }}
                disabled={saving}
                onClick={async () => {
                  const toDelete = catalogProducts.filter(p => selectedIds.has(p._id || p.id) && canManageProduct(p))
                  if (!toDelete.length) return fire('Select products you can manage.', 'error')
                  if (!window.confirm(`Delete ${toDelete.length} selected product${toDelete.length === 1 ? '' : 's'}?`)) return
                  setSaving(true)
                  let done = 0, failed = 0
                  try {
                    for (const product of toDelete) {
                      try { await productApi.delete(product._id || product.id); done++ }
                      catch { failed++ }
                    }
                    if (isSuperAdmin) await loadAdminProducts?.(); else await fetchAll?.()
                    setSelectedIds(new Set())
                    fire(failed ? `${done} deleted, ${failed} failed` : `${done} product${done === 1 ? '' : 's'} deleted`, failed ? 'error' : 'success')
                  } finally { setSaving(false) }
                }}
              >
                <Trash2 size={14}/> {saving ? 'Deleting…' : 'Delete'}
              </button>
            )}
            <button
              className="btn btn-sm"
              style={{ background:'#F26522', color:'#fff', gap:6, fontWeight:700 }}
              onClick={() => setShowBulkAccess(true)}
            >
              <Lock size={14}/> Manage Access
            </button>
            <button
              className="btn btn-sm btn-ghost"
              style={{ color:'#94a3b8', marginLeft:'auto' }}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </button>
          </div>
        )}
        {total > 0 && (
          <div className="pagination">
            <span className="pagination-info">
              {showAll ? `Showing all ${total}` : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, total)} of ${total}`}
            </span>
            <button
              className={`pagination-btn${showAll ? ' active' : ''}`}
              style={{ width: 'auto', padding: '0 12px', fontWeight: 600, whiteSpace: 'nowrap' }}
              onClick={() => { setShowAll(v => !v); setPage(1) }}
            >
              {showAll ? 'Show 10 per page' : 'View All Products'}
            </button>
            {!showAll && <>
            <button className="pagination-btn" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
              <ChevronLeft size={13} />
            </button>
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              const n = totalPages <= 5 ? i + 1 : Math.max(1, Math.min(safePage - 2, totalPages - 4)) + i
              return (
                <button key={n} className={`pagination-btn${n === safePage ? ' active' : ''}`} onClick={() => setPage(n)}>
                  {n}
                </button>
              )
            })}
            <button className="pagination-btn" disabled={safePage === totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
              <ChevronRight size={13} />
            </button>
            </>}
          </div>
        )}
      </div>

      {/* ── MODALS ── */}
      {showModal && (editItem ? mayEdit : mayCreate) && (
        <ProductFormModal
          editProduct={editItem}
          brands={editTaxonomy?.brands || brands}
          categories={editTaxonomy?.categories || categories}
          subCategories={editTaxonomy?.subCategories || subCategories}
          warehouses={warehouses}
          onSave={handleSave}
          onClose={closeModal}
          saving={saving}
          onCreateCategory={async (name) => {
            const code = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20)
            const r = await addCategory?.({ name: name.trim(), code, is_active: true })
            if (r?.success === false) { alert(r.message || 'Failed to add category'); return null }
            const c = r?.data
            return c ? (c._id || c.id) : null
          }}
          onCreateBrand={async (name) => {
            const code = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20)
            const r = await addBrand?.({ name: name.trim(), code, is_active: true })
            if (r?.success === false) { alert(r.message || 'Failed to add brand'); return null }
            const b = r?.data
            return b ? (b._id || b.id) : null
          }}
          onCreateSubCategory={async (name, categoryId) => {
            const code = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20)
            const r = await addSubCategory?.({ name: name.trim(), code, category_id: categoryId, is_active: true })
            if (r?.success === false) { alert(r.message || 'Failed to add sub-category'); return null }
            const s = r?.data
            return s ? (s._id || s.id) : null
          }}
          onDeleteCategory={async (id, name) => {
            if (!window.confirm(`Delete category "${name}"?\nThis will fail if it has sub-categories or products.`)) return false
            const r = await deleteCategory?.(id)
            if (r?.success === false) { alert(r.message || 'Failed to delete category'); return false }
            return true
          }}
          onDeleteBrand={async (id, name) => {
            if (!window.confirm(`Delete brand "${name}"?`)) return false
            const r = await deleteBrand?.(id)
            if (r?.success === false) { alert(r.message || 'Failed to delete brand'); return false }
            return true
          }}
          onDeleteSubCategory={async (id, name) => {
            if (!window.confirm(`Delete sub-category "${name}"?`)) return false
            const r = await deleteSubCategory?.(id)
            if (r?.success === false) { alert(r.message || 'Failed to delete sub-category'); return false }
            return true
          }}
        />
      )}

      {viewItem && (
        <ProductViewModal
          product={viewItem}
          loading={viewLoading}
          onClose={closeView}
          onEdit={(p) => { closeView(); openEdit(p) }}
          canEdit={mayEdit && canManageProduct(viewItem)}
          canExport={mayExport}
          allowedColumns={allowedColumns}
        />
      )}

      {seModalOpen && (
        <div className="modal-overlay" onClick={() => !seSaving && setSeModalOpen(false)}>
          <div className="modal" style={{ maxWidth:520, width:'100%', maxHeight:'88vh', display:'flex', flexDirection:'column' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontSize:15, fontWeight:800, color:'var(--text)' }}>Sales Executive Columns</div>
                <div style={{ fontSize:11.5, color:'var(--text-muted)', marginTop:2 }}>Tick the columns sales executives can see in Product Master.</div>
              </div>
              <button className="modal-close" onClick={() => setSeModalOpen(false)} disabled={seSaving}><X size={16}/></button>
            </div>
            <div className="modal-body" style={{ padding:'12px 18px', overflowY:'auto' }}>
              <div style={{ display:'flex', gap:8, marginBottom:10 }}>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSeDraft(ALL_COLUMNS.map(c => c.key))}>Select all</button>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSeDraft(ALL_COLUMNS.map(c => c.key))}>Reset to default</button>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'2px 14px' }}>
                {ALL_COLUMNS.map(c => {
                  const locked = LOCKED_COLUMNS.includes(c.key)
                  return (
                    <label key={c.key} style={{ display:'flex', alignItems:'center', gap:9, padding:'6px 4px', fontSize:12.5, fontWeight:600, color: locked ? 'var(--text-muted)' : '#1E2D4A', cursor: locked ? 'not-allowed' : 'pointer' }}>
                      <input type="checkbox" checked={locked || seDraft.includes(c.key)} disabled={locked} onChange={() => toggleSeDraft(c.key)} style={{ cursor:'inherit' }}/>
                      {c.label}{locked && <Lock size={11} style={{ opacity:.6 }}/>}
                    </label>
                  )
                })}
              </div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:10 }}>Product Code, Product Name and the View button are always shown. Default (never saved) is all columns.</div>
              {seError && <div style={{ marginTop:8, fontSize:12, color:'#DC2626' }}>{seError}</div>}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSeModalOpen(false)} disabled={seSaving}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={saveSeColumns} disabled={seSaving}>{seSaving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {accessTarget && (
        <ProductAccessModal
          product={accessTarget}
          onClose={() => setAccessTarget(null)}
          onSaved={async () => {
            setAccessTarget(null)
            fire('Product access updated')
            if (isSuperAdmin) await loadAdminProducts()
          }}
          onError={(msg) => fire(msg, 'error')}
        />
      )}

      {showBulkAccess && (
        <BulkAccessModal
          productIds={Array.from(selectedIds)}
          products={catalogProducts.filter(p => selectedIds.has(p._id || p.id))}
          onClose={() => setShowBulkAccess(false)}
          onSaved={async () => {
            setShowBulkAccess(false)
            setSelectedIds(new Set())
            fire(`Access updated for ${selectedIds.size} product(s)`)
            if (isSuperAdmin) await loadAdminProducts()
          }}
          onError={(msg) => fire(msg, 'error')}
        />
      )}

      {showBin && mayViewDeleted && (
        <RecycleBinModal
          onClose={() => setShowBin(false)}
          onRestored={() => {
            fire('Product restored successfully')
            if (isSuperAdmin) loadAdminProducts()
            else fetchAll?.()
          }}
          canRestore={mayRestore}
        />
      )}

      {/* Toast */}
      {toast.msg && (
        <div
          className={`alert alert-${toast.type === 'error' ? 'danger' : 'success'}`}
          style={{ position:'fixed', bottom:24, right:24, zIndex:9999, boxShadow:'0 4px 16px rgba(0,0,0,.15)', minWidth:280 }}
        >
          {toast.type === 'error' ? '✕ ' : '✓ '}{toast.msg}
        </div>
      )}
    </div>
  )
}
