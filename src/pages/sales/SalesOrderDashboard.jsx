import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Table, Button, Input, InputNumber, Select, Space, message, Tooltip, DatePicker, Empty,
} from 'antd';
import {
  PlusOutlined, SearchOutlined, EyeOutlined, DeleteOutlined, ReloadOutlined,
  RiseOutlined, FallOutlined, FilterOutlined, ShoppingCartOutlined, CalendarOutlined,
  WalletOutlined, ThunderboltOutlined, TrophyOutlined,
} from '@ant-design/icons';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import salesService from '../../services/salesService.js';
import masterService from '../../services/masterService.js';
import productService from '../../services/productService.js';
import SalesOrderView from './SalesOrderView.jsx';
import ModuleRecycleBin from '../../components/ModuleRecycleBin.jsx';
import SentQuotationsList from '../../components/SentQuotationsList.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const { RangePicker } = DatePicker;

const BRAND = '#FF5F03';
const NAVY = '#0f2b5b';

// One colour per order status, used by the journey strip and the table pills.
const STATUS_META = {
  draft:            { label: 'Draft',         color: '#64748b' },
  confirmed:        { label: 'Confirmed',     color: '#2563eb' },
  approved:         { label: 'Approved',      color: '#0891b2' },
  processing:       { label: 'Processing',    color: '#ea580c' },
  partial_dispatch: { label: 'Part Dispatch', color: '#4f46e5' },
  dispatched:       { label: 'Dispatched',    color: '#7c3aed' },
  delivered:        { label: 'Delivered',     color: '#16a34a' },
  cancelled:        { label: 'Cancelled',     color: '#dc2626' },
  expired:          { label: 'Expired',       color: '#b45309' },
};
const PAYMENT_META = {
  pending: { label: 'Pending', color: '#d97706' },
  partial: { label: 'Partial', color: '#2563eb' },
  paid:    { label: 'Paid',    color: '#16a34a' },
  overdue: { label: 'Overdue', color: '#dc2626' },
};
// Kept for the payment-status filter options.
const PAYMENT_COLORS = Object.fromEntries(Object.keys(PAYMENT_META).map(key => [key, key]));

const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const rupees = (value) => `₹${INR.format(Number(value) || 0)}`;
// ₹95,000 · ₹12.5 L · ₹1.2 Cr, for cards and chart axes.
const shortRupees = (value) => {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(abs >= 1e9 ? 0 : 1)} Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (abs >= 1e3) return `₹${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return rupees(n);
};

const Pill = ({ meta, fallback }) => {
  const color = meta?.color || '#64748b';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap" style={{ color, background: `${color}14`, border: `1px solid ${color}33` }}>
      <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: color }} />
      {meta?.label || fallback || '—'}
    </span>
  );
};

// One cell of the white key-numbers strip: soft icon, label, value, short note.
const StripStat = ({ icon, label, value, note, color, trend, onClick }) => (
  <div
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onClick={onClick}
    onKeyDown={onClick ? (event) => { if (event.key === 'Enter') onClick(); } : undefined}
    className={`flex items-center gap-3 px-5 py-4 ${onClick ? 'cursor-pointer hover:bg-gray-50' : ''}`}
  >
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-base" style={{ color, backgroundColor: `${color}14` }}>{icon}</span>
    <div className="min-w-0">
      <div className="truncate text-xs font-medium text-gray-500">{label}</div>
      <Tooltip title={typeof value === 'number' ? rupees(value) : undefined}>
        <div className="truncate text-xl font-bold text-gray-900">{typeof value === 'number' ? shortRupees(value) : value}</div>
      </Tooltip>
      <div className="flex items-center gap-1.5 truncate text-[11px] text-gray-400">
        {trend !== null && trend !== undefined && (
          <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: trend >= 0 ? '#16a34a' : '#dc2626' }}>
            {trend >= 0 ? <RiseOutlined /> : <FallOutlined />}{Math.abs(trend)}%
          </span>
        )}
        <span className="truncate">{note}</span>
      </div>
    </div>
  </div>
);

// The main flow an order moves through, left to right. Cancelled and expired are
// end states off the main path, so they sit apart.
const JOURNEY = ['draft', 'confirmed', 'approved', 'processing', 'partial_dispatch', 'dispatched', 'delivered'];
const COUNT_KEY = { partial_dispatch: 'partialDispatch' };
const EMPTY_FILTERS = {
  paymentStatus: undefined,
  dateFrom: undefined,
  dateTo: undefined,
  expectedDeliveryFrom: undefined,
  expectedDeliveryTo: undefined,
  customer: undefined,
  dealerType: undefined,
  product: undefined,
  category: undefined,
  region: undefined,
  deliveryStatus: undefined,
  salesExecutive: undefined,
  branch: undefined,
  approvalStatus: undefined,
  reservationStatus: undefined,
  orderType: undefined,
  deliveryPriority: undefined,
  cancellationRequestStatus: undefined,
  source: undefined,
  amountMin: undefined,
  amountMax: undefined,
  sortBy: 'createdAt',
  sortOrder: 'desc',
};

const selectOptions = (values) => values.map(value => ({
  value,
  label: value.replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase()),
}));
const compactParams = params => Object.fromEntries(
  Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
);

const SalesOrdersPane = () => {
  const navigate = useNavigate();
  const { hasPermission, user, activeBranchId } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [customerInput, setCustomerInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [stats, setStats] = useState({});
  const [viewOrderId, setViewOrderId] = useState(null);
  const [viewOrderBranch, setViewOrderBranch] = useState(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(false);
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookups, setLookups] = useState({ branches: [], dealerTypes: [], categories: [], regions: [], salesExecutives: [] });
  const [lookupAvailability, setLookupAvailability] = useState({ branches: true, dealerTypes: true, regions: true, salesExecutives: true });
  const [productOptions, setProductOptions] = useState([]);
  const [productLoading, setProductLoading] = useState(false);
  const orderRequestSequence = useRef(0);
  const statsRequestSequence = useRef(0);
  const lookupRequested = useRef(false);
  const productRequestSequence = useRef(0);
  const productSearchTimer = useRef(null);

  const resetPage = useCallback(() => {
    setPagination(current => ({ ...current, current: 1 }));
  }, []);

  const updateFilters = useCallback((changes) => {
    setFilters(current => ({ ...current, ...changes }));
    resetPage();
  }, [resetPage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      resetPage();
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, resetPage]);

  useEffect(() => {
    const committedCustomer = customerInput.trim() || undefined;
    if (filters.customer === committedCustomer) return undefined;
    const timer = setTimeout(() => {
      setFilters(current => ({ ...current, customer: committedCustomer }));
      resetPage();
    }, 350);
    return () => clearTimeout(timer);
  }, [customerInput, filters.customer, resetPage]);

  const loadStats = useCallback(async () => {
    const requestId = ++statsRequestSequence.current;
    try {
      const response = await salesService.getStats(filters.branch ? { branch: filters.branch } : undefined);
      if (requestId === statsRequestSequence.current && response.success) setStats(response.data || {});
    } catch {
      // The order table remains usable if summary cards cannot be loaded.
    }
  }, [filters.branch]);

  const fetchOrders = useCallback(async () => {
    const requestId = ++orderRequestSequence.current;
    setLoading(true);
    try {
      const params = compactParams({
        page: pagination.current || 1,
        limit: pagination.pageSize || 20,
        search,
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
        ...filters,
      });
      const response = await salesService.getOrders(params);
      if (requestId !== orderRequestSequence.current) return;
      if (response.success) {
        const data = Array.isArray(response.data) ? response.data : [];
        setOrders(data);
        setPagination(current => ({
          ...current,
          current: response.pagination?.currentPage || current.current || 1,
          pageSize: response.pagination?.itemsPerPage || current.pageSize || 20,
          total: response.pagination?.totalItems ?? data.length,
        }));
      }
    } catch (error) {
      if (requestId === orderRequestSequence.current) message.error(error.message);
    } finally {
      if (requestId === orderRequestSequence.current) setLoading(false);
    }
  }, [pagination.current, pagination.pageSize, search, statusFilter, filters]);

  useEffect(() => { loadStats(); }, [loadStats, refreshSequence]);
  useEffect(() => { fetchOrders(); }, [fetchOrders, refreshSequence]);
  useEffect(() => () => {
    orderRequestSequence.current += 1;
    statsRequestSequence.current += 1;
    productRequestSequence.current += 1;
    if (productSearchTimer.current) clearTimeout(productSearchTimer.current);
  }, []);

  const loadLookups = useCallback(async () => {
    if (lookupRequested.current) return;
    lookupRequested.current = true;
    setLookupLoading(true);
    const assignedBranches = (user?.assignedBranches || []).filter(item => item && typeof item === 'object' && item.status !== 'inactive');
    const assignedRegions = (user?.assignedRegions || []).filter(item => item && typeof item === 'object');
    const ownExecutive = user?.role === 'sales_executive' && user?._id
      ? [{ _id: user._id, name: user.name, phone: user.phone }]
      : [];
    const canLoadBranches = hasPermission('branch.master');
    const canLoadDealerTypes = hasPermission('dealer.type');
    const canLoadRegions = hasPermission('region.master');
    const canLoadExecutives = hasPermission('dealer.assignment.manage');
    const results = await Promise.allSettled([
      canLoadBranches ? masterService.getBranches({ page: 1, limit: 200, status: 'active' }) : Promise.resolve({ success: true, data: assignedBranches }),
      canLoadDealerTypes ? masterService.getDealerTypes({ page: 1, limit: 200 }) : Promise.resolve({ success: false }),
      productService.getFilterOptions(),
      canLoadRegions ? masterService.getRegions({ page: 1, limit: 200 }) : Promise.resolve({ success: true, data: assignedRegions }),
      canLoadExecutives ? masterService.getSalesExecutives() : Promise.resolve({ success: true, data: ownExecutive }),
    ]);
    const successfulData = index => results[index].status === 'fulfilled' && results[index].value?.success
      ? results[index].value.data
      : undefined;
    const productFilters = successfulData(2) || {};
    const branches = Array.isArray(successfulData(0)) ? successfulData(0) : assignedBranches;
    const dealerTypes = Array.isArray(successfulData(1)) ? successfulData(1) : [];
    const regions = Array.isArray(successfulData(3)) ? successfulData(3) : assignedRegions;
    const salesExecutives = Array.isArray(successfulData(4)) ? successfulData(4) : ownExecutive;
    setLookups({
      branches,
      dealerTypes,
      categories: Array.isArray(productFilters.categories) ? productFilters.categories : [],
      regions,
      salesExecutives,
    });
    setLookupAvailability({
      branches: branches.length > 0 || successfulData(0) !== undefined,
      dealerTypes: dealerTypes.length > 0 || successfulData(1) !== undefined,
      regions: regions.length > 0 || successfulData(3) !== undefined,
      salesExecutives: salesExecutives.length > 0 || successfulData(4) !== undefined,
    });
    setLookupLoading(false);
  }, [hasPermission, user]);

  useEffect(() => {
    if (advancedOpen) loadLookups();
  }, [advancedOpen, loadLookups]);

  const searchProducts = useCallback((value) => {
    if (productSearchTimer.current) clearTimeout(productSearchTimer.current);
    const query = value.trim();
    if (query.length < 2) {
      productRequestSequence.current += 1;
      setProductLoading(false);
      return;
    }
    productSearchTimer.current = setTimeout(async () => {
      const requestId = ++productRequestSequence.current;
      setProductLoading(true);
      try {
        const response = await salesService.searchProducts({ q: query, page: 1, limit: 30, category: filters.category });
        if (requestId === productRequestSequence.current && response.success) {
          setProductOptions(Array.isArray(response.data) ? response.data : []);
        }
      } catch (error) {
        if (requestId === productRequestSequence.current) message.error(error.message);
      } finally {
        if (requestId === productRequestSequence.current) setProductLoading(false);
      }
    }, 350);
  }, [filters.category]);

  const refresh = () => setRefreshSequence(value => value + 1);

  const clearFilters = () => {
    orderRequestSequence.current += 1;
    setSearchInput('');
    setSearch('');
    setCustomerInput('');
    setStatusFilter('all');
    setFilters(EMPTY_FILTERS);
    setProductOptions([]);
    resetPage();
  };

  const handleDelete = async (id) => {
    try {
      const response = await salesService.deleteOrder(id);
      if (response.success) {
        message.success(response.message);
        refresh();
      }
    } catch (error) { message.error(error.message); }
  };

  const activeFilterCount = useMemo(() => {
    const nonDefaults = Object.entries(filters).filter(([key, value]) => (
      value !== undefined && value !== '' && !((key === 'sortBy' && value === 'createdAt') || (key === 'sortOrder' && value === 'desc'))
    )).length;
    return nonDefaults + (searchInput ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);
  }, [filters, searchInput, statusFilter]);

  const openOrder = (record) => {
    setViewOrderId(record._id);
    setViewOrderBranch(record.branch?._id || record.branch || null);
  };
  const pickStatus = (key) => { setStatusFilter(current => (current === key ? 'all' : key)); resetPage(); };
  const statusCount = (key) => stats[COUNT_KEY[key] || key] || 0;
  const journeyTotal = JOURNEY.reduce((sum, key) => sum + statusCount(key), 0);
  const weekTrend = (stats.weekTrend || []).map(day => ({ ...day, label: dayjs(day.date).format('ddd') }));
  const weekTotal = weekTrend.reduce((sum, day) => sum + day.total, 0);
  const topDealers = stats.topDealers || [];
  const topDealerMax = Math.max(1, ...topDealers.map(row => row.total));

  const columns = [
    {
      title: 'Order', dataIndex: 'orderNumber', width: 150,
      render: (value, record) => (
        <div>
          <div className="text-xs font-mono font-bold" style={{ color: NAVY }}>{value}</div>
          <div className="text-[11px] text-gray-400 flex items-center gap-1">
            <CalendarOutlined /> {record.orderDate ? dayjs(record.orderDate).format('DD MMM YYYY') : '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Dealer / Customer', key: 'dealer', width: 220,
      render: (_, record) => {
        const name = record.dealerName || record.customerName || '—';
        return (
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600" style={{ width: 30, height: 30 }}>
              {String(name).trim().charAt(0).toUpperCase() || '?'}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-gray-800 truncate max-w-[170px]" title={name}>{name}</div>
              <div className="text-[11px] text-gray-400 truncate">{record.dealerCode || record.customerPhone || ''}</div>
            </div>
          </div>
        );
      },
    },
    { title: 'Items', key: 'items', width: 70, align: 'center', render: (_, record) => <span className="inline-flex min-w-[26px] justify-center rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{record.items?.length || 0}</span> },
    { title: 'Amount', dataIndex: 'grandTotal', width: 130, align: 'right', render: value => <span className="text-sm font-bold" style={{ color: NAVY }}>{rupees(value)}</span> },
    { title: 'Status', dataIndex: 'status', width: 140, render: status => <Pill meta={STATUS_META[status]} fallback={status?.replace(/_/g, ' ')} /> },
    { title: 'Payment', dataIndex: 'paymentStatus', width: 110, render: status => <Pill meta={PAYMENT_META[status]} fallback={status} /> },
    {
      title: '', width: 90, fixed: 'right', align: 'right',
      render: (_, record) => (
        <Space size="small" onClick={event => event.stopPropagation()}>
          <Tooltip title="View order"><Button type="text" size="small" icon={<EyeOutlined />} style={{ color: NAVY }} onClick={() => openOrder(record)} /></Tooltip>
          {record.status === 'draft' && String(record.branch?._id || record.branch || '') === String(activeBranchId || '') && (
            <Tooltip title="Delete draft"><Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record._id)} /></Tooltip>
          )}
        </Space>
      ),
    },
  ];

  const dateRangeValue = (from, to) => (from || to ? [from ? dayjs(from) : null, to ? dayjs(to) : null] : null);
  const rangeChange = (fromKey, toKey) => (_, dateStrings) => updateFilters({
    [fromKey]: dateStrings?.[0] || undefined,
    [toKey]: dateStrings?.[1] || undefined,
  });

  const advancedFilters = (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 pt-1">
      <Input placeholder="Dealer / customer name or code" value={customerInput} onChange={event => setCustomerInput(event.target.value)} allowClear />
      <Select placeholder="Dealer type" value={filters.dealerType} onChange={value => updateFilters({ dealerType: value })} allowClear showSearch optionFilterProp="label" loading={lookupLoading} disabled={!lookupLoading && !lookupAvailability.dealerTypes} notFoundContent={lookupAvailability.dealerTypes ? undefined : 'Unavailable for your role'} options={lookups.dealerTypes.map(item => ({ value: item._id, label: item.pricingTier ? `${item.name} · ${item.pricingTier}` : item.name }))} />
      <Select placeholder="Product (type 2+ characters)" value={filters.product} onChange={value => updateFilters({ product: value })} onSearch={searchProducts} allowClear showSearch filterOption={false} loading={productLoading} notFoundContent={productLoading ? 'Searching…' : 'Type at least 2 characters'} options={productOptions.map(item => ({ value: item._id, label: `${item.itemName} (${item.productCode || 'No code'})` }))} />
      <Select placeholder="Product category" value={filters.category} onChange={value => { setProductOptions([]); updateFilters({ category: value, product: undefined }); }} allowClear showSearch optionFilterProp="label" loading={lookupLoading} options={lookups.categories.map(item => ({ value: item._id, label: item.name }))} />
      <Select placeholder="Region" value={filters.region} onChange={value => updateFilters({ region: value })} allowClear showSearch optionFilterProp="label" loading={lookupLoading} disabled={!lookupLoading && !lookupAvailability.regions} notFoundContent={lookupAvailability.regions ? undefined : 'Unavailable for your role'} options={lookups.regions.map(item => ({ value: item._id, label: item.name }))} />
      <Select placeholder="Delivery status" value={filters.deliveryStatus} onChange={value => updateFilters({ deliveryStatus: value })} allowClear options={selectOptions(['assigned', 'in_transit', 'reached', 'delivered', 'partially_delivered', 'failed', 'rescheduled', 'returned'])} />
      <Select placeholder="Market executive" value={filters.salesExecutive} onChange={value => updateFilters({ salesExecutive: value })} allowClear showSearch optionFilterProp="label" loading={lookupLoading} disabled={!lookupLoading && !lookupAvailability.salesExecutives} notFoundContent={lookupAvailability.salesExecutives ? undefined : 'Unavailable for your role'} options={lookups.salesExecutives.map(item => ({ value: item._id, label: item.phone ? `${item.name} · ${item.phone}` : item.name }))} />
      <Select placeholder="Branch" value={filters.branch} onChange={value => updateFilters({ branch: value })} allowClear showSearch optionFilterProp="label" loading={lookupLoading} disabled={!lookupLoading && !lookupAvailability.branches} notFoundContent={lookupAvailability.branches ? undefined : 'No assigned branches available'} options={lookups.branches.map(item => ({ value: item._id, label: `${item.branchCode || 'Branch'} — ${item.name}` }))} />
      <Select placeholder="Approval status" value={filters.approvalStatus} onChange={value => updateFilters({ approvalStatus: value })} allowClear options={selectOptions(['not_required', 'pending', 'approved', 'rejected'])} />
      <Select placeholder="Reservation status" value={filters.reservationStatus} onChange={value => updateFilters({ reservationStatus: value })} allowClear options={selectOptions(['none', 'reserving', 'reserved', 'partial', 'released', 'consumed'])} />
      <Select placeholder="Order type" value={filters.orderType} onChange={value => updateFilters({ orderType: value })} allowClear options={selectOptions(['dealer', 'wholesaler', 'retail', 'distributor', 'builder', 'online', 'project'])} />
      <Select placeholder="Delivery priority" value={filters.deliveryPriority} onChange={value => updateFilters({ deliveryPriority: value })} allowClear options={selectOptions(['normal', 'urgent', 'vip'])} />
      <Select placeholder="Cancellation request" value={filters.cancellationRequestStatus} onChange={value => updateFilters({ cancellationRequestStatus: value })} allowClear options={selectOptions(['none', 'pending', 'approved', 'rejected'])} />
      <Select placeholder="Source" value={filters.source} onChange={value => updateFilters({ source: value })} allowClear options={[{ value: 'quotation', label: 'Quotation conversion' }, { value: 'legacy_direct', label: 'Legacy direct' }]} />
      <RangePicker className="w-full" placeholder={['Expected delivery from', 'Expected delivery to']} value={dateRangeValue(filters.expectedDeliveryFrom, filters.expectedDeliveryTo)} onChange={rangeChange('expectedDeliveryFrom', 'expectedDeliveryTo')} />
      <InputNumber className="w-full" min={0} prefix="₹" placeholder="Minimum amount" value={filters.amountMin} onChange={value => updateFilters({ amountMin: value ?? undefined })} />
      <InputNumber className="w-full" min={0} prefix="₹" placeholder="Maximum amount" value={filters.amountMax} onChange={value => updateFilters({ amountMax: value ?? undefined })} />
      <Select placeholder="Sort by" value={filters.sortBy} onChange={value => updateFilters({ sortBy: value })} options={[
        { value: 'createdAt', label: 'Created date' }, { value: 'updatedAt', label: 'Updated date' },
        { value: 'orderDate', label: 'Order date' }, { value: 'expectedDeliveryDate', label: 'Expected delivery' },
        { value: 'orderNumber', label: 'Order number' }, { value: 'grandTotal', label: 'Amount' },
      ]} />
      <Select placeholder="Sort order" value={filters.sortOrder} onChange={value => updateFilters({ sortOrder: value })} options={[{ value: 'desc', label: 'Descending' }, { value: 'asc', label: 'Ascending' }]} />
    </div>
  );

  return (
    <div>
      {/* Key numbers: one clean white strip. */}
      <div className="mb-2 grid grid-cols-2 divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm lg:grid-cols-5 lg:divide-x">
        <StripStat icon={<ShoppingCartOutlined />} label="Total Orders" value={INR.format(stats.total || 0)} color="#475569" note="All statuses" />
        <StripStat icon={<ThunderboltOutlined />} label="Today's Sales" value={stats.todaySales || 0} color={BRAND} note={`${INR.format(stats.todayCount || 0)} order${stats.todayCount === 1 ? '' : 's'} today`} />
        <StripStat icon={<RiseOutlined />} label="This Month" value={stats.monthSales || 0} color="#2563eb" trend={stats.monthGrowth} note={stats.monthGrowth === null || stats.monthGrowth === undefined ? `${INR.format(stats.monthCount || 0)} orders` : `vs ${shortRupees(stats.previousMonthSales)} last month`} />
        <StripStat icon={<CalendarOutlined />} label="Avg Order Value" value={stats.averageOrderValue || 0} color="#0891b2" note={`${INR.format(stats.monthCount || 0)} orders this month`} />
        <StripStat
          icon={<WalletOutlined />}
          label="Payment Due"
          value={stats.paymentDue || 0}
          color={stats.paymentOverdue > 0 ? '#dc2626' : '#16a34a'}
          note={stats.paymentOverdue > 0 ? `${shortRupees(stats.paymentOverdue)} overdue` : `${INR.format(stats.paymentDueCount || 0)} orders pending`}
          onClick={() => updateFilters({ paymentStatus: stats.paymentOverdue > 0 ? 'overdue' : 'pending' })}
        />
      </div>
      <div className="mb-4">
        <button
          type="button"
          onClick={() => setShowCharts(value => !value)}
          className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-[#FF5F03] hover:underline"
        >
          {showCharts ? 'Hide charts ▲' : 'Last 7 days & top dealers ▼'}
        </button>
      </div>

      {/* Last 7 days and top dealers, shown on demand. */}
      {showCharts && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
        <div className="lg:col-span-2 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="text-sm font-bold" style={{ color: NAVY }}>Last 7 days</div>
              <div className="text-[11px] text-gray-400">Confirmed orders onwards, by order date</div>
            </div>
            <div className="text-right">
              <div className="text-lg font-extrabold" style={{ color: BRAND }}>{shortRupees(weekTotal)}</div>
              <div className="text-[11px] text-gray-400">7-day total</div>
            </div>
          </div>
          <div className="relative">
            <ResponsiveContainer width="100%" height={170}>
              <BarChart data={weekTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={shortRupees} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
                <ChartTooltip cursor={{ fill: '#fff7f0' }} formatter={(value, _, item) => [`${rupees(value)} · ${item?.payload?.count || 0} orders`, 'Sales']} labelFormatter={(_, payload) => (payload?.[0]?.payload?.date ? dayjs(payload[0].payload.date).format('DD MMM YYYY') : '')} />
                <Bar dataKey="total" fill={BRAND} radius={[6, 6, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
            {!weekTotal && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="text-xs text-gray-400 bg-white px-3 py-1 rounded-full border border-gray-100">No sales in the last 7 days</span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <span className="grid place-items-center rounded-lg bg-amber-50 text-amber-500" style={{ width: 28, height: 28 }}><TrophyOutlined /></span>
            <div>
              <div className="text-sm font-bold" style={{ color: NAVY }}>Top dealers</div>
              <div className="text-[11px] text-gray-400">This month, by order value</div>
            </div>
          </div>
          {topDealers.length ? (
            <div className="space-y-2.5">
              {topDealers.map((row, index) => (
                <div key={`${row.name}-${index}`}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="flex shrink-0 items-center justify-center rounded-full text-[10px] font-bold" style={{ width: 18, height: 18, background: index === 0 ? '#f59e0b' : '#f1f5f9', color: index === 0 ? '#fff' : '#475569' }}>{index + 1}</span>
                      <span className="truncate font-semibold text-gray-700" title={row.name}>{row.name}</span>
                    </span>
                    <span className="shrink-0 font-bold" style={{ color: NAVY }}>{shortRupees(row.total)}</span>
                  </div>
                  <div className="mt-1 ml-[26px] h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(4, (row.total / topDealerMax) * 100)}%`, background: `linear-gradient(90deg, ${BRAND}, #fbbf24)` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No orders this month yet" />
          )}
        </div>
      </div>
      )}

      {/* Quotations the customer accepted, shown right on the page (no tab to find). */}
      {(hasPermission('quotation.management') || hasPermission('finance.management')) && (
        <div className="mb-4 overflow-hidden rounded-xl border border-green-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-green-100 bg-green-50 px-4 py-2.5">
            <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
            <span className="text-sm font-semibold text-gray-900">Accepted Quotations</span>
            <span className="text-xs text-gray-500">Customer ne accept kiya · Sales Order banana baaki</span>
          </div>
          <div className="p-3">
            <SentQuotationsList allowConvert />
          </div>
        </div>
      )}

      {/* Orders: status chips, filters and table in one card. */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <div className="text-base font-semibold text-gray-900">
            {statusFilter === 'all' ? 'All orders' : `${STATUS_META[statusFilter]?.label || statusFilter} orders`}
            <span className="ml-2 text-xs font-normal text-gray-400">{INR.format(pagination.total || 0)} found · click a row to open</span>
          </div>
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>Refresh</Button>
            <ModuleRecycleBin module="sales_order" title="Deleted Sales Orders" onRestore={refresh} />
          </Space>
        </div>

        {/* Status filter chips, in order-flow sequence. */}
        <div className="flex flex-wrap gap-2 px-4 pt-3">
          {['all', ...JOURNEY, 'cancelled', 'expired'].map(key => {
            const meta = key === 'all' ? { label: 'All', color: NAVY } : STATUS_META[key];
            const count = key === 'all' ? stats.total || 0 : statusCount(key);
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => pickStatus(key)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition"
                style={active
                  ? { background: NAVY, color: '#fff', borderColor: NAVY }
                  : { background: '#fff', color: '#374151', borderColor: '#e5e7eb' }}
              >
                {key !== 'all' && <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: active ? '#fff' : meta.color }} />}
                {meta.label}
                <span className={`rounded-full px-1.5 text-[11px] font-semibold ${active ? 'bg-white/20' : 'bg-gray-100 text-gray-500'}`}>{INR.format(count)}</span>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-3" style={{ borderBottom: '1px solid #f1f5f9' }}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.5fr)_minmax(150px,0.7fr)_minmax(260px,1fr)_auto] gap-3">
          <Input placeholder="Search order #, dealer..." prefix={<SearchOutlined className="text-gray-400" />} value={searchInput} onChange={event => setSearchInput(event.target.value)} allowClear />
          <Select placeholder="Payment status" options={selectOptions(Object.keys(PAYMENT_COLORS))} value={filters.paymentStatus} onChange={value => updateFilters({ paymentStatus: value })} allowClear />
          <RangePicker className="w-full" placeholder={['Order date from', 'Order date to']} value={dateRangeValue(filters.dateFrom, filters.dateTo)} onChange={rangeChange('dateFrom', 'dateTo')} />
          <Space wrap>
            <Button icon={<FilterOutlined />} onClick={() => setAdvancedOpen(open => !open)}>Advanced{activeFilterCount ? ` (${activeFilterCount})` : ''}</Button>
            <Button onClick={clearFilters} disabled={!activeFilterCount}>Clear Filters</Button>
          </Space>
        </div>
        {advancedOpen && <div className="mt-3 rounded-lg bg-gray-50 p-3">{advancedFilters}</div>}
        </div>
        <Table
          columns={columns}
          dataSource={orders}
          rowKey="_id"
          loading={loading}
          size="middle"
          scroll={{ x: 1000 }}
          onRow={record => ({ onClick: () => openOrder(record), style: { cursor: 'pointer' } })}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No orders match these filters" /> }}
          pagination={{
            current: pagination.current || 1,
            pageSize: pagination.pageSize || 20,
            total: pagination.total || 0,
            showSizeChanger: true,
            showTotal: (total, range) => range?.length ? `${range[0]}–${range[1]} of ${total} orders` : `${total} orders`,
          }}
          onChange={next => setPagination(current => ({
            ...current,
            current: next?.current || 1,
            pageSize: next?.pageSize || current.pageSize || 20,
          }))}
        />
      </div>

      {viewOrderId && <SalesOrderView
        orderId={viewOrderId}
        branchId={viewOrderBranch}
        readOnlyBranch={Boolean(viewOrderBranch && activeBranchId && String(viewOrderBranch) !== String(activeBranchId))}
        onClose={() => {
          setViewOrderId(null);
          setViewOrderBranch(null);
        }}
        onStatusChange={refresh}
      />}
    </div>
  );
};

const SalesOrderDashboard = () => {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const canQuote = hasPermission('quotation.management');
  return (
    <div>
      {/* Plain white header: dark title, orange icon accent, normal buttons. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-50 text-xl text-[#FF5F03]"><ShoppingCartOutlined /></span>
          <div>
            <h1 className="m-0 text-xl font-bold text-gray-900">Sales Orders</h1>
            <p className="m-0 mt-0.5 text-sm text-gray-500">Every sales order is converted from an accepted quotation.</p>
          </div>
        </div>
        {canQuote && (
          <Button type="primary" icon={<PlusOutlined />} style={{ background: BRAND, borderColor: BRAND }} onClick={() => navigate('/sales-purchase/quotation-manager')}>
            New Quotation
          </Button>
        )}
      </div>
      <SalesOrdersPane />
    </div>
  );
};

export default SalesOrderDashboard;
