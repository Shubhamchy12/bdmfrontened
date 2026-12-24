import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Col, DatePicker, Input, InputNumber, Modal, Row, Select, Space, Table, Tag, message } from 'antd';
import {
  AppstoreAddOutlined, CheckCircleOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined,
  SafetyCertificateOutlined, ShopOutlined, WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import masterService from '../../services/masterService.js';
import salesService from '../../services/salesService.js';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import QuotationProductBrowser from '../../components/sales/QuotationProductBrowser.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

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
const money = (value) => `₹${finiteNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const validityPresets = () => [7, 15, 30, 45, 60, 90].map((days) => ({
  label: `${days} days from today`,
  value: dayjs().add(days, 'day').startOf('day'),
}));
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
  const { user } = useAuth();
  const discountLimit = !['owner', 'super_admin'].includes(user?.role)
    && user?.maxDiscountPercent !== null && user?.maxDiscountPercent !== undefined
    ? Number(user.maxDiscountPercent)
    : null;
  const percentMax = discountLimit ?? 100;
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
    quotationDate: dayjs().format('YYYY-MM-DD'), validUntil: dayjs().add(30, 'day').format('YYYY-MM-DD'),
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
      return {
        key: `edit-${q._id}-${index}-${productIdOf(item)}`,
        product: productIdOf(item),
        productName: item.productName,
        productCode: item.productCode,
        productImage: item.productImage || '',
        unit: item.unit || 'Unit',
        quantity,
        sqft: item.sqft || null,
        sqftPerBox: item.sqft && /box/i.test(item.unit || '') ? Math.round((item.sqft / quantity) * 100) / 100 : null,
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
      validUntil: dayjs(q.validUntil || dayjs(q.quotationDate).add(30, 'day')).format('YYYY-MM-DD'),
      freightCharges: Number(q.freightCharges || 0),
      loadingCharges: Number(q.loadingCharges || 0),
      installationCharges: Number(q.installationCharges || 0),
      otherCharges: Number(q.otherCharges || 0),
      remarks: q.remarks || '',
      termsAndConditions: q.termsAndConditions || '',
      discountPercent: Number(q.discountPercent || 0),
    });
    setPrefillNeedsPreview(true);
  }, [open, editQuotation]);
  useEffect(() => {
    if (!open || !leadPrefill) return;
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
        return {
          key: `request-${dealerOrderRequestId}-${productIdOf(item)}-${index}`,
          product: productIdOf(item),
          productName: snapshot.productName || snapshot.productCode || 'Product',
          productCode: snapshot.productCode || '',
          productImage: snapshot.productImage || '',
          unit: snapshot.unit || 'Unit',
          quantity: Number(item.quantity),
          sqftPerBox: snapshot.sqftPerBox || null,
          sqft: snapshot.sqftPerBox ? Math.round(Number(item.quantity) * snapshot.sqftPerBox * 100) / 100 : null,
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
        if (!freightManualRef.current) setForm((current) => ({ ...current, freightCharges: data.found ? Number(data.amount) : 0 }));
      } catch {
        if (requestId === freightRequest.current) setFreightAuto({ status: 'error', message: 'Could not calculate freight. Enter it manually.' });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [open, deliveryPincode, customer.address, freightCity]);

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
    const additions = products.filter((product) => !existing.has(String(product._id))).map((product) => ({
      key: `${product._id}-${Date.now()}-${Math.random()}`,
      product: product._id,
      productName: product.itemName,
      productCode: product.productCode,
      productImage: product.images?.[0] || '',
      unit: product.unit || 'Unit',
      quantity: 1,
      sqft: product.sqftPerBox || null,   // pre-fill sqft = 1 box worth
      sqftPerBox: product.sqftPerBox || null,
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
      staffDiscountValue: 0,
      pricingPending: true,
    }));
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

  const reset = () => {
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
    setForm({
      quotationDate: dayjs().format('YYYY-MM-DD'), validUntil: dayjs().add(30, 'day').format('YYYY-MM-DD'),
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
      title: 'Product', width: 250, fixed: 'left',
      render: (_, item) => (
        <div className="flex items-center gap-3">
          {item.productImage
            ? <ProductImage src={item.productImage} size="md" />
            : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100"><ShopOutlined className="text-slate-300" /></div>}
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-800">{item.productName}</div>
            <div className="text-[11px] text-slate-400">{item.productCode || 'No code'} · {item.unit}</div>
            <div className="text-[11px] text-emerald-600">Branch stock at selection: {Number(item.stockAvailable || 0).toLocaleString('en-IN')} {item.stockUnit || item.unit}</div>
            {item.outOfStock && (
              <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-700 border border-amber-300">
                ⏳ Pre-order · No stock at quotation
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      title: 'Quantity / UOM',
      width: 170,
      render: (_, item) => (
        <div className="flex gap-2">
          <div className="flex-1">
            <div className="text-[9px] text-gray-500 font-medium mb-1">Quantity ({item.unit || 'Unit'})</div>
            <InputNumber
              min={0.01}
              step={1}
              value={item.quantity}
              disabled={requestMode}
              onChange={(value) => {
                const qty = value || 1;
                const sqft = /box/i.test(item.unit || '') && item.sqftPerBox
                  ? Math.round(qty * item.sqftPerBox * 100) / 100
                  : undefined;
                updateItem(item.key, { quantity: qty, ...(sqft !== undefined ? { sqft } : {}) });
              }}
              className="w-full"
            />
          </div>
          {/box/i.test(item.unit || '') && item.sqftPerBox ? (
            <div className="flex-1">
              <div className="text-[9px] text-emerald-600 font-medium mb-1">Sqft ({item.sqftPerBox}/box)</div>
              <InputNumber
                min={0.01}
                step={0.5}
                value={item.sqft ?? Math.round(item.quantity * item.sqftPerBox * 100) / 100}
                disabled={requestMode}
                onChange={(value) => {
                  const sqft = value || 0;
                  updateItem(item.key, { sqft, quantity: Math.ceil(sqft / item.sqftPerBox) });
                }}
                className="w-full"
                placeholder="enter sqft"
              />
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Selling rate', width: 150,
      render: (_, item) => <div><strong className="text-emerald-700">{item.pricingPending ? 'Resolving…' : money(item.effectiveRate)}</strong><div className="max-w-44 truncate text-[11px] text-slate-400">Base {money(item.baseRate)} · {item.source}</div></div>,
    },
    // Hidden where staff may not set their own rate (Lead Management). Discount and minimum-rate checks still apply.
    allowRateOverride && {
      title: 'Override rate', width: 160,
      render: (_, item) => <Space.Compact className="w-full"><InputNumber min={0} value={item.manualRate} placeholder={String(item.effectiveRate || 0)} onChange={(value) => updateItem(item.key, { manualRate: value })} prefix="₹" className="w-full" /><Button icon={<ReloadOutlined />} title="Restore server rate" onClick={() => updateItem(item.key, { manualRate: null })} /></Space.Compact>,
    },
    {
      title: 'Discount', width: 180,
      render: (_, item) => (
        <div>
          <Space.Compact className="w-full">
            <InputNumber
              min={0}
              max={item.staffDiscountType === 'flat' ? undefined : percentMax}
              value={item.staffDiscountValue || null}
              placeholder="0"
              onChange={(value) => updateItem(item.key, { staffDiscountValue: value || 0 })}
              className="w-full"
            />
            <Select
              value={item.staffDiscountType || 'percent'}
              onChange={(value) => updateItem(item.key, { staffDiscountType: value })}
              options={[{ value: 'percent', label: '%' }, { value: 'flat', label: '₹/unit' }]}
              style={{ width: 82 }}
            />
          </Space.Compact>
          {item.staffDiscountPerUnit > 0 && <div className="mt-0.5 text-[11px] text-emerald-600">−{money(item.staffDiscountPerUnit)} per unit</div>}
        </div>
      ),
    },
    {
      title: 'Rate control', width: 140,
      render: (_, item) => <div><div className="text-xs">Minimum {money(item.minimumSellingRate)}</div><div className="mt-1">{item.belowMinimum ? <Tag color="red"><WarningOutlined /> Approval required</Tag> : <Tag color="green"><CheckCircleOutlined /> Valid</Tag>}</div>{item.pricingMessage && <div className="text-[11px] text-slate-500">{item.pricingMessage}</div>}</div>,
    },
    {
      title: 'Line total', width: 130, align: 'right',
      render: (_, item) => <div className="tabular-nums"><strong>{money(item.lineTotal)}</strong>{item.taxAmount > 0 && <div className="text-[11px] text-slate-400">Tax {money(item.taxAmount)}</div>}</div>,
    },
    { title: '', width: 48, fixed: 'right', render: (_, item) => requestMode ? null : <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeItem(item.key)} /> },
  ].filter(Boolean);

  const total = summary.grandTotal ?? summary.total ?? items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0);

  return (
    <>
      <Modal
        title={(
          <div>
            <div className="text-base font-semibold text-gray-800">{editMode ? `Edit Quotation ${editQuotation.quotationNumber || ''}` : requestMode ? `Create Quotation from ${sourceRequestNumber || 'Order Request'}` : 'Create Quotation'}</div>
            <div className="mt-0.5 text-xs font-normal text-gray-500">{requestMode ? 'Dealer and requested quantities are locked to the approved request.' : 'Prepare a customer quotation using live branch stock and configured pricing.'}</div>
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
          <Alert
            type="info"
            showIcon
            icon={<SafetyCertificateOutlined />}
            message="Pricing is controlled by the selected customer"
            description="Rates, discounts, GST and minimum-price checks are resolved by the server and recalculated when the quotation is saved."
          />

          {leadPrefill && (
            <Alert type="success" showIcon message={`Quotation for lead ${leadPrefill.leadNumber || ''} · ${leadPrefill.name || ''}`} description="Customer details are filled in from the lead. Add the products below." />
          )}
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
            <Table
              rowKey="key" columns={columns} dataSource={items} pagination={false} loading={pricing}
              size="small" scroll={{ x: 1230 }} sticky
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
                          validUntil: dayjs(current.validUntil).isBefore(value, 'day') ? nextQuotationDate : current.validUntil,
                        }));
                      }}
                    />
                  </Col>
                  <Col xs={24} sm={12}>
                    <label htmlFor="quotation-valid-until" className="mb-1 block text-xs text-gray-500">Valid until (inclusive)</label>
                    <DatePicker
                      id="quotation-valid-until"
                      value={form.validUntil && dayjs(form.validUntil).isValid() ? dayjs(form.validUntil) : null}
                      format="DD MMM YYYY"
                      allowClear={false}
                      presets={validityPresets()}
                      disabledDate={(date) => date.startOf('day').isBefore(dayjs(form.quotationDate).startOf('day'))}
                      onChange={(value) => value && setForm((current) => ({ ...current, validUntil: value.format('YYYY-MM-DD') }))}
                      className="w-full"
                    />
                    <div className="mt-1 text-[11px] text-gray-400">Valid through the end of the selected business date.</div>
                  </Col>
                  <Col xs={24}><div className="border-t border-gray-100 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Additional charges</div></Col>
                  <Col xs={12} md={6}>
                    <label htmlFor="quotation-freight" className="mb-1 block text-xs text-gray-500">Freight charges</label>
                    <InputNumber id="quotation-freight" min={0} prefix="₹" value={form.freightCharges} onChange={(value) => { setFreightManual(true); setForm((current) => ({ ...current, freightCharges: value || 0 })); }} className="w-full" />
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
                    <label htmlFor="quotation-terms" className="mb-1 block text-xs text-gray-500">Terms & conditions</label>
                    <Input.TextArea id="quotation-terms" rows={3} value={form.termsAndConditions} onChange={(event) => setForm((current) => ({ ...current, termsAndConditions: event.target.value }))} placeholder="Terms and conditions" />
                  </Col>
                </Row>
              </Section>
            </Col>
            <Col xs={24} xl={7}>
              <Section title="4 · Summary" className="xl:sticky xl:top-0">
                <div className="mb-4">
                  <label htmlFor="quotation-overall-discount" className="mb-1 block text-xs font-medium text-gray-600">Overall discount (on every product)</label>
                  <InputNumber
                    id="quotation-overall-discount"
                    min={0}
                    max={percentMax}
                    suffix="%"
                    value={form.discountPercent || null}
                    placeholder="0"
                    onChange={(value) => setForm((current) => ({ ...current, discountPercent: value || 0 }))}
                    className="w-full"
                  />
                  <div className="mt-1 text-[11px] text-gray-400">Applied after product discounts, before GST. A price below the minimum needs approval.</div>
                  {discountLimit !== null && (
                    <div className="mt-1 text-[11px] font-medium text-orange-600">
                      Your maximum discount is {discountLimit}% per product (line discount + overall discount + manual rate together).
                    </div>
                  )}
                </div>
                <div className="border-t border-gray-100 pt-3">
                  <div className="space-y-2 text-sm tabular-nums">
                    <div className="flex justify-between text-gray-600"><span>Subtotal</span><span className="font-medium text-gray-800">{money(summary.subtotal ?? summary.taxableAmount)}</span></div>
                    <div className="flex justify-between text-gray-600"><span>Discount</span><span className="font-medium text-gray-800">{money(summary.discountAmount ?? summary.totalDiscount)}</span></div>
                    <div className="flex justify-between text-gray-600"><span>Tax</span><span className="font-medium text-gray-800">{money(summary.taxAmount ?? summary.totalTax)}</span></div>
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
