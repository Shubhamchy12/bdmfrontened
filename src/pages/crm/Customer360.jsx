import { useState } from 'react';
import { Table, Button, Input, Tag, message, Row, Col, Card, Tabs, Divider, Modal, Empty, Spin } from 'antd';
import {
  UserOutlined, ShoppingOutlined, CreditCardOutlined, WarningOutlined, DollarOutlined, TeamOutlined,
  FileTextOutlined, ExclamationCircleOutlined, EyeOutlined, SearchOutlined, ClockCircleOutlined, AppstoreOutlined, CloseCircleOutlined,
} from '@ant-design/icons';
import crmService from '../../services/crmService.js';
import salesService from '../../services/salesService.js';
import SalesOrderView from '../sales/SalesOrderView.jsx';
import PaymentDetailModal from '../../components/payments/PaymentDetailModal.jsx';
import { ProductImage } from '../../components/ImageLightbox.jsx';

const money = v => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const fmtDate = v => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const qty = v => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const Customer360 = () => {
  const [mobile, setMobile] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchedMobile, setSearchedMobile] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [matches, setMatches] = useState([]);
  const [details, setDetails] = useState(null);

  const [viewOrderId, setViewOrderId] = useState(null);
  const [viewPayment, setViewPayment] = useState(null);
  const [viewComplaint, setViewComplaint] = useState(null);
  const [viewInvoice, setViewInvoice] = useState(null);

  const isValid = /^\d{10}$/.test(mobile);

  const resetResults = () => { setSearched(false); setNotFound(false); setMatches([]); setDetails(null); };

  const clearAll = () => { setMobile(''); setSearchedMobile(''); resetResults(); };

  const runLookup = async (number, pick) => {
    setLoading(true);
    try {
      const res = await crmService.lookupCustomer360({ mobile: number, ...(pick ? { type: pick.type, id: pick.id } : {}) });
      if (res.success) {
        const data = res.data || {};
        setNotFound(false);
        setMatches(data.details ? [] : data.matches || []);
        setDetails(data.details || null);
      }
    } catch (err) {
      if (err?.status === 404) {
        setNotFound(true); setMatches([]); setDetails(null);
      } else {
        message.error(err.message || 'Unable to search');
        setNotFound(false); setMatches([]); setDetails(null);
      }
    } finally { setLoading(false); }
  };

  const handleSearch = () => {
    if (!isValid || loading) return;
    setSearched(true);
    setSearchedMobile(mobile);
    setDetails(null); setMatches([]); setNotFound(false);
    runLookup(mobile);
  };

  const handleChange = e => {
    const next = e.target.value.replace(/\D/g, '').slice(0, 10);
    setMobile(next);
    // Editing the number discards whatever was shown for the previous one.
    if (searched && next !== searchedMobile) resetResults();
  };

  const openPayment = async record => {
    try {
      const res = await salesService.getPayment(record._id);
      if (res.success) setViewPayment(res.data);
    } catch (err) { message.error(err.message || 'Unable to load payment details'); }
  };

  const openComplaint = async record => {
    try {
      const res = await crmService.getComplaint(record._id);
      if (res.success) setViewComplaint(res.data);
    } catch (err) { message.error(err.message || 'Unable to load complaint details'); }
  };

  const viewBtn = onClick => <Button type="text" size="small" icon={<EyeOutlined />} className="text-blue-600" onClick={onClick} />;

  const itemColumns = [
    { title: 'Product', key: 'product',
      render: (_, r) => (<div><div className="text-sm font-medium">{r.productName || '—'}</div><div className="text-xs text-gray-400">{r.productCode}</div></div>) },
    { title: 'Quantity', key: 'qty', width: 120, align: 'right', render: (_, r) => `${qty(r.totalQuantity)} ${r.unit || ''}` },
    { title: 'Billed Qty', key: 'billed', width: 120, align: 'right',
      render: (_, r) => (r.billedQuantity ? `${qty(r.billedQuantity)} ${r.unit || ''}` : '—') },
    { title: 'Orders', dataIndex: 'orderCount', width: 80, align: 'right' },
    { title: 'Amount', dataIndex: 'totalAmount', width: 120, align: 'right',
      render: v => <span className="font-semibold text-sm">{money(v)}</span> },
    { title: 'Last Purchased', dataIndex: 'lastPurchasedAt', width: 120, render: v => <span className="text-xs">{fmtDate(v)}</span> },
  ];

  const invoiceColumns = [
    { title: 'Invoice #', dataIndex: 'invoiceNumber', width: 130,
      render: v => <span className="font-mono text-xs text-blue-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'invoiceDate', width: 95, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Due Date', dataIndex: 'dueDate', width: 95, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Order #', dataIndex: 'orderNumber', width: 110, render: v => <span className="font-mono text-xs">{v || '—'}</span> },
    { title: 'Amount', dataIndex: 'grandTotal', width: 110, align: 'right', render: v => <span className="font-semibold text-sm">{money(v)}</span> },
    { title: 'Paid', dataIndex: 'paidAmount', width: 105, align: 'right', render: v => <span className="text-sm text-green-700">{money(v)}</span> },
    { title: 'Due', dataIndex: 'balanceAmount', width: 105, align: 'right',
      render: v => <span className={`font-semibold text-sm ${v > 0 ? 'text-red-600' : ''}`}>{money(v)}</span> },
    { title: 'Payment', dataIndex: 'paymentStatus', width: 90,
      render: s => <Tag color={s === 'paid' ? 'green' : s === 'partial' ? 'blue' : 'orange'}>{s}</Tag> },
    { title: 'Overdue', key: 'overdue', width: 130,
      render: (_, r) => (r.overdue ? <Tag color="red">{r.daysOverdue} day{r.daysOverdue === 1 ? '' : 's'} overdue</Tag> : <span className="text-gray-300">—</span>) },
    { title: 'Actions', width: 65, render: (_, record) => viewBtn(() => setViewInvoice(record)) },
  ];

  const orderColumns = [
    { title: 'Order #', dataIndex: 'orderNumber', width: 110,
      render: v => <span className="font-mono text-xs text-blue-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'orderDate', width: 100, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Items', dataIndex: 'itemCount', width: 60 },
    { title: 'Amount', dataIndex: 'grandTotal', width: 110,
      render: v => <span className="font-semibold text-sm">{money(v)}</span> },
    { title: 'Status', dataIndex: 'status', width: 120,
      render: s => <Tag color={s === 'delivered' ? 'green' : s === 'cancelled' ? 'red' : 'blue'}>{s?.replace(/_/g, ' ')}</Tag> },
    { title: 'Payment', dataIndex: 'paymentStatus', width: 90,
      render: s => <Tag color={s === 'paid' ? 'green' : s === 'partial' ? 'blue' : 'orange'}>{s}</Tag> },
    { title: 'Actions', width: 65, render: (_, record) => viewBtn(() => setViewOrderId(record._id)) },
  ];

  const paymentColumns = [
    { title: 'Receipt #', dataIndex: 'paymentNumber', width: 120,
      render: v => <span className="font-mono text-xs text-green-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'paymentDate', width: 100, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Method', dataIndex: 'paymentMode', width: 100, render: v => <Tag>{v?.replace(/_/g, ' ')}</Tag> },
    { title: 'Amount', dataIndex: 'amount', width: 110,
      render: v => <span className="font-semibold text-sm text-green-700">{money(v)}</span> },
    { title: 'Status', dataIndex: 'status', width: 90,
      render: s => <Tag color={s === 'confirmed' ? 'green' : 'orange'}>{s}</Tag> },
    { title: 'Actions', width: 65, render: (_, record) => viewBtn(() => openPayment(record)) },
  ];

  const complaintColumns = [
    { title: 'Complaint #', dataIndex: 'complaintNumber', width: 120,
      render: v => <span className="font-mono text-xs text-red-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'createdAt', width: 100, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Category', dataIndex: 'category', width: 130, render: v => <Tag color="orange">{v?.replace(/_/g, ' ')}</Tag> },
    { title: 'Priority', dataIndex: 'priority', width: 90,
      render: v => <Tag color={v === 'critical' ? 'red' : v === 'high' ? 'orange' : 'default'}>{v}</Tag> },
    { title: 'Status', dataIndex: 'status', width: 120,
      render: s => <Tag color={s === 'resolved' || s === 'closed' ? 'green' : s === 'open' ? 'red' : 'blue'}>{s?.replace(/_/g, ' ')}</Tag> },
    { title: 'Actions', width: 65, render: (_, record) => viewBtn(() => openComplaint(record)) },
  ];

  const profile = details?.profile;
  const summary = details?.orderSummary || {};
  const invSum = details?.invoiceSummary || {};
  const invoiceList = details?.invoices || [];
  const invoiceFooter = () => (
    <Table.Summary fixed>
      <Table.Summary.Row className="bg-gray-50 font-semibold">
        <Table.Summary.Cell index={0} colSpan={4}>
          Total ({invSum.count || 0} invoice{invSum.count === 1 ? '' : 's'}
          {invSum.count > invoiceList.length ? `, showing latest ${invoiceList.length}` : ''})
        </Table.Summary.Cell>
        <Table.Summary.Cell index={1} align="right">{money(invSum.totalInvoiced)}</Table.Summary.Cell>
        <Table.Summary.Cell index={2} align="right"><span className="text-green-700">{money(invSum.totalPaid)}</span></Table.Summary.Cell>
        <Table.Summary.Cell index={3} align="right"><span className={invSum.totalDue > 0 ? 'text-red-600' : ''}>{money(invSum.totalDue)}</span></Table.Summary.Cell>
        <Table.Summary.Cell index={4} colSpan={3}>
          {invSum.overdueCount > 0 ? <span className="text-red-600 text-xs">{invSum.overdueCount} overdue · {money(invSum.overdueAmount)}</span> : null}
        </Table.Summary.Cell>
      </Table.Summary.Row>
    </Table.Summary>
  );
  const isDealer = details?.type === 'dealer';

  const table = (columns, data, x) => (
    <Table columns={columns} dataSource={data || []} rowKey={r => r._id || `${r.product}-${r.unit}`}
      size="small" pagination={false} scroll={{ x }} />
  );

  const quotationColumns = [
    { title: 'Quotation #', dataIndex: 'quotationNumber', width: 190,
      render: v => <span className="font-mono text-xs text-blue-600 font-medium">{v}</span> },
    { title: 'Date', dataIndex: 'quotationDate', width: 95, render: v => <span className="text-xs">{fmtDate(v)}</span> },
    { title: 'Items', dataIndex: 'itemCount', width: 60, align: 'center' },
    { title: 'Amount', dataIndex: 'grandTotal', width: 110, align: 'right', render: v => <span className="font-semibold text-sm">{money(v)}</span> },
    { title: 'Received', dataIndex: 'receivedAmount', width: 105, align: 'right', render: v => <span className="text-sm text-green-700">{money(v)}</span> },
    { title: 'Balance', dataIndex: 'balanceAmount', width: 105, align: 'right',
      render: v => <span className={`font-semibold text-sm ${v > 0 ? 'text-red-600' : ''}`}>{money(v)}</span> },
    { title: 'Status', dataIndex: 'status', width: 120,
      render: s => <Tag color={s === 'accepted' ? 'green' : s === 'converted' ? 'purple' : s === 'cancelled' || s === 'expired' ? 'red' : 'blue'}>{s?.replace(/_/g, ' ')}</Tag> },
    { title: 'Prepared by', dataIndex: 'createdBy', width: 120, render: v => <span className="text-xs">{v || '—'}</span> },
  ];
  const quotationList = details?.quotations || [];

  const tabItems = details ? [
    { key: 'quotations', label: <span><FileTextOutlined className="mr-1" />Quotations ({quotationList.length})</span>,
      children: table(quotationColumns, quotationList, 900) },
    { key: 'invoices', label: <span><FileTextOutlined className="mr-1" />Invoices ({invSum.count || 0})</span>,
      children: <Table columns={invoiceColumns} dataSource={invoiceList} rowKey="_id" size="small" pagination={false}
        scroll={{ x: 1000 }} summary={invoiceList.length ? invoiceFooter : undefined} /> },
    { key: 'items', label: <span><AppstoreOutlined className="mr-1" />Items Purchased ({details.itemsPurchased.length})</span>,
      children: table(itemColumns, details.itemsPurchased, 640) },
    { key: 'pending', label: <span><ClockCircleOutlined className="mr-1" />Pending Orders ({summary.pendingOrders || 0})</span>,
      children: table(orderColumns, details.pendingOrders, 700) },
    { key: 'orders', label: <span><ShoppingOutlined className="mr-1" />Orders</span>,
      children: table(orderColumns, details.recentOrders, 700) },
    { key: 'payments', label: <span><CreditCardOutlined className="mr-1" />Payments</span>,
      children: table(paymentColumns, details.recentPayments, 600) },
    { key: 'complaints', label: <span><WarningOutlined className="mr-1" />Complaints</span>,
      children: table(complaintColumns, details.complaints, 600) },
  ] : [];

  const stats = details ? [
    ['Total Orders', summary.totalOrders || 0, '#1890ff', ShoppingOutlined],
    ['Total Purchases', money(summary.totalAmount), '#722ed1', DollarOutlined],
    ['Total Paid', money(summary.totalPaid), '#52c41a', CreditCardOutlined],
    ['Total Invoiced', money(invSum.totalInvoiced), '#13c2c2', FileTextOutlined],
    ['Balance Due', money(summary.balance), '#f5222d', DollarOutlined],
    ['Amount Due', money(invSum.totalDue), invSum.totalDue > 0 ? '#f5222d' : '#8c8c8c', DollarOutlined],
    ['Overdue', `${money(invSum.overdueAmount)}${invSum.overdueCount ? ` (${invSum.overdueCount})` : ''}`, invSum.overdueCount > 0 ? '#f5222d' : '#8c8c8c', ExclamationCircleOutlined],
    ['Pending Orders', `${summary.pendingOrders || 0}${summary.pendingOrders ? ` (${money(summary.pendingAmount)})` : ''}`, '#faad14', ClockCircleOutlined],
    ['Open Complaints', details.openComplaints || 0, '#fa8c16', WarningOutlined],
    ['Quotations', `${quotationList.length}${quotationList.length ? ` (${money(quotationList.reduce((s, q) => s + (q.grandTotal || 0), 0))})` : ''}`, '#2f54eb', FileTextOutlined],
    ['Quotation Balance', money(quotationList.filter(q => q.status === 'accepted').reduce((s, q) => s + (q.balanceAmount || 0), 0)), '#d4380d', DollarOutlined],
  ] : [];

  return (
    <div>
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <TeamOutlined className="text-indigo-600 text-xl" /> Customer 360°
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">Search a customer by their full 10-digit mobile number to see orders, purchases, payments, balance & complaints</p>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-4">
        <div className="flex items-center gap-3 flex-wrap">
          <UserOutlined className="text-gray-400 text-lg" />
          <Input
            className="w-72"
            placeholder="Search customer by mobile number"
            value={mobile}
            onChange={handleChange}
            onPressEnter={handleSearch}
            maxLength={10}
            inputMode="numeric"
            autoComplete="off"
            allowClear={false}
            prefix={<span className="text-gray-400 text-xs">+91</span>}
          />
          <Button type="primary" icon={<SearchOutlined />} disabled={!isValid} loading={loading} onClick={handleSearch}>Search</Button>
          <Button icon={<CloseCircleOutlined />} onClick={clearAll} disabled={!mobile && !searched}>Clear</Button>
        </div>
        <div className="text-xs text-gray-400 mt-2 ml-8">
          {mobile && !isValid ? `${mobile.length}/10 digits entered. ` : ''}Enter the full 10-digit mobile number
        </div>
      </div>

      {!searched ? (
        <div className="bg-white rounded-lg border border-gray-200 py-24 text-center">
          <TeamOutlined className="mx-auto mb-4 text-gray-300 text-5xl" />
          <h3 className="text-lg font-medium text-gray-400">Search a customer by mobile number</h3>
          <p className="text-sm text-gray-400 mt-1">Enter the full 10-digit mobile number above to view the customer's 360° profile</p>
        </div>
      ) : loading ? (
        <div className="bg-white rounded-lg border border-gray-200 py-24 text-center"><Spin /></div>
      ) : notFound ? (
        <div className="bg-white rounded-lg border border-gray-200 py-20">
          <Empty description={<span className="text-gray-500">No customer found for this number</span>} />
        </div>
      ) : matches.length > 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-700 mb-1">Multiple customers use this number</h3>
          <p className="text-xs text-gray-400 mb-3">Select one to view details</p>
          <div className="space-y-2">
            {matches.map(m => (
              <div key={`${m.type}-${m.id}`} className="flex items-center justify-between border border-gray-100 rounded-lg px-3 py-2 hover:bg-gray-50">
                <div>
                  <div className="font-medium text-sm text-gray-800">{m.name}</div>
                  <div className="text-xs text-gray-400">{m.code}{m.city ? ` · ${m.city}` : ''}</div>
                </div>
                <div className="flex items-center gap-3">
                  <Tag color={m.type === 'dealer' ? 'purple' : 'cyan'}>{m.type}</Tag>
                  <Button size="small" type="primary" onClick={() => runLookup(searchedMobile, m)}>View</Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : details ? (
        <div>
          <Row gutter={16} className="mb-4">
            <Col span={8}>
              <Card size="small" className="h-full border-indigo-100">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center">
                    <UserOutlined className="text-indigo-600 text-lg" />
                  </div>
                  <div>
                    <div className="font-bold text-gray-800">{profile.name}</div>
                    <div className="text-xs text-gray-400">{profile.code} <Tag className="ml-1" color={isDealer ? 'purple' : details.type === 'lead' ? 'orange' : 'cyan'}>{details.type === 'lead' ? 'lead / walk-in' : details.type}</Tag></div>
                  </div>
                </div>
                <Divider className="my-2" />
                <div className="space-y-1 text-xs">
                  {[['Mobile', profile.mobile], ['Alt. Mobile', profile.alternateMobile || '—'],
                    ['City', profile.city || '—'], ['Address', profile.address || '—'], ['GSTIN', profile.gstin || '—'],
                    ['Type', (profile.dealerType || '—').replace(/_/g, ' ')], ['Category', (profile.category || '—').replace(/_/g, ' ')],
                    ['Credit Limit', money(profile.creditLimit)], ['Outstanding', money(profile.currentOutstanding)],
                    ['Sales Executive', profile.assignedSalesExecutive || '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3 py-0.5 border-b border-gray-50">
                      <span className="text-gray-400 shrink-0">{k}</span>
                      <span className={`font-medium text-right ${k === 'Outstanding' && profile.currentOutstanding > 0 ? 'text-red-600' : ''}`}>{v}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </Col>
            <Col span={16}>
              <Row gutter={[12, 12]}>
                {stats.map(([label, val, color, Icon]) => (
                  <Col key={label} xs={24} sm={12} xl={8}>
                    <Card size="small" style={{ borderColor: color + '30' }}>
                      <div className="flex items-center gap-2">
                        <Icon style={{ color, fontSize: 18 }} />
                        <div>
                          <div className="text-xs text-gray-400">{label}</div>
                          <div className="font-bold text-base" style={{ color }}>{val}</div>
                        </div>
                      </div>
                    </Card>
                  </Col>
                ))}
              </Row>
              <div className="text-xs text-gray-400 mt-2">
                Totals exclude draft, cancelled and expired orders. Pending = confirmed, approved, processing, partially dispatched, partially closed or dispatched (not yet delivered).
              </div>
            </Col>
          </Row>

          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <Tabs items={tabItems} />
          </div>
        </div>
      ) : null}

      {viewOrderId && <SalesOrderView orderId={viewOrderId} onClose={() => setViewOrderId(null)} />}
      <Modal title={`Invoice ${viewInvoice?.invoiceNumber || ''}`} open={!!viewInvoice} onCancel={() => setViewInvoice(null)} width={760}
        footer={<Button onClick={() => setViewInvoice(null)}>Close</Button>}>
        {viewInvoice && <div className="space-y-3 mt-3 text-sm">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-gray-50 border rounded-lg p-4">
            <div><div className="text-xs text-gray-400">Date</div><b>{fmtDate(viewInvoice.invoiceDate)}</b></div>
            <div><div className="text-xs text-gray-400">Due Date</div><b>{fmtDate(viewInvoice.dueDate)}</b></div>
            <div><div className="text-xs text-gray-400">Order #</div><b>{viewInvoice.orderNumber || '—'}</b></div>
            <div><div className="text-xs text-gray-400">Amount</div><b>{money(viewInvoice.grandTotal)}</b></div>
            <div><div className="text-xs text-gray-400">Paid</div><b className="text-green-700">{money(viewInvoice.paidAmount)}</b></div>
            <div><div className="text-xs text-gray-400">Due</div><b className={viewInvoice.balanceAmount > 0 ? 'text-red-600' : ''}>{money(viewInvoice.balanceAmount)}</b>
              {viewInvoice.overdue && <Tag color="red" className="ml-2">{viewInvoice.daysOverdue} days overdue</Tag>}</div>
          </div>
          <Table size="small" pagination={false} rowKey={(r, i) => `${r.productCode}-${i}`} dataSource={viewInvoice.items || []}
            columns={[
              { title: 'Product', key: 'p', render: (_, r) => (<div><div className="text-sm font-medium">{r.productName || '—'}</div><div className="text-xs text-gray-400">{r.productCode}</div></div>) },
              { title: 'Qty', key: 'q', align: 'right', render: (_, r) => `${qty(r.quantity)} ${r.unit || ''}` },
              { title: 'Rate', dataIndex: 'rate', align: 'right', render: v => money(v) },
              { title: 'Amount', dataIndex: 'totalAmount', align: 'right', render: v => <span className="font-semibold">{money(v)}</span> },
            ]} />
        </div>}
      </Modal>
      <PaymentDetailModal payment={viewPayment} onClose={() => setViewPayment(null)} />
      <Modal title={`Complaint ${viewComplaint?.complaintNumber || ''}`} open={!!viewComplaint} onCancel={() => setViewComplaint(null)} width={760} footer={<Button onClick={() => setViewComplaint(null)}>Close</Button>}>
        {viewComplaint && <div className="space-y-4 mt-3 text-sm">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-gray-50 border rounded-lg p-4">
            <div><div className="text-xs text-gray-400">Dealer</div><b>{viewComplaint.dealerName || viewComplaint.dealer?.businessName || '—'}</b></div>
            <div><div className="text-xs text-gray-400">Category</div><b className="capitalize">{viewComplaint.category?.replace(/_/g, ' ') || '—'}</b></div>
            <div><div className="text-xs text-gray-400">Priority</div><Tag color={viewComplaint.priority === 'critical' ? 'red' : viewComplaint.priority === 'high' ? 'orange' : 'default'}>{viewComplaint.priority}</Tag></div>
            <div><div className="text-xs text-gray-400">Status</div><Tag color={viewComplaint.status === 'resolved' ? 'green' : 'blue'}>{viewComplaint.status}</Tag></div>
            <div><div className="text-xs text-gray-400">Order</div><b>{viewComplaint.orderNumber || viewComplaint.salesOrder?.orderNumber || '—'}</b></div>
            <div><div className="text-xs text-gray-400">Invoice</div><b>{viewComplaint.invoiceNumber || viewComplaint.invoice?.invoiceNumber || '—'}</b></div>
          </div>
          <div><div className="text-xs text-gray-400">Subject</div><b>{viewComplaint.subject || viewComplaint.title || '—'}</b></div>
          <div><div className="text-xs text-gray-400">Description</div><div>{viewComplaint.description || '—'}</div></div>
          {(viewComplaint.resolution || viewComplaint.resolutionRemarks) && <div className="bg-green-50 border border-green-100 rounded p-3"><b>Resolution:</b> {viewComplaint.resolution || viewComplaint.resolutionRemarks}</div>}
          {(() => {
            const evidence = [...(viewComplaint.attachments || []), ...(viewComplaint.evidence || [])];
            return evidence.length > 0 ? <div><div className="text-xs font-semibold text-gray-500 mb-2">Evidence</div><div className="flex flex-wrap gap-2">{evidence.map((entry, index) => <ProductImage key={entry._id || index} src={typeof entry === 'string' ? entry : entry.path || entry.filePath || entry.url} size="xl" />)}</div></div> : null;
          })()}
        </div>}
      </Modal>
    </div>
  );
};

export default Customer360;
