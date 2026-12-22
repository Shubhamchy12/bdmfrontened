import api from '../config/api.js';

// The shared item type config (fields, units, columns, rules, conversions) lives on the
// backend. The api client already returns the response body: { success, data }.
const itemTypeService = {
  getConfig: (params) => api.get('/item-type-config', { params }),
  // Which existing category each item type files its products under. The product form fills
  // Product.category from this, so the user never picks it. Types it cannot match come back in
  // `missing`; nothing is created.
  getDefaultCategories: () => api.get('/item-type-config/default-categories'),
};

export default itemTypeService;
