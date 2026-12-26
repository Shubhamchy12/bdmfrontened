import { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Space, Form, InputNumber, Modal, message, Tooltip, Row, Col, Card, Statistic, DatePicker } from 'antd';
import { PlusOutlined, SearchOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, EyeOutlined, UserOutlined, TeamOutlined, ShopOutlined, ToolOutlined } from '@ant-design/icons';
import api from '../../config/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ModuleRecycleBin from '../../components/ModuleRecycleBin.jsx';
import DoubleConfirmDelete from '../../components/DoubleConfirmDelete.jsx';

const { Option } = Select;
const { TextArea } = Input;

const CUSTOMER_TYPES = [
  { value: 'retail', label: 'Retail', color: 'green' },
  { value: 'builder', label: 'Builder', color: 'orange' },
  { value: 'architect', label: 'Architect', color: 'purple' },
  { value: 'contractor', label: 'Contractor', color: 'blue' },
  { value: 'interior_designer', label: 'Interior Designer', color: 'magenta' },
];

const SOURCE_OPTIONS = [
  { value: 'walk_in', label: 'Walk In' },
  { value: 'referral', label: 'Referral' },
  { value: 'online', label: 'Online' },
  { value: 'phone', label: 'Phone' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'google_ads', label: 'Google Ads' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'exhibition', label: 'Exhibition' },
  { value: 'architect_referral', label: 'Architect Referral' },
  { value: 'other', label: 'Other' },
];

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active', color: 'green' },
  { value: 'inactive', label: 'Inactive', color: 'orange' },
  { value: 'blocked', label: 'Blocked', color: 'red' },
];

const getTypeColor = (type) => {
  const found = CUSTOMER_TYPES.find(t => t.value === type);
  return found ? found.color : 'default';
};

const CustomerMaster = () => {
  // Writes need dealer.master on the server. Roles holding only the read-only
  // customer.view (e.g. Finance & Accounts) get a view-only page.
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('dealer.master');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ customerType: undefined, status: undefined });
  const [stats, setStats] = useState({ total: 0, retail: 0, builder: 0, architect: 0, contractor: 0 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [form] = Form.useForm();
  const [customerType, setCustomerType] = useState('retail');
  const [viewCustomer, setViewCustomer] = useState(null);

  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get('/customers/stats');
      if (res.success) setStats(res.data);
    } catch { /* ignore */ }
  }, []);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page: pagination.current,
        limit: pagination.pageSize,
        search: search || undefined,
        ...Object.fromEntries(Object.entries(filters).filter(([_, v]) => v)),
      };
      const res = await api.get('/customers', { params });
      if (res.success) {
        setCustomers(res.data);
        setPagination(p => ({ ...p, total: res.pagination?.totalItems || 0 }));
      }
    } catch (err) {
      message.error(err.message || 'Failed to fetch customers');
    } finally {
      setLoading(false);
    }
  }, [pagination.current, pagination.pageSize, search, filters]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);
  useEffect(() => { fetchStats(); }, [fetchStats]);

  // Walk-in customers who accepted a quotation are added to Customer Master on the
  // server. Older acceptances are picked up here once when the page opens.
  const [syncing, setSyncing] = useState(false);
  const syncFromQuotations = useCallback(async ({ quiet = false } = {}) => {
    setSyncing(true);
    try {
      const res = await api.post('/customers/sync-from-quotations', {}, { silent: quiet });
      if (res.success) {
        if (res.data?.created) { fetchCustomers(); fetchStats(); }
        if (!quiet) message.success(res.message);
        else if (res.data?.created) message.success(res.message);
      }
    } catch (err) { if (!quiet) message.error(err.message || 'Could not import customers'); }
    finally { setSyncing(false); }
  }, [fetchCustomers, fetchStats]);
  // Run once per page open (React dev mode mounts effects twice; two parallel imports
  // could both create the same customer).
  const autoSynced = useRef(false);
  useEffect(() => {
    if (autoSynced.current) return;
    autoSynced.current = true;
    syncFromQuotations({ quiet: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openModal = (customer = null) => {
    setEditingCustomer(customer);
    if (customer) {
      form.setFieldsValue(customer);
      setCustomerType(customer.customerType || 'retail');
    } else {
      form.resetFields();
      form.setFieldsValue({ customerType: 'retail', status: 'active' });
      setCustomerType('retail');
    }
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      const res = editingCustomer
        ? await api.put(`/customers/${editingCustomer._id}`, values)
        : await api.post('/customers', values);
      if (res.success) {
        message.success(editingCustomer ? 'Customer updated' : 'Customer created');
        setModalOpen(false);
        form.resetFields();
        setEditingCustomer(null);
        fetchCustomers();
        fetchStats();
      }
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || 'Save failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await api.delete(`/customers/${id}`);
      if (res.success) {
        message.success(res.message || 'Customer deleted');
        fetchCustomers();
        fetchStats();
      }
    } catch (err) {
      message.error(err.message || 'Delete failed');
    }
  };

  const isNonRetail = customerType && customerType !== 'retail';
  const isProjectType = ['builder', 'architect', 'contractor'].includes(customerType);

  const columns = [
    // Fixed percentage widths: the whole row fits the screen, no sideways scroll.
    {
      // Shown as "Name (mobile)" for every customer, code underneath.
      title: 'Customer', key: 'customer', width: '25%', align: 'center',
      render: (_, r) => {
        const label = r.contactNumber ? `${r.name} (${r.contactNumber})` : r.name;
        return (
          <div className="min-w-0 text-center">
            <div className="truncate text-sm font-semibold text-gray-800" title={label}>{label}</div>
            <div className="truncate font-mono text-[11px] text-blue-600">{r.customerCode}</div>
          </div>
        );
      },
    },
    {
      title: 'Email', key: 'contact', width: '14%', align: 'center',
      render: (_, r) => (
        <div className="truncate text-sm text-gray-600" title={r.email}>{r.email || <span className="text-gray-300">-</span>}</div>
      ),
    },
    {
      title: 'Type / Source', key: 'type', width: '12%', align: 'center',
      render: (_, r) => (
        <div className="flex flex-col items-center gap-1">
          <Tag color={getTypeColor(r.customerType)} className="mr-0 capitalize">{r.customerType?.replace('_', ' ')}</Tag>
          {r.source && <span className="text-[11px] capitalize text-gray-500">{r.source.replace(/_/g, ' ')}</span>}
        </div>
      ),
    },
    { title: 'City', dataIndex: 'city', key: 'city', width: '10%', align: 'center', ellipsis: true, render: v => v || <span className="text-gray-300">-</span> },
    {
      title: 'Sales Executive', key: 'se', width: '14%', align: 'center',
      render: (_, r) => (r.assignedSalesExecutive?.name ? (
        <div className="flex min-w-0 items-center justify-center gap-1.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-600">
            {r.assignedSalesExecutive.name.charAt(0).toUpperCase()}
          </span>
          <span className="truncate text-sm font-medium text-gray-800" title={r.assignedSalesExecutive.name}>{r.assignedSalesExecutive.name}</span>
        </div>
      ) : <span className="text-xs italic text-gray-400">Not assigned</span>),
    },
    {
      // Accepted quotations (total / received / balance) plus any billed outstanding.
      title: <span className="whitespace-nowrap">Amount</span>, key: 'amount', width: 160, align: 'center',
      render: (_, r) => {
        const q = r.quotationSummary || {};
        const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
        const billed = Number(r.currentOutstanding || 0);
        if (!q.total && !billed) return <span className="text-sm text-gray-400">₹0</span>;
        return (
          <Tooltip title={`${q.count || 0} accepted quotation(s): ${inr(q.total)} · received ${inr(q.received)}${billed ? ` · invoice due ${inr(billed)}` : ''}`}>
            <div className="text-center leading-tight">
              {q.total > 0 && <div className="text-sm font-semibold text-gray-800">{inr(q.total)}</div>}
              {q.total > 0 && (
                <div className="text-[11px]">
                  <span className="text-green-600">Paid {inr(q.received)}</span>
                  <span className="mx-1 text-gray-300">·</span>
                  <span className={q.balance > 0 ? 'font-semibold text-red-600' : 'text-green-600'}>Due {inr(q.balance)}</span>
                </div>
              )}
              {billed > 0 && <div className="text-[11px] font-semibold text-red-600">Invoice due {inr(billed)}</div>}
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: 'Status', dataIndex: 'status', key: 'status', width: 90, align: 'center',
      render: s => <Tag color={s === 'active' ? 'green' : s === 'blocked' ? 'red' : 'orange'} className="mr-0 capitalize">{s}</Tag>,
    },
    {
      title: 'Actions', key: 'actions', width: 96, align: 'center',
      render: (_, record) => (
        <Space size="small">
          <Tooltip title="View">
            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => setViewCustomer(record)} />
          </Tooltip>
          {canWrite && (
            <Tooltip title="Edit">
              <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openModal(record)} />
            </Tooltip>
          )}
          {canWrite && (
            <DoubleConfirmDelete
              title="Delete Customer"
              recordName={record.name}
              onConfirm={() => handleDelete(record._id)}
              trigger={<Tooltip title="Delete"><Button type="text" size="small" danger icon={<DeleteOutlined />} /></Tooltip>}
            />
          )}
        </Space>
      ),
    },
  ];


  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Customer Master</h1>
        <Space>
          <Tooltip title="Jin walk-in customers ki quotation accept hui hai, unhe Customer Master mein jodein">
            <Button icon={<TeamOutlined />} loading={syncing} onClick={() => syncFromQuotations()}>Import from quotations</Button>
          </Tooltip>
          {canWrite && <ModuleRecycleBin module="customer" title="Deleted Customers" onRestore={fetchCustomers} />}
          {canWrite && <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>Add Customer</Button>}
        </Space>
      </div>

      {/* Stats */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={8} md={4}>
          <Card size="small" className="text-center"><Statistic title="Total" value={stats.total} prefix={<TeamOutlined />} /></Card>
        </Col>
        <Col xs={12} sm={8} md={4}>
          <Card size="small" className="text-center"><Statistic title="Retail" value={stats.retail} valueStyle={{ color: '#52c41a' }} /></Card>
        </Col>
        <Col xs={12} sm={8} md={4}>
          <Card size="small" className="text-center"><Statistic title="Builder" value={stats.builder} valueStyle={{ color: '#fa8c16' }} /></Card>
        </Col>
        <Col xs={12} sm={8} md={4}>
          <Card size="small" className="text-center"><Statistic title="Architect" value={stats.architect} valueStyle={{ color: '#722ed1' }} /></Card>
        </Col>
        <Col xs={12} sm={8} md={4}>
          <Card size="small" className="text-center"><Statistic title="Contractor" value={stats.contractor} valueStyle={{ color: '#1890ff' }} /></Card>
        </Col>
      </Row>

      {/* Filters */}
      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200 flex flex-wrap items-center gap-3">
        <Input
          placeholder="Search name, phone, code..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={e => { setSearch(e.target.value); setPagination(p => ({ ...p, current: 1 })); }}
          className="w-64"
          allowClear
        />
        <Select
          placeholder="Customer Type"
          value={filters.customerType}
          onChange={v => { setFilters(f => ({ ...f, customerType: v })); setPagination(p => ({ ...p, current: 1 })); }}
          allowClear
          className="w-40"
        >
          {CUSTOMER_TYPES.map(t => <Option key={t.value} value={t.value}>{t.label}</Option>)}
        </Select>
        <Select
          placeholder="Status"
          value={filters.status}
          onChange={v => { setFilters(f => ({ ...f, status: v })); setPagination(p => ({ ...p, current: 1 })); }}
          allowClear
          className="w-32"
        >
          {STATUS_OPTIONS.map(s => <Option key={s.value} value={s.value}>{s.label}</Option>)}
        </Select>
        <Button onClick={() => { setSearch(''); setFilters({ customerType: undefined, status: undefined }); }}>Reset</Button>
        <Button icon={<ReloadOutlined />} onClick={() => { fetchCustomers(); fetchStats(); }} loading={loading}>Refresh</Button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <Table
          dataSource={customers}
          columns={columns}
          rowKey="_id"
          loading={loading}
          size="small"
          tableLayout="fixed"
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: pagination.total,
            showSizeChanger: true,
            showTotal: (total) => `Total ${total} customers`,
            onChange: (page, pageSize) => setPagination(p => ({ ...p, current: page, pageSize })),
          }}
        />
      </div>

      {/* View Modal — read-only, so a look doesn't risk becoming an accidental edit */}
      <Modal
        title={viewCustomer ? `Customer: ${viewCustomer.name}${viewCustomer.contactNumber ? ` (${viewCustomer.contactNumber})` : ''}` : 'Customer'}
        open={Boolean(viewCustomer)}
        onCancel={() => setViewCustomer(null)}
        footer={[
          canWrite && <Button key="edit" type="primary" icon={<EditOutlined />} onClick={() => { const record = viewCustomer; setViewCustomer(null); openModal(record); }}>Edit</Button>,
          <Button key="close" onClick={() => setViewCustomer(null)}>Close</Button>,
        ].filter(Boolean)}
        width={760}
      >
        {viewCustomer ? (
          <div className="mt-3 space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded border border-gray-100 bg-gray-50 p-3">
              <div><span className="text-gray-400">Code: </span><span className="font-mono">{viewCustomer.customerCode || '—'}</span></div>
              <div><span className="text-gray-400">Type: </span><Tag color={getTypeColor(viewCustomer.customerType)}>{viewCustomer.customerType?.replace('_', ' ')}</Tag></div>
              <div><span className="text-gray-400">Status: </span><Tag color={viewCustomer.status === 'active' ? 'green' : viewCustomer.status === 'blocked' ? 'red' : 'orange'}>{viewCustomer.status}</Tag></div>
              <div><span className="text-gray-400">Source: </span>{viewCustomer.source ? <Tag>{viewCustomer.source.replace('_', ' ')}</Tag> : '—'}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-gray-400">Contact: </span>{viewCustomer.contactNumber || '—'}</div>
              <div><span className="text-gray-400">WhatsApp: </span>{viewCustomer.whatsappNumber || '—'}</div>
              <div className="col-span-2"><span className="text-gray-400">Email: </span>{viewCustomer.email || '—'}</div>
              {(viewCustomer.gstin || viewCustomer.pan) ? <>
                <div><span className="text-gray-400">GSTIN: </span>{viewCustomer.gstin || '—'}</div>
                <div><span className="text-gray-400">PAN: </span>{viewCustomer.pan || '—'}</div>
              </> : null}
            </div>
            <div><span className="text-gray-400">Billing address: </span>{viewCustomer.billingAddress || '—'}</div>
            <div><span className="text-gray-400">Delivery address: </span>{viewCustomer.deliveryAddress || '—'}</div>
            <div className="grid grid-cols-3 gap-3">
              <div><span className="text-gray-400">City: </span>{viewCustomer.city || '—'}</div>
              <div><span className="text-gray-400">State: </span>{viewCustomer.state || '—'}</div>
              <div><span className="text-gray-400">Pin: </span>{viewCustomer.pinCode || '—'}</div>
            </div>
            {viewCustomer.customerType !== 'retail' ? (
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-gray-400">Credit limit: </span>₹{Number(viewCustomer.creditLimit || 0).toLocaleString()}</div>
                <div><span className="text-gray-400">Credit days: </span>{viewCustomer.creditDays ?? '—'}</div>
              </div>
            ) : null}
            <div><span className="text-gray-400">Outstanding: </span><span className={Number(viewCustomer.currentOutstanding || 0) > 0 ? 'text-red-600 font-medium' : 'text-green-600 font-medium'}>₹{Number(viewCustomer.currentOutstanding || 0).toLocaleString()}</span></div>
            {(viewCustomer.projectName || viewCustomer.projectLocation || viewCustomer.projectDetails) ? (
              <div className="rounded border border-gray-100 bg-gray-50 p-3">
                <div className="mb-1 text-xs text-gray-400">Project</div>
                <div><span className="text-gray-400">Name: </span>{viewCustomer.projectName || '—'}</div>
                <div><span className="text-gray-400">Location: </span>{viewCustomer.projectLocation || '—'}</div>
                <div><span className="text-gray-400">Details: </span>{viewCustomer.projectDetails || '—'}</div>
              </div>
            ) : null}
            <div><span className="text-gray-400">Assigned Market Executive: </span>{viewCustomer.assignedSalesExecutive?.name || viewCustomer.assignedSalesExecutive || '—'}</div>
            {viewCustomer.remarks ? <div><span className="text-gray-400">Remarks: </span>{viewCustomer.remarks}</div> : null}
          </div>
        ) : null}
      </Modal>

      {/* Add/Edit Modal */}
      <Modal
        title={editingCustomer ? 'Edit Customer' : 'Add Customer'}
        open={modalOpen}
        onCancel={() => { setModalOpen(false); form.resetFields(); setEditingCustomer(null); }}
        onOk={handleSave}
        okText={editingCustomer ? 'Update' : 'Create'}
        width={900}
        confirmLoading={loading}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-4 max-h-[60vh] overflow-y-auto pr-2">
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="customerType" label="Customer Type" rules={[{ required: true }]}>
                <Select onChange={v => setCustomerType(v)}>
                  {CUSTOMER_TYPES.map(t => <Option key={t.value} value={t.value}>{t.label}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="name" label="Name" rules={[{ required: true, message: 'Name is required' }]}>
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="contactNumber" label="Contact Number" rules={[{ required: true, message: 'Contact is required' }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="whatsappNumber" label="WhatsApp Number">
                <Input />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="email" label="Email">
                <Input type="email" />
              </Form.Item>
            </Col>
          </Row>

          {isNonRetail && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="gstin" label="GSTIN">
                  <Input />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="pan" label="PAN">
                  <Input />
                </Form.Item>
              </Col>
            </Row>
          )}
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="billingAddress" label="Billing Address">
                <TextArea rows={2} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="deliveryAddress" label="Delivery Address">
                <TextArea rows={2} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="city" label="City">
                <Input />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="state" label="State">
                <Input />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="pinCode" label="Pin Code">
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="source" label="Source">
                <Select allowClear placeholder="Select source">
                  {SOURCE_OPTIONS.map(s => <Option key={s.value} value={s.value}>{s.label}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="assignedSalesExecutive" label="Assigned Market Executive">
                <Input placeholder="SE name or ID" />
              </Form.Item>
            </Col>
          </Row>
          {isNonRetail && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="creditLimit" label="Credit Limit (₹)">
                  <InputNumber min={0} className="w-full" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="creditDays" label="Credit Days">
                  <InputNumber min={0} max={365} className="w-full" />
                </Form.Item>
              </Col>
            </Row>
          )}
          {isProjectType && (
            <Row gutter={16}>
              <Col span={8}>
                <Form.Item name="projectName" label="Project Name">
                  <Input />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="projectLocation" label="Project Location">
                  <Input />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item name="projectDetails" label="Project Details">
                  <Input />
                </Form.Item>
              </Col>
            </Row>
          )}
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item name="remarks" label="Remarks">
                <TextArea rows={2} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
};

export default CustomerMaster;
