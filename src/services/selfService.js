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

  // Check-in / check-out with a live photo
  getToday: () => api.get('/me/attendance/today'),
  uploadSelfie: (file) => {
    const form = new FormData();
    form.append('images', file, file.name || 'selfie.jpg');
    return api.post('/me/uploads/selfie', form, { timeout: 120000 });
  },
  checkIn: (data) => api.post('/me/attendance/check-in', data),
  checkOut: (data) => api.post('/me/attendance/check-out', data),

  // Leave
  applyLeave: (data) => api.post('/me/leaves', data),
  cancelLeave: (id) => api.patch(`/me/leaves/${id}/cancel`),
};

export default selfService;
