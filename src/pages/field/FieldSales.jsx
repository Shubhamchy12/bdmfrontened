import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, DatePicker, Input, List, Modal, Segmented, Select, Skeleton, Tag, message } from 'antd';
import { PhoneOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../../context/AuthContext.jsx';
import salesService from '../../services/salesService.js';
import crmService from '../../services/crmService.js';
import fieldService from '../../services/fieldService.js';
import AuthoritativeQuotationModal from '../sales/AuthoritativeQuotationModal.jsx';
import { ViewQuotationModal } from '../sales/QuotationManager.jsx';
import { date, dateTime, money, Nothing, Section, Stat, VISIT_TYPE_LABEL } from './fieldUi.jsx';
import {
  NewOrderRequestDrawer, OrderRequestDrawer, OrderViewDrawer, REQUEST_STATUS, useFieldQuotationActions,
} from './FieldOrderTools.jsx';

const QUOTE_STATUS = { draft: 'default', pending_approval: 'gold', approved: 'blue', sent: 'cyan', accepted: 'green', converted: 'purple', rejected: 'red', expired: 'default', cancelled: 'default' };
const rowsOf = (r) => (Array.isArray(r?.data) ? r.data : r?.data?.items || r?.data?.rows || []);

// ── Quotations ────────────────────────────────────────────────────────────────────────
export function FieldQuotations() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [orderId, setOrderId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    salesService.getQuotations({ createdBy: user?._id, limit: 50, sortBy: 'createdAt', sortOrder: 'desc', ...(status !== 'all' ? { status } : {}) })
      .then((r) => setRows(rowsOf(r))).catch(() => setRows([])).finally(() => setLoading(false));
  }, [user?._id, status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (params.get('new') === '1') { setCreating(true); params.delete('new'); setParams(params, { replace: true }); } }, [params, setParams]);

  // Convert / status buttons in the viewer; a converted order opens here, not in the admin app.
  const { onConvert, onStatusChange, convertingId } = useFieldQuotationActions({
    reload: load,
    closeViewer: () => setViewing(null),
    openOrder: setOrderId,
  });

  const total = rows.reduce((s, q) => s + Number(q.grandTotal || 0), 0);
  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Stat label="Quotations" value={rows.length} sub={status === 'all' ? 'latest 50' : status} />
        <Stat label="Value" value={money(total)} />
      </div>
      <Button type="primary" size="large" block icon={<PlusOutlined />} className="!mb-3" onClick={() => setCreating(true)}>New quotation</Button>
      <Segmented block className="!mb-3" value={status} onChange={setStatus} options={[
        { value: 'all', label: 'All' }, { value: 'draft', label: 'Draft' }, { value: 'pending_approval', label: 'Approval' }, { value: 'sent', label: 'Sent' }, { value: 'converted', label: 'Won' },
      ]} />
      {loading ? <Skeleton active /> : (
        <List
          dataSource={rows}
          locale={{ emptyText: <Nothing text="No quotations" /> }}
          renderItem={(q) => (
            <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2 cursor-pointer" onClick={() => setViewing(q._id)}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b>{q.quotationNumber}</b><Tag color={QUOTE_STATUS[q.status]}>{String(q.status).replace('_', ' ')}</Tag></div>
                <div className="truncate text-xs text-gray-500">{q.dealerName || q.customerName} · {date(q.quotationDate)}</div>
              </div>
              <b>{money(q.grandTotal)}</b>
            </List.Item>
          )}
        />
      )}
      {creating && (
        <AuthoritativeQuotationModal open allowRateOverride={false} onClose={() => setCreating(false)}
          onSuccess={(created) => { setCreating(false); load(); if (created?._id) setViewing(created._id); }} />
      )}
      {viewing && (
        <ViewQuotationModal
          quotationId={viewing}
          converting={convertingId === viewing}
          onClose={() => { setViewing(null); load(); }}
          onQuotationUpdated={load}
          onConvert={onConvert}
          onStatusChange={onStatusChange}
        />
      )}
      <OrderViewDrawer orderId={orderId} onClose={() => setOrderId(null)} />
    </div>
  );
}

// ── Orders ────────────────────────────────────────────────────────────────────────────
export function FieldOrders() {
  const { user, hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orderId, setOrderId] = useState(null);
  const [requestId, setRequestId] = useState(null);
  const [newRequest, setNewRequest] = useState(false);
  const canRequest = hasPermission('dealer.order_request.create');

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      salesService.getOrders({ salesExecutive: user?._id, limit: 50, sortBy: 'orderDate', sortOrder: 'desc' }).then(rowsOf).catch(() => []),
      canRequest ? fieldService.myOrderRequests({ limit: 50 }).then(rowsOf).catch(() => []) : [],
    ]).then(([o, r]) => { setOrders(o); setRequests(r); }).finally(() => setLoading(false));
  }, [user?._id, canRequest]);
  useEffect(() => { load(); }, [load]);
  // /field/orders?new=request opens the request form (used from a visit).
  useEffect(() => {
    if (params.get('new') === 'request' && canRequest) { setTab('requests'); setNewRequest(true); }
    if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); }
  }, [params, setParams, canRequest]);

  const value = orders.filter((o) => !['draft', 'cancelled'].includes(o.status)).reduce((s, o) => s + Number(o.grandTotal || 0), 0);
  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Stat label="Orders" value={orders.length} sub="latest 50" />
        <Stat label="Order value" value={money(value)} />
      </div>
      {canRequest && (
        <Button type="primary" size="large" block icon={<PlusOutlined />} className="!mb-3" onClick={() => setNewRequest(true)}>New dealer order request</Button>
      )}
      <Segmented block className="!mb-3" value={tab} onChange={setTab} options={[{ value: 'orders', label: `Sales orders (${orders.length})` }, { value: 'requests', label: `Dealer requests (${requests.length})` }]} />
      {loading ? <Skeleton active /> : tab === 'orders' ? (
        <List
          dataSource={orders}
          locale={{ emptyText: <Nothing text="No orders yet" /> }}
          renderItem={(o) => (
            <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2 cursor-pointer" onClick={() => setOrderId(o._id)}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b>{o.orderNumber}</b><Tag>{String(o.status).replace('_', ' ')}</Tag></div>
                <div className="truncate text-xs text-gray-500">{o.dealerName || o.dealer?.businessName || o.customerName} · {date(o.orderDate)}</div>
              </div>
              <b>{money(o.grandTotal)}</b>
            </List.Item>
          )}
        />
      ) : (
        <List
          dataSource={requests}
          locale={{ emptyText: <Nothing text="No dealer order requests" /> }}
          renderItem={(r) => (
            <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2 cursor-pointer" onClick={() => setRequestId(r._id)}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b>{r.requestNumber}</b><Tag color={REQUEST_STATUS[r.status]?.color}>{REQUEST_STATUS[r.status]?.text || String(r.status).replace(/_/g, ' ')}</Tag></div>
                <div className="truncate text-xs text-gray-500">{r.dealer?.businessName || r.dealerSnapshot?.businessName} · {dateTime(r.createdAt)} · {(r.items || []).length} item(s)</div>
              </div>
            </List.Item>
          )}
        />
      )}
      <OrderViewDrawer orderId={orderId} onClose={() => setOrderId(null)} />
      <OrderRequestDrawer requestId={requestId} onClose={() => setRequestId(null)} onChanged={load} onOpenOrder={(id) => { setRequestId(null); setOrderId(id); }} />
      <NewOrderRequestDrawer
        open={newRequest}
        onClose={() => setNewRequest(false)}
        onCreated={(created) => { setNewRequest(false); setTab('requests'); load(); if (created?._id) setRequestId(created._id); }}
      />
    </div>
  );
}

// ── Follow-ups ────────────────────────────────────────────────────────────────────────
export function FieldFollowUps() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [days, setDays] = useState(7);
  const [logging, setLogging] = useState(null);
  const [note, setNote] = useState('');
  const [outcome, setOutcome] = useState('callback');
  const [nextDate, setNextDate] = useState(null);

  const load = useCallback(() => fieldService.followUps(days).then((r) => setData(r.data)).catch(() => setData({ leads: [], visits: [], scheduledVisits: [] })), [days]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Skeleton active />;
  const items = [
    ...data.leads.map((l) => ({ id: `l-${l._id}`, kind: 'Lead follow-up', dueAt: l.dueAt, title: l.name, sub: `${l.leadNumber} · ${l.status}${l.city ? ` · ${l.city}` : ''}`, phone: l.phone, lead: l })),
    ...data.visits.map((v) => ({ id: `v-${v._id}`, kind: `${VISIT_TYPE_LABEL[v.target?.type] || 'Visit'} follow-up`, dueAt: v.dueAt, title: v.target?.name, sub: v.outcome || `Last visit ${date(v.lastVisitAt)}`, phone: v.target?.phone })),
    ...data.scheduledVisits.map((v) => ({ id: `s-${v._id}`, kind: 'Scheduled visit', dueAt: v.dueAt, title: v.lead?.name, sub: `${v.lead?.leadNumber || ''} · ${dayjs(v.dueAt).format('hh:mm A')}`, phone: v.lead?.phone })),
  ].sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
  const startToday = dayjs().startOf('day');
  const groups = [
    ['Overdue', items.filter((i) => dayjs(i.dueAt).isBefore(startToday))],
    ['Today', items.filter((i) => dayjs(i.dueAt).isSame(startToday, 'day'))],
    ['Upcoming', items.filter((i) => dayjs(i.dueAt).isAfter(startToday.endOf('day')))],
  ];

  const saveLog = async () => {
    // Logging replaces the lead's next follow-up date, so always send the one chosen here.
    await crmService.addFollowup(logging.lead._id, { notes: note, outcome, date: new Date().toISOString(), nextFollowupDate: nextDate ? nextDate.toISOString() : null });
    message.success('Follow-up recorded.');
    setLogging(null); setNote(''); setNextDate(null);
    load();
  };

  return (
    <div>
      <Select className="!mb-3 w-full" value={days} onChange={setDays} options={[{ value: 0, label: 'Due today and overdue' }, { value: 7, label: 'Next 7 days' }, { value: 30, label: 'Next 30 days' }]} />
      {groups.map(([title, list]) => list.length > 0 && (
        <Section key={title} title={`${title} (${list.length})`} className={title === 'Overdue' ? '!border-red-200' : ''}>
          {list.map((i) => (
            <div key={i.id} className="flex items-center gap-2 border-b border-gray-100 py-2 last:border-0">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate"><b>{i.title}</b> <Tag className="!text-[10px]">{i.kind}</Tag></div>
                <div className="truncate text-xs text-gray-500">{date(i.dueAt)} · {i.sub}</div>
              </div>
              {i.phone && <Button size="small" icon={<PhoneOutlined />} href={`tel:${i.phone}`} aria-label="Call" />}
              {i.lead && <Button size="small" onClick={() => { setLogging(i); setNote(''); setNextDate(dayjs().add(3, 'day')); }}>Log</Button>}
              {!i.lead && <Button size="small" onClick={() => navigate('/field/visits?new=1')}>Visit</Button>}
            </div>
          ))}
        </Section>
      ))}
      {!items.length && <Nothing text="Nothing due. Well done." />}
      <Modal open={!!logging} title={`Follow-up: ${logging?.title || ''}`} okText="Save" onOk={saveLog} onCancel={() => setLogging(null)} okButtonProps={{ disabled: !note.trim() }}>
        <Select className="!mb-2 w-full" value={outcome} onChange={setOutcome} options={[
          { value: 'interested', label: 'Interested' }, { value: 'callback', label: 'Call back' }, { value: 'visit_scheduled', label: 'Visit scheduled' },
          { value: 'quotation_sent', label: 'Quotation sent' }, { value: 'no_response', label: 'No response' }, { value: 'not_interested', label: 'Not interested' },
        ]} />
        <Input.TextArea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened?" />
        <div className="mt-2 text-xs text-gray-500">Next follow-up</div>
        <DatePicker className="w-full" value={nextDate} onChange={setNextDate} format="DD MMM YYYY" disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))} />
      </Modal>
    </div>
  );
}
