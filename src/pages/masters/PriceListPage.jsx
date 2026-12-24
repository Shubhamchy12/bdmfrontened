import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Select, Space, Table, Tag, Tooltip, message } from 'antd';
import { DownloadOutlined, InfoCircleOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined, SettingOutlined, TagOutlined, TeamOutlined } from '@ant-design/icons';
import masterService from '../../services/masterService.js';
import productService from '../../services/productService.js';

const NAVY = '#0f2b5b';
const BRAND = '#FF5F03';
// One colour per tier column, so a rate is easy to follow across rows.
const TIER_COLORS = ['#2563eb', '#16a34a', '#7c3aed', '#0f766e', '#c026d3'];

const money = (value) => Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const activeType = (item) => item?.isActive !== false && item?.status !== 'inactive';
const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]));
const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const PriceListPage = () => {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [dealerTypes, setDealerTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50, total: 0 });
  const [filters, setFilters] = useState({ search: '', brand: undefined, category: undefined, subcategory: undefined });
  const [filterOptions, setFilterOptions] = useState({ brands: [], categories: [], subcategories: [] });
  // Step 1 is the company (Brand master); step 2 picks one of its products; step 3 configures its price.
  const [companyProducts, setCompanyProducts] = useState([]);
  const [loadingCompanyProducts, setLoadingCompanyProducts] = useState(false);
  const [pickedProductId, setPickedProductId] = useState();

  useEffect(() => {
    Promise.all([masterService.getDealerTypes({ limit: 200 }), productService.getFilterOptions()])
      .then(([typesResponse, filterResponse]) => {
        if (typesResponse.success) setDealerTypes((typesResponse.data || []).filter(activeType));
        if (filterResponse.success) setFilterOptions(filterResponse.data || { brands: [], categories: [], subcategories: [] });
      })
      .catch((error) => message.error(error.message || 'Failed to load rate-card configuration'));
  }, []);

  const tierGroups = useMemo(() => {
    const grouped = new Map();
    dealerTypes.forEach((type) => {
      if (!type.pricingTier) return;
      const current = grouped.get(type.pricingTier) || [];
      grouped.set(type.pricingTier, [...current, type]);
    });
    if (!grouped.has('projectRate')) grouped.set('projectRate', []);
    return [...grouped.entries()].map(([field, types]) => ({
      field,
      types,
      label: types.length ? types.map((type) => type.name).join(' / ') : 'Project Rate',
    }));
  }, [dealerTypes]);

  const requestParams = useCallback((page, limit) => ({
    page, limit,
    status: 'active',
    search: filters.search || undefined,
    brand: filters.brand,
    category: filters.category,
    subcategory: filters.subcategory,
  }), [filters]);

  const fetchProducts = useCallback(async () => {
    // Nothing is listed until a company is chosen.
    if (!filters.brand) { setProducts([]); setPagination((current) => ({ ...current, current: 1, total: 0 })); return; }
    setLoading(true);
    try {
      const response = await productService.getProducts(requestParams(pagination.current, pagination.pageSize));
      if (response.success) {
        setProducts(response.data || []);
        setPagination((current) => ({ ...current, total: response.pagination?.totalItems || 0 }));
      }
    } catch (error) { message.error(error.message || 'Failed to load Price List'); }
    finally { setLoading(false); }
  }, [requestParams, pagination.current, pagination.pageSize]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  // Every product of the chosen company, for the step-2 product picker.
  useEffect(() => {
    setPickedProductId(undefined);
    setCompanyProducts([]);
    if (!filters.brand) return undefined;
    let cancelled = false;
    (async () => {
      setLoadingCompanyProducts(true);
      try {
        const all = [];
        for (let page = 1; page <= 50; page += 1) {
          const response = await productService.getProducts({ brand: filters.brand, status: 'active', page, limit: 100 });
          if (!response.success) throw new Error(response.message || 'Could not load this company\'s products');
          all.push(...(response.data || []));
          const totalPages = response.pagination?.totalPages || 1;
          if (page >= totalPages || !(response.data || []).length) break;
        }
        if (!cancelled) setCompanyProducts(all);
      } catch (error) { if (!cancelled) message.error(error.message || 'Could not load this company\'s products'); }
      finally { if (!cancelled) setLoadingCompanyProducts(false); }
    })();
    return () => { cancelled = true; };
  }, [filters.brand]);

  const pickedProduct = companyProducts.find((product) => String(product._id) === String(pickedProductId));
  const companyName = (filterOptions.brands || []).find((brand) => String(brand._id) === String(filters.brand))?.name;
  const productPickerOptions = companyProducts
    .filter((product) => (!filters.category || String(product.category?._id || product.category) === String(filters.category))
      && (!filters.subcategory || String(product.subcategory?._id || product.subcategory) === String(filters.subcategory)))
    .map((product) => ({
      value: product._id,
      label: `${product.productCode ? `${product.productCode} · ` : ''}${product.itemName}`,
    }));

  const loadAllFilteredProducts = async () => {
    const batchSize = 100;
    const first = await productService.getProducts(requestParams(1, batchSize));
    if (!first.success) throw new Error(first.message || 'Could not load the filtered Price List');
    const all = [...(first.data || [])];
    const total = first.pagination?.totalItems || all.length;
    const effectivePageSize = first.pagination?.itemsPerPage || first.data?.length || batchSize;
    const totalPages = Math.max(1, first.pagination?.totalPages || Math.ceil(total / effectivePageSize));
    for (let page = 2; page <= totalPages; page += 1) {
      const response = await productService.getProducts(requestParams(page, batchSize));
      if (!response.success) throw new Error(response.message || `Could not load Price List page ${page}`);
      all.push(...(response.data || []));
    }
    return all.slice(0, total || all.length);
  };

  const columnHeaders = ['#', 'Product', 'Code', 'Brand', 'Category', 'Unit', 'Basic', 'Max Purchase', 'MRP', ...tierGroups.map((tier) => tier.label), 'Minimum Selling'];
  const productValues = (product, index) => [
    index + 1, product.itemName, product.productCode, product.brand?.name || '', product.category?.name || '',
    product.unit || 'Box', product.basicPrice || 0, Number(product.basicPrice || 0) + Number(product.excessPrice || 0),
    product.mrp || 0, ...tierGroups.map((tier) => product[tier.field] || 0), product.minimumSellingRate || 0,
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      const allProducts = await loadAllFilteredProducts();
      const csv = [columnHeaders.map(csvCell).join(','), ...allProducts.map((product, index) => productValues(product, index).map(csvCell).join(','))].join('\r\n');
      const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `bdm-price-list-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      message.success(`Exported ${allProducts.length} filtered products`);
    } catch (error) { message.error(error.message || 'Export failed'); }
    finally { setExporting(false); }
  };

  const handlePrint = async () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) { message.warning('Allow pop-ups to print the Price List'); return; }
    printWindow.document.write('<p style="font-family:Arial;padding:20px">Loading the complete filtered Price List…</p>');
    setExporting(true);
    try {
      const allProducts = await loadAllFilteredProducts();
      const headers = columnHeaders.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
      const body = allProducts.map((product, index) => `<tr>${productValues(product, index).map((value, valueIndex) => `<td>${valueIndex >= 6 ? `₹${money(value)}` : escapeHtml(value)}</td>`).join('')}</tr>`).join('');
      printWindow.document.open();
      printWindow.document.write(`<!doctype html><html><head><title>BDM Tiles Price List</title><style>body{font-family:Arial,sans-serif;padding:14px;color:#222}h2{margin:0;color:#f05a00}.meta{font-size:10px;color:#666;margin:5px 0 12px}table{width:100%;border-collapse:collapse;font-size:9px}th{background:#f3f4f6;text-align:left;padding:5px;border:1px solid #ddd}td{padding:5px;border:1px solid #e5e7eb;white-space:nowrap}tr:nth-child(even){background:#fafafa}.note{font-size:9px;color:#777;margin-top:10px}@media print{body{padding:0}@page{size:landscape;margin:8mm}}</style></head><body><h2>BDM TILES — Read-only Price List</h2><div class="meta">Generated ${new Date().toLocaleString('en-IN')} · ${allProducts.length} filtered active products · Tier columns follow active Dealer Type configuration</div><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table><div class="note">Reference only. Product master tier values are not individual-dealer overrides. Configure target-specific overrides in Dealer Product Pricing.</div></body></html>`);
      printWindow.document.close();
      setTimeout(() => { printWindow.focus(); printWindow.print(); }, 350);
    } catch (error) { printWindow.close(); message.error(error.message || 'Print failed'); }
    finally { setExporting(false); }
  };

  const openPricing = (product) => {
    const configuredType = dealerTypes.find((type) => type.pricingTier);
    const params = new URLSearchParams({ scope: configuredType ? 'dealer_type' : 'walk_in', product: product.productCode || product.itemName || '' });
    if (configuredType) params.set('dealerType', configuredType._id);
    const brandId = product.brand?._id || product.brand || filters.brand;
    if (brandId) params.set('brand', String(brandId));
    navigate(`/masters/dealer-product-pricing?${params.toString()}`);
  };

  // A rate cell: right-aligned, same digit width on every row, a dash for "not set".
  const rateCell = (value, color, bold) => (Number(value || 0) > 0
    ? <span className={`text-[13px] tabular-nums ${bold ? 'font-bold' : 'font-semibold'}`} style={{ color }}>₹{money(value)}</span>
    : <span className="text-xs text-gray-300">—</span>);

  // Narrow rate columns: the header wraps onto two lines instead of widening the column,
  // so the whole rate card fits the screen without a side scroll.
  const RATE_WIDTH = 86;
  const rateColumn = (title, field, color, { detail, bold, align = 'right' } = {}) => ({
    title: <TooltipTitle title={title} detail={detail || field} color={color} />,
    dataIndex: field,
    align,
    width: RATE_WIDTH,
    render: (value) => rateCell(value, color, bold),
  });

  const columns = [
    { title: '#', width: 40, fixed: 'left', align: 'center', render: (_, __, index) => <span className="text-[11px] text-gray-400 tabular-nums">{(pagination.current - 1) * pagination.pageSize + index + 1}</span> },
    {
      title: <div className="text-center">Product</div>, width: 190, fixed: 'left', ellipsis: true,
      render: (_, product) => (
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold text-gray-800 truncate" title={product.itemName}>{product.itemName}</div>
          <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-gray-500 min-w-0" title={[product.productCode, product.brand?.name, product.category?.name, product.tileSize, product.finish, product.unit || 'Box'].filter(Boolean).join(' · ')}>
            <span className="shrink-0 rounded bg-slate-100 px-1 font-mono text-[10px] text-slate-600">{product.productCode || '—'}</span>
            <span className="truncate">{[product.brand?.name, product.tileSize, product.unit || 'Box'].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
      ),
    },
    rateColumn('Basic', 'basicPrice', '#ea580c'),
    {
      title: <TooltipTitle title="Max Purchase" detail="basic + excess" color="#f97316" />,
      width: RATE_WIDTH, align: 'right',
      render: (_, product) => rateCell(Number(product.basicPrice || 0) + Number(product.excessPrice || 0), '#f97316'),
    },
    rateColumn('MRP', 'mrp', NAVY, { bold: true, align: 'center' }),
    ...tierGroups.map((tier, index) => rateColumn(tier.label, tier.field, TIER_COLORS[index % TIER_COLORS.length])),
    rateColumn('Min. Selling', 'minimumSellingRate', '#dc2626', { detail: 'min. rate' }),
    {
      title: <div className="text-center text-[11px] font-semibold text-gray-600">Set</div>,
      width: 50, fixed: 'right', align: 'center',
      render: (_, product) => (
        <Tooltip title="Set a Dealer Type / dealer / walk-in price for this product">
          <Button size="small" icon={<SettingOutlined />} style={{ color: BRAND, borderColor: `${BRAND}55` }} onClick={() => openPricing(product)} />
        </Tooltip>
      ),
    },
  ];
  const tableWidth = columns.reduce((sum, column) => sum + (column.width || 0), 0);

  const resetFilters = () => setFilters({ search: '', brand: undefined, category: undefined, subcategory: undefined });
  const chooseCompany = (brandId) => {
    setPagination((current) => ({ ...current, current: 1 }));
    setFilters({ search: '', brand: brandId, category: undefined, subcategory: undefined });
  };

  const activeFilterCount = [filters.search, filters.brand, filters.category, filters.subcategory, pickedProductId].filter(Boolean).length;
  const stepLabel = (number, text, done) => (
    <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] text-white" style={{ background: done ? '#16a34a' : BRAND }}>{number}</span>
      {text}
    </div>
  );

  return (
    // Fixed to the screen: header and filters stay put, only the table body scrolls.
    <div className="flex flex-col gap-3" style={{ height: 'calc(100vh - 112px)', minHeight: 520 }}>
      {/* Header: title, counts, actions */}
      <div className="shrink-0 rounded-2xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3" style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderLeft: `4px solid ${BRAND}` }}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold m-0" style={{ color: NAVY }}>Price List</h1>
            <Tag color="blue" className="!m-0">Read only</Tag>
            <Tooltip title="Product-level tier references. “Set” opens Dealer Product Pricing for Dealer Type / dealer / walk-in overrides; it does not change a global tier for one dealer.">
              <InfoCircleOutlined className="text-gray-400 cursor-help" />
            </Tooltip>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-semibold" style={{ color: NAVY, border: '1px solid #e2e8f0' }}>
              <TagOutlined style={{ color: BRAND }} /> {companyName ? `${companyName}: ${pagination.total.toLocaleString('en-IN')} active products` : 'No company selected'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 font-semibold" style={{ color: NAVY, border: '1px solid #e2e8f0' }}>
              <TeamOutlined style={{ color: BRAND }} /> {dealerTypes.length} dealer types
            </span>
            <span className="text-gray-400">Rate columns:</span>
            {tierGroups.map((tier, index) => (
              <Tooltip key={tier.field} title={tier.field}>
                <span className="rounded-full px-2 py-0.5 font-medium" style={{ color: TIER_COLORS[index % TIER_COLORS.length], background: `${TIER_COLORS[index % TIER_COLORS.length]}12` }}>{tier.label}</span>
              </Tooltip>
            ))}
          </div>
        </div>
        <Space wrap className="shrink-0">
          <Button icon={<DownloadOutlined />} onClick={handleExport} loading={exporting}>Export</Button>
          <Button icon={<PrinterOutlined />} onClick={handlePrint} loading={exporting}>Print</Button>
          <Button icon={<ReloadOutlined />} onClick={fetchProducts} loading={loading}>Refresh</Button>
        </Space>
      </div>

      {/* Steps: 1. company  2. product  3. configure its price */}
      <div className="shrink-0 bg-white rounded-xl p-2.5" style={{ border: '1px solid #eef0f4' }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1fr_1.5fr_0.9fr_0.9fr_auto] gap-2 items-end">
          <div>
            {stepLabel(1, 'Company', Boolean(filters.brand))}
            <Select className="w-full" placeholder="Select a company" value={filters.brand} onChange={(value) => chooseCompany(value)} allowClear showSearch optionFilterProp="label" options={(filterOptions.brands || []).map((item) => ({ value: item._id, label: item.name }))} />
          </div>
          <div>
            {stepLabel(2, `Product${filters.brand && !loadingCompanyProducts ? ` (${productPickerOptions.length})` : ''}`, Boolean(pickedProductId))}
            <Select
              className="w-full"
              suffixIcon={<SearchOutlined />}
              placeholder={filters.brand ? 'Search by code or name' : 'Select a company first'}
              disabled={!filters.brand}
              loading={loadingCompanyProducts}
              value={pickedProductId}
              onChange={setPickedProductId}
              allowClear showSearch optionFilterProp="label"
              options={productPickerOptions}
              notFoundContent={loadingCompanyProducts ? 'Loading products…' : 'No products for this company'}
            />
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-gray-500">Category</div>
            <Select className="w-full" placeholder="All categories" disabled={!filters.brand} value={filters.category} onChange={(value) => { setPickedProductId(undefined); setFilters((current) => ({ ...current, category: value, subcategory: undefined })); }} allowClear showSearch optionFilterProp="label" options={(filterOptions.categories || []).filter((item) => !filters.brand || !item.brand || (item.brand?._id || item.brand) === filters.brand).map((item) => ({ value: item._id, label: item.name }))} />
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold text-gray-500">Subcategory</div>
            <Select className="w-full" placeholder="All subcategories" disabled={!filters.brand} value={filters.subcategory} onChange={(value) => { setPickedProductId(undefined); setFilters((current) => ({ ...current, subcategory: value })); }} allowClear showSearch optionFilterProp="label" options={(filterOptions.subcategories || []).filter((item) => !filters.category || (item.category?._id || item.category) === filters.category).map((item) => ({ value: item._id, label: item.name }))} />
          </div>
          <div>
            {stepLabel(3, 'Price', false)}
            <Space.Compact>
              <Tooltip title={pickedProduct ? `Configure the price of ${pickedProduct.itemName}` : 'Select a product first'}>
                <Button type="primary" icon={<SettingOutlined />} disabled={!pickedProduct} onClick={() => openPricing(pickedProduct)} style={pickedProduct ? { background: BRAND, borderColor: BRAND } : undefined}>Configure price</Button>
              </Tooltip>
              <Button onClick={() => { setPickedProductId(undefined); resetFilters(); }} disabled={!activeFilterCount}>Clear</Button>
            </Space.Compact>
          </div>
        </div>
      </div>

      {/* Table: fills the rest of the screen, header sticks while rows scroll */}
      <div className="price-list-table flex-1 min-h-0 bg-white rounded-xl overflow-hidden" style={{ border: '1px solid #eef0f4', boxShadow: '0 2px 8px rgba(15, 43, 91, 0.06)' }}>
        {!filters.brand ? (
          // Step 1 as cards: pick the company whose products and prices to see.
          <div className="h-full overflow-auto p-4">
            <div className="text-sm font-semibold mb-1" style={{ color: NAVY }}>Select a company</div>
            <div className="text-xs text-gray-500 mb-3">Its products and their rates appear here. Then pick a product and configure its price.</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
              {(filterOptions.brands || []).map((brand) => (
                <button
                  key={brand._id}
                  type="button"
                  onClick={() => chooseCompany(brand._id)}
                  className="text-left rounded-xl bg-white px-3 py-2.5 transition hover:shadow-md cursor-pointer"
                  style={{ border: '1px solid #e2e8f0', borderLeft: `3px solid ${BRAND}` }}
                >
                  <div className="text-[13px] font-semibold truncate" style={{ color: NAVY }}>{brand.name}</div>
                  <div className="text-[11px] text-gray-400">View products →</div>
                </button>
              ))}
              {!(filterOptions.brands || []).length && <div className="text-xs text-gray-400">No companies found in the Brand master.</div>}
            </div>
          </div>
        ) : (
        <Table
          columns={columns}
          dataSource={pickedProduct ? [pickedProduct] : products}
          rowKey="_id"
          loading={loading}
          size="small"
          sticky
          tableLayout="fixed"
          scroll={{ x: tableWidth, y: 'calc(100vh - 112px - 230px)' }}
          rowClassName={(product) => (String(product._id) === String(pickedProductId) ? 'bg-orange-50' : '')}
          pagination={pickedProduct ? false : {
            ...pagination,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) => `${range[0]}–${range[1]} of ${total.toLocaleString('en-IN')}`,
          }}
          onChange={(next) => { if (next?.current) setPagination((current) => ({ ...current, current: next.current, pageSize: next.pageSize })); }}
        />
        )}
      </div>
    </div>
  );
};

// Column header: the rate name in its colour, the stored field underneath in grey.
const TooltipTitle = ({ title, detail, color }) => (
  <Tooltip title={`${title} (${detail})`}>
    <div className="text-center leading-tight" style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>
      <div className="text-[11px] font-bold line-clamp-2" style={{ color }}>{title}</div>
      <div className="text-[9px] font-normal text-gray-400 truncate">{detail}</div>
    </div>
  </Tooltip>
);

export default PriceListPage;
