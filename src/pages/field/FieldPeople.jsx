import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Descriptions, Drawer, Input, List, Skeleton, Tag, message } from 'antd';
import { MessageOutlined, PhoneOutlined, SendOutlined, UserAddOutlined } from '@ant-design/icons';
import fieldService from '../../services/fieldService.js';
import SELeadApp from '../crm/SELeadApp.jsx';
import { LeadQuickAdd } from './FieldVisits.jsx';
import { date, dateTime, money, Nothing, Section } from './fieldUi.jsx';

// ── My Leads: the existing lead app (inbox, accept/decline, availability, visit
// scheduling, quotation), plus a quick "Add lead" for the field. ─────────────────────
export function FieldLeads() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (params.get('add') === '1') { setAdding(true); params.delete('add'); setParams(params, { replace: true }); }
  }, [params, setParams]);
  return (
    <div>
      <Button type="primary" size="large" block icon={<UserAddOutlined />} className="!mb-3" onClick={() => setAdding(true)}>Add a lead</Button>
      <SELeadApp key={version} />
      <LeadQuickAdd open={adding} onClose={() => setAdding(false)} onCreated={() => { setAdding(false); setVersion((v) => v + 1); }} />
    </div>
  );
}

// ── Dealers ───────────────────────────────────────────────────────────────────────────
export function FieldDealers() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [routes, setRoutes] = useState([]);
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      fieldService.dealers({ search: search || undefined, limit: 50 }).then((r) => setRows(r?.data || [])).finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { fieldService.routes().then((r) => setRoutes(r?.data || [])).catch(() => {}); }, []);
  useEffect(() => {
    if (!open) { setDetail(null); return; }
    Promise.all([fieldService.dealerInsights(open._id), fieldService.dealerOutstanding(open._id).catch(() => null)])
      .then(([ins, out]) => setDetail({ ...ins.data, outstandingInvoices: out?.data?.invoices || [] }))
      .catch(() => setDetail({ error: true }));
  }, [open]);

  return (
    <div>
      {routes.length > 0 && (
        <Section title="My routes">
          <div className="flex flex-wrap gap-2">
            {routes.map((r) => <Tag key={r._id} color="orange">{r.name} · {r.visitFrequency === 'daily' ? 'Daily' : r.dayOfWeek || r.visitFrequency} · {r.dealerCount} dealers</Tag>)}
          </div>
        </Section>
      )}
      <Input.Search size="large" allowClear placeholder="Search dealer, code or phone" className="!mb-3" onChange={(e) => setSearch(e.target.value)} />
      {loading && !rows.length ? <Skeleton active /> : (
        <List
          dataSource={rows}
          locale={{ emptyText: <Nothing text="No dealers assigned to you" /> }}
          renderItem={(d) => (
            <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2" onClick={() => setOpen(d)}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{d.businessName}</div>
                <div className="truncate text-xs text-gray-500">{d.dealerCode} · {d.city || '—'} · {d.dealerType?.name || ''}</div>
              </div>
              <div className="text-right text-xs">
                <div className={d.branchOutstanding > 0 ? 'font-semibold text-red-600' : 'text-gray-500'}>{money(d.branchOutstanding)}</div>
                <div className="text-gray-400">outstanding</div>
              </div>
            </List.Item>
          )}
        />
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} placement="bottom" height="85%" title={open?.businessName} destroyOnHidden>
        {!detail ? <Skeleton active /> : detail.error ? <Nothing text="Could not load this dealer" /> : (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button icon={<PhoneOutlined />} href={`tel:${detail.dealer.mobile}`}>Call</Button>
              <Button icon={<MessageOutlined />} onClick={() => navigate(`/field/chat?dealer=${open._id}`)}>Chat</Button>
              <Button onClick={() => navigate(`/field/collections?new=1&dealer=${open._id}`)}>Collect</Button>
              <Button type="primary" onClick={() => navigate('/field/visits?new=1')}>Check in</Button>
            </div>
            <Descriptions size="small" column={1} bordered items={[
              { key: 'o', label: 'Owner', children: `${detail.dealer.ownerName || '—'} · ${detail.dealer.mobile || ''}` },
              { key: 't', label: 'Type', children: detail.dealer.dealerType?.name || '—' },
              { key: 'r', label: 'Route', children: detail.dealer.route?.name || '—' },
              { key: 'c', label: 'Credit limit', children: money(detail.credit.creditLimit) },
              { key: 'out', label: 'Outstanding', children: <span className={detail.credit.overCreditLimit ? 'font-semibold text-red-600' : ''}>{money(detail.credit.outstanding)}</span> },
              { key: 'ov', label: 'Overdue', children: `${money(detail.credit.overdueAmount)} (${detail.credit.overdueCount} bills)` },
              { key: 'a', label: 'Available credit', children: money(detail.credit.availableCredit) },
              { key: 'po', label: 'Pending orders', children: detail.activity.pendingOrders },
              { key: 'q', label: 'Open quotations', children: detail.activity.openQuotations },
              { key: 'cm', label: 'Open complaints', children: detail.activity.openComplaints },
              { key: 'lp', label: 'Last purchase / payment', children: `${date(detail.dealer.lastPurchaseDate)} / ${date(detail.dealer.lastPaymentDate)}` },
            ]} />
            {detail.outstandingInvoices.length > 0 && (
              <Section title="Unpaid invoices" className="!mt-3">
                {detail.outstandingInvoices.map((inv) => (
                  <div key={inv._id} className="flex justify-between border-b border-gray-100 py-1.5 text-sm last:border-0">
                    <span>{inv.invoiceNumber} <span className="text-xs text-gray-400">{date(inv.invoiceDate)}</span></span>
                    <b>{money(inv.balanceAmount)}</b>
                  </div>
                ))}
              </Section>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}

// ── Dealer chat (same thread the dealer sees in the dealer app) ──────────────────────
export function FieldChat() {
  const [params, setParams] = useSearchParams();
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dealerId, setDealerId] = useState(params.get('dealer') || '');
  const [dealers, setDealers] = useState([]);

  const loadThreads = useCallback(() => fieldService.threads().then((r) => setThreads(r?.data || [])).finally(() => setLoading(false)), []);
  useEffect(() => { loadThreads(); fieldService.dealers({ limit: 50 }).then((r) => setDealers(r?.data || [])).catch(() => {}); }, [loadThreads]);
  useEffect(() => { if (params.get('dealer')) { setDealerId(params.get('dealer')); params.delete('dealer'); setParams(params, { replace: true }); } }, [params, setParams]);

  if (dealerId) return <ChatThread dealerId={dealerId} onBack={() => { setDealerId(''); loadThreads(); }} />;
  const withoutThread = dealers.filter((d) => !threads.some((t) => String(t.dealerId) === String(d._id)));
  return (
    <div>
      {loading ? <Skeleton active /> : (
        <List
          dataSource={threads}
          locale={{ emptyText: <Nothing text="No conversations yet" /> }}
          renderItem={(t) => (
            <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2 cursor-pointer" onClick={() => setDealerId(String(t.dealerId))}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b className="truncate">{t.businessName}</b>{t.unread > 0 && <Tag color="red">{t.unread} new</Tag>}</div>
                <div className="truncate text-xs text-gray-500">{t.lastSenderRole === 'executive' ? 'You: ' : ''}{t.lastMessage}</div>
              </div>
              <span className="text-[11px] text-gray-400">{dateTime(t.lastAt)}</span>
            </List.Item>
          )}
        />
      )}
      {withoutThread.length > 0 && (
        <Section title="Start a conversation">
          <div className="flex flex-wrap gap-2">{withoutThread.slice(0, 20).map((d) => <Button key={d._id} size="small" onClick={() => setDealerId(d._id)}>{d.businessName}</Button>)}</div>
        </Section>
      )}
    </div>
  );
}

function ChatThread({ dealerId, onBack }) {
  const [messages, setMessages] = useState([]);
  const [dealer, setDealer] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottom = useRef(null);
  const load = useCallback(() => fieldService.messages(dealerId).then((r) => { setMessages(r?.data || []); setDealer(r?.dealer || null); }), [dealerId]);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible') load().catch(() => {}); }, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await fieldService.sendMessage(dealerId, body);
      setText('');
      await load();
    } catch (e) {
      message.error(e.message);
    } finally { setSending(false); }
  };
  return (
    <div className="flex h-[calc(100vh-180px)] flex-col">
      <div className="mb-2 flex items-center gap-2">
        <Button size="small" onClick={onBack}>All chats</Button>
        <b className="truncate">{dealer?.businessName}</b>
        {dealer?.mobile && <Button size="small" icon={<PhoneOutlined />} href={`tel:${dealer.mobile}`} />}
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto rounded-xl bg-white p-3">
        {messages.length === 0 && <Nothing text="No messages yet" />}
        {messages.map((m) => (
          <div key={m._id} className={`flex ${m.senderRole === 'executive' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.senderRole === 'executive' ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-800'}`}>
              <div className="whitespace-pre-wrap">{m.body}</div>
              <div className={`mt-0.5 text-[10px] ${m.senderRole === 'executive' ? 'text-orange-100' : 'text-gray-400'}`}>{dateTime(m.createdAt)}</div>
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <div className="mt-2 flex gap-2">
        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" onPressEnter={(e) => { if (!e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button type="primary" icon={<SendOutlined />} loading={sending} onClick={send} aria-label="Send" />
      </div>
    </div>
  );
}
