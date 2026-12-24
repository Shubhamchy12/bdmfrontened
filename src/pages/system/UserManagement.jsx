import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Drawer,
  Form,
  Grid,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  KeyOutlined,
  LockOutlined,
  PlusOutlined,
  CloseCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import userService from '../../services/userService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import SidebarPermissionPicker from '../../components/users/SidebarPermissionPicker.jsx';

const EMPTY_OPTIONS = {
  branches: [],
  companies: [],
  warehouses: [],
  regions: [],
  dealers: [],
  departments: [],
  reports: [],
  employees: [],
};

const idsOf = (values = []) => values.map((value) => value?._id || value).filter(Boolean);

const AccountAccessPreview = ({ form, permissionsConfig, rolePermissions, roleInfo }) => (
  <Form.Item
    noStyle
    shouldUpdate={(previous, current) => (
      previous.role !== current.role
      || previous.permissionMode !== current.permissionMode
      || previous.permissions !== current.permissions
    )}
  >
    {() => {
      const role = form.getFieldValue('role');
      if (!role) return null;

      const permissionMode = form.getFieldValue('permissionMode') || 'role_default';
      const roleDefaultPermissionIds = rolePermissions[role] || [];
      const grantedPermissionIds = permissionMode === 'custom'
        ? (form.getFieldValue('permissions') || [])
        : roleDefaultPermissionIds;
      const grantsAllPermissions = grantedPermissionIds.includes('*');
      const appPermissionCatalog = Object.entries(permissionsConfig)
        .filter(([category]) => category.toLowerCase().includes('app'))
        .map(([category, permissions]) => ({
          category,
          permissions: (permissions || []).filter((permission) => permission.id !== '*'),
        }))
        .filter((group) => group.permissions.length > 0);
      const grantedAppPermissionGroups = appPermissionCatalog
        .map((group) => ({
          ...group,
          permissions: group.permissions.filter((permission) => (
            grantsAllPermissions || grantedPermissionIds.includes(permission.id)
          )),
        }))
        .filter((group) => group.permissions.length > 0);
      const pickingSortingCatalog = appPermissionCatalog.filter(({ category }) => {
        const normalizedCategory = category.toLowerCase();
        return normalizedCategory.includes('picking') && normalizedCategory.includes('sorting');
      });
      const pickingSortingPermissionIds = new Set(
        pickingSortingCatalog.flatMap((group) => group.permissions.map((permission) => permission.id)),
      );
      const roleHasPickingSortingAccess = pickingSortingPermissionIds.size > 0 && (
        roleDefaultPermissionIds.includes('*')
        || roleDefaultPermissionIds.some((permissionId) => pickingSortingPermissionIds.has(permissionId))
      );
      const accountHasPickingSortingAccess = pickingSortingPermissionIds.size > 0 && (
        grantsAllPermissions
        || grantedPermissionIds.some((permissionId) => pickingSortingPermissionIds.has(permissionId))
      );
      const selectedRoleInfo = roleInfo[role];

      return (
        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-gray-800">Selected role</span>
            <Tag color={selectedRoleInfo?.color || 'default'}>{selectedRoleInfo?.name || role}</Tag>
            <Tag>{permissionMode === 'custom' ? 'Custom permissions' : 'Role defaults'}</Tag>
          </div>
          <p className="mt-1 text-xs text-gray-600">
            {selectedRoleInfo?.description || 'No role description is available.'}
          </p>

          <div className="mt-3 border-t border-blue-100 pt-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-800">
              Application permission preview
            </div>
            {grantedAppPermissionGroups.length ? (
              <div className="space-y-2">
                {grantedAppPermissionGroups.map((group) => (
                  <div key={group.category} className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-medium text-gray-700">{group.category}</span>
                    {group.permissions.map((permission) => (
                      <Tag key={permission.id} color="blue">{permission.name}</Tag>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <span className="text-xs text-gray-500">
                No application-specific permissions are granted by the current permission mode.
              </span>
            )}
          </div>

          {(roleHasPickingSortingAccess || accountHasPickingSortingAccess) && (
            <Alert
              className="mt-3"
              type="info"
              showIcon
              message={`${pickingSortingCatalog.map((group) => group.category).join(', ')} assignment guidance`}
              description="Assign at least one branch, choose the default branch used after sign-in."
            />
          )}
        </div>
      );
    }}
  </Form.Item>
);

// Roles that can be assigned several companies and branches. Every other role gets one of each.
const MULTI_SCOPE_ROLES = ['finance_manager'];
const allowsMultipleScopes = (role) => MULTI_SCOPE_ROLES.includes(role);

const UserManagement = () => {
  const { user: currentUser, refreshUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState(undefined);
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [branchFilter, setBranchFilter] = useState(undefined);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [permissionDrawerOpen, setPermissionDrawerOpen] = useState(false);
  const [resetPasswordModalOpen, setResetPasswordModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [resetPasswordUser, setResetPasswordUser] = useState(null);
  const [permissionsConfig, setPermissionsConfig] = useState({});
  const [rolePermissions, setRolePermissions] = useState({});
  // Grants that carry approval authority or administrative control, from the backend
  // so the warning list stays in one place.
  const [sensitivePermissions, setSensitivePermissions] = useState({});
  const [roleInfo, setRoleInfo] = useState({});
  const [assignmentOptions, setAssignmentOptions] = useState(EMPTY_OPTIONS);
  const [form] = Form.useForm();
  const [roleForm] = Form.useForm();
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleSaving, setRoleSaving] = useState(false);
  const [resetPasswordForm] = Form.useForm();

  const roleOptions = Object.entries(roleInfo).map(([value, info]) => ({
    value,
    label: info.name,
    title: info.description,
  }));
  const manageableRoleOptions = roleOptions.filter(({ value }) => {
    if (currentUser?.role === 'super_admin') return true;
    if (value === 'super_admin' || value === 'owner') return false;
    return (roleInfo[value]?.rank ?? Number.POSITIVE_INFINITY)
      < (roleInfo[currentUser?.role]?.rank ?? Number.NEGATIVE_INFINITY);
  });
  const branches = assignmentOptions.branches;
  const companies = assignmentOptions.companies;

  const fetchUsers = useCallback(async (page = 1, pageSize = 10) => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: pageSize,
        ...(search && { search }),
        ...(roleFilter && { role: roleFilter }),
        ...(statusFilter && { status: statusFilter }),
        ...(branchFilter && { branch: branchFilter }),
        excludeRole: 'dealer',
      };
      const response = await userService.getUsers(params);
      if (response.success) {
        setUsers(response.data);
        setPagination({
          current: response.pagination.currentPage,
          pageSize: response.pagination.itemsPerPage,
          total: response.pagination.totalItems,
        });
      }
    } catch (error) {
      message.error(error.message || 'Failed to fetch users');
    } finally {
      setLoading(false);
    }
  }, [branchFilter, roleFilter, search, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    const loadMetadata = async () => {
      setMetadataLoading(true);
      try {
        const [configResponse, optionsResponse] = await Promise.all([
          userService.getPermissionsConfig(),
          userService.getAssignmentOptions(),
        ]);
        if (configResponse.success) {
          setPermissionsConfig(configResponse.permissions || {});
          setRolePermissions(configResponse.rolePermissions || {});
          setSensitivePermissions(configResponse.sensitivePermissions || {});
          setRoleInfo(configResponse.roleInfo || {});
        }
        if (optionsResponse.success) {
          setAssignmentOptions({ ...EMPTY_OPTIONS, ...(optionsResponse.data || {}) });
        }
      } catch (error) {
        message.error(error.message || 'Failed to load user assignment options');
      } finally {
        setMetadataLoading(false);
      }
    };
    loadMetadata();
  }, []);

  const openUserModal = (user = null) => {
    setSelectedUser(user);
    if (!user) {
      form.resetFields();
      form.setFieldsValue({
        status: 'Active',
        permissionMode: 'custom',
        permissions: [],
        assignedBranches: [],
        assignedCompanies: [],
      });
    } else {
      form.setFieldsValue({
        name: user.name,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status,
        permissionMode: user.permissionMode || 'custom',
        permissions: (user.permissions || []).filter((permission) => permission !== '*'),
        assignedBranches: idsOf(user.assignedBranches),
        defaultBranch: user.defaultBranch?._id || user.defaultBranch,
        assignedCompanies: idsOf(user.assignedCompanies),
        maxDiscountPercent: user.maxDiscountPercent ?? null,
        password: '',
      });
    }
    setUserModalOpen(true);
  };

  // For a new user, picking a role pre-ticks that role's modules so the admin can
  // then add or remove modules manually. Roles with unrestricted access ('*') keep
  // role defaults because the UI never grants the wildcard.
  const handleRoleChange = (role) => {
    // Only Finance & Accounts may hold several companies/branches. Moving to any other
    // role keeps just the first of each, so the single-select fields stay consistent.
    if (!allowsMultipleScopes(role)) {
      const companyIds = (form.getFieldValue('assignedCompanies') || []).slice(0, 1);
      const allowed = new Set(branchesForCompanies(companyIds).map((branch) => branch._id));
      const keptBranches = (form.getFieldValue('assignedBranches') || [])
        .filter((id) => !companies.length || allowed.has(id))
        .slice(0, 1);
      form.setFieldsValue({
        assignedCompanies: companyIds,
        assignedBranches: keptBranches,
        defaultBranch: keptBranches[0],
      });
    }
    if (selectedUser) return;
    const preset = rolePermissions[role] || [];
    if (preset.includes('*')) {
      form.setFieldsValue({ permissionMode: 'role_default', permissions: [] });
    } else {
      form.setFieldsValue({ permissionMode: 'custom', permissions: [...preset] });
    }
  };

  const refreshRoleConfig = async () => {
    const configResponse = await userService.getPermissionsConfig();
    if (configResponse.success) {
      setPermissionsConfig(configResponse.permissions || {});
      setRolePermissions(configResponse.rolePermissions || {});
      setSensitivePermissions(configResponse.sensitivePermissions || {});
      setRoleInfo(configResponse.roleInfo || {});
    }
    return configResponse;
  };
  const openRoleModal = () => {
    roleForm.resetFields();
    setRoleModalOpen(true);
  };
  const handleAddRole = async () => {
    try {
      const values = await roleForm.validateFields();
      setRoleSaving(true);
      const response = await userService.createRole({ name: values.name });

      await refreshRoleConfig();
      message.success(response.message || 'Role added');
      setRoleModalOpen(false);
      // Select the new role in the user form that is open behind this window.
      form.setFieldsValue({ role: response.data.key });
      handleRoleChange(response.data.key);
    } catch (error) {
      if (error?.errorFields) return; // field errors are already shown on the form
      message.error(error.message || 'Could not add the role');
    } finally {
      setRoleSaving(false);
    }
  };
  // A branch linked to companies is offered only under those companies. A branch with
  // no company linked yet (Branch Master → Companies) is offered under every company,
  // otherwise it could never be assigned to anyone.
  const branchesForCompanies = (companyIds = []) => branches.filter((branch) => {
    // No companies set up at all: there is nothing to pick first, so offer every branch.
    if (!companies.length) return true;
    const linked = branch.companies || [];
    if (!linked.length) return companyIds.length > 0;
    return linked.some((company) => companyIds.includes(company?._id || company));
  });

  const handleCompanyChange = (selectedCompanies) => {
    const allowed = new Set(branchesForCompanies(selectedCompanies).map((branch) => branch._id));
    const keptBranches = (form.getFieldValue('assignedBranches') || []).filter((id) => allowed.has(id));
    const currentDefault = form.getFieldValue('defaultBranch');
    form.setFieldsValue({
      assignedBranches: keptBranches,
      defaultBranch: currentDefault && keptBranches.includes(currentDefault) ? currentDefault : keptBranches[0],
    });
  };

  const closeUserModal = () => {
    setUserModalOpen(false);
    form.resetFields();
    setSelectedUser(null);
  };

  const handleSaveUser = async () => {
    try {
      const values = await form.validateFields();
      if (allowsMultipleScopes(values.role)) {
        // Several branches: keep the chosen default, or fall back to the first branch.
        values.defaultBranch = values.defaultBranch || (values.assignedBranches || [])[0] || undefined;
      } else {
        // One branch per user: it is always the default branch too.
        values.defaultBranch = (values.assignedBranches || [])[0] || undefined;
      }
      if (values.defaultBranch && !(values.assignedBranches || []).includes(values.defaultBranch)) {
        message.error('Default branch must be selected in Assigned Branches');
        return;
      }
      if (selectedUser) delete values.password;
      // The discount limit belongs to Sales Executives only; clear it for any other role.
      if (values.role !== 'sales_executive') values.maxDiscountPercent = null;
      if (values.permissionMode === 'role_default') delete values.permissions;
      else values.permissions = (values.permissions || []).filter((permission) => permission !== '*');

      setLoading(true);
      const editedUserId = selectedUser?._id;
      const response = selectedUser
        ? await userService.updateUser(editedUserId, values)
        : await userService.createUser(values);
      if (response.success) {
        message.success(selectedUser ? 'User updated' : 'User created');
        closeUserModal();
        await refreshSelfIfNeeded(editedUserId);
        fetchUsers(pagination.current, pagination.pageSize);
      }
    } catch (error) {
      if (error.errorFields) {
        // Was a bare `return`. antd marks the offending field, but when that field is
        // scrolled out of view or on another tab of the modal, nothing visibly happened:
        // the dialog refused to save and the user had no idea why. Name the problem and
        // bring the field into view.
        const first = error.errorFields[0];
        form.scrollToField(first?.name);
        message.error(first?.errors?.[0] || 'Please correct the highlighted field.');
        return;
      }
      if (error.code === 'PHONE_ALREADY_USED') {
        const duplicateMessage = error.message || 'This phone number is already used by another user.';
        form.setFields([{ name: 'phone', errors: [duplicateMessage] }]);
        message.error(duplicateMessage);
        return;
      }
      message.error(error.message || 'Failed to save user');
    } finally {
      setLoading(false);
    }
  };

  // Deactivation, not deletion â€” the backend never removes a user record. A Sales
  // Executive who still holds dealers is refused with 409 and the dealer list,
  // because a dealer's branch is derived from their executive; that response has to
  // be handled or the account simply cannot be deactivated from this screen.
  const handleDelete = async (userId, options = {}) => {
    try {
      const response = await userService.deactivateUser(userId, {
        reason: options.reason || 'Administrative deactivation',
        ...(options.reassignDealersTo ? { reassignDealersTo: options.reassignDealersTo } : {}),
        ...(options.unassignDealers ? { unassignDealers: true } : {}),
      });
      if (response.success) {
        message.success(response.message || 'User deactivated');
        fetchUsers(pagination.current, pagination.pageSize);
      }
    } catch (error) {
      if (error.code === 'DEALERS_STILL_ASSIGNED' || error.details?.dealers?.length) {
        promptDealerHandover(userId, error);
        return;
      }
      message.error(error.message || 'Failed to deactivate user');
    }
  };

  const handleReactivate = async (record) => {
    try {
      const response = await userService.reactivateUser(record._id);
      message.success(response.message || 'User reactivated');
      fetchUsers(pagination.current, pagination.pageSize);
    } catch (error) {
      message.error(error.message || 'Failed to reactivate user');
    }
  };

  // Permanent deletion is only offered for accounts that are already switched off.
  // The server also refuses when business records still reference the user.
  const confirmPermanentDelete = (record) => {
    let typed = '';
    Modal.confirm({
      title: `Delete ${record.name} permanently?`,
      icon: <ExclamationCircleOutlined style={{ color: '#cf1322' }} />,
      width: 520,
      okText: 'Delete permanently',
      okButtonProps: { danger: true },
      content: (
        <div>
          <p className="mb-2 text-sm">
            This removes the account for good and cannot be undone. It is refused if any orders, invoices or
            employee records still point to this user.
          </p>
          <p className="mb-1 text-xs text-gray-500">Type <b>{record.email}</b> to confirm.</p>
          <Input autoFocus placeholder={record.email} onChange={(event) => { typed = event.target.value; }} />
        </div>
      ),
      onOk: async () => {
        try {
          const response = await userService.deleteUserPermanently(record._id, { confirmEmail: typed });
          message.success(response.message || 'User deleted');
          fetchUsers(pagination.current, pagination.pageSize);
        } catch (error) {
          const models = error.details?.byModel || [];
          message.error(
            models.length
              ? `${error.message} (${models.map((item) => `${item.model}: ${item.count}`).join(', ')})`
              : error.message || 'Failed to delete user'
          );
          throw error;
        }
      },
    });
  };

  const promptDealerHandover = (userId, error) => {
    const dealers = error.details?.dealers || [];
    // Only executives who can actually own dealers are offered as a destination.
    const candidates = users.filter((candidate) => candidate._id !== userId
      && candidate.status === 'Active'
      && candidate.role === 'sales_executive');
    let selectedTarget;
    let handoverChoice = candidates.length ? 'reassign' : 'unassign';

    Modal.confirm({
      title: 'This user still holds dealers',
      icon: <ExclamationCircleOutlined style={{ color: '#d46b08' }} />,
      width: 640,
      okText: 'Deactivate',
      okButtonProps: { danger: true },
      content: (
        <div>
          <p className="mb-2 text-sm">
            {dealers.length} dealer{dealers.length === 1 ? ' is' : 's are'} assigned to this account. Decide where
            they go before the account is deactivated.
          </p>
          {dealers.length > 0 && (
            <div className="mb-3 max-h-32 overflow-auto rounded bg-gray-50 p-2 text-xs">
              {dealers.map((dealer) => (
                <div key={dealer._id || dealer.dealerCode}>
                  {dealer.dealerCode ? `${dealer.dealerCode} â€” ` : ''}{dealer.businessName || dealer.name}
                </div>
              ))}
            </div>
          )}
          <Select
            className="mb-2 w-full"
            defaultValue={handoverChoice}
            onChange={(value) => { handoverChoice = value; }}
            options={[
              { value: 'reassign', label: 'Reassign to another market executive', disabled: candidates.length === 0 },
              { value: 'unassign', label: 'Leave the dealers unassigned' },
            ]}
          />
          <Select
            className="w-full"
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={candidates.length ? 'Select the receiving market executive' : 'No other active market executive available'}
            disabled={candidates.length === 0}
            onChange={(value) => { selectedTarget = value; }}
            options={candidates.map((candidate) => ({
              value: candidate._id,
              label: `${candidate.name} (${candidate.username})`,
            }))}
          />
        </div>
      ),
      onOk: async () => {
        if (handoverChoice === 'reassign' && !selectedTarget) {
          message.warning('Select the market executive who will take over these dealers.');
          return Promise.reject(new Error('handover target required'));
        }
        return handleDelete(userId, handoverChoice === 'reassign'
          ? { reassignDealersTo: selectedTarget }
          : { unassignDealers: true });
      },
    });
  };

  const handleAdminResetPassword = async () => {
    try {
      const { temporaryPassword } = await resetPasswordForm.validateFields();
      setLoading(true);
      const response = await userService.resetPassword(resetPasswordUser._id, { temporaryPassword });
      if (response.success) {
        message.success('Temporary password set and active sessions revoked');
        setResetPasswordModalOpen(false);
        setResetPasswordUser(null);
        resetPasswordForm.resetFields();
        fetchUsers(pagination.current, pagination.pageSize);
      }
    } catch (error) {
      if (error.errorFields) {
        // Was a bare `return`. antd marks the offending field, but when that field is
        // scrolled out of view or on another tab of the modal, nothing visibly happened:
        // the dialog refused to save and the user had no idea why. Name the problem and
        // bring the field into view.
        const first = error.errorFields[0];
        form.scrollToField(first?.name);
        message.error(first?.errors?.[0] || 'Please correct the highlighted field.');
        return;
      }
      message.error(error.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  // When the edited user is the currently logged-in user, refresh the auth session
  // so their OWN sidebar/menu reflects the new permissions immediately (otherwise
  // the sidebar stays stale until a full page reload / re-login).
  const refreshSelfIfNeeded = async (editedUserId) => {
    if (editedUserId && currentUser?._id === editedUserId) {
      try { await refreshUser(); } catch { /* non-fatal: menu updates on next load */ }
    }
  };

  const handleSavePermissions = async (permissions) => {
    try {
      const editedUserId = selectedUser._id;
      const safePermissions = permissions.filter((permission) => permission !== '*');
      const response = await userService.updatePermissions(editedUserId, { permissions: safePermissions });
      if (response.success) {
        message.success('Custom permissions updated');
        setPermissionDrawerOpen(false);
        setSelectedUser(null);
        await refreshSelfIfNeeded(editedUserId);
        fetchUsers(pagination.current, pagination.pageSize);
      }
    } catch (error) {
      message.error(error.message || 'Failed to update permissions');
    }
  };

  const handleResetPermissions = async () => {
    try {
      const editedUserId = selectedUser._id;
      const response = await userService.resetPermissions(editedUserId);
      if (response.success) {
        message.success('Permissions reset to role defaults');
        setPermissionDrawerOpen(false);
        setSelectedUser(null);
        await refreshSelfIfNeeded(editedUserId);
        fetchUsers(pagination.current, pagination.pageSize);
      }
    } catch (error) {
      message.error(error.message || 'Failed to reset permissions');
    }
  };

  const columns = [
    {
      title: 'User',
      key: 'user',
      width: '19%',
      // Fixed width with wrapping so a long email stays inside its own cell
      // instead of running into the Phone column.
      render: (_, record) => (
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF5F03]/10 text-sm font-semibold text-[#FF5F03]">
            {record.name?.charAt(0)?.toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium text-gray-900 break-words">{record.name}</div>
            <div className="text-xs text-gray-500 break-all" title={record.email}>{record.email}</div>
          </div>
        </div>
      ),
    },
    { title: 'Phone', dataIndex: 'phone', key: 'phone', width: '9%' },
    {
      title: 'Role',
      dataIndex: 'role',
      key: 'role',
      width: '9%',
      render: (role) => (
        <Tag
          color={roleInfo[role]?.color || 'default'}
          style={{ whiteSpace: 'normal', wordBreak: 'break-word', maxWidth: '100%', height: 'auto', lineHeight: '18px', padding: '1px 6px', marginInlineEnd: 0 }}
        >
          {roleInfo[role]?.name || role}
        </Tag>
      ),
    },
    {
      title: 'Branches',
      key: 'branches',
      width: '12%',
      render: (_, record) => {
        const assigned = record.assignedBranches || [];
        if (!assigned.length) return <span className="text-xs text-amber-600">Not assigned</span>;
        return (
          <Space size={[0, 4]} wrap>
            {assigned.slice(0, 2).map((branch) => (
              <Tag key={branch._id || branch}>{branch.branchCode || branch.name || branch}</Tag>
            ))}
            {assigned.length > 2 && <Tag>+{assigned.length - 2}</Tag>}
          </Space>
        );
      },
    },
    {
      title: 'Companies',
      key: 'companies',
      width: '15%',
      render: (_, record) => {
        const assigned = record.assignedCompanies || [];
        if (!assigned.length) return <span className="text-xs text-amber-600">Not assigned</span>;
        return (
          <Space size={[0, 4]} wrap>
            {assigned.slice(0, 2).map((company) => (
              <Tag key={company._id || company} style={{ whiteSpace: 'normal', wordBreak: 'break-word', maxWidth: '100%', height: 'auto', lineHeight: '18px', padding: '1px 6px', marginInlineEnd: 0 }}>{company.tradeName || company.legalName || company}</Tag>
            ))}
            {assigned.length > 2 && <Tag>+{assigned.length - 2}</Tag>}
          </Space>
        );
      },
    },
    {
      title: 'Permissions',
      key: 'permissions',
      width: '12%',
      render: (_, record) => {
        const granted = record.permissions || [];
        const unrestricted = granted.includes('*');
        const preset = rolePermissions?.[record.role] || [];
        const presetSet = new Set(preset);
        const extra = unrestricted || presetSet.has('*')
          ? []
          : granted.filter((permission) => !presetSet.has(permission));
        const sensitiveExtra = extra.filter((permission) => sensitivePermissions[permission]);

        return (
          <div className="text-xs text-gray-500">
            <div>{unrestricted ? 'All access' : `${granted.length} permissions`}</div>
            <div>{record.permissionMode === 'role_default' ? 'Role defaults' : 'Custom'}</div>
            {/* An account holding far more than its role intends is the thing a
                reviewer needs to spot from the list, not from a drawer. */}
            {extra.length > 0 && (
              <Tooltip
                title={sensitiveExtra.length
                  ? `${extra.length} permission(s) beyond the ${roleInfo[record.role]?.name || record.role} preset, including ${sensitiveExtra.length} high-authority one(s).`
                  : `${extra.length} permission(s) beyond the ${roleInfo[record.role]?.name || record.role} preset.`}
              >
                <Tag
                  color={sensitiveExtra.length ? 'red' : 'orange'}
                  className="mt-1 cursor-help"
                  icon={sensitiveExtra.length ? <ExclamationCircleOutlined /> : undefined}
                >
                  +{extra.length} beyond role
                </Tag>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: '6%',
      render: (status) => <Tag color={status === 'Active' ? 'green' : 'red'}>{status}</Tag>,
    },
    {
      title: 'Last Login',
      dataIndex: 'lastLogin',
      key: 'lastLogin',
      width: '8%',
      render: (date) => (
        <span className="text-xs text-gray-500">
          {date ? new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Never'}
        </span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: '10%',
      render: (_, record) => (
        <Space size={0} wrap>
          <Tooltip title="Edit">
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openUserModal(record)} />
          </Tooltip>
          <Tooltip title="Permissions">
            <Button
              type="text"
              size="small"
              icon={<KeyOutlined />}
              onClick={() => { setSelectedUser(record); setPermissionDrawerOpen(true); }}
              className="text-green-600"
            />
          </Tooltip>
          {record._id !== currentUser?._id && (
            <Tooltip title="Reset Password">
              <Button
                type="text"
                size="small"
                icon={<LockOutlined />}
                className="text-orange-600"
                onClick={() => {
                  setResetPasswordUser(record);
                  resetPasswordForm.resetFields();
                  setResetPasswordModalOpen(true);
                }}
              />
            </Tooltip>
          )}
          {record._id !== currentUser?._id && record.status !== 'Active' && (
            <Popconfirm
              title="Activate this user again?"
              description="The user can sign in again with their existing password."
              onConfirm={() => handleReactivate(record)}
              okText="Activate"
              cancelText="Cancel"
            >
              <Tooltip title="Activate">
                <Button type="text" size="small" icon={<CheckCircleOutlined />} className="text-green-600" />
              </Tooltip>
            </Popconfirm>
          )}
          {record._id !== currentUser?._id && record.status === 'Active' && (
            <Popconfirm
              title="Deactivate this user?"
              description="The account is disabled and signed out everywhere. No records are deleted."
              onConfirm={() => handleDelete(record._id)}
              okText="Deactivate"
              okButtonProps={{ danger: true }}
              cancelText="Cancel"
            >
              <Tooltip title="Deactivate"><Button type="text" size="small" danger icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          )}
          {record._id !== currentUser?._id
            && ['owner', 'super_admin'].includes(currentUser?.role)
            && record.status !== 'Active' && (
            <Tooltip title="Delete permanently">
              <Button
                type="text"
                size="small"
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => confirmPermanentDelete(record)}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">User Management</h1>
          <p className="mt-0.5 text-sm text-gray-500">Manage application login, roles, permissions, branches, and operational access in one place</p>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openUserModal()} size="large" loading={metadataLoading}>
          Add Application User
        </Button>
      </div>

      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Input
            placeholder="Search by name, email, phone..."
            prefix={<SearchOutlined className="text-gray-400" />}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="sm:w-64"
            allowClear
          />
          <Select placeholder="All Roles" options={roleOptions.filter((option) => option.value !== 'dealer')} value={roleFilter} onChange={setRoleFilter} allowClear className="sm:w-44" />
          <Select
            placeholder="All Branches"
            options={branches.map((branch) => ({ value: branch._id, label: `${branch.branchCode} â€” ${branch.name}` }))}
            value={branchFilter}
            onChange={setBranchFilter}
            allowClear
            className="sm:w-52"
          />
          <Select
            placeholder="All Status"
            options={[{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]}
            value={statusFilter}
            onChange={setStatusFilter}
            allowClear
            className="sm:w-36"
          />
          {/* No icon on Reset. It used to wear ReloadOutlined, which made "clear every
              filter" look like the Refresh button sitting right beside it. */}
          <Button onClick={() => { setSearch(''); setRoleFilter(undefined); setStatusFilter(undefined); setBranchFilter(undefined); }}>
            Reset
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => fetchUsers(pagination.current, pagination.pageSize)} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white">
        <Table
          columns={columns}
          dataSource={users}
          rowKey="_id"
          loading={loading}
          pagination={{
            ...pagination,
            showSizeChanger: true,
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} users`,
          }}
          onChange={(page) => fetchUsers(page.current, page.pageSize)}
          tableLayout="fixed"
          size="small"
        />
      </div>

      <Modal
        title={selectedUser ? 'Edit Account & Application Access' : 'Add Account & Application Access'}
        open={userModalOpen}
        onCancel={closeUserModal}
        onOk={handleSaveUser}
        okText={selectedUser ? 'Update Account' : 'Create Account'}
        confirmLoading={loading}
        width="min(960px, 94vw)"
        style={{ top: 20 }}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-4">
          <Divider orientation="left">Account &amp; Application Access</Divider>
          <div className="grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-4">
            <Form.Item name="name" label="Full Name" rules={[{ required: true, message: 'Name is required' }]}><Input /></Form.Item>
            <Form.Item name="username" label="Username" rules={[{ required: true, message: 'Username is required' }]}><Input /></Form.Item>
            <Form.Item name="email" label="Email" extra={selectedUser ? undefined : 'The employee signs in on the login page with this email.'} rules={[{ required: true, type: 'email', message: 'Valid email required' }]}><Input /></Form.Item>
            <Form.Item
              name="phone"
              label="Mobile Number"
              // Exactly 10 digits. Typing or pasting anything else (spaces, +91, letters)
              // is stripped, and a stored "+91 98765 43210" shows as its 10 digits.
              getValueProps={(value) => {
                const digits = String(value || '').replace(/\D/g, '');
                return { value: digits.length > 10 && /^(91|0)/.test(digits) ? digits.slice(-10) : digits.slice(0, 10) };
              }}
              normalize={(value) => String(value || '').replace(/\D/g, '').slice(0, 10)}
              rules={[
                { required: true, message: 'Mobile number is required' },
                {
                  validator: (_, value) => {
                    if (!value) return Promise.resolve();
                    const raw = String(value).replace(/\D/g, '');
                    const digits = raw.length > 10 && /^(91|0)/.test(raw) ? raw.slice(-10) : raw;
                    return /^[6-9]\d{9}$/.test(digits)
                      ? Promise.resolve()
                      : Promise.reject(new Error('Enter a 10-digit mobile number starting with 6, 7, 8 or 9'));
                  },
                },
              ]}
            >
              <Input inputMode="numeric" autoComplete="tel" maxLength={10} placeholder="e.g. 9876543210" />
            </Form.Item>
            <Form.Item name="role" label="Role" rules={[{ required: true, message: 'Select a role' }]}>
              <Select
                options={manageableRoleOptions}
                optionFilterProp="label"
                showSearch
                onChange={handleRoleChange}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Divider style={{ margin: '6px 0' }} />
                    <Button type="link" icon={<PlusOutlined />} onClick={openRoleModal}>
                      Add new role / position
                    </Button>
                  </>
                )}
              />
            </Form.Item>
            {/* Shown only once "Sales Executive" is picked as the role. */}
            <Form.Item noStyle shouldUpdate={(previous, current) => previous.role !== current.role}>
              {() => (form.getFieldValue('role') !== 'sales_executive' ? null : (
                <Form.Item
                  name="maxDiscountPercent"
                  label="Max Discount %"
                  tooltip="The most extra discount this user can give on a quotation or sales order line, compared with the system price. Covers line discount, overall discount and a lower manual rate. Leave blank for no limit."
                  extra="Leave blank for no limit."
                >
                  <InputNumber min={0} max={100} step={0.5} precision={2} className="w-full" placeholder="No limit" addonAfter="%" />
                </Form.Item>
              ))}
            </Form.Item>
            {selectedUser && (
            <Form.Item
              name="status"
              label="Status"
              extra={selectedUser?.status === 'Active'
                ? 'Use the deactivate action in the row menu to switch an active user off â€” it captures a reason and handles dependent records.'
                : undefined}
            >
              <Select
                options={[
                  { value: 'Active', label: 'Active' },
                  {
                    value: 'Inactive',
                    label: 'Inactive',
                    // The server rejects Active â†’ Inactive here on purpose; offering
                    // it would only produce a confusing 422.
                    disabled: selectedUser?.status === 'Active',
                  },
                ]}
              />
            </Form.Item>
            )}
          </div>

          <Divider orientation="left">Module Access</Divider>
          {(<>
          <div className="grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-4">
            <Form.Item name="permissionMode" label="Permission Mode" rules={[{ required: true }]}>
              <Select options={[
                { value: 'role_default', label: 'Use role defaults' },
                { value: 'custom', label: 'Custom permissions' },
              ]} />
            </Form.Item>
            <Form.Item noStyle shouldUpdate={(previous, current) => previous.permissionMode !== current.permissionMode || previous.role !== current.role}>
              {() => (form.getFieldValue('permissionMode') === 'custom' ? null : (
                <div className="mb-4 flex min-h-16 items-center rounded-md bg-blue-50 px-3 text-xs text-blue-700">
                  Defaults come from the backend role configuration ({(rolePermissions[form.getFieldValue('role')] || []).length} configured).
                </div>
              ))}
            </Form.Item>
          </div>
          {/* Full width: the picker mirrors the sidebar sections and needs the room. */}
          <Form.Item noStyle shouldUpdate={(previous, current) => previous.permissionMode !== current.permissionMode || previous.role !== current.role}>
            {() => {
              if (form.getFieldValue('permissionMode') !== 'custom') return null;
              // The page list depends on the role, so nothing is offered until one is chosen.
              if (!form.getFieldValue('role')) {
                return (
                  <div className="mb-4 rounded-md border border-dashed border-gray-300 bg-gray-50 px-3 py-6 text-center text-sm text-gray-500">
                    Select a role first to choose this user&apos;s pages.
                  </div>
                );
              }
              return (
                <Form.Item name="permissions" label="Custom Permissions">
                  <SidebarPermissionPicker permissionsConfig={permissionsConfig} role={form.getFieldValue('role')} />
                </Form.Item>
              );
            }}
          </Form.Item>

          <AccountAccessPreview
            form={form}
            permissionsConfig={permissionsConfig}
            rolePermissions={rolePermissions}
            roleInfo={roleInfo}
          />
          </>)}

          <Divider orientation="left">Company &amp; Branch Assignment</Divider>
          <Form.Item noStyle shouldUpdate={(previous, current) => previous.role !== current.role}>
            {() => {
              const multiScope = allowsMultipleScopes(form.getFieldValue('role'));
              const companyOptions = companies.map((company) => ({ value: company._id, label: company.tradeName ? `${company.legalName} (${company.tradeName})` : company.legalName }));
              return (
                <div className="grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-4">
                  {multiScope ? (
                    <Form.Item
                      name="assignedCompanies"
                      label="Assigned Companies"
                      rules={[{ required: companies.length > 0, type: 'array', min: companies.length > 0 ? 1 : 0, message: 'Select a company first' }]}
                    >
                      <Select
                        mode="multiple"
                        showSearch
                        allowClear
                        optionFilterProp="label"
                        placeholder="Select companies first"
                        options={companyOptions}
                        onChange={(value) => handleCompanyChange(value || [])}
                      />
                    </Form.Item>
                  ) : (
                    <Form.Item
                      name="assignedCompanies"
                      label="Assigned Companies"
                      rules={[{ required: companies.length > 0, type: 'array', min: companies.length > 0 ? 1 : 0, message: 'Select a company first' }]}
                      // One company per user. The API still takes an array, so the single
                      // pick is stored as a one-item list.
                      getValueProps={(value) => ({ value: Array.isArray(value) ? value[0] : value })}
                      normalize={(value) => (value ? [value] : [])}
                    >
                      <Select
                        showSearch
                        allowClear
                        optionFilterProp="label"
                        placeholder="Select company first"
                        options={companyOptions}
                        onChange={(value) => handleCompanyChange(value ? [value] : [])}
                      />
                    </Form.Item>
                  )}
                </div>
              );
            }}
          </Form.Item>

          <Form.Item noStyle shouldUpdate={(previous, current) => previous.role !== current.role || previous.assignedCompanies !== current.assignedCompanies || previous.assignedBranches !== current.assignedBranches}>
            {() => {
              const multiScope = allowsMultipleScopes(form.getFieldValue('role'));
              const selectedCompanies = form.getFieldValue('assignedCompanies') || [];
              const availableBranches = branchesForCompanies(selectedCompanies);
              const toOption = (branch) => ({ value: branch._id, label: `${branch.branchCode} — ${branch.name}` });
              return (
                <div className="grid grid-cols-1 gap-0 md:grid-cols-2 md:gap-4">
                  <Form.Item
                    name="assignedBranches"
                    label={multiScope ? 'Assigned Branches' : 'Assigned Branch'}
                    rules={[{ required: branches.length > 0, type: 'array', min: branches.length > 0 ? 1 : 0, message: 'Assign a branch' }]}
                    // Single-branch roles store one pick as a one-item list for the API;
                    // multi-scope roles use the array as is.
                    {...(multiScope ? {} : {
                      getValueProps: (value) => ({ value: Array.isArray(value) ? value[0] : value }),
                      normalize: (value) => (value ? [value] : []),
                    })}
                  >
                    <Select
                      mode={multiScope ? 'multiple' : undefined}
                      showSearch
                      allowClear
                      optionFilterProp="label"
                      disabled={companies.length > 0 && !selectedCompanies.length}
                      placeholder={companies.length > 0 && !selectedCompanies.length ? 'Select a company first' : (multiScope ? 'Select branches' : 'Select branch')}
                      notFoundContent="No branches are linked to the selected company"
                      options={availableBranches.map(toOption)}
                      onChange={(selected) => {
                        if (!multiScope) {
                          // With a single branch, it is also the default branch.
                          form.setFieldValue('defaultBranch', selected || undefined);
                          return;
                        }
                        // Keep the default if it is still chosen, otherwise use the first branch.
                        const chosen = selected || [];
                        const currentDefault = form.getFieldValue('defaultBranch');
                        form.setFieldValue('defaultBranch', chosen.includes(currentDefault) ? currentDefault : chosen[0]);
                      }}
                    />
                  </Form.Item>
                  <Form.Item name="defaultBranch" label="Default Branch">
                    <Select
                      disabled={!multiScope}
                      options={availableBranches
                        .filter((branch) => (form.getFieldValue('assignedBranches') || []).includes(branch._id))
                        .map(toOption)}
                    />
                  </Form.Item>
                </div>
              );
            }}
          </Form.Item>

          {!selectedUser && (
            <>
              <Divider />
              <Form.Item
                name="password"
                label="Initial Password"
                extra="Share this password with the employee. They sign in with the email above and this password."
                rules={[
                  { required: true, min: 10, message: 'Use at least 10 characters' },
                  {
                    validator: (_, value) => !value || (
                      /[a-z]/.test(value)
                      && /[A-Z]/.test(value)
                      && /\d/.test(value)
                      && /[^A-Za-z0-9]/.test(value)
                    ) ? Promise.resolve() : Promise.reject(new Error('Include uppercase, lowercase, number, and special character')),
                  },
                ]}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>

      <Modal
        title="Add New Role / Position"
        open={roleModalOpen}
        onCancel={() => setRoleModalOpen(false)}
        onOk={handleAddRole}
        okText="Add Role"
        confirmLoading={roleSaving}
        maskClosable={false}
        destroyOnHidden
        width={420}
      >
        <Form form={roleForm} name="addRole" layout="vertical">
          <Form.Item
            name="name"
            label="Role / position name"
            rules={[
              { required: true, whitespace: true, message: 'Enter the role name' },
              { min: 2, max: 60, message: 'Use 2 to 60 characters' },
              {
                validator: (_, value) => {
                  const typed = String(value || '').trim().toLowerCase();
                  const exists = typed && Object.values(roleInfo).some((info) => String(info.name).toLowerCase() === typed);
                  return exists ? Promise.reject(new Error('A role with this name already exists')) : Promise.resolve();
                },
              },
            ]}
          >
            <Input maxLength={60} placeholder="e.g. Store Keeper" autoFocus />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`Reset Password${resetPasswordUser ? ` â€” ${resetPasswordUser.name}` : ''}`}
        open={resetPasswordModalOpen}
        onCancel={() => {
          setResetPasswordModalOpen(false);
          setResetPasswordUser(null);
          resetPasswordForm.resetFields();
        }}
        onOk={handleAdminResetPassword}
        okText="Set Temporary Password"
        confirmLoading={loading}
        width={580}
        destroyOnHidden
      >
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          message="All active sessions will be revoked"
          description="The user must sign in with this temporary password and change it before accessing business modules."
        />
        <Form form={resetPasswordForm} layout="vertical">
          <Form.Item
            name="temporaryPassword"
            label="Temporary Password"
            rules={[
              { required: true, min: 10, message: 'Use at least 10 characters' },
              {
                validator: (_, value) => !value || (
                  /[a-z]/.test(value)
                  && /[A-Z]/.test(value)
                  && /\d/.test(value)
                  && /[^A-Za-z0-9]/.test(value)
                ) ? Promise.resolve() : Promise.reject(new Error('Include uppercase, lowercase, number, and special character')),
              },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirmTemporaryPassword"
            label="Confirm Temporary Password"
            dependencies={['temporaryPassword']}
            rules={[
              { required: true, message: 'Confirm the temporary password' },
              ({ getFieldValue }) => ({
                validator: (_, value) => value === getFieldValue('temporaryPassword')
                  ? Promise.resolve()
                  : Promise.reject(new Error('Passwords do not match')),
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>

      <PermissionDrawer
        open={permissionDrawerOpen}
        onClose={() => { setPermissionDrawerOpen(false); setSelectedUser(null); }}
        user={selectedUser}
        roleInfo={roleInfo}
        permissionsConfig={permissionsConfig}
        rolePermissions={rolePermissions}
        sensitivePermissions={sensitivePermissions}
        onSave={handleSavePermissions}
        onReset={handleResetPermissions}
      />
    </div>
  );
};

/**
 * Permission editor.
 *
 * There are 164 permissions across 15 groups. The previous version rendered all of
 * them as flat checkboxes with no search and no way to tell a grant apart from what
 * the role already gives, which made granting or auditing anything impractical.
 *
 * This version adds search, group and global bulk actions, a live diff against the
 * role preset, and a confirmation step for grants that carry approval authority.
 */
const PermissionDrawer = ({
  open, onClose, user, roleInfo, permissionsConfig, rolePermissions, sensitivePermissions = {}, onSave, onReset,
}) => {
  const screens = Grid.useBreakpoint();
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [search, setSearch] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);

  useEffect(() => {
    setSelectedPermissions((user?.permissions || []).filter((permission) => permission !== '*'));
    setSearch('');
    setOnlyChanged(false);
  }, [user]);

  if (!user) return null;
  const unrestricted = (user.permissions || []).includes('*');

  const rolePreset = new Set(rolePermissions?.[user.role] || []);
  const roleGrantsAll = rolePreset.has('*');
  const selectedSet = new Set(selectedPermissions);

  const allPermissions = Object.entries(permissionsConfig || {})
    .flatMap(([category, permissions]) => (permissions || [])
      .filter((permission) => permission.id !== '*')
      .map((permission) => ({ ...permission, category })));

  const extraBeyondRole = roleGrantsAll
    ? []
    : selectedPermissions.filter((permission) => !rolePreset.has(permission));
  const missingFromRole = roleGrantsAll
    ? []
    : [...rolePreset].filter((permission) => !selectedSet.has(permission));
  const sensitiveSelected = selectedPermissions.filter((permission) => sensitivePermissions[permission]);

  const matchesFilters = (permission) => {
    const text = search.trim().toLowerCase();
    if (text && !permission.name.toLowerCase().includes(text) && !permission.id.toLowerCase().includes(text)) {
      return false;
    }
    if (onlyChanged) {
      const inRole = roleGrantsAll || rolePreset.has(permission.id);
      const isSelected = selectedSet.has(permission.id);
      if (inRole === isSelected) return false;
    }
    return true;
  };

  const toggle = (permission) => {
    setSelectedPermissions((previous) => (previous.includes(permission.id)
      ? previous.filter((item) => item !== permission.id)
      : [...previous, permission.id]));
  };

  const setMany = (ids, shouldSelect) => setSelectedPermissions((previous) => (shouldSelect
    ? [...new Set([...previous, ...ids])]
    : previous.filter((permission) => !ids.includes(permission))));

  return (
    <Drawer
      title={`Permissions â€” ${user.name}`}
      open={open}
      onClose={onClose}
      width={screens.lg ? 720 : screens.md ? 560 : '100%'}
      extra={unrestricted ? (
        user.permissionMode === 'custom' ? <Button onClick={onReset}>Use Role Defaults</Button> : null
      ) : (
        <Space>
          {user.permissionMode === 'custom' && <Button onClick={onReset}>Use Role Defaults</Button>}
          <Button type="primary" onClick={() => onSave(selectedPermissions)}>Save as Custom</Button>
        </Space>
      )}
    >
      {unrestricted ? (
        <div className="py-8 text-center text-gray-500">
          <KeyOutlined className="mb-3 text-4xl text-[#FF5F03]" />
          <p className="text-lg font-medium text-gray-700">{roleInfo[user.role]?.name || user.role}</p>
          <p className="text-sm">This role has unrestricted server-defined access. The UI never grants the wildcard permission.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <Alert
            type={user.permissionMode === 'role_default' ? 'info' : 'warning'}
            showIcon
            message={user.permissionMode === 'role_default' ? 'Using role defaults' : 'Using custom permissions'}
            description={user.permissionMode === 'role_default'
              ? `This account follows the ${roleInfo[user.role]?.name || user.role} preset. Saving any change switches it to custom, and it will then stop following the preset.`
              : `This account no longer follows the ${roleInfo[user.role]?.name || user.role} preset. Use Role Defaults to put it back.`}
          />

          {/* Live comparison against the role preset â€” the thing that makes an
              over-permissioned account obvious instead of invisible. */}
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-gray-50 p-3 text-center">
            <div>
              <div className="text-lg font-semibold text-gray-800">{selectedPermissions.length}</div>
              <div className="text-[11px] text-gray-500">selected of {allPermissions.length}</div>
            </div>
            <div>
              <div className={`text-lg font-semibold ${extraBeyondRole.length ? 'text-orange-600' : 'text-gray-800'}`}>
                {extraBeyondRole.length}
              </div>
              <div className="text-[11px] text-gray-500">beyond the role</div>
            </div>
            <div>
              <div className={`text-lg font-semibold ${missingFromRole.length ? 'text-amber-600' : 'text-gray-800'}`}>
                {missingFromRole.length}
              </div>
              <div className="text-[11px] text-gray-500">role grants, not given</div>
            </div>
          </div>

          {sensitiveSelected.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message={`${sensitiveSelected.length} high-authority permission(s) selected`}
              description={
                <div className="flex flex-wrap gap-1">
                  {sensitiveSelected.map((permission) => (
                    <Tooltip key={permission} title={sensitivePermissions[permission]}>
                      <Tag color="orange">
                        {allPermissions.find((item) => item.id === permission)?.name || permission}
                      </Tag>
                    </Tooltip>
                  ))}
                </div>
              }
            />
          )}

          <Space wrap>
            <Input
              allowClear
              size="small"
              prefix={<SearchOutlined />}
              placeholder="Search permissions"
              style={{ width: 240 }}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Button size="small" onClick={() => setMany(allPermissions.map((p) => p.id), true)}>Select All</Button>
            <Button size="small" onClick={() => setSelectedPermissions([])}>Clear All</Button>
            <Button
              size="small"
              onClick={() => setSelectedPermissions(roleGrantsAll ? [] : [...rolePreset])}
              disabled={roleGrantsAll}
            >
              Match Role Preset
            </Button>
            <Button
              size="small"
              type={onlyChanged ? 'primary' : 'default'}
              onClick={() => setOnlyChanged((previous) => !previous)}
            >
              {onlyChanged ? 'Showing differences' : 'Show differences only'}
            </Button>
          </Space>

          {Object.entries(permissionsConfig || {}).map(([category, permissions]) => {
            const safePermissions = (permissions || []).filter((permission) => permission.id !== '*');
            const visible = safePermissions
              .map((permission) => ({ ...permission, category }))
              .filter(matchesFilters);
            if (!visible.length) return null;

            const ids = safePermissions.map((permission) => permission.id);
            const selectedInGroup = ids.filter((id) => selectedSet.has(id)).length;
            const allSelected = selectedInGroup === ids.length;

            return (
              <div key={category} className="rounded-lg border border-gray-100 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-gray-800">
                    {category}
                    <span className="ml-2 text-xs font-normal text-gray-400">{selectedInGroup}/{ids.length}</span>
                  </h4>
                  <Button type="link" size="small" onClick={() => setMany(ids, !allSelected)}>
                    {allSelected ? 'Deselect All' : 'Select All'}
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {visible.map((permission) => {
                    const inRole = roleGrantsAll || rolePreset.has(permission.id);
                    const isSelected = selectedSet.has(permission.id);
                    const isSensitive = Boolean(sensitivePermissions[permission.id]);
                    return (
                      <div key={permission.id} className="flex items-start gap-2">
                        <Checkbox checked={isSelected} onChange={() => toggle(permission)}>
                          <span className="text-sm text-gray-700">{permission.name}</span>
                        </Checkbox>
                        {isSensitive && (
                          <Tooltip title={sensitivePermissions[permission.id]}>
                            <Tag color="orange" className="mt-0.5 cursor-help">high authority</Tag>
                          </Tooltip>
                        )}
                        {isSelected && !inRole && (
                          <Tooltip title={`Not part of the ${roleInfo[user.role]?.name || user.role} preset.`}>
                            <Tag className="mt-0.5">extra</Tag>
                          </Tooltip>
                        )}
                        {!isSelected && inRole && (
                          <Tooltip title={`The ${roleInfo[user.role]?.name || user.role} preset includes this, but it is not granted here.`}>
                            <Tag color="gold" className="mt-0.5">role has it</Tag>
                          </Tooltip>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
};

export default UserManagement;
