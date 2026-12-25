import { useEffect, useState } from 'react';
import { Select } from 'antd';
import api from '../../config/api.js';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import notificationService from '../../services/notificationService.js';
import { Menu, Bell, Building2, Briefcase } from 'lucide-react';

const Header = ({ onMenuToggle }) => {
  const { user, activeBranchId, hasPermission, activeCompanyIds, setActiveCompany, branchesForCompany, viewBranchIds, isMultiBranch, isAllBranches, setViewBranches, activeBranch } = useAuth();
  // Owners and super admins can switch freely. Anyone else works in the company and
  // branch given to them in User Management; with only one of each there is nothing
  // to switch, so the header shows it as a fixed label instead of a dropdown.
  const isGlobalUser = ['owner', 'super_admin'].includes(user?.role);
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [companies, setCompanies] = useState([]);
  const branches = branchesForCompany(activeCompanyIds);
  // Picks are staged while the dropdown is open and applied when it closes, because
  // applying reloads the page content and would close the dropdown after each click.
  const [branchDraft, setBranchDraft] = useState(null);
  const [branchOpen, setBranchOpen] = useState(false);
  const ALL = 'all';
  const currentIds = isAllBranches ? [ALL] : viewBranchIds;
  const shownBranchIds = branchDraft ?? currentIds;
  // "All branches" and specific branches are exclusive: picking one clears the other.
  const normalizePick = (ids, previous) => {
    const addedAll = ids.includes(ALL) && !previous.includes(ALL);
    if (addedAll) return [ALL];
    const specific = ids.filter((id) => id !== ALL);
    return specific.length ? specific : [ALL];
  };
  const applyBranches = (ids) => {
    setBranchDraft(null);
    const next = ids?.length ? ids : [ALL];
    if (next.join(',') !== currentIds.join(',')) setViewBranches(next);
  };

  useEffect(() => {
    if (!user) return;
    api.get('/masters/companies/lookup')
      .then((response) => {
        const list = response?.data || [];
        // Same rule as the server, so an older backend still shows only assigned companies.
        const assigned = (user.assignedCompanies || []).map((id) => String(id?._id || id));
        setCompanies(!isGlobalUser && assigned.length
          ? list.filter((company) => assigned.includes(String(company._id)))
          : list);
      })
      .catch(() => setCompanies([]));
  }, [user?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const companyLocked = !isGlobalUser && companies.length === 1;
  const branchLocked = !isGlobalUser && branches.length === 1;
  // A locked company is always the active one, so data is scoped to it.
  useEffect(() => {
    if (!companyLocked) return;
    const only = String(companies[0]._id);
    if (activeCompanyIds.length !== 1 || activeCompanyIds[0] !== only) setActiveCompany([only]);
  }, [companyLocked, companies]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeBranchId || !hasPermission('notification.inbox')) return;
    notificationService.getUnreadCount()
      .then((response) => setUnreadCount(response.data?.count || 0))
      .catch(() => setUnreadCount(0));
  }, [activeBranchId]);

  const getInitial = (name) => {
    if (!name) return 'U';
    return name.charAt(0).toUpperCase();
  };

  return (
    <header className="flex items-center justify-between h-16 px-4 bg-white border-b border-gray-200 shadow-sm lg:px-6">
      {/* Left: Hamburger + Logo */}
      <div className="flex items-center space-x-3">
        {/* Mobile hamburger */}
        <button
          onClick={onMenuToggle}
          className="p-2 text-gray-600 rounded-lg lg:hidden hover:bg-gray-100 transition-colors"
          aria-label="Toggle menu"
        >
          <Menu size={20} />
        </button>

        {/* Company Logo */}
        <div className="flex items-center space-x-2">
          <img
            src="/logo.jpeg"
            alt="BDMTILES"
            className="h-8 w-8 rounded object-contain"
            onError={(e) => {
              e.target.style.display = 'none';
            }}
          />
          <span className="text-lg font-bold text-gray-800 hidden sm:block">
            BDM<span className="text-[#FF5F03]">TILES</span>
          </span>
        </div>
      </div>

      {/* Active business branch */}
      <div className="flex-1 flex justify-center items-center gap-6 px-3">
        {/* Company and branch as two separate labelled chips. */}
        {companyLocked && (
          <div className="flex items-center gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-4 py-1.5 max-w-sm min-w-0 shadow-sm" title="Company assigned to you in User Management">
            <div className="flex shrink-0 flex-col items-center leading-none">
              <span className="grid h-6 w-6 place-items-center rounded-md bg-white text-[#FF5F03] shadow-sm"><Briefcase size={14} /></span>
              <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#FF5F03]">Company</span>
            </div>
            <div className="min-w-0 truncate text-sm font-semibold text-gray-800">{companies[0].tradeName || companies[0].legalName}</div>
          </div>
        )}
        {!companyLocked && companies.length > 0 && (
          // A div, not a label: a label would forward clicks and close the multi-select.
          <div className="flex items-center gap-2 text-sm text-gray-600 max-w-sm w-full">
            <div className="flex shrink-0 flex-col items-center leading-none">
              <Briefcase size={16} className="text-[#FF5F03]" />
              <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#FF5F03]">Company</span>
            </div>
            <Select
              mode="multiple"
              aria-label="Active companies"
              allowClear
              maxTagCount="responsive"
              placeholder="All companies"
              value={activeCompanyIds}
              onChange={setActiveCompany}
              optionFilterProp="label"
              className="w-full"
              options={companies.map((company) => ({
                value: company._id,
                label: company.tradeName || company.legalName,
              }))}
            />
          </div>
        )}
        {companyLocked && branchLocked && <span className="mx-3 h-9 w-0.5 shrink-0 rounded-full bg-gray-300" aria-hidden="true" />}
        {branchLocked ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-1.5 max-w-sm min-w-0 shadow-sm" title="Branch assigned to you in User Management">
            <div className="flex shrink-0 flex-col items-center leading-none">
              <span className="grid h-6 w-6 place-items-center rounded-md bg-white text-blue-600 shadow-sm"><Building2 size={14} /></span>
              <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-blue-500">Branch</span>
            </div>
            <div className="min-w-0 truncate text-sm font-semibold text-gray-800">
              {branches[0].name}
              {branches[0].branchCode ? <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-600">{branches[0].branchCode}</span> : null}
            </div>
          </div>
        ) : branches.length > 0 ? (
          <div className="flex flex-col max-w-sm w-full">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <div className="flex shrink-0 flex-col items-center leading-none">
                <Building2 size={16} className="text-blue-600" />
                <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-blue-500">Branch</span>
              </div>
              <Select
                mode="multiple"
                aria-label="Branches"
                maxTagCount="responsive"
                placeholder="All branches"
                className="w-full"
                value={shownBranchIds}
                disabled={branches.length === 1}
                optionFilterProp="label"
                onChange={(ids) => {
                  const next = normalizePick(ids, shownBranchIds);
                  if (branchOpen) setBranchDraft(next);
                  else applyBranches(next); // a tag removed with its x while closed
                }}
                onDropdownVisibleChange={(open) => {
                  setBranchOpen(open);
                  if (!open && branchDraft) applyBranches(branchDraft);
                }}
                options={[
                  ...(branches.length > 1 ? [{ value: ALL, label: 'All branches' }] : []),
                  ...branches.map((branch) => ({
                  value: String(branch._id),
                  label: `${branch.branchCode ? `${branch.branchCode} — ` : ''}${branch.name}`,
                  })),
                ]}
              />
            </div>
          </div>
        ) : (
          <span className="text-xs text-amber-700">Create or assign a business branch</span>
        )}
      </div>

      {/* Right: Notifications + User Info */}
      <div className="flex items-center space-x-4">
        {/* Notification bell */}
        {hasPermission('notification.inbox') && <button
          className="relative p-2 text-gray-500 rounded-lg hover:bg-gray-100 transition-colors border-0 outline-none"
          aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
          onClick={() => navigate('/notifications')}
        >
          <Bell size={20} />
          {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>}

        {/* User Info */}
        <button
          type="button"
          onClick={() => navigate('/my-account')}
          title="My account"
          className="flex items-center space-x-3 rounded-lg px-2 py-1 bg-transparent border-0 cursor-pointer hover:bg-gray-100 transition-colors"
        >
          <div className="hidden sm:block text-right">
            <p className="text-sm font-medium text-gray-800 leading-tight">
              {user?.name || 'User'}
            </p>
            <p className="text-xs text-gray-500 capitalize leading-tight">
              {user?.role?.replace(/_/g, ' ') || 'Staff'}
            </p>
          </div>

          {/* Avatar */}
          <div className="flex items-center justify-center w-9 h-9 rounded-full bg-[#FF5F03] text-white font-semibold text-sm">
            {getInitial(user?.name)}
          </div>
        </button>
      </div>
    </header>
  );
};

export default Header;
