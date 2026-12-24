import api from '../config/api.js';

// Self-service endpoints. The server resolves the employee from the login, so no ids
// of the employee or user are ever sent from here.
const selfService = {
  getProfile: () => api.get('/me/profile'),
  getAttendance: (month) => api.get('/me/attendance', { params: { month } }),
  getLeaves: () => api.get('/me/leaves'),
  getSalarySlips: (params) => api.get('/me/salary-slips', { params }),
  getSalarySlip: (id) => api.get(`/me/salary-slips/${id}`),
  getMyReviewEarnings: (month) => api.get('/me/review-earnings', { params: { month } }),
};

export default selfService;
