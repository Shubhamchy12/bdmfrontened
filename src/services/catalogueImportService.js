import api from '../config/api.js';

// Staging API for "Design Catalogue PDF (With Images)". Nothing here creates a product:
// reviewed products are saved through the normal products API (productApi.save).
const BASE = '/products/catalogue-import';

const catalogueImportService = {
  // The PDF can be large (up to 40 MB), so allow a long upload on a slow connection.
  start: (file, onUploadProgress) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post(BASE, formData, { timeout: 15 * 60 * 1000, onUploadProgress });
  },
  status: (jobId) => api.get(`${BASE}/${jobId}`),
  cancel: (jobId) => api.delete(`${BASE}/${jobId}`),
  // Images need the login token, so they are fetched as blobs instead of plain <img src>.
  imageBlob: (jobId, imageId, thumb = true) => api.get(`${BASE}/${jobId}/images/${imageId}`, {
    params: thumb ? { thumb: 1 } : undefined,
    responseType: 'blob',
  }),
  uploadImage: (jobId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post(`${BASE}/${jobId}/images`, formData);
  },
  checkDuplicates: (names) => api.post(`${BASE}/check-duplicates`, { names }),
  promote: (jobId, imageIds) => api.post(`${BASE}/${jobId}/promote`, { imageIds }),
  finish: (jobId, keepUrls) => api.post(`${BASE}/${jobId}/finish`, { keepUrls }),
};

export default catalogueImportService;
