import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Col, DatePicker, Input, InputNumber, Modal, Popover, Row, Select, Space, Table, Tooltip, message } from 'antd';
import {
  AppstoreAddOutlined, DeleteOutlined, EnvironmentOutlined, PlusOutlined, ReloadOutlined,
  QuestionCircleOutlined, ShopOutlined, SnippetsOutlined, WhatsAppOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import masterService from '../../services/masterService.js';
import salesService from '../../services/salesService.js';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import QuotationProductBrowser from '../../components/sales/QuotationProductBrowser.jsx';
import FreightRatesModal from '../../components/sales/FreightRatesModal.jsx';
import financeService from '../../services/financeService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { fetchProductDetails, packOf } from '../../utils/productPack.js';

// One consistent section card: header row (title + optional actions) and a body.
const Section = ({ title, extra, flush = false, className = '', children }) => (
  <section className={`rounded-lg border border-gray-200 bg-white shadow-sm ${className}`}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
      <h3 className="m-0 text-sm font-semibold text-gray-800">{title}</h3>
      {extra}
    </header>
    <div className={flush ? '' : 'p-4'}>{children}</div>
  </section>
);

const FieldLabel = ({ htmlFor, children }) => (
  <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-gray-600">{children}</label>
);

const activeType = (item) => item?.isActive !== false && item?.status !== 'inactive';
const finiteNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const priceText = (value) => `₹${finiteNumber(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (value) => `₹${finiteNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const validityPresets = () => [7, 15, 30, 45, 60, 90].map((days) => ({
  label: `${days} days from today`,
  value: dayjs().add(days, 'day').endOf('day'),
}));
// Default validity: 24 hours after the lead was assigned to the executive, else 24 hours from now.
// A lead assigned more than a day ago would already be expired, so that falls back to now + 24 hours.
const defaultValidUntil = (assignedAt) => {
  const assigned = assignedAt ? dayjs(assignedAt) : null;
  const until = (assigned && assigned.isValid() ? assigned : dayjs()).add(24, 'hour');
  return (until.isAfter(dayjs()) ? until : dayjs().add(24, 'hour')).toISOString();
};
const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const isBoxUnit = (item) => /box/i.test(item.unit || '');
// Pack values for a line, as numbers (null when unknown). `packOf` reads every field name
// the product can arrive with; see utils/productPack.js.
const linePack = (product, fallback = {}) => {
  const pack = packOf(product);
  return {
    sqftPerBox: pack.sqftPerBox || Number(fallback.sqftPerBox) || null,
    piecesPerBox: pack.pcsPerBox || Number(fallback.piecesPerBox) || null,
  };
};
// Box price shown in "Price / Box": the MRP, else the resolved selling rate. Per sq.ft and
// per piece prices are this divided by SQFT / BOX and PCS / BOX.
const boxPriceOf = (item) => {
  const mrp = Number(item.mrp || 0);
  if (mrp > 0) return mrp;
  const rate = Number(item.manualRate ?? item.effectiveRate ?? 0);
  return rate > 0 ? rate : 0;
};
const perSqftOf = (item) => {
  const price = boxPriceOf(item);
  return price > 0 && Number(item.sqftPerBox) > 0 ? round2(price / Number(item.sqftPerBox)) : null;
};
const perPcOf = (item) => {
  const price = boxPriceOf(item);
  return price > 0 && Number(item.piecesPerBox) > 0 ? round2(price / Number(item.piecesPerBox)) : null;
};
// Billed quantity is always in the product unit (boxes). Sq.ft is derived: boxes x sqftPerBox.
const hasSqft = (item) => isBoxUnit(item) && Number(item.sqftPerBox) > 0;
const sqftOf = (item) => (hasSqft(item) ? round2(Number(item.quantity || 0) * item.sqftPerBox) : null);
const qtyText = (item) => {
  const boxes = Number(item.quantity || 0);
  const sqft = sqftOf(item);
  return sqft === null ? `${boxes} ${item.unit || 'Unit'}` : `${boxes} box (${sqft} sq.ft)`;
};
// Small "Enquiry" button on a quotation line: asks accounts to share this product's details.
const LineEnquiryButton = ({ item, customerName, leadId }) => {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await financeService.createProductEnquiry({
        productId: productIdOf(item),
        quantity: Number(item.quantity) || undefined,
        sqft: sqftOf(item) || undefined,
        leadId: leadId || undefined,
        customerName: customerName || undefined,
        note: note.trim() || undefined,
      });
      message.success('Enquiry sent to accounts');
      setSent(true);
      setOpen(false);
      setNote('');
      setTimeout(() => setSent(false), 30 * 60 * 1000);
    } catch (error) {
      if (error?.response?.status === 409) {
        message.info('Already sent');
        setSent(true);
        setOpen(false);
      } else {
        message.error(error?.response?.data?.message || 'Could not send the enquiry.');
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover
      open={open && !sent}
      onOpenChange={(next) => setOpen(next)}
      trigger="click"
      title="Product enquiry to accounts"
      content={(
        <div className="w-60">
          <Input.TextArea
            rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional), e.g. customer asking availability / best price"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button size="small" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="small" type="primary" loading={busy} onClick={send}>Send</Button>
          </div>
        </div>
      )}
    >
      {/* A plain button: the executive only asks accounts; WhatsApp is the accountant's step. */}
      <Button size="small" icon={<QuestionCircleOutlined />} disabled={sent}>
        {sent ? 'Already sent' : 'Enquiry'}
      </Button>
    </Popover>
  );
};
// Sq.ft input: keeps what is being typed locally, commits whole boxes on every change,
// and shows the area the boxes actually cover once editing ends.
const SqftInput = ({ item, disabled, onBoxes }) => {
  const [draft, setDraft] = useState(null);
  const covered = sqftOf(item);
  const boxesFor = (sqft) => Math.max(1, Math.ceil(round2(sqft) / item.sqftPerBox - 1e-9));
  return (
    <div>
      <InputNumber
        size="small"
        style={{ width: 90 }}
        min={0.01}
        step={0.5}
        precision={draft === null ? 2 : undefined}
        value={draft === null ? covered : draft}
        disabled={disabled}
        aria-label="Quantity in sq.ft"
        onFocus={() => setDraft(covered)}
        onBlur={() => setDraft(null)}
        onChange={(value) => {
          if (value === null || value === undefined) { setDraft(null); return; }
          setDraft(value);
          onBoxes(boxesFor(value));
        }}
      />
      {draft !== null && draft !== covered ? <div className="mt-0.5 text-[10px] text-gray-400">= {boxesFor(draft)} box</div> : null}
    </div>
  );
};
const enquiryText = ({ lines, customerName, branchName }) => [
  'Product enquiry',
  ...(customerName ? [`Customer: ${customerName}`] : []),
  ...(branchName ? [`Branch: ${branchName}`] : []),
  '',
  ...lines.map((item, index) => {
    const parts = [
      item.productName,
      item.productCode && `Code: ${item.productCode}`,
      item.tileSize && `Size: ${item.tileSize}`,
      item.finish && `Finish: ${item.finish}`,
      item.brandName && `Brand: ${item.brandName}`,
      `Qty: ${qtyText(item)}`,
    ].filter(Boolean);
    return `${index + 1}. ${parts.join(' — ')}`;
  }),
].join('\n');
const openWhatsAppEnquiry = (details) => {
  window.open(`https://wa.me/?text=${encodeURIComponent(enquiryText(details))}`, '_blank', 'noopener,noreferrer');
};
// Last 6-digit Indian pincode in a free-text address ("..., Bangalore, 560066").
const pincodeIn = (text) => {
  const found = String(text || '').match(/(?<!\d)[1-9]\d{5}(?!\d)/g);
  return found ? found[found.length - 1] : '';
};
const productIdOf = (item) => item.product?._id || item.product || item.productId || item._id;
const rowsOf = (response) => {
  if (Array.isArray(response?.data)) return response.data;
  return response?.data?.items || response?.data?.rows || response?.data?.products || [];
};
const summaryOf = (response) => {
  const data = response?.data || {};
  return data.summary || data.totals || response?.summary || data;
};

// leadPrefill: { leadId, leadNumber, name, phone, address, email } opens it as a walk-in quotation for a CRM lead.
// editQuotation: a saved draft quotation to change and update (instead of creating a new one).
const AuthoritativeQuotationModal = ({ open, onClose, onSuccess, dealerOrderRequestId = null, leadPrefill = null, editQuotation = null, allowRateOverride = true }) => {
  const editMode = Boolean(editQuotation?._id);
  // Max discount % set on this user in User Management (null = no limit). The backend
  // enforces it on save; capping the inputs here just stops the user typing past it.
  const { user, activeBranch, refreshUser } = useAuth();
  // The signed-in user is cached from login. If the limit was set or changed in User Management
  // after this session started, the cached copy lacks it, so re-read /auth/me when the form opens.
  useEffect(() => {
    if (open && user?.role === 'sales_executive') refreshUser?.().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const discountLimit = !['owner', 'super_admin'].includes(user?.role)
    && user?.maxDiscountPercent !== null && user?.maxDiscountPercent !== undefined
    ? Number(user.maxDiscountPercent)
    : null;
  const percentMax = discountLimit ?? 100;
  // A sales executive with no maximum set has no discount approved (the server rejects any discount for them).
  const discountDisabled = (user?.role === 'sales_executive' && discountLimit === null) || percentMax <= 0;
  const noDiscountTip = 'No discount approved for you';
  const [locationText, setLocationText] = useState('');
  const [locationState, setLocationState] = useState({ status: 'idle' });
  const [freightEditing, setFreightEditing] = useState(false);
  const locationRequest = useRef(0);
  const locationSkipRef = useRef('');
  const locationOkRef = useRef(false);
  locationOkRef.current = locationState.status === 'ok';
  // Toolbar controls above the items table: one discount %, one price unit, applied to every line.
  const [lineDiscount, setLineDiscount] = useState(0);
  const [discountDraft, setDiscountDraft] = useState(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeAdding, setCodeAdding] = useState(false);
  const [dealerTypes, setDealerTypes] = useState([]);
  const [dealerType, setDealerType] = useState(undefined);
  const [scope, setScope] = useState('dealer');
  const [dealers, setDealers] = useState([]);
  const [dealerSearch, setDealerSearch] = useState('');
  const [selectedDealer, setSelectedDealer] = useState(null);
  const [dealerLoading, setDealerLoading] = useState(false);
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '', email: '' });
  // Delivery location -> freight. The pincode follows the address/dealer until staff type one.
  const [deliveryPincode, setDeliveryPincode] = useState('');
  const [pincodeTouched, setPincodeTouched] = useState(false);
  // Once staff type a freight amount it is theirs; the auto value no longer overwrites it.
  const [freightManual, setFreightManual] = useState(false);
  const freightManualRef = useRef(false);
  freightManualRef.current = freightManual;
  const [freightAuto, setFreightAuto] = useState({ status: 'idle' });
  const freightRequest = useRef(0);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({});
  const [pricing, setPricing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sourceDealerOrderRequest, setSourceDealerOrderRequest] = useState(null);
  const [sourceRequestNumber, setSourceRequestNumber] = useState('');
  const [prefillLoading, setPrefillLoading] = useState(false);
  const [prefillError, setPrefillError] = useState('');
  const [prefillNeedsPreview, setPrefillNeedsPreview] = useState(false);
  const [alreadyLinkedQuotation, setAlreadyLinkedQuotation] = useState(null);
  const [form, setForm] = useState({
    quotationDate: dayjs().format('YYYY-MM-DD'), validUntil: defaultValidUntil(),
    freightCharges: 0, loadingCharges: 0, installationCharges: 0, otherCharges: 0,
    remarks: '', termsAndConditions: 'Prices are subject to change. GST extra as applicable.',
    discountPercent: 0,
  });
  const pricingTimer = useRef(null);
  const previewRequest = useRef(0);
  const prefillRequest = useRef(0);
  const requestMode = Boolean(dealerOrderRequestId);

  const selectedType = dealerTypes.find((type) => type._id === dealerType);
  const targetReady = scope === 'walk_in' ? Boolean(customer.name.trim()) : Boolean(selectedDealer?._id);
  const target = useMemo(() => ({
    scope,
    ...(dealerType ? { dealerType } : {}),
    ...(selectedDealer?._id ? { dealer: selectedDealer._id } : {}),
  }), [scope, dealerType, selectedDealer]);
  const pricingLabel = scope === 'walk_in'
    ? `Walk-in retail · ${customer.name || 'customer name required'}`
    : selectedDealer
      ? `${selectedDealer.businessName} · ${selectedDealer.dealerType?.pricingTier || selectedType?.pricingTier || 'configured tier'}`
      : `${selectedType?.name || 'Dealer'} · select a registered customer`;

  useEffect(() => {
    if (!open) return;
    masterService.getDealerTypes({ limit: 200 }).then((response) => {
      if (response.success) {
        const types = (response.data || []).filter(activeType);
        setDealerTypes(types);
        // A lead quotation is walk-in retail and an edit keeps its own type; do not switch to the first dealer type.
        setDealerType((current) => current || (leadPrefill || editQuotation ? current : types[0]?._id));
      }
    }).catch((error) => message.error(error.message || 'Failed to load Dealer Types'));
  }, [open, leadPrefill]);
  // Edit: load the saved quotation (customer, lines, discounts, charges) back into the form.
  useEffect(() => {
    if (!open || !editQuotation?._id) return;
    const q = editQuotation;
    const dealer = q.dealer && typeof q.dealer === 'object' ? q.dealer : (q.dealer ? { _id: q.dealer } : null);
    if (dealer) {
      const nextDealer = { ...dealer, businessName: dealer.businessName || q.dealerName, dealerCode: dealer.dealerCode || q.dealerCode };
      setScope('dealer');
      setDealerType(q.dealerType?._id || q.dealerType || dealer.dealerType?._id || dealer.dealerType);
      setDealers([nextDealer]);
      setSelectedDealer(nextDealer);
    } else {
      setScope('walk_in');
      setDealerType(undefined);
      setSelectedDealer(null);
    }
    setCustomer({ name: q.customerName || q.dealerName || '', phone: q.customerPhone || '', address: q.customerAddress || '', email: q.customerEmail || '' });
    // A saved quotation keeps its freight exactly as saved; staff can recalculate on purpose.
    setFreightManual(true);
    setDeliveryPincode(q.deliveryPincode || pincodeIn(q.customerAddress));
    setPincodeTouched(Boolean(q.deliveryPincode));
    setItems((q.items || []).map((item, index) => {
      const quantity = Number(item.quantity || 1);
      // Pack info from the populated product, then the line itself, then the saved sq.ft / pieces.
      const pack = linePack(item.product, linePack(item, {
        sqftPerBox: item.sqft && /box/i.test(item.unit || '') ? Math.round((item.sqft / quantity) * 100) / 100 : null,
        piecesPerBox: item.pieces && /box/i.test(item.unit || '') ? Math.round(item.pieces / quantity) : null,
      }));
      return {
        key: `edit-${q._id}-${index}-${productIdOf(item)}`,
        product: productIdOf(item),
        productName: item.productName,
        productCode: item.productCode,
        productImage: item.productImage || '',
        unit: item.unit || 'Unit',
        quantity,
        sqft: item.sqft || null,
        ...pack,
        mrp: Number(item.product?.mrp || item.mrp || 0),
        tileSize: item.product?.tileSize || '',
        finish: item.product?.finish || '',
        brandName: item.product?.brand?.name || '',
        priceUnit: 'unit',
        stockAvailable: Number(item.stockAtQuotation || 0),
        stockAtQuotation: Number(item.stockAtQuotation || 0),
        manualRate: item.pricingSnapshot?.source === 'manual' ? Number(item.rate) : null,
        staffDiscountType: item.staffDiscountType === 'flat' ? 'flat' : 'percent',
        staffDiscountValue: Number(item.staffDiscountValue || 0),
        baseRate: Number(item.pricingSnapshot?.baseRate || item.rate || 0),
        effectiveRate: Number(item.pricingSnapshot?.effectiveRate || 0),
        minimumSellingRate: Number(item.pricingSnapshot?.minimumSellingRate || 0),
        source: 'Resolving current pricing…',
        pricingPending: true,
      };
    }));
    setForm({
      quotationDate: dayjs(q.quotationDate).format('YYYY-MM-DD'),
      validUntil: dayjs(q.validUntil || dayjs(q.quotationDate).add(30, 'day')).toISOString(),
      freightCharges: Number(q.freightCharges || 0),
      loadingCharges: Number(q.loadingCharges || 0),
      installationCharges: Number(q.installationCharges || 0),
      otherCharges: Number(q.otherCharges || 0),
      remarks: q.remarks || '',
      termsAndConditions: q.termsAndConditions || '',
      discountPercent: Number(q.discountPercent || 0),
    });
    // Saved delivery location: show it, but keep the saved freight until the executive pastes a new one.
    const saved = q.deliveryLocation;
    if (saved && Number.isFinite(Number(saved.lat)) && Number.isFinite(Number(saved.lng))) {
      const shown = saved.text || `${saved.lat}, ${saved.lng}`;
      locationSkipRef.current = shown;
      setLocationText(shown);
      setLocationState({
        status: 'ok', lat: Number(saved.lat), lng: Number(saved.lng), distanceKm: Number(q.deliveryDistanceKm || 0),
        freight: Number(q.freightCharges || 0), method: q.freightMethod || 'straight_line_estimate',
      });
    }
    setPrefillNeedsPreview(true);
  }, [open, editQuotation]);
  useEffect(() => {
    if (!open || !leadPrefill) return;
    // Valid for 24 hours from when the lead was assigned to the executive.
    setForm((current) => ({ ...current, validUntil: defaultValidUntil(leadPrefill.assignedAt) }));
    setScope('walk_in');
    setDealerType(undefined);
    setSelectedDealer(null);
    setCustomer({
      name: leadPrefill.name || '',
      phone: leadPrefill.phone || '',
      address: leadPrefill.address || '',
      email: leadPrefill.email || '',
    });
  }, [open, leadPrefill]);

  useEffect(() => {
    if (!open || !dealerOrderRequestId) return undefined;
    const requestId = ++prefillRequest.current;
    setPrefillLoading(true);
    setPrefillError('');
    setAlreadyLinkedQuotation(null);
    Promise.all([
      salesService.getDealerOrderRequestQuotationPrefill(dealerOrderRequestId),
      salesService.getDealerOrderRequest(dealerOrderRequestId),
    ]).then(([prefillResponse, detailResponse]) => {
      if (requestId !== prefillRequest.current) return;
      if (prefillResponse.alreadyLinked) {
        setAlreadyLinkedQuotation(prefillResponse.data?.quotation || {});
        setSourceRequestNumber(prefillResponse.data?.request?.requestNumber || detailResponse.data?.requestNumber || '');
        return;
      }
      if (!prefillResponse.success || !detailResponse.success) throw new Error('Could not load the approved request.');
      const prefill = prefillResponse.data?.quotation;
      const request = detailResponse.data;
      if (!prefill || !request?.dealer) throw new Error('The approved request returned incomplete quotation details.');
      const dealerSnapshot = request.dealerSnapshot || {};
      const nextDealer = {
        ...request.dealer,
        businessName: request.dealer.businessName || dealerSnapshot.businessName,
        dealerCode: request.dealer.dealerCode || dealerSnapshot.dealerCode,
        mobile: request.dealer.mobile || dealerSnapshot.mobile,
        address: dealerSnapshot.address || request.dealer.address || '',
      };
      const nextDealerType = nextDealer.dealerType?._id || nextDealer.dealerType;
      const snapshots = new Map((request.items || []).map(item => [String(productIdOf(item)), item]));
      const nextItems = (prefill.items || []).map((item, index) => {
        const snapshot = snapshots.get(String(productIdOf(item))) || {};
        const pack = linePack(snapshot, linePack(snapshot.product));
        return {
          key: `request-${dealerOrderRequestId}-${productIdOf(item)}-${index}`,
          product: productIdOf(item),
          productName: snapshot.productName || snapshot.productCode || 'Product',
          productCode: snapshot.productCode || '',
          productImage: snapshot.productImage || '',
          unit: snapshot.unit || 'Unit',
          quantity: Number(item.quantity),
          ...pack,
          sqft: pack.sqftPerBox ? Math.round(Number(item.quantity) * pack.sqftPerBox * 100) / 100 : null,
          stockAvailable: 0,
          manualRate: null,
          baseRate: 0,
          effectiveRate: 0,
          minimumSellingRate: 0,
          source: 'Resolving current server pricing…',
          pricingPending: true,
        };
      });
      setScope('dealer');
      setDealerType(nextDealerType);
      setDealers([nextDealer]);
      setSelectedDealer(nextDealer);
      setCustomer({ name: nextDealer.businessName || '', phone: nextDealer.mobile || '', address: nextDealer.address || '' });
      setItems(nextItems);
      setSummary({});
      setSourceDealerOrderRequest(prefill.sourceDealerOrderRequest || dealerOrderRequestId);
      setSourceRequestNumber(prefillResponse.data?.request?.requestNumber || request.requestNumber || '');
      setForm(current => ({ ...current, remarks: prefill.remarks || '' }));
      setPrefillNeedsPreview(true);
    }).catch((error) => {
      if (requestId === prefillRequest.current) setPrefillError(error.message || 'Could not load request prefill.');
    }).finally(() => {
      if (requestId === prefillRequest.current) setPrefillLoading(false);
    });
    return () => { prefillRequest.current += 1; };
  }, [open, dealerOrderRequestId]);

  useEffect(() => {
    if (!open || scope !== 'dealer' || !dealerType) { setDealers([]); return undefined; }
    const timer = setTimeout(async () => {
      setDealerLoading(true);
      try {
        const response = await salesService.searchDealers({
          q: dealerSearch || '', page: 1, limit: 50, dealerType,
          pricingTier: selectedType?.pricingTier,
        });
        if (response.success) {
          const result = response.data || [];
          setDealers(result.filter((dealer) => (dealer.dealerType?._id || dealer.dealerType) === dealerType));
        }
      } catch (error) { message.error(error.message || 'Dealer search failed'); }
      finally { setDealerLoading(false); }
    }, dealerSearch ? 300 : 0);
    return () => clearTimeout(timer);
  }, [open, scope, dealerType, selectedType?.pricingTier, dealerSearch]);

  const minimalItems = (source) => source.map((item) => ({
    product: productIdOf(item),
    unit: item.unit,
    quantity: Number(item.quantity || 1),
    sqft: item.sqft || undefined,
    ...(item.manualRate != null ? { manualRate: Number(item.manualRate) } : {}),
    staffDiscountType: item.staffDiscountType === 'flat' ? 'flat' : 'percent',
    staffDiscountValue: Number(item.staffDiscountValue || 0),
  }));

  const mergePreview = (source, response) => {
    const resolvedRows = rowsOf(response);
    return source.map((item, index) => {
      const resolved = resolvedRows.find((row) => String(productIdOf(row)) === String(productIdOf(item))) || resolvedRows[index] || {};
      const pricingSnapshot = resolved.pricingSnapshot || {};
      return {
        ...item,
        baseRate: Number(resolved.baseRate ?? pricingSnapshot.baseRate ?? resolved.configuredRate ?? item.baseRate ?? 0),
        effectiveRate: Number(resolved.effectiveRate ?? pricingSnapshot.effectiveRate ?? resolved.finalRate ?? resolved.rate ?? item.effectiveRate ?? 0),
        minimumSellingRate: Number(resolved.minimumSellingRate ?? pricingSnapshot.minimumSellingRate ?? item.minimumSellingRate ?? 0),
        belowMinimum: Boolean(resolved.belowMinimum ?? pricingSnapshot.belowMinimum),
        source: resolved.sourceName || resolved.source || pricingSnapshot.sourceName || pricingSnapshot.source || resolved.priceSource || item.source || 'Server pricing',
        lineSubtotal: Number(resolved.lineSubtotal ?? resolved.taxableAmount ?? resolved.subtotal ?? item.lineSubtotal ?? 0),
        taxAmount: Number(resolved.taxAmount ?? resolved.gstAmount ?? item.taxAmount ?? 0),
        lineTotal: Number(resolved.lineTotal ?? resolved.totalAmount ?? resolved.total ?? item.lineTotal ?? 0),
        pricingMessage: resolved.message || resolved.validationMessage || '',
        staffDiscountPerUnit: Number(resolved.staffDiscountPerUnit || 0),
        pricingPending: false,
      };
    });
  };

  const previewAll = useCallback(async (source, showError = true, markPending = true) => {
    if (!source.length) { setSummary({}); return source; }
    const requestId = ++previewRequest.current;
    setPricing(true);
    if (markPending) {
      setItems((current) => current.map((item) => ({ ...item, pricingPending: true })));
    }
    try {
      const response = await salesService.previewQuotationPricing({
        ...target,
        customerName: scope === 'walk_in' ? customer.name || undefined : undefined,
        customerPhone: scope === 'walk_in' ? customer.phone || undefined : undefined,
        customerAddress: scope === 'walk_in' ? customer.address || undefined : undefined,
        quotationDate: form.quotationDate,
        freightCharges: Number(form.freightCharges || 0),
        loadingCharges: Number(form.loadingCharges || 0),
        installationCharges: Number(form.installationCharges || 0),
        otherCharges: Number(form.otherCharges || 0),
        discountPercent: Number(form.discountPercent || 0),
        items: minimalItems(source),
      });
      if (!response.success) throw new Error(response.message || 'Pricing preview failed');
      const merged = mergePreview(source, response);
      if (requestId !== previewRequest.current) return source;
      setItems(merged);
      setSummary(summaryOf(response));
      return merged;
    } catch (error) {
      if (requestId === previewRequest.current) {
        setItems((current) => current.map((item) => ({ ...item, pricingPending: false })));
        if (showError) message.error(error.message || 'Could not resolve authoritative prices');
      }
      throw error;
    } finally { if (requestId === previewRequest.current) setPricing(false); }
  }, [target, scope, customer.name, customer.phone, customer.address, form.quotationDate, form.freightCharges, form.loadingCharges, form.installationCharges, form.otherCharges, form.discountPercent]);

  useEffect(() => {
    if (!prefillNeedsPreview || !targetReady || !items.length) return;
    setPrefillNeedsPreview(false);
    previewAll(items).catch(() => {});
  }, [prefillNeedsPreview, targetReady, items, previewAll]);

  const queuePreview = (nextItems) => {
    clearTimeout(pricingTimer.current);
    pricingTimer.current = setTimeout(() => previewAll(nextItems, true, false).catch(() => {}), 800);
  };
  useEffect(() => () => clearTimeout(pricingTimer.current), []);
  useEffect(() => {
    if (items.length) queuePreview(items);
  }, [form.quotationDate, form.freightCharges, form.loadingCharges, form.installationCharges, form.otherCharges, form.discountPercent, customer.name, customer.phone, customer.address]);

  // ── Freight from the delivery location ────────────────────────────────────────────
  // The pincode comes from the registered dealer, else from the address text, until staff type it.
  const freightCity = scope === 'dealer' ? (selectedDealer?.city || '') : '';
  useEffect(() => {
    if (pincodeTouched) return;
    const fromDealer = scope === 'dealer' ? String(selectedDealer?.pinCode || '').trim() : '';
    setDeliveryPincode(fromDealer || pincodeIn(customer.address));
  }, [scope, selectedDealer, customer.address, pincodeTouched]);

  useEffect(() => {
    if (!open) return undefined;
    const address = customer.address || '';
    const requestId = ++freightRequest.current;
    if (!deliveryPincode && !address.trim() && !freightCity) {
      setFreightAuto({ status: 'idle' });
      return undefined;
    }
    setFreightAuto((current) => ({ ...current, status: 'loading' }));
    const timer = setTimeout(async () => {
      try {
        const response = await salesService.estimateFreight({ pincode: deliveryPincode, address, city: freightCity });
        if (requestId !== freightRequest.current) return;
        const data = response?.data || {};
        setFreightAuto({ ...data, status: data.found ? 'found' : 'none' });
        // Auto value only while staff have not typed their own freight.
        // A freight worked out from the pasted location takes priority over the pincode rate.
        if (!freightManualRef.current && !locationOkRef.current) setForm((current) => ({ ...current, freightCharges: data.found ? Number(data.amount) : 0 }));
      } catch {
        if (requestId === freightRequest.current) setFreightAuto({ status: 'error', message: 'Could not calculate freight. Enter it manually.' });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [open, deliveryPincode, customer.address, freightCity]);

  // ── Freight from a pasted Google Maps location (computed on the server) ──────────────
  const itemsKey = items.map((item) => `${productIdOf(item)}:${Number(item.quantity) || 0}`).join('|');
  const freightEditingRef = useRef(false);
  freightEditingRef.current = freightEditing;
  const lastEstimatedText = useRef('');
  const isFreightAdmin = ['owner', 'super_admin', 'admin'].includes(user?.role);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [ratesVersion, setRatesVersion] = useState(0);
  const applyLocationFreight = (data) => {
    setFreightManual(false);
    setFreightEditing(false);
    setForm((current) => ({ ...current, freightCharges: Number(data.freight || 0) }));
  };
  useEffect(() => {
    if (!open) return undefined;
    const text = locationText.trim();
    if (text && text === locationSkipRef.current.trim()) return undefined;   // a saved quotation's own location
    const locationChanged = lastEstimatedText.current !== text;
    // Only the products or quantities changed: refresh while freight is automatic, leave a typed amount alone.
    if (!locationChanged && freightEditingRef.current) return undefined;
    lastEstimatedText.current = text;
    const requestId = ++locationRequest.current;
    if (!text) { setLocationState({ status: 'idle' }); return undefined; }
    if (locationChanged) setLocationState({ status: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const payloadItems = items
          .map((item) => ({ productId: String(productIdOf(item) || ''), quantity: Number(item.quantity) || 0 }))
          .filter((item) => item.productId && item.quantity > 0);
        const response = await salesService.estimateFreightFromLocation(text, payloadItems);
        if (requestId !== locationRequest.current) return;
        const data = response?.data || {};
        if (data.ok) {
          setLocationState({ status: 'ok', ...data });
          applyLocationFreight(data);
        } else {
          setLocationState({ status: 'error', code: data.code, message: data.message || 'Could not work out freight from this location.', lat: data.lat, lng: data.lng });
        }
      } catch {
        if (requestId === locationRequest.current) setLocationState({ status: 'error', message: 'Could not calculate freight from the location. Enter it manually.' });
      }
    }, 600);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, locationText, itemsKey, freightEditing, ratesVersion]);
  const pasteLocation = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text?.trim()) { message.info('The clipboard is empty. Copy the Google Maps link first.'); return; }
      locationSkipRef.current = '';
      setLocationText(text.trim());
    } catch {
      message.info('Could not read the clipboard. Paste the link into the box with Ctrl+V.');
      document.getElementById('quotation-location')?.focus();
    }
  };
  const freightLocked = locationState.status === 'ok' && !freightEditing;
  const freightPlace = [freightAuto.pincode, [freightAuto.area, freightAuto.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const applyAutoFreight = () => {
    setFreightManual(false);
    setForm((current) => ({ ...current, freightCharges: Number(freightAuto.amount || 0) }));
  };
  const pincodeField = (
    <>
      <label htmlFor="delivery-pincode" className="mb-1 block text-xs text-gray-500">Delivery pincode</label>
      <Input
        id="delivery-pincode"
        value={deliveryPincode}
        maxLength={6}
        inputMode="numeric"
        placeholder="For freight"
        status={deliveryPincode && !/^[1-9]\d{5}$/.test(deliveryPincode) ? 'warning' : undefined}
        onChange={(event) => { setPincodeTouched(true); setDeliveryPincode(event.target.value.replace(/\D/g, '').slice(0, 6)); }}
      />
    </>
  );

  const clearResolvedLines = () => {
    clearTimeout(pricingTimer.current);
    previewRequest.current += 1;
    setPricing(false);
    setBrowserOpen(false);
    setItems([]);
    setSummary({});
  };

  const changeTarget = (value) => {
    clearResolvedLines();
    if (value === 'walk_in') { setScope('walk_in'); setDealerType(undefined); }
    else { setScope('dealer'); setDealerType(value); }
    setSelectedDealer(null);
    setDealerSearch('');
    setCustomer({ name: '', phone: '', address: '', email: '' });
    setPincodeTouched(false);
    setFreightManual(false);
  };

  const selectDealer = (dealerId) => {
    clearResolvedLines();
    const nextDealer = dealers.find((dealer) => dealer._id === dealerId) || null;
    setSelectedDealer(nextDealer);
    setPincodeTouched(false);
    setFreightManual(false);
    if (nextDealer) {
      setCustomer({
        name: nextDealer.businessName || '',
        phone: nextDealer.mobile || '',
        address: nextDealer.address || '',
      });
    }
  };

  // bumpExisting: adding a product that is already in the list adds 1 to its quantity.
  const addProducts = (products, { bumpExisting = false } = {}) => {
    const existing = new Set(items.map((item) => String(productIdOf(item))));
    const bumpIds = new Set(bumpExisting ? products.map((product) => String(product._id)).filter((id) => existing.has(id)) : []);
    const baseItems = bumpIds.size
      ? items.map((item) => {
        if (!bumpIds.has(String(productIdOf(item)))) return item;
        const quantity = Number(item.quantity || 0) + 1;
        const sqft = /box/i.test(item.unit || '') && item.sqftPerBox ? Math.round(quantity * item.sqftPerBox * 100) / 100 : item.sqft;
        return { ...item, quantity, sqft };
      })
      : items;
    const additions = products.filter((product) => !existing.has(String(product._id))).map((product) => {
      const pack = linePack(product);
      return {
      key: `${product._id}-${Date.now()}-${Math.random()}`,
      product: product._id,
      productName: product.itemName,
      productCode: product.productCode,
      productImage: product.images?.[0] || '',
      unit: product.unit || 'Unit',
      quantity: 1,
      sqft: pack.sqftPerBox,   // pre-fill sqft = 1 box worth
      ...pack,
      mrp: Number(product.mrp || 0),
      tileSize: product.tileSize || '',
      finish: product.finish || '',
      brandName: product.brand?.name || '',
      priceUnit: 'unit',
      // outOfStock is determined at submit time based on stockAtQuotation vs quantity.
      // Set a sensible initial value: true if stock is 0.
      outOfStock: (product.stockAtQuotation ?? Number(product.stock?.availableQty ?? product.stockAvailable ?? 0)) <= 0,
      stockAtQuotation: product.stockAtQuotation ?? Number(product.stock?.availableQty ?? product.stockAvailable ?? 0),
      stockAvailable: Number(product.stock?.availableQty ?? product.stockAvailable ?? 0),
      stockUnit: product.stock?.displayUnit || product.unit || 'units',
      manualRate: null,
      baseRate: Number(product.baseRate || 0),
      effectiveRate: Number(product.effectiveRate || 0),
      minimumSellingRate: Number(product.minimumSellingRate || 0),
      source: product.sourceName || product.source || 'Resolving…',
      staffDiscountType: 'percent',
      staffDiscountValue: lineDiscount,   // the toolbar discount, while active
      pricingPending: true,
      };
    });
    const nextItems = [...baseItems, ...additions];
    setItems(nextItems);
    setBrowserOpen(false);
    if (additions.length || bumpIds.size) previewAll(nextItems).catch(() => {});
    return { added: additions.length, bumped: bumpIds.size };
  };

  // Type or paste one or more product codes (separated by space, comma or new line).
  const addByCodes = async () => {
    const codes = [...new Set(codeInput.split(/[\s,;]+/).map((code) => code.trim()).filter(Boolean))].slice(0, 50);
    if (!codes.length) return;
    if (!targetReady) { message.error('Fill in the customer first'); return; }
    setCodeAdding(true);
    const found = [];
    const missing = [];
    try {
      for (const code of codes) {
        const response = await salesService.getQuotationProducts({
          ...target, page: 1, limit: 20, search: code, quantity: 1, pricingDate: form.quotationDate,
        });
        const rows = Array.isArray(response?.data) ? response.data : [];
        const hit = rows.find((row) => String(row.productCode || '').toLowerCase() === code.toLowerCase());
        if (hit) found.push({ ...hit, stockAtQuotation: Number(hit.stock?.availableQty ?? hit.stockAvailable ?? 0) });
        else missing.push(code);
      }
    } catch (error) {
      message.error(error.message || 'Could not look up the product codes');
      setCodeAdding(false);
      return;
    }
    setCodeAdding(false);
    if (found.length) {
      const { added, bumped } = addProducts(found, { bumpExisting: true });
      message.success([added && `${added} product(s) added`, bumped && `${bumped} quantity increased`].filter(Boolean).join(', '));
    }
    if (missing.length) message.warning(`No product with code: ${missing.join(', ')}`);
    setCodeInput(missing.join(', '));
  };

  const updateItem = (key, changes) => {
    const nextItems = items.map((item) => item.key === key ? { ...item, ...changes } : item);
    setItems(nextItems);
    // Quantities change line totals and may affect slab pricing, so debounce a
    // fresh authoritative preview for every commercially relevant line edit.
    const priceAffecting = ['product', 'manualRate', 'quantity', 'sqft', 'staffDiscountValue', 'staffDiscountType'].some(field => field in changes);
    if (priceAffecting) queuePreview(nextItems);
  };
  const removeItem = (key) => {
    const nextItems = items.filter((item) => item.key !== key);
    setItems(nextItems);
    if (nextItems.length) queuePreview(nextItems); else setSummary({});
  };

  // Toolbar discount: same per-line fields the server already receives (staffDiscountType/Value).
  const applyLineDiscount = (percent) => {
    const value = Math.min(Math.max(finiteNumber(percent), 0), percentMax);
    setLineDiscount(value);
    setDiscountOpen(false);
    const nextItems = items.map((item) => ({ ...item, staffDiscountType: 'percent', staffDiscountValue: value }));
    setItems(nextItems);
    if (nextItems.length) queuePreview(nextItems);
  };
  // Lines whose response carried no pack info (or MRP) get it from GET /products/:id, the
  // same product document Product Master shows. Each product is asked for once per session
  // (cached in productPack.js); the patch does not trigger a new price preview.
  // A price preview started before the fetch landed rebuilds lines from its older copy, so the
  // fetched products are kept here and re-applied whenever a line is missing the values again.
  const [fetchedProducts, setFetchedProducts] = useState(() => new Map());
  const packRequested = useRef(new Set());
  const lineMissingPack = (item) => !(Number(item.sqftPerBox) > 0) || !(Number(item.piecesPerBox) > 0) || !(Number(item.mrp) > 0);
  const packChanges = (item, product) => {
    const pack = linePack(product);
    const changes = {};
    if (!(Number(item.sqftPerBox) > 0) && pack.sqftPerBox) changes.sqftPerBox = pack.sqftPerBox;
    if (!(Number(item.piecesPerBox) > 0) && pack.piecesPerBox) changes.piecesPerBox = pack.piecesPerBox;
    if (!(Number(item.mrp) > 0) && Number(product.mrp) > 0) changes.mrp = Number(product.mrp);
    if (!item.tileSize && product.tileSize) changes.tileSize = product.tileSize;
    if (!item.finish && product.finish) changes.finish = product.finish;
    if (!item.brandName && product.brand?.name) changes.brandName = product.brand.name;
    if (changes.sqftPerBox && isBoxUnit(item)) changes.sqft = round2(Number(item.quantity || 0) * changes.sqftPerBox);
    return changes;
  };
  useEffect(() => {
    if (!open) return;
    const ids = [...new Set(items.filter(lineMissingPack).map((item) => String(productIdOf(item) || '')).filter(Boolean))];
    if (!ids.length) return;
    // Apply what is already fetched.
    if (ids.some((id) => fetchedProducts.has(id))) {
      const patched = items.map((item) => {
        const product = fetchedProducts.get(String(productIdOf(item)));
        if (!product || !lineMissingPack(item)) return item;
        const changes = packChanges(item, product);
        return Object.keys(changes).length ? { ...item, ...changes } : item;
      });
      if (patched.some((item, index) => item !== items[index])) setItems(patched);
    }
    // Fetch the rest once each.
    const toFetch = ids.filter((id) => !fetchedProducts.has(id) && !packRequested.current.has(id));
    if (!toFetch.length) return;
    toFetch.forEach((id) => packRequested.current.add(id));
    Promise.all(toFetch.map((id) => fetchProductDetails(id).then((product) => [id, product]))).then((results) => {
      const found = results.filter(([, product]) => product);
      if (found.length) setFetchedProducts((current) => new Map([...current, ...found]));
    });
  }, [open, items, fetchedProducts]);

  // Price / Pc shows whenever any line knows its pieces per box.
  const unitHasPieces = items.some((item) => Number(item.piecesPerBox) > 0);
  // Sales executives (and anyone given the permission) can ask accounts about a product line.
  const canEnquire = user?.role === 'sales_executive' || (user?.permissions || []).includes('product.enquiry.create');
  const sendEnquiry = () => {
    if (!items.length) return;
    openWhatsAppEnquiry({
      lines: items,
      customerName: customer.name || leadPrefill?.name,
      branchName: activeBranch?.name,
    });
  };

  const reset = () => {
    setLineDiscount(0);
    setDiscountDraft(null);
    setDiscountOpen(false);
    clearTimeout(pricingTimer.current);
    previewRequest.current += 1;
    prefillRequest.current += 1;
    setSourceDealerOrderRequest(null);
    setSourceRequestNumber('');
    setPrefillLoading(false);
    setPrefillError('');
    setPrefillNeedsPreview(false);
    setAlreadyLinkedQuotation(null);
    setScope('dealer');
    setDealerType(dealerTypes[0]?._id);
    setSelectedDealer(null);
    setDealerSearch('');
    setCustomer({ name: '', phone: '', address: '', email: '' });
    setBrowserOpen(false);
    setItems([]);
    setSummary({});
    setLocationText('');
    lastEstimatedText.current = '';
    setLocationState({ status: 'idle' });
    setFreightEditing(false);
    locationRequest.current += 1;
    locationSkipRef.current = '';
    setForm({
      quotationDate: dayjs().format('YYYY-MM-DD'), validUntil: defaultValidUntil(),
      freightCharges: 0, loadingCharges: 0, installationCharges: 0, otherCharges: 0,
      remarks: '', termsAndConditions: 'Prices are subject to change. GST extra as applicable.',
      discountPercent: 0,
    });
    setCodeInput('');
    setDeliveryPincode('');
    setPincodeTouched(false);
    setFreightManual(false);
    setFreightAuto({ status: 'idle' });
    freightRequest.current += 1;
  };

  const handleClose = () => { reset(); onClose(); };
  const handleSubmit = async () => {
    const quotationDate = dayjs(form.quotationDate);
    const validUntil = dayjs(form.validUntil);
    if (!quotationDate.isValid() || !validUntil.isValid()) { message.error('Enter valid quotation and validity dates'); return; }
    if (validUntil.startOf('day').isBefore(quotationDate.startOf('day'))) { message.error('Valid until cannot be before quotation date'); return; }
    if (scope === 'dealer' && !selectedDealer) { message.error('Select a registered dealer'); return; }
    if (scope === 'walk_in' && !customer.name.trim()) { message.error('Enter the walk-in customer name'); return; }
    if (!items.length) { message.error('Add at least one product'); return; }
    setSubmitting(true);
    try {
      const pricedItems = await previewAll(items);
      const save = editMode
        ? (body) => salesService.updateQuotation(editQuotation._id, { ...body, ...(scope === 'walk_in' ? { dealer: null, dealerType: null } : {}) })
        : salesService.createQuotation;
      const response = await save({
        ...target,
        ...(!editMode && sourceDealerOrderRequest ? { sourceDealerOrderRequest } : {}),
        customerType: scope === 'walk_in' ? 'retail' : undefined,
        customerName: customer.name || undefined,
        customerPhone: customer.phone || undefined,
        customerAddress: customer.address || undefined,
        customerEmail: customer.email || undefined,
        deliveryPincode: deliveryPincode || '',
        ...(locationState.status === 'ok' ? {
          deliveryLocation: { text: locationText.trim().slice(0, 500), lat: locationState.lat, lng: locationState.lng },
          deliveryDistanceKm: Number(locationState.distanceKm || 0),
          freightMethod: locationState.method,
        } : {}),
        ...(leadPrefill?.leadId ? { lead: leadPrefill.leadId } : {}),
        quotationDate: form.quotationDate,
        validUntil: form.validUntil,
        freightCharges: Number(form.freightCharges || 0),
        loadingCharges: Number(form.loadingCharges || 0),
        installationCharges: Number(form.installationCharges || 0),
        otherCharges: Number(form.otherCharges || 0),
        remarks: form.remarks || '',
        termsAndConditions: form.termsAndConditions || '',
        discountPercent: Number(form.discountPercent || 0),
        items: minimalItems(pricedItems),
      });
      if (response.success) {
        message.success(`${response.data?.quotationNumber || 'Quotation'} ${editMode ? 'updated' : 'saved'}`);
        onSuccess?.(response.data);
        handleClose();
      }
    } catch (error) { message.error(error.message || (editMode ? 'Failed to update quotation' : 'Failed to create quotation')); }
    finally { setSubmitting(false); }
  };

  const columns = [
    {
      title: 'Product', width: 240, fixed: 'left',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => (
        // Only the picture, name and code: stock and pre-order notes are left out here.
        <div className="flex items-center gap-3">
          {item.productImage
            ? <ProductImage src={item.productImage} size="lg" />
            : <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50"><ShopOutlined className="text-xl text-slate-300" /></div>}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-slate-800" title={item.productName}>{item.productName}</div>
            <div className="text-xs text-slate-500">{item.productCode || 'No code'}</div>
          </div>
        </div>
      ),
    },
    {
      title: 'Quantity',
      width: 110, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const boxUnit = isBoxUnit(item);
        return (
          <div className="flex items-center justify-center gap-1">
            <InputNumber
              size="small"
              style={{ width: 60 }}
              min={boxUnit ? 1 : 0.01}
              step={1}
              precision={boxUnit ? 0 : undefined}
              value={Number(item.quantity || 0)}
              disabled={requestMode}
              aria-label={`Quantity in ${item.unit || 'units'}`}
              onChange={(value) => {
                // Boxes are billed whole; other units keep the decimal entry they had before.
                const quantity = boxUnit ? Math.max(1, Math.round(value || 1)) : (value || 1);
                const sqft = hasSqft(item) ? round2(quantity * item.sqftPerBox) : undefined;
                updateItem(item.key, { quantity, ...(sqft !== undefined ? { sqft } : {}) });
              }}
            />
            <span className="text-[11px] text-gray-500">{boxUnit ? 'box' : item.unit}</span>
          </div>
        );
      },
    },
    // Same line amount seen two ways: by pieces (boxes x PCS/BOX x price per piece) and by
    // area (boxes x SQFT/BOX x price per sq.ft). Each shows the working and the amount.
    {
      title: 'Pc / Box price', width: 150, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const perPc = perPcOf(item);
        const boxes = Number(item.quantity || 0);
        if (perPc === null || !boxes) return <span className="text-slate-400">—</span>;
        const pcs = round2(boxes * Number(item.piecesPerBox));
        return (
          <div className="tabular-nums leading-tight">
            <div className="text-[11px] text-slate-500">{boxes} box × {Number(item.piecesPerBox)} pc × {priceText(perPc)}</div>
            <div className="font-bold text-slate-800">{pcs} pc = {priceText(round2(pcs * perPc))}</div>
          </div>
        );
      },
    },
    {
      title: 'Sq.ft price', width: 150, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const perSqft = perSqftOf(item);
        const sqft = sqftOf(item);
        if (perSqft === null || sqft === null || !sqft) return <span className="text-slate-400">—</span>;
        return (
          <div className="tabular-nums leading-tight">
            <div className="text-[11px] text-slate-500">{sqft} sq.ft × {priceText(perSqft)}</div>
            <div className="font-bold text-slate-800">{priceText(round2(sqft * perSqft))}</div>
          </div>
        );
      },
    },
    // Hidden where staff may not set their own rate (Lead Management). Discount and minimum-rate checks still apply.
    allowRateOverride && {
      title: 'Override rate', width: 160,
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => <Space.Compact className="w-full"><InputNumber min={0} value={item.manualRate} placeholder={String(item.effectiveRate || 0)} onChange={(value) => updateItem(item.key, { manualRate: value })} prefix="₹" className="w-full" /><Button icon={<ReloadOutlined />} title="Restore server rate" onClick={() => updateItem(item.key, { manualRate: null })} /></Space.Compact>,
    },
    {
      // Box MRP (falls back to the resolved rate when no MRP is set). Line total is not shown.
      title: 'MRP', width: 110, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const price = boxPriceOf(item);
        return price > 0
          ? <strong className="tabular-nums text-slate-800">{priceText(price)}<span className="ml-0.5 text-[11px] font-normal text-slate-400">/ box</span></strong>
          : <span className="text-slate-400">—</span>;
      },
    },
    {
      title: '', width: canEnquire ? 140 : 56, fixed: 'right', align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => (
        <div className="flex items-center justify-center gap-1">
          {canEnquire && productIdOf(item) ? (
            <LineEnquiryButton item={item} customerName={customer.name || leadPrefill?.name} leadId={leadPrefill?.leadId} />
          ) : null}
          {requestMode ? null : <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => removeItem(item.key)} aria-label="Remove line" />}
        </div>
      ),
    },
  ].filter(Boolean);

  const total = summary.grandTotal ?? summary.total ?? items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0);

  return (
    <>
      <Modal
        title={(
          <div>
            <div className="text-base font-semibold text-gray-800">{editMode ? `Edit Quotation ${editQuotation.quotationNumber || ''}` : requestMode ? `Create Quotation from ${sourceRequestNumber || 'Order Request'}` : 'Create Quotation'}</div>
            {requestMode ? <div className="mt-0.5 text-xs font-normal text-gray-500">Dealer and requested quantities are locked to the approved request.</div> : null}
          </div>
        )}
        open={open}
        onCancel={handleClose}
        width="min(1360px, calc(100vw - 32px))"
        style={{ top: 16 }}
        destroyOnHidden
        maskClosable={false}
        footer={(
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
            <div className="text-sm text-gray-600">
              {items.length} item{items.length === 1 ? '' : 's'} · Grand total <strong className="text-[#FF5F03]">{money(total)}</strong>
              {pricing && <span className="ml-2 text-xs text-gray-400">updating prices…</span>}
            </div>
            <Space>
              <Button onClick={handleClose}>Cancel</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={handleSubmit} loading={submitting} disabled={prefillLoading || Boolean(prefillError) || Boolean(alreadyLinkedQuotation)}>
                {editMode ? 'Update Quotation' : 'Save Quotation'}
              </Button>
            </Space>
          </div>
        )}
      >
        {/* The app's global CSS forces .ant-modal-body to overflow: visible, so the form scrolls in its own box
            and the footer buttons never sit on top of the item table. */}
        <div className="mt-2 space-y-4 pr-1" style={{ maxHeight: 'calc(100vh - 230px)', overflowY: 'auto', overflowX: 'hidden' }}>
          {prefillLoading ? <Alert type="info" showIcon message="Loading approved dealer order request…" /> : null}
          {prefillError ? <Alert type="error" showIcon message="Could not prepare quotation" description={prefillError} /> : null}
          {alreadyLinkedQuotation ? <Alert type="success" showIcon message={`Quotation ${alreadyLinkedQuotation.quotationNumber || ''} already exists`} description={`This request was already linked successfully. Current quotation status: ${alreadyLinkedQuotation.status || 'created'}. Close this window to view it in the quotation list.`} /> : null}
          {requestMode && !prefillError && !alreadyLinkedQuotation ? <Alert type="success" showIcon message={`Approved request ${sourceRequestNumber || ''}`} description="Dealer, products and quantities are locked. Rates, discounts, GST and totals are recalculated from current server rules." /> : null}
          <Section title="1 · Customer details">
            <div className="mb-4">
              <div className="mb-1.5 text-xs font-medium text-gray-600">Customer type</div>
              <div className="flex flex-wrap gap-2">
                {dealerTypes.map((type) => (
                  <Button key={type._id} disabled={requestMode} type={scope === 'dealer' && dealerType === type._id ? 'primary' : 'default'} onClick={() => changeTarget(type._id)}>
                    {type.name}<span className="ml-1 text-[11px] opacity-60">{type.pricingTier}</span>
                  </Button>
                ))}
                <Button disabled={requestMode} type={scope === 'walk_in' ? 'primary' : 'default'} onClick={() => changeTarget('walk_in')}>Walk-in Retail</Button>
              </div>
            </div>

            {scope === 'dealer' ? (
              <Row gutter={[12, 12]} align="middle">
                <Col xs={24} lg={12}>
                  <label htmlFor="quotation-customer" className="mb-1 block text-xs text-gray-500">Registered customer</label>
                  <Select
                    id="quotation-customer" aria-label="Registered customer"
                    showSearch filterOption={false} onSearch={setDealerSearch} loading={dealerLoading}
                    disabled={requestMode}
                    value={selectedDealer?._id} onChange={selectDealer} className="w-full"
                    placeholder={`Search registered ${selectedType?.name || 'dealer'}`}
                    options={dealers.map((dealer) => ({ value: dealer._id, label: `${dealer.businessName} (${dealer.dealerCode || 'No code'})` }))}
                  />
                </Col>
                <Col xs={24} lg={12}>
                  {selectedDealer ? (
                    <div className="rounded-lg border border-green-100 bg-green-50 px-3 py-2.5">
                      <div className="text-sm font-semibold text-gray-800">{selectedDealer.businessName}</div>
                      <div className="mt-0.5 text-xs text-gray-500">
                        {selectedDealer.dealerCode || 'No customer code'} · {selectedDealer.dealerType?.name || selectedType?.name || 'Dealer type'} · {selectedDealer.dealerType?.pricingTier || selectedType?.pricingTier || 'Configured tier'}
                      </div>
                    </div>
                  ) : <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-500">Select a registered customer to enable product browsing.</div>}
                </Col>
                {selectedDealer && (
                  <Col xs={24} md={6}>
                    {pincodeField}
                    <div className="mt-1 text-[11px] text-gray-400">From the dealer master{selectedDealer.city ? ` (${selectedDealer.city})` : ''}. Change it if goods go elsewhere.</div>
                  </Col>
                )}
              </Row>
            ) : (
              <Row gutter={[12, 12]}>
                <Col xs={24} md={6}><label htmlFor="walk-in-name" className="mb-1 block text-xs text-gray-500">Customer name *</label><Input id="walk-in-name" value={customer.name} onChange={(event) => setCustomer((current) => ({ ...current, name: event.target.value }))} placeholder="Enter customer name" /></Col>
                <Col xs={24} md={4}><label htmlFor="walk-in-phone" className="mb-1 block text-xs text-gray-500">Phone</label><Input id="walk-in-phone" value={customer.phone} onChange={(event) => setCustomer((current) => ({ ...current, phone: event.target.value }))} placeholder="Optional" /></Col>
                <Col xs={24} md={5}><label htmlFor="walk-in-email" className="mb-1 block text-xs text-gray-500">Email</label><Input id="walk-in-email" type="email" value={customer.email} onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))} placeholder="For sending the quotation" /></Col>
                <Col xs={24} md={6}><label htmlFor="walk-in-address" className="mb-1 block text-xs text-gray-500">Address</label><Input id="walk-in-address" value={customer.address} onChange={(event) => setCustomer((current) => ({ ...current, address: event.target.value }))} placeholder="Delivery address (for freight)" /></Col>
                <Col xs={24} md={3}>{pincodeField}</Col>
              </Row>
            )}

            <div className="mt-3 border-t border-gray-100 pt-3">
              <label htmlFor="quotation-location" className="mb-1 block text-xs text-gray-500">Delivery location (Google Maps link or coordinates)</label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="quotation-location"
                  prefix={<EnvironmentOutlined className="text-gray-400" />}
                  value={locationText}
                  allowClear
                  onChange={(event) => { locationSkipRef.current = ''; setLocationText(event.target.value); }}
                  placeholder="https://maps.google.com/?q=12.97,77.59  or  12.97, 77.59"
                  style={{ maxWidth: 520 }}
                />
                <Button icon={<SnippetsOutlined />} onClick={pasteLocation}>Paste location</Button>
                {/* Distance from the branch, filled in automatically once the link is read. */}
                <Input
                  readOnly
                  aria-label="Distance in km"
                  value={locationState.status === 'ok' && Number(locationState.distanceKm) > 0
                    ? Number(locationState.distanceKm).toLocaleString('en-IN', { maximumFractionDigits: 1 })
                    : ''}
                  placeholder={locationState.status === 'loading' ? '…' : 'KM'}
                  suffix="km"
                  style={{ width: 110 }}
                  className="text-right"
                />
              </div>
              <div className="mt-1 text-[11px] leading-4" aria-live="polite">
                {locationState.status === 'loading' && <span className="text-gray-400">Working out the distance…</span>}
                {locationState.status === 'ok' && <span className="text-emerald-600">Location found ({Number(locationState.lat).toFixed(5)}, {Number(locationState.lng).toFixed(5)}). Freight is filled in below.</span>}
                {locationState.status === 'error' && <span className="text-amber-600">{locationState.message}</span>}
                {locationState.status === 'idle' && <span className="text-gray-400">Freight is worked out from the branch to this point.</span>}
              </div>
            </div>
          </Section>

          <Section title="2 · Items" flush extra={(
            <Button type="primary" icon={<AppstoreAddOutlined />} disabled={!targetReady || requestMode} onClick={() => setBrowserOpen(true)}>
              {requestMode ? `Approved Products (${items.length})` : `Browse Products ${items.length ? `(${items.length})` : ''}`}
            </Button>
          )}>
            <div className="border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
              {targetReady ? pricingLabel : 'Select the customer and pricing audience before adding products.'}
            </div>
            {!requestMode && (
              <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2">
                <span className="text-xs font-medium text-gray-600">Add by product code</span>
                <Input
                  value={codeInput}
                  onChange={(event) => setCodeInput(event.target.value)}
                  onPressEnter={addByCodes}
                  disabled={!targetReady || codeAdding}
                  placeholder="Type a code and press Enter (or paste several: BDM000123, BDM000124)"
                  style={{ maxWidth: 520 }}
                  allowClear
                />
                <Button icon={<PlusOutlined />} onClick={addByCodes} loading={codeAdding} disabled={!targetReady || !codeInput.trim()}>Add</Button>
                <span className="text-[11px] text-gray-400">Adding a code that is already listed adds 1 to its quantity.</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2">
              {(() => {
                const discountButton = (
                  <Button
                    size="middle"
                    disabled={discountDisabled}
                    type={lineDiscount > 0 ? 'primary' : 'default'}
                    onClick={() => { setDiscountDraft(lineDiscount || null); setDiscountOpen((value) => !value); }}
                  >
                    {lineDiscount > 0 ? `Discount ${lineDiscount}%` : 'Discount %'}
                  </Button>
                );
                if (discountDisabled) return <Tooltip title={noDiscountTip}><span>{discountButton}</span></Tooltip>;
                return (
                  <Popover
                    trigger="click"
                    placement="bottomLeft"
                    open={discountOpen}
                    onOpenChange={(value) => { if (!value) setDiscountOpen(false); }}
                    title="Discount on all products"
                    content={(
                      <div className="w-56">
                        <div className="flex items-center gap-2">
                          <InputNumber
                            autoFocus
                            min={0}
                            max={percentMax}
                            precision={2}
                            suffix="%"
                            value={discountDraft}
                            placeholder="0"
                            style={{ width: 110 }}
                            aria-label="Discount percent for all products"
                            onChange={setDiscountDraft}
                            onPressEnter={() => applyLineDiscount(discountDraft || 0)}
                          />
                          <Button type="primary" onClick={() => applyLineDiscount(discountDraft || 0)}>Apply</Button>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-gray-400">
                          <span>{discountLimit !== null ? `max ${discountLimit}%` : 'max 100%'}</span>
                          {lineDiscount > 0 ? <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={() => applyLineDiscount(0)}>Clear</Button> : null}
                        </div>
                      </div>
                    )}
                  >
                    {discountButton}
                  </Popover>
                );
              })()}
              {lineDiscount > 0 && !discountDisabled ? (
                <Button size="middle" type="text" onClick={() => applyLineDiscount(0)}>Clear</Button>
              ) : null}
              {/* WhatsApp enquiry is not offered to sales executives. */}
              {items.length && user?.role !== 'sales_executive' ? (
                <Button
                  icon={<WhatsAppOutlined />}
                  onClick={sendEnquiry}
                  style={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' }}
                >
                  Enquiry
                </Button>
              ) : null}
            </div>
            <Table
              rowKey="key" columns={columns} dataSource={items} pagination={false} loading={pricing}
              size="small" scroll={{ x: 880 }} sticky
              locale={{ emptyText: <div className="py-6 text-sm text-gray-500">{targetReady ? 'No items added. Use Browse Products to select from live branch inventory.' : 'Complete the customer section first.'}</div> }}
            />
          </Section>

          <Alert
            type="warning"
            showIcon
            message="Stock shown during selection is a branch-wide snapshot. A quotation does not reserve a warehouse, shade or batch."
          />

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={17}>
              <Section title="3 · Pricing, charges & terms" className="h-full">
                <Row gutter={[16, 16]}>
                  <Col xs={24}><div className="text-xs font-semibold uppercase tracking-wide text-gray-500">Validity</div></Col>
                  <Col xs={24} sm={12}>
                    <label htmlFor="quotation-date" className="mb-1 block text-xs text-gray-500">Quotation date</label>
                    <DatePicker
                      id="quotation-date"
                      value={form.quotationDate && dayjs(form.quotationDate).isValid() ? dayjs(form.quotationDate) : null}
                      format="DD MMM YYYY"
                      allowClear={false}
                      className="w-full"
                      onChange={(value) => {
                        if (!value) return;
                        const nextQuotationDate = value.format('YYYY-MM-DD');
                        setForm((current) => ({
                          ...current,
                          quotationDate: nextQuotationDate,
                          validUntil: dayjs(current.validUntil).isBefore(value, 'day') ? value.endOf('day').toISOString() : current.validUntil,
                        }));
                      }}
                    />
                  </Col>
                  <Col xs={24} sm={12}>
                    <label htmlFor="quotation-valid-until" className="mb-1 block text-xs text-gray-500">Valid until</label>
                    <DatePicker
                      id="quotation-valid-until"
                      value={form.validUntil && dayjs(form.validUntil).isValid() ? dayjs(form.validUntil) : null}
                      format="DD MMM YYYY, hh:mm A"
                      showTime={{ format: 'hh:mm A', use12Hours: true }}
                      allowClear={false}
                      presets={validityPresets()}
                      disabledDate={(date) => date.startOf('day').isBefore(dayjs(form.quotationDate).startOf('day'))}
                      onChange={(value) => value && setForm((current) => ({ ...current, validUntil: value.toISOString() }))}
                      className="w-full"
                    />
                    <div className="mt-1 text-[11px] text-gray-400">
                      {editMode ? 'Valid until the date and time shown.' : leadPrefill ? 'Default: 24 hours after the lead was assigned to you.' : 'Default: 24 hours from now.'}
                    </div>
                  </Col>
                  <Col xs={24}><div className="border-t border-gray-100 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Additional charges</div></Col>
                  <Col xs={12} md={6}>
                    <label htmlFor="quotation-freight" className="mb-1 block text-xs text-gray-500">Freight charges</label>
                    <InputNumber id="quotation-freight" min={0} prefix="₹" readOnly={freightLocked} value={form.freightCharges} onChange={(value) => { setFreightManual(true); setForm((current) => ({ ...current, freightCharges: value || 0 })); }} className="w-full" />
                    {locationState.status === 'ok' && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] leading-4">
                        <span className="text-emerald-600">
                          ≈ {Number(locationState.distanceKm || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km
                          {locationState.vehicle ? ` · ${Number(locationState.weightKg || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })} kg → ${locationState.vehicle.label}` : ''}
                          {' · '}{money(locationState.freight ?? form.freightCharges)}
                          {Number(locationState.trips) > 1 ? ` × ${locationState.trips} trips` : ''}
                          {locationState.method === 'straight_line_estimate' ? ' (estimate)' : ''}
                        </span>
                        {freightLocked ? (
                          <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={() => setFreightEditing(true)}>Edit</Button>
                        ) : (
                          <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={() => applyLocationFreight(locationState)}>Use auto</Button>
                        )}
                      </div>
                    )}
                    {locationState.status === 'ok' && locationState.missingWeightProducts?.length > 0 && (
                      <div className="mt-1 text-[11px] leading-4 text-amber-600" title={locationState.missingWeightProducts.map((p) => p.name).join(', ')}>
                        Weight missing for {locationState.missingWeightProducts.length} product(s) — set Weight per box in Product Master
                      </div>
                    )}
                    {isFreightAdmin && (
                      <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={() => setRatesOpen(true)}>Freight rates</Button>
                    )}
                    {isFreightAdmin && <FreightRatesModal open={ratesOpen} onClose={() => setRatesOpen(false)} onSaved={() => setRatesVersion((v) => v + 1)} />}
                    <div className={`mt-1 text-[11px] leading-4 ${locationState.status === 'ok' ? 'hidden' : ''}`} aria-live="polite">
                      {freightAuto.status === 'loading' && <span className="text-gray-400">Calculating freight…</span>}
                      {freightAuto.status === 'found' && !freightManual && <span className="text-emerald-600">Auto: {money(freightAuto.amount)} for {freightPlace}</span>}
                      {freightAuto.status === 'found' && freightManual && Number(form.freightCharges || 0) !== Number(freightAuto.amount) && (
                        <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={applyAutoFreight}>Use {money(freightAuto.amount)} for {freightPlace}</Button>
                      )}
                      {freightAuto.status === 'found' && freightManual && Number(form.freightCharges || 0) === Number(freightAuto.amount) && <span className="text-emerald-600">Matches the rate for {freightPlace}</span>}
                      {(freightAuto.status === 'none' || freightAuto.status === 'error') && <span className="text-gray-400">{freightAuto.message}</span>}
                    </div>
                  </Col>
                  <Col xs={12} md={6}>
                    <label htmlFor="quotation-loading" className="mb-1 block text-xs text-gray-500">Loading charges</label>
                    <InputNumber id="quotation-loading" min={0} prefix="₹" value={form.loadingCharges} onChange={(value) => setForm((current) => ({ ...current, loadingCharges: value || 0 }))} className="w-full" />
                  </Col>
                  <Col xs={12} md={6}>
                    <label htmlFor="quotation-installation" className="mb-1 block text-xs text-gray-500">Installation charges</label>
                    <InputNumber id="quotation-installation" min={0} prefix="₹" value={form.installationCharges} onChange={(value) => setForm((current) => ({ ...current, installationCharges: value || 0 }))} className="w-full" />
                  </Col>
                  <Col xs={12} md={6}>
                    <label htmlFor="quotation-other-charges" className="mb-1 block text-xs text-gray-500">Other charges</label>
                    <InputNumber id="quotation-other-charges" min={0} prefix="₹" value={form.otherCharges} onChange={(value) => setForm((current) => ({ ...current, otherCharges: value || 0 }))} className="w-full" />
                  </Col>
                  <Col xs={24}><div className="border-t border-gray-100 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Notes &amp; terms</div></Col>
                  <Col xs={24} md={12}>
                    <label htmlFor="quotation-remarks" className="mb-1 block text-xs text-gray-500">Remarks</label>
                    <Input.TextArea id="quotation-remarks" rows={3} value={form.remarks} onChange={(event) => setForm((current) => ({ ...current, remarks: event.target.value }))} placeholder="Internal or customer remarks" />
                  </Col>
                  <Col xs={24} md={12}>
                    <label htmlFor="quotation-terms" className="mb-1 block text-xs text-gray-500">Terms & conditions</label>
                    <Input.TextArea id="quotation-terms" rows={3} value={form.termsAndConditions} onChange={(event) => setForm((current) => ({ ...current, termsAndConditions: event.target.value }))} placeholder="Terms and conditions" />
                  </Col>
                </Row>
              </Section>
            </Col>
            <Col xs={24} xl={7}>
              <Section title="4 · Summary" className="xl:sticky xl:top-0">
                {/* Overall discount field removed: discount is set from the toolbar "Discount %" button. */}
                <div>
                  <div className="space-y-2 text-sm tabular-nums">
                    <div className="flex justify-between text-gray-600"><span>Subtotal</span><span className="font-medium text-gray-800">{money(summary.subtotal ?? summary.taxableAmount)}</span></div>
                    <div className="flex justify-between text-gray-600"><span>Discount</span><span className="font-medium text-gray-800">{money(summary.discountAmount ?? summary.totalDiscount)}</span></div>
                    {[['Freight', form.freightCharges], ['Loading', form.loadingCharges], ['Installation', form.installationCharges], ['Other charges', form.otherCharges]]
                      .filter(([, amount]) => finiteNumber(amount) > 0)
                      .map(([label, amount]) => <div key={label} className="flex justify-between text-gray-600"><span>{label}</span><span className="font-medium text-gray-800">{money(amount)}</span></div>)}
                    <div className="mt-3 flex items-center justify-between rounded-md bg-orange-50 px-3 py-2.5 text-base"><span className="font-semibold text-gray-800">Grand total</span><strong className="text-lg text-[#FF5F03]">{money(total)}</strong></div>
                  </div>
                </div>
                <div className="mt-4 text-xs leading-5 text-gray-500">The final amount is recalculated from the server immediately before creation.</div>
              </Section>
            </Col>
          </Row>
        </div>
      </Modal>

      <QuotationProductBrowser
        open={browserOpen}
        onClose={() => setBrowserOpen(false)}
        onDone={addProducts}
        target={target}
        pricingLabel={pricingLabel}
        pricingDate={form.quotationDate}
        alreadySelected={items.map((item) => productIdOf(item))}
      />
    </>
  );
};

export default AuthoritativeQuotationModal;
