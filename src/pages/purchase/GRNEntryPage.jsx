import { useState, useEffect, useCallback, useRef } from 'react';
import { Table, Button, Input, Select, Tag, Space, message, Tooltip, Row, Col, Card, Statistic, InputNumber, Divider, Popconfirm } from 'antd';
import { PlusOutlined, SearchOutlined, EyeOutlined, CheckCircleOutlined, ReloadOutlined, AuditOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import purchaseService from '../../services/purchaseService.js';
import masterService from '../../services/masterService.js';
import { createIdempotencyKey } from '../../config/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import LotAutoComplete from '../../components/LotAutoComplete.jsx';

const STATUS_COLORS = {
  draft: 'default', verified: 'orange', approved: 'green', posted: 'blue',
};

const GRNEntryPage = () => {
  const { hasPermission } = useAuth();
  const canPostGRN = hasPermission('grn.approve');
  const [grns, setGRNs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: undefined });
  const [stats, setStats] = useState({});
  const [showCreateGRN, setShowCreateGRN] = useState(false);
  const [editGRN, setEditGRN] = useState(null);
  const [viewGRN, setViewGRN] = useState(null);

  const fetchStats = () => {
    // Derive stats from list or a separate endpoint if available
    purchaseService.getGRNs({ limit: 1 }).then(r => {
      if (r.success) {
        setStats({
          total: r.pagination?.totalItems || 0,
          pending: r.stats?.pending || 0,
          approved: r.stats?.approved || 0,
        });
      }
    }).catch(() => {});
  };

  useEffect(() => { fetchStats(); }, []);

  const fetchGRNs = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page: pagination.current, limit: pagination.pageSize, search, ...Object.fromEntries(Object.entries(filters).filter(([_, v]) => v)) };
      const res = await purchaseService.getGRNs(params);
      if (res.success) {
        setGRNs(res.data);
        setPagination(p => ({ ...p, total: res.pagination?.totalItems || 0 }));
        if (res.stats) setStats(res.stats);
      }
    } catch (err) { message.error(err.message); }
    finally { setLoading(false); }
  }, [pagination.current, pagination.pageSize, search, filters]);

  useEffect(() => { fetchGRNs(); }, [fetchGRNs]);

  const openView = async record => {
    try {
      const res = await purchaseService.getGRN(record._id);
      if (res.success) setViewGRN(res.data);
    } catch (err) { message.error(err.message); }
  };

  const handleVerify = async (id) => {
    try {
      const res = await purchaseService.verifyGRN(id);
      if (res.success) { message.success('GRN verified and ready for posting'); fetchGRNs(); fetchStats(); }
    } catch (err) { message.error(err.message); }
  };

  const openEditGRN = async (row) => {
    try {
      const res = await purchaseService.getGRN(row._id);
      setEditGRN(res.data || row);
      setShowCreateGRN(true);
    } catch (err) { message.error(err.message || 'Unable to open GRN for editing'); }
  };

  const handleDeleteGRN = async (id) => {
    try {
      const res = await purchaseService.deleteGRN(id);
      if (res.success) { message.success('Draft GRN deleted'); fetchGRNs(); fetchStats(); }
    } catch (err) { message.error(err.message || 'Failed to delete GRN'); }
  };

  const handleApprove = async (id) => {
    try {
      const res = await purchaseService.approveGRN(id);
      if (res.success) { message.success('GRN posted and stock updated'); fetchGRNs(); fetchStats(); }
    } catch (err) { message.error(err.message); }
  };

  const columns = [
    { title: 'GRN #', dataIndex: 'grnNumber', width: 120, render: v => <span className="text-xs font-mono text-blue-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'grnDate', width: 100, render: v => <span className="text-xs">{v ? new Date(v).toLocaleDateString('en-IN') : '-'}</span> },
    { title: 'Supplier', key: 'supplier', width: 180, render: (_, r) => (
      <div><div className="text-sm font-medium truncate max-w-[170px]">{r.supplierName || r.supplier?.companyName || '-'}</div></div>
    )},
    { title: 'PO #', dataIndex: 'poNumber', width: 110, render: (v, r) => <span className="text-xs font-mono">{v || r.purchaseOrder?.poNumber || '-'}</span> },
    { title: 'Invoice No', dataIndex: 'supplierInvoiceNo', width: 120, render: v => <span className="text-xs">{v || '-'}</span> },
    { title: 'Vehicle', dataIndex: 'vehicleNo', width: 100, render: v => <span className="text-xs">{v || '-'}</span> },
    { title: 'Status', dataIndex: 'status', width: 100, render: s => <Tag color={STATUS_COLORS[s]}>{s}</Tag> },
    { title: 'Actions', width: 170, render: (_, r) => (
      <Space size="small">
        <Tooltip title="View"><Button type="text" size="small" icon={<EyeOutlined />} className="text-blue-600" onClick={() => openView(r)} /></Tooltip>
        {r.status === 'draft' && (
          <>
            <Tooltip title="Edit"><Button type="text" size="small" icon={<EditOutlined />} className="text-slate-600" onClick={() => openEditGRN(r)} /></Tooltip>
            <Popconfirm title="Verify this GRN? Values become ready for posting approval." onConfirm={() => handleVerify(r._id)} okText="Verify" cancelText="Cancel">
              <Tooltip title="Verify"><Button type="text" size="small" icon={<CheckCircleOutlined />} className="text-orange-600" /></Tooltip>
            </Popconfirm>
            <Popconfirm title="Delete this draft GRN?" onConfirm={() => handleDeleteGRN(r._id)} okText="Delete" okButtonProps={{ danger: true }} cancelText="Cancel">
              <Tooltip title="Delete"><Button type="text" size="small" danger icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          </>
        )}
        {r.status === 'verified' && canPostGRN && (
          <Popconfirm title="Post GRN and update stock?" onConfirm={() => handleApprove(r._id)} okText="Post" cancelText="Cancel">
            <Tooltip title="Post"><Button type="text" size="small" icon={<CheckCircleOutlined />} className="text-green-600" /></Tooltip>
          </Popconfirm>
        )}
      </Space>
    )},
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-5">
        <div><h1 className="text-2xl font-bold text-gray-800">Goods Receipt Note (GRN)</h1><p className="text-sm text-gray-500 mt-0.5">Record incoming goods against purchase orders</p></div>
        <Button type="primary" icon={<PlusOutlined />} size="large" onClick={() => { setEditGRN(null); setShowCreateGRN(true); }}>New GRN</Button>
      </div>

      {/* Stats */}
      <Row gutter={16} className="mb-4">
        <Col span={6}><Card size="small"><Statistic title="Total GRNs" value={stats.total || 0} prefix={<AuditOutlined />} /></Card></Col>
        <Col span={6}><Card size="small"><Statistic title="Draft" value={stats.draft || 0} valueStyle={{ color: '#666' }} /></Card></Col>
        <Col span={6}><Card size="small"><Statistic title="Verified" value={stats.verified || 0} valueStyle={{ color: '#fa8c16' }} /></Card></Col>
        <Col span={6}><Card size="small"><Statistic title="Approved" value={stats.approved || 0} valueStyle={{ color: '#52c41a' }} /></Card></Col>
      </Row>

      {/* Filters */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4">
        <div className="flex flex-wrap gap-3">
          <Input placeholder="Search GRN #, supplier, invoice..." prefix={<SearchOutlined className="text-gray-400" />}
            value={search} onChange={e => { setSearch(e.target.value); setPagination(p => ({ ...p, current: 1 })); }} className="w-64" allowClear />
          <Select placeholder="Status" options={[{ value: 'draft', label: 'Draft' }, { value: 'verified', label: 'Verified' }, { value: 'approved', label: 'Approved' }, { value: 'posted', label: 'Posted' }]}
            value={filters.status} onChange={v => setFilters(f => ({ ...f, status: v }))} allowClear className="w-36" />
          <Button onClick={() => { setSearch(''); setFilters({ status: undefined }); }}>Reset</Button>
        <Button icon={<ReloadOutlined />} onClick={() => { fetchGRNs(); fetchStats(); }}>Refresh</Button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border border-gray-200">
        <Table columns={columns} dataSource={grns} rowKey="_id" loading={loading} size="middle" scroll={{ x: 950 }}
          pagination={{ ...pagination, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t} GRNs` }}
          onChange={pag => setPagination(p => ({ ...p, current: pag.current, pageSize: pag.pageSize }))} />
      </div>

      {/* Create GRN Overlay */}
      {showCreateGRN && (
        <CreateGRN
          editGRN={editGRN}
          onClose={() => { setShowCreateGRN(false); setEditGRN(null); }}
          onSuccess={() => { fetchGRNs(); fetchStats(); }}
        />
      )}

      {/* View GRN Detail Modal */}
      {viewGRN && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setViewGRN(null)}>
          <div className="fixed inset-0 bg-black/40" />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b px-6 py-4 flex justify-between items-center z-10">
              <div>
                <h2 className="text-xl font-bold text-gray-800">GRN Details</h2>
                <p className="text-sm text-gray-500 mt-0.5">{viewGRN.grnNumber}</p>
              </div>
              <div className="flex items-center gap-3">
                <Tag color={STATUS_COLORS[viewGRN.status]} className="text-sm px-3 py-0.5">{viewGRN.status}</Tag>
                <span className="cursor-pointer text-gray-400 hover:text-gray-700 text-xl" onClick={() => setViewGRN(null)}>✕</span>
              </div>
            </div>
            <div className="p-6 space-y-5">
              {/* Supplier & PO Info */}
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><span className="text-gray-500">Supplier:</span> <span className="font-medium">{viewGRN.supplierName || viewGRN.supplier?.companyName || '-'}</span></div>
                  <div><span className="text-gray-500">PO Number:</span> <span className="font-medium font-mono">{viewGRN.poNumber || viewGRN.purchaseOrder?.poNumber || '-'}</span></div>
                  <div><span className="text-gray-500">GRN Date:</span> <span className="font-medium">{viewGRN.grnDate ? new Date(viewGRN.grnDate).toLocaleDateString('en-IN') : '-'}</span></div>
                  <div><span className="text-gray-500">Invoice No:</span> <span className="font-medium">{viewGRN.supplierInvoiceNo || '-'}</span></div>
                  <div><span className="text-gray-500">Invoice Date:</span> <span className="font-medium">{viewGRN.supplierInvoiceDate ? new Date(viewGRN.supplierInvoiceDate).toLocaleDateString('en-IN') : '-'}</span></div>
                  <div><span className="text-gray-500">Vehicle No:</span> <span className="font-medium">{viewGRN.vehicleNo || '-'}</span></div>
                  <div><span className="text-gray-500">Driver Name:</span> <span className="font-medium">{viewGRN.driverName || '-'}</span></div>
                  <div><span className="text-gray-500">Driver Mobile:</span> <span className="font-medium">{viewGRN.driverMobile || '-'}</span></div>
                </div>
              </div>
              {/* Items */}
              <div>
                <h3 className="text-sm font-semibold text-gray-600 mb-2">Received Items ({viewGRN.items?.length || 0})</h3>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100"><tr>
                      <th className="px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Image</th>
                      <th className="px-3 py-2 text-left">Product</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Received</th>
                      <th className="px-3 py-2 text-right">Accepted</th>
                      <th className="px-3 py-2 text-right">Rejected</th>
                    </tr></thead>
                    <tbody>
                      {viewGRN.items?.map((item, idx) => (
                        <tr key={idx} className="border-t">
                          <td className="px-3 py-2">{idx + 1}</td>
                          <td className="px-3 py-2"><ProductImage src={item.productImage || item.product?.images?.[0] || item.images?.[0]} size="md" /></td>
                          <td className="px-3 py-2"><div className="font-medium">{item.productName || item.product?.itemName}</div><div className="text-gray-400">{item.productCode || item.product?.productCode}</div></td>
                          <td className="px-3 py-2 text-right">{item.orderedQty || item.quantity || 0}</td>
                          <td className="px-3 py-2 text-right font-medium">{item.receivedQty || 0}</td>
                          <td className="px-3 py-2 text-right text-green-600">{item.acceptedQty || item.receivedQty || 0}</td>
                          <td className="px-3 py-2 text-right text-red-600">{item.rejectedQty || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {/* QC Remarks */}
              {(viewGRN.qcRemarks || viewGRN.remarks) && (
                <div className="bg-yellow-50 rounded-lg p-3"><span className="text-xs font-semibold text-gray-600">QC / Remarks:</span><p className="text-sm mt-1">{viewGRN.qcRemarks || viewGRN.remarks}</p></div>
              )}
              {/* Meta */}
              <div className="text-xs text-gray-400 flex gap-4">
                <span>Created: {viewGRN.createdAt ? new Date(viewGRN.createdAt).toLocaleDateString('en-IN') : '-'}</span>
                <span>By: {viewGRN.receivedBy?.name || viewGRN.createdBy?.name || '-'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ===================== CREATE GRN (Full-page overlay) =====================
const CreateGRN = ({ onClose, onSuccess, editGRN = null }) => {
  const isEdit = Boolean(editGRN?._id);
  const grnSubmissionKey = useRef(createIdempotencyKey());
  const [availablePOs, setAvailablePOs] = useState([]);
  const [selectedPO, setSelectedPO] = useState(null);
  const [items, setItems] = useState([]);
  const [warehouses, setWarehouses] = useState([]);

  const [formData, setFormData] = useState({
    grnDate: editGRN?.grnDate ? new Date(editGRN.grnDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
    supplierInvoiceNo: editGRN?.supplierInvoiceNo || '',
    vehicleNo: editGRN?.vehicleNo || '',
    remarks: editGRN?.qcRemarks || editGRN?.remarks || '',
  });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    purchaseService.getAvailablePOs().then(r => {
      if (r.success) setAvailablePOs(r.data);
    }).catch(() => {});
    masterService.getWarehouses({ limit: 50 }).then(r => {
      if (r.success) setWarehouses(r.data);
    }).catch(() => {});
  }, []);

  // When editing a draft, pre-fill the item grid from the saved GRN and lock the PO.
  useEffect(() => {
    if (!isEdit) return;
    setSelectedPO({ _id: editGRN.purchaseOrder?._id || editGRN.purchaseOrder, poNumber: editGRN.poNumber, supplier: editGRN.supplier });
    setItems((editGRN.items || []).map((item, idx) => {
      const received = Number(item.receivedQty || 0);
      const damaged = Number(item.damagedQty || 0);
      const ordered = Number(item.orderedQty ?? item.receivedQty ?? 0);
      return {
        key: idx,
        purchaseOrderItem: item.purchaseOrderItem,
        product: item.product?._id || item.product,
        productCode: item.productCode,
        productName: item.productName || item.product?.itemName,
        productImage: item.productImage || item.product?.images?.[0] || '',
        unit: item.unit || 'Box',
        orderedQty: ordered,
        receivedQty: received,
        acceptedQty: Number(item.acceptedQty ?? Math.max(0, received - damaged)),
        shortQty: Math.max(0, ordered - received),
        damagedQty: damaged,
        shade: item.shade || '',
        batch: item.batch || '',
        warehouse: item.warehouse?._id || item.warehouse || '',
        rack: item.rack || item.zone || '',
      };
    }));
  }, [isEdit, editGRN]);

  const handleSelectPO = (poId) => {
    const po = availablePOs.find(p => p._id === poId);
    if (!po) return;
    setSelectedPO(po);
    // Build items from PO items
    setItems((po.items || []).map((item, idx) => ({
      key: idx,
      purchaseOrderItem: item._id,
      product: item.product,
      productCode: item.productCode,
      productName: item.productName || item.product?.itemName,
      productImage: item.productImage || item.product?.images?.[0] || item.images?.[0] || '',
      unit: item.unit || 'Box',
      orderedQty: item.quantity || 0,
      receivedQty: item.quantity || 0,
      acceptedQty: item.quantity || 0,
      shortQty: 0,
      damagedQty: 0,
      shade: item.shade || '',
      batch: item.batch || '',
      warehouse: warehouses[0]?._id || '',
      rack: '',
    })));
  };

  const updateItem = (key, field, value) => {
    setItems(prev => prev.map(i => {
      if (i.key !== key) return i;
      const updated = { ...i, [field]: value };
      // Auto-calculate
      if (field === 'receivedQty' || field === 'damagedQty') {
        const received = field === 'receivedQty' ? value : updated.receivedQty;
        const damaged = field === 'damagedQty' ? value : updated.damagedQty;
        updated.acceptedQty = Math.max(0, received - damaged);
        updated.shortQty = Math.max(0, updated.orderedQty - received);
      }
      return updated;
    }));
  };

  const handleSubmit = async () => {
    if (!selectedPO) { message.error('Select a Purchase Order first'); return; }
    if (!formData.supplierInvoiceNo) { message.error('Enter supplier invoice number'); return; }
    setLoading(true);
    try {
      const payload = {
        purchaseOrder: selectedPO._id,
        supplier: selectedPO.supplier?._id || selectedPO.supplier,
        grnDate: formData.grnDate,
        supplierInvoiceNo: formData.supplierInvoiceNo,
        vehicleNo: formData.vehicleNo,
        remarks: formData.remarks,
        items: items.map(i => ({
          purchaseOrderItem: i.purchaseOrderItem,
          product: i.product, productCode: i.productCode, productName: i.productName,
          unit: i.unit, orderedQty: i.orderedQty, receivedQty: i.receivedQty,
          acceptedQty: i.acceptedQty, shortQty: i.shortQty, damagedQty: i.damagedQty,
          shade: i.shade, batch: i.batch, warehouse: i.warehouse, rack: i.rack,
        })),
      };
      const res = isEdit
        ? await purchaseService.updateGRN(editGRN._id, payload)
        : await purchaseService.createGRN(payload, grnSubmissionKey.current);
      if (res.success) {
        grnSubmissionKey.current = createIdempotencyKey();
        message.success(`GRN ${res.data.grnNumber || ''} ${isEdit ? 'updated' : 'created'}!`);
        onSuccess?.();
        onClose();
      }
    } catch (err) { message.error(err.message || `Failed to ${isEdit ? 'update' : 'create'} GRN`); }
    finally { setLoading(false); }
  };

  const handleCancelCreateGRN = () => {
    grnSubmissionKey.current = createIdempotencyKey();
    onClose();
  };

  const columns = [
    { title: '#', width: 35, render: (_, __, i) => <span className="text-xs text-gray-400">{i + 1}</span> },
    { title: 'Product', width: 200, render: (_, r) => (
      <div className="flex items-center gap-2"><ProductImage src={r.productImage || r.product?.images?.[0] || r.images?.[0]} size="sm" /><div><div className="text-xs font-medium truncate max-w-[160px]">{r.productName}</div>
        <div className="text-[10px] text-gray-400">{r.productCode}</div></div></div>
    )},
    { title: 'Ordered', width: 70, render: (_, r) => <span className="text-xs font-medium bg-gray-100 px-2 py-0.5 rounded">{r.orderedQty}</span> },
    { title: 'Received', width: 75, render: (_, r) => <InputNumber size="small" min={0} value={r.receivedQty} onChange={v => updateItem(r.key, 'receivedQty', v)} className="w-full" /> },
    { title: 'Accepted', width: 75, render: (_, r) => <span className="text-xs font-semibold text-green-600">{r.acceptedQty}</span> },
    { title: 'Short', width: 65, render: (_, r) => <span className="text-xs text-orange-500">{r.shortQty}</span> },
    { title: 'Damaged', width: 75, render: (_, r) => <InputNumber size="small" min={0} value={r.damagedQty} onChange={v => updateItem(r.key, 'damagedQty', v)} className="w-full" /> },
    { title: 'Shade', width: 100, render: (_, r) => (
      <LotAutoComplete productId={r.product} field="shade" value={r.shade}
        onChange={v => updateItem(r.key, 'shade', v)}
        onPickLot={lot => { updateItem(r.key, 'shade', lot.shade); updateItem(r.key, 'batch', lot.batch || ''); }} />
    ) },
    { title: 'Batch', width: 100, render: (_, r) => (
      <LotAutoComplete productId={r.product} field="batch" value={r.batch}
        onChange={v => updateItem(r.key, 'batch', v)}
        onPickLot={lot => { updateItem(r.key, 'batch', lot.batch || ''); if (!r.shade) updateItem(r.key, 'shade', lot.shade); }} />
    ) },
    { title: 'Warehouse', width: 120, render: (_, r) => (
      <Select size="small" value={r.warehouse} onChange={v => updateItem(r.key, 'warehouse', v)} className="w-full"
        options={warehouses.map(w => ({ value: w._id, label: w.name }))} placeholder="Select" allowClear />
    )},
    { title: 'Rack', width: 70, render: (_, r) => <Input size="small" value={r.rack} onChange={e => updateItem(r.key, 'rack', e.target.value)} placeholder="—" /> },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40" onClick={handleCancelCreateGRN} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="shrink-0 border-b px-6 py-3 flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-800">{isEdit ? `Edit GRN ${editGRN.grnNumber || ''}` : 'New Goods Receipt Note'}</h2>
            <div className="flex gap-2">
              <Button type="primary" onClick={handleSubmit} loading={loading}>{isEdit ? 'Save Changes' : 'Save GRN'}</Button>
              <span className="cursor-pointer text-gray-400 hover:text-gray-700 text-xl px-1 ml-2" onClick={handleCancelCreateGRN}>✕</span>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* PO Selection */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-semibold text-gray-700 block mb-1.5">Select Purchase Order *</label>
                <Select
                  placeholder="Select an approved PO"
                  className="w-full"
                  size="large"
                  showSearch
                  disabled={isEdit}
                  value={isEdit ? (editGRN.poNumber || selectedPO?._id) : undefined}
                  filterOption={(input, option) => (option?.label ?? '').toLowerCase().includes(input.toLowerCase())}
                  options={isEdit
                    ? [{ value: editGRN.poNumber || selectedPO?._id, label: editGRN.poNumber || 'Linked purchase order' }]
                    : availablePOs.map(po => ({
                      value: po._id,
                      label: `${po.poNumber} - ${po.supplierName || po.supplier?.businessName || 'Supplier'} (₹${(po.grandTotal || 0).toLocaleString()})`,
                    }))}
                  onChange={handleSelectPO}
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 block mb-1.5">Supplier</label>
                <Input size="large" disabled value={selectedPO ? (selectedPO.supplierName || selectedPO.supplier?.businessName || '') : ''} className="bg-gray-50" />
              </div>
            </div>

            {/* GRN Details */}
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-gray-500 block mb-1">GRN Date</label>
                <Input type="date" value={formData.grnDate} onChange={e => setFormData(p => ({ ...p, grnDate: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Supplier Invoice No *</label>
                <Input value={formData.supplierInvoiceNo} onChange={e => setFormData(p => ({ ...p, supplierInvoiceNo: e.target.value }))} placeholder="INV-001" />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Vehicle No</label>
                <Input value={formData.vehicleNo} onChange={e => setFormData(p => ({ ...p, vehicleNo: e.target.value }))} placeholder="MH-12-AB-1234" />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">Remarks</label>
                <Input value={formData.remarks} onChange={e => setFormData(p => ({ ...p, remarks: e.target.value }))} placeholder="Optional notes" />
              </div>
            </div>

            <Divider className="my-3" />

            {/* Items Table */}
            {items.length > 0 ? (
              <div>
                <label className="text-sm font-semibold text-gray-700 block mb-2">Items Received</label>
                <div className="border rounded-lg overflow-hidden">
                  <Table columns={columns} dataSource={items} rowKey="key" size="small" pagination={false} scroll={{ x: 1100 }} />
                </div>
              </div>
            ) : (
              <div className="text-center py-10 text-gray-400 border-2 border-dashed rounded-lg">
                <AuditOutlined className="mx-auto mb-2 opacity-40 text-4xl" />
                <p>Select a Purchase Order above to load items</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default GRNEntryPage;
