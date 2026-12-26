import api from '../config/api.js';

// Shade / batch lot master and lot-wise stock (backend: /shade-lots).
const shadeLotService = {
  list: (params) => api.get('/shade-lots', { params }),
  create: (data) => api.post('/shade-lots', data),
  update: (id, data) => api.put(`/shade-lots/${id}`, data),
  stock: (params) => api.get('/shade-lots/stock', { params }),
};

export default shadeLotService;
