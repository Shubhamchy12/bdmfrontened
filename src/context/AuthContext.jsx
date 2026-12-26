import { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { message } from 'antd';
import api from '../config/api.js';
import { stopRealtime } from '../lib/realtime.js';

const AuthContext = createContext();
const ACTIVE_BRANCH_KEY = 'bdmtiles_active_branch';
const ACTIVE_COMPANY_KEY = 'bdmtiles_active_company';
// Branches picked for viewing: 'all', or comma-separated ids. With several ids the
// first is the working branch; with 'all' the header branch picker's working
// branch (ACTIVE_BRANCH_KEY) is used for saving. config/api.js reads this key.
// No stored value means a fresh sign-in, which starts on All branches.
const VIEW_BRANCHES_KEY = 'bdmtiles_view_branches';

const branchId = (branch) => String(branch?._id || branch || '');
const PRODUCT_WRITE_PERMISSIONS = ['product.master', 'products.create', 'products.update', 'products.delete'];
const LEGACY_PERMISSION_ALIASES = {
  'lead.management': ['lead.view', 'lead.create', 'lead.update', 'lead.assign', 'lead.app', 'lead.respond', 'lead.followup', 'lead.convert', 'lead.delete'],
  'cheque.management': ['cheque.view', 'cheque.create', 'cheque.deposit', 'cheque.clear', 'cheque.bounce', 'cheque.return'],
  'delivery.management': ['delivery.view', 'delivery.execute', 'delivery.verify', 'delivery.complete', 'delivery.fail'],
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(localStorage.getItem('bdmtiles_token'));
  const [activeBranch, setActiveBranchState] = useState(null);
  const [branchEpoch, setBranchEpoch] = useState(0);
  // Companies are a header-level filter above branch. Several can be chosen; an
  // empty list means all companies. Stored comma-separated.
  const [activeCompanyId, setActiveCompanyIdState] = useState(() => localStorage.getItem(ACTIVE_COMPANY_KEY) || '');
  const activeCompanyIds = activeCompanyId ? activeCompanyId.split(',').filter(Boolean) : [];
  const [viewBranchIds, setViewBranchIdsState] = useState(() => (localStorage.getItem(VIEW_BRANCHES_KEY) || '').split(',').filter(Boolean));

  const applyUser = useCallback((nextUser) => {
    const branches = (nextUser?.assignedBranches || []).filter((branch) => branch?.status !== 'inactive');
    const savedId = localStorage.getItem(ACTIVE_BRANCH_KEY);
    const defaultId = branchId(nextUser?.defaultBranch);
    const selected = branches.find((branch) => branchId(branch) === savedId)
      || branches.find((branch) => branchId(branch) === defaultId)
      || branches[0]
      || null;

    setUser(nextUser);
    setActiveBranchState(selected);
    const validIds = new Set(branches.map(branchId));
    const savedRaw = localStorage.getItem(VIEW_BRANCHES_KEY);
    let view = [];
    if ((savedRaw === null || savedRaw === 'all') && branches.length > 1) {
      view = ['all'];
    } else {
      const savedView = String(savedRaw || '').split(',').filter((id) => validIds.has(id));
      if (selected && savedView.length > 1 && savedView[0] === branchId(selected)) view = savedView;
    }
    setViewBranchIdsState(view);
    if (view.length) localStorage.setItem(VIEW_BRANCHES_KEY, view.join(','));
    else if (selected) localStorage.setItem(VIEW_BRANCHES_KEY, branchId(selected));
    else localStorage.removeItem(VIEW_BRANCHES_KEY);
    if (selected) localStorage.setItem(ACTIVE_BRANCH_KEY, branchId(selected));
    else localStorage.removeItem(ACTIVE_BRANCH_KEY);
    if (nextUser) localStorage.setItem('bdmtiles_user', JSON.stringify(nextUser));
  }, []);

  const applySession = useCallback((response) => {
    if (response?.token) {
      localStorage.setItem('bdmtiles_token', response.token);
      setToken(response.token);
    }
    if (response?.user) applyUser(response.user);
  }, [applyUser]);

  const clearAuth = useCallback(() => {
    // Close the realtime connection with the session, so a signed-out browser is
    // not still subscribed to the support room.
    stopRealtime();
    setUser(null);
    setToken(null);
    setActiveBranchState(null);
    localStorage.removeItem('bdmtiles_token');
    localStorage.removeItem('bdmtiles_user');
    localStorage.removeItem(ACTIVE_BRANCH_KEY);
    localStorage.removeItem(ACTIVE_COMPANY_KEY);
    setActiveCompanyIdState('');
    localStorage.removeItem(VIEW_BRANCHES_KEY);
    setViewBranchIdsState([]);
  }, []);

  const refreshUser = useCallback(async () => {
    const response = await api.get('/auth/me');
    if (response.success) {
      applyUser(response.user);
      setToken(localStorage.getItem('bdmtiles_token'));
      return response.user;
    }
    return null;
  }, [applyUser]);

  const checkAuth = useCallback(async () => {
    try {
      const nextUser = await refreshUser();
      if (!nextUser) clearAuth();
    } catch (error) {
      console.error('Auth check failed:', error.message);
      if (error.status === 401) clearAuth();
    } finally {
      setLoading(false);
    }
  }, [clearAuth, refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      // Tell the user why the app is sending them back to login, instead of
      // silently clearing the session and leaving blank/failed screens behind.
      if (localStorage.getItem('bdmtiles_token')) {
        message.warning('Your session has expired. Please sign in again.');
      }
      clearAuth();
      setLoading(false);
    };
    const handleRefreshed = (event) => applySession(event.detail);
    window.addEventListener('bdmtiles:auth-unauthorized', handleUnauthorized);
    window.addEventListener('bdmtiles:auth-refreshed', handleRefreshed);
    checkAuth();
    return () => {
      window.removeEventListener('bdmtiles:auth-unauthorized', handleUnauthorized);
      window.removeEventListener('bdmtiles:auth-refreshed', handleRefreshed);
    };
  }, [applySession, checkAuth, clearAuth]);

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password }, { skipAuthRefresh: true });
      if (!response.success) return { success: false, error: response.message || 'Login failed' };
      applySession(response);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message || 'Login failed' };
    }
  };

  const logout = async () => {
    try { await api.post('/auth/logout', {}, { skipAuthRefresh: true }); }
    catch { /* Local logout remains authoritative. */ }
    finally { clearAuth(); }
  };

  const logoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
      clearAuth();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message || 'Unable to log out all sessions' };
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    try {
      const response = await api.post('/auth/change-password', { currentPassword, newPassword });
      if (!response.success) return { success: false, error: response.message || 'Unable to change password' };
      applySession(response);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message || 'Unable to change password' };
    }
  };

  const forgotPassword = async (email) => {
    try {
      const response = await api.post('/auth/forgot-password', { email }, { skipAuthRefresh: true });
      return { success: true, message: response.message, devResetToken: response.devResetToken };
    } catch (error) {
      return { success: false, error: error.message || 'Unable to request password reset' };
    }
  };

  const resetPassword = async (resetToken, newPassword) => {
    try {
      const response = await api.post(
        '/auth/reset-password',
        { token: resetToken, newPassword },
        { skipAuthRefresh: true }
      );
      clearAuth();
      return { success: true, message: response.message };
    } catch (error) {
      return { success: false, error: error.message || 'Unable to reset password' };
    }
  };

  const setActiveBranch = (nextBranchId) => {
    const selected = (user?.assignedBranches || []).find((branch) => branchId(branch) === String(nextBranchId));
    if (!selected || selected.status === 'inactive') return false;
    localStorage.setItem(ACTIVE_BRANCH_KEY, branchId(selected));
    localStorage.setItem(VIEW_BRANCHES_KEY, branchId(selected));
    setViewBranchIdsState([]);
    setActiveBranchState(selected);
    setBranchEpoch((epoch) => epoch + 1);
    window.dispatchEvent(new CustomEvent('bdmtiles:branch-changed', { detail: selected }));
    return true;
  };

  // Pick one or more branches to view. One id behaves exactly like the single
  // branch picker. With several, lists and reports show all of them together and
  // the first id stays the working branch that new records are saved to.
  const setViewBranches = (nextIds) => {
    if ((nextIds || []).includes('all')) {
      localStorage.setItem(VIEW_BRANCHES_KEY, 'all');
      setViewBranchIdsState(['all']);
      setBranchEpoch((epoch) => epoch + 1);
      window.dispatchEvent(new CustomEvent('bdmtiles:branch-changed', { detail: activeBranch }));
      return true;
    }
    const valid = new Set((user?.assignedBranches || [])
      .filter((branch) => branch.status !== 'inactive').map(branchId));
    const ids = [...new Set((nextIds || []).map(String))].filter((id) => valid.has(id));
    if (!ids.length) return false;
    if (ids.length === 1) return setActiveBranch(ids[0]);
    const working = (user?.assignedBranches || []).find((branch) => branchId(branch) === ids[0]);
    localStorage.setItem(ACTIVE_BRANCH_KEY, ids[0]);
    localStorage.setItem(VIEW_BRANCHES_KEY, ids.join(','));
    setActiveBranchState(working);
    setViewBranchIdsState(ids);
    setBranchEpoch((epoch) => epoch + 1);
    window.dispatchEvent(new CustomEvent('bdmtiles:branch-changed', { detail: working }));
    return true;
  };

  // Branches linked to a company. A branch with no company data is kept visible
  // so an unconfigured branch is never hidden from its users.
  const branchesForCompany = (companyIdOrIds) => (user?.assignedBranches || []).filter((branch) => {
    const wanted = (Array.isArray(companyIdOrIds) ? companyIdOrIds : String(companyIdOrIds || '').split(','))
      .map(String).filter(Boolean);
    if (!wanted.length) return true;
    if (!Array.isArray(branch.companies)) return true;
    return branch.companies.map(String).some((id) => wanted.includes(id));
  });

  const setActiveCompany = (nextCompanyIds) => {
    const list = Array.isArray(nextCompanyIds) ? nextCompanyIds : String(nextCompanyIds || '').split(',');
    const id = [...new Set(list.map(String).filter(Boolean))].join(',');
    if (id) localStorage.setItem(ACTIVE_COMPANY_KEY, id);
    else localStorage.removeItem(ACTIVE_COMPANY_KEY);
    setActiveCompanyIdState(id);
    // Keep the viewed branches inside the chosen companies.
    const options = branchesForCompany(id).filter((branch) => branch.status !== 'inactive');
    const optionIds = new Set(options.map(branchId));
    // One company picked: switch straight to that company's branch, so the header
    // never shows a branch of another company (or "All branches") after the change.
    const chosen = id ? id.split(',') : [];
    if (chosen.length === 1 && options.length) {
      const current = viewBranchIds[0] === 'all' ? [] : (viewBranchIds.length ? viewBranchIds : [branchId(activeBranch)]);
      const stillInside = current.length === 1 && optionIds.has(current[0]);
      if (!stillInside) setActiveBranch(branchId(options[0]));
      else setBranchEpoch((epoch) => epoch + 1);
      return;
    }
    // All branches: the server narrows to the chosen companies; just reload data.
    if (viewBranchIds[0] === 'all') {
      if (options.length && !optionIds.has(branchId(activeBranch))) {
        const first = options[0];
        localStorage.setItem(ACTIVE_BRANCH_KEY, branchId(first));
        setActiveBranchState(first);
      }
      setBranchEpoch((epoch) => epoch + 1);
      return;
    }
    const current = viewBranchIds.length ? viewBranchIds : [branchId(activeBranch)];
    const kept = current.filter((branch) => optionIds.has(branch));
    if (options.length && kept.length !== current.length) {
      setViewBranches(kept.length ? kept : [branchId(options[0])]);
    }
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    if (user.role === 'super_admin' || user.role === 'owner') return true;
    const permissions = user.permissions || [];
    // Mirrors the server: a Sales Executive only views products, so product write
    // grants never count for that role (any of them still means "can view").
    if (permission === 'products.view' && PRODUCT_WRITE_PERMISSIONS.some((id) => permissions.includes(id))) return true;
    if (user.role === 'sales_executive' && PRODUCT_WRITE_PERMISSIONS.includes(permission)) return false;
    const module = permission.split('.')[0];
    const hasLegacyAlias = Object.entries(LEGACY_PERMISSION_ALIASES)
      .some(([legacy, aliases]) => permissions.includes(legacy) && aliases.includes(permission));
    return permissions.includes('*')
      || permissions.includes(permission)
      || permissions.includes(`${module}.*`)
      || hasLegacyAlias;
  };

  const hasAnyPermission = (permissions = []) => permissions.some(hasPermission);

  return (
    <AuthContext.Provider value={{
      user,
      token,
      loading,
      login,
      logout,
      logoutAll,
      changePassword,
      forgotPassword,
      resetPassword,
      refreshUser,
      hasPermission,
      hasAnyPermission,
      activeBranch,
      activeBranchId: branchId(activeBranch),
      setActiveBranch,
      viewBranchIds: viewBranchIds[0] === 'all' ? [] : (viewBranchIds.length ? viewBranchIds : (activeBranch ? [branchId(activeBranch)] : [])),
      isAllBranches: viewBranchIds[0] === 'all',
      isMultiBranch: viewBranchIds[0] === 'all' || viewBranchIds.length > 1,
      setViewBranches,
      activeCompanyId,
      activeCompanyIds,
      setActiveCompany,
      branchesForCompany,
      branchEpoch,
      isAuthenticated: !!user,
      isSuperAdmin: user?.role === 'super_admin',
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
