import api from '../config/api.js';

const productService = {
  getProducts: (params) => api.get('/products', { params }),
  getProduct: (id) => api.get(`/products/${id}`),
  createProduct: (data) => api.post('/products', data),
  updateProduct: (id, data) => api.put(`/products/${id}`, data),
  deleteProduct: (id) => api.delete(`/products/${id}`),
  getStats: () => api.get('/products/stats'),
  getFilterOptions: () => api.get('/products/filter-options'),

  // Shared API client removes the JSON content type so the browser can add the multipart boundary.
  uploadImages: (files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return api.post('/products/upload-images', formData);
  },

  // Two-step import. parse: file -> rows (nothing saved). save: edited rows -> products.
  parseImportFile: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/products/import/parse', formData, { timeout: 300000 });
  },
  saveImportRows: (payload) => api.post('/products/import/save', payload, { timeout: 600000 }),

  // Catalogue PDF -> images for existing products (match by name, then apply).
  matchCatalogueImages: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/products/catalogue-images/match', formData, { timeout: 300000 });
  },
  applyCatalogueImages: (payload) => api.post('/products/catalogue-images/apply', payload, { timeout: 300000 }),

  // Bulk price update — brand/category/product-wise
  bulkPriceUpdate: (data) => api.post('/products/bulk-price-update', data),
};

export default productService;
