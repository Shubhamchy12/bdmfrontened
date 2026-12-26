import { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Space, message, Modal, InputNumber, Divider, Tooltip, DatePicker } from 'antd';
import { PlusOutlined, SearchOutlined, EyeOutlined, CheckCircleOutlined, CloseCircleOutlined, ReloadOutlined, UndoOutlined, RollbackOutlined, PrinterOutlined, FileTextOutlined, WarningOutlined, DownloadOutlined, CalendarOutlined } from '@ant-design/icons';
import salesService from '../../services/salesService.js';
import masterService from '../../services/masterService.js';
import ModuleRecycleBin from '../../components/ModuleRecycleBin.jsx';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import { createIdempotencyKey } from '../../config/api.js';
import { creditNoteDeadline, creditNoteDeadlineBasis, creditNoteTaxes, invoiceFinancialYear, printCreditNote } from '../../utils/creditNotePrint.js';
import { useAuth } from '../../context/AuthContext.jsx';
import dayjs from 'dayjs';

const STATUS_COLORS = {
  draft: 'default', approved: 'blue', stock_updated: 'cyan', credit_issued: 'green',
  refund_pending: 'gold', replacement_pending: 'purple', reversed: 'volcano', cancelled: 'red',
};
const REASON_LABELS = { damaged: 'Damaged', wrong_product: 'Wrong Product', quality_issue: 'Quality Issue', excess: 'Excess', shade_mismatch: 'Shade Mismatch', other: 'Other' };
const CONDITION_COLORS = { resaleable: 'green', damaged: 'red', scrap: 'volcano' };
const STATUS_LABELS = {
  draft: 'Pending approval', approved: 'Approved', stock_updated: 'Stock updated', credit_issued: 'Credit issued',
  refund_pending: 'Refund pending', replacement_pending: 'Replacement pending', reversed: 'Reversed', cancelled: 'Cancelled',
};
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const NOTE_REASON_LABELS = {
  sales_return: 'Sales return',
  price_difference: 'Rate / price difference',
  post_sale_discount: 'Post-sale discount / rebate',
  excess_charged: 'Excess amount charged',
  rate_correction: 'GST rate correction',
  deficiency: 'Deficient / short supply',
  other: 'Other',
};
const inr = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
// Days left to issue a GST credit note for an invoice: 30 Nov after its financial
// year, or the GSTR-9 filing date for that year when it was filed earlier.
const deadlineInfo = (invoiceDate, annualReturnDates) => {
  const deadline = creditNoteDeadline(invoiceDate, annualReturnDates);
  if (!deadline) return null;
  const days = Math.ceil((deadline.getTime() - Date.now()) / 86400000);
  const basis = creditNoteDeadlineBasis(invoiceDate, annualReturnDates);
  return { deadline, days, basis, fy: invoiceFinancialYear(invoiceDate), expired: days < 0, soon: days >= 0 && days <= 30 };
};
const GST_SETTINGS_ROLES = ['owner', 'super_admin', 'admin', 'finance_manager'];
// Last few financial years, newest first (e.g. 2025-26, 2024-25, ...).
const recentFinancialYears = (count = 4) => {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return Array.from({ length: count }, (_, i) => `${start - i}-${String((start - i + 1) % 100).padStart(2, '0')}`);
};

const SalesReturnPage = () => {
  const returnSubmissionKey = useRef(createIdempotencyKey());
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [stats, setStats] = useState({});

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [viewReturn, setViewReturn] = useState(null);

  // Dealer search
  const [dealerSearch, setDealerSearch] = useState('');
  const [dealerResults, setDealerResults] = useState([]);
  const [selectedDealer, setSelectedDealer] = useState(null);
  const [showDealerDropdown, setShowDealerDropdown] = useState(false);

  // Orders for dealer
  const [dealerOrders, setDealerOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Return items
  const [returnItems, setReturnItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('credit_note');
  // goods_return: goods come back. financial: value-only credit note.
  const [noteKind, setNoteKind] = useState('goods_return');
  const [noteReason, setNoteReason] = useState('price_difference');
  // dealer, or a retail / walk-in buyer found by mobile on the invoice.
  const [partyType, setPartyType] = useState('dealer');
  const [retailMobile, setRetailMobile] = useState('');
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [gstrOpen, setGstrOpen] = useState(false);
  const [gstrRange, setGstrRange] = useState([]);
  const [gstrLoading, setGstrLoading] = useState(false);
  // GSTR-9 filing dates per FY; an earlier filing date shortens the credit note deadline.
  const { user } = useAuth();
  const canEditGstSettings = GST_SETTINGS_ROLES.includes(user?.role);
  const [annualReturnDates, setAnnualReturnDates] = useState({});
  const [gstSettingsOpen, setGstSettingsOpen] = useState(false);
  const [gstDraft, setGstDraft] = useState({});
  const [gstSaving, setGstSaving] = useState(false);

  useEffect(() => {
    salesService.getGstReturnSettings()
      .then(r => { if (r.success) setAnnualReturnDates(r.data?.annualReturnDates || {}); })
      .catch(() => {});
  }, []);

  const openGstSettings = () => { setGstDraft({ ...annualReturnDates }); setGstSettingsOpen(true); };
  const saveGstSettings = async () => {
    setGstSaving(true);
    try {
      const payload = {};
      for (const fy of new Set([...recentFinancialYears(), ...Object.keys(annualReturnDates)])) payload[fy] = gstDraft[fy] || null;
      const res = await salesService.saveGstReturnSettings(payload);
      if (res.success) {
        setAnnualReturnDates(res.data?.annualReturnDates || {});
        message.success('GSTR-9 filing dates saved');
        setGstSettingsOpen(false);
      }
    } catch (err) { message.error(err.message || 'Could not save'); }
    finally { setGstSaving(false); }
  };

  useEffect(() => {
    salesService.getReturnStats().then(r => { if (r.success) setStats(r.data); }).catch(() => {});
    masterService.getWarehouses({ limit: 50 }).then(r => { if (r.success) setWarehouses(r.data); }).catch(() => {});
  }, []);

  const fetchReturns = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: pagination.current, limit: pagination.pageSize, search, status: statusFilter };
      const res = await salesService.getReturns(params);
      if (res.success) {
        setReturns(res.data);
        setPagination(p => ({ ...p, total: res.pagination.totalItems }));
      }
    } catch (err) { message.error(err.message); }
    finally { setLoading(false); }
  }, [pagination.current, pagination.pageSize, search, statusFilter]);

  useEffect(() => { fetchReturns(); }, [fetchReturns]);

  // Dealer search debounce
  useEffect(() => {
    if (dealerSearch.length < 2) { setDealerResults([]); return; }
    const t = setTimeout(() => {
      salesService.searchDealers(dealerSearch).then(r => { if (r.success) setDealerResults(r.data); });
    }, 300);
    return () => clearTimeout(t);
  }, [dealerSearch]);

  // Invoices for the chosen party (dealer, or retail buyer by mobile) and note kind.
  const loadPartyInvoices = async ({ dealer = selectedDealer, mobile = retailMobile, kind = noteKind } = {}) => {
    setSelectedOrder(null);
    setReturnItems([]);
    setDealerOrders([]);
    const params = { ...(dealer ? { dealer: dealer._id } : { mobile }), ...(kind === 'financial' ? { kind: 'financial' } : {}) };
    if (!params.dealer && String(params.mobile || '').length !== 10) return;
    setInvoicesLoading(true);
    try {
      const res = await salesService.getCreditNoteInvoices(params);
      if (res.success) {
        setDealerOrders(res.data || []);
        if (!(res.data || []).length) message.info(kind === 'financial' ? 'No active tax invoice found for this party.' : 'No dispatched / delivered invoice with returnable quantity found.');
      }
    } catch (e) { message.error(e.message); }
    finally { setInvoicesLoading(false); }
  };

  const handleSelectDealer = async (dealer) => {
    setSelectedDealer(dealer);
    setDealerSearch('');
    setShowDealerDropdown(false);
    setDealerResults([]);
    await loadPartyInvoices({ dealer });
  };

  const handleSelectOrder = (orderId) => {
    const order = dealerOrders.find(o => o._id === orderId);
    setSelectedOrder(order);
    if (order?.items) {
      setReturnItems(order.items.map((item, i) => ({
        key: i,
        invoiceItem: item._id,
        product: item.product?._id || item.product,
        productCode: item.productCode || item.product?.productCode,
        productName: item.productName || item.product?.itemName,
        productImage: item.productImage || item.product?.images?.[0] || item.images?.[0] || '',
        shade: item.shade || '',
        batch: item.batch || '',
        invoiceQuantity: item.quantity,
        orderedQty: item.remainingReturnQty,
        returnQty: 0,
        hsnCode: item.hsnCode || '',
        remainingCreditValue: item.remainingCreditValue || 0,
        creditTaxable: 0,
        rate: item.rate,
        discountAmount: item.discountAmount || 0,
        schemeDiscount: item.schemeDiscount || 0,
        taxableAmount: item.taxableAmount || 0,
        gstPercentage: item.gstPercentage || 0,
        gstAmount: item.gstAmount || 0,
        totalAmount: item.totalAmount || 0,
        reason: 'other',
        condition: 'resaleable',
        warehouse: '',
        unit: item.unit || 'Box',
      })));
    }
  };

  const updateReturnItem = (key, field, value) => {
    setReturnItems(prev => prev.map(i => i.key === key ? { ...i, [field]: value } : i));
  };

  const handleCreateReturn = async () => {
    if (!selectedDealer && partyType === 'dealer') { message.error('Select a dealer'); return; }
    if (!selectedOrder?.invoice) { message.error('Select the tax invoice'); return; }
    if (noteKind === 'financial') {
      const lines = returnItems.filter(i => Number(i.creditTaxable) > 0);
      if (!lines.length) { message.error('Enter a credit amount on at least one invoice line'); return; }
      const over = lines.find(i => Number(i.creditTaxable) > Number(i.remainingCreditValue) + 0.005);
      if (over) { message.error(`Credit for ${over.productName} is more than its remaining value ₹${inr(over.remainingCreditValue)}`); return; }
      setCreateLoading(true);
      try {
        const res = await salesService.createReturn({
          noteKind: 'financial',
          noteReason,
          ...(selectedDealer ? { dealer: selectedDealer._id } : {}),
          invoice: selectedOrder.invoice,
          adjustmentType,
          remarks,
          items: lines.map(i => ({ invoiceItem: i.invoiceItem, taxableAmount: Number(i.creditTaxable) })),
        }, returnSubmissionKey.current);
        if (res.success) {
          returnSubmissionKey.current = createIdempotencyKey();
          message.success(`Credit note ${res.data.creditNoteNumber || res.data.returnNumber} saved as draft`);
          setShowCreate(false);
          resetCreateForm();
          fetchReturns();
          salesService.getReturnStats().then(r => { if (r.success) setStats(r.data); });
        }
      } catch (err) { message.error(err.message); }
      finally { setCreateLoading(false); }
      return;
    }
    const validItems = returnItems.filter(i => i.returnQty > 0);
    if (validItems.length === 0) { message.error('Enter return quantity for at least one item'); return; }
    if (validItems.some(i => i.condition !== 'scrap' && !i.warehouse)) {
      message.error('Select a receiving warehouse for every resaleable or damaged item'); return;
    }

    setCreateLoading(true);
    try {
      const payload = {
        ...(selectedDealer ? { dealer: selectedDealer._id } : {}),
        salesOrder: selectedOrder.salesOrder || selectedOrder._id,
        invoice: selectedOrder.invoice,
        adjustmentType,
        remarks,
        items: validItems.map(i => ({
          invoiceItem: i.invoiceItem,
          returnQty: i.returnQty,
          reason: i.reason,
          condition: i.condition,
          warehouse: i.condition === 'scrap' ? undefined : i.warehouse,
        })),
      };
      const res = await salesService.createReturn(payload, returnSubmissionKey.current);
      if (res.success) {
        returnSubmissionKey.current = createIdempotencyKey();
        message.success(`Return ${res.data.returnNumber} created!`);
        setShowCreate(false);
        resetCreateForm();
        fetchReturns();
        salesService.getReturnStats().then(r => { if (r.success) setStats(r.data); });
      }
    } catch (err) { message.error(err.message); }
    finally { setCreateLoading(false); }
  };

  // Full detail (seller / buyer GST snapshot, HSN) is needed for a compliant print.
  const printFromRow = async (record) => {
    try {
      const res = await salesService.getReturn(record._id);
      if (res.success && !printCreditNote(res.data)) message.warning('Allow pop-ups for this site to print the credit note.');
    } catch (err) { message.error(err.message || 'Could not load credit note'); }
  };

  const openView = async record => {
    try {
      const res = await salesService.getReturn(record._id);
      if (res.success) setViewReturn(res.data);
    } catch (err) { message.error(err.message); }
  };

  const handleApprove = async (id) => {
    try {
      const res = await salesService.approveReturn(id, {});
      if (res.success) { message.success(res.message); fetchReturns(); salesService.getReturnStats().then(r => { if (r.success) setStats(r.data); }); }
    } catch (err) { message.error(err.message); }
  };

  const handleReverse = (record) => {
    let reason = '';
    Modal.confirm({
      title: 'Reverse Posted Sales Return?',
      content: <Input.TextArea className="mt-3" rows={3} placeholder="Reversal reason (required)" onChange={e => { reason = e.target.value; }} />,
      okText: 'Reverse Return Effects',
      okType: 'danger',
      onOk: async () => {
        if (!reason.trim()) { message.error('Enter a reversal reason.'); return Promise.reject(); }
        const res = await salesService.reverseReturn(record._id, { reason: reason.trim() });
        if (res.success) {
          message.success(res.message);
          fetchReturns();
          salesService.getReturnStats().then(r => { if (r.success) setStats(r.data); });
        }
      },
    });
  };

  const handleCancel = async (id) => {
    try {
      const res = await salesService.cancelReturn(id);
      if (res.success) { message.success(res.message); fetchReturns(); }
    } catch (err) { message.error(err.message); }
  };

  const resetCreateForm = () => {
    setSelectedDealer(null); setSelectedOrder(null); setReturnItems([]);
    setDealerOrders([]); setRemarks(''); setAdjustmentType('credit_note');
    setNoteKind('goods_return'); setNoteReason('price_difference'); setPartyType('dealer'); setRetailMobile('');
  };

  // GSTR-1 credit/debit note rows (CDNR registered, CDNUR unregistered) as a CSV download.
  const downloadGstr1 = async () => {
    setGstrLoading(true);
    try {
      const [from, to] = gstrRange || [];
      const res = await salesService.getCreditNoteGstr1({ from: from ? from.format('YYYY-MM-DD') : undefined, to: to ? to.format('YYYY-MM-DD') : undefined });
      const rows = res.data || [];
      if (!rows.length) { message.info('No issued credit notes in this period.'); return; }
      const d = (v) => (v ? new Date(v).toLocaleDateString('en-GB').replace(/\//g, '-') : '');
      const head = ['Section', 'GSTIN/UIN of Recipient', 'Receiver Name', 'Note Number', 'Note Date', 'Note Type', 'Original Invoice Number', 'Original Invoice Date', 'Place Of Supply', 'Reverse Charge', 'Note Supply Type', 'Note Value', 'Rate', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess Amount', 'Reason'];
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = rows.map(r => [r.section, r.recipientGstin, r.recipientName, r.noteNumber, d(r.noteDate), r.noteType, r.originalInvoiceNumber, d(r.originalInvoiceDate), r.placeOfSupply, r.reverseCharge, r.supplyType, r.noteValue, r.rate, r.taxableValue, r.igst, r.cgst, r.sgst, r.cess, r.reason].map(cell).join(','));
      const blob = new Blob([`\uFEFF${[head.map(cell).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GSTR1-credit-notes-${from ? from.format('YYYYMMDD') : 'all'}-${to ? to.format('YYYYMMDD') : 'all'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      message.success(`${rows.length} row(s) exported`);
      setGstrOpen(false);
    } catch (err) { message.error(err.message || 'Export failed'); }
    finally { setGstrLoading(false); }
  };

  const startNewReturn = () => {
    returnSubmissionKey.current = createIdempotencyKey();
    resetCreateForm();
    setShowCreate(true);
  };

  const cancelNewReturn = () => {
    returnSubmissionKey.current = createIdempotencyKey();
    setShowCreate(false);
    resetCreateForm();
  };

  const columns = [
    { title: 'Credit Note', key: 'cn', width: '15%', render: (_, r) => (r.creditNoteNumber ? (
      <div>
        <div className="font-mono text-xs font-semibold text-purple-700">{r.creditNoteNumber}</div>
        <div className="text-[11px] text-gray-400">{fmtDate(r.creditNoteDate || r.approvalDate)}{r.status === 'reversed' ? <Tag color="volcano" className="ml-1 mr-0">reversed</Tag> : null}</div>
      </div>
    ) : <span className="text-xs italic text-gray-400">Not issued yet</span>) },
    { title: 'Return', key: 'ret', width: '12%', render: (_, r) => (
      <div><div className="font-mono text-xs text-gray-700">{r.returnNumber}</div><div className="text-[11px] text-gray-400">{fmtDate(r.returnDate)}</div></div>
    ) },
    { title: 'Customer / Dealer', key: 'dealer', width: '18%', render: (_, r) => (
      <div className="min-w-0"><div className="truncate text-sm font-medium" title={r.dealerName || r.dealer?.businessName}>{r.dealerName || r.dealer?.businessName || r.customerName}</div><div className="text-[11px] text-gray-400">{r.dealer ? (r.dealerCode || r.dealer?.dealerCode) : `Retail · ${r.customerPhone || ''}`}</div></div>
    ) },
    { title: 'Against Invoice', key: 'inv', width: '14%', render: (_, r) => (r.invoiceNumber ? (
      <div><div className="font-mono text-xs text-blue-600">{r.invoiceNumber}</div><div className="text-[11px] text-gray-400">{fmtDate(r.invoice?.invoiceDate)}</div></div>
    ) : '—') },
    { title: 'Taxable', dataIndex: 'subtotal', width: '9%', align: 'right', render: v => <span className="text-xs">₹{inr(v)}</span> },
    { title: 'GST', dataIndex: 'totalTax', width: '8%', align: 'right', render: v => <span className="text-xs">₹{inr(v)}</span> },
    { title: 'Total', dataIndex: 'grandTotal', width: '10%', align: 'right', render: v => <span className="text-sm font-semibold">₹{inr(v)}</span> },
    { title: 'Status', dataIndex: 'status', width: 130, align: 'center', render: (s, r) => (
      <div className="flex flex-col items-center gap-0.5">
        <Tag color={STATUS_COLORS[s]} className="mr-0 capitalize">{STATUS_LABELS[s] || s?.replace(/_/g, ' ')}</Tag>
        <span className="text-[10px] capitalize text-gray-400">{r.noteKind === 'financial' ? `Value only · ${NOTE_REASON_LABELS[r.noteReason] || ''}` : 'Goods return'} · {(r.adjustmentType || 'credit_note').replace(/_/g, ' ')}</span>
      </div>
    ) },
    { title: '', key: 'actions', width: 130, align: 'center', render: (_, r) => (
      <Space size={0}>
        <Tooltip title="View"><Button type="text" size="small" icon={<EyeOutlined />} className="text-blue-600" onClick={() => openView(r)} /></Tooltip>
        <Tooltip title={r.creditNoteNumber ? 'Print credit note' : 'Print draft'}><Button type="text" size="small" icon={<PrinterOutlined />} onClick={() => printFromRow(r)} /></Tooltip>
        {['credit_issued', 'refund_pending', 'replacement_pending'].includes(r.status) && (
          <Tooltip title="Reverse"><Button type="text" size="small" icon={<RollbackOutlined />} className="text-orange-600" onClick={() => handleReverse(r)} /></Tooltip>
        )}
        {r.status === 'draft' && (
          <>
            <Tooltip title="Approve"><Button type="text" size="small" icon={<CheckCircleOutlined />} className="text-green-600" onClick={() => handleApprove(r._id)} /></Tooltip>
            <Tooltip title="Cancel"><Button type="text" size="small" danger icon={<CloseCircleOutlined />} onClick={() => handleCancel(r._id)} /></Tooltip>
          </>
        )}
      </Space>
    )},
  ];

  const returnItemColumns = [
    { title: '#', width: 30, render: (_, __, i) => <span className="text-xs text-gray-400">{i + 1}</span> },
    { title: 'Product', width: 180, render: (_, r) => <div className="flex items-center gap-2"><ProductImage src={r.productImage || r.product?.images?.[0] || r.images?.[0]} size="sm" /><div><div className="text-xs font-medium">{r.productName}</div><div className="text-[10px] text-gray-400">{r.productCode}</div></div></div> },
    { title: 'Shade', width: 65, render: (_, r) => <span className="text-xs">{r.shade || '—'}</span> },
    { title: 'Returnable', width: 70, render: (_, r) => <span className="text-xs">{r.orderedQty}</span> },
    { title: 'Return Qty', width: 80, render: (_, r) => <InputNumber size="small" min={0} step={0.0001} max={r.orderedQty} value={r.returnQty} onChange={v => updateReturnItem(r.key, 'returnQty', v)} className="w-full" /> },
    { title: 'Rate', width: 70, render: (_, r) => <span className="text-xs">₹{r.rate}</span> },
    { title: 'Reason', width: 120, render: (_, r) => (
      <Select size="small" value={r.reason} onChange={v => updateReturnItem(r.key, 'reason', v)} className="w-full"
        options={Object.entries(REASON_LABELS).map(([k, v]) => ({ value: k, label: v }))} />
    )},
    { title: 'Condition', width: 100, render: (_, r) => (
      <Select size="small" value={r.condition} onChange={v => updateReturnItem(r.key, 'condition', v)} className="w-full"
        options={[{ value: 'resaleable', label: 'Resaleable' }, { value: 'damaged', label: 'Damaged' }, { value: 'scrap', label: 'Scrap' }]} />
    )},
    { title: 'Warehouse', width: 110, render: (_, r) => (
      <Select size="small" value={r.warehouse} onChange={v => updateReturnItem(r.key, 'warehouse', v)} className="w-full"
        placeholder={r.condition === 'scrap' ? 'Not required' : 'Required'} disabled={r.condition === 'scrap'}
        options={warehouses.map(w => ({ value: w._id, label: w.name }))} />
    )},
    { title: 'Total', width: 80, render: (_, r) => {
      const ratio = Number(r.returnQty || 0) / Number(r.invoiceQuantity || 1);
      return <span className="text-xs font-semibold">₹{Math.round(Number(r.totalAmount || 0) * ratio).toLocaleString()}</span>;
    }},
  ];

  // Value-only credit note lines: credit (taxable) per invoice line, GST at the line's rate.
  const lineGst = (r) => Math.round(Number(r.creditTaxable || 0) * Number(r.gstPercentage || 0)) / 100;
  const financialItemColumns = [
    { title: '#', width: 36, render: (_, __, i) => <span className="text-xs text-gray-400">{i + 1}</span> },
    { title: 'Product', render: (_, r) => <div className="flex items-center gap-2"><ProductImage src={r.productImage} size="sm" /><div className="min-w-0"><div className="truncate text-xs font-medium">{r.productName}</div><div className="text-[10px] text-gray-400">{r.productCode}{r.hsnCode ? ` · HSN ${r.hsnCode}` : ''}</div></div></div> },
    { title: 'Invoice qty × rate', width: 130, align: 'right', render: (_, r) => <span className="text-xs">{r.invoiceQuantity} {r.unit} × ₹{inr(r.rate)}</span> },
    { title: 'Invoice taxable', width: 110, align: 'right', render: (_, r) => <span className="text-xs">₹{inr(r.taxableAmount)}</span> },
    { title: 'Can credit', width: 100, align: 'right', render: (_, r) => <span className="text-xs text-gray-500">₹{inr(r.remainingCreditValue)}</span> },
    { title: 'Credit (taxable) ₹', width: 130, render: (_, r) => <InputNumber size="small" min={0} max={r.remainingCreditValue} precision={2} value={r.creditTaxable} onChange={v => updateReturnItem(r.key, 'creditTaxable', v || 0)} className="w-full" /> },
    { title: 'GST', width: 90, align: 'right', render: (_, r) => <span className="text-xs">{r.gstPercentage}% · ₹{inr(lineGst(r))}</span> },
    { title: 'Total', width: 90, align: 'right', render: (_, r) => <span className="text-xs font-semibold">₹{inr(Number(r.creditTaxable || 0) + lineGst(r))}</span> },
  ];
  const financialTaxable = returnItems.reduce((s, r) => s + Number(r.creditTaxable || 0), 0);
  const financialGst = returnItems.reduce((s, r) => s + lineGst(r), 0);

  const returnTotal = returnItems.filter(i => i.returnQty > 0).reduce((sum, item) => {
    const ratio = Number(item.returnQty || 0) / Number(item.invoiceQuantity || 1);
    return sum + Number(item.totalAmount || 0) * ratio;
  }, 0);
  // Same pro-rata basis as the total: the invoice line's taxable value and GST for the returned share.
  const shareOf = (field) => returnItems.filter(i => i.returnQty > 0).reduce((sum, item) => {
    const ratio = Number(item.returnQty || 0) / Number(item.invoiceQuantity || 1);
    return sum + Number(item[field] || 0) * ratio;
  }, 0);
  const returnTaxable = shareOf('taxableAmount');
  const returnGst = shareOf('gstAmount');

  return (
    <div>
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-purple-50 text-xl text-purple-600"><FileTextOutlined /></span>
          <div>
            <h1 className="m-0 text-xl font-bold text-gray-900">Credit Notes &amp; Sales Returns</h1>
            <p className="m-0 mt-0.5 text-sm text-gray-500">Return goods against a tax invoice, approve, and issue a GST credit note (Section 34)</p>
          </div>
        </div>
        <Space>
          <ModuleRecycleBin module="sales_return" title="Deleted Sales Returns" onRestore={fetchReturns} />
          <Button icon={<DownloadOutlined />} onClick={() => setGstrOpen(true)}>GSTR-1 Export</Button>
          <Button icon={<CalendarOutlined />} onClick={openGstSettings}>GSTR-9 Dates</Button>
          <Button type="primary" icon={<PlusOutlined />} style={{ background: '#7c3aed', borderColor: '#7c3aed' }} onClick={startNewReturn}>New Credit Note</Button>
        </Space>
      </div>

      {/* Key numbers */}
      <div className="mb-4 grid grid-cols-2 divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
        {[
          { label: 'Total', value: stats.total || 0, color: '#475569', icon: <UndoOutlined /> },
          { label: 'Pending approval', value: stats.draft || 0, color: '#d97706', icon: <WarningOutlined /> },
          { label: 'Credit issued', value: stats.creditIssued || 0, color: '#16a34a', icon: <CheckCircleOutlined /> },
          { label: 'Refund / Replacement', value: (stats.refundPending || 0) + (stats.replacementPending || 0), color: '#2563eb', icon: <RollbackOutlined /> },
          { label: 'Reversed / Cancelled', value: (stats.reversed || 0) + (stats.cancelled || 0), color: '#dc2626', icon: <CloseCircleOutlined /> },
          { label: 'Credit value', value: `₹${inr(stats.totalReturnValue)}`, color: '#7c3aed', icon: <FileTextOutlined /> },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3 px-5 py-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-base" style={{ color: s.color, backgroundColor: `${s.color}14` }}>{s.icon}</span>
            <div className="min-w-0"><div className="truncate text-xs font-medium text-gray-500">{s.label}</div><div className="truncate text-xl font-bold text-gray-900">{s.value}</div></div>
          </div>
        ))}
      </div>

      {/* List with filters */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <div className="flex flex-wrap gap-2">
            {[[undefined, 'All'], ['draft', 'Pending approval'], ['credit_issued', 'Credit issued'], ['refund_pending', 'Refund pending'], ['replacement_pending', 'Replacement pending'], ['reversed', 'Reversed'], ['cancelled', 'Cancelled']].map(([key, label]) => (
              <button key={label} type="button" onClick={() => { setStatusFilter(key); setPagination(p => ({ ...p, current: 1 })); }}
                className="cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition"
                style={statusFilter === key ? { background: '#0f2b5b', color: '#fff', borderColor: '#0f2b5b' } : { background: '#fff', color: '#374151', borderColor: '#e5e7eb' }}>
                {label}
              </button>
            ))}
          </div>
          <Space>
            <Input placeholder="Credit note, return, invoice, dealer..." prefix={<SearchOutlined className="text-gray-400" />}
              value={search} onChange={e => { setSearch(e.target.value); setPagination(p => ({ ...p, current: 1 })); }} className="w-64" allowClear />
            <Button icon={<ReloadOutlined />} onClick={() => { fetchReturns(); }} />
          </Space>
        </div>
        <div className="p-4">
          <Table columns={columns} dataSource={returns} rowKey="_id" loading={loading} size="middle" tableLayout="fixed"
            pagination={{ ...pagination, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}` }}
            onChange={pag => setPagination(p => ({ ...p, current: pag.current, pageSize: pag.pageSize }))} />
        </div>
      </div>

      {/* GSTR-1 export */}
      <Modal title="GSTR-1 export: credit notes (CDNR / CDNUR)" open={gstrOpen} onCancel={() => setGstrOpen(false)}
        onOk={downloadGstr1} okText="Download CSV" confirmLoading={gstrLoading} destroyOnHidden>
        <div className="space-y-3 pt-2">
          <div className="text-xs text-gray-500">Issued credit notes in the chosen period, one row per note per GST rate. Recipients with a GSTIN go under CDNR (table 9B), unregistered under CDNUR. Reversed and cancelled notes are left out.</div>
          <DatePicker.RangePicker className="w-full" value={gstrRange} onChange={(v) => setGstrRange(v || [])} format="DD/MM/YYYY" />
          <div className="text-[11px] text-gray-400">Leave empty to export all issued credit notes. Check the file with your CA before uploading to the GST portal.</div>
        </div>
      </Modal>

      {/* GSTR-9 filing dates */}
      <Modal title="GSTR-9 (annual return) filing dates" open={gstSettingsOpen} onCancel={() => setGstSettingsOpen(false)}
        onOk={saveGstSettings} okText="Save" confirmLoading={gstSaving} destroyOnHidden
        okButtonProps={{ disabled: !canEditGstSettings }}>
        <div className="space-y-3 pt-2">
          <div className="text-xs text-gray-500">
            Section 34(2): a GST credit note for an invoice must be issued by 30 November after that invoice's financial year,
            or by the date the annual return for that year is filed, whichever is earlier. Enter the filing date once GSTR-9 is filed.
          </div>
          {[...new Set([...recentFinancialYears(), ...Object.keys(annualReturnDates)])].sort().reverse().map((fy) => {
            const start = Number(fy.slice(0, 4));
            return (
              <div key={fy} className="grid grid-cols-[90px_1fr_auto] items-center gap-3">
                <span className="text-sm font-semibold text-gray-700">FY {fy}</span>
                <DatePicker className="w-full" format="DD/MM/YYYY" placeholder="Not filed yet" disabled={!canEditGstSettings}
                  value={gstDraft[fy] ? dayjs(gstDraft[fy]) : null}
                  disabledDate={(d) => d && d.isBefore(dayjs(`${start + 1}-04-01`))}
                  onChange={(d) => setGstDraft(prev => ({ ...prev, [fy]: d ? d.format('YYYY-MM-DD') : null }))} />
                <span className="text-[11px] text-gray-400">limit 30 Nov {start + 1}</span>
              </div>
            );
          })}
          {!canEditGstSettings && <div className="text-[11px] text-amber-700">Only an owner, admin or finance manager can change these dates.</div>}
        </div>
      </Modal>

      {/* Create Return Modal */}
      <Modal title="New Credit Note (Sales Return)" open={showCreate} onCancel={cancelNewReturn}
        width={1100} footer={null} destroyOnHidden>
        <div className="space-y-4 mt-4">
          {/* Note type and party */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">Credit note type *</label>
              <Select className="w-full" value={noteKind}
                onChange={(v) => { setNoteKind(v); if (v === 'financial' && adjustmentType === 'replacement') setAdjustmentType('credit_note'); loadPartyInvoices({ kind: v }); }}
                options={[
                  { value: 'goods_return', label: 'Goods returned (stock comes back)' },
                  { value: 'financial', label: 'Value only: rate difference / discount / excess charged' },
                ]} />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">Party *</label>
              <Select className="w-full" value={partyType}
                onChange={(v) => { setPartyType(v); setSelectedDealer(null); setRetailMobile(''); setDealerOrders([]); setSelectedOrder(null); setReturnItems([]); }}
                options={[{ value: 'dealer', label: 'Dealer' }, { value: 'retail', label: 'Retail / walk-in customer (by mobile)' }]} />
            </div>
          </div>
          {noteKind === 'financial' && (
            <div>
              <label className="text-xs text-gray-500 block mb-1">Reason (printed on the credit note)</label>
              <Select className="w-full" value={noteReason} onChange={setNoteReason} options={Object.entries(NOTE_REASON_LABELS).filter(([k]) => k !== 'sales_return').map(([value, label]) => ({ value, label }))} />
            </div>
          )}

          {partyType === 'retail' && (
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">Customer mobile (as on the invoice) *</label>
              <Input.Search inputMode="numeric" maxLength={10} placeholder="10-digit mobile" enterButton="Find invoices" loading={invoicesLoading}
                value={retailMobile} onChange={e => setRetailMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                onSearch={(v) => loadPartyInvoices({ dealer: null, mobile: v })} />
              {dealerOrders[0]?.buyerName && <div className="mt-2 rounded bg-green-50 p-2 text-sm text-green-700">Customer: <strong>{dealerOrders[0].buyerName}</strong>{dealerOrders[0].buyerGstin ? ` · GSTIN ${dealerOrders[0].buyerGstin}` : ' · Unregistered'}</div>}
            </div>
          )}

          {/* Dealer Search */}
          {partyType === 'dealer' && <div>
            <label className="text-sm font-semibold text-gray-700 block mb-1">Select Dealer *</label>
            <div className="relative">
              <Input prefix={<SearchOutlined className="text-gray-400" />} placeholder="Search dealer..."
                value={dealerSearch} onChange={e => { setDealerSearch(e.target.value); setShowDealerDropdown(true); }}
                onFocus={() => setShowDealerDropdown(true)} />
              {showDealerDropdown && dealerResults.length > 0 && (
                <div className="absolute z-20 w-full mt-1 bg-white border rounded-lg shadow-xl max-h-48 overflow-y-auto">
                  {dealerResults.map(d => (
                    <div key={d._id} className="px-4 py-2 hover:bg-orange-50 cursor-pointer border-b border-gray-50" onClick={() => handleSelectDealer(d)}>
                      <div className="text-sm font-medium">{d.businessName}</div>
                      <div className="text-xs text-gray-400">{d.dealerCode} · {d.mobile} · {d.city}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {selectedDealer && <div className="mt-2 text-sm text-green-700 bg-green-50 p-2 rounded">Selected: <strong>{selectedDealer.businessName}</strong> ({selectedDealer.dealerCode})</div>}
          </div>}

          {/* Select Order */}
          {dealerOrders.length > 0 && (
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-1">Against Tax Invoice *</label>
              <Select className="w-full" placeholder="Select the invoice..." loading={invoicesLoading}
                value={selectedOrder?.invoice} onChange={v => handleSelectOrder(dealerOrders.find(o => o.invoice === v)?._id)}
                options={dealerOrders.map(o => ({ value: o.invoice, label: `${o.invoiceNumber} — SO ${o.orderNumber} — ${new Date(o.invoiceDate).toLocaleDateString('en-IN')} — ₹${(o.grandTotal || 0).toLocaleString()}` }))} />
            </div>
          )}

          {/* GST time limit for this invoice (Section 34(2)) */}
          {selectedOrder?.invoiceDate && (() => {
            const info = deadlineInfo(selectedOrder.invoiceDate, annualReturnDates);
            if (!info) return null;
            const why = info.basis === 'annual_return' ? ` (GSTR-9 for FY ${info.fy} filed on this date)` : '';
            const text = `Invoice ${selectedOrder.invoiceNumber} dated ${fmtDate(selectedOrder.invoiceDate)}: GST credit note must be issued by ${fmtDate(info.deadline)}${why}`;
            if (info.expired) return <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"><WarningOutlined className="mr-1" />{text}. That date has passed, so GST cannot be reduced through this credit note; issue it as a commercial (non-GST) adjustment and confirm with your CA.</div>;
            if (info.soon) return <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"><WarningOutlined className="mr-1" />{text} ({info.days} day{info.days === 1 ? '' : 's'} left).</div>;
            return <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">{text}.</div>;
          })()}

          {/* Return Items */}
          {returnItems.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <Table columns={noteKind === 'financial' ? financialItemColumns : returnItemColumns} dataSource={returnItems} rowKey="key" size="small" pagination={false} scroll={{ x: 1000 }} />
            </div>
          )}

          {/* Bottom section */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500 block mb-1">Adjustment Type</label>
                <Select value={adjustmentType} onChange={v => setAdjustmentType(v)} className="w-full"
                  options={[
                    { value: 'credit_note', label: 'Credit Note (adjust against invoice / account)' },
                    { value: 'refund', label: 'Refund (pending settlement)' },
                    ...(noteKind === 'financial' ? [] : [{ value: 'replacement', label: 'Replacement (pending fulfilment)' }]),
                  ]} />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Remarks</label>
                <Input.TextArea rows={3} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Return remarks..." />
              </div>
            </div>
            <div className="bg-gray-50 rounded-lg p-4 border">
              <div className="space-y-2 text-sm">
                {noteKind === 'financial' ? (
                  <>
                    <div className="flex justify-between"><span className="text-gray-500">Lines credited</span><span className="font-medium">{returnItems.filter(i => Number(i.creditTaxable) > 0).length}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Taxable value</span><span className="font-medium">₹{inr(financialTaxable)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">GST to reverse</span><span className="font-medium">₹{inr(financialGst)}</span></div>
                    <Divider className="my-1" />
                    <div className="flex justify-between text-base font-bold"><span>Credit Note Value</span><span className="text-purple-600">₹{inr(financialTaxable + financialGst)}</span></div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between"><span className="text-gray-500">Items to Return</span><span className="font-medium">{returnItems.filter(i => i.returnQty > 0).length}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Total Qty</span><span className="font-medium">{returnItems.reduce((s, i) => s + (i.returnQty || 0), 0)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">Taxable value</span><span className="font-medium">₹{inr(returnTaxable)}</span></div>
                    <div className="flex justify-between"><span className="text-gray-500">GST to reverse</span><span className="font-medium">₹{inr(returnGst)}</span></div>
                    <Divider className="my-1" />
                    <div className="flex justify-between text-base font-bold"><span>Return Value</span><span className="text-purple-600">₹{Math.round(returnTotal).toLocaleString()}</span></div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button onClick={cancelNewReturn}>Cancel</Button>
            <Tooltip title="Saved as draft. Approving it updates stock, posts to the dealer ledger and issues the credit note number.">
              <Button type="primary" onClick={handleCreateReturn} loading={createLoading} style={{ background: '#7c3aed', borderColor: '#7c3aed' }}>Save Draft</Button>
            </Tooltip>
          </div>
        </div>
      </Modal>

      {/* View Return Detail Modal */}
      {viewReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setViewReturn(null)}>
          <div className="fixed inset-0 bg-black/40" />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex justify-between items-center z-10">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Sales Return Details</h2>
                <p className="text-sm text-gray-500 mt-0.5">{viewReturn.returnNumber}</p>
              </div>
              <div className="flex items-center gap-3">
                <Button size="small" icon={<PrinterOutlined />} onClick={() => { if (!printCreditNote(viewReturn)) message.warning('Allow pop-ups for this site to print.'); }}>
                  {viewReturn.creditNoteNumber ? 'Print Credit Note' : 'Print Draft'}
                </Button>
                <Tag color={STATUS_COLORS[viewReturn.status]} className="text-sm px-3 py-0.5">{STATUS_LABELS[viewReturn.status] || viewReturn.status?.replace(/_/g, ' ')}</Tag>
                <span className="cursor-pointer text-gray-400 hover:text-gray-700 text-xl" onClick={() => setViewReturn(null)}>✕</span>
              </div>
            </div>
            <div className="p-6 space-y-5">
              {/* Dealer & Order Info */}
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><span className="text-gray-500">Dealer:</span> <span className="font-medium">{viewReturn.dealerName || viewReturn.dealer?.businessName || '-'}</span></div>
                  <div><span className="text-gray-500">Dealer Code:</span> <span className="font-medium">{viewReturn.dealerCode || viewReturn.dealer?.dealerCode || '-'}</span></div>
                  <div><span className="text-gray-500">Against Invoice:</span> <span className="font-medium font-mono text-blue-600">{viewReturn.invoiceNumber || '-'}</span>{viewReturn.invoice?.invoiceDate ? <span className="text-gray-400"> · {fmtDate(viewReturn.invoice.invoiceDate)}</span> : null}</div>
                  <div><span className="text-gray-500">Recipient GSTIN:</span> <span className="font-medium">{viewReturn.invoice?.buyerGstin || viewReturn.dealer?.gstin || 'Unregistered'}</span></div>
                  <div><span className="text-gray-500">GST deadline:</span> <span className={deadlineInfo(viewReturn.invoice?.invoiceDate, annualReturnDates)?.expired ? 'font-medium text-red-600' : 'font-medium'}>{fmtDate(deadlineInfo(viewReturn.invoice?.invoiceDate, annualReturnDates)?.deadline)}</span></div>
                  <div><span className="text-gray-500">Return Date:</span> <span className="font-medium">{viewReturn.returnDate ? new Date(viewReturn.returnDate).toLocaleDateString('en-IN') : '-'}</span></div>
                  <div><span className="text-gray-500">Adjustment Type:</span> <span className="font-medium capitalize">{viewReturn.adjustmentType?.replace(/_/g, ' ') || 'Credit Note'}</span></div>
                  <div><span className="text-gray-500">Credit Note #:</span> <span className={viewReturn.status === 'reversed' ? 'font-medium text-red-600' : 'font-medium text-green-600'}>{viewReturn.creditNoteNumber || '-'}{viewReturn.creditNoteNumber && viewReturn.status === 'reversed' ? ' (historical, reversed)' : ''}</span></div>
                </div>
              </div>

              {/* Return Items */}
              <div>
                <h3 className="text-sm font-semibold text-gray-600 mb-2">Returned Items ({viewReturn.items?.length || 0})</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100"><tr>
                      <th className="px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Image</th>
                      <th className="px-3 py-2 text-left">Product</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-left">Reason</th>
                      <th className="px-3 py-2 text-left">Condition</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr></thead>
                    <tbody>
                      {viewReturn.items?.map((item, idx) => {
                        const taxable = (item.returnQty || item.quantity || 0) * (item.rate || 0);
                        const gst = (taxable * (item.gstPercentage || 0)) / 100;
                        return (
                          <tr key={idx} className="border-t">
                            <td className="px-3 py-2">{idx + 1}</td>
                            <td className="px-3 py-2"><ProductImage src={item.productImage || item.product?.images?.[0] || item.images?.[0]} size="md" /></td>
                            <td className="px-3 py-2">
                              <div className="font-medium">{item.productName}</div>
                            <div className="text-gray-400">{item.productCode} {item.shade ? `· ${item.shade}` : ''}</div>
                              <div className="text-[10px] text-gray-400">SO line: {item.salesOrderItem || 'legacy/unlinked'} · Context: {item.returnContext || 'legacy_invoice'}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-medium">{item.returnQty || item.quantity || 0} {item.unit}</td>
                            <td className="px-3 py-2 text-right">₹{(item.rate || 0).toLocaleString()}</td>
                            <td className="px-3 py-2"><Tag color="default">{REASON_LABELS[item.reason] || item.reason || '-'}</Tag></td>
                            <td className="px-3 py-2"><Tag color={CONDITION_COLORS[item.condition] || 'default'}>{item.condition || '-'}</Tag></td>
                            <td className="px-3 py-2 text-right font-semibold">₹{Number(item.totalAmount || 0).toLocaleString()}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals */}
              <div className="bg-purple-50 rounded-lg p-4">
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {(() => {
                    const t = creditNoteTaxes(viewReturn);
                    return (
                      <>
                        <div className="flex justify-between"><span className="text-gray-600">Taxable value:</span><span className="font-medium">₹{inr(viewReturn.subtotal || t.taxable)}</span></div>
                        <div className="flex justify-between"><span className="text-gray-600">GST total:</span><span className="font-medium">₹{inr(viewReturn.totalTax || t.gst)}</span></div>
                        {t.inter
                          ? <div className="flex justify-between"><span className="text-gray-600">IGST:</span><span className="font-medium">₹{inr(t.igst)}</span></div>
                          : <>
                            <div className="flex justify-between"><span className="text-gray-600">CGST:</span><span className="font-medium">₹{inr(t.cgst)}</span></div>
                            <div className="flex justify-between"><span className="text-gray-600">SGST:</span><span className="font-medium">₹{inr(t.sgst)}</span></div>
                          </>}
                      </>
                    );
                  })()}
                  <div className="col-span-2 border-t pt-2 mt-1 flex justify-between text-base font-bold"><span>Grand Total:</span><span className="text-purple-700">₹{(viewReturn.grandTotal || 0).toLocaleString()}</span></div>
                </div>
              </div>

              {/* Remarks */}
              {viewReturn.remarks && (
                <div className="bg-yellow-50 rounded-lg p-3"><span className="text-xs font-semibold text-gray-600">Remarks:</span><p className="text-sm mt-1">{viewReturn.remarks}</p></div>
              )}

              {/* Meta */}
              <div className="text-xs text-gray-400 flex gap-4 pt-2 border-t">
                <span>Created: {viewReturn.createdAt ? new Date(viewReturn.createdAt).toLocaleDateString('en-IN') : '-'}</span>
                <span>By: {viewReturn.createdBy?.name || '-'}</span>
                {viewReturn.approvalDate && <span>Approved: {new Date(viewReturn.approvalDate).toLocaleDateString('en-IN')}{viewReturn.approvedBy?.name ? ` by ${viewReturn.approvedBy.name}` : ''}</span>}
                {viewReturn.reversedAt && <span className="text-red-500">Reversed: {new Date(viewReturn.reversedAt).toLocaleDateString('en-IN')}{viewReturn.reversalReason ? ` · ${viewReturn.reversalReason}` : ''}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesReturnPage;
