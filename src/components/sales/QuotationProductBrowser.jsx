import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Input, Modal, Select, Spin, Tag, Tooltip, message } from 'antd';
import {
  CheckOutlined, CloseOutlined, EyeOutlined, FilterOutlined, ReloadOutlined, SearchOutlined,
  ShoppingCartOutlined,
} from '@ant-design/icons';
import salesService from '../../services/salesService.js';
import { ProductImage } from '../ImageLightbox.jsx';
import { packOf } from '../../utils/productPack.js';
import { PM_TABLE_CSS } from '../products/productTableStyles.js';
import { CheckCircle, Package, XCircle } from 'lucide-react';

// Product Master's detail view, loaded only when someone opens it.
const ProductDetailsDialog = lazy(() => import('../products/ProductDetailsDialog.jsx'));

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
  const [products, setProducts] = useState([]);
  const [filterOptions, setFilterOptions] = useState({ brands: [], categories: [], subcategories: [] });
  const [filters, setFilters] = useState({ brand: undefined, category: undefined, subcategory: undefined });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [pagination, setPagination] = useState({ currentPage: 1, totalItems: 0, hasMore: false });
  const [loading, setLoading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const requestRef = useRef(0);
  const loadingRef = useRef(false);
  const scrollRef = useRef(null);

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

  const fetchPage = useCallback(async (page, replace = false) => {
    if (!open || loadingRef.current) return;
    const requestId = ++requestRef.current;
    loadingRef.current = true;
    setLoading(true);
    try {
      const response = await salesService.getQuotationProducts({
        ...targetRef.current,
        page,
        limit: 50,
        search: debouncedSearch || undefined,
        ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
        quantity: 1,
        pricingDate,
        includeFilterOptions: page === 1,
      });
      if (requestId !== requestRef.current) return;
      if (!response.success) throw new Error(response.message || 'Could not load products');
      const incoming = Array.isArray(response.data) ? response.data : [];
      setProducts((current) => replace ? incoming : deduplicate([...current, ...incoming]));
      setPagination(response.pagination || {
        currentPage: page,
        totalItems: incoming.length,
        hasMore: incoming.length === 50,
      });
      if (response.filterOptions) setFilterOptions(response.filterOptions);
    } catch (error) {
      if (requestId === requestRef.current) message.error(error.message || 'Could not load quotation products');
    } finally {
      if (requestId === requestRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [open, targetKey, debouncedSearch, filters, pricingDate]);

  useEffect(() => {
    if (!open) return;
    requestRef.current += 1;
    loadingRef.current = false;
    setProducts([]);
    setPagination({ currentPage: 1, totalItems: 0, hasMore: false });
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    fetchPage(1, true);
  }, [open, targetKey, debouncedSearch, filters, pricingDate, fetchPage]);

  useEffect(() => {
    if (!open) return;
    setSelected([]);
    setSearch('');
    setDebouncedSearch('');
    setFilters({ brand: undefined, category: undefined, subcategory: undefined });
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

  const handleScroll = (event) => {
    const node = event.currentTarget;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 260;
    if (nearBottom && pagination.hasMore && !loadingRef.current) {
      fetchPage(Number(pagination.currentPage || 1) + 1, false);
    }
  };

  const toggleProduct = (product) => {
    const productId = idOf(product);
    // Already in quotation — block
    if (alreadySelectedIds.has(productId)) return;
    // Out-of-stock products CAN be selected for pre-order (no stock block)
    setSelected((current) => current.some((row) => idOf(row) === productId)
      ? current.filter((row) => idOf(row) !== productId)
      : [...current, product]);
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setFilters({ brand: undefined, category: undefined, subcategory: undefined });
  };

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
        <header className="shrink-0 relative overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 px-6 py-5 text-white">
          <div className="absolute -right-24 -top-32 h-72 w-72 rounded-full bg-orange-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-500 shadow-lg shadow-orange-950/40">
                <ShoppingCartOutlined className="text-xl" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-xl font-bold tracking-tight text-white">Browse quotation products</h2>
                  <Tag color="orange" className="m-0 border-0">50 at a time</Tag>
                </div>
                <p className="mb-0 mt-1 text-xs text-slate-300">
                  Live branch stock snapshot · Authoritative pricing for <strong className="text-white">{pricingLabel}</strong>
                </p>
              </div>
            </div>
            <Button ghost icon={<CloseOutlined />} onClick={onClose}>Close browser</Button>
          </div>
        </header>

        <section className="shrink-0 border-b border-slate-200 bg-white px-6 py-4 shadow-sm">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <Input
              size="large"
              allowClear
              prefix={<SearchOutlined className="text-slate-400" />}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product name, code, alias or barcode"
              className="xl:max-w-xl"
            />
            <div className="flex flex-1 flex-wrap gap-2">
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="All brands"
                value={filters.brand}
                onChange={(brand) => setFilters({ brand, category: undefined, subcategory: undefined })}
                options={filterOptions.brands.map((item) => ({ value: idOf(item), label: item.name }))}
                className="min-w-44 flex-1"
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="All categories"
                value={filters.category}
                onChange={(category) => setFilters((current) => ({ ...current, category, subcategory: undefined }))}
                options={categories.map((item) => ({ value: idOf(item), label: item.name }))}
                className="min-w-44 flex-1"
              />
              <Select
                allowClear showSearch optionFilterProp="label" placeholder="All subcategories"
                value={filters.subcategory}
                onChange={(subcategory) => setFilters((current) => ({ ...current, subcategory }))}
                options={subcategories.map((item) => ({ value: idOf(item), label: item.name }))}
                className="min-w-44 flex-1"
              />
              <Button icon={<ReloadOutlined />} onClick={clearFilters}>Reset</Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span><FilterOutlined className="mr-1" />{pagination.totalItems.toLocaleString('en-IN')} matching products</span>
            <span>Stock shown across this branch; warehouse, shade and batch allocation occurs later.</span>
          </div>
        </section>

        <main ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto px-6 pb-5 pt-4">
          {!products.length && loading ? (
            <div className="grid h-full place-items-center"><Spin size="large" tip="Resolving branch stock and prices…" /></div>
          ) : !products.length ? (
            <div className="grid h-full place-items-center"><Empty description="No products match these filters" /></div>
          ) : (
            <div className="pm-compact pmq">
              <style>{PM_TABLE_CSS}</style>
              <style>{`
                .pm-compact.pmq table { min-width: 1500px; width: 100%; }
                .pm-compact.pmq thead th { line-height: 1.25; white-space: nowrap; }
                .pm-compact.pmq tbody tr { cursor: pointer; }
                .pm-compact.pmq tbody tr td { height: 36px; }
                .pm-compact.pmq tbody tr.pmq-added { cursor: not-allowed; }
                .pm-compact.pmq tbody tr.pmq-added td { background: #ECFDF5 !important; }
                .pm-compact.pmq tbody tr.pmq-oos td { background: #FFFBEB !important; }
                .pm-compact.pmq tbody tr.pmq-sel td { background: #FFF4EC !important; }
                .pm-compact.pmq tbody tr:hover td { background: #FFF8F3 !important; }
                .pm-compact.pmq tbody tr.pmq-added:hover td { background: #ECFDF5 !important; }
                .pm-compact.pmq td .pmq-sub { font-size: 10.5px !important; font-weight: 600 !important; color: #475569 !important; display: block; line-height: 1.2; }
                .pm-compact.pmq td .pmq-dash { color: #94A3B8 !important; font-weight: 400 !important; }
                .pm-compact.pmq td .pmq-pick { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid #94A3B8; background: #fff; }
                .pm-compact.pmq td .pmq-pick.on { border-color: #F97316; background: #F97316; }
                .pm-compact.pmq td .pmq-pick.on .anticon { color: #fff !important; font-size: 10px !important; }
                .pm-compact.pmq td .pmq-pick .anticon { color: transparent !important; font-size: 10px !important; }
                .pm-compact.pmq td .ant-tag { font-size: 11.5px !important; }
                .pm-compact.pmq td .pmq-box { width: 30px; height: 30px; margin: 0 auto; display: grid; place-items: center; overflow: hidden; border-radius: 4px; border: 1px solid #CBD5E1; background: #F8FAFC; }
              `}</style>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 36 }} aria-label="Select" />
                    <th>#</th>
                    <th>Image</th>
                    <th>Product<br />Code</th>
                    <th>Product<br />Name</th>
                    <th>Brand</th>
                    <th>Category</th>
                    <th>Uses</th>
                    <th>Size</th>
                    <th>Finish</th>
                    <th>Unit</th>
                    <th>GST<br />%</th>
                    <th>MRP</th>
                    <th>Status</th>
                    <th>Selling<br />Rate</th>
                    <th>Stock</th>
                    <th>View</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product, index) => {
                    const productId = idOf(product);
                    const stock = Number(product.stock?.availableQty ?? product.stockAvailable ?? 0);
                    const isSelected = selectedIds.has(productId);
                    const isAdded = alreadySelectedIds.has(productId);
                    const unavailable = stock <= 0;
                    const unitLabel = product.unit || 'unit';
                    const { pcsPerBox: pcs, sqftPerBox: sqft } = packOf(product);
                    // Rate per sq.ft / per piece = box rate ÷ SQFT / BOX or PCS / BOX (box-sold products).
                    const boxSold = /box/i.test(String(product.unit || 'Box'));
                    const rate = Number(product.effectiveRate) > 0 ? Number(product.effectiveRate) : 0;
                    const perSqft = boxSold && sqft > 0 && rate > 0 ? rate / sqft : 0;
                    const perPc = boxSold && pcs > 0 && rate > 0 ? rate / pcs : 0;
                    const dash = <span className="pmq-dash">—</span>;
                    const boxOr = (value) => (value ? <span className="pm-box">{value}</span> : dash);
                    // Same compact size format as Product Master: 600x1200x9MM
                    const sizeVal = product.tileSize
                      ? String(product.tileSize).trim().replace(/\s+/g, '').replace(/[×xX*]/g, 'x').replace(/mm$/i, '').replace(/[^0-9x.]/gi, '').replace(/x+$/, '') + 'MM'
                      : '';
                    const gstValue = product.gst ?? product.gstPercentage ?? product.gst_percent;
                    const mrpValue = Number(product.mrp) > 0 ? money(product.mrp).replace(/\.\d+$/, '') : '';
                    const active = product.isActive !== false && product.is_active !== false;
                    const rowTone = isSelected ? 'pmq-sel' : isAdded ? 'pmq-added' : unavailable ? 'pmq-oos' : '';
                    return (
                      <tr
                        key={productId}
                        aria-disabled={isAdded}
                        aria-selected={isSelected}
                        tabIndex={isAdded ? -1 : 0}
                        onClick={() => { if (!isAdded) toggleProduct(product); }}
                        onKeyDown={(event) => {
                          if (!isAdded && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            toggleProduct(product);
                          }
                        }}
                        className={rowTone}
                        style={{ height: 36 }}
                      >
                        <td>
                          <span className={`pmq-pick ${isSelected ? 'on' : ''}`}><CheckOutlined /></span>
                        </td>
                        <td><span className="pm-idx">{index + 1}</span></td>
                        <td>
                          <div className="pmq-box">
                            {product.images?.[0]
                              ? <ProductImage src={product.images[0]} size="sm" className="h-[30px] w-[30px] border-0" />
                              : <Package size={14} style={{ color: '#94A3B8' }} />}
                          </div>
                        </td>
                        <td><span className="pm-code">{product.productCode || '—'}</span></td>
                        <td><span className="pm-name" title={product.itemName}>{product.itemName || '—'}</span></td>
                        <td>{boxOr(product.brand?.name)}</td>
                        <td>{boxOr(product.category?.name)}</td>
                        <td>{boxOr(product.subcategory?.name)}</td>
                        <td>
                          {sizeVal
                            ? <span className="pm-box pm-size">{sizeVal.split('x').map((part, pi, arr) => (
                              <span key={pi}>{part}{pi < arr.length - 1 && <span className="pm-x">x</span>}</span>
                            ))}</span>
                            : dash}
                        </td>
                        <td>{boxOr(product.finish)}</td>
                        <td>{boxOr(product.unit)}</td>
                        <td>{boxOr(gstValue != null && gstValue !== '' ? `${gstValue}%` : '')}</td>
                        <td>{mrpValue ? <span className="pm-box">{mrpValue}</span> : dash}</td>
                        <td>
                          <span className={`pm-status ${active ? 'on' : 'off'}`}>
                            {active ? <CheckCircle size={11} /> : <XCircle size={11} />}
                            {active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div title={`${product.sourceName || product.source || 'Product tier'}${product.fallbackApplied ? ' · fallback applied' : ''}`}>
                            {money(product.effectiveRate)} <span className="pmq-sub" style={{ display: 'inline' }}>/ {unitLabel}</span>
                          </div>
                          {perSqft > 0 && <span className="pmq-sub">{money(perSqft)} / sqft</span>}
                          {perPc > 0 && <span className="pmq-sub">{money(perPc)} / pc</span>}
                        </td>
                        <td>
                          {isAdded
                            ? <Tag color="green" className="m-0 font-semibold">Already in quotation</Tag>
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
          {products.length > 0 && (
            <div className="py-6 text-center text-xs text-slate-400">
              {loading ? <Spin size="small" /> : pagination.hasMore ? 'Scroll for the next 50 products' : `All ${pagination.totalItems.toLocaleString('en-IN')} matching products loaded`}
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
                )) : <span className="text-xs text-slate-400">Choose one or more in-stock products. Existing quotation lines stay untouched.</span>}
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
