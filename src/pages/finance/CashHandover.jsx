import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Table, Button, Input, InputNumber, Select, Tag, Card, Row, Col, Statistic, Tabs, DatePicker, Empty, Popconfirm, message,
} from 'antd';
import { ReloadOutlined, CheckCircleOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';
import { useAuth } from '../../context/AuthContext.jsx';

const { RangePicker } = DatePicker;

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmtTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const STATUS = {
  pending_accountant: { color: 'orange', label: 'Waiting for accountant' },
  otp_sent: { color: 'blue', label: 'OTP sent' },
  completed: { color: 'green', label: 'Completed' },
  cancelled: { color: 'default', label: 'Cancelled' },
  rejected: { color: 'volcano', label: 'Rejected' },
  expired: { color: 'red', label: 'Expired' },
};
const StatusTag = ({ status }) => <Tag color={STATUS[status]?.color}>{STATUS[status]?.label || status}</Tag>;

// mm:ss left until `until`, ticking every second
const Countdown = ({ until }) => {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));
  return <span>{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</span>;
};

// Receipt vouchers a handover covers (FIFO, recorded when the request was created)
const ReceiptsTable = ({ receipts = [], total }) => (
  <Table
    size="small" rowKey={(r) => `${r.paymentId}`} dataSource={receipts} pagination={false} scroll={{ x: 700 }}
    columns={[
      { title: 'Receipt #', dataIndex: 'paymentNumber', render: (v) => <span className="font-mono text-xs text-blue-600">{v}</span> },
      { title: 'Date', dataIndex: 'paymentDate', render: fmtDate },
      { title: 'Dealer', render: (_, r) => <span>{r.dealerName}{r.dealerCode ? <span className="text-gray-400 text-xs"> ({r.dealerCode})</span> : null}</span> },
      { title: 'Invoice(s)', dataIndex: 'invoices', render: (v) => (v?.length ? v.join(', ') : '—') },
      { title: 'Mode', dataIndex: 'paymentMode', render: (v) => <Tag>{String(v).toUpperCase()}</Tag> },
      { title: 'Receipt amt', dataIndex: 'receiptAmount', align: 'right', render: money },
      { title: 'Covered', dataIndex: 'coveredAmount', align: 'right', render: (v) => <span className="font-semibold">{money(v)}</span> },
    ]}
    summary={() => (
      <Table.Summary.Row>
        <Table.Summary.Cell index={0} colSpan={6} align="right"><b>Total ({receipts.length} receipt{receipts.length === 1 ? '' : 's'})</b></Table.Summary.Cell>
        <Table.Summary.Cell index={1} align="right"><b>{money(total ?? receipts.reduce((s, r) => s + r.coveredAmount, 0))}</b></Table.Summary.Cell>
      </Table.Summary.Row>
    )}
  />
);

const handoverColumns = [
  { title: 'Handover #', dataIndex: 'handoverNumber', render: (v) => <span className="font-mono text-xs text-blue-600">{v}</span> },
  { title: 'Sales Executive', dataIndex: ['salesExecutive', 'name'] },
  { title: 'Accountant', dataIndex: ['accountant', 'name'] },
  { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v) => <span className="font-semibold">{money(v)}</span> },
  { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
  { title: 'Created', dataIndex: 'createdAt', render: fmtTime },
  { title: 'Completed', dataIndex: 'completedAt', render: fmtTime },
  { title: 'Note', dataIndex: 'rejectReason', render: (v) => v || '' },
];

// ───────────── Sales Executive side ─────────────
const ExecutiveSection = ({ summary, onChanged }) => {
  const [accountants, setAccountants] = useState([]);
  const [accountant, setAccountant] = useState(undefined);
  const [amount, setAmount] = useState(null);
  const [creating, setCreating] = useState(false);
  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState([]);
  const [busyId, setBusyId] = useState('');

  const loadPending = useCallback(() => {
    financeService.getMyPendingHandovers().then((r) => { if (r.success) setPending(r.data); }).catch(() => {});
  }, []);
  useEffect(() => {
    loadPending();
    const t = setInterval(() => { loadPending(); onChanged(); }, 10000);
    return () => clearInterval(t);
  }, [loadPending]);

  const loadHistory = useCallback(async (page = pagination.current, pageSize = pagination.pageSize) => {
    setLoading(true);
    try {
      const res = await financeService.getCashHandovers({ page, limit: pageSize });
      if (res.success) {
        setHistory(res.data);
        setPagination({ current: page, pageSize, total: res.pagination?.totalItems || 0 });
      }
    } catch (err) { message.error(err.message); }
    finally { setLoading(false); }
  }, [pagination.current, pagination.pageSize]);

  useEffect(() => {
    financeService.getHandoverAccountants().then((r) => { if (r.success) setAccountants(r.data); }).catch(() => {});
    loadHistory(1);
  }, []);

  const available = summary?.available ?? 0;

  const create = async () => {
    if (!accountant) { message.error('Choose an accountant.'); return; }
    setCreating(true);
    try {
      const res = await financeService.createCashHandover({ accountant, amount: amount ?? available });
      if (res.success) {
        message.success(res.message);
        setAmount(null);
        await loadHistory(1); loadPending(); onChanged();
      }
    } catch (err) { message.error(err.message); }
    finally { setCreating(false); }
  };

  const act = async (id, fn, okMessage) => {
    setBusyId(id);
    try {
      const res = await fn();
      if (res.success) { message.success(okMessage || res.message); await loadHistory(); loadPending(); onChanged(); }
    } catch (err) { message.error(err.message); }
    finally { setBusyId(''); }
  };


  return (
    <div className="space-y-4">
      <Row gutter={12}>
        <Col xs={24} md={8}><Card size="small"><Statistic title="Cash in Hand" value={money(summary?.cashInHand)} valueStyle={{ color: '#d46b08' }} /></Card></Col>
        <Col xs={12} md={8}><Card size="small"><Statistic title="Pending Handover" value={money(summary?.reserved)} /></Card></Col>
        <Col xs={12} md={8}><Card size="small"><Statistic title="Available to Hand Over" value={money(available)} valueStyle={{ color: '#389e0d' }} /></Card></Col>
      </Row>

      <Card size="small" title="Hand over cash to accountant">
        <div className="flex flex-wrap gap-2 items-center">
          <Select
            className="w-64" placeholder="Choose accountant" value={accountant} onChange={setAccountant}
            showSearch optionFilterProp="label"
            options={accountants.map((a) => ({ value: a._id, label: a.name }))}
            notFoundContent="No accountant available"
          />
          <InputNumber
            className="w-44" min={0.01} max={available} precision={2} prefix="₹"
            placeholder={`Amount (${money(available)})`} value={amount} onChange={setAmount}
          />
          <Button type="primary" loading={creating} disabled={available <= 0 || !accountant} onClick={create}>Handover Cash</Button>
        </div>
        <div className="text-xs text-gray-500 mt-2">
          Give the cash to the accountant. They will send you an OTP here. Tell it to them to complete the handover. The cash stays in your hand until they enter it.
        </div>
      </Card>

      {pending.length > 0 && (
        <Card size="small" title="My pending handovers">
          <div className="space-y-2">
            {pending.map((h) => (
              <div key={h._id} className="flex flex-wrap items-center gap-3 p-2 bg-gray-50 rounded border border-gray-100">
                <span className="font-mono text-xs text-blue-600">{h.handoverNumber}</span>
                <span className="font-semibold">{money(h.amount)}</span>
                <span className="text-gray-500 text-sm">to {h.accountant?.name}</span>
                <StatusTag status={h.status} />
                {h.status === 'otp_sent' && h.otp ? (
                  <div className="flex items-center gap-3 px-3 py-1 bg-white rounded border border-blue-200">
                    <div>
                      <div className="text-xs text-gray-500">Tell this OTP to {h.accountant?.name}</div>
                      <div className="text-3xl font-bold tracking-[0.4em] text-blue-700">{h.otp}</div>
                    </div>
                    <div className="text-xs text-gray-500">
                      Expires in <b><Countdown until={h.otpExpiresAt} /></b><br />Wrong tries {h.attempts}/{h.maxAttempts}
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-gray-500">Waiting for accountant to send OTP</span>
                )}
                <Popconfirm title="Cancel this handover?" onConfirm={() => act(h._id, () => financeService.cancelCashHandover(h._id))}>
                  <Button size="small" danger loading={busyId === h._id}>Cancel</Button>
                </Popconfirm>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card size="small" title="My handovers" extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => { loadHistory(); onChanged(); }}>Refresh</Button>}>
        <Table
          size="small" rowKey="_id" loading={loading} dataSource={history} scroll={{ x: 800 }}
          columns={handoverColumns.filter((c) => c.title !== 'Sales Executive')}
          pagination={{ ...pagination, showSizeChanger: false }}
          onChange={(p) => loadHistory(p.current, p.pageSize)}
        />
      </Card>
    </div>
  );
};

// ───────────── Accountant side ─────────────
const AccountantSection = ({ salesExecutives, onChanged }) => {
  const [incoming, setIncoming] = useState([]);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 15, total: 0 });
  const [filters, setFilters] = useState({ salesExecutive: undefined, status: undefined, range: null });
  const [loading, setLoading] = useState(false);
  const [bank, setBank] = useState([]);
  const [bankStatus, setBankStatus] = useState('pending');
  const [verifyingId, setVerifyingId] = useState('');
  const [otpInputs, setOtpInputs] = useState({});
  const [busyId, setBusyId] = useState('');
  const rejectReason = useRef('');

  const act = async (key, fn) => {
    setBusyId(key);
    try {
      const res = await fn();
      if (res.success) { message.success(res.message); loadIncoming(); loadAll(1, pagination.pageSize); onChanged(); }
    } catch (err) { message.error(err.message); loadIncoming(); }
    finally { setBusyId(''); }
  };

  const loadIncoming = useCallback(() => {
    financeService.getIncomingHandovers().then((r) => { if (r.success) setIncoming(r.data); }).catch(() => {});
  }, []);

  const loadAll = useCallback(async (page = 1, pageSize = 15) => {
    setLoading(true);
    try {
      const res = await financeService.getCashHandovers({
        page, limit: pageSize,
        salesExecutive: filters.salesExecutive, status: filters.status,
        dateFrom: filters.range?.[0]?.format('YYYY-MM-DD'), dateTo: filters.range?.[1]?.format('YYYY-MM-DD'),
      });
      if (res.success) { setRows(res.data); setPagination({ current: page, pageSize, total: res.pagination?.totalItems || 0 }); }
    } catch (err) { message.error(err.message); }
    finally { setLoading(false); }
  }, [filters]);

  const loadBank = useCallback(() => {
    financeService.getPendingBankReceipts({ status: bankStatus }).then((r) => { if (r.success) setBank(r.data); }).catch(() => {});
  }, [bankStatus]);

  useEffect(() => { loadIncoming(); const t = setInterval(loadIncoming, 15000); return () => clearInterval(t); }, [loadIncoming]);
  useEffect(() => { loadAll(1, pagination.pageSize); }, [loadAll]);
  useEffect(() => { loadBank(); }, [loadBank]);

  const verify = async (id) => {
    setVerifyingId(id);
    try {
      const res = await financeService.verifyBankReceipt(id, {});
      if (res.success) { message.success(res.message); loadBank(); }
    } catch (err) { message.error(err.message); }
    finally { setVerifyingId(''); }
  };

  const items = [
    {
      key: 'incoming',
      label: `Pending handovers to me${incoming.length ? ` (${incoming.length})` : ''}`,
      children: incoming.length === 0 ? <Empty description="No cash handovers waiting for you" /> : (
        <div className="space-y-3">
          {incoming.map((h) => (
            <Card size="small" key={h._id}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div>
                  <div className="text-sm font-semibold">{h.salesExecutive?.name}</div>
                  <div className="text-xs text-gray-500">{h.handoverNumber} · requested {fmtTime(h.createdAt)}</div>
                </div>
                <div className="text-xl font-bold text-orange-600">{money(h.amount)}</div>
                <StatusTag status={h.status} />
                {h.status === 'otp_sent' && h.otpExpiresAt && (
                  <span className="text-xs text-gray-500">OTP expires in <b><Countdown until={h.otpExpiresAt} /></b> · tries {h.attempts}/{h.maxAttempts}</span>
                )}
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <Button
                    type={h.status === 'otp_sent' ? 'default' : 'primary'} loading={busyId === `s${h._id}`}
                    onClick={() => act(`s${h._id}`, () => financeService.sendHandoverOtp(h._id))}
                  >
                    {h.status === 'otp_sent' ? 'Resend OTP' : 'Send OTP'}
                  </Button>
                  {h.status === 'otp_sent' && (
                    <>
                      <Input
                        className="w-32" inputMode="numeric" maxLength={6} placeholder="Enter OTP"
                        value={otpInputs[h._id] || ''}
                        onChange={(e) => setOtpInputs((p) => ({ ...p, [h._id]: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                        onPressEnter={() => (otpInputs[h._id] || '').length === 6 && act(`v${h._id}`, () => financeService.verifyCashHandover(h._id, otpInputs[h._id]))}
                      />
                      <Button
                        type="primary" icon={<CheckCircleOutlined />} loading={busyId === `v${h._id}`}
                        disabled={(otpInputs[h._id] || '').length !== 6}
                        onClick={() => act(`v${h._id}`, () => financeService.verifyCashHandover(h._id, otpInputs[h._id]))}
                      >
                        Verify
                      </Button>
                    </>
                  )}
                  <Popconfirm
                    title="Reject this handover?"
                    description={<Input placeholder="Reason (optional)" onChange={(e) => { rejectReason.current = e.target.value; }} />}
                    onOpenChange={(open) => { if (open) rejectReason.current = ''; }}
                    onConfirm={() => act(`r${h._id}`, () => financeService.rejectCashHandover(h._id, rejectReason.current))}
                  >
                    <Button danger loading={busyId === `r${h._id}`}>Reject</Button>
                  </Popconfirm>
                </div>
              </div>
              <div className="text-xs text-gray-500 mt-2 mb-1">
                Receipt vouchers covered by this handover. The OTP goes to {h.salesExecutive?.name}'s app, ask them for it after you receive the cash.
              </div>
              <ReceiptsTable receipts={h.receipts} total={h.receiptsTotal} />
            </Card>
          ))}
        </div>
      ),
    },
    {
      key: 'balances',
      label: 'Cash in hand by executive',
      children: (
        <Table
          size="small" rowKey={(r) => r.salesExecutive._id} dataSource={salesExecutives} pagination={false}
          columns={[
            { title: 'Sales Executive', dataIndex: ['salesExecutive', 'name'] },
            { title: 'Collected (cash)', dataIndex: 'totalCollected', align: 'right', render: money },
            { title: 'Handed over', dataIndex: 'totalHandedOver', align: 'right', render: money },
            { title: 'Cash in hand', dataIndex: 'cashInHand', align: 'right', render: (v) => <span className="font-semibold text-orange-600">{money(v)}</span> },
            { title: 'Pending handover', dataIndex: 'reserved', align: 'right', render: money },
          ]}
        />
      ),
    },
    {
      key: 'all',
      label: 'All handovers',
      children: (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Select
              allowClear className="w-52" placeholder="Sales executive" value={filters.salesExecutive}
              onChange={(v) => setFilters((f) => ({ ...f, salesExecutive: v }))} showSearch optionFilterProp="label"
              options={salesExecutives.map((s) => ({ value: s.salesExecutive._id, label: s.salesExecutive.name }))}
            />
            <Select
              allowClear className="w-40" placeholder="Status" value={filters.status}
              onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
              options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))}
            />
            <RangePicker value={filters.range} onChange={(range) => setFilters((f) => ({ ...f, range }))} />
            <Button icon={<ReloadOutlined />} onClick={() => { loadAll(1, pagination.pageSize); loadIncoming(); onChanged(); }}>Refresh</Button>
          </div>
          <Table
            size="small" rowKey="_id" loading={loading} dataSource={rows} columns={handoverColumns} scroll={{ x: 900 }}
            pagination={{ ...pagination, showSizeChanger: false }}
            onChange={(p) => loadAll(p.current, p.pageSize)}
          />
        </div>
      ),
    },
    {
      key: 'bank',
      label: 'Bank receipts to verify',
      children: (
        <div className="space-y-3">
          <Select
            className="w-40" value={bankStatus} onChange={setBankStatus}
            options={[{ value: 'pending', label: 'Pending' }, { value: 'verified', label: 'Verified' }]}
          />
          <Table
            size="small" rowKey="_id" dataSource={bank} scroll={{ x: 900 }} pagination={{ pageSize: 15 }}
            columns={[
              { title: 'Receipt #', dataIndex: 'paymentNumber', render: (v) => <span className="font-mono text-xs text-blue-600">{v}</span> },
              { title: 'Date', dataIndex: 'paymentDate', render: fmtTime },
              { title: 'Dealer', dataIndex: ['dealer', 'businessName'] },
              { title: 'Sales Executive', dataIndex: ['collectedBy', 'name'] },
              { title: 'Mode', dataIndex: 'paymentMode', render: (v) => <Tag>{String(v).toUpperCase()}</Tag> },
              { title: 'UTR', dataIndex: 'transactionRef', render: (v) => <span className="font-mono text-xs">{v}</span> },
              { title: 'Bank account', dataIndex: ['bankAccount', 'accountName'] },
              { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v) => <span className="font-semibold">{money(v)}</span> },
              bankStatus === 'pending'
                ? {
                  title: '', width: 90,
                  render: (_, r) => (
                    <Popconfirm title="Mark this bank receipt as verified?" onConfirm={() => verify(r._id)}>
                      <Button size="small" type="primary" loading={verifyingId === r._id}>Verify</Button>
                    </Popconfirm>
                  ),
                }
                : { title: 'Verified by', render: (_, r) => `${r.bankVerification?.verifiedBy?.name || ''} ${r.bankVerification?.verifiedAt ? `· ${fmtTime(r.bankVerification.verifiedAt)}` : ''}` },
            ]}
          />
        </div>
      ),
    },
  ];

  return <Tabs items={items} />;
};

const CashHandover = () => {
  const { hasPermission } = useAuth();
  const isExecutive = hasPermission('cash.handover');
  const isAccountant = hasPermission('finance.management');
  const [summary, setSummary] = useState(null);

  const loadSummary = useCallback(() => {
    financeService.getCashSummary().then((r) => { if (r.success) setSummary(r.data); }).catch(() => {});
  }, []);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Cash Handover</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {isAccountant && !isExecutive
            ? 'Review cash handover requests, send the OTP, enter it to receive the cash, and verify bank receipts'
            : 'Hand over the cash you collected to an accountant'}
        </p>
      </div>
      {isExecutive && <ExecutiveSection summary={summary?.mine} onChanged={loadSummary} />}
      {isAccountant && <AccountantSection salesExecutives={summary?.salesExecutives || []} onChanged={loadSummary} />}
    </div>
  );
};

export default CashHandover;
