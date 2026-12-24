import api from '../config/api.js';

// Customer Review Earnings. The sales executive is always the signed-in user; no user id is sent.
const reviewService = {
  getSettings: () => api.get('/customer-reviews/settings'),
  // `formData` carries customerName, customerMobile, rating, reviewText and an optional `photo` file.
  create: (formData) => api.post('/customer-reviews', formData),
  getMine: (month) => api.get('/customer-reviews/mine', { params: { month } }),
  markGoogleShared: (id) => api.patch(`/customer-reviews/${id}/google-shared`),
  listAll: (params) => api.get('/customer-reviews', { params }),
};

export default reviewService;
