import { useState, useEffect, useCallback } from 'react';
import {
  Table, Button, Input, InputNumber, Select, Tag, Space, message,
  Row, Col, Card, Statistic, Modal, Divider, Tabs, Badge
} from 'antd';
import { PlusOutlined, SearchOutlined, EyeOutlined, ReloadOutlined, WarningOutlined, SendOutlined } from '@ant-design/icons';
import crmService from '../../services/crmService.js';
import ModuleRecycleBin from '../../components/ModuleRecycleBin.jsx';

const CATEGORY_COLORS = {
  damaged_goods: 'red', wrong_product: 'orange', quality_issue: 'volcano',
  shade_mismatch: 'magenta', size_issue: 'purple', short_delivery: 'gold',
  billing_error: 'blue', delivery_delay: 'purple', packing_issue: 'cyan', other: 'default',
};
const PRIORITY_COLORS = { low: 'default', medium: 'blue', high: 'orange', critical: 'red' };
const STATUS_COLORS = {
  open: 'red', acknowledged: 'orange', warehouse_pending: 'gold',
  warehouse_verified: 'lime', finance_review: 'geekblue', in_progress: 'blue',
  refund_pending: 'cyan', replacement_pending: 'purple', return_reversed: 'volcano',
  resolved: 'green', closed: 'default', rejected: 'volcano',
};

const CATEGORY_OPTIONS = Object.keys(CATEGORY_COLORS).map(k => ({ value: k, label: k.replace(/_/g, ' ') }));
const PRIORITY_OPTIONS = Object.keys(PRIORITY_COLORS).map(k => ({ value: k, label: k }));
const STATUS_OPTIONS = Object.keys(STATUS_COLORS).map(k => ({ value: k, label: k.replace(/_/g, ' ') }));

const EMPTY_FORM = {
  customer: '', customerPhone: '', customerName: '', orderNumber: '', category: '', description: '',
  priority: 'medium', assignedTo: '',
};
const EMPTY_PICK = { type: '', id: '', salesOrder: null, invoice: null, lines: {} };
const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
// Customer (retail / walk-in) first; dealer name only for older dealer complaints.
const partyName = (r) => r?.customerName || r?.dealerName || r?.dealer?.businessName || '—';

const ComplaintDashboard = () => {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState({});
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(undefined);
  const [priorityFilter, setPriorityFilter] = useState(undefined);
  const [activeTab, setActiveTab] = useState('all');

  const [showCreate, setShowCreate] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [customerLookup, setCustomerLookup] = useState('');
  const [sources, setSources] = useState(null);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [pick, setPick] = useState(EMPTY_PICK);

  const [viewComplaint, setViewComplaint] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [commandLoading, setCommandLoading] = useState(false);

  useEffect(() => {
    crmService.getComplaintStats().then(r => { if (r.success) setStats(r.data); }).catch(() => {});
  }, []);

  // Full 10-digit mobile typed: load the customer's details and everything they bought.
  const onCustomerPhone = async (value) => {
    const phone = value.replace(/\D/g, '').slice(0, 10);
    setForm(f => ({ ...f, customerPhone: phone, customer: '' }));
    setCustomerLookup('');
    setSources(null);
    setPick(EMPTY_PICK);
    if (phone.length !== 10) return;
    setSourcesLoading(true);
    try {
      const res = await crmService.getComplaintSourcesForCustomer(phone);
      const data = res.data || {};
      setSources(data);
      const p = data.profile || {};
      setForm(f => (f.customerPhone === phone ? { ...f, customer: p.customer || '', customerName: p.name || f.customerName } : f));
      setCustomerLookup(p.source === 'customer' ? 'Registered customer' : p.source === 'lead' ? 'Found in Leads' : 'Found from quotation');
    } catch (err) {
      setCustomerLookup(err?.status === 404 ? 'Is number par koi purchase nahi mila. Naam daal ke complaint register karein.' : '');
    } finally { setSourcesLoading(false); }
  };

  // Which invoice / order the complaint is about, and the affected invoice lines (id -> qty).
  const pickInvoice = (invoice) => setPick({ type: 'invoice', id: invoice._id, salesOrder: invoice.salesOrder || null, invoice, lines: {} });
  const pickOrder = (order) => setPick({ type: 'order', id: order._id, salesOrder: order._id, invoice: null, lines: {} });
  const toggleLine = (item, checked) => setPick(p => {
    const lines = { ...p.lines };
    if (checked) lines[item._id] = item.remainingReturnQty; else delete lines[item._id];
    return { ...p, lines };
  });
  const setLineQty = (item, qty) => setPick(p => ({ ...p, lines: { ...p.lines, [item._id]: qty } }));

  const fetchComplaints = useCallback(async (tabStatus) => {
    setLoading(true);
    try {
      const params = {
        page: pagination.current, limit: pagination.pageSize, search,
        status: tabStatus || statusFilter,
        priority: priorityFilter,
      };
      const res = await crmService.getComplaints(params);
      if (res.success) {
        setComplaints(res.data || []);
        setPagination(p => ({ ...p, total: res.pagination?.totalItems || 0 }));
      }
    } catch (err) { message.error(err.message); }
    finally { setLoading(false); }
  }, [pagination.current, pagination.pageSize, search, statusFilter, priorityFilter]);

  useEffect(() => {
    const tabStatus = activeTab === 'open' ? 'open' : activeTab === 'critical' ? undefined : undefined;
    const tabPriority = activeTab === 'critical' ? 'critical' : undefined;
    fetchComplaints(tabStatus);
  }, [fetchComplaints, activeTab]);

  const handleCreate = async () => {
    if (form.customerPhone.length !== 10) { message.error('Enter the customer 10-digit mobile number'); return; }
    if (!form.customerName.trim()) { message.error('Enter customer name'); return; }
    if (!form.description) { message.error('Enter complaint description'); return; }
    if (!form.category) { message.error('Select category'); return; }
    setCreateLoading(true);
    try {
      const { customer, orderNumber, ...rest } = form;
      const lines = Object.entries(pick.lines).filter(([, q]) => Number(q) > 0);
      const linkToInvoice = pick.type === 'invoice' && pick.invoice?.returnable;
      const payload = {
        ...rest,
        customerName: form.customerName.trim(),
        ...(customer ? { customer } : {}),
        ...(pick.salesOrder ? { salesOrder: pick.salesOrder } : {}),
        ...(linkToInvoice ? { invoice: pick.id } : {}),
        ...(linkToInvoice && lines.length ? { products: lines.map(([invoiceItem, quantity]) => ({ invoiceItem, quantity: Number(quantity) })) } : {}),
      };
      const res = await crmService.createComplaint(payload);
      if (res.success) {
        message.success('Complaint registered');
        setShowCreate(false);
        setForm(EMPTY_FORM);
        setCustomerLookup('');
        setSources(null);
        setPick(EMPTY_PICK);
        fetchComplaints();
        crmService.getComplaintStats().then(r => { if (r.success) setStats(r.data); }).catch(() => {});
      }
    } catch (err) { message.error(err.message); }
    finally { setCreateLoading(false); }
  };

  const openView = async (id) => {
    setViewLoading(true);
    setViewComplaint({ _id: id });
    try {
      const res = await crmService.getComplaint(id);
      if (res.success) setViewComplaint(res.data);
    } catch (err) { message.error(err.message); }
    finally { setViewLoading(false); }
  };

  const sendToWarehouse = async (complaint) => {
    setCommandLoading(true);
    try {
      const response = await crmService.sendComplaintToWarehouse(complaint._id);
      if (response.success) {
        message.success(response.message || 'Complaint sent to warehouse.');
        await fetchComplaints();
        if (viewComplaint?._id === complaint._id) await openView(complaint._id);
      }
    } catch (error) { message.error(error.message || 'Unable to send complaint to warehouse.'); }
    finally { setCommandLoading(false); }
  };

  const columns = [
    { title: 'Complaint #', dataIndex: 'complaintNumber', width: 130,
      render: v => <span className="font-mono text-xs text-red-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'createdAt', width: 100,
      render: v => <span className="text-xs">{v ? new Date(v).toLocaleDateString('en-IN') : '—'}</span> },
    { title: 'Customer', key: 'customer', width: 170,
      render: (_, r) => (
        <div className="min-w-0">
          <div className="text-sm font-medium truncate max-w-[160px]">{partyName(r)}</div>
          {r.customerPhone && <div className="text-[11px] text-gray-400">{r.customerPhone}</div>}
        </div>
      ) },
    { title: 'Order #', dataIndex: 'orderNumber', width: 110,
      render: v => <span className="text-xs font-mono text-blue-500">{v || '—'}</span> },
    { title: 'Category', dataIndex: 'category', width: 130,
      render: v => <Tag color={CATEGORY_COLORS[v] || 'default'}>{v?.replace(/_/g, ' ')}</Tag> },
    { title: 'Priority', dataIndex: 'priority', width: 90,
      render: v => <Tag color={PRIORITY_COLORS[v] || 'default'}>{v}</Tag> },
    { title: 'Status', dataIndex: 'status', width: 110,
      render: s => <Tag color={STATUS_COLORS[s] || 'default'}>{s?.replace(/_/g, ' ')}</Tag> },
    { title: 'Assigned', dataIndex: 'assignedToName', width: 110,
      render: v => <span className="text-xs">{v || '—'}</span> },
    { title: 'Actions', width: 160,
      render: (_, r) => (
        <Space size="small">
          <Button type="text" size="small" icon={<EyeOutlined />} className="text-blue-500"
            onClick={() => openView(r._id)} />
          {['open', 'acknowledged', 'in_progress'].includes(r.status) && (
            <Button size="small" icon={<SendOutlined />} loading={commandLoading}
              disabled={!r.invoice || !(r.products || []).every(item => item.invoiceItem)}
              onClick={() => sendToWarehouse(r)}>Warehouse</Button>
          )}
        </Space>
      )},
  ];

  const ComplaintTable = ({ filterStatus, filterPriority }) => {
    const filtered = complaints.filter(c =>
      (!filterStatus || c.status === filterStatus) &&
      (!filterPriority || c.priority === filterPriority)
    );
    return (
      <Table columns={columns} dataSource={filterStatus || filterPriority ? filtered : complaints}
        rowKey="_id" loading={loading} size="middle" scroll={{ x: 1100 }}
        pagination={{ ...pagination, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}` }}
        onChange={pag => setPagination(p => ({ ...p, current: pag.current, pageSize: pag.pageSize }))} />
    );
  };

  const tabItems = [
    { key: 'all', label: 'All Complaints', children: <ComplaintTable /> },
    { key: 'open', label: <span>Open <Badge count={stats.open || 0} size="small" /></span>,
      children: <ComplaintTable filterStatus="open" /> },
    { key: 'critical', label: <span>Critical <Badge count={stats.critical || 0} size="small" color="red" /></span>,
      children: <ComplaintTable filterPriority="critical" /> },
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <WarningOutlined className="text-orange-600 text-xl" /> Complaint Management
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">Track and resolve customer complaints</p>
        </div>
        <Space>
          <ModuleRecycleBin module="complaint" title="Deleted Complaints" onRestore={fetchComplaints} />
          <Button type="primary" icon={<PlusOutlined />} size="large" onClick={() => setShowCreate(true)}>
            New Complaint
          </Button>
        </Space>
      </div>

      <Row gutter={[12, 12]} className="mb-4">
        {[
          ['Total', stats.total, '#1890ff'], ['Open', stats.open, '#f5222d'],
          ['In Progress', stats.inProgress, '#1890ff'], ['Resolved', stats.resolved, '#52c41a'],
          ['Closed', stats.closed, '#8c8c8c'], ['Critical', stats.critical, '#a8071a'],
        ].map(([label, val, color]) => (
          <Col key={label} span={4}>
            <Card size="small"><Statistic title={label} value={val || 0} valueStyle={{ color, fontSize: 18 }} /></Card>
          </Col>
        ))}
      </Row>

      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4">
        <div className="flex gap-3 flex-wrap">
          <Input placeholder="Search complaint #, customer, mobile, order..."
            prefix={<SearchOutlined className="text-gray-400" />}
            value={search} onChange={e => { setSearch(e.target.value); setPagination(p => ({ ...p, current: 1 })); }}
            className="w-64" allowClear />
          <Select placeholder="Status" allowClear value={statusFilter} onChange={v => setStatusFilter(v)} className="w-36"
            options={STATUS_OPTIONS} />
          <Select placeholder="Priority" allowClear value={priorityFilter} onChange={v => setPriorityFilter(v)} className="w-32"
            options={PRIORITY_OPTIONS} />
          <Button onClick={() => { setSearch(''); setStatusFilter(undefined); setPriorityFilter(undefined); }}>Reset</Button>
        <Button icon={<ReloadOutlined />} onClick={() => { fetchComplaints(); }}>Refresh</Button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200">
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} className="px-4 pt-2" />
      </div>

      {/* Create Complaint Modal */}
      <Modal title="New Complaint" open={showCreate}
        onCancel={() => { setShowCreate(false); setForm(EMPTY_FORM); setSources(null); setPick(EMPTY_PICK); setCustomerLookup(''); }}
        onOk={handleCreate} confirmLoading={createLoading} okText="Register Complaint" width={760} destroyOnHidden>
        <div className="space-y-3 mt-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 block mb-1">Customer Mobile *</label>
              <Input inputMode="numeric" maxLength={10} placeholder="10-digit mobile"
                value={form.customerPhone} onChange={e => onCustomerPhone(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-gray-500 block mb-1">Customer Name *</label>
              <Input placeholder="Customer name" maxLength={150}
                value={form.customerName} onChange={e => setForm(f => ({ ...f, customerName: e.target.value }))} />
            </div>
            {(customerLookup || sourcesLoading) && (
              <div className={`col-span-2 -mt-1 text-xs ${sources ? 'text-green-600' : 'text-gray-400'}`}>
                {sourcesLoading ? 'Customer details dhoondh rahe hain…' : customerLookup}
              </div>
            )}
          </div>

          {sources && (
            <div className="rounded-lg border border-gray-200">
              {/* Customer details */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs">
                <div><span className="text-gray-400">Name:</span> <span className="font-medium">{sources.profile?.name || '—'}</span>{sources.profile?.code ? <span className="ml-1 text-gray-400">({sources.profile.code})</span> : null}</div>
                <div><span className="text-gray-400">Mobile:</span> <span className="font-medium">{sources.profile?.mobile}</span></div>
                <div><span className="text-gray-400">City:</span> <span className="font-medium">{sources.profile?.city || '—'}</span></div>
                <div className="truncate" title={sources.profile?.address}><span className="text-gray-400">Address:</span> <span className="font-medium">{sources.profile?.address || '—'}</span></div>
              </div>

              <div className="max-h-72 space-y-3 overflow-y-auto p-3">
                <div className="text-xs font-semibold text-gray-700">Kya kharida tha? Jis bill / order par complaint hai use chuniye:</div>

                {/* Invoices with their product lines */}
                {(sources.invoices || []).map(inv => {
                  const active = pick.type === 'invoice' && pick.id === inv._id;
                  return (
                    <div key={inv._id} className={`rounded border ${active ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
                      <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs">
                        <input type="radio" checked={active} onChange={() => pickInvoice(inv)} />
                        <span className="font-mono font-semibold text-blue-600">{inv.invoiceNumber}</span>
                        <span className="text-gray-400">{fmtDate(inv.invoiceDate)}</span>
                        {inv.orderNumber && <span className="text-gray-400">· {inv.orderNumber}</span>}
                        <span className="ml-auto font-semibold">{money(inv.grandTotal)}</span>
                        {!inv.returnable && <Tag className="mr-0" color="default">not returnable</Tag>}
                      </label>
                      <table className="w-full text-xs">
                        <tbody>
                          {(inv.items || []).map(item => {
                            const checked = active && pick.lines[item._id] !== undefined;
                            const canPick = active && inv.returnable && item.remainingReturnQty > 0;
                            return (
                              <tr key={item._id} className="border-t border-gray-100">
                                <td className="w-6 px-2 py-1">
                                  {inv.returnable && <input type="checkbox" disabled={!canPick} checked={checked} onChange={e => toggleLine(item, e.target.checked)} />}
                                </td>
                                <td className="py-1"><span className="font-medium">{item.productName}</span> <span className="text-gray-400">{item.productCode}</span></td>
                                <td className="whitespace-nowrap px-2 py-1 text-right">{item.quantity} {item.unit}</td>
                                <td className="w-24 px-2 py-1 text-right">
                                  {checked && (
                                    <InputNumber size="small" min={0} max={item.remainingReturnQty} value={pick.lines[item._id]}
                                      onChange={v => setLineQty(item, v)} style={{ width: 80 }} />
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })}

                {/* Sales orders (not yet invoiced or any order) */}
                {(sources.orders || []).map(order => {
                  const active = pick.type === 'order' && pick.id === order._id;
                  return (
                    <div key={order._id} className={`rounded border ${active ? 'border-blue-400 bg-blue-50/40' : 'border-gray-200'}`}>
                      <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs">
                        <input type="radio" checked={active} onChange={() => pickOrder(order)} />
                        <span className="font-mono font-semibold text-indigo-600">{order.orderNumber}</span>
                        <span className="text-gray-400">{fmtDate(order.orderDate)}</span>
                        <Tag className="mr-0" color="blue">{order.status?.replace(/_/g, ' ')}</Tag>
                        <span className="ml-auto font-semibold">{money(order.grandTotal)}</span>
                      </label>
                      <div className="border-t border-gray-100 px-3 py-1 text-xs text-gray-600">
                        {(order.items || []).map(i => `${i.productName} (${i.quantity} ${i.unit || ''})`).join(' · ') || '—'}
                      </div>
                    </div>
                  );
                })}

                {/* Accepted quotations: shown for reference */}
                {(sources.quotations || []).map(q => (
                  <div key={q._id} className="rounded border border-dashed border-gray-200 px-2 py-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-gray-700">{q.quotationNumber}</span>
                      <span className="text-gray-400">{fmtDate(q.quotationDate)}</span>
                      <Tag className="mr-0" color={q.status === 'accepted' ? 'green' : 'purple'}>quotation {q.status}</Tag>
                      <span className="ml-auto font-semibold">{money(q.grandTotal)}</span>
                    </div>
                    <div className="mt-0.5 text-gray-600">{(q.items || []).map(i => `${i.productName} (${i.quantity} ${i.unit || ''})`).join(' · ')}</div>
                  </div>
                ))}

                {!(sources.invoices || []).length && !(sources.orders || []).length && !(sources.quotations || []).length && (
                  <div className="text-xs text-gray-400">Is customer ka koi bill ya order nahi mila.</div>
                )}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-gray-500 block mb-1">Linked Bill / Order</label>
              <Input readOnly value={pick.type === 'invoice' ? pick.invoice?.invoiceNumber : pick.type === 'order' ? (sources?.orders || []).find(o => o._id === pick.id)?.orderNumber : ''}
                placeholder="Upar list se chuniye (optional)" /></div>
            <div><label className="text-xs text-gray-500 block mb-1">Category *</label>
              <Select className="w-full" value={form.category || undefined} onChange={v => setForm(f => ({ ...f, category: v }))}
                placeholder="Select category" options={CATEGORY_OPTIONS} /></div>
          </div>
          <div><label className="text-xs text-gray-500 block mb-1">Description *</label>
            <Input.TextArea rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Describe the complaint in detail..." /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-gray-500 block mb-1">Priority</label>
              <Select className="w-full" value={form.priority} onChange={v => setForm(f => ({ ...f, priority: v }))}
                options={PRIORITY_OPTIONS} /></div>
            <div><label className="text-xs text-gray-500 block mb-1">Assigned To</label>
              <Input value={form.assignedTo} onChange={e => setForm(f => ({ ...f, assignedTo: e.target.value }))} placeholder="Staff name / ID" /></div>
          </div>
        </div>
      </Modal>

      {/* View Complaint Modal */}
      {viewComplaint && (
        <Modal title={`Complaint: ${viewComplaint.complaintNumber || '...'}`} open
          onCancel={() => setViewComplaint(null)}
          footer={<Button onClick={() => setViewComplaint(null)}>Close</Button>}
          width={680}>
          {viewLoading ? <div className="py-8 text-center text-gray-400">Loading...</div> : (
            <div className="space-y-3 mt-3 text-sm">
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                {[['Customer', partyName(viewComplaint)],
                  ['Mobile', viewComplaint.customerPhone || viewComplaint.dealer?.mobile || '—'],
                  ['Order #', viewComplaint.orderNumber || '—'],
                  ['Category', viewComplaint.category?.replace(/_/g, ' ')],
                  ['Assigned To', viewComplaint.assignedToName || '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-400">{k}</span><span className="font-medium">{v}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-4">
                <span>Status: <Tag color={STATUS_COLORS[viewComplaint.status]}>{viewComplaint.status?.replace(/_/g, ' ')}</Tag></span>
                <span>Priority: <Tag color={PRIORITY_COLORS[viewComplaint.priority]}>{viewComplaint.priority}</Tag></span>
              </div>
              <div className="bg-gray-50 rounded p-3 text-sm">{viewComplaint.description}</div>

              {/* Products */}
              {viewComplaint.products?.length > 0 && (
                <>
                  <Divider className="my-2">Products Affected</Divider>
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-100"><tr>
                        <th className="px-3 py-1.5 text-left">Product</th>
                        <th className="px-3 py-1.5 text-right">Qty</th>
                        <th className="px-3 py-1.5 text-left">Shade</th>
                        <th className="px-3 py-1.5 text-left">Batch</th>
                      </tr></thead>
                      <tbody>{viewComplaint.products.map((p, i) => (
                        <tr key={i} className="border-t">
                          <td className="px-3 py-1.5 font-medium">{p.productName || '-'}</td>
                          <td className="px-3 py-1.5 text-right">{p.quantity || 0}</td>
                          <td className="px-3 py-1.5">{p.shade || '-'}</td>
                          <td className="px-3 py-1.5">{p.batch || '-'}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Warehouse Verification */}
              {viewComplaint.warehouseVerification?.verifiedBy && (
                <>
                  <Divider className="my-2">Warehouse Verification</Divider>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div><span className="text-gray-500">Problem Confirmed:</span> <Tag color={viewComplaint.warehouseVerification.problemConfirmed ? 'green' : 'red'}>{viewComplaint.warehouseVerification.problemConfirmed ? 'Yes' : 'No'}</Tag></div>
                      <div><span className="text-gray-500">Severity:</span> <span className="font-medium capitalize">{viewComplaint.warehouseVerification.severity || '-'}</span></div>
                      <div><span className="text-gray-500">Product Condition:</span> <span className="font-medium capitalize">{viewComplaint.warehouseVerification.productCondition?.replace(/_/g, ' ') || '-'}</span></div>
                      <div><span className="text-gray-500">Resaleable:</span> <Tag color={viewComplaint.warehouseVerification.isResaleable ? 'green' : 'red'}>{viewComplaint.warehouseVerification.isResaleable ? 'Yes' : 'No'}</Tag></div>
                      <div><span className="text-gray-500">Qty Received:</span> <span className="font-medium">{viewComplaint.warehouseVerification.quantityReceived || 0}</span></div>
                      <div><span className="text-gray-500">Qty Damaged:</span> <span className="font-medium text-red-600">{viewComplaint.warehouseVerification.quantityDamaged || 0}</span></div>
                    </div>
                    {viewComplaint.warehouseVerification.problemDescription && (
                      <div className="mt-1"><span className="text-gray-500 block">Description:</span><span>{viewComplaint.warehouseVerification.problemDescription}</span></div>
                    )}
                    {viewComplaint.warehouseVerification.recommendation && (
                      <div className="mt-1 bg-white p-2 rounded border">
                        <span className="text-gray-500 block text-[10px]">Recommendation:</span>
                        <span className="capitalize">{String(viewComplaint.warehouseVerification.recommendation).replace(/_/g, ' ')}</span>
                        {viewComplaint.warehouseVerification.recommendedAmount > 0 && <span className="ml-2 text-blue-600">₹{viewComplaint.warehouseVerification.recommendedAmount.toLocaleString()}</span>}
                      </div>
                    )}
                    {viewComplaint.warehouseVerification.photos?.length > 0 && (
                      <div className="flex gap-2 mt-1 flex-wrap">
                        {viewComplaint.warehouseVerification.photos.map((photo, i) => (
                          <img key={i} src={photo.url} alt={photo.caption || 'Evidence'} className="w-16 h-16 object-cover rounded border cursor-pointer" />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Accountant Review */}
              {viewComplaint.accountantReview?.reviewedBy && (
                <>
                  <Divider className="my-2">Finance Review</Divider>
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-1 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div><span className="text-gray-500">Decision:</span> <Tag color={viewComplaint.accountantReview.decision === 'approved' ? 'green' : viewComplaint.accountantReview.decision === 'rejected' ? 'red' : 'orange'}>{viewComplaint.accountantReview.decision}</Tag></div>
                      <div><span className="text-gray-500">Approved Amount:</span> <span className="font-semibold text-green-700">₹{(viewComplaint.accountantReview.approvedAmount || 0).toLocaleString()}</span></div>
                      <div><span className="text-gray-500">Adjustment Type:</span> <span className="font-medium capitalize">{viewComplaint.accountantReview.adjustmentType?.replace(/_/g, ' ') || '-'}</span></div>
                      <div><span className="text-gray-500">Reviewed:</span> <span>{viewComplaint.accountantReview.reviewedAt ? new Date(viewComplaint.accountantReview.reviewedAt).toLocaleDateString('en-IN') : '-'}</span></div>
                    </div>
                    {viewComplaint.accountantReview.remarks && <div className="mt-1 text-gray-600">Remarks: {viewComplaint.accountantReview.remarks}</div>}
                  </div>
                </>
              )}

              {viewComplaint.resolutionHistory?.length > 0 && (
                <>
                  <Divider className="my-2">Resolution History</Divider>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {viewComplaint.resolutionHistory.map((r, i) => (
                      <div key={i} className="bg-green-50 rounded px-3 py-2 text-xs border-l-2 border-green-400">
                        <div className="flex justify-between mb-1">
                          <span className="font-medium">{r.action}</span>
                          <span className="text-gray-400">{new Date(r.date || r.createdAt).toLocaleDateString('en-IN')}</span>
                        </div>
                        {r.notes && <div className="text-gray-600">{r.notes}</div>}
                        {r.creditNoteAmount > 0 && <div className="text-blue-600 mt-1">Credit Note: ₹{r.creditNoteAmount.toLocaleString()}</div>}
                        {r.closedComplaint && <Tag color="green" className="mt-1">Complaint Closed</Tag>}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {viewComplaint.salesReturn && (
                <div className={`${viewComplaint.salesReturn.status === 'reversed' ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'} border rounded-lg p-3 text-xs`}>
                  <div className="font-medium">{viewComplaint.salesReturn.status === 'reversed' ? 'Reversed' : 'Posted'} Sales Return {viewComplaint.salesReturn.returnNumber}</div>
                  <div>{viewComplaint.salesReturn.status?.replace(/_/g, ' ')} · {viewComplaint.salesReturn.adjustmentType?.replace(/_/g, ' ')} · ₹{Number(viewComplaint.salesReturn.grandTotal || 0).toLocaleString('en-IN')}</div>
                  {viewComplaint.salesReturn.creditNoteNumber && <div>Credit note: {viewComplaint.salesReturn.creditNoteNumber}{viewComplaint.salesReturn.status === 'reversed' ? ' (historical, reversed)' : ''}</div>}
                </div>
              )}
              {['open', 'acknowledged', 'in_progress'].includes(viewComplaint.status) && (
                <Button icon={<SendOutlined />} loading={commandLoading}
                  disabled={!viewComplaint.invoice || !(viewComplaint.products || []).every(item => item.invoiceItem)}
                  onClick={() => sendToWarehouse(viewComplaint)}>
                  Send to warehouse verification
                </Button>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
};

export default ComplaintDashboard;
