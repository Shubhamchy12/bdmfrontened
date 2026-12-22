import api from '../config/api.js';

// Sticker print API. The product list uses the existing productService (/products), so there
// is no second product endpoint here. The api client returns the response body: { success, data }.
const stickerService = {
  // ZPL for products, built on the server by the same builder the preview uses.
  getZpl: (body) => api.post('/sticker/zpl', body),
  getSettings: () => api.get('/sticker/settings'),
  saveSettings: (settings) => api.put('/sticker/settings', settings),
  // Logging must never block printing, so it is silent; a failure is reported by the caller.
  logPrint: (entries) => api.post('/sticker/print-log', { entries }, { silent: true }),
  getPrintLog: (params) => api.get('/sticker/print-log', { params }),
};

export default stickerService;
