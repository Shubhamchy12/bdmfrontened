import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Table, Button, Input, Select, Tag, Space, message,
  Row, Col, Card, Statistic, Modal, Divider, Popconfirm, Tooltip, Descriptions,
} from 'antd';
import {
  PlusOutlined, SearchOutlined, EditOutlined, DeleteOutlined, EyeOutlined,
  ReloadOutlined, EnvironmentOutlined, HomeOutlined, PhoneOutlined, MailOutlined,
  IdcardOutlined, SafetyCertificateOutlined, BankOutlined,
} from '@ant-design/icons';
import masterService from '../../services/masterService.js';
import RecordDetailModal from '../../components/RecordDetailModal.jsx';

const CARD_NAVY = '#0f2b5b';
const CARD_BRAND = '#FF5F03';

const initialsOf = (name) => String(name || '')
  .split(/\s+/).filter(Boolean).slice(0, 2)
  .map(word => word.charAt(0).toUpperCase()).join('') || '?';

// Tax identity in a labelled box: GSTIN and PAN are what people check first.
const IdBox = ({ icon, label, value }) => (
  <div className="flex-1 min-w-[180px] rounded-lg px-3 py-2" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-500">{icon}{label}</div>
    {value
      ? <div className="mt-0.5 font-mono text-[15px] font-bold tracking-wider" style={{ color: CARD_NAVY }}>{value}</div>
      : <div className="mt-0.5 text-xs italic text-gray-400">Not added</div>}
  </div>
);

const InfoRow = ({ icon, label, children, wide }) => (
  <div className={`flex items-start gap-2.5 min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="flex shrink-0 items-center justify-center rounded-lg" style={{ width: 28, height: 28, background: `${CARD_BRAND}14`, color: CARD_BRAND, fontSize: 13 }}>{icon}</span>
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{label}</div>
      <div className="text-[13px] font-medium text-gray-800 break-words">{children}</div>
    </div>
  </div>
);

// The picked company, shown as a business card under the Company field.
const CompanyCard = ({ company }) => {
  const location = [company.city, company.state, company.pinCode].filter(Boolean).join(', ');
  return (
    <div className="overflow-hidden rounded-xl" style={{ border: '1px solid #e2e8f0', boxShadow: '0 4px 14px rgba(15, 43, 91, 0.08)' }}>
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ background: `linear-gradient(115deg, ${CARD_NAVY} 0%, #193d78 75%, #25518b 100%)` }}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex shrink-0 items-center justify-center rounded-xl text-base font-extrabold text-white" style={{ width: 44, height: 44, background: CARD_BRAND, boxShadow: '0 6px 14px rgba(255, 95, 3, 0.45)' }}>
            {initialsOf(company.tradeName || company.legalName)}
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-bold leading-tight text-white truncate" title={company.legalName}>{company.legalName || 'Company'}</div>
            <div className="text-xs text-blue-100 truncate">{company.tradeName ? `Trade name: ${company.tradeName}` : 'Legal entity'}</div>
          </div>
        </div>
        {(company.state || company.stateCode) && (
          <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white" style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)' }}>
            <EnvironmentOutlined /> {company.state}{company.stateCode ? ` · ${company.stateCode}` : ''}
          </span>
        )}
      </div>

      <div className="bg-white px-4 py-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <IdBox icon={<SafetyCertificateOutlined />} label="GSTIN" value={company.gstin} />
          <IdBox icon={<IdcardOutlined />} label="PAN" value={company.pan} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
          {location && <InfoRow icon={<EnvironmentOutlined />} label="Location">{location}</InfoRow>}
          {company.phone && <InfoRow icon={<PhoneOutlined />} label="Phone"><a href={`tel:${company.phone}`} className="text-gray-800">{company.phone}</a></InfoRow>}
          {company.email && <InfoRow icon={<MailOutlined />} label="Email"><a href={`mailto:${company.email}`} className="text-gray-800">{company.email}</a></InfoRow>}
          {company.address && <InfoRow icon={<BankOutlined />} label="Registered address" wide>{company.address}</InfoRow>}
          {!location && !company.phone && !company.email && !company.address && (
            <div className="sm:col-span-2 text-xs text-gray-400">No address or contact saved for this company. Add them in Company Master.</div>
          )}
        </div>
      </div>
    </div>
  );
};

// Built-in types. Users can add more from the form; types already used on any
// warehouse are loaded from the backend too.
const WAREHOUSE_TYPES = [
  { value: 'main',    label: 'Main Warehouse',  color: 'blue'    },
  { value: 'branch',  label: 'Branch Warehouse', color: 'cyan'    },
  { value: 'transit', label: 'Transit',         color: 'orange'  },
  { value: 'godown',  label: 'Godown',          color: 'purple'  },
];
const typeLabel = (value) => WAREHOUSE_TYPES.find(t => t.value === value)?.label
  || String(value || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const typeValue = (text) => String(text || '').trim().toLowerCase().replace(/\s+/g, '_');
const STATUS_OPTIONS = [
  { value: 'active',      label: 'Active',      color: 'green'   },
  { value: 'inactive',    label: 'Inactive',    color: 'default' },
  { value: 'maintenance', label: 'Maintenance', color: 'orange'  },
];
const STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat',
  'Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh',
  'Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan',
  'Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Delhi','Jammu & Kashmir','Ladakh','Puducherry','Chandigarh',
];

const empty = () => ({
  name: '', type: 'main', address: '', city: '', state: '', pinCode: '',
  company: null, region: undefined, manager: null, managerName: '', managerPhone: '', email: '',
  capacity: '', status: 'active',
});

const WarehousePage = () => {
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [regionFilter, setRegionFilter] = useState(undefined);
  const [regions, setRegions] = useState([]);

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);
  const [form, setForm] = useState(empty());
  const [saving, setSaving] = useState(false);

  // Type list (built-in + used before + added now)
  const [types, setTypes] = useState(WAREHOUSE_TYPES.map(t => t.value));
  const [newType, setNewType] = useState('');
  // Manager picker: branch employees + branch working hours
  const [managerOptions, setManagerOptions] = useState([]);
  const [managerLoading, setManagerLoading] = useState(false);
  const [workingHours, setWorkingHours] = useState(null);
  const [selectedManager, setSelectedManager] = useState(null);
  const managerSearchTimer = useRef(null);
  // Company picker: active companies, and the full record of the one picked
  const [companies, setCompanies] = useState([]);
  const [companyDetails, setCompanyDetails] = useState(null);

  // Stats
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0, maintenance: 0 });

  const load = useCallback(async (page = 1, pageSize = 20) => {
    setLoading(true);
    try {
      const res = await masterService.getWarehouses({
        page, limit: pageSize, search, status: statusFilter, region: regionFilter,
      });
      if (res.success) {
        setWarehouses(res.data || []);
        if (res.pagination) setPagination(p => ({ ...p, current: res.pagination.currentPage, total: res.pagination.totalItems, pageSize }));
        // Compute stats from full response if possible
        const data = res.data || [];
        setStats({
          total: res.pagination?.totalItems || data.length,
          active: data.filter(w => w.status === 'active').length,
          inactive: data.filter(w => w.status === 'inactive').length,
          maintenance: data.filter(w => w.status === 'maintenance').length,
        });
      }
    } catch { setWarehouses([]); }
    finally { setLoading(false); }
  }, [search, statusFilter, regionFilter]);

  useEffect(() => { load(1, pagination.pageSize); }, [load]);

  useEffect(() => {
    masterService.getRegions({ limit: 200 }).then(r => {
      if (r.success) setRegions(r.data || []);
    }).catch(() => {});
  }, []);

  const loadManagers = async (search = '') => {
    setManagerLoading(true);
    try {
      const res = await masterService.getWarehouseManagerOptions({ search: search || undefined });
      setManagerOptions(res.data || []);
      if (res.workingHours) setWorkingHours(res.workingHours);
    } catch { setManagerOptions([]); }
    finally { setManagerLoading(false); }
  };

  // Types used before, and the manager list, are loaded when the form opens.
  useEffect(() => {
    if (!showModal) return;
    masterService.getWarehouseTypes()
      .then(res => setTypes(list => [...new Set([...list, ...(res.data || [])])]))
      .catch(() => {});
    loadManagers();
    masterService.getCompanyLookup()
      .then(res => setCompanies(res.data || []))
      .catch(() => setCompanies([]));
  }, [showModal]);

  // Show the picked company's details. An older backend's lookup has no address,
  // so the full company record is read when that field is missing.
  const showCompany = async (companyId, list = companies) => {
    if (!companyId) { setCompanyDetails(null); return; }
    let company = list.find(c => c._id === companyId) || { _id: companyId };
    if (company.address === undefined) {
      try {
        const res = await masterService.getCompany(companyId);
        company = { ...company, ...(res.data || {}) };
      } catch { /* show what the lookup has */ }
    }
    setCompanyDetails(company);
  };

  // Editing: once the company list arrives, show the saved company's details.
  useEffect(() => {
    if (showModal && form.company && companies.length && companyDetails?._id !== form.company) {
      showCompany(form.company);
    }
  }, [showModal, companies]); // eslint-disable-line react-hooks/exhaustive-deps

  const onCompanyChange = (companyId) => {
    set('company', companyId || null);
    showCompany(companyId);
  };

  const openCreate = () => { setEditing(null); setForm(empty()); setSelectedManager(null); setCompanyDetails(null); setShowModal(true); };
  const openEdit   = (w) => {
    setEditing(w);
    setCompanyDetails(null);
    setForm({
      ...w,
      region: w.region?._id || w.region,
      company: w.company?._id || w.company || null,
      manager: w.manager?._id || w.manager || null,
    });
    setSelectedManager(w.manager && typeof w.manager === 'object' ? w.manager : null);
    if (w.type) setTypes(list => (list.includes(w.type) ? list : [...list, w.type]));
    setShowModal(true);
  };
  const closeModal = () => { setShowModal(false); setEditing(null); setForm(empty()); setSelectedManager(null); setCompanyDetails(null); };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addType = () => {
    const value = typeValue(newType);
    if (!value) return;
    setTypes(list => (list.includes(value) ? list : [...list, value]));
    set('type', value);
    setNewType('');
  };

  const onManagerSearch = (text) => {
    clearTimeout(managerSearchTimer.current);
    managerSearchTimer.current = setTimeout(() => loadManagers(text), 300);
  };

  // Picking an employee fills the manager name and phone; clearing removes the link.
  const onManagerChange = (employeeId) => {
    const emp = managerOptions.find(e => e._id === employeeId) || null;
    setSelectedManager(emp);
    setForm(f => ({
      ...f,
      manager: emp?._id || null,
      managerName: emp?.name || '',
      managerPhone: emp?.mobile || '',
      email: f.email || emp?.email || '',
    }));
  };

  const handleSave = async () => {
    if (!form.name?.trim()) { message.error('Warehouse name is required'); return; }
    setSaving(true);
    try {
      const res = editing
        ? await masterService.updateWarehouse(editing._id, form)
        : await masterService.createWarehouse(form);
      if (res.success) {
        message.success(editing ? 'Warehouse updated' : 'Warehouse created');
        closeModal();
        load(pagination.current, pagination.pageSize);
      }
    } catch (err) { message.error(err.message || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    try {
      const res = await masterService.deleteWarehouse(id);
      if (res.success) { message.success('Warehouse deleted'); load(1, pagination.pageSize); }
    } catch (err) { message.error(err.message || 'Delete failed'); }
  };

  const columns = [
    {
      title: 'Warehouse', key: 'wh',
      render: (_, r) => (
        <div>
          <div className="font-semibold text-gray-800 flex items-center gap-1">
            <span className="font-mono text-xs text-gray-400 mr-1">{r.warehouseCode}</span>
            {r.name}
          </div>
          {(r.city || r.state) && (
            <div className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
              <EnvironmentOutlined style={{ fontSize: 10 }} />
              {[r.city, r.state].filter(Boolean).join(', ')}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Company', key: 'company', width: 170,
      render: (_, r) => (r.company?.legalName
        ? <span title={r.company.gstin || ''}>{r.company.tradeName || r.company.legalName}</span>
        : <span className="text-gray-400">—</span>),
    },
    {
      title: 'Type', dataIndex: 'type', width: 120,
      render: v => {
        const t = WAREHOUSE_TYPES.find(x => x.value === v);
        return <Tag color={t?.color || 'geekblue'}>{typeLabel(v)}</Tag>;
      },
    },
    {
      title: 'Region', key: 'region', width: 120,
      render: (_, r) => r.region?.name || <span className="text-gray-400">—</span>,
    },
    {
      title: 'Manager', key: 'mgr', width: 160,
      render: (_, r) => r.managerName ? (
        <div>
          <div className="text-sm">{r.managerName}</div>
          {r.managerPhone && <div className="text-xs text-gray-400">{r.managerPhone}</div>}
        </div>
      ) : <span className="text-gray-400">—</span>,
    },
    { title: 'Capacity', dataIndex: 'capacity', width: 100, render: v => v || <span className="text-gray-400">—</span> },
    {
      title: 'Status', dataIndex: 'status', width: 110,
      render: v => {
        const s = STATUS_OPTIONS.find(x => x.value === v);
        return <Tag color={s?.color || 'default'} className="capitalize">{s?.label || v}</Tag>;
      },
    },
    {
      title: 'Actions', width: 120, render: (_, r) => (
        <Space>
          <Tooltip title="View">
            <Button type="text" size="small" icon={<EyeOutlined />} className="text-blue-600" onClick={() => setViewRecord(r)} />
          </Tooltip>
          <Tooltip title="Edit">
            <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
          </Tooltip>
          <Popconfirm title={`Delete "${r.name}"?`} okText="Delete" okButtonProps={{ danger: true }} onConfirm={() => handleDelete(r._id)}>
            <Tooltip title="Delete">
              <Button type="text" size="small" danger icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="flex justify-between items-center mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: '#fff7ed' }}>
            <HomeOutlined style={{ color: '#FF5F03', fontSize: 20 }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Warehouse Master</h1>
            <p className="text-sm text-gray-500">Manage warehouses and storage locations</p>
          </div>
        </div>
        <Button type="primary" icon={<PlusOutlined />} size="large" onClick={openCreate}
          style={{ background: '#FF5F03', borderColor: '#FF5F03' }}>
          Add Warehouse
        </Button>
      </div>

      {/* Stats */}
      <Row gutter={16} className="mb-5">
        {[
          { label: 'Total',       value: pagination.total, color: '#3b82d4' },
          { label: 'Active',      value: stats.active,     color: '#16a34a' },
          { label: 'Inactive',    value: stats.inactive,   color: '#6b7280' },
          { label: 'Maintenance', value: stats.maintenance,color: '#ea580c' },
        ].map(s => (
          <Col span={6} key={s.label}>
            <Card size="small" className="border border-gray-200">
              <Statistic title={s.label} value={s.value} valueStyle={{ color: s.color, fontSize: 22 }} />
            </Card>
          </Col>
        ))}
      </Row>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-gray-200">
        <div className="p-4 border-b border-gray-100 flex flex-wrap gap-3">
          <Input
            placeholder="Search warehouse, city, manager..."
            prefix={<SearchOutlined className="text-gray-400" />}
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-64" allowClear
          />
          <Select placeholder="All Regions" value={regionFilter} onChange={v => setRegionFilter(v)}
            allowClear className="w-40" options={regions.map(r => ({ value: r._id, label: r.name }))} />
          <Select placeholder="All Statuses" value={statusFilter} onChange={v => setStatusFilter(v)}
            allowClear className="w-40" options={STATUS_OPTIONS.map(s => ({ value: s.value, label: s.label }))} />
          <Button icon={<ReloadOutlined />} onClick={() => load(1, pagination.pageSize)}>Refresh</Button>
        </div>

        <Table
          columns={columns} dataSource={warehouses} rowKey="_id"
          loading={loading} size="middle"
          pagination={{
            current: pagination.current, pageSize: pagination.pageSize, total: pagination.total,
            showSizeChanger: true, showTotal: t => `${t} warehouses`,
          }}
          onChange={p => load(p.current, p.pageSize)}
          locale={{ emptyText: 'No warehouses found. Click "Add Warehouse" to create one.' }}
        />
      </div>

      <RecordDetailModal
        open={Boolean(viewRecord)}
        onClose={() => setViewRecord(null)}
        title={`Warehouse — ${viewRecord?.name || ''}`}
        subtitle={viewRecord?.warehouseCode}
        sections={viewRecord ? [
          {
            title: 'Identification',
            fields: [
              { label: 'Code', value: viewRecord.warehouseCode, type: 'code' },
              { label: 'Name', value: viewRecord.name },
              { label: 'Type', value: typeLabel(viewRecord.type), type: 'tag' },
              { label: 'Status', value: viewRecord.status, type: 'tag', tagColor: viewRecord.status === 'active' ? 'green' : viewRecord.status === 'maintenance' ? 'orange' : 'default', alwaysShow: true },
              { label: 'Company', value: viewRecord.company?.legalName },
              { label: 'Company GSTIN', value: viewRecord.company?.gstin, type: 'code' },
              { label: 'Branch', value: viewRecord.branch?.name || viewRecord.branch?.branchCode },
              { label: 'Region', value: viewRecord.region?.name },
            ],
          },
          {
            title: 'Location',
            fields: [
              { label: 'Address', value: viewRecord.address, span: 3 },
              { label: 'City', value: viewRecord.city },
              { label: 'State', value: viewRecord.state },
              { label: 'PIN Code', value: viewRecord.pinCode },
            ],
          },
          {
            title: 'Contact & Capacity',
            fields: [
              { label: 'Manager', value: viewRecord.managerName },
              { label: 'Manager Phone', value: viewRecord.managerPhone },
              { label: 'Email', value: viewRecord.email },
              { label: 'Capacity', value: viewRecord.capacity },
              // Zones are the only warehouse sub-structure that exists; there is no
              // rack or bin master, so rack/bin live as free text on each stock row.
              { label: 'Zones', value: viewRecord.zones, type: 'list', span: 2 },
            ],
          },
        ] : []}
      />

      {/* Add / Edit Modal */}
      <Modal
        title={<span className="font-bold text-base">{editing ? 'Edit Warehouse' : 'Add Warehouse'}</span>}
        open={showModal} onCancel={closeModal} onOk={handleSave}
        okText={editing ? 'Update' : 'Create'} confirmLoading={saving}
        okButtonProps={{ style: { background: '#FF5F03', borderColor: '#FF5F03' } }}
        width={860} destroyOnHidden
      >
        <div className="mt-4 space-y-4">
          {/* Company */}
          <div>
            <label className="text-xs font-medium text-gray-600 block mb-1">Company</label>
            <Select
              className="w-full" allowClear showSearch optionFilterProp="label"
              placeholder="Select the company this warehouse belongs to"
              value={form.company || undefined}
              onChange={onCompanyChange}
              options={companies.map(c => ({
                value: c._id,
                label: c.tradeName ? `${c.legalName} (${c.tradeName})` : c.legalName,
              }))}
            />
          </div>
          {companyDetails && <CompanyCard company={companyDetails} />}

          {/* Row 1 */}
          <Row gutter={16}>
            <Col span={16}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Warehouse Name <span className="text-red-500">*</span></label>
              <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Main Warehouse - Bangalore" />
            </Col>
            <Col span={8}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Type</label>
              <Select value={form.type} onChange={v => set('type', v)} className="w-full"
                showSearch optionFilterProp="label"
                options={types.map(t => ({ value: t, label: typeLabel(t) }))}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Divider style={{ margin: '8px 0' }} />
                    <Space style={{ padding: '0 8px 4px' }}>
                      <Input
                        size="small" placeholder="New type, e.g. Cold Storage"
                        value={newType}
                        onChange={e => setNewType(e.target.value)}
                        onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') addType(); }}
                      />
                      <Button size="small" type="link" icon={<PlusOutlined />} onClick={addType}>Add</Button>
                    </Space>
                  </>
                )} />
            </Col>
          </Row>

          {/* Row 2 */}
          <Row gutter={16}>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Region</label>
              <Select value={form.region} onChange={v => set('region', v)} allowClear placeholder="Select region" className="w-full"
                options={regions.map(r => ({ value: r._id, label: r.name }))} />
            </Col>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Status</label>
              <Select value={form.status} onChange={v => set('status', v)} className="w-full"
                options={STATUS_OPTIONS.map(s => ({ value: s.value, label: s.label }))} />
            </Col>
          </Row>

          <Divider className="my-3" orientation="left" orientationMargin={0}>
            <span className="text-xs font-semibold text-gray-500">Address</span>
          </Divider>

          {/* Address */}
          <Input value={form.address} onChange={e => set('address', e.target.value)} placeholder="Street / Area" />
          <Row gutter={16}>
            <Col span={8}>
              <label className="text-xs font-medium text-gray-600 block mb-1">City</label>
              <Input value={form.city} onChange={e => set('city', e.target.value)} placeholder="City" />
            </Col>
            <Col span={10}>
              <label className="text-xs font-medium text-gray-600 block mb-1">State</label>
              <Select showSearch value={form.state || undefined} onChange={v => set('state', v)} placeholder="Select state"
                className="w-full" allowClear
                options={STATES.map(s => ({ value: s, label: s }))} />
            </Col>
            <Col span={6}>
              <label className="text-xs font-medium text-gray-600 block mb-1">PIN Code</label>
              <Input value={form.pinCode} onChange={e => set('pinCode', e.target.value)} placeholder="560001" maxLength={6} />
            </Col>
          </Row>

          <Divider className="my-3" orientation="left" orientationMargin={0}>
            <span className="text-xs font-semibold text-gray-500">Manager & Contact</span>
          </Divider>

          <Row gutter={16}>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Manager (Employee)</label>
              <Select
                className="w-full" allowClear showSearch filterOption={false}
                placeholder="Search employee by name, ID or mobile"
                value={form.manager || undefined}
                onSearch={onManagerSearch}
                onChange={onManagerChange}
                loading={managerLoading}
                notFoundContent={managerLoading ? 'Searching...' : 'No employee found in this branch'}
                options={[
                  // Keep the saved manager visible even if not in the current search result.
                  ...(selectedManager && !managerOptions.some(e => e._id === selectedManager._id) ? [selectedManager] : []),
                  ...managerOptions,
                ].map(e => ({
                  value: e._id,
                  label: `${e.name}${e.empId ? ` (${e.empId})` : ''}${e.designation ? ` · ${e.designation}` : ''}`,
                }))}
              />
              {!form.manager && form.managerName && (
                <div className="text-xs text-gray-400 mt-1">Saved earlier as text: {form.managerName}. Pick the employee to link it.</div>
              )}
            </Col>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Manager Phone</label>
              <Input value={form.managerPhone} disabled placeholder="Fills from the employee" />
            </Col>
          </Row>
          {selectedManager && (
            <Descriptions
              size="small" bordered column={3}
              items={[
                ['Emp ID', selectedManager.empId],
                ['Name', selectedManager.name],
                ['Designation', selectedManager.designation],
                ['Department', selectedManager.department],
                ['Mobile', selectedManager.mobile],
                ['Email', selectedManager.email],
                ['Shift', selectedManager.shift],
                ['Working Hours', workingHours ? `${workingHours.start} – ${workingHours.end}` : ''],
                ['Lunch Break', workingHours ? `${workingHours.lunchBreakMinutes} min` : ''],
                ['Weekly Off', workingHours?.weeklyOffs?.join(', ')],
              ].filter(([, v]) => v).map(([label, v]) => ({ key: label, label, children: v }))}
            />
          )}
          <Row gutter={16}>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Email</label>
              <Input value={form.email} onChange={e => set('email', e.target.value)} placeholder="warehouse@example.com" type="email" />
            </Col>
            <Col span={12}>
              <label className="text-xs font-medium text-gray-600 block mb-1">Capacity (sq.ft / pallets)</label>
              <Input value={form.capacity} onChange={e => set('capacity', e.target.value)} placeholder="e.g. 5000 sq.ft" />
            </Col>
          </Row>
        </div>
      </Modal>
    </div>
  );
};

export default WarehousePage;
