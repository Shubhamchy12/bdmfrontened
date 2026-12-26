import api, { createIdempotencyKey } from '../config/api.js';

// Keep one key for an exact pending conversion intent. If the response is lost,
// retrying the same action replays the committed child instead of creating one.
const quotationConversionKeys = new Map();
const quotationReversalKeys = new Map();
// Keyed by quotation + planHash: re-confirming after a drift warning is a new
// intent and must get a new key, but a lost response for the same confirmed plan
// replays the committed split rather than splitting twice.
const quotationSplitKeys = new Map();

const salesService = {
  // Sales Orders
  getOrders: (params) => api.get('/sales-orders', { params }),
  getOrder: (id, params) => api.get(`/sales-orders/${id}`, { params }),
  // Where the order is in Quotation -> Order -> Stock/Purchase -> Pick -> Dispatch -> Invoice -> Payment.
  getOrderProcess: (id, params) => api.get(`/sales-orders/${id}/process`, { params, silent: true }),
  // Purchase Requisition for the quantity not in stock (then PR -> supplier quotation -> PO -> GRN).
  raiseShortageRequisition: (id) => api.post(`/sales-orders/${id}/shortage-requisition`),
  // After the GRN: reserve the arrived stock for the order's backorder.
  reserveOrderStock: (id) => api.post(`/sales-orders/${id}/reserve-stock`),
  updateOrder: (id, data) => api.put(`/sales-orders/${id}`, data),
  updateStatus: (id, data) => api.patch(`/sales-orders/${id}/status`, data),
  requestRemainingCancellation: (id, data) => api.post(`/sales-orders/${id}/remaining-cancellation/request`, data),
  reviewRemainingCancellation: (id, action, data) => api.patch(`/sales-orders/${id}/remaining-cancellation/${action}`, data),
  extendReservation: (id, data) => api.patch(`/sales-orders/${id}/reservation/extend`, data),
  deleteOrder: (id) => api.delete(`/sales-orders/${id}`),
  getStats: (params) => api.get('/sales-orders/stats', { params }),
  // Dealer Order Requests
  getDealerOrderRequests: (params) => api.get('/dealer-order-requests', { params }),
  getDealerOrderRequestStats: () => api.get('/dealer-order-requests/stats'),
  getDealerOrderRequest: (id) => api.get(`/dealer-order-requests/${id}`),
  approveDealerOrderRequest: (id, data) => api.post(`/dealer-order-requests/${id}/approve`, data),
  rejectDealerOrderRequest: (id, data) => api.post(`/dealer-order-requests/${id}/reject`, data),
  updateDealerOrderRequest: (id, data) => api.patch(`/dealer-order-requests/${id}`, data),
  getDealerOrderRequestQuotationPrefill: (id) => api.get(`/dealer-order-requests/${id}/quotation-prefill`),
  // Stock-aware processing. The stock plan is a POST because the server has to
  // create the request's quotation before it can allocate FIFO stock against it.
  getDealerOrderStockPlan: (id) => api.post(`/dealer-order-requests/${id}/stock-plan`),
  processDealerOrderRequest: (id, data) => api.post(`/dealer-order-requests/${id}/process`, data),
  offerDealerOrderShortfall: (id, data) => api.post(`/dealer-order-requests/${id}/shortfall-offer`, data),
  processDealerOrderPendingStock: (id, data) => api.post(`/dealer-order-requests/${id}/process-pending`, data),

  // Search helpers. Object arguments are preferred; positional arguments remain supported.
  searchDealers: (paramsOrQuery, page = 1, pricingTier) => {
    const source = typeof paramsOrQuery === 'object'
      ? paramsOrQuery
      : { q: paramsOrQuery, page, limit: 20, pricingTier };
    const params = { ...source, dealerTypeId: source.dealerTypeId || source.dealerType };
    return api.get('/sales-orders/search-dealers', { params });
  },
  searchProducts: (paramsOrQuery, page = 1, brand, category, dealerType, dealer) => {
    const source = typeof paramsOrQuery === 'object'
      ? paramsOrQuery
      : { q: paramsOrQuery, page, limit: 20, brand, category, dealerType, dealer };
    const params = {
      ...source,
      dealerTypeId: source.dealerTypeId || source.dealerType,
      dealerId: source.dealerId || source.dealer,
    };
    return api.get('/sales-orders/search-products', { params });
  },
  previewPricing: (data) => api.post('/sales-orders/price-preview', data),
  getDealerPrice: (dealer, product) => api.get('/dealer-pricing/effective-rate', { params: { dealer, product } }),
  calculateDiscount: (product, dealerType, rate, quantity) => api.get('/discount-mappings/calculate', { params: { product, dealerType, rate, quantity } }),

  // Customer Invoices
  getInvoices: (params) => api.get('/invoices', { params }),
  getInvoice: (id) => api.get(`/invoices/${id}`),
  getInvoiceStats: () => api.get('/invoices/stats'),
  generateInvoiceFromSalesOrder: (salesOrderId, idempotencyKey = createIdempotencyKey()) => api.post(
    `/invoices/generate-from-so/${salesOrderId}`,
    undefined,
    { headers: { 'Idempotency-Key': idempotencyKey } }
  ),
  updateInvoiceStatus: (id, data) => api.patch(`/invoices/${id}/status`, data),
  deleteInvoice: (id) => api.delete(`/invoices/${id}`),

  // Discount Mappings
  calculatePurchaseDiscount: (product, supplier, rate) => api.get('/discount-mappings/calculate-purchase', { params: { product, supplier, rate } }),
  getDiscountMappings: (params) => api.get('/discount-mappings', { params }),
  getDiscountMappingStats: (params) => api.get('/discount-mappings/stats', { params }),
  createDiscountMapping: (data) => api.post('/discount-mappings', data),
  updateDiscountMapping: (id, data) => api.put(`/discount-mappings/${id}`, data),
  updateDiscountMappingStatus: (id, data) => api.patch(`/discount-mappings/${id}/status`, data),
  deleteDiscountMapping: (id) => api.delete(`/discount-mappings/${id}`),

  // Sales Returns
  getReturns: (params) => api.get('/sales-returns', { params }),
  getReturn: (id) => api.get(`/sales-returns/${id}`),
  createReturn: (data, idempotencyKey = createIdempotencyKey()) => api.post('/sales-returns', data, { headers: { 'Idempotency-Key': idempotencyKey } }),
  approveReturn: (id, data) => api.patch(`/sales-returns/${id}/approve`, data),
  reverseReturn: (id, data) => api.patch(`/sales-returns/${id}/reverse`, data),
  cancelReturn: (id) => api.patch(`/sales-returns/${id}/cancel`),
  getReturnStats: () => api.get('/sales-returns/stats'),
  getOrdersForDealer: (dealerId) => api.get(`/sales-returns/orders-for-dealer/${dealerId}`),
  // Invoices a credit note can be raised against: { dealer } or { mobile } (retail), kind=financial for value-only notes.
  getCreditNoteInvoices: (params) => api.get('/sales-returns/invoices-for-party', { params }),
  // Issued credit notes in GSTR-1 (CDNR / CDNUR) layout for a date range.
  getCreditNoteGstr1: (params) => api.get('/sales-returns/gstr1', { params }),
  // KM from the store location to a customer location (not freight).
  getCustomerDistance: (location) => api.post('/quotations/distance', { location }, { silent: true }),
  getStoreLocation: () => api.get('/quotations/base-location'),
  saveStoreLocation: (data) => api.put('/quotations/base-location', data),
  getGstReturnSettings: () => api.get('/sales-returns/gst-settings'),
  saveGstReturnSettings: (annualReturnDates) => api.put('/sales-returns/gst-settings', { annualReturnDates }),

  // Payments
  getPayments: (params) => api.get('/payments', { params }),
  getPayment: (id) => api.get(`/payments/${id}`),
  createPayment: (data, idempotencyKey = createIdempotencyKey()) => api.post('/payments', data, { headers: { 'Idempotency-Key': idempotencyKey } }),
  confirmPayment: (id) => api.patch(`/payments/${id}/confirm`),
  bouncePayment: (id, data) => api.patch(`/payments/${id}/bounce`, data),
  getPaymentStats: () => api.get('/payments/stats'),
  getDealerInvoices: (dealerId) => api.get(`/payments/dealer-invoices/${dealerId}`),
  getSupplierInvoicesForPayment: (supplierId) => api.get(`/payments/supplier-invoices/${supplierId}`),
  // Quotations
  getQuotations: (params) => api.get('/quotations', { params }),
  // Email the quotation to the customer (marks a draft / approved quotation as sent).
  sendQuotationEmail: (id, data) => api.post(`/quotations/${id}/send-email`, data),
  // Upload the browser-generated quotation PDF; returns { data: { url } } (public link).
  uploadQuotationPdf: (id, blob, fileName) => {
    const formData = new FormData();
    formData.append('pdf', blob, fileName);
    return api.post(`/quotations/${id}/pdf`, formData, { timeout: 120000 });
  },
  getQuotation: (id) => api.get(`/quotations/${id}`),
  // Freight for a delivery location: { pincode?, address?, city? } -> { found, amount, matchedBy, pincode, area, city, message }
  estimateFreight: (params) => api.get('/quotations/freight-estimate', { params }),
  getQuotationProducts: (params) => api.get('/quotations/product-browser', { params }),
  // Photo of a tile -> products whose photo looks alike (codes + match %).
  searchProductsByImage: (file) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post('/quotations/search-by-image', formData, { timeout: 60 * 1000 });
  },
  createQuotation: (data) => api.post('/quotations', data),
  updateQuotation: (id, data) => api.put(`/quotations/${id}`, data),
  updateQuotationValidity: (id, data) => api.patch(`/quotations/${id}/validity`, data),
  // Runs in the background as the form changes; the form reports a failure itself, so no global toast.
  previewQuotationPricing: (data) => api.post('/quotations/price-preview', data, { silent: true }),
  // Freight from a pasted Google Maps link or coordinates (branch to delivery point).
  // items: [{ productId, quantity }] in boxes; the server loads the product weights.
  estimateFreightFromLocation: (location, items = []) => api.post('/quotations/freight-estimate', { location, items }, { silent: true }),
  getFreightConfig: () => api.get('/quotations/freight-config', { silent: true }),
  updateFreightConfig: (data) => api.put('/quotations/freight-config', data),
  updateQuotationStatus: (id, data) => api.patch(`/quotations/${id}/status`, data),
  convertQuotation: async (id, data = { mode: 'full' }, idempotencyKey) => {
    const intent = `${id}:${data.mode || 'full'}:${data.includePartialLines === true}`;
    const key = idempotencyKey || quotationConversionKeys.get(intent) || createIdempotencyKey();
    quotationConversionKeys.set(intent, key);
    const response = await api.post(
      `/quotations/${id}/convert`,
      data,
      { headers: { 'Idempotency-Key': key } }
    );
    quotationConversionKeys.delete(intent);
    return response;
  },
  checkQuotationStock: (id) => api.get(`/quotations/${id}/check-stock`),

  // ── Quotation stock hold and split ──────────────────────────────────────────
  // The preview returns a planHash which split-approve must echo back. If stock
  // moved in between, the server answers 409 SPLIT_PLAN_CHANGED with a fresh plan
  // so the approver re-confirms the new numbers instead of silently approving
  // quantities they never saw.
  getQuotationSplitPreview: (id) => api.get(`/quotations/${id}/split-preview`),
  approveQuotationSplit: async (id, planHash, idempotencyKey) => {
    const intent = `${id}:${planHash}`;
    const key = idempotencyKey || quotationSplitKeys.get(intent) || createIdempotencyKey();
    quotationSplitKeys.set(intent, key);
    const response = await api.post(
      `/quotations/${id}/split-approve`,
      { planHash },
      { headers: { 'Idempotency-Key': key } },
    );
    quotationSplitKeys.delete(intent);
    return response;
  },
  confirmQuotationStock: async (id, planHash, idempotencyKey) => {
    const intent = `confirm:${id}:${planHash}`;
    const key = idempotencyKey || quotationSplitKeys.get(intent) || createIdempotencyKey();
    quotationSplitKeys.set(intent, key);
    const response = await api.post(
      `/quotations/${id}/confirm-stock`,
      { planHash },
      { headers: { 'Idempotency-Key': key } },
    );
    quotationSplitKeys.delete(intent);
    return response;
  },
  releaseQuotationHold: (id, reason) => api.post(`/quotations/${id}/hold/release`, { reason }),
  extendQuotationHold: (id, data) => api.patch(`/quotations/${id}/hold/extend`, data),
  getQuotationSplitFamily: (id) => api.get(`/quotations/${id}/split-family`),
  reverseQuotationConversion: async (id, conversionId, data, idempotencyKey) => {
    const intent = `${conversionId}:${data.reason}`;
    const key = idempotencyKey || quotationReversalKeys.get(intent) || createIdempotencyKey();
    quotationReversalKeys.set(intent, key);
    const response = await api.post(
      `/quotations/${id}/conversions/${conversionId}/reverse`,
      data,
      { headers: { 'Idempotency-Key': key } }
    );
    quotationReversalKeys.delete(intent);
    return response;
  },
  deleteQuotation: (id) => api.delete(`/quotations/${id}`),
  getQuotationStats: () => api.get('/quotations/stats'),

  // Order Assignments
  assignBranch: (orderId, branchId) => api.patch(`/sales-orders/${orderId}/assign-branch`, { branchId }),
  assignTransport: (orderId, vehicleId) => api.patch(`/sales-orders/${orderId}/assign-transport`, { vehicleId }),
};

export default salesService;
