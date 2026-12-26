import api, { createIdempotencyKey } from '../config/api.js';

const financeService = {
  // Dealer Ledger
  getDealers: (params) => api.get('/ledger/dealers', { params }),
  getDealerLedger: (dealerId, params) => api.get(`/ledger/dealer/${dealerId}`, { params }),
  addDealerEntry: (data) => api.post('/ledger/dealer', data),

  // Supplier Ledger
  getSuppliers: (params) => api.get('/ledger/suppliers', { params }),
  getSupplierLedger: (supplierId, params) => api.get(`/ledger/supplier/${supplierId}`, { params }),

  // Cheques
  getCheques: (params) => api.get('/cheques', { params }),
  getCheque: (id) => api.get(`/cheques/${id}`),
  getChequeStats: () => api.get('/cheques/stats'),
  getLinkableChequePayments: (params) => api.get('/cheques/linkable-payments', { params }),
  getChequeReDepositCandidates: (id) => api.get(`/cheques/${id}/re-deposit-candidates`),
  createCheque: (data) => api.post('/cheques', data),
  depositCheque: (id, data) => api.patch(`/cheques/${id}/deposit`, data),
  clearCheque: (id, data) => api.patch(`/cheques/${id}/clear`, data),
  bounceCheque: (id, data) => api.patch(`/cheques/${id}/bounce`, data),
  returnCheque: (id, data) => api.patch(`/cheques/${id}/return`, data),
  reDepositCheque: (id, data) => api.patch(`/cheques/${id}/re-deposit`, data),

  // Vouchers
  getVouchers: (params) => api.get('/vouchers', { params }),
  getVoucher: (id) => api.get(`/vouchers/${id}`),
  getVoucherStats: () => api.get('/vouchers/stats'),
  createVoucher: (data) => api.post('/vouchers', data),
  postVoucher: (id) => api.patch(`/vouchers/${id}/post`),
  cancelVoucher: (id) => api.patch(`/vouchers/${id}/cancel`),

  // Bank Accounts
  getBankAccounts: () => api.get('/vouchers/bank-accounts/list'),
  // Bank balances + cash in hand, for the dashboard Amount box.
  getBalanceSummary: () => api.get('/vouchers/balances/summary'),
  createBankAccount: (data) => api.post('/vouchers/bank-accounts', data),
  updateBankAccount: (id, data) => api.put(`/vouchers/bank-accounts/${id}`, data),

  // Cash/Bank Book
  getCashBankEntries: (params) => api.get('/vouchers/cash-bank-book/entries', { params }),

  // Sales Executive customer receipts (Voucher Entry receipt flow)
  lookupReceiptDealer: (params) => api.get('/se-receipts/dealer-lookup', { params, silent: true }), // page shows not-found itself
  // Payments against accepted quotations (Voucher Entry → Accepted Quotations)
  lookupQuotationReceipt: (mobile) => api.get('/quotation-receipts/lookup', { params: { mobile }, silent: true }),
  createQuotationReceipt: (data) => api.post('/quotation-receipts', data),
  getReceiptBankAccounts: () => api.get('/se-receipts/bank-accounts'),
  createSeReceipt: (data, idempotencyKey) => api.post('/se-receipts/receipts', data, {
    headers: { 'Idempotency-Key': idempotencyKey || createIdempotencyKey() },
  }),
  getPendingBankReceipts: (params) => api.get('/se-receipts/bank-pending', { params }),
  verifyBankReceipt: (id, data) => api.patch(`/se-receipts/payments/${id}/verify-bank`, data),

  // Cash in hand and handover to accountant (accountant sends OTP to the SE, SE tells it, accountant verifies)
  getCashSummary: () => api.get('/cash-handovers/summary'),
  getHandoverAccountants: () => api.get('/cash-handovers/accountants'),
  getIncomingHandovers: () => api.get('/cash-handovers/incoming'),
  getCashHandovers: (params) => api.get('/cash-handovers', { params }),
  createCashHandover: (data) => api.post('/cash-handovers', data),
  getMyPendingHandovers: () => api.get('/cash-handovers/mine/pending'),
  getCashHandover: (id) => api.get(`/cash-handovers/${id}`),
  sendHandoverOtp: (id) => api.post(`/cash-handovers/${id}/send-otp`),
  verifyCashHandover: (id, otp) => api.post(`/cash-handovers/${id}/verify`, { otp }),
  rejectCashHandover: (id, reason) => api.post(`/cash-handovers/${id}/reject`, { reason }),
  cancelCashHandover: (id) => api.post(`/cash-handovers/${id}/cancel`),

  // Product enquiries (Sales Executive -> accounts)
  // silent: the quotation button shows its own "Already sent" for a 409.
  createProductEnquiry: (data) => api.post('/product-enquiries', data, { silent: true }),
  // Polled by the quotation form every 15 s: no error toast when a check fails.
  getMyProductEnquiries: () => api.get('/product-enquiries/mine', { silent: true }),
  getProductEnquiries: (params) => api.get('/product-enquiries', { params }),
  markProductEnquirySent: (id) => api.patch(`/product-enquiries/${id}/sent`),
  closeProductEnquiry: (id) => api.patch(`/product-enquiries/${id}/close`),
  replyProductEnquiry: (id, data) => api.patch(`/product-enquiries/${id}/reply`, data),
  getProductEnquiryHint: (id) => api.get(`/product-enquiries/${id}/hint`),
  markProductEnquiryReplySeen: (id) => api.patch(`/product-enquiries/${id}/seen`, {}, { silent: true }),
  getProductEnquirySettings: () => api.get('/product-enquiries/settings'),
  saveProductEnquirySettings: (data) => api.put('/product-enquiries/settings', data),
};

export default financeService;
