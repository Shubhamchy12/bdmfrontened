import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Input,
  Modal,
  Row,
  Segmented,
  Skeleton,
  Space,
  Table,
  Tag,
  TreeSelect,
  message,
} from 'antd';
import dayjs from 'dayjs';
import {
  BankOutlined,
  BarChartOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  DollarOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
  HistoryOutlined,
  ReloadOutlined,
  RightOutlined,
  RiseOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  SolutionOutlined,
  TeamOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../../context/AuthContext.jsx';
import reportService from '../../services/reportService.js';
import financeService from '../../services/financeService.js';
import CompanyComparison from './CompanyComparison.jsx';

// Dashboard palette. Navy and orange are the two primaries; red (URGENT) is
// reserved strictly for overdue, failed and urgent alerts so it keeps its
// meaning. Anything that is merely negative-but-normal (returns, damaged units,
// ageing stock, pending paperwork) uses CAUTION or NEUTRAL instead.
const BRAND = '#FF5F03';   // orange
const NAVY = '#0F2B5B';    // navy — primary
const NAVY_SOFT = '#2F54EB';
const URGENT = '#CF1322';  // red — overdue / failed / urgent only
const CAUTION = '#D46B08'; // amber-brown — needs attention, not an alarm
const WARN = '#FA8C16';
const POSITIVE = '#389E0D';
const NEUTRAL = '#8C8C8C';
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const NUMBER = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

const formatCurrency = (value) => `₹${INR.format(Number(value) || 0)}`;
const formatNumber = (value) => NUMBER.format(Number(value) || 0);
const titleCase = (value = '') => value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

// Attendance comes back as a status/count breakdown (Present, Absent, Late, Leave,
// Half Day, …). Returning null when the whole array is null keeps the card showing
// "Unavailable" for a user without attendance permission, rather than a false zero.
const attendanceCount = (rows, status) => {
  if (!Array.isArray(rows)) return null;
  return rows.find((row) => row._id === status)?.count ?? 0;
};

// Compact label/value block used inside each dashboard panel.
const Stat = ({ label, value, currency = false, suffix, color = NAVY, note, onClick }) => (
  <div
    className={`rounded-md px-2 py-1 min-w-0 ${onClick ? 'cursor-pointer hover:bg-gray-50' : ''}`}
    style={{ background: '#F8FAFC', borderLeft: `3px solid ${color}` }}
    onClick={onClick}
  >
    <div className="text-[10px] text-gray-500 leading-tight truncate">{label}</div>
    <div className="text-[13px] font-semibold leading-snug truncate" style={{ color }}>
      {value === null || value === undefined
        ? <span className="text-xs font-normal text-gray-400">Unavailable</span>
        : <>{currency ? formatCurrency(value) : formatNumber(value)}{suffix ? <span className="text-xs font-normal text-gray-400"> {suffix}</span> : null}</>}
    </div>
    {note && <div className="text-[10px] text-gray-400 leading-tight truncate">{note}</div>}
  </div>
);

const StatGrid = ({ children, cols = 'grid-cols-2 sm:grid-cols-4' }) => (
  <div className={`grid ${cols} gap-1.5`}>{children}</div>
);

const SubTitle = ({ children }) => <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 mt-2 mb-1">{children}</div>;

// Top-N list with a proportional bar; replaces the wide three-column tables.
const RankList = ({ title, rows = [], valueField = 'total', limit = 3 }) => {
  const list = (rows || []).slice(0, limit);
  if (list.length === 0) return null;
  const max = Math.max(...list.map((row) => Number(row[valueField]) || 0), 1);
  return (
    <div>
      <SubTitle>{title}</SubTitle>
      {list.length === 0 ? (
        <div className="text-xs text-gray-400 py-2">No data for this period</div>
      ) : list.map((row) => {
        const amount = Number(row[valueField]) || 0;
        return (
          <div key={String(row._id)} className="mb-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-gray-700 truncate pr-2">
                {row.name || titleCase(String(row._id || 'Unknown'))}
                {row.count !== undefined ? <span className="text-gray-400"> · {formatNumber(row.count)}</span> : null}
              </span>
              <span className="font-semibold text-gray-800">{formatCurrency(amount)}</span>
            </div>
            <div className="h-1 rounded-full bg-gray-100 mt-0.5">
              <div className="h-1 rounded-full" style={{ width: `${Math.max((amount / max) * 100, 2)}%`, background: NAVY_SOFT }} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

// Stacked bar for ageing buckets (bills or stock).
const AgeingBar = ({ buckets, currency = false }) => {
  const total = buckets.reduce((sum, bucket) => sum + (Number(bucket.value) || 0), 0);
  return (
    <div>
      <div className="flex h-1.5 rounded-full overflow-hidden bg-gray-100">
        {total > 0 && buckets.map((bucket) => (
          <div key={bucket.label} style={{ width: `${((Number(bucket.value) || 0) / total) * 100}%`, background: bucket.color }} />
        ))}
      </div>
      <div className="grid grid-cols-4 gap-1 mt-1">
        {buckets.map((bucket) => (
          <div key={bucket.label} className="text-[10px] leading-tight min-w-0">
            <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: bucket.color }} />
            <span className="text-gray-500">{bucket.label}</span>
            <div className="font-semibold text-gray-800 text-[11px] truncate">
              {bucket.value === null || bucket.value === undefined ? '—' : currency ? formatCurrency(bucket.value) : formatNumber(bucket.value)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const SectionWarnings = ({ warnings = [] }) => warnings.map((warning) => (
  <Alert key={warning} type="warning" showIcon message={warning} className="mt-2 py-1 text-xs" />
));

// Small summary card for one business area. Clicking it opens a popup with the
// full detail, so the dashboard itself stays on one screen.
// Position in the Business sections grid. Sales, Purchase, Collections and Amount
// come first; every other section keeps its order after them.
const PANEL_ORDER = { Sales: 1, Purchase: 2, Collections: 3, Amount: 4 };

const Panel = ({ title, icon, accent = NAVY, action, children, warnings, summary }) => {
  const [open, setOpen] = useState(false);
  const header = (
    <span className="flex items-center gap-2 text-[13px] font-semibold text-gray-700 min-w-0">
      <span className="flex shrink-0 items-center justify-center rounded-md text-white" style={{ width: 22, height: 22, background: accent, fontSize: 12 }}>{icon}</span>
      <span className="truncate">{title}</span>
    </span>
  );
  return (
    <>
      <Card
        size="small"
        hoverable
        onClick={() => setOpen(true)}
        className="dashboard-compact h-full cursor-pointer"
        style={{ order: PANEL_ORDER[title] || 10, borderRadius: 14, border: '1px solid #eef0f4', borderTop: `3px solid ${accent}`, boxShadow: '0 2px 8px rgba(15, 43, 91, 0.06)' }}
        styles={{ header: { borderBottom: '1px solid #f0f2f5', minHeight: 36, padding: '0 10px' }, body: { padding: 10 } }}
        title={header}
        extra={<span className="text-[11px] font-medium" style={{ color: accent }}>Details <RightOutlined style={{ fontSize: 9 }} /></span>}
      >
        <div className="grid grid-cols-2 gap-1.5">{summary}</div>
        {warnings?.length > 0 && (
          <div className="mt-1.5 text-[10px] text-amber-600 truncate">
            <ExclamationCircleOutlined /> {warnings.length} note{warnings.length > 1 ? 's' : ''} inside
          </div>
        )}
      </Card>
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        width={1040}
        centered
        destroyOnHidden
        title={<div className="flex flex-wrap items-center justify-between gap-3 pr-8">{header}{action}</div>}
        styles={{ body: { maxHeight: 'calc(100vh - 150px)', overflowY: 'auto' } }}
      >
        {children}
        <SectionWarnings warnings={warnings} />
      </Modal>
    </>
  );
};

const UnavailablePanel = ({ title, icon, section }) => (
  <Panel
    title={title}
    icon={icon}
    accent={NEUTRAL}
    warnings={section?.warnings}
    summary={[<div key="u" className="col-span-2 text-[11px] text-gray-400 py-2">Not available for this branch</div>]}
  >
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Branch-safe data is not available for this section." />
  </Panel>
);
// Denser, more prominent tile for the top business-summary strip. Clickable when
// the user has permission to open the underlying list.
const SummaryTile = ({ label, value, currency = false, accent, icon, note, onClick }) => (
  <Col xs={12} sm={8} lg={8} xl={4}>
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (event) => { if (event.key === 'Enter') onClick(); } : undefined}
      className={`kpi-tile relative h-full overflow-hidden rounded-2xl bg-white ${onClick ? 'kpi-tile--link' : ''}`}
      style={{ '--kpi-accent': accent }}
    >
      <div className="relative z-10 flex items-start justify-between gap-2 px-3 pt-2.5 pb-2.5">
        <div className="min-w-0">
          <div className="text-xs font-medium text-gray-500 truncate">{label}</div>
          <div className="mt-0.5 text-lg font-bold leading-tight truncate" style={{ color: accent }}>
            {value === null || value === undefined
              ? <span className="text-sm font-normal text-gray-400">Unavailable</span>
              : currency ? formatCurrency(value) : formatNumber(value)}
          </div>
          {note && <div className="text-[10px] text-gray-400 truncate">{note}</div>}
        </div>
        {icon && (
          <span
            className="flex shrink-0 items-center justify-center rounded-full text-white"
            style={{ width: 32, height: 32, background: accent, fontSize: 14, boxShadow: `0 6px 14px ${accent}40` }}
          >
            {icon}
          </span>
        )}
      </div>
    </div>
  </Col>
);
// Sales executive tile: the main number on top and a second "pending" line in the
// same box, below a divider. Same look as SummaryTile.
const SeTile = ({ label, value, currency = false, accent, icon, note, subLabel, subValue, subCurrency = false, subNote, onClick }) => (
  <Col xs={24} sm={12} xl={6}>
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (event) => { if (event.key === 'Enter') onClick(); } : undefined}
      className={`kpi-tile relative overflow-hidden rounded-2xl bg-white ${onClick ? 'kpi-tile--link' : ''}`}
      style={{ '--kpi-accent': accent }}
    >
      <div className="relative z-10 px-3 pt-2.5 pb-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-gray-500 truncate">{label}</div>
            <div className="mt-0.5 text-lg font-bold leading-tight truncate" style={{ color: accent }}>
              {value === null || value === undefined
                ? <span className="text-sm font-normal text-gray-400">Unavailable</span>
                : currency ? formatCurrency(value) : formatNumber(value)}
            </div>
            {note && <div className="text-[10px] text-gray-400 truncate">{note}</div>}
          </div>
          {icon && (
            <span
              className="flex shrink-0 items-center justify-center rounded-full text-white"
              style={{ width: 32, height: 32, background: accent, fontSize: 14, boxShadow: `0 6px 14px ${accent}40` }}
            >
              {icon}
            </span>
          )}
        </div>
      </div>
    </div>
    {/* The pending figure is its own box, directly under the main box. */}
    {subLabel && (
      <div
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={onClick ? (event) => { if (event.key === 'Enter') onClick(); } : undefined}
        className={`kpi-tile relative mt-2.5 overflow-hidden rounded-2xl bg-white ${onClick ? 'kpi-tile--link' : ''}`}
        style={{ '--kpi-accent': CAUTION }}
      >
        <div className="relative z-10 flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-gray-500 truncate">{subLabel}</div>
            {subNote && <div className="text-[10px] text-gray-400 truncate">{subNote}</div>}
          </div>
          <div className="shrink-0 text-lg font-bold" style={{ color: CAUTION }}>
            {subValue === null || subValue === undefined ? '—' : subCurrency ? formatCurrency(subValue) : formatNumber(subValue)}
          </div>
        </div>
      </div>
    )}
  </Col>
);
// Sales executive dashboard: every customer this executive has quoted (or is assigned in
// Customer Master), with quotation count, accepted value, received and balance.
const QUOTE_STATUS_COLOR = { accepted: 'green', converted: 'green', sent: 'blue', approved: 'cyan', draft: 'default', pending_approval: 'orange', expired: 'red', cancelled: 'red' };
const SeCustomers = ({ onOpen }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  useEffect(() => {
    setLoading(true);
    reportService.getSeCustomers()
      .then((res) => setRows(Array.isArray(res?.data) ? res.data : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);
  const term = search.trim().toLowerCase();
  const shown = term
    ? rows.filter((r) => [r.name, r.mobile, r.customerCode, r.city, r.address].some((v) => String(v || '').toLowerCase().includes(term)))
    : rows;
  const totals = rows.reduce((t, r) => ({ accepted: t.accepted + r.acceptedValue, received: t.received + r.received, balance: t.balance + r.balance }), { accepted: 0, received: 0, balance: 0 });
  const columns = [
    {
      title: 'Customer', key: 'name', render: (_, r) => (
        <div className="min-w-0">
          <div className="text-sm font-medium text-gray-800 truncate">{r.name || '—'}{r.mobile ? <span className="text-gray-500"> ({r.mobile})</span> : null}</div>
          <div className="text-[11px] text-gray-400 truncate">{[r.customerCode, r.city || r.address, titleCase(r.customerType || '')].filter(Boolean).join(' · ') || '—'}</div>
        </div>
      ),
    },
    { title: 'Quotations', dataIndex: 'quotations', width: 100, align: 'center', render: (v, r) => <span>{v}{r.pending ? <span className="text-[11px] text-orange-600"> ({r.pending} pending)</span> : null}</span> },
    { title: 'Accepted', dataIndex: 'acceptedValue', width: 110, align: 'right', render: (v) => formatCurrency(v) },
    { title: 'Received', dataIndex: 'received', width: 110, align: 'right', render: (v) => <span className="text-green-600">{formatCurrency(v)}</span> },
    { title: 'Balance', dataIndex: 'balance', width: 110, align: 'right', render: (v) => <span className={v > 0 ? 'font-semibold text-red-600' : 'text-gray-500'}>{formatCurrency(v)}</span> },
    {
      title: 'Last quotation', key: 'last', width: 190, render: (_, r) => (r.lastQuotation ? (
        <div className="text-xs">
          <div className="font-mono text-blue-600">{r.lastQuotation}</div>
          <div className="text-gray-400">{dayjs(r.lastQuotationDate).format('DD MMM YYYY')} <Tag color={QUOTE_STATUS_COLOR[r.lastStatus] || 'default'} className="ml-1 mr-0 text-[10px]">{titleCase(r.lastStatus)}</Tag></div>
        </div>
      ) : <span className="text-xs text-gray-400">No quotation yet</span>),
    },
  ];
  return (
    <Card
      size="small"
      className="dashboard-panel mb-3"
      title={<span className="font-semibold text-gray-700">My customers <span className="ml-1 text-xs font-normal text-gray-400">{rows.length} customers · Balance {formatCurrency(totals.balance)}</span></span>}
      extra={(
        <Space size={6}>
          <Input allowClear size="small" placeholder="Name, mobile, code, city" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 200 }} />
          {onOpen && <Button size="small" onClick={onOpen}>Customer Master</Button>}
        </Space>
      )}
    >
      <Table
        rowKey={(r) => r.mobile || r.customerId || r.name}
        size="small" loading={loading} dataSource={shown} columns={columns} scroll={{ x: 820 }}
        pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No customers yet. Customers appear here once you create a quotation." /> }}
        summary={() => (rows.length ? (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0}><span className="font-semibold">Total</span></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="center">{rows.reduce((s, r) => s + r.quotations, 0)}</Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">{formatCurrency(totals.accepted)}</Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right"><span className="text-green-600">{formatCurrency(totals.received)}</span></Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right"><span className="font-semibold text-red-600">{formatCurrency(totals.balance)}</span></Table.Summary.Cell>
            <Table.Summary.Cell index={5} />
          </Table.Summary.Row>
        ) : null)}
      />
    </Card>
  );
};
// Purchase and Amount boxes, added later. They are switched on once for users who
// already saved a field choice, so the new boxes appear without a Reset.
const NEW_DASHBOARD_FIELDS = [
  'purchase.today', 'purchase.month', 'purchase.pendingPo', 'purchase.supplierDue',
  'amount.bank1', 'amount.bank2', 'amount.cash', 'amount.total',
];
const NEW_FIELDS_FLAG = 'purchase-amount-v1';
// One colour per bank account in the Amount box.
const BANK_COLORS = ['#1d4ed8', '#722ed1', '#0891b2', '#c026d3', '#0f766e'];
// Fields shown on first visit (and after Reset). Users change this with the field picker.
const DEFAULT_DASHBOARD_FIELDS = [
  'sales.today', 'sales.month', 'sales.pending',
  'collections.today', 'collections.outstanding', 'collections.overdue',
  'approvals.pending', 'approvals.latest',
  'inventory.value', 'inventory.low', 'inventory.out',
  'warehouse.ready', 'warehouse.delivered',
  'crm.followups', 'crm.overdue',
  ...NEW_DASHBOARD_FIELDS,
];

const OwnerDashboard = () => {
  const navigate = useNavigate();
  const { user, activeBranch, activeCompanyId, activeCompanyIds, isMultiBranch, viewBranchIds, hasPermission, hasAnyPermission } = useAuth();
  const [data, setData] = useState(null);
  const [scope, setScope] = useState('branch');
  // Profitability is the one section with its own date window (the rest report
  // fixed periods named in the card itself).
  const [profitPeriod, setProfitPeriod] = useState('month');
  const [profitRange, setProfitRange] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(null);
  const fieldStorageKey = `bdm.dashboard.fields.${user?._id || user?.id || 'default'}`;
  const [selectedFields, setSelectedFields] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(fieldStorageKey));
      if (!Array.isArray(saved)) return DEFAULT_DASHBOARD_FIELDS;
      const seenNew = window.localStorage.getItem(`${fieldStorageKey}.${NEW_FIELDS_FLAG}`);
      return seenNew ? saved : [...new Set([...saved, ...NEW_DASHBOARD_FIELDS])];
    } catch {
      return DEFAULT_DASHBOARD_FIELDS;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(fieldStorageKey, JSON.stringify(selectedFields));
      window.localStorage.setItem(`${fieldStorageKey}.${NEW_FIELDS_FLAG}`, '1');
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts for this visit only.
    }
  }, [fieldStorageKey, selectedFields]);
  const isGlobalRole = ['owner', 'super_admin'].includes(user?.role);

  // A half-picked custom range sends nothing, so the server keeps its default
  // (current month) instead of rejecting an incomplete request.
  const profitParams = useMemo(() => {
    if (profitPeriod !== 'custom') return { profitPeriod };
    if (!profitRange?.[0] || !profitRange?.[1]) return {};
    return {
      profitPeriod: 'custom',
      profitFrom: profitRange[0].format('YYYY-MM-DD'),
      profitTo: profitRange[1].format('YYYY-MM-DD'),
    };
  }, [profitPeriod, profitRange]);

  // The company comes from the header. It narrows the all-branches view; in the
  // single-branch view the header's branch already decides the data.
  // Several branches picked in the header: the server already scopes every
  // request to them, so the branch / all-branches toggle is not used.
  const companyId = isGlobalRole && scope === 'all' && !isMultiBranch ? activeCompanyId : '';

  // Bank balances + cash in hand for the Amount box (finance users only).
  const canSeeBalances = hasPermission('finance.management');
  const [balances, setBalances] = useState(null);
  const loadBalances = useCallback(async () => {
    if (!canSeeBalances) { setBalances(null); return; }
    try {
      const response = await financeService.getBalanceSummary();
      setBalances(response?.data || null);
    } catch {
      setBalances(null);
    }
  }, [canSeeBalances]);
  useEffect(() => { loadBalances(); }, [loadBalances]);

  const load = useCallback(async () => {
    setLoading(true);
    loadBalances();
    try {
      const response = await reportService.getDashboard({ scope, ...(companyId ? { companyIds: companyId } : {}), ...profitParams });
      if (response.success) {
        setData(response.data);
        setLastRefresh(new Date(response.data.metadata?.generatedAt || Date.now()));
      }
    } catch (error) {
      message.error(error.message || 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [scope, companyId, profitParams, loadBalances]);

  useEffect(() => { load(); }, [load]);

  // Sales executive login: their own four tiles instead of the business-wide strip.
  const isSalesExecutive = user?.role === 'sales_executive';
  const [seStats, setSeStats] = useState(null);
  const loadSe = useCallback(async () => {
    if (!isSalesExecutive) return;
    try {
      const response = await reportService.getSeDashboard();
      setSeStats(response?.data || null);
    } catch {
      setSeStats(null);
    }
  }, [isSalesExecutive]);
  useEffect(() => { loadSe(); }, [loadSe]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const sections = data?.sections || {};
  const metadata = data?.metadata;
  const canNavigate = useCallback((permissions) => hasAnyPermission(permissions), [hasAnyPermission]);

  const quickActions = useMemo(() => [
    { label: 'Sales Orders', icon: <ShoppingCartOutlined />, path: '/sales-purchase/sales-order-dashboard', permissions: ['sales.order.dashboard'], color: BRAND },
    { label: 'New Quotation', icon: <FileTextOutlined />, path: '/sales-purchase/quotation-manager', permissions: ['quotation.management'], color: '#1890ff' },
    { label: 'Dealer Payment', icon: <DollarOutlined />, path: '/sales-purchase/dealer-payments', permissions: ['payment'], color: '#52c41a' },
    { label: 'Dealer Ledger', icon: <TeamOutlined />, path: '/finance/dealer-ledger', permissions: ['dealer.ledger'], color: '#722ed1' },
    { label: 'Stock', icon: <ShopOutlined />, path: '/inventory/stock', permissions: ['stock.view'], color: '#fa8c16' },
    { label: 'Purchase Orders', icon: <FileTextOutlined />, path: '/sales-purchase/po-management', permissions: ['po.management'], color: '#13c2c2' },
    { label: 'GRN Entry', icon: <CheckSquareOutlined />, path: '/sales-purchase/grn-entry', permissions: ['grn.entry'], color: '#2f54eb' },
    { label: 'Picking', icon: <CheckSquareOutlined />, path: '/warehouse/picking-list', permissions: ['picking.management'], color: '#9254de' },
    { label: 'Delivery', icon: <TruckOutlined />, path: '/warehouse/delivery-tracking', permissions: ['delivery.view', 'delivery.tracking'], color: '#08979c' },
    { label: 'Approvals', icon: <CheckSquareOutlined />, path: '/approvals', permissions: ['sales.order.approve', 'po.approve', 'finance.management', 'dealer.discounts', 'credit.note', 'debit.note', 'system.management'], color: '#d46b08' },
  ].filter((action) => canNavigate(action.permissions)), [canNavigate]);

  // Summary tiles and metric cards drill into the matching list, but only when the
  // user could actually open that page — otherwise the tile stays non-interactive
  // instead of navigating into an Unauthorized screen.
  const openIfAllowed = useCallback(
    (path, permissions) => (canNavigate(permissions) ? () => navigate(path) : undefined),
    [canNavigate, navigate],
  );

  const sales = sections.sales;
  const collections = sections.collections;
  const inventory = sections.inventory;
  const purchase = sections.purchase;
  const warehouse = sections.warehouseDelivery;
  const profitability = sections.profitability;
  const approvals = sections.approvals;
  const crm = sections.crm;
  const hr = sections.hr;
  const activity = sections.activity;

  const collectionMix = [
    { name: 'Cash', value: Number(collections?.cashCollection) || 0, color: POSITIVE },
    { name: 'Bank / Digital', value: Number(collections?.bankCollection) || 0, color: NAVY_SOFT },
    { name: 'Cheque', value: Number(collections?.chequeCollection) || 0, color: BRAND },
  ].filter((slice) => slice.value > 0);
  const collectionTotal = collectionMix.reduce((sum, slice) => sum + slice.value, 0) || 1;

  // Always plot a full 7-day axis, filling days the API skipped with zero.
  const weekTrend = useMemo(() => {
    const byDay = new Map((sales?.weeklyTrend || []).map((day) => [String(day._id), Number(day.total) || 0]));
    return Array.from({ length: 7 }, (_, index) => {
      const date = dayjs().subtract(6 - index, 'day');
      return { label: date.format('DD MMM'), total: byDay.get(date.format('YYYY-MM-DD')) || 0 };
    });
  }, [sales]);

  const showValue = (value, currency = false) => {
    if (value === null || value === undefined) return '—';
    return currency ? formatCurrency(value) : formatNumber(value);
  };
  const todaySnapshot = [
    sales && { label: 'Orders today', icon: <ShoppingCartOutlined />, color: BRAND, display: `${showValue(sales.todayOrders)} · ${showValue(sales.todaySales, true)}`, onClick: openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard']) },
    collections && { label: 'Collected today', icon: <DollarOutlined />, color: POSITIVE, display: showValue(collections.todayCollection, true), onClick: openIfAllowed('/sales-purchase/dealer-payments', ['payment']) },
    collections && { label: 'Overdue bills', icon: <FileTextOutlined />, color: URGENT, display: `${showValue(collections.overdueOrders)} · ${showValue(collections.overdueCollection, true)}`, onClick: openIfAllowed('/finance/dealer-ledger', ['dealer.ledger']) },
    warehouse && { label: 'Delivered today', icon: <TruckOutlined />, color: '#08979c', display: `${showValue(warehouse.deliveredToday)} / ${showValue(warehouse.deliveriesInProgress)} on road`, onClick: openIfAllowed('/warehouse/delivery-tracking', ['delivery.view', 'delivery.tracking']) },
    crm && crm.available !== false && { label: 'Follow-ups today', icon: <SolutionOutlined />, color: '#722ed1', display: `${showValue(crm.followupsToday)} · ${showValue(crm.overdueFollowups)} overdue`, onClick: openIfAllowed('/crm/lead-management', ['lead.view']) },
    inventory && { label: 'Low / out of stock', icon: <ShopOutlined />, color: WARN, display: `${showValue(inventory.lowStockProducts)} / ${showValue(inventory.outOfStockProducts)}`, onClick: openIfAllowed('/inventory/stock-alerts', ['stock.view']) },
    hr && hr.available !== false && { label: 'Staff present', icon: <TeamOutlined />, color: NAVY_SOFT, display: `${showValue(attendanceCount(hr.attendanceByStatus, 'Present'))} / ${showValue(hr.activeEmployees)}` },
  ].filter(Boolean);

  // Field picker: every number the cards can show, grouped by section. The user
  // ticks what they want; only ticked fields (and their sections) are rendered.
  const f = (key, label, value, color, options = {}) => ({ key, label, value, color, ...options });
  const latestApproval = approvals?.recent?.[0];
  const latestLog = activity?.recentLogs?.[0];
  const fieldCatalog = [
    sales && { key: 'sales', title: 'Sales', fields: [
      f('today', "Today's Sales", sales.todaySales, BRAND, { currency: true }),
      f('todayOrders', 'Orders Today', sales.todayOrders, BRAND),
      f('yesterday', 'Yesterday', sales.yesterdaySales, WARN, { currency: true }),
      f('week', 'Last 7 Days', sales.weekSales, '#13c2c2', { currency: true }),
      f('month', 'This Month', sales.monthSales, NAVY_SOFT, { currency: true }),
      f('year', 'This Year', sales.yearSales, '#722ed1', { currency: true }),
      f('pending', 'Pending Orders', sales.pendingOrders, CAUTION),
      f('returns', 'Returns (Month)', sales.salesReturns, CAUTION, { currency: true }),
      f('aov', 'Avg Order Value', sales.averageOrderValue, POSITIVE, { currency: true }),
      f('cancelled', 'Cancelled (Month)', sales.cancelledOrders, NEUTRAL),
    ] },
    collections && { key: 'collections', title: 'Collections', fields: [
      f('today', "Today's Collection", collections.todayCollection, POSITIVE, { currency: true }),
      f('month', 'This Month', collections.monthCollection, '#13c2c2', { currency: true }),
      f('outstanding', 'Outstanding', collections.pendingCollection, NAVY, { currency: true }),
      f('overdue', 'Overdue', collections.overdueCollection, URGENT, { currency: true }),
      f('pendingBills', 'Pending Bills', collections.pendingOrders, CAUTION),
      f('overdueBills', 'Overdue Bills', collections.overdueOrders, URGENT),
      f('cash', 'Cash', collections.cashCollection, '#52c41a', { currency: true }),
      f('bank', 'Bank / Digital', collections.bankCollection, NAVY_SOFT, { currency: true }),
      f('cheque', 'Cheque', collections.chequeCollection, '#722ed1', { currency: true }),
      f('over90', 'Overdue 90+ Days', collections.billAging?.over90, URGENT, { currency: true }),
    ] },
    profitability && { key: 'profitability', title: 'Profitability', fields: [
      f('gross', 'Gross Sales', profitability.grossSales, NAVY_SOFT, { currency: true }),
      f('returns', 'Sales Returns', profitability.salesReturns, CAUTION, { currency: true }),
      f('discounts', 'Discounts', profitability.discounts, WARN, { currency: true }),
      f('net', 'Net Sales', profitability.netSales, POSITIVE, { currency: true }),
      f('grossProfit', 'Gross Profit', profitability.grossProfit, NAVY, { currency: true }),
      f('gpPercent', 'Gross Profit %', profitability.grossProfitPercent, NAVY, { suffix: '%' }),
      f('netProfit', 'Est. Net Profit', profitability.estimatedNetProfit, NAVY, { currency: true }),
    ] },
    approvals && { key: 'approvals', title: 'Approvals', fields: [
      f('pending', 'Pending', approvals.pending, approvals.pending > 0 ? URGENT : POSITIVE),
      f('urgent', 'Urgent (latest)', (approvals.recent || []).filter((row) => row.priority === 'urgent').length, URGENT),
      f('latest', 'Latest Request', latestApproval?.title || latestApproval?.requestNumber || 'Nothing awaiting approval', NAVY, { text: true }),
    ] },
    inventory && { key: 'inventory', title: 'Inventory', fields: [
      f('value', 'Stock Value', inventory.stockValue, '#531dab', { currency: true }),
      f('total', 'Total Stock', inventory.totalQty, NAVY, { suffix: 'units' }),
      f('available', 'Available', inventory.availableQty, POSITIVE, { suffix: 'units' }),
      f('reserved', 'Reserved', inventory.reservedQty, NAVY_SOFT, { suffix: 'units' }),
      f('blocked', 'Blocked', inventory.blockedQty, '#722ed1', { suffix: 'units' }),
      f('transit', 'In Transit', inventory.transitQty, '#13c2c2', { suffix: 'units' }),
      f('damaged', 'Damaged', inventory.damagedQty, CAUTION, { suffix: 'units' }),
      f('sample', 'Sample Stock', inventory.sampleQty, NEUTRAL, { suffix: 'units' }),
      f('low', 'Low Stock', inventory.lowStockProducts, WARN),
      f('out', 'Out of Stock', inventory.outOfStockProducts, URGENT),
      f('slow', 'Slow Moving', inventory.movement?.slowMovingProducts, WARN),
      f('nonMoving', 'Non Moving', inventory.movement?.nonMovingProducts, CAUTION),
    ] },
    purchase && { key: 'purchase', title: 'Purchase', fields: [
      f('today', "Today's Purchase", purchase.todayPurchase, '#13c2c2', { currency: true }),
      f('month', 'This Month Purchase', purchase.monthPurchase, NAVY_SOFT, { currency: true }),
      f('pendingPo', 'Pending POs', purchase.pendingPurchaseOrders, WARN),
      f('approvedPo', 'Approved POs', purchase.approvedPurchaseOrders, POSITIVE),
      f('transit', 'Goods in Transit', purchase.goodsInTransit, NAVY_SOFT),
      f('grn', 'GRN Pending', purchase.grnPending, '#722ed1'),
      f('returns', 'Purchase Returns', purchase.purchaseReturns, CAUTION),
      f('supplierDue', 'Supplier Outstanding', purchase.supplierOutstanding, CAUTION, { currency: true }),
      f('invoices', 'Invoices Pending', purchase.supplierInvoicesPending, NEUTRAL),
      f('scheme', 'Scheme Due', purchase.supplierSchemeDue, NEUTRAL),
    ] },
    balances && { key: 'amount', title: 'Amount', fields: [
      // One field per bank account, in Bank Account Master order (default first).
      ...(balances.banks || []).map((bank, index) => f(
        `bank${index + 1}`,
        bank.bankName || bank.accountName || `Bank ${index + 1}`,
        bank.balance,
        BANK_COLORS[index % BANK_COLORS.length],
        {
          currency: true,
          alwaysInAmount: true,
          note: [bank.accountName && bank.accountName !== bank.bankName ? bank.accountName : '', bank.accountLast4 ? `A/c ··${bank.accountLast4}` : '']
            .filter(Boolean).join(' · '),
        },
      )),
      ...(!(balances.banks || []).length
        ? [f('noBank', 'Bank Accounts', 'No active bank account. Add one in Bank Account Master.', NEUTRAL, { text: true, alwaysInAmount: true })]
        : []),
      f('cash', 'Cash in Hand', balances.cash, POSITIVE, { currency: true, alwaysInAmount: true }),
      f('total', 'Total Balance', balances.total, BRAND, {
        currency: true,
        alwaysInAmount: true,
        note: `${(balances.banks || []).length} bank${(balances.banks || []).length === 1 ? '' : 's'} + cash`,
      }),
    ] },
    warehouse && { key: 'warehouse', title: 'Warehouse & Delivery', fields: [
      f('toPick', 'Awaiting Picking', warehouse.awaitingPicking, WARN),
      f('picking', 'Under Picking', warehouse.underPicking, NAVY_SOFT),
      f('sorting', 'Under Sorting', warehouse.underSorting, '#722ed1'),
      f('ready', 'Ready to Dispatch', warehouse.readyForDispatch, '#13c2c2'),
      f('loading', 'Vehicles Loading', warehouse.vehiclesUnderLoading, CAUTION),
      f('onRoad', 'Out for Delivery', warehouse.deliveriesInProgress, '#08979c'),
      f('delivered', 'Delivered Today', warehouse.deliveredToday, POSITIVE),
      f('failed', 'Failed Deliveries', warehouse.failedDeliveries, URGENT),
      f('rescheduled', 'Rescheduled', warehouse.rescheduledDeliveries, '#FAAD14'),
      f('pod', 'Pending POD', warehouse.pendingPod, WARN),
    ] },
    crm && crm.available !== false && { key: 'crm', title: 'CRM & Leads', fields: [
      f('total', 'Total Leads', crm.totalLeads, NAVY_SOFT),
      f('today', 'New Leads Today', crm.todayLeads, BRAND),
      f('active', 'Active Leads', crm.activeLeads, '#13c2c2'),
      f('hot', 'Hot Leads', crm.hotLeads, WARN),
      f('unassigned', 'Unassigned', crm.unassignedLeads, CAUTION),
      f('followups', 'Follow-ups Today', crm.followupsToday, '#722ed1'),
      f('overdue', 'Overdue Follow-ups', crm.overdueFollowups, URGENT),
      f('won', 'Won Leads', crm.wonLeads, POSITIVE),
      f('lost', 'Lost Leads', crm.lostLeads, NEUTRAL),
      f('complaints', 'Open Complaints', crm.openComplaints, WARN),
      f('critical', 'Critical Complaints', crm.criticalComplaints, URGENT),
    ] },
    hr && hr.available !== false && { key: 'hr', title: 'HR & Attendance', fields: [
      f('employees', 'Employees', hr.totalEmployees, NAVY_SOFT),
      f('active', 'Active Employees', hr.activeEmployees, POSITIVE),
      f('present', 'Present Today', attendanceCount(hr.attendanceByStatus, 'Present'), POSITIVE),
      f('absent', 'Absent Today', attendanceCount(hr.attendanceByStatus, 'Absent'), CAUTION),
      f('late', 'Late Today', attendanceCount(hr.attendanceByStatus, 'Late'), WARN),
      f('leave', 'On Leave', attendanceCount(hr.attendanceByStatus, 'Leave'), '#722ed1'),
      f('halfDay', 'Half Day', attendanceCount(hr.attendanceByStatus, 'Half Day'), CAUTION),
      f('leaveRequests', 'Leave Requests', hr.pendingLeaves, WARN),
      f('notice', 'On Notice', hr.onNoticeEmployees, WARN),
      f('probation', 'On Probation', hr.onProbationEmployees, NAVY_SOFT),
    ] },
    activity && activity.available !== false && { key: 'activity', title: 'Recent Activity', fields: [
      f('today', 'Actions Today', activity.todayCount, BRAND),
      f('period', activity.periodLabel || 'Last 7 Days', activity.periodCount, NAVY_SOFT),
      f('latest', 'Latest Activity', latestLog ? `${latestLog.userName || 'System'} · ${titleCase(latestLog.action || '')} ${titleCase(latestLog.module || '')}` : 'No activity yet', NAVY, { text: true }),
    ] },
  ].filter(Boolean);

  const selectedSet = new Set(selectedFields);
  const fieldsFor = (sectionKey) => {
    const section = fieldCatalog.find((item) => item.key === sectionKey);
    if (!section) return [];
    // Amount box: once any of its fields is on, every bank account is listed, so a
    // third or fourth account never hides behind the field picker.
    const amountOn = sectionKey === 'amount'
      && section.fields.some((field) => selectedSet.has(`amount.${field.key}`));
    return section.fields
      .filter((field) => selectedSet.has(`${sectionKey}.${field.key}`) || (amountOn && field.alwaysInAmount))
      .map((field) => (field.text ? (
        <div key={field.key} className="col-span-2 rounded-md px-2 py-1 min-w-0" style={{ background: '#F8FAFC' }}>
          <div className="text-[10px] text-gray-500">{field.label}</div>
          <div className="text-[12px] font-medium text-gray-700 truncate">{field.value}</div>
        </div>
      ) : (
        <Stat key={field.key} label={field.label} value={field.value} currency={field.currency} suffix={field.suffix} color={field.color} note={field.note} />
      )));
  };
  const isShown = (sectionKey) => fieldsFor(sectionKey).length > 0;
  const fieldTree = fieldCatalog.map((section) => ({
    title: section.title,
    value: `section:${section.key}`,
    children: section.fields.map((field) => ({ title: field.label, value: `${section.key}.${field.key}` })),
  }));
  const shownFieldCount = fieldCatalog.reduce((sum, section) => sum + fieldsFor(section.key).length, 0);

  return (
    <div className="dashboard-page">
      <div
        className="dashboard-hero rounded-2xl mb-3 px-5 py-3 flex flex-wrap justify-between items-center gap-4"
        style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderLeft: `4px solid ${BRAND}` }}
      >
        <div>
          <div className="text-xs uppercase tracking-widest font-semibold" style={{ color: BRAND }}>BDM Tiles CRM</div>
          <h1 className="text-xl font-bold mt-0.5 mb-0" style={{ color: NAVY }}>
            {greeting}{user?.name ? `, ${String(user.name).split(' ')[0]}` : ''}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5 mb-0">
            <CalendarOutlined /> {dayjs().format('dddd, DD MMM YYYY')} ·{' '}
            {metadata?.company
              ? `${metadata.company.tradeName || metadata.company.legalName} (${metadata.branchCount || 0} branches)`
              : isMultiBranch
              ? `${metadata?.branchCount || viewBranchIds.length} selected branches`  
              : metadata?.scope === 'all'
              ? `All active branches (${metadata.branchCount || 0})`
              : metadata?.branch?.name || activeBranch?.name || 'Selected branch'}
            {lastRefresh ? ` · Refreshed ${lastRefresh.toLocaleTimeString('en-IN')}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isGlobalRole && !isMultiBranch && (
            <Segmented
              value={scope}
              onChange={setScope}
              options={[{ label: 'Selected branch', value: 'branch' }, { label: 'All branches', value: 'all' }]}
            />
          )}
          <Button icon={<ReloadOutlined />} onClick={() => { load(); loadSe(); }} loading={loading}>Refresh</Button>
        </div>
      </div>

      {loading && !data ? (
        <div className="space-y-4">
          <Skeleton active paragraph={{ rows: 3 }} />
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      ) : !data ? (
        <Empty description="Dashboard data is unavailable" />
      ) : (
        <>
          {isSalesExecutive ? (
          <Row gutter={[10, 10]} className="mb-3">
            <SeTile
              icon={<FileTextOutlined />} label="Today Quotation" accent={BRAND}
              value={seStats?.todayQuotations?.count}
              subLabel="Pending Quotation" subValue={seStats?.pendingQuotations?.count}
              subNote={seStats ? formatCurrency(seStats.pendingQuotations.value) : undefined}
              onClick={openIfAllowed('/sales-purchase/quotation-manager', ['quotation.management'])}
            />
            <SeTile
              icon={<ShoppingCartOutlined />} label="Total Sales Order" accent={NAVY}
              value={seStats?.salesOrders?.count}
              subLabel="This Month" subValue={seStats?.salesOrders?.monthCount}
              subNote={seStats ? formatCurrency(seStats.salesOrders.monthValue) : undefined}
              onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])}
            />
            <SeTile
              icon={<RiseOutlined />} label="Today Sales" currency accent={POSITIVE}
              value={seStats?.todaySales?.value}
              subLabel="Pending Sales" subValue={seStats?.pendingSales?.value} subCurrency
              subNote={seStats ? `${formatNumber(seStats.pendingSales.count)} orders not delivered` : undefined}
              onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])}
            />
            <SeTile
              icon={<DollarOutlined />} label="Today Collection" currency accent="#2F54EB"
              value={seStats?.todayCollection?.value}
              subLabel="Pending Collection" subValue={seStats?.pendingCollection} subCurrency
              subNote="Balance to receive"
            />
          </Row>
          ) : (
          <Row gutter={[10, 10]} className="mb-3">
            <SummaryTile icon={<RiseOutlined />} label="Today Sales" value={sales?.todaySales} currency accent={BRAND} note={sales ? `${formatNumber(sales.todayOrders)} orders today` : undefined} onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])} />
            <SummaryTile icon={<BarChartOutlined />} label="This Month Sales" value={sales?.monthSales} currency accent={NAVY} note={sales?.monthGrowth === null || sales?.monthGrowth === undefined ? undefined : `${sales.monthGrowth >= 0 ? "+" : ""}${sales.monthGrowth}% vs last month`} onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])} />
            <SummaryTile icon={<DollarOutlined />} label="Today Collection" value={collections?.todayCollection} currency accent={POSITIVE} note={collections ? `Month ${formatCurrency(collections.monthCollection)}` : undefined} onClick={openIfAllowed('/sales-purchase/dealer-payments', ['payment'])} />
            <SummaryTile icon={<TeamOutlined />} label="Total Outstanding" value={collections?.pendingCollection} currency accent="#2F54EB" note={collections ? `Overdue ${formatCurrency(collections.overdueCollection)}` : undefined} onClick={openIfAllowed('/finance/dealer-ledger', ['dealer.ledger'])} />
            <SummaryTile icon={<ShoppingCartOutlined />} label="Pending Orders" value={sales?.pendingOrders} accent={CAUTION} note="Awaiting processing" onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])} />
            <SummaryTile icon={<CheckSquareOutlined />} label="Pending Approvals" value={approvals?.pending} accent={approvals?.pending > 0 ? URGENT : POSITIVE} note={approvals?.pending > 0 ? "Needs your action" : "All clear"} onClick={openIfAllowed('/approvals', ['dashboard.view'])} />
          </Row>
          )}

          {isGlobalRole && activeCompanyIds.length > 0 && (
            <CompanyComparison companyIds={activeCompanyIds} profitParams={profitParams} />
          )}

          {/* 2 — At-a-glance: quick actions, today's snapshot and sales trend.
              Sales executive login: a compact version (smaller text, padding and chart). */}
          <Row gutter={[10, 10]} className={`mb-3 ${isSalesExecutive ? 'se-compact' : ''}`}>
            {quickActions.length > 0 && (
              <Col xs={24} md={isSalesExecutive ? 8 : 12} xl={isSalesExecutive ? 5 : 10}>
                <Card size="small" className="dashboard-panel h-full" title={<span className="font-semibold text-gray-700">Quick actions</span>}>
                  <div className={isSalesExecutive ? 'grid grid-cols-1 gap-1.5' : 'grid grid-cols-2 xl:grid-cols-3 gap-2'}>
                    {quickActions.map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-gray-100 bg-white hover:shadow-sm hover:border-gray-200 transition text-left cursor-pointer"
                        onClick={() => navigate(action.path)}
                      >
                        <span className="flex shrink-0 items-center justify-center rounded-lg" style={{ width: 24, height: 24, color: action.color, background: `${action.color}14`, fontSize: 15 }}>{action.icon}</span>
                        <span className="text-xs font-medium text-gray-700 leading-tight">{action.label}</span>
                      </button>
                    ))}
                  </div>
                </Card>
              </Col>
            )}

            <Col xs={24} md={isSalesExecutive ? 16 : 12} xl={isSalesExecutive ? 9 : 7}>
              <Card size="small" className="dashboard-panel h-full" title={<span className="font-semibold text-gray-700">Today at a glance <span className="ml-1 text-xs font-normal text-gray-400">{dayjs().format('DD MMM')}</span></span>}>
                <div className="divide-y divide-gray-100">
                  {todaySnapshot.map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center justify-between py-1 ${item.onClick ? 'cursor-pointer hover:bg-gray-50' : ''}`}
                      onClick={item.onClick}
                    >
                      <span className="flex items-center gap-2 text-xs text-gray-600">
                        <span className="flex items-center justify-center rounded-md" style={{ width: 22, height: 22, color: item.color, background: `${item.color}14`, fontSize: 13 }}>{item.icon}</span>
                        {item.label}
                      </span>
                      <span className="text-xs font-semibold" style={{ color: item.color }}>{item.display}</span>
                    </div>
                  ))}
                </div>
                {collectionMix.length > 0 && (
                  <div className="mt-3">
                    <div className="text-[11px] text-gray-500 mb-1">Today's collection split</div>
                    <div className="flex h-2 rounded-full overflow-hidden bg-gray-100">
                      {collectionMix.map((slice) => (
                        <div key={slice.name} style={{ width: `${(slice.value / collectionTotal) * 100}%`, background: slice.color }} />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-3 mt-1 text-[11px] text-gray-500">
                      {collectionMix.map((slice) => (
                        <span key={slice.name}><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: slice.color }} />{slice.name}</span>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </Col>

            {sales && (
              <Col xs={24} xl={isSalesExecutive ? 10 : 7}>
                <Card size="small" className="dashboard-panel h-full" title={<span className="font-semibold text-gray-700">Sales trend <span className="ml-1 text-xs font-normal text-gray-400">Last 7 days</span></span>}>
                  <div className="relative">
                    <ResponsiveContainer width="100%" height={isSalesExecutive ? 80 : 150}>
                      <AreaChart data={weekTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={BRAND} stopOpacity={0.25} />
                            <stop offset="95%" stopColor={BRAND} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={(value) => `₹${Math.round(value / 1000)}k`} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                        <Tooltip formatter={(value) => [formatCurrency(value), 'Sales']} />
                        <Area type="monotone" dataKey="total" stroke={BRAND} strokeWidth={2} fill="url(#salesGradient)" />
                      </AreaChart>
                    </ResponsiveContainer>
                    {!weekTrend.some((day) => day.total > 0) && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-xs text-gray-400 bg-white px-3 py-1 rounded-full border border-gray-100">No sales recorded in the last 7 days</span>
                      </div>
                    )}
                  </div>
                </Card>
              </Col>
            )}
          </Row>
          {/* Sales executives get their customer list instead of the Business sections. */}
          {isSalesExecutive && <SeCustomers onOpen={openIfAllowed('/masters/customers', ['customer.master', 'customer.view', 'dealer.master'])} />}
          {!isSalesExecutive && (<>
          {/* 3 — Field picker. Only the ticked fields (and their sections) are shown below. */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-[13px] font-semibold text-gray-700">
              Business sections
              <span className="ml-2 text-xs font-normal text-gray-400">{shownFieldCount} fields shown · click a card for full detail</span>
            </div>
            <div className="flex items-center gap-2">
              <TreeSelect
                treeData={fieldTree}
                value={selectedFields}
                onChange={setSelectedFields}
                treeCheckable
                showCheckedStrategy={TreeSelect.SHOW_CHILD}
                showSearch
                treeNodeFilterProp="title"
                allowClear
                maxTagCount={0}
                maxTagPlaceholder={(omitted) => `${omitted.length} fields selected`}
                placeholder="Choose fields to show"
                style={{ width: 280 }}
                listHeight={360}
              />
              <Button onClick={() => setSelectedFields(DEFAULT_DASHBOARD_FIELDS)}>Reset</Button>
            </div>
          </div>
          {shownFieldCount === 0 && (
            <Card size="small" className="dashboard-panel">
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No fields selected. Use “Choose fields to show” above to pick what you want to see." />
            </Card>
          )}          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
            {sales && isShown('sales') && (
              <Panel
                title="Sales"
                icon={<RiseOutlined />}
                accent={BRAND}
                action={hasPermission('sales.order.dashboard') ? <Button size="small" type="link" onClick={() => navigate('/sales-purchase/sales-order-dashboard')}>Open sales orders</Button> : null}
                warnings={sales.warnings}
                summary={fieldsFor('sales')}
              >
                <StatGrid>
                  <Stat label="Today" value={sales.todaySales} currency color={BRAND} note={`${formatNumber(sales.todayOrders)} orders`} />
                  <Stat label="Yesterday" value={sales.yesterdaySales} currency color={WARN} />
                  <Stat label="Last 7 Days" value={sales.weekSales} currency color="#13c2c2" />
                  <Stat label="This Month" value={sales.monthSales} currency color={NAVY_SOFT} note={sales.monthGrowth === null || sales.monthGrowth === undefined ? 'No prior-month baseline' : `${sales.monthGrowth >= 0 ? '+' : ''}${sales.monthGrowth}% vs prior month`} />
                  <Stat label="This Year" value={sales.yearSales} currency color="#722ed1" />
                  <Stat label="Pending Orders" value={sales.pendingOrders} color={CAUTION} onClick={openIfAllowed('/sales-purchase/sales-order-dashboard', ['sales.order.dashboard'])} />
                  <Stat label="Returns (Month)" value={sales.salesReturns} currency color={CAUTION} note={sales.salesReturnCount === null || sales.salesReturnCount === undefined ? undefined : `${sales.salesReturnCount} returns`} />
                  <Stat label="Avg Order Value" value={sales.averageOrderValue} currency color={POSITIVE} note={`${formatNumber(sales.cancelledOrders)} cancelled`} />
                </StatGrid>
                <Row gutter={16}>
                  <Col xs={24} md={8}><RankList title="Top Dealers / Customers" rows={sales.dealerWise} limit={5} /></Col>
                  <Col xs={24} md={8}><RankList title="By Branch" rows={sales.branchWise} limit={5} /></Col>
                  <Col xs={24} md={8}><RankList title="By Channel" rows={sales.channelWise} limit={5} /></Col>
                </Row>
              </Panel>
            )}

            {collections && isShown('collections') && (
              <Panel
                title="Collections"
                icon={<DollarOutlined />}
                accent={POSITIVE}
                action={hasPermission('payment') ? <Button size="small" type="link" onClick={() => navigate('/sales-purchase/dealer-payments')}>Open payments</Button> : null}
                warnings={collections.warnings}
                summary={fieldsFor('collections')}
              >
                <StatGrid>
                  <Stat label="Today" value={collections.todayCollection} currency color={POSITIVE} />
                  <Stat label="This Month" value={collections.monthCollection} currency color="#13c2c2" />
                  <Stat label="Outstanding" value={collections.pendingCollection} currency color={NAVY} note={collections.pendingOrders === undefined ? undefined : `${formatNumber(collections.pendingOrders)} pending bills`} />
                  <Stat label="Overdue" value={collections.overdueCollection} currency color={URGENT} note={collections.overdueOrders === undefined ? undefined : `${formatNumber(collections.overdueOrders)} overdue bills`} />
                  <Stat label="Cash" value={collections.cashCollection} currency color="#52c41a" />
                  <Stat label="Bank / Digital" value={collections.bankCollection} currency color={NAVY_SOFT} />
                  <Stat label="Cheque" value={collections.chequeCollection} currency color="#722ed1" />
                </StatGrid>
                <SubTitle>Bill ageing</SubTitle>
                <AgeingBar
                  buckets={[
                    { label: '0–30 days', value: collections.billAging?.current, color: POSITIVE },
                    { label: '31–60 days', value: collections.billAging?.days31To60, color: '#FAAD14' },
                    { label: '61–90 days', value: collections.billAging?.days61To90, color: WARN },
                    { label: '90+ days', value: collections.billAging?.over90, color: URGENT },
                  ]}
                  currency
                />
                <Row gutter={16}>
                  <Col xs={24} md={12}><RankList title="Dealer Outstanding" rows={collections.dealerOutstanding} valueField="outstanding" limit={5} /></Col>
                  <Col xs={24} md={12}><RankList title="Retail Customer Outstanding" rows={collections.customerOutstanding} valueField="outstanding" limit={5} /></Col>
                </Row>
              </Panel>
            )}

            {profitability && isShown('profitability') && (
              <Panel
                title="Profitability"
                icon={<BarChartOutlined />}
                accent="#722ed1"
                action={(
                  <Space size="small" wrap>
                    <Segmented
                      size="small"
                      value={profitPeriod}
                      onChange={setProfitPeriod}
                      options={[
                        { label: 'Today', value: 'today' },
                        { label: 'Month', value: 'month' },
                        { label: 'Year', value: 'year' },
                        { label: 'Custom', value: 'custom' },
                      ]}
                    />
                    {profitPeriod === 'custom' && (
                      <DatePicker.RangePicker
                        size="small"
                        value={profitRange}
                        onChange={setProfitRange}
                        format="DD/MM/YYYY"
                        disabledDate={(current) => current && current.isAfter(dayjs(), 'day')}
                      />
                    )}
                  </Space>
                )}
                warnings={profitability.warnings}
                summary={fieldsFor('profitability')}
              >
                {profitPeriod === 'custom' && !profitRange?.[1] && (
                  <Alert className="mb-3" type="info" showIcon message="Pick a start and end date to apply a custom range. Showing this month until then." />
                )}
                {profitability.period && (
                  <div className="text-xs text-gray-400 mb-2">
                    {profitability.period.from === profitability.period.to
                      ? dayjs(profitability.period.from).format('DD MMM YYYY')
                      : `${dayjs(profitability.period.from).format('DD MMM YYYY')} → ${dayjs(profitability.period.to).format('DD MMM YYYY')}`}
                  </div>
                )}
                <StatGrid>
                  <Stat label="Gross Sales" value={profitability.grossSales} currency color={NAVY_SOFT} />
                  <Stat label="Sales Returns" value={profitability.salesReturns} currency color={CAUTION} />
                  <Stat label="Discounts" value={profitability.discounts} currency color={WARN} />
                  <Stat label="Net Sales" value={profitability.netSales} currency color={POSITIVE} />
                  <Stat label="Gross Profit" value={profitability.grossProfit} currency color={NAVY} />
                  <Stat label="Gross Profit %" value={profitability.grossProfitPercent} suffix="%" color={NAVY} />
                  <Stat label="Est. Net Profit" value={profitability.estimatedNetProfit} currency color={NAVY} />
                </StatGrid>
                {hasPermission('reports.profit') && (
                  <Button size="small" type="link" className="mt-2 px-0" onClick={() => navigate('/reports/advanced')}>Open profit reports</Button>
                )}
              </Panel>
            )}

            {approvals && isShown('approvals') && (
              <Panel
                title="Approvals"
                icon={<CheckSquareOutlined />}
                accent={approvals.pending > 0 ? URGENT : NAVY}
                action={<Button size="small" type="link" onClick={() => navigate('/approvals')}>Open workflow</Button>}
                summary={fieldsFor('approvals')}
              >
                <Table
                  rowKey="_id" size="small" pagination={false} dataSource={(approvals.recent || []).slice(0, 8)}
                  locale={{ emptyText: 'Nothing awaiting approval' }}
                  onRow={() => ({ onClick: () => navigate('/approvals'), style: { cursor: 'pointer' } })}
                  columns={[
                    { title: 'Request', dataIndex: 'requestNumber', width: 130 },
                    { title: 'Title', dataIndex: 'title' },
                    { title: 'Type', dataIndex: 'type', width: 140, render: titleCase },
                    { title: 'Requested by', dataIndex: 'requestedByName', width: 150, render: (value) => value || '—' },
                    { title: 'Priority', dataIndex: 'priority', width: 90, render: (value) => <Tag color={value === 'urgent' ? 'red' : 'blue'}>{titleCase(value || '')}</Tag> },
                  ]}
                  scroll={{ x: 700 }}
                />
              </Panel>
            )}

            {inventory && isShown('inventory') && (
              <Panel
                title="Inventory"
                icon={<ShopOutlined />}
                accent="#531dab"
                action={hasPermission('stock.view') ? <Button size="small" type="link" onClick={() => navigate('/inventory/stock')}>Open stock</Button> : null}
                warnings={inventory.warnings}
                summary={fieldsFor('inventory')}
              >
                <StatGrid>
                  <Stat label="Stock Value" value={inventory.stockValue} currency color="#531dab" />
                  <Stat label="Total Stock" value={inventory.totalQty} suffix="units" color={NAVY} />
                  <Stat label="Available" value={inventory.availableQty} suffix="units" color={POSITIVE} />
                  <Stat label="Reserved" value={inventory.reservedQty} suffix="units" color={NAVY_SOFT} />
                  <Stat label="Blocked" value={inventory.blockedQty} suffix="units" color="#722ed1" />
                  <Stat label="In Transit" value={inventory.transitQty} suffix="units" color="#13c2c2" />
                  <Stat label="Damaged" value={inventory.damagedQty} suffix="units" color={CAUTION} />
                  <Stat label="Sample Stock" value={inventory.sampleQty} suffix="units" color={NEUTRAL} />
                </StatGrid>
                <SubTitle>Stock alerts</SubTitle>
                <StatGrid>
                  <Stat label="Low Stock" value={inventory.lowStockProducts} color={WARN} onClick={openIfAllowed('/inventory/stock-alerts', ['stock.view'])} />
                  <Stat label="Out of Stock" value={inventory.outOfStockProducts} color={URGENT} onClick={openIfAllowed('/inventory/stock-alerts', ['stock.view'])} />
                  <Stat label="Slow Moving" value={inventory.movement?.slowMovingProducts} color={WARN} note="91–180 days" />
                  <Stat label="Non Moving" value={inventory.movement?.nonMovingProducts} color={CAUTION} note={inventory.movement?.neverSoldProducts ? `${formatNumber(inventory.movement.neverSoldProducts)} never sold` : '180+ days'} />
                </StatGrid>
                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <SubTitle>Stock ageing (products)</SubTitle>
                    <AgeingBar
                      buckets={[
                        { label: '0–30', value: inventory.aging?.under30, color: POSITIVE },
                        { label: '31–90', value: inventory.aging?.days31To90, color: '#FAAD14' },
                        { label: '91–180', value: inventory.aging?.days91To180, color: WARN },
                        { label: '180+', value: inventory.aging?.over180, color: CAUTION },
                      ]}
                    />
                  </Col>
                  <Col xs={24} md={12}>
                    {(inventory.byWarehouse || []).length > 0 && (
                      <>
                        <SubTitle>By warehouse</SubTitle>
                        <Table
                          rowKey={(row) => String(row._id)} size="small" pagination={false}
                          dataSource={inventory.byWarehouse.slice(0, 5)}
                          columns={[
                            { title: 'Warehouse', dataIndex: 'name' },
                            { title: 'Available', dataIndex: 'availableQty', align: 'right', render: formatNumber },
                            { title: 'Value', dataIndex: 'stockValue', align: 'right', render: formatCurrency },
                          ]}
                        />
                      </>
                    )}
                  </Col>
                </Row>
              </Panel>
            )}

            {purchase && isShown('purchase') && (
              <Panel
                title="Purchase"
                icon={<FileTextOutlined />}
                accent="#13c2c2"
                action={hasPermission('po.management') ? <Button size="small" type="link" onClick={() => navigate('/sales-purchase/po-management')}>Open purchase orders</Button> : null}
                warnings={purchase.warnings}
                summary={fieldsFor('purchase')}
              >
                <StatGrid>
                  <Stat label="Today's Purchase" value={purchase.todayPurchase} currency color="#13c2c2" note={purchase.todayPurchaseOrders === null || purchase.todayPurchaseOrders === undefined ? undefined : `${formatNumber(purchase.todayPurchaseOrders)} POs`} />
                <Stat label="This Month Purchase" value={purchase.monthPurchase} currency color={NAVY_SOFT} note={purchase.monthPurchaseOrders === null || purchase.monthPurchaseOrders === undefined ? undefined : `${formatNumber(purchase.monthPurchaseOrders)} POs`} />
                <Stat label="Pending POs" value={purchase.pendingPurchaseOrders} color={WARN} />
                  <Stat label="Approved POs" value={purchase.approvedPurchaseOrders} color={POSITIVE} />
                  <Stat label="Goods in Transit" value={purchase.goodsInTransit} color={NAVY_SOFT} />
                  <Stat label="GRN Pending" value={purchase.grnPending} color="#722ed1" />
                  <Stat label="Purchase Returns" value={purchase.purchaseReturns} color={CAUTION} note={purchase.purchaseReturnValue === null || purchase.purchaseReturnValue === undefined ? undefined : formatCurrency(purchase.purchaseReturnValue)} />
                  <Stat label="Supplier Outstanding" value={purchase.supplierOutstanding} currency color={CAUTION} />
                  <Stat label="Invoices Pending" value={purchase.supplierInvoicesPending} color={NEUTRAL} />
                  <Stat label="Scheme Due" value={purchase.supplierSchemeDue} color={NEUTRAL} />
                </StatGrid>
              </Panel>
            )}

            {balances && isShown('amount') && (
              <Panel
                title="Amount"
                icon={<BankOutlined />}
                accent={NAVY_SOFT}
                action={hasPermission('finance.management') ? <Button size="small" type="link" onClick={() => navigate('/finance/cash-bank-book')}>Open cash / bank book</Button> : null}
                summary={fieldsFor('amount')}
              >
                <StatGrid>
                  {(balances.banks || []).map((bank, index) => (
                    <Stat
                      key={bank._id}
                      label={bank.bankName || bank.accountName}
                      value={bank.balance}
                      currency
                      color={BANK_COLORS[index % BANK_COLORS.length]}
                      note={[bank.accountName, bank.accountLast4 ? `A/c ··${bank.accountLast4}` : ''].filter(Boolean).join(' · ')}
                    />
                  ))}
                  <Stat label="Cash in Hand" value={balances.cash} currency color={POSITIVE} note="Posted cash vouchers (Dr − Cr)" />
                  <Stat label="Total Balance" value={balances.total} currency color={BRAND} note={`${(balances.banks || []).length} bank account${(balances.banks || []).length === 1 ? '' : 's'} + cash`} />
                </StatGrid>
                {!(balances.banks || []).length && (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No active bank account. Add one in Bank Account Master." />
                )}
              </Panel>
            )}

            {warehouse && isShown('warehouse') && (
              <Panel
                title="Warehouse & Delivery"
                icon={<TruckOutlined />}
                accent="#08979c"
                action={hasPermission('picking.management') ? <Button size="small" type="link" onClick={() => navigate('/warehouse/picking-list')}>Open picking</Button> : null}
                summary={fieldsFor('warehouse')}
              >
                <StatGrid cols="grid-cols-2 sm:grid-cols-5">
                  <Stat label="Awaiting Picking" value={warehouse.awaitingPicking} color={WARN} onClick={openIfAllowed('/warehouse/picking-list', ['picking.management'])} />
                  <Stat label="Under Picking" value={warehouse.underPicking} color={NAVY_SOFT} />
                  <Stat label="Under Sorting" value={warehouse.underSorting} color="#722ed1" />
                  <Stat label="Ready to Dispatch" value={warehouse.readyForDispatch} color="#13c2c2" />
                  <Stat label="Vehicles Loading" value={warehouse.vehiclesUnderLoading} color={CAUTION} />
                  <Stat label="Out for Delivery" value={warehouse.deliveriesInProgress} color="#08979c" />
                  <Stat label="Delivered Today" value={warehouse.deliveredToday} color={POSITIVE} />
                  <Stat label="Failed" value={warehouse.failedDeliveries} color={URGENT} onClick={openIfAllowed('/warehouse/delivery-tracking', ['delivery.view', 'delivery.tracking'])} />
                  <Stat label="Rescheduled" value={warehouse.rescheduledDeliveries} color="#FAAD14" />
                  <Stat label="Pending POD" value={warehouse.pendingPod} color={WARN} />
                </StatGrid>
              </Panel>
            )}

            {crm && isShown('crm') && (crm.available === false ? <UnavailablePanel title="CRM & Leads" icon={<SolutionOutlined />} section={crm} /> : (
              <Panel
                title="CRM & Leads"
                icon={<SolutionOutlined />}
                accent={NAVY_SOFT}
                action={hasPermission('lead.view') ? <Button size="small" type="link" onClick={() => navigate('/crm/lead-management')}>Open leads</Button> : null}
                warnings={crm.warnings}
                summary={fieldsFor('crm')}
              >
                <StatGrid cols="grid-cols-2 sm:grid-cols-5">
                  <Stat label="Total Leads" value={crm.totalLeads} color={NAVY_SOFT} />
                  <Stat label="New Today" value={crm.todayLeads} color={BRAND} note={`${formatNumber(crm.monthLeads)} this month`} />
                  <Stat label="Active" value={crm.activeLeads} color="#13c2c2" />
                  <Stat label="Hot" value={crm.hotLeads} color={WARN} />
                  <Stat label="Unassigned" value={crm.unassignedLeads} color={CAUTION} />
                  <Stat label="Follow-ups Today" value={crm.followupsToday} color="#722ed1" />
                  <Stat label="Overdue Follow-ups" value={crm.overdueFollowups} color={URGENT} />
                  <Stat label="Won" value={crm.wonLeads} color={POSITIVE} note={`${formatNumber(crm.lostLeads)} lost`} />
                  <Stat label="Open Complaints" value={crm.openComplaints} color={WARN} note={`${formatNumber(crm.totalComplaints)} total`} />
                  <Stat label="Critical Complaints" value={crm.criticalComplaints} color={URGENT} />
                </StatGrid>
                {(crm.leadsBySource || []).length > 0 && (
                  <>
                    <SubTitle>Lead sources</SubTitle>
                    <div className="flex flex-wrap gap-2">
                      {crm.leadsBySource.map((row) => (
                        <Tag key={String(row._id)} className="px-2 py-0.5">
                          {titleCase(String(row._id || 'Other'))}
                          <strong className="ml-1">{formatNumber(row.count)}</strong>
                        </Tag>
                      ))}
                    </div>
                  </>
                )}
                {(crm.recentLeads || []).length > 0 && (
                  <>
                    <SubTitle>Latest leads</SubTitle>
                    <Table
                      rowKey="_id" size="small" pagination={false} dataSource={crm.recentLeads.slice(0, 5)}
                      columns={[
                        { title: 'Lead #', dataIndex: 'leadNumber', width: 120 },
                        { title: 'Name', key: 'name', render: (_, row) => row.businessName || row.name || '—' },
                        { title: 'City', dataIndex: 'city', width: 110, render: (value) => value || '—' },
                        { title: 'Priority', dataIndex: 'priority', width: 90, render: (value) => <Tag color={value === 'hot' ? 'red' : 'blue'}>{titleCase(value || '')}</Tag> },
                        { title: 'Status', dataIndex: 'status', width: 110, render: (value) => titleCase(value || '') },
                        { title: 'Assigned to', dataIndex: 'assignedToName', width: 140, render: (value) => value || 'Unassigned' },
                        { title: 'Follow-up', dataIndex: 'nextFollowupDate', width: 100, render: (value) => (value ? dayjs(value).format('DD MMM') : '—') },
                      ]}
                      scroll={{ x: 800 }}
                    />
                  </>
                )}
              </Panel>
            ))}

            {hr && isShown('hr') && (hr.available === false ? <UnavailablePanel title="HR & Attendance" icon={<TeamOutlined />} section={hr} /> : (
              <Panel
                title="HR & Attendance"
                icon={<TeamOutlined />}
                accent="#d46b08"
                action={hasPermission('employee.registration') ? <Button size="small" type="link" onClick={() => navigate('/hrms/employee-registration')}>Open employees</Button> : null}
                warnings={hr.warnings}
                summary={fieldsFor('hr')}
              >
                <StatGrid>
                  <Stat label="Employees" value={hr.totalEmployees} color={NAVY_SOFT} note={`${formatNumber(hr.activeEmployees)} active`} />
                  <Stat label="Present" value={attendanceCount(hr.attendanceByStatus, 'Present')} color={POSITIVE} note={`${formatNumber(hr.attendanceToday)} marked today`} />
                  <Stat label="Absent" value={attendanceCount(hr.attendanceByStatus, 'Absent')} color={CAUTION} />
                  <Stat label="Late" value={attendanceCount(hr.attendanceByStatus, 'Late')} color={WARN} />
                  <Stat label="On Leave" value={attendanceCount(hr.attendanceByStatus, 'Leave')} color="#722ed1" />
                  <Stat label="Half Day" value={attendanceCount(hr.attendanceByStatus, 'Half Day')} color={CAUTION} />
                  <Stat label="Leave Approvals" value={hr.pendingLeaves} color={CAUTION} note={`${formatNumber(hr.upcomingLeaves)} upcoming`} />
                  <Stat label="Notice / Probation" value={hr.onNoticeEmployees} color={WARN} note={`${formatNumber(hr.onProbationEmployees)} on probation`} />
                </StatGrid>
                <Row gutter={16}>
                  <Col xs={24} md={10}>
                    <SubTitle>Departments</SubTitle>
                    <Table
                      rowKey={(row) => String(row._id)} size="small" pagination={false}
                      dataSource={(hr.departments || []).slice(0, 6)}
                      locale={{ emptyText: 'No departments' }}
                      columns={[
                        { title: 'Department', dataIndex: '_id', render: (value) => titleCase(String(value || 'Unassigned')) },
                        { title: 'Staff', dataIndex: 'count', width: 70, align: 'right', render: formatNumber },
                      ]}
                    />
                  </Col>
                  <Col xs={24} md={14}>
                    <SubTitle>Leave requests waiting</SubTitle>
                    <Table
                      rowKey="_id" size="small" pagination={false}
                      dataSource={(hr.pendingLeaveRows || []).slice(0, 6)}
                      locale={{ emptyText: 'No pending leave requests' }}
                      columns={[
                        { title: 'Employee', key: 'employee', render: (_, row) => row.employee?.name || '—' },
                        { title: 'Type', dataIndex: 'leaveType', width: 100 },
                        { title: 'Dates', key: 'dates', width: 130, render: (_, row) => `${row.fromDate ? dayjs(row.fromDate).format('DD MMM') : '—'} – ${row.toDate ? dayjs(row.toDate).format('DD MMM') : '—'}` },
                        { title: 'Days', dataIndex: 'days', width: 55, align: 'right' },
                      ]}
                    />
                  </Col>
                </Row>
              </Panel>
            ))}

            {activity && isShown('activity') && (activity.available === false ? <UnavailablePanel title="Recent Activity" icon={<HistoryOutlined />} section={activity} /> : (
              <Panel
                title="Recent Activity"
                icon={<HistoryOutlined />}
                accent={NEUTRAL}
                action={hasPermission('activity.logs') ? <Button size="small" type="link" onClick={() => navigate('/reports/activity-logs')}>Open logs</Button> : null}
                warnings={activity.warnings}
                summary={fieldsFor('activity')}
              >
                <Table
                  rowKey="_id" size="small" pagination={false}
                  dataSource={(activity.recentLogs || []).slice(0, 8)}
                  locale={{ emptyText: 'No activity recorded yet' }}
                  columns={[
                    { title: 'When', dataIndex: 'timestamp', width: 150, render: (value) => (value ? dayjs(value).format('DD MMM YYYY HH:mm') : '—') },
                    { title: 'User', key: 'user', width: 170, render: (_, row) => <span>{row.userName || 'System'}{row.userRole ? <span className="text-xs text-gray-400"> · {titleCase(row.userRole)}</span> : null}</span> },
                    { title: 'Action', dataIndex: 'action', width: 100, render: (value) => <Tag>{titleCase(value || '')}</Tag> },
                    { title: 'Module', dataIndex: 'module', width: 120, render: (value) => titleCase(value || '') },
                    { title: 'Record', key: 'record', render: (_, row) => row.recordTitle || row.description || '—' },
                  ]}
                  scroll={{ x: 800 }}
                />
              </Panel>
            ))}
          </div>
          </>)}
        </>
      )}
    </div>
  );
};

export default OwnerDashboard;
