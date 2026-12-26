import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Input, Modal, Popover, Select, Spin, Tag, Tooltip, message } from 'antd';
import {
  CheckOutlined, CloseOutlined, EyeOutlined, FilterOutlined, ReloadOutlined, SearchOutlined,
  ShoppingCartOutlined,
} from '@ant-design/icons';
import { CheckCircle, ChevronDown, ChevronLeft, ChevronRight, Layers, Package, XCircle } from 'lucide-react';
import api from '../../config/api.js';
import salesService from '../../services/salesService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { packOf } from '../../utils/productPack.js';
import { PM_TABLE_CSS } from '../products/productTableStyles.js';
import {
  ALL_COLUMNS, COL_ALIGN, COL_LABEL, DEFAULT_COLS, LOCKED_COLUMNS, renderLocationCell, renderProductCell,
} from '../products/productColumns.jsx';
import { toPageProduct } from '../../pages/masters/productManagement/productApi.js';

// Product Master's detail view, loaded only when someone opens it.
const ProductDetailsDialog = lazy(() => import('../products/ProductDetailsDialog.jsx'));

// Same filters as Product Master: Brand, Category, Subcategory, Status, Tile Size, Finish,
// Tile Type, Application. Status "all" shows every product, as Product Master does.
const EMPTY_FILTERS = {
  brand: undefined, category: undefined, subcategory: undefined, status: 'all',
  tileSize: undefined, finish: undefined, tileType: undefined, applicationArea: undefined,
};
const STATUS_OPTIONS = [
  { value: 'all', label: 'All Products' },
  { value: 'active', label: 'Live Active Product' },
  { value: 'discontinued', label: 'Discontinued Product' },
  { value: 'hidden', label: 'Hidden Product' },
];
const STAT_STYLES = {
  all: { bg: '#EFF6FF', iconBg: '#DBEAFE', iconColor: '#2563EB', textColor: '#1D4ED8', borderColor: '#BFDBFE' },
  active: { bg: '#ECFDF5', iconBg: '#D1FAE5', iconColor: '#059669', textColor: '#047857', borderColor: '#A7F3D0' },
  discontinued: { bg: '#FEF2F2', iconBg: '#FEE2E2', iconColor: '#DC2626', textColor: '#B91C1C', borderColor: '#FECACA' },
};

// Product Master shows 10 products per page; "View All Products" loads 50 at a time while scrolling.
const PAGE_SIZE = 10;
const ALL_BATCH = 50;
const pageBtn = (active = false) => ({
  minWidth: 30, height: 30, padding: '0 8px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: `1px solid ${active ? '#FF5F03' : '#E2E8F0'}`, borderRadius: 6,
  background: active ? '#FF5F03' : '#fff', color: active ? '#fff' : '#1E293B',
  cursor: 'pointer', fontSize: 12, fontWeight: active ? 700 : 500,
});

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const idOf = (value) => String(value?._id || value || '');
const deduplicate = (rows) => [...new Map(rows.map((row) => [idOf(row), row])).values()];

const QuotationProductBrowser = ({
  open,
  onClose,
  onDone,
  target,
  pricingLabel,
  pricingDate,
  alreadySelected = [],
}) => {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [filterOptions, setFilterOptions] = useState({
    brands: [], categories: [], subcategories: [], sizes: [], finishes: [], tileTypes: [], applications: [],
    statusCounts: null, brandCounts: [],
  });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [pagination, setPagination] = useState({ currentPage: 1, totalItems: 0, hasMore: false });
  const [loading, setLoading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const requestRef = useRef(0);
  const loadingRef = useRef(false);
  const scrollRef = useRef(null);

  // ── Columns: same list, defaults and sales-executive limits as Product Master ──
  const [columnOrderRaw, setColumnOrder] = useState(DEFAULT_COLS);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [colSearch, setColSearch] = useState('');
  const isSalesExec = user?.role === 'sales_executive';
  const [seColumns, setSeColumns] = useState(null);
  useEffect(() => {
    if (!open || !isSalesExec) return undefined;
    let cancelled = false;
    api.get('/products/sales-executive-columns', { silent: true })
      .then((res) => { if (!cancelled) setSeColumns(res?.data?.columns || res?.columns || LOCKED_COLUMNS); })
      .catch(() => { if (!cancelled) setSeColumns(LOCKED_COLUMNS); });   // fail closed, as in Product Master
    return () => { cancelled = true; };
  }, [open, isSalesExec]);
  const allowedColumns = useMemo(
    () => (isSalesExec ? new Set([...(seColumns || []), ...LOCKED_COLUMNS]) : null),
    [isSalesExec, seColumns],
  );
  const pickerColumns = allowedColumns ? ALL_COLUMNS.filter((c) => allowedColumns.has(c.key)) : ALL_COLUMNS;
  const columnOrder = useMemo(
    () => (allowedColumns ? columnOrderRaw.filter((k) => allowedColumns.has(k)) : columnOrderRaw),
    [allowedColumns, columnOrderRaw],
  );
  const toggleCol = (key) => setColumnOrder((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  const moveCol = (key, dir) => setColumnOrder((prev) => {
    const i = prev.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= prev.length) return prev;
    const next = [...prev];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const alreadySelectedIds = useMemo(() => new Set(alreadySelected.map(idOf)), [alreadySelected]);
  const selectedIds = useMemo(() => new Set(selected.map((product) => idOf(product))), [selected]);
  const targetKey = useMemo(() => JSON.stringify(target || {}), [target]);
  // The parent rebuilds `target` on every render (price previews, user refresh). Loading
  // keyed on the object restarted the request each time and cancelled the previous one,
  // so the list never finished loading. Read the latest target from a ref and reload
  // only when its contents (targetKey) change.
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const pageLimit = showAll ? ALL_BATCH : PAGE_SIZE;
  const fetchPage = useCallback(async (pageNo, replace = false) => {
    if (!open || loadingRef.current) return;
    const requestId = ++requestRef.current;
    loadingRef.current = true;
    setLoading(true);
    try {
      const response = await salesService.getQuotationProducts({
        ...targetRef.current,
        page: pageNo,
        limit: pageLimit,
        search: debouncedSearch || undefined,
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
        quantity: 1,
        pricingDate,
        // Counts and filter lists are worked out once per filter change.
        includeFilterOptions: pageNo === 1,
      });
      if (requestId !== requestRef.current) return;
      if (!response.success) throw new Error(response.message || 'Could not load products');
      const incoming = Array.isArray(response.data) ? response.data : [];
      setProducts((current) => replace ? incoming : deduplicate([...current, ...incoming]));
      setPagination(response.pagination || {
        currentPage: pageNo,
        totalItems: incoming.length,
        hasMore: incoming.length === pageLimit,
      });
      if (response.filterOptions) {
        setFilterOptions((current) => ({ ...current, ...response.filterOptions }));
      }
    } catch (error) {
      if (requestId === requestRef.current) message.error(error.message || 'Could not load quotation products');
    } finally {
      if (requestId === requestRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [open, targetKey, debouncedSearch, filters, pricingDate, pageLimit]);

  // A new search, filter, customer or page mode starts again from page 1.
  useEffect(() => { setPage(1); }, [targetKey, debouncedSearch, filters, showAll]);

  // Load the current page (10 per page), or the first 50 in "View All" mode.
  useEffect(() => {
    if (!open) return;
    requestRef.current += 1;
    loadingRef.current = false;
    setProducts([]);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    fetchPage(showAll ? 1 : page, true);
  }, [open, page, showAll, fetchPage]);

  useEffect(() => {
    if (!open) return;
    setSelected([]);
    setSearch('');
    setDebouncedSearch('');
    setFilters(EMPTY_FILTERS);
    setShowAll(false);
    setPage(1);
  }, [open, targetKey]);

  useEffect(() => () => {
    requestRef.current += 1;
    loadingRef.current = false;
  }, []);

  const categories = useMemo(() => filterOptions.categories.filter(
    (category) => !filters.brand || idOf(category.brand) === filters.brand
  ), [filterOptions.categories, filters.brand]);
  const subcategories = useMemo(() => filterOptions.subcategories.filter(
    (subcategory) => (!filters.brand || idOf(subcategory.brand) === filters.brand)
      && (!filters.category || idOf(subcategory.category) === filters.category)
  ), [filterOptions.subcategories, filters.brand, filters.category]);

  const totalItems = Number(pagination.totalItems || 0);
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const firstIndex = showAll ? 0 : (safePage - 1) * PAGE_SIZE;

  // Only "View All Products" loads more while scrolling; the normal view is page by page.
  const handleScroll = (event) => {
    if (!showAll) return;
    const node = event.currentTarget;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 260;
    if (nearBottom && pagination.hasMore && !loadingRef.current) {
      fetchPage(Number(pagination.currentPage || 1) + 1, false);
    }
  };

  const canPick = (product) => product.quotable !== false && !alreadySelectedIds.has(idOf(product));
  const toggleProduct = (product) => {
    // Already in the quotation, or not an active product: cannot be picked.
    if (!canPick(product)) return;
    const productId = idOf(product);
    // Out-of-stock products CAN be selected for pre-order (no stock block)
    setSelected((current) => current.some((row) => idOf(row) === productId)
      ? current.filter((row) => idOf(row) !== productId)
      : [...current, product]);
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setFilters(EMPTY_FILTERS);
  };
  const setFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value || undefined }));
  const setStatus = (value) => setFilters((current) => ({ ...current, status: value || 'all' }));
  const setBrand = (brand) => setFilters((current) => ({ ...current, brand: brand || undefined, category: undefined, subcategory: undefined }));
  const nameOf = (list, id) => list.find((item) => idOf(item) === id)?.name || id;
  const statusLabel = STATUS_OPTIONS.find((o) => o.value === filters.status)?.label || filters.status;
  const activeChips = [
    filters.brand && { key: 'brand', label: `Brand: ${nameOf(filterOptions.brands, filters.brand)}`, clear: () => setBrand(undefined) },
    filters.category && { key: 'category', label: `Category: ${nameOf(filterOptions.categories, filters.category)}`, clear: () => setFilters((c) => ({ ...c, category: undefined, subcategory: undefined })) },
    filters.subcategory && { key: 'subcategory', label: `Sub: ${nameOf(filterOptions.subcategories, filters.subcategory)}`, clear: () => setFilter('subcategory') },
    filters.status !== 'all' && { key: 'status', label: `Status: ${statusLabel}`, clear: () => setStatus('all') },
    filters.tileSize && { key: 'tileSize', label: `Size: ${filters.tileSize}`, clear: () => setFilter('tileSize') },
    filters.finish && { key: 'finish', label: `Finish: ${filters.finish}`, clear: () => setFilter('finish') },
    filters.tileType && { key: 'tileType', label: `Type: ${filters.tileType}`, clear: () => setFilter('tileType') },
    filters.applicationArea && { key: 'applicationArea', label: `Area: ${filters.applicationArea}`, clear: () => setFilter('applicationArea') },
  ].filter(Boolean);
  const textOptions = (values = []) => values.map((value) => ({ value, label: value }));

  const handleDone = () => {
    if (!selected.length) return;
    // Stamp stockAtQuotation snapshot on each product. outOfStock is left as
    // false here because quantity hasn't been entered yet — the correct
    // outOfStock flag (stockAtQuotation < quantity) is computed in minimalItems
    // when the quotation is submitted.
    const withOosFlag = selected.map(product => ({
      ...product,
      outOfStock: false,
      stockAtQuotation: Number(product.stock?.availableQty ?? product.stockAvailable ?? 0),
    }));
    onDone(withOosFlag);
    setSelected([]);
  };

  const counts = filterOptions.statusCounts;
  const stats = [
    { label: 'Total Products', val: counts?.all, type: 'all' },
    { label: 'Active', val: counts?.active, type: 'active' },
    { label: 'Discontinued', val: counts?.discontinued, type: 'discontinued' },
  ];
  const brandChips = filterOptions.brandCounts || [];

  const columnPicker = (
    <div style={{ width: 300, maxHeight: 420, overflowY: 'auto' }}>
      <div style={{ padding: '4px 2px 8px', borderBottom: '1px solid #E6EBF2' }}>
        <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Search fields…" value={colSearch} onChange={(e) => setColSearch(e.target.value)} />
        <div className="mt-2 flex gap-2">
          <Button size="small" block onClick={() => setColumnOrder(pickerColumns.map((c) => c.key))}>Select All</Button>
          <Button size="small" block onClick={() => setColumnOrder(['name'])}>Clear</Button>
        </div>
      </div>
      <div style={{ padding: '6px 2px 3px', fontSize: 10.5, fontWeight: 800, letterSpacing: '.4px', color: '#94A3B8', textTransform: 'uppercase' }}>Shown columns (drag order)</div>
      {columnOrder.length === 0 && <div style={{ padding: '4px 4px 8px', fontSize: 12, color: '#94A3B8' }}>None selected</div>}
      {columnOrder.map((key, idx) => (
        <div key={key} className="flex items-center gap-2 border-b border-slate-100 py-1">
          <span style={{ minWidth: 22, fontWeight: 800, color: '#1E2D4A' }}>{idx + 1}.</span>
          <span style={{ flex: 1, fontSize: 12.5, fontWeight: 700, color: '#1E2D4A' }}>{COL_LABEL[key]}</span>
          <Button size="small" disabled={idx === 0} onClick={() => moveCol(key, -1)}>↑</Button>
          <Button size="small" disabled={idx === columnOrder.length - 1} onClick={() => moveCol(key, 1)}>↓</Button>
          <Button size="small" danger onClick={() => toggleCol(key)}>×</Button>
        </div>
      ))}
      {(() => {
        const q = colSearch.trim().toLowerCase();
        const hidden = pickerColumns.filter((c) => !columnOrder.includes(c.key) && c.label.toLowerCase().includes(q));
        if (!hidden.length) return null;
        return (
          <>
            <div style={{ padding: '8px 2px 3px', fontSize: 10.5, fontWeight: 800, letterSpacing: '.4px', color: '#94A3B8', textTransform: 'uppercase' }}>Add columns</div>
            {hidden.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 border-b border-slate-100 py-1.5 text-[12.5px] font-semibold text-[#1E2D4A]">
                <input type="checkbox" checked={false} onChange={() => toggleCol(c.key)} />
                {c.label}
              </label>
            ))}
          </>
        );
      })()}
    </div>
  );

  return (
    <Modal
      title={null}
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      destroyOnHidden
      width="calc(100vw - 44px)"
      style={{ top: 16, maxWidth: 1560 }}
      styles={{ body: { height: 'calc(100vh - 72px)', padding: 0, overflow: 'hidden' } }}
    >
      <div className="h-full flex flex-col bg-slate-50">
        <header className="shrink-0 relative overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 px-6 py-4 text-white">
          <div className="absolute -right-24 -top-32 h-72 w-72 rounded-full bg-orange-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-500 shadow-lg shadow-orange-950/40">
                <ShoppingCartOutlined className="text-xl" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-xl font-bold tracking-tight text-white">Browse quotation products</h2>
                  <Tag color="orange" className="m-0 border-0">{showAll ? 'All products · 50 at a time' : `${PAGE_SIZE} per page`}</Tag>
                </div>
                <p className="mb-0 mt-1 text-xs text-slate-300">
                  Live branch stock snapshot · Authoritative pricing for <strong className="text-white">{pricingLabel}</strong>
                </p>
              </div>
            </div>
            <Button ghost icon={<CloseOutlined />} onClick={onClose}>Close browser</Button>
          </div>
        </header>

        <main ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto px-6 pb-5 pt-4">
          {/* Brand chips, as at the top of Product Master */}
          {brandChips.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBrand(undefined)}
                style={{
                  padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                  border: `1px solid ${!filters.brand ? '#FF5F03' : '#E2E8F0'}`,
                  background: !filters.brand ? '#FF5F03' : '#fff', color: !filters.brand ? '#fff' : '#1E293B',
                }}
              >All brands · {brandChips.reduce((sum, b) => sum + b.count, 0)}</button>
              {brandChips.slice(0, 9).map((b) => {
                const on = filters.brand === idOf(b);
                return (
                  <button
                    key={idOf(b)}
                    type="button"
                    onClick={() => setBrand(on ? undefined : idOf(b))}
                    style={{
                      padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      border: `1px solid ${on ? '#FF5F03' : '#E2E8F0'}`,
                      background: on ? '#FF5F03' : '#fff', color: on ? '#fff' : '#1E293B',
                    }}
                  >{b.name} · {b.count}</button>
                );
              })}
            </div>
          )}

          {/* Stats cards: click to filter by status, as in Product Master */}
          <div className="mb-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            {stats.map((s) => {
              const st = STAT_STYLES[s.type];
              const isSelected = filters.status === s.type;
              return (
                <div
                  key={s.type}
                  role="button"
                  tabIndex={0}
                  onClick={() => setStatus(s.type === 'all' || isSelected ? 'all' : s.type)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setStatus(s.type === 'all' || isSelected ? 'all' : s.type); }}
                  style={{
                    background: isSelected ? st.iconBg : st.bg,
                    border: `1.5px solid ${isSelected ? st.iconColor : st.borderColor}`,
                    borderRadius: 10, padding: '11px 14px', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 11,
                    boxShadow: isSelected ? `0 0 0 3px ${st.borderColor}` : undefined,
                  }}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 9, flexShrink: 0, background: st.iconBg, border: `1px solid ${st.borderColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Package size={16} style={{ color: st.iconColor }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: st.textColor, marginBottom: 2 }}>{s.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: st.textColor, lineHeight: 1 }}>{s.val ?? '—'}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Filter bar: same filters, in the same order, as Product Master */}
          <section className="mb-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                allowClear
                prefix={<SearchOutlined className="text-slate-400" />}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products by name or code…"
                style={{ flex: '1 1 240px', maxWidth: 320 }}
              />
              <div style={{ width: 1, height: 24, background: '#E2E8F0' }} />
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Filters:</span>
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Brand"
                value={filters.brand}
                onChange={setBrand}
                options={filterOptions.brands.map((item) => ({ value: idOf(item), label: item.name }))}
                className="min-w-36" popupMatchSelectWidth={false}
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Category"
                value={filters.category}
                onChange={(category) => setFilters((current) => ({ ...current, category, subcategory: undefined }))}
                options={categories.map((item) => ({ value: idOf(item), label: item.name }))}
                className="min-w-36" popupMatchSelectWidth={false}
              />
              {filters.category && (
                <Select
                  allowClear showSearch optionFilterProp="label" placeholder="Subcategory"
                  value={filters.subcategory}
                  onChange={(value) => setFilter('subcategory', value)}
                  options={subcategories.map((item) => ({ value: idOf(item), label: item.name }))}
                  className="min-w-36" popupMatchSelectWidth={false}
                />
              )}
              <Select
                placeholder="Status"
                value={filters.status}
                onChange={setStatus}
                options={STATUS_OPTIONS}
                className="min-w-40" popupMatchSelectWidth={false}
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Tile Size"
                value={filters.tileSize}
                onChange={(value) => setFilter('tileSize', value)}
                options={(filterOptions.sizes || []).map((value) => ({ value, label: `${value.toUpperCase()} MM` }))}
                className="min-w-32" popupMatchSelectWidth={false}
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Finish"
                value={filters.finish}
                onChange={(value) => setFilter('finish', value)}
                options={textOptions(filterOptions.finishes)}
                className="min-w-28" popupMatchSelectWidth={false}
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Tile Type"
                value={filters.tileType}
                onChange={(value) => setFilter('tileType', value)}
                options={textOptions(filterOptions.tileTypes)}
                className="min-w-28" popupMatchSelectWidth={false}
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="Application"
                value={filters.applicationArea}
                onChange={(value) => setFilter('applicationArea', value)}
                options={textOptions(filterOptions.applications)}
                className="min-w-32" popupMatchSelectWidth={false}
              />
              {(search || activeChips.length > 0) && (
                <Button danger icon={<ReloadOutlined />} onClick={clearFilters}>
                  Clear {activeChips.length ? `(${activeChips.length})` : ''}
                </Button>
              )}
            </div>
            {activeChips.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                <span className="text-[11px] font-semibold text-slate-500">Active:</span>
                {activeChips.map((chip) => (
                  <Tag key={chip.key} closable onClose={(event) => { event.preventDefault(); chip.clear(); }} color="orange" className="m-0">
                    {chip.label}
                  </Tag>
                ))}
              </div>
            )}
          </section>

          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              <FilterOutlined className="mr-1" />
              <b className="text-slate-800">{pagination.totalItems.toLocaleString('en-IN')}</b> matching products
              <span className="ml-2">· Stock shown across this branch; warehouse, shade and batch allocation occurs later.</span>
            </span>
            <Popover trigger="click" placement="bottomRight" open={colPickerOpen} onOpenChange={setColPickerOpen} content={columnPicker}>
              <button
                type="button"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, color: '#1E2D4A',
                  padding: '6px 12px', border: '1px solid #000', borderRadius: 6, background: '#F4F6FA', cursor: 'pointer',
                }}
              >
                <Layers size={14} /> View Columns ({columnOrder.length}) <ChevronDown size={13} />
              </button>
            </Popover>
          </div>

          {!products.length && loading ? (
            <div className="grid h-64 place-items-center"><Spin size="large" tip="Resolving branch stock and prices…" /></div>
          ) : !products.length ? (
            <div className="grid h-64 place-items-center"><Empty description="No products match these filters" /></div>
          ) : (
            <div className="pm-compact pmq">
              <style>{PM_TABLE_CSS}</style>
              <style>{`
                .pm-compact.pmq table { width: 100%; }
                .pm-compact.pmq thead th { line-height: 1.25; white-space: nowrap; }
                .pm-compact.pmq tbody tr { cursor: pointer; }
                .pm-compact.pmq tbody tr td { height: 36px; }
                .pm-compact.pmq tbody tr.pmq-added, .pm-compact.pmq tbody tr.pmq-off { cursor: not-allowed; }
                .pm-compact.pmq tbody tr.pmq-added td { background: #ECFDF5 !important; }
                .pm-compact.pmq tbody tr.pmq-off td { background: #F8FAFC !important; opacity: .75; }
                .pm-compact.pmq tbody tr.pmq-oos td { background: #FFFBEB !important; }
                .pm-compact.pmq tbody tr.pmq-sel td { background: #FFF4EC !important; }
                .pm-compact.pmq tbody tr:hover td { background: #FFF8F3 !important; }
                .pm-compact.pmq tbody tr.pmq-added:hover td { background: #ECFDF5 !important; }
                .pm-compact.pmq td .pmq-sub { font-size: 10.5px !important; font-weight: 600 !important; color: #475569 !important; display: block; line-height: 1.2; }
                .pm-compact.pmq td .pmq-pick { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid #94A3B8; background: #fff; }
                .pm-compact.pmq td .pmq-pick.on { border-color: #F97316; background: #F97316; }
                .pm-compact.pmq td .pmq-pick.on .anticon { color: #fff !important; font-size: 10px !important; }
                .pm-compact.pmq td .pmq-pick .anticon { color: transparent !important; font-size: 10px !important; }
                .pm-compact.pmq td .ant-tag { font-size: 11.5px !important; }
              `}</style>
              <table style={{ minWidth: 700 + columnOrder.length * 95 }}>
                <thead>
                  <tr>
                    <th style={{ width: 36 }} aria-label="Select" />
                    <th>#</th>
                    {columnOrder.map((key) => [
                      <th key={key} className={COL_ALIGN[key] === 'right' ? 'col-right' : undefined} style={COL_ALIGN[key] === 'center' ? { textAlign: 'center' } : undefined}>
                        {COL_LABEL[key]}
                      </th>,
                      // The location part of the code gets its own column right after Product Code.
                      key === 'code' ? <th key="code-location" style={{ textAlign: 'center' }}>Location</th> : null,
                    ])}
                    <th>Selling<br />Rate</th>
                    <th>Stock</th>
                    <th>View</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product, index) => {
                    const productId = idOf(product);
                    const p = toPageProduct(product);     // Product Master's shape, for the shared cells
                    const stock = Number(product.stock?.availableQty ?? product.stockAvailable ?? 0);
                    const isSelected = selectedIds.has(productId);
                    const isAdded = alreadySelectedIds.has(productId);
                    const quotable = product.quotable !== false;
                    const unavailable = stock <= 0;
                    const unitLabel = product.unit || 'unit';
                    const { pcsPerBox: pcs, sqftPerBox: sqft } = packOf(product);
                    // Rate per sq.ft / per piece = box rate ÷ SQFT / BOX or PCS / BOX (box-sold products).
                    const boxSold = /box/i.test(String(product.unit || 'Box'));
                    const rate = Number(product.effectiveRate) > 0 ? Number(product.effectiveRate) : 0;
                    const perSqft = boxSold && sqft > 0 && rate > 0 ? rate / sqft : 0;
                    const perPc = boxSold && pcs > 0 && rate > 0 ? rate / pcs : 0;
                    const rowTone = isSelected ? 'pmq-sel' : isAdded ? 'pmq-added' : !quotable ? 'pmq-off' : unavailable ? 'pmq-oos' : '';
                    const pickable = quotable && !isAdded;
                    return (
                      <tr
                        key={productId}
                        aria-disabled={!pickable}
                        aria-selected={isSelected}
                        tabIndex={pickable ? 0 : -1}
                        onClick={() => toggleProduct(product)}
                        onKeyDown={(event) => {
                          if (pickable && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            toggleProduct(product);
                          }
                        }}
                        className={`${p.is_active !== false ? 'pm-on' : 'pm-off'} ${rowTone}`}
                        style={{ height: 36 }}
                      >
                        <td>
                          <span className={`pmq-pick ${isSelected ? 'on' : ''}`}><CheckOutlined /></span>
                        </td>
                        <td><span className="pm-idx">{firstIndex + index + 1}</span></td>
                        {columnOrder.map((key) => {
                          const align = COL_ALIGN[key];
                          const tdProps = {
                            className: align === 'right' ? 'col-right' : undefined,
                            style: align === 'center' ? { textAlign: 'center' } : undefined,
                          };
                          const content = renderProductCell(key, p, { CheckIcon: CheckCircle, CrossIcon: XCircle });
                          if (key === 'code') {
                            return [
                              <td key="code" {...tdProps}>{content}</td>,
                              <td key="code-location" style={{ textAlign: 'center' }}>{renderLocationCell(p)}</td>,
                            ];
                          }
                          return <td key={key} {...tdProps}>{content}</td>;
                        })}
                        <td>
                          {quotable ? (
                            <>
                              <div title={`${product.sourceName || product.source || 'Product tier'}${product.fallbackApplied ? ' · fallback applied' : ''}`}>
                                {money(product.effectiveRate)} <span className="pmq-sub" style={{ display: 'inline' }}>/ {unitLabel}</span>
                              </div>
                              {perSqft > 0 && <span className="pmq-sub">{money(perSqft)} / sqft</span>}
                              {perPc > 0 && <span className="pmq-sub">{money(perPc)} / pc</span>}
                            </>
                          ) : <span className="pmq-sub">—</span>}
                        </td>
                        <td>
                          {isAdded
                            ? <Tag color="green" className="m-0 font-semibold">Already in quotation</Tag>
                            : !quotable
                              ? <Tag className="m-0 font-semibold">Discontinued · cannot quote</Tag>
                              : (
                                <Tag color={unavailable ? 'volcano' : stock <= 10 ? 'gold' : 'green'} className="m-0 font-semibold">
                                  {unavailable ? 'No Stock' : `${stock.toLocaleString('en-IN')} ${product.stock?.displayUnit || product.unit || 'units'}`}
                                </Tag>
                              )}
                        </td>
                        <td>
                          <Tooltip title="View product details">
                            <Button
                              type="text"
                              size="small"
                              icon={<EyeOutlined />}
                              aria-label={`View ${product.itemName || 'product'}`}
                              // Opening the view must not select or deselect the row.
                              onClick={(event) => { event.stopPropagation(); setViewing(product); }}
                              onKeyDown={(event) => event.stopPropagation()}
                            />
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {/* Pagination, as in Product Master: 10 per page, or View All Products */}
          {totalItems > 0 && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
              <span className="mr-auto text-xs text-slate-500">
                {loading && <Spin size="small" className="mr-2" />}
                {showAll
                  ? `Showing ${products.length.toLocaleString('en-IN')} of ${totalItems.toLocaleString('en-IN')}${pagination.hasMore ? ' · scroll for more' : ''}`
                  : `${(firstIndex + 1).toLocaleString('en-IN')}–${Math.min(safePage * PAGE_SIZE, totalItems).toLocaleString('en-IN')} of ${totalItems.toLocaleString('en-IN')}`}
              </span>
              <button type="button" style={{ ...pageBtn(showAll), width: 'auto', padding: '0 12px', fontWeight: 600, whiteSpace: 'nowrap' }} onClick={() => setShowAll((v) => !v)}>
                {showAll ? `Show ${PAGE_SIZE} per page` : 'View All Products'}
              </button>
              {!showAll && (
                <>
                  <button type="button" aria-label="Previous page" style={{ ...pageBtn(), opacity: safePage === 1 ? 0.45 : 1 }} disabled={safePage === 1 || loading} onClick={() => setPage((n) => Math.max(1, n - 1))}>
                    <ChevronLeft size={13} />
                  </button>
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                    const n = totalPages <= 5 ? i + 1 : Math.max(1, Math.min(safePage - 2, totalPages - 4)) + i;
                    return (
                      <button type="button" key={n} style={pageBtn(n === safePage)} disabled={loading} onClick={() => setPage(n)}>{n}</button>
                    );
                  })}
                  <button type="button" aria-label="Next page" style={{ ...pageBtn(), opacity: safePage === totalPages ? 0.45 : 1 }} disabled={safePage === totalPages || loading} onClick={() => setPage((n) => Math.min(totalPages, n + 1))}>
                    <ChevronRight size={13} />
                  </button>
                </>
              )}
            </div>
          )}
        </main>

        <footer className="shrink-0 border-t border-slate-200 bg-white px-6 py-4 shadow-[0_-8px_30px_rgba(15,23,42,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-800">{selected.length} product{selected.length === 1 ? '' : 's'} selected</div>
              <div className="mt-1 flex max-w-4xl gap-1.5 overflow-x-auto pb-1">
                {selected.length ? selected.map((product) => (
                  <button type="button" key={idOf(product)} onClick={() => toggleProduct(product)} className="shrink-0 rounded-full bg-orange-50 px-2.5 py-1 text-[10px] font-medium text-orange-700 hover:bg-orange-100">
                    {product.itemName} <CloseOutlined className="ml-1" />
                  </button>
                )) : <span className="text-xs text-slate-400">Choose one or more products. Existing quotation lines stay untouched.</span>}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="large" onClick={onClose}>Cancel</Button>
              <Button type="primary" size="large" icon={<CheckOutlined />} disabled={!selected.length} onClick={handleDone} className="min-w-44">
                Add selected ({selected.length})
              </Button>
            </div>
          </div>
        </footer>
      </div>
      {viewing && open && (
        <Suspense fallback={null}>
          <ProductDetailsDialog product={viewing} onClose={() => setViewing(null)} />
        </Suspense>
      )}
    </Modal>
  );
};

export default QuotationProductBrowser;
