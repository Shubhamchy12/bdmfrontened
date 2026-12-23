import { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Space, Form, InputNumber, Modal, message, Tooltip, Row, Col, Card, Statistic, DatePicker, Checkbox, AutoComplete, Divider, Descriptions } from 'antd';
import { PlusOutlined, SearchOutlined, ReloadOutlined, RollbackOutlined, ExperimentOutlined, PrinterOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import api from '../../config/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

// The Sticker Print page takes at most 50 products from a link.
const MAX_STICKER_PRODUCTS = 50;
const STICKER_PAGE_PERMISSIONS = ['product.master', 'products.create', 'products.update', 'products.delete'];
const productIdOf = (sample) => String(sample?.product?._id || sample?.product || '');
import dayjs from 'dayjs';

const { Option } = Select;
const { TextArea } = Input;

const STATUS_OPTIONS = [
  { value: 'issued', label: 'Issued', color: 'blue' },
  { value: 'with_customer', label: 'With Customer', color: 'orange' },
  { value: 'returned', label: 'Returned', color: 'green' },
  { value: 'damaged', label: 'Damaged', color: 'red' },
  { value: 'lost', label: 'Lost', color: 'volcano' },
];

// Built-in types. Users can add more from the form; every type already used on a
// sample is loaded from the backend as well.
const DEFAULT_ISSUED_TO_TYPES = ['dealer', 'architect', 'builder', 'customer', 'contractor', 'interior_designer'];
const typeLabel = (type) => String(type || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const typeValue = (text) => String(text || '').trim().toLowerCase().replace(/\s+/g, '_');
// Customer master types that match an issued-to type; 'customer' searches all customers.
const CUSTOMER_TYPES = new Set(['builder', 'architect', 'contractor', 'interior_designer']);

const getStatusColor = (status) => {
  const found = STATUS_OPTIONS.find(s => s.value === status);
  return found ? found.color : 'default';
};

const SampleManagement = () => {
  const navigate = useNavigate();
  const { hasAnyPermission } = useAuth();
  const canSticker = hasAnyPermission(STICKER_PAGE_PERMISSIONS);
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [selectedSamples, setSelectedSamples] = useState({}); // id -> sample, kept across pages
  // Opens Sticker Print with these products ticked (Zebra print, ZPL download or browser print there).
  const openStickers = (productIds) => {
    const ids = [...new Set(productIds.filter(Boolean))];
    if (!ids.length) return message.info('These samples have no product to print.');
    if (ids.length > MAX_STICKER_PRODUCTS) message.warning(`Only the first ${MAX_STICKER_PRODUCTS} products are opened. Print the rest in a second round.`);
    navigate(`/sticker-print?productIds=${ids.slice(0, MAX_STICKER_PRODUCTS).join(',')}`);
  };
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [stats, setStats] = useState({ total: 0, issued: 0, returned: 0, damaged: 0 });

  const [modalOpen, setModalOpen] = useState(false);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returningId, setReturningId] = useState(null);
  const [returnCondition, setReturnCondition] = useState('good');
  const [returnNotes, setReturnNotes] = useState('');
  // Company first, then its products: { [brandId]: product[] }, loaded once per company.
  const [companies, setCompanies] = useState([]);
  const [productsByCompany, setProductsByCompany] = useState({});
  const [loadingCompanies, setLoadingCompanies] = useState([]);
  // Stock rows (one per warehouse + batch) of each selected product: { [productId]: row[] }.
  const [stockByProduct, setStockByProduct] = useState({});
  const [loadingStock, setLoadingStock] = useState([]);
  // What is issued for each selected product: { [productId]: { stockId, quantity } }.
  const [lines, setLines] = useState({});
  // Issued To Type list (built-in + used before + added now) and Issued To lookup.
  const [issuedToTypes, setIssuedToTypes] = useState(DEFAULT_ISSUED_TO_TYPES);
  const [newType, setNewType] = useState('');
  const [recipientOptions, setRecipientOptions] = useState([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recipientDetails, setRecipientDetails] = useState(null);
  const recipientSearchTimer = useRef(null);
  const pickedRecipient = useRef(null);
  const [form] = Form.useForm();
  const selectedIssuedToType = Form.useWatch('issuedToType', form);
  const selectedCompanies = Form.useWatch('companies', form) || [];
  const selectedProducts = Form.useWatch('products', form) || [];

  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get('/samples/stats');
      if (res.success) setStats(res.data);
    } catch { /* ignore */ }
  }, []);

  const fetchSamples = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page: pagination.current,
        limit: pagination.pageSize,
        search: search || undefined,
        status: statusFilter || undefined,
      };
      const res = await api.get('/samples', { params });
      if (res.success) {
        setSamples(res.data);
        setPagination(p => ({ ...p, total: res.pagination?.totalItems || 0 }));
      }
    } catch (err) {
      message.error(err.message || 'Failed to fetch samples');
    } finally {
      setLoading(false);
    }
  }, [pagination.current, pagination.pageSize, search, statusFilter]);

  useEffect(() => { fetchSamples(); }, [fetchSamples]);
  useEffect(() => { fetchStats(); }, [fetchStats]);

  // Companies = the Brand master (BDM TILES, Parryware, JK ...), as on the Product Master page.
  useEffect(() => {
    if (!modalOpen || companies.length) return;
    api.get('/products/filter-options')
      .then(res => {
        const list = (res?.data?.brands || []).map(b => ({ value: String(b._id), label: b.name }));
        // BDM first, then A-Z.
        list.sort((a, b) => (/^bdm\b/i.test(b.label) - /^bdm\b/i.test(a.label)) || a.label.localeCompare(b.label));
        setCompanies(list);
      })
      .catch(() => message.error('Could not load the company list.'));
  }, [modalOpen, companies.length]);

  // Every product of each selected company (the products API returns at most 100 per page).
  useEffect(() => {
    const missing = selectedCompanies.filter(id => !productsByCompany[id] && !loadingCompanies.includes(id));
    if (!missing.length) return;
    setLoadingCompanies(l => [...l, ...missing]);
    missing.forEach(async (id) => {
      try {
        const all = [];
        for (let page = 1; page <= 100; page++) {
          const res = await api.get('/products', { params: { brand: id, page, limit: 100 } });
          const batch = res.data || [];
          all.push(...batch);
          if (batch.length < 100) break;
        }
        setProductsByCompany(m => ({ ...m, [id]: all }));
      } catch (err) {
        message.error(err.message || 'Could not load the products of this company.');
        setProductsByCompany(m => ({ ...m, [id]: [] })); // no endless retry; reopen the form to try again
      } finally {
        setLoadingCompanies(l => l.filter(x => x !== id));
      }
    });
  }, [selectedCompanies, productsByCompany, loadingCompanies]);

  // Batches + warehouses of each selected product, from the stock register.
  useEffect(() => {
    const missing = selectedProducts.filter(id => !stockByProduct[id] && !loadingStock.includes(id));
    if (!missing.length) return;
    setLoadingStock(l => [...l, ...missing]);
    missing.forEach(async (id) => {
      let rows = [];
      try {
        const res = await api.get('/stock', { params: { product: id, limit: 200 } });
        rows = (res.data || []).sort((a, b) => (b.availableQty || 0) - (a.availableQty || 0));
      } catch (err) {
        message.error(err.message || 'Could not load the stock of this product.');
      }
      setStockByProduct(m => ({ ...m, [id]: rows }));
      // Pre-select the batch with the most available stock; quantity starts at 1.
      setLines(m => (m[id] ? m : { ...m, [id]: { stockId: rows[0]?._id, quantity: 1 } }));
      setLoadingStock(l => l.filter(x => x !== id));
    });
  }, [selectedProducts, stockByProduct, loadingStock]);

  const updateLine = (productId, patch) => setLines(m => ({ ...m, [productId]: { quantity: 1, ...m[productId], ...patch } }));
  const productById = (id) => Object.values(productsByCompany).flat().find(p => String(p._id) === id);
  const stockRowOf = (productId) => (stockByProduct[productId] || []).find(r => r._id === lines[productId]?.stockId);

  const resetIssueForm = () => {
    form.resetFields();
    setLines({});
    setStockByProduct({});
    setRecipientOptions([]);
    setRecipientDetails(null);
    pickedRecipient.current = null;
  };

  // Types already used on samples, merged with the built-in list.
  useEffect(() => {
    if (!modalOpen) return;
    api.get('/samples/issued-to-types')
      .then(res => setIssuedToTypes(list => [...new Set([...list, ...(res.data || [])])]))
      .catch(() => { /* the built-in list still works */ });
  }, [modalOpen]);

  const addIssuedToType = () => {
    const value = typeValue(newType);
    if (!value) return;
    setIssuedToTypes(list => (list.includes(value) ? list : [...list, value]));
    form.setFieldValue('issuedToType', value);
    onIssuedToTypeChange(value);
    setNewType('');
  };

  // Issued To suggestions for a type: the dealer / customer master where one fits,
  // plus anyone a sample of this type was issued to before.
  const loadRecipients = async (type, search = '') => {
    if (!type) { setRecipientOptions([]); return; }
    setRecipientLoading(true);
    const params = { search: search || undefined, limit: 20 };
    const fromMaster = async () => {
      try {
        if (type === 'dealer') {
          const res = await api.get('/masters/dealers', { params: { ...params, status: 'active' } });
          return (res.data || []).map(d => ({
            key: `dealer-${d._id}`,
            name: d.businessName,
            contact: d.mobile || '',
            dealer: d._id,
            details: { Code: d.dealerCode, Owner: d.ownerName, Mobile: d.mobile, Email: d.email, City: d.city, GSTIN: d.gstin },
          }));
        }
        if (type === 'customer' || CUSTOMER_TYPES.has(type)) {
          const res = await api.get('/customers', { params: { ...params, customerType: CUSTOMER_TYPES.has(type) ? type : undefined } });
          return (res.data || []).map(c => ({
            key: `customer-${c._id}`,
            name: c.name,
            contact: c.contactNumber || '',
            customer: c._id,
            details: { Code: c.customerCode, Company: c.companyName, Mobile: c.contactNumber, Email: c.email, City: c.city, Type: typeLabel(c.customerType) },
          }));
        }
      } catch { /* no access to that master: history below still helps */ }
      return [];
    };
    const fromHistory = async () => {
      try {
        const res = await api.get('/samples/recipients', { params: { type, search: search || undefined } });
        return (res.data || []).map(r => ({
          key: `history-${r.issuedTo}`,
          name: r.issuedTo,
          contact: r.issuedToContact || '',
          dealer: r.dealer,
          customer: r.customer,
          details: { Mobile: r.issuedToContact, 'Last sample': r.lastIssued ? dayjs(r.lastIssued).format('DD/MM/YYYY') : '' },
        }));
      } catch { return []; }
    };
    const [master, history] = await Promise.all([fromMaster(), fromHistory()]);
    const seen = new Set();
    const merged = [...master, ...history].filter(r => {
      const k = String(r.name || '').toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    setRecipientOptions(merged);
    setRecipientLoading(false);
  };

  const onIssuedToTypeChange = (type) => {
    form.setFieldsValue({ issuedTo: undefined, issuedToContact: undefined, dealer: undefined, customer: undefined });
    setRecipientDetails(null);
    pickedRecipient.current = null;
    loadRecipients(type);
  };

  const onRecipientSearch = (text) => {
    clearTimeout(recipientSearchTimer.current);
    recipientSearchTimer.current = setTimeout(() => loadRecipients(form.getFieldValue('issuedToType'), text), 300);
  };

  const onRecipientSelect = (key) => {
    const r = recipientOptions.find(o => o.key === key);
    if (!r) return;
    pickedRecipient.current = r.name;
    form.setFieldsValue({ issuedTo: r.name, issuedToContact: r.contact, dealer: r.dealer, customer: r.customer });
    setRecipientDetails(r.details);
  };

  // Typing a different name drops the link to the dealer / customer picked earlier.
  const onRecipientTyped = (value) => {
    if (pickedRecipient.current && value === pickedRecipient.current) return;
    pickedRecipient.current = null;
    form.setFieldsValue({ dealer: undefined, customer: undefined });
    setRecipientDetails(null);
  };

  // Removing a company also removes its products from the selection.
  const onCompaniesChange = (ids) => {
    const keep = new Set(ids.flatMap(id => (productsByCompany[id] || []).map(p => String(p._id))));
    form.setFieldValue('products', (form.getFieldValue('products') || []).filter(pid => keep.has(pid)));
  };

  const productOptions = selectedCompanies
    .filter(id => productsByCompany[id])
    .map(id => ({
      label: `${companies.find(c => c.value === id)?.label || 'Company'} (${productsByCompany[id].length})`,
      options: productsByCompany[id].map(p => ({
        value: String(p._id),
        label: `${p.productCode || ''} - ${p.itemName || ''}${p.tileSize ? ` (${p.tileSize})` : ''}`,
      })),
    }));

  // One sample per selected product, all with the same issue details.
  const handleIssue = async () => {
    try {
      const { companies: _c, products: productIds, ...values } = await form.validateFields();
      if (values.expectedReturnDate) values.expectedReturnDate = values.expectedReturnDate.format('YYYY-MM-DD');
      setLoading(true);
      let ok = 0; const failed = [];
      for (const product of productIds) {
        const row = stockRowOf(product);
        const payload = {
          ...values,
          product,
          quantity: lines[product]?.quantity || 1,
          batch: row?.batch || '',
          shade: row?.shade || '',
          warehouse: row?.warehouse?._id || undefined,
        };
        try { const res = await api.post('/samples', payload); if (res.success) ok++; else failed.push(product); }
        catch { failed.push(product); }
      }
      if (ok) {
        message.success(`${ok} sample${ok === 1 ? '' : 's'} issued.`);
        fetchSamples();
        fetchStats();
        const printed = productIds.filter(id => !failed.includes(id));
        if (canSticker && printed.length) {
          Modal.confirm({
            title: 'Print stickers for these samples?',
            content: `${printed.length} product${printed.length === 1 ? '' : 's'} will open in Sticker Print, ready for the Zebra printer.`,
            okText: 'Print Stickers', cancelText: 'Not now', icon: <PrinterOutlined />,
            onOk: () => openStickers(printed),
          });
        }
      }
      if (failed.length) {
        message.error(`${failed.length} product${failed.length === 1 ? '' : 's'} could not be issued; they are still selected.`);
        form.setFieldValue('products', failed);
      } else {
        setModalOpen(false);
        resetIssueForm();
      }
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || 'Issue failed');
    } finally {
      setLoading(false);
    }
  };

  const handleReturn = async () => {
    try {
      const res = await api.patch(`/samples/${returningId}/return`, {
        condition: returnCondition,
        damageNotes: returnCondition === 'damaged' ? returnNotes : undefined,
      });
      if (res.success) {
        message.success('Sample marked as returned');
        setReturnModalOpen(false);
        setReturningId(null);
        setReturnCondition('good');
        setReturnNotes('');
        fetchSamples();
        fetchStats();
      }
    } catch (err) {
      message.error(err.message || 'Return failed');
    }
  };

  const columns = [
    {
      title: 'Sample #', dataIndex: 'sampleNumber', key: 'num', width: 120,
      render: v => <span className="text-xs font-mono text-blue-600">{v}</span>,
    },
    { title: 'Product', dataIndex: 'productName', key: 'product', width: 160 },
    {
      title: 'Code', dataIndex: 'productCode', key: 'code', width: 100,
      render: v => <span className="text-xs font-mono">{v || '-'}</span>,
    },
    { title: 'Shade', dataIndex: 'shade', key: 'shade', width: 90 },
    { title: 'Issued To', dataIndex: 'issuedTo', key: 'issuedTo', width: 140 },
    {
      title: 'Type', dataIndex: 'issuedToType', key: 'type', width: 100,
      render: v => v ? <Tag color="geekblue">{typeLabel(v)}</Tag> : '-',
    },
    {
      title: 'Issue Date', dataIndex: 'issueDate', key: 'issueDate', width: 100,
      render: v => v ? dayjs(v).format('DD/MM/YYYY') : '-',
    },
    {
      title: 'Expected Return', dataIndex: 'expectedReturnDate', key: 'expectedReturn', width: 120,
      render: v => v ? dayjs(v).format('DD/MM/YYYY') : '-',
    },
    {
      title: 'Status', dataIndex: 'status', key: 'status', width: 110,
      render: s => <Tag color={getStatusColor(s)}>{s?.replace('_', ' ')}</Tag>,
    },
    {
      title: 'Deposit', dataIndex: 'depositAmount', key: 'deposit', width: 90,
      render: v => v ? `₹${v.toLocaleString()}` : '-',
    },
    {
      title: 'Actions', key: 'actions', width: 120, fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          {canSticker && productIdOf(record) && (
            <Tooltip title="Print Sticker">
              <Button type="text" size="small" style={{ color: '#7C3AED' }} icon={<PrinterOutlined />}
                onClick={() => openStickers([productIdOf(record)])} />
            </Tooltip>
          )}
          {(record.status === 'issued' || record.status === 'with_customer') && (
            <Tooltip title="Mark Returned">
              <Button
                type="text" size="small" style={{ color: '#52c41a' }}
                icon={<RollbackOutlined />}
                onClick={() => { setReturningId(record._id); setReturnModalOpen(true); }}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];


  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Sample Management</h1>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { resetIssueForm(); setModalOpen(true); }}>Issue Sample</Button>
      </div>

      {/* Stats */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={8} md={6}>
          <Card size="small" className="text-center"><Statistic title="Total" value={stats.total} prefix={<ExperimentOutlined />} /></Card>
        </Col>
        <Col xs={12} sm={8} md={6}>
          <Card size="small" className="text-center"><Statistic title="Issued / Pending" value={stats.issued} valueStyle={{ color: '#1890ff' }} /></Card>
        </Col>
        <Col xs={12} sm={8} md={6}>
          <Card size="small" className="text-center"><Statistic title="Returned" value={stats.returned} valueStyle={{ color: '#52c41a' }} /></Card>
        </Col>
        <Col xs={12} sm={8} md={6}>
          <Card size="small" className="text-center"><Statistic title="Damaged" value={stats.damaged} valueStyle={{ color: '#f5222d' }} /></Card>
        </Col>
      </Row>

      {/* Filters */}
      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200 flex flex-wrap items-center gap-3">
        <Input
          placeholder="Search sample #, product, issued to..."
          prefix={<SearchOutlined />}
          value={search}
          onChange={e => { setSearch(e.target.value); setPagination(p => ({ ...p, current: 1 })); }}
          className="w-72"
          allowClear
        />
        <Select
          placeholder="Status"
          value={statusFilter}
          onChange={v => { setStatusFilter(v); setPagination(p => ({ ...p, current: 1 })); }}
          allowClear className="w-40"
        >
          {STATUS_OPTIONS.map(s => <Option key={s.value} value={s.value}>{s.label}</Option>)}
        </Select>
        <Button onClick={() => { setSearch(''); setStatusFilter(undefined); }}>Reset</Button>
        <Button icon={<ReloadOutlined />} onClick={() => { fetchSamples(); fetchStats(); }}>Refresh</Button>
        {canSticker && (
          <>
            <Button type="primary" ghost icon={<PrinterOutlined />} disabled={!selectedRowKeys.length}
              onClick={() => openStickers(Object.values(selectedSamples).map(productIdOf))}>
              Print Stickers{selectedRowKeys.length ? ` (${selectedRowKeys.length})` : ''}
            </Button>
            {selectedRowKeys.length > 0 && (
              <Button size="small" onClick={() => { setSelectedRowKeys([]); setSelectedSamples({}); }}>Clear selection</Button>
            )}
          </>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <Table
          dataSource={samples}
          columns={columns}
          rowKey="_id"
          loading={loading}
          size="small"
          scroll={{ x: 1300 }}
          rowSelection={canSticker ? {
            selectedRowKeys,
            preserveSelectedRowKeys: true,
            onChange: (keys, rows) => {
              setSelectedRowKeys(keys);
              setSelectedSamples(prev => {
                const next = {};
                for (const k of keys) next[k] = prev[k] || rows.find(r => r?._id === k);
                return next;
              });
            },
          } : undefined}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total: pagination.total,
            showSizeChanger: true,
            showTotal: (total) => `Total ${total} samples`,
            onChange: (page, pageSize) => setPagination(p => ({ ...p, current: page, pageSize })),
          }}
        />
      </div>

      {/* Issue Sample Modal */}
      <Modal
        title="Issue Sample"
        open={modalOpen}
        onCancel={() => { setModalOpen(false); resetIssueForm(); setProductsByCompany({}); }}
        onOk={handleIssue}
        okText="Issue"
        width={860}
        confirmLoading={loading}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="mt-4 max-h-[60vh] overflow-y-auto pr-2">
          <Form.Item name="companies" label="Company" rules={[{ required: true, message: 'Pick at least one company' }]}>
            <Select
              mode="multiple" allowClear showSearch optionFilterProp="label"
              placeholder="Pick one or more companies (BDM TILES, Parryware ...)"
              options={companies}
              onChange={onCompaniesChange}
            />
          </Form.Item>
          <Form.Item
            name="products"
            label={`Products${selectedProducts.length ? ` (${selectedProducts.length} selected)` : ''}`}
            rules={[{ required: true, message: 'Pick at least one product' }]}
            extra="One sample is issued for each selected product."
          >
            <Select
              mode="multiple" allowClear showSearch optionFilterProp="label" maxTagCount="responsive"
              placeholder={selectedCompanies.length ? 'Search by code or name, pick as many as needed' : 'Pick a company first'}
              disabled={!selectedCompanies.length}
              loading={loadingCompanies.length > 0}
              options={productOptions}
              notFoundContent={loadingCompanies.length ? 'Loading products...' : 'No products for this company'}
            />
          </Form.Item>
          {selectedProducts.length > 0 && (
            <Table
              className="mb-4"
              size="small"
              rowKey="id"
              pagination={false}
              scroll={{ y: 240 }}
              dataSource={selectedProducts.map(id => ({ id }))}
              columns={[
                {
                  title: 'Product', key: 'product',
                  render: (_, { id }) => {
                    const p = productById(id);
                    return p ? <span className="text-xs"><span className="font-mono">{p.productCode}</span> - {p.itemName}</span> : id;
                  },
                },
                {
                  title: 'Batch', key: 'batch', width: 230,
                  render: (_, { id }) => {
                    const rows = stockByProduct[id];
                    if (!rows) return <span className="text-xs text-gray-400">Loading...</span>;
                    if (!rows.length) return <span className="text-xs text-orange-500">No stock in this branch</span>;
                    return (
                      <Select
                        size="small" className="w-full"
                        value={lines[id]?.stockId}
                        onChange={stockId => updateLine(id, { stockId })}
                        options={rows.map(r => ({
                          value: r._id,
                          label: `${r.batch || 'No batch'} · ${r.warehouse?.name || '-'} · Avl ${r.availableQty ?? 0}`,
                        }))}
                      />
                    );
                  },
                },
                {
                  title: 'Available', key: 'available', width: 85,
                  render: (_, { id }) => stockRowOf(id)?.availableQty ?? '-',
                },
                {
                  title: 'Warehouse', key: 'warehouse', width: 130,
                  render: (_, { id }) => stockRowOf(id)?.warehouse?.name || '-',
                },
                {
                  title: 'Quantity', key: 'quantity', width: 100,
                  render: (_, { id }) => {
                    const available = stockRowOf(id)?.availableQty;
                    const qty = lines[id]?.quantity ?? 1;
                    return (
                      <Tooltip title={available !== undefined && qty > available ? `Only ${available} available` : ''}>
                        <InputNumber
                          size="small" min={1} className="w-full"
                          status={available !== undefined && qty > available ? 'warning' : undefined}
                          value={qty}
                          onChange={quantity => updateLine(id, { quantity: quantity || 1 })}
                        />
                      </Tooltip>
                    );
                  },
                },
              ]}
            />
          )}
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="issuedToType" label="Issued To Type" rules={[{ required: true, message: 'Select a type' }]}>
                <Select
                  showSearch optionFilterProp="label" placeholder="Select type"
                  options={issuedToTypes.map(t => ({ value: t, label: typeLabel(t) }))}
                  onChange={onIssuedToTypeChange}
                  popupRender={(menu) => (
                    <>
                      {menu}
                      <Divider style={{ margin: '8px 0' }} />
                      <Space style={{ padding: '0 8px 4px' }}>
                        <Input
                          size="small" placeholder="New type, e.g. Showroom"
                          value={newType}
                          onChange={e => setNewType(e.target.value)}
                          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') addIssuedToType(); }}
                        />
                        <Button size="small" type="link" icon={<PlusOutlined />} onClick={addIssuedToType}>Add</Button>
                      </Space>
                    </>
                  )}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="issuedTo" label="Issued To" rules={[{ required: true, message: 'Required' }]}>
                <AutoComplete
                  placeholder={selectedIssuedToType ? `Search ${typeLabel(selectedIssuedToType).toLowerCase()} or type a new name` : 'Select a type first'}
                  disabled={!selectedIssuedToType}
                  onSearch={onRecipientSearch}
                  onFocus={() => { if (!recipientOptions.length) loadRecipients(selectedIssuedToType); }}
                  onChange={onRecipientTyped}
                  onSelect={(_, option) => onRecipientSelect(option.key)}
                  notFoundContent={recipientLoading ? 'Searching...' : null}
                  options={recipientOptions.map(r => ({
                    key: r.key,
                    value: r.name,
                    label: (
                      <div className="flex justify-between gap-2">
                        <span>{r.name}</span>
                        <span className="text-xs text-gray-400">{r.contact}</span>
                      </div>
                    ),
                  }))}
                />
              </Form.Item>
              <Form.Item name="dealer" hidden><Input /></Form.Item>
              <Form.Item name="customer" hidden><Input /></Form.Item>
            </Col>
          </Row>
          {recipientDetails && (
            <Descriptions
              size="small" bordered column={3} className="mb-4"
              items={Object.entries(recipientDetails)
                .filter(([, v]) => v)
                .map(([label, v]) => ({ key: label, label, children: v }))}
            />
          )}
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="issuedToContact" label="Contact Number">
                <Input />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="expectedReturnDate" label="Expected Return Date">
                <DatePicker className="w-full" format="DD/MM/YYYY" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="depositAmount" label="Deposit Amount (₹)">
                <InputNumber min={0} className="w-full" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="depositCollected" valuePropName="checked" label=" ">
                <Checkbox>Deposit Collected</Checkbox>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="remarks" label="Remarks">
            <TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Return Modal */}
      <Modal
        title="Mark Sample Returned"
        open={returnModalOpen}
        onCancel={() => { setReturnModalOpen(false); setReturningId(null); setReturnCondition('good'); setReturnNotes(''); }}
        onOk={handleReturn}
        okText="Confirm Return"
        width={580}
        destroyOnHidden
      >
        <div className="py-2 space-y-4">
          <div>
            <label className="text-sm text-gray-600 block mb-1">Condition</label>
            <Select value={returnCondition} onChange={setReturnCondition} className="w-full">
              <Option value="good">Good</Option>
              <Option value="damaged">Damaged</Option>
            </Select>
          </div>
          {returnCondition === 'damaged' && (
            <div>
              <label className="text-sm text-gray-600 block mb-1">Damage Notes</label>
              <TextArea rows={3} value={returnNotes} onChange={e => setReturnNotes(e.target.value)} placeholder="Describe the damage..." />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default SampleManagement;
