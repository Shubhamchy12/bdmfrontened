import api from '../config/api.js';

const masterService = {
  // Dealer Types
  getDealerTypes: (params) => api.get('/masters/dealer-types', { params }),
  createDealerType: (data) => api.post('/masters/dealer-types', data),
  updateDealerType: (id, data) => api.put(`/masters/dealer-types/${id}`, data),
  deleteDealerType: (id) => api.delete(`/masters/dealer-types/${id}`),

  // Dealer Categories
  getDealerCategories: (params) => api.get('/masters/dealer-categories', { params }),
  createDealerCategory: (data) => api.post('/masters/dealer-categories', data),
  updateDealerCategory: (id, data) => api.put(`/masters/dealer-categories/${id}`, data),
  deleteDealerCategory: (id) => api.delete(`/masters/dealer-categories/${id}`),

  // Regions
  getRegions: (params) => api.get('/masters/regions', { params }),
  createRegion: (data) => api.post('/masters/regions', data),
  updateRegion: (id, data) => api.put(`/masters/regions/${id}`, data),
  deleteRegion: (id) => api.delete(`/masters/regions/${id}`),

  // Routes
  getRoutes: (params) => api.get('/masters/routes', { params }),
  createRoute: (data) => api.post('/masters/routes', data),
  updateRoute: (id, data) => api.put(`/masters/routes/${id}`, data),
  deleteRoute: (id) => api.delete(`/masters/routes/${id}`),

  // Dealers
  getDealers: (params) => api.get('/masters/dealers', { params }),
  getDealer: (id) => api.get(`/masters/dealers/${id}`),
  createDealer: (data) => api.post('/masters/dealers', data),
  updateDealer: (id, data) => api.put(`/masters/dealers/${id}`, data),
  deleteDealer: (id) => api.delete(`/masters/dealers/${id}`),
  getDealerStats: () => api.get('/masters/dealers/stats'),
  getSalesExecutives: () => api.get('/masters/dealers/sales-executives'),
  getDealerAssignmentSummary: () => api.get('/masters/dealers/assignment-summary'),
  bulkAssignDealers: (data) => api.post('/masters/dealers/bulk-assign', data),
  // The dealer's own app users — employees the dealer created from the Dealer App.
  // Read-only for staff: BDMTILES can see who a dealer has given access to, but
  // managing them stays with the dealer.
  getDealerEmployees: (dealerId) => api.get(`/masters/dealers/${dealerId}/employees`),
  // Warn before a save fails when a mobile is already used by another dealer,
  // a dealer employee, a staff user or an HRMS employee.
  checkDealerMobile: (mobile, excludeId) => api.get('/masters/dealers/mobile-availability', {
    params: { mobile, ...(excludeId ? { excludeId } : {}) },
  }),

  // Suppliers
  getSuppliers: (params) => api.get('/masters/suppliers', { params }),
  getSupplier: (id) => api.get(`/masters/suppliers/${id}`),
  createSupplier: (data) => api.post('/masters/suppliers', data),
  updateSupplier: (id, data) => api.put(`/masters/suppliers/${id}`, data),
  deleteSupplier: (id) => api.delete(`/masters/suppliers/${id}`),

  // Branches
  getBranches: (params) => api.get('/masters/branches', { params }),
  getBranch: (id) => api.get(`/masters/branches/${id}`),
  createBranch: (data) => api.post('/masters/branches', data),
  updateBranch: (id, data) => api.put(`/masters/branches/${id}`, data),
  deleteBranch: (id) => api.delete(`/masters/branches/${id}`),
  // Companies (legal entities)
  getCompanies: (params) => api.get('/masters/companies', { params }),
  // Active companies only; open to any signed-in user (no company.master needed).
  getCompanyLookup: () => api.get('/masters/companies/lookup'),
  getCompany: (id) => api.get(`/masters/companies/${id}`),
  createCompany: (data) => api.post('/masters/companies', data),
  updateCompany: (id, data) => api.put(`/masters/companies/${id}`, data),
  deleteCompany: (id) => api.delete(`/masters/companies/${id}`),
  getBranchSettings: (id) => api.get(`/masters/branches/${id}/settings`),
  updateBranchSettings: (id, data) => api.put(`/masters/branches/${id}/settings`, data),

  // Warehouses
  getWarehouses: (params) => api.get('/masters/warehouses', { params }),
  createWarehouse: (data) => api.post('/masters/warehouses', data),
  updateWarehouse: (id, data) => api.put(`/masters/warehouses/${id}`, data),
  deleteWarehouse: (id) => api.delete(`/masters/warehouses/${id}`),
  getWarehouseTypes: () => api.get('/masters/warehouses/types'),
  // Branch employees for the manager picker, plus the branch's working hours.
  getWarehouseManagerOptions: (params) => api.get('/masters/warehouses/manager-options', { params }),

  // Expense Categories
  getExpenseCategories: (params) => api.get('/masters/expense-categories', { params }),
  createExpenseCategory: (data) => api.post('/masters/expense-categories', data),
  updateExpenseCategory: (id, data) => api.put(`/masters/expense-categories/${id}`, data),
  deleteExpenseCategory: (id) => api.delete(`/masters/expense-categories/${id}`),

  // Vehicles
  getVehicles: (params) => api.get('/masters/vehicles', { params }),
  createVehicle: (data) => api.post('/masters/vehicles', data),
  updateVehicle: (id, data) => api.put(`/masters/vehicles/${id}`, data),
  deleteVehicle: (id) => api.delete(`/masters/vehicles/${id}`),
};

export default masterService;
