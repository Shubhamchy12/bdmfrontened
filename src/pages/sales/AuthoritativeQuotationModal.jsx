import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Col, DatePicker, Input, InputNumber, Modal, Popover, Row, Select, Space, Table, Tag, Tooltip, message } from 'antd';
import {
  AppstoreAddOutlined, DeleteOutlined, EnvironmentOutlined, PercentageOutlined, PlusOutlined, ReloadOutlined,
  QuestionCircleOutlined, ShopOutlined, WhatsAppOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import masterService from '../../services/masterService.js';
import salesService from '../../services/salesService.js';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import QuotationProductBrowser from '../../components/sales/QuotationProductBrowser.jsx';
import ImageProductSearch from '../../components/sales/ImageProductSearch.jsx';
import { splitProductCode } from '../../utils/productCode.js';
import FreightRatesModal from '../../components/sales/FreightRatesModal.jsx';
import financeService from '../../services/financeService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { fetchProductDetails, packOf } from '../../utils/productPack.js';
import { AVAILABILITY, deliveryDateText } from '../../utils/enquiryWhatsApp.js';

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
// Sq.ft entry is for tiles only. Sanitaryware, fittings etc. keep the plain pc / box quantity.
// Older lines carry no item type: treat them as tiles only when they have a coverage.
const isTileLine = (item) => (item.itemType ? item.itemType === 'TILES' : Number(item.sqftPerBox) > 0);
const sqftOf = (item) => (hasSqft(item) ? round2(Number(item.quantity || 0) * item.sqftPerBox) : null);
const qtyText = (item) => {
  const boxes = Number(item.quantity || 0);
  const sqft = sqftOf(item);
  return sqft === null ? `${boxes} ${item.unit || 'Unit'}` : `${boxes} box (${sqft} sq.ft)`;
};
// Small "Enquiry" button on a quotation line: asks accounts about this product. The
// quotation's box price and quantity go with it and accounts cannot change them.
// `enquiry` is this executive's latest enquiry for the product (and lead); accounts' reply
// shows right here, next to the button, instead of a popup.
const LineEnquiryButton = ({ item, customerName, leadId, enquiry, onSent }) => {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const waiting = enquiry && ['open', 'sent'].includes(enquiry.status);
  const reply = enquiry?.status === 'answered' && enquiry.reply?.repliedAt ? enquiry.reply : null;
  const send = async () => {
    setBusy(true);
    try {
      await financeService.createProductEnquiry({
        productId: productIdOf(item),
        quantity: Number(item.quantity) || undefined,
        sqft: sqftOf(item) || undefined,
        quotedPrice: boxPriceOf(item) || undefined,
        leadId: leadId || undefined,
        customerName: customerName || undefined,
        note: note.trim() || undefined,
      });
      message.success('Enquiry sent to accounts');
      setOpen(false);
      setNote('');
      onSent?.();
    } catch (error) {
      if (error?.response?.status === 409) {
        message.info('Already sent: waiting for accounts');
        setOpen(false);
        onSent?.();
      } else {
        message.error(error?.response?.data?.message || 'Could not send the enquiry.');
      }
    } finally {
      setBusy(false);
    }
  };
  const button = (
    <Popover
      open={open && !waiting}
      onOpenChange={(next) => setOpen(next)}
      trigger="click"
      title="Product enquiry to accounts"
      content={(
        <div className="w-60">
          <div className="mb-2 text-[11px] text-gray-500">
            Sent with this line: {Number(item.quantity) || 0} box{boxPriceOf(item) > 0 ? ` at ${priceText(boxPriceOf(item))} / box` : ''}. Accounts replies with availability and delivery date.
          </div>
          <Input.TextArea
            rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional), e.g. customer asking availability"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button size="small" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="small" type="primary" loading={busy} onClick={send}>Send</Button>
          </div>
        </div>
      )}
    >
      {/* A plain button: the executive only asks accounts; WhatsApp is the accountant's step. */}
      <Button size="small" icon={<QuestionCircleOutlined />} disabled={waiting}>
        {waiting ? 'Sent' : reply ? 'Ask again' : 'Enquiry'}
      </Button>
    </Popover>
  );
  return (
    <div className="flex items-center gap-2 text-left">
      {button}
      {waiting && <span className="text-[11px] leading-tight text-amber-600">Waiting for<br />accounts…</span>}
      {reply && (
        <div className="min-w-0 max-w-[150px] text-[11px] leading-tight">
          <Tag color={AVAILABILITY[reply.availability]?.color} className="!mr-0 !px-1 !text-[11px]">
            {AVAILABILITY[reply.availability]?.label || 'Answered'}
          </Tag>
          {reply.deliveryDate
            ? <div className="mt-0.5 font-semibold text-slate-700">Delivery: {deliveryDateText(reply.deliveryDate)}</div>
            : Number(reply.deliveryDays) > 0 ? <div className="mt-0.5 font-semibold text-slate-700">Delivery in {reply.deliveryDays} day{Number(reply.deliveryDays) === 1 ? '' : 's'}</div> : null}
          {reply.note && <div className="truncate text-slate-500" title={reply.note}>{reply.note}</div>}
          <div className="text-[10px] text-slate-400">by {reply.repliedBy?.name || 'Accounts'}</div>
        </div>
      )}
    </div>
  );
};
// Customer's sq.ft: empty until staff type what the customer asked for. Boxes are worked
// out from it: customer sq.ft / coverage (SQFT per box from Product Master), rounded up.
// The coverage itself is shown under the box, it is not the customer's area.
const boxesForSqft = (sqft, sqftPerBox) => Math.max(1, Math.ceil(round2(sqft) / Number(sqftPerBox) - 1e-9));
const SqftInput = ({ item, disabled, onSqft }) => {
  const customer = Number(item.customerSqft) > 0 ? Number(item.customerSqft) : null;
  return (
    <div className="flex flex-col items-center">
      <InputNumber
        size="small"
        style={{ width: 90 }}
        controls={false}
        keyboard={false}
        min={0.01}
        step={0.5}
        value={customer}
        placeholder="Cust. sq.ft"
        disabled={disabled}
        aria-label="Customer sq.ft"
        onChange={(value) => {
          const sqft = Number(value) > 0 ? Number(value) : null;
          onSqft(sqft, sqft ? boxesForSqft(sqft, item.sqftPerBox) : null);
        }}
      />
      {customer ? (
        <div className="text-[10px] font-semibold leading-tight text-[#FF5F03]">
          {customer} ÷ {round2(item.sqftPerBox)} = {boxesForSqft(customer, item.sqftPerBox)} box
        </div>
      ) : null}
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
  // Bumped when the store location changes, so the distance is worked out again.
  const [distanceVersion, setDistanceVersion] = useState(0);
  // Pc / Box price and Sq.ft price stay hidden until the customer asks for them.
  // The choice is saved with the quotation so its PDF shows the same prices.
  const [showPcPrice, setShowPcPrice] = useState(false);
  const [showSqftPrice, setShowSqftPrice] = useState(false);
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
    remarks: '', termsAndConditions: '',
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
        itemType: item.product?.itemType || '',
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
    // Keep the price breakdowns the customer asked for when this quotation was made.
    setShowPcPrice(q.priceDisplay?.pcPrice === true);
    setShowSqftPrice(q.priceDisplay?.sqftPrice === true);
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

  // ── Unsaved draft ──────────────────────────────────────────────────────────
  // A new quotation that is not saved yet (internet cut, browser closed, or the executive
  // left to wait for an enquiry reply) is kept in this browser and comes back the next time
  // the same user opens a quotation for the same lead in the same branch. Removed on save
  // or when "Discard draft" is pressed. Prices are worked out again when it comes back.
  const draftEnabled = !editMode && !requestMode;
  const draftKey = useMemo(() => {
    const userId = user?._id || user?.id || 'user';
    const branchId = activeBranch?._id || activeBranch || 'branch';
    return `bdm.quotationDraft.v1.${userId}.${branchId}.${leadPrefill?.leadId || 'new'}`;
  }, [user?._id, user?.id, activeBranch, leadPrefill?.leadId]);
  const draftActiveRef = useRef(false);     // true once this opening has tried to restore
  const [draftRestoredAt, setDraftRestoredAt] = useState(null);
  const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const clearDraft = useCallback(() => {
    try { window.localStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
  }, [draftKey]);
  useEffect(() => {
    if (!open || !draftEnabled) return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      const draft = raw ? JSON.parse(raw) : null;
      if (draft && Array.isArray(draft.items) && draft.items.length && Date.now() - Number(draft.savedAt || 0) < DRAFT_MAX_AGE_MS) {
        setScope(draft.scope || (leadPrefill ? 'walk_in' : 'dealer'));
        if (draft.dealerType !== undefined) setDealerType(draft.dealerType || undefined);
        if (draft.selectedDealer?._id) {
          setDealers([draft.selectedDealer]);
          setSelectedDealer(draft.selectedDealer);
        }
        if (draft.customer) setCustomer((current) => ({ ...current, ...draft.customer }));
        if (draft.form) setForm((current) => ({ ...current, ...draft.form }));
        setItems(draft.items.map((item) => ({ ...item, pricingPending: true })));
        setLineDiscount(Number(draft.lineDiscount || 0));
        setShowPcPrice(draft.showPcPrice === true);
        setShowSqftPrice(draft.showSqftPrice === true);
        if (draft.deliveryPincode) { setDeliveryPincode(draft.deliveryPincode); setPincodeTouched(Boolean(draft.pincodeTouched)); }
        if (draft.freightManual) setFreightManual(true);
        if (draft.locationText) setLocationText(draft.locationText);
        setDraftRestoredAt(Number(draft.savedAt));
        setPrefillNeedsPreview(true);           // re-price the restored lines with today's rules
      } else if (raw) {
        clearDraft();                           // expired or empty
      }
    } catch { clearDraft(); }
    draftActiveRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draftEnabled, draftKey]);
  // Save the draft on every change while the form is open.
  useEffect(() => {
    if (!open || !draftEnabled || !draftActiveRef.current) return;
    try {
      if (!items.length) { clearDraft(); return; }
      const dealer = selectedDealer?._id ? {
        _id: selectedDealer._id, businessName: selectedDealer.businessName, dealerCode: selectedDealer.dealerCode,
        mobile: selectedDealer.mobile, address: selectedDealer.address, dealerType: selectedDealer.dealerType,
      } : null;
      window.localStorage.setItem(draftKey, JSON.stringify({
        savedAt: Date.now(), scope, dealerType: dealerType || null, selectedDealer: dealer, customer, form,
        items, lineDiscount, showPcPrice, showSqftPrice, deliveryPincode, pincodeTouched, freightManual, locationText,
      }));
    } catch { /* storage full or unavailable: the form still works, only without a draft */ }
  }, [open, draftEnabled, draftKey, clearDraft, scope, dealerType, selectedDealer, customer, form, items, lineDiscount,
    showPcPrice, showSqftPrice, deliveryPincode, pincodeTouched, freightManual, locationText]);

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
    // Customer location -> KM from the store location. Not connected to freight.
    const text = locationText.trim();
    if (text && text === locationSkipRef.current.trim()) return undefined;   // a saved quotation's own location
    if (lastEstimatedText.current === text) return undefined;
    lastEstimatedText.current = text;
    const requestId = ++locationRequest.current;
    if (!text) { setLocationState({ status: 'idle' }); return undefined; }
    setLocationState({ status: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const response = await salesService.getCustomerDistance(text);
        if (requestId !== locationRequest.current) return;
        const data = response?.data || {};
        if (data.ok) setLocationState({ status: 'ok', ...data });
        else setLocationState({ status: 'error', code: data.code, message: data.message || 'Could not read this location.', lat: data.lat, lng: data.lng });
      } catch {
        if (requestId === locationRequest.current) setLocationState({ status: 'error', message: 'Could not work out the distance. Try again.' });
      }
    }, 500);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, locationText, distanceVersion]);
  // Store location (where the business works from): customer distances are measured from it.
  // Several stores are allowed (e.g. two showrooms); the nearest one is shown first.
  // They are set on the admin page System Settings → Store Locations.
  const [storeLocations, setStoreLocations] = useState([]);
  useEffect(() => {
    if (!open) return;
    salesService.getStoreLocation().then((res) => setStoreLocations(Array.isArray(res?.data) ? res.data : [])).catch(() => {});
  }, [open]);
  // The delivery location only gives the distance now; freight is never locked by it.
  const freightLocked = false;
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
      itemType: product.itemType || '',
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
    const missing = await addCodes(codes);
    if (missing) setCodeInput(missing.join(', '));
  };

  // Looks each code up with live pricing and stock, then adds it. Returns the codes not found
  // (null when nothing was looked up). Used by "Add by product code" and "Search by photo".
  const addCodes = async (codes) => {
    if (!codes.length) return null;
    if (!targetReady) { message.error('Fill in the customer first'); return null; }
    setCodeAdding(true);
    const found = [];
    const missing = [];
    try {
      for (const code of codes) {
        const response = await salesService.getQuotationProducts({
          ...target, page: 1, limit: 20, search: code, quantity: 1, pricingDate: form.quotationDate,
        });
        const rows = Array.isArray(response?.data) ? response.data : [];
        const wanted = code.toLowerCase();
        // The full saved code ("KCT-3 BDM-134") or just the code part shown in the
        // tables ("BDM-134"), as long as only one product has that code part.
        const exact = rows.find((row) => String(row.productCode || '').toLowerCase() === wanted);
        const byCodePart = rows.filter((row) => splitProductCode(row.productCode).code.toLowerCase() === wanted);
        const hit = exact || (byCodePart.length === 1 ? byCodePart[0] : null);
        if (hit) found.push({ ...hit, stockAtQuotation: Number(hit.stock?.availableQty ?? hit.stockAvailable ?? 0) });
        else if (byCodePart.length > 1) missing.push(`${code} (${byCodePart.length} products share this code, type the full code)`);
        else missing.push(code);
      }
    } catch (error) {
      message.error(error.message || 'Could not look up the product codes');
      setCodeAdding(false);
      return null;
    }
    setCodeAdding(false);
    if (found.length) {
      const { added, bumped } = addProducts(found, { bumpExisting: true });
      message.success([added && `${added} product(s) added`, bumped && `${bumped} quantity increased`].filter(Boolean).join(', '));
    }
    if (missing.length) message.warning(`No product with code: ${missing.join(', ')}`);
    return missing;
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

  // Percentages offered in the Discount popup: common steps up to this user's limit, plus
  // the limit itself (e.g. a 7% limit offers 1, 2, 3, 4, 5, 7).
  const discountChoices = useMemo(() => {
    const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50];
    const list = steps.filter((p) => p <= percentMax);
    if (percentMax > 0 && percentMax < 100 && !list.includes(percentMax)) list.push(Math.round(percentMax * 100) / 100);
    return list.sort((a, b) => a - b);
  }, [percentMax]);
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
  // Matches the backend: product.enquiry.create or quotation.management.
  const canEnquire = user?.role === 'sales_executive'
    || ['product.enquiry.create', 'quotation.management'].some((p) => (user?.permissions || []).includes(p));
  // This executive's enquiries, checked every 15 s while the form is open, so accounts'
  // reply appears on the line next to the Enquiry button (no popup).
  const [myEnquiries, setMyEnquiries] = useState([]);
  const seenRepliesRef = useRef(new Set());
  const loadMyEnquiries = useCallback(() => {
    financeService.getMyProductEnquiries()
      .then((res) => setMyEnquiries(Array.isArray(res?.data) ? res.data : []))
      .catch(() => {});
  }, []);
  const hasLines = items.length > 0;
  useEffect(() => {
    if (!open || !canEnquire || !hasLines) return undefined;
    loadMyEnquiries();
    const timer = setInterval(loadMyEnquiries, 15 * 1000);
    window.addEventListener('bdmtiles:product-enquiry-changed', loadMyEnquiries);
    return () => { clearInterval(timer); window.removeEventListener('bdmtiles:product-enquiry-changed', loadMyEnquiries); };
  }, [open, canEnquire, hasLines, loadMyEnquiries]);
  // Latest enquiry for a line: same product, and the same lead when quoting for a lead.
  const enquiryFor = (item) => {
    const productId = String(productIdOf(item) || '');
    const leadId = leadPrefill?.leadId ? String(leadPrefill.leadId) : '';
    return myEnquiries
      .filter((e) => String(e.product?._id || e.product || '') === productId
        && (!leadId || String(e.lead?._id || e.lead || '') === leadId))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;
  };
  // A reply shown on a line counts as read (it used to be confirmed in a popup).
  useEffect(() => {
    if (!open) return;
    items.forEach((item) => {
      const e = enquiryFor(item);
      if (e?.reply?.repliedAt && !e.replySeenAt && !seenRepliesRef.current.has(String(e._id))) {
        seenRepliesRef.current.add(String(e._id));
        financeService.markProductEnquiryReplySeen(e._id).catch(() => {});
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, myEnquiries, items]);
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
      remarks: '', termsAndConditions: '',
      discountPercent: 0,
    });
    setShowPcPrice(false);
    setShowSqftPrice(false);
    setCodeInput('');
    setDeliveryPincode('');
    setPincodeTouched(false);
    setFreightManual(false);
    setFreightAuto({ status: 'idle' });
    freightRequest.current += 1;
  };

  // Closing keeps the unsaved draft: stop saving first so emptying the form does not erase it.
  const handleClose = () => { draftActiveRef.current = false; setDraftRestoredAt(null); reset(); onClose(); };
  const discardDraft = () => {
    clearDraft();
    draftActiveRef.current = false;
    setDraftRestoredAt(null);
    reset();
    if (leadPrefill) {
      setScope('walk_in');
      setDealerType(undefined);
      setCustomer({ name: leadPrefill.name || '', phone: leadPrefill.phone || '', address: leadPrefill.address || '', email: leadPrefill.email || '' });
    }
    draftActiveRef.current = true;
    message.success('Draft discarded');
  };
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
        // The PDF shows these prices only when they were switched on here.
        priceDisplay: { pcPrice: showPcPrice, sqftPrice: showSqftPrice },
        items: minimalItems(pricedItems),
      });
      if (response.success) {
        if (draftEnabled) clearDraft();         // saved for real: the browser draft is no longer needed
        message.success(`${response.data?.quotationNumber || 'Quotation'} ${editMode ? 'updated' : 'saved'}`);
        onSuccess?.(response.data);
        handleClose();
      }
    } catch (error) { message.error(error.message || (editMode ? 'Failed to update quotation' : 'Failed to create quotation')); }
    finally { setSubmitting(false); }
  };

  const columns = [
    {
      title: 'Product', width: 300, fixed: 'left',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => (
        // Only the picture, name and code: stock and pre-order notes are left out here.
        <div className="flex items-center gap-3">
          {item.productImage
            ? <ProductImage src={item.productImage} size="xl" />
            : <div className="grid h-20 w-20 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50"><ShopOutlined className="text-2xl text-slate-300" /></div>}
          <div className="min-w-0">
            <div className="line-clamp-2 text-sm font-semibold leading-snug text-slate-800" title={item.productName}>{item.productName}</div>
            {(() => {
              // Code and location shown apart, as in Product Master.
              const { code, location } = splitProductCode(item.productCode);
              return (
                <div className="text-xs text-slate-500">
                  {code || 'No code'}
                  {location && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-[#0F2B5B]">Location: {location}</span>}
                </div>
              );
            })()}
          </div>
        </div>
      ),
    },
    {
      title: 'Quantity',
      width: 130, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const boxUnit = isBoxUnit(item);
        // Customer sq.ft typed: keep it and set the boxes it needs (rounded up by coverage).
        const setCustomerSqft = (customerSqft, boxes) => updateItem(item.key, {
          customerSqft,
          ...(boxes ? { quantity: boxes, sqft: round2(boxes * item.sqftPerBox) } : {}),
        });
        return (
          <div className="flex flex-col items-center gap-1">
          <div className="flex items-center justify-center gap-1">
            <InputNumber
              size="small"
              style={{ width: 60 }}
              // Typed by hand only: no up/down arrows, and arrow keys do not change it.
              controls={false}
              keyboard={false}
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
                // Boxes changed by hand: the customer's sq.ft no longer matches, so clear it.
                updateItem(item.key, { quantity, customerSqft: null, ...(sqft !== undefined ? { sqft } : {}) });
              }}
            />
            <span className="text-[11px] text-gray-500">{boxUnit ? 'box' : item.unit}</span>
          </div>
          {boxUnit && isTileLine(item) && (hasSqft(item) ? (
            <div className="flex items-start justify-center gap-1">
              <SqftInput item={item} disabled={requestMode} onSqft={setCustomerSqft} />
              <span className="pt-0.5 text-[11px] text-gray-500">sq.ft</span>
            </div>
          ) : (
            <div className="text-[10px] leading-tight text-gray-400">Coverage not set<br />in Product Master</div>
          ))}
          </div>
        );
      },
    },
    // Its own column: what the boxes actually are, as total area and total pieces (tiles only).
    items.some((item) => isBoxUnit(item) && isTileLine(item)) && {
      title: 'Total', width: 130, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const boxes = Number(item.quantity || 0);
        if (!isBoxUnit(item) || !isTileLine(item) || !boxes) return <span className="text-slate-300">—</span>;
        const pcs = Number(item.piecesPerBox) > 0 ? round2(boxes * Number(item.piecesPerBox)) : null;
        // Box, then pieces, then sq.ft. Nothing else.
        const row = (value, unit) => (
          <div className="text-sm font-bold text-slate-800">{value} <span className="text-[11px] font-normal text-slate-500">{unit}</span></div>
        );
        return (
          <div className="space-y-0.5 tabular-nums leading-tight">
            {row(boxes, 'box')}
            {pcs !== null ? row(pcs, 'pc') : null}
            {hasSqft(item) ? row(sqftOf(item), 'sq.ft') : null}
          </div>
        );
      },
    },
    // Same line amount seen two ways: by pieces (boxes x PCS/BOX x price per piece) and by
    // area (boxes x SQFT/BOX x price per sq.ft). Each shows the working and the amount.
    // Shown only when the customer asks for the piece price ("Show Pc / Box price" button).
    showPcPrice && {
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
    // Shown only when the customer asks for the sq.ft price ("Show Sq.ft price" button).
    showSqftPrice && {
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
      title: 'MRP', width: 130, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const price = boxPriceOf(item);
        const hasMrp = Number(item.mrp || 0) > 0;
        if (!(price > 0)) {
          return <span className="text-[11px] leading-tight text-red-400">MRP not set<br />in Product Master</span>;
        }
        // Tiles also show the price per sq.ft: box MRP / SQFT per box (coverage).
        const perSqft = isBoxUnit(item) && isTileLine(item) ? perSqftOf(item) : null;
        const unitLabel = isBoxUnit(item) ? 'box' : (item.unit || 'unit');
        return (
          <div className="tabular-nums leading-tight">
            <div className={`text-[10px] font-semibold uppercase tracking-wide ${hasMrp ? 'text-slate-400' : 'text-amber-600'}`}>{hasMrp ? 'MRP' : 'Rate (no MRP)'}</div>
            <strong className="text-slate-800">{priceText(price)}<span className="ml-0.5 text-[11px] font-normal text-slate-400">/ {unitLabel}</span></strong>
            {perSqft !== null && (
              <div className="mt-0.5 text-[12px] font-semibold text-slate-600">{priceText(perSqft)}<span className="ml-0.5 text-[11px] font-normal text-slate-400">/ sq.ft</span></div>
            )}
          </div>
        );
      },
    },
    // Appears only once a discount is selected in the "Discount %" popup.
    items.some((item) => Number(item.staffDiscountValue) > 0) && {
      title: 'Discount', width: 120, align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => {
        const percent = Number(item.staffDiscountValue || 0);
        if (!(percent > 0)) return <span className="text-slate-400">—</span>;
        const amount = round2(Number(item.staffDiscountPerUnit || 0) * Number(item.quantity || 0));
        return (
          <div className="tabular-nums leading-tight">
            <div className="font-bold text-emerald-700">{percent}%</div>
            {item.pricingPending
              ? <div className="text-[11px] text-slate-400">working out…</div>
              : amount > 0 ? <div className="text-[11px] text-slate-500">− {priceText(amount)}</div> : null}
          </div>
        );
      },
    },
    {
      // Wider when the executive can ask accounts: their reply shows next to the Enquiry button.
      title: '', width: canEnquire ? 270 : 56, fixed: 'right', align: 'center',
      onCell: () => ({ style: { verticalAlign: 'middle' } }),
      render: (_, item) => (
        <div className="flex items-center justify-center gap-1">
          {canEnquire && productIdOf(item) ? (
            <LineEnquiryButton
              item={item} customerName={customer.name || leadPrefill?.name} leadId={leadPrefill?.leadId}
              enquiry={enquiryFor(item)} onSent={loadMyEnquiries}
            />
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
          {draftRestoredAt && items.length ? (
            <Alert
              type="info"
              showIcon
              message={`Unsaved quotation restored: ${items.length} product${items.length === 1 ? '' : 's'} from ${dayjs(draftRestoredAt).format('DD MMM, hh:mm A')}`}
              description="Prices and stock are worked out again now. Save the quotation when ready."
              action={<Button size="small" danger onClick={discardDraft}>Discard draft</Button>}
            />
          ) : null}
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
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="quotation-location" className="block text-xs text-gray-500">Customer location (paste the Google Maps link or "lat, lng")</label>
                <span className="text-[11px] text-gray-400">
                  {storeLocations.length
                    ? <>Distance from <b className="text-gray-600">{storeLocations.map((s) => s.label).join(' / ')}</b></>
                    : 'Store location not set'}
                  {!storeLocations.length && isFreightAdmin && <> (set it in System Settings → Store Locations)</>}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="quotation-location"
                  prefix={<EnvironmentOutlined className="text-gray-400" />}
                  value={locationText}
                  allowClear
                  onChange={(event) => { locationSkipRef.current = ''; setLocationText(event.target.value); }}
                  placeholder="Paste here (Ctrl+V): https://maps.app.goo.gl/...  or  12.97, 77.59"
                  style={{ maxWidth: 560 }}
                />
                {/* KM from the store location, filled in automatically as soon as a location is pasted. */}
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
                {locationState.status === 'ok' && (
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {(locationState.distances?.length ? locationState.distances : [locationState]).map((d, index) => (
                      <span key={`${d.from}-${index}`} className={index === 0 ? 'font-semibold text-emerald-600' : 'text-gray-500'}>
                        {d.from ? `${d.from}: ` : ''}
                        {Number(d.distanceKm || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km
                        {d.method === 'road' ? '' : ' (approx.)'}
                        {Number(d.minutes) > 0 ? ` · ${d.minutes} min` : ''}
                        {index === 0 && (locationState.distances?.length || 0) > 1 ? ' (nearest)' : ''}
                      </span>
                    ))}
                    <a href={`https://www.google.com/maps/search/?api=1&query=${locationState.lat},${locationState.lng}`} target="_blank" rel="noreferrer">open map</a>
                  </span>
                )}
                {locationState.status === 'error' && <span className="text-amber-600">{locationState.message}</span>}
                {locationState.status === 'idle' && <span className="text-gray-400">Paste the customer location: the distance from the store comes up by itself.</span>}
              </div>
            </div>
          </Section>

          <Section title="2 · Items" flush extra={(
            <Space wrap>
              {/* When the customer asks for the piece or sq.ft price, show that column (and print it in the PDF). */}
              <Button
                type={showPcPrice ? 'primary' : 'default'}
                ghost={showPcPrice}
                onClick={() => setShowPcPrice((value) => !value)}
                aria-pressed={showPcPrice}
              >
                {showPcPrice ? 'Hide Pc / Box price' : 'Show Pc / Box price'}
              </Button>
              <Button
                type={showSqftPrice ? 'primary' : 'default'}
                ghost={showSqftPrice}
                onClick={() => setShowSqftPrice((value) => !value)}
                aria-pressed={showSqftPrice}
              >
                {showSqftPrice ? 'Hide Sq.ft price' : 'Show Sq.ft price'}
              </Button>
              {/* Discount for all products: just a % icon. Pick one of the allowed percentages. */}
              {(() => {
                const discountButton = (
                  <Button
                    shape="circle"
                    icon={<PercentageOutlined />}
                    disabled={discountDisabled || !items.length}
                    type={lineDiscount > 0 ? 'primary' : 'default'}
                    aria-label={lineDiscount > 0 ? `Discount ${lineDiscount}%` : 'Discount'}
                    onClick={() => { setDiscountDraft(lineDiscount || null); setDiscountOpen((value) => !value); }}
                  />
                );
                if (discountDisabled) return <Tooltip title={noDiscountTip}><span>{discountButton}</span></Tooltip>;
                return (
                  <Popover
                    trigger="click"
                    placement="bottomRight"
                    open={discountOpen}
                    onOpenChange={(value) => { if (!value) setDiscountOpen(false); }}
                    title="Select discount for all products"
                    content={(
                      // Only up to this user's limit (set in User Management). Nothing is typed.
                      <div className="w-64">
                        <div className="grid grid-cols-4 gap-1.5">
                          {discountChoices.map((percent) => (
                            <Button
                              key={percent}
                              size="small"
                              type={lineDiscount === percent ? 'primary' : 'default'}
                              onClick={() => applyLineDiscount(percent)}
                              aria-label={`${percent}% discount`}
                            >
                              {percent}%
                            </Button>
                          ))}
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-gray-400">
                          <span>{discountLimit !== null ? `You can give up to ${discountLimit}%` : 'Up to 100%'}</span>
                          {lineDiscount > 0 ? <Button type="link" size="small" danger className="!h-auto !p-0 !text-[11px]" onClick={() => applyLineDiscount(0)}>No discount</Button> : null}
                        </div>
                      </div>
                    )}
                  >
                    <Tooltip title={lineDiscount > 0 ? `Discount ${lineDiscount}% on all products` : 'Discount %'}>{discountButton}</Tooltip>
                  </Popover>
                );
              })()}
              <Button type="primary" icon={<AppstoreAddOutlined />} disabled={!targetReady || requestMode} onClick={() => setBrowserOpen(true)}>
                {requestMode ? `Approved Products (${items.length})` : `Browse Products ${items.length ? `(${items.length})` : ''}`}
              </Button>
            </Space>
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
                <ImageProductSearch disabled={!targetReady || codeAdding} onAdd={addCodes} />
                <span className="text-[11px] text-gray-400">Adding a code that is already listed adds 1 to its quantity.</span>
              </div>
            )}
            {/* WhatsApp enquiry is not offered to sales executives. Discount is the % icon at the top right. */}
            {items.length && user?.role !== 'sales_executive' ? (
              <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2">
                <Button
                  icon={<WhatsAppOutlined />}
                  onClick={sendEnquiry}
                  style={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' }}
                >
                  Enquiry
                </Button>
              </div>
            ) : null}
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
                    {isFreightAdmin && (
                      <Button type="link" size="small" className="!h-auto !p-0 !text-[11px]" onClick={() => setRatesOpen(true)}>Freight rates</Button>
                    )}
                    {isFreightAdmin && <FreightRatesModal open={ratesOpen} onClose={() => setRatesOpen(false)} onSaved={() => setRatesVersion((v) => v + 1)} />}
                    <div className="mt-1 text-[11px] leading-4" aria-live="polite">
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
                    <label htmlFor="quotation-terms" className="mb-1 block text-xs text-gray-500">Additional terms (standard terms are printed automatically)</label>
                    <Input.TextArea id="quotation-terms" rows={3} value={form.termsAndConditions} onChange={(event) => setForm((current) => ({ ...current, termsAndConditions: event.target.value }))} placeholder="Optional extra terms for this quotation" />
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
                    {/* Discount line only when a discount was actually given (like the charges below). */}
                    {finiteNumber(summary.discountAmount ?? summary.totalDiscount) > 0 && (
                      <div className="flex justify-between text-gray-600"><span>Discount</span><span className="font-medium text-gray-800">{money(summary.discountAmount ?? summary.totalDiscount)}</span></div>
                    )}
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
