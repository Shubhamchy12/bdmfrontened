import api from '../config/api.js';

const userService = {
  getUsers: (params = {}) => api.get('/users', { params }),
  getUser: (id) => api.get(`/users/${id}`),
  createUser: (data) => api.post('/users', data),
  updateUser: (id, data) => api.put(`/users/${id}`, data),
  deleteUser: (id) => api.delete(`/users/${id}`),
  resetPassword: (id, data) => api.post(`/users/${id}/reset-password`, data),
  updatePermissions: (id, data) => api.put(`/users/${id}/permissions`, data),
  resetPermissions: (id) => api.put(`/users/${id}/permissions/reset`),
  getPermissionsConfig: () => api.get('/users/permissions-config'),
  getAssignmentOptions: () => api.get('/users/assignment-options'),
  // Deactivation needs a reason, and returns 409 with a dealer list when the target
  // still holds dealers — the caller must pass a handover decision to proceed.
  deactivateUser: (id, data) => api.delete(`/users/${id}`, { data }),
  // Turns a deactivated account back on. The server refuses it when the linked
  // employee is Inactive or Terminated.
  reactivateUser: (id) => api.put(`/users/${id}`, { status: 'Active' }),

  // Role & permission insight (read-only analysis over the permission model)
  getRoleCatalogue: () => api.get('/users/roles'),
  // Add a new role / position. The server checks hierarchy and permission limits.
  createRole: (data) => api.post('/users/roles', data),
  getPermissionHolders: (permissionId) => api.get(`/users/permission-holders/${encodeURIComponent(permissionId)}`),
  getPermissionDrift: () => api.get('/users/permission-drift'),
  // Self-registered accounts waiting for approval
  deleteUserPermanently: (id, data) => api.delete(`/users/${id}/permanent`, { data }),
  getPendingSignups: () => api.get('/users/pending-signups'),
  approveSignup: (id, data) => api.post(`/users/${id}/approve`, data),
  rejectSignup: (id) => api.post(`/users/${id}/reject`),
};

export default userService;
