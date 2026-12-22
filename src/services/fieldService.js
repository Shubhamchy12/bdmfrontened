// Sales Executive web app ("field app"). Every call goes to the same backend the mobile
// app uses: /sales-executive/me/* for the executive's own work, /sales-executive/monitoring/*
// for managers. Leads, quotations and orders use their existing services.
import api, { createIdempotencyKey } from '../config/api.js';

const SE = '/sales-executive';
const withKey = (key) => ({ headers: { 'Idempotency-Key': key || createIdempotencyKey() } });

const fieldService = {
  // Uploads (selfie, visit photo, bill, receipt) -> [{ url }]
  upload: (files) => {
    const form = new FormData();
    (Array.isArray(files) ? files : [files]).forEach((file, i) => form.append('images', file, file.name || `photo-${i + 1}.jpg`));
    return api.post(`${SE}/me/uploads`, form, { timeout: 120000 });
  },

  // Dashboard + day
  dashboard: () => api.get(`${SE}/me/dashboard`),
  day: (date, { trail = true, silent = false } = {}) => api.get(`${SE}/me/day`, { params: { date, trail: trail ? 1 : 0 }, silent }),
  range: (from, to) => api.get(`${SE}/me/range`, { params: { from, to } }),
  plan: () => api.get(`${SE}/me/plan`),
  followUps: (days = 7) => api.get(`${SE}/me/follow-ups`, { params: { days } }),
  geocode: (lat, lng) => api.get(`${SE}/me/geocode`, { params: { lat, lng } }),

  // Attendance
  attendanceToday: () => api.get(`${SE}/me/attendance/today`),
  attendanceHistory: (limit = 30) => api.get(`${SE}/me/attendance/history`, { params: { limit } }),
  punchIn: (data) => api.post(`${SE}/me/attendance/punch-in`, { ...data, channel: 'web' }),
  punchOut: (data) => api.post(`${SE}/me/attendance/punch-out`, { ...data, channel: 'web' }),

  // Tracking
  // Background calls: silent, the page shows tracking state itself.
  trackingStatus: () => api.get(`${SE}/me/tracking/status`, { silent: true }),
  ping: (data) => api.post(`${SE}/me/tracking/ping`, data, { silent: true }),

  // Visits
  activeVisit: () => api.get(`${SE}/me/visits/active`),
  visits: (params) => api.get(`${SE}/me/visits`, { params: { scope: 'all', ...params } }),
  checkInDealer: (dealerId, data) => api.post(`${SE}/me/dealers/${dealerId}/visits/check-in`, { ...data, channel: 'web' }),
  checkInOther: (data) => api.post(`${SE}/me/visits/check-in`, data),
  saveVisitDetails: (id, data) => api.patch(`${SE}/me/visits/${id}/details`, data),
  checkOut: (id, data) => api.patch(`${SE}/me/visits/${id}/check-out`, data),
  missVisit: (id, reason) => api.patch(`${SE}/me/visits/${id}/miss`, { reason }),
  // Visit form choices (same list the mobile app gets) and check-in pickers.
  visitFormOptions: () => api.get(`${SE}/me/visits/form-options`, { silent: true }),
  visitParties: (type, q, limit = 20) => api.get(`${SE}/me/visits/parties`, { params: { type, q: q || undefined, limit }, silent: true }),
  visitDuplicates: ({ phone, name }) => api.get(`${SE}/me/visits/duplicates`, { params: { phone: phone || undefined, name: name || undefined }, silent: true }),

  // Dealers
  dealers: (params) => api.get(`${SE}/me/dealers`, { params }),
  dealerInsights: (id) => api.get(`${SE}/me/dealers/${id}/insights`),
  dealerOutstanding: (id) => api.get(`${SE}/me/dealers/${id}/outstanding`),
  routes: () => api.get(`${SE}/me/routes`),

  // Expenses
  expenses: (params) => api.get(`${SE}/me/expenses`, { params }),
  expenseStats: () => api.get(`${SE}/me/expenses/stats`),
  createExpense: (data, key) => api.post(`${SE}/me/expenses`, data, withKey(key)),

  // Collections
  collections: (params) => api.get(`${SE}/me/collections`, { params }),
  collectionStats: () => api.get(`${SE}/me/collections/stats`),
  createCollection: (data, key) => api.post(`${SE}/me/collections`, data, withKey(key)),

  // Targets
  targetProgress: () => api.get(`${SE}/me/target-progress`),

  // Dealer chat
  threads: () => api.get(`${SE}/me/messages/threads`),
  unreadCount: () => api.get(`${SE}/me/messages/unread-count`),
  messages: (dealerId) => api.get(`${SE}/me/messages/${dealerId}`),
  sendMessage: (dealerId, body) => api.post(`${SE}/me/messages/${dealerId}`, { body }),

  // Dealer order requests raised by this executive
  myOrderRequests: (params) => api.get('/dealer-order-requests/mine', { params }),
  myOrderRequest: (id) => api.get(`/dealer-order-requests/mine/${id}`),
  orderRequestDealers: (search) => api.get('/dealer-order-requests/options/dealers', { params: { search: search || undefined, limit: 30 }, silent: true }),
  orderRequestProducts: (dealer, search) => api.get('/dealer-order-requests/options/products', { params: { dealer, search: search || undefined, limit: 30 }, silent: true }),
  createOrderRequest: (data, key) => api.post('/dealer-order-requests', data, withKey(key)),
  // SE-scoped processing of an approved request: stock plan, then reserve into a sales order.
  orderRequestStockPlan: (id) => api.post(`${SE}/me/order-requests/${id}/stock-plan`),
  processOrderRequest: (id, data) => api.post(`${SE}/me/order-requests/${id}/process`, data),

  // ── Managers ──────────────────────────────────────────────────────────────────
  team: (date, { silent = false } = {}) => api.get(`${SE}/monitoring/executives`, { params: { date }, silent }),
  executiveDay: (id, date) => api.get(`${SE}/monitoring/executives/${id}/day`, { params: { date } }),
  executiveRange: (id, from, to) => api.get(`${SE}/monitoring/executives/${id}/range`, { params: { from, to } }),
  executiveProfile: (id) => api.get(`${SE}/monitoring/executives/${id}/profile`),
  executiveVisits: (id, params) => api.get(`${SE}/monitoring/executives/${id}/visits`, { params }),
  createTarget: (data) => api.post('/targets', data),
  targetMeta: () => api.get('/targets/meta'),
  missedVisits: (params) => api.get(`${SE}/monitoring/missed-visits`, { params }),
};

export default fieldService;
