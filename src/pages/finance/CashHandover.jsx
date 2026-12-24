import { useState, useEffect, useCallback } from 'react';
import {
  Table, Button, Input, InputNumber, Select, Tag, Card, Row, Col, Statistic, Tabs, DatePicker, Empty, Popconfirm, message,
} from 'antd';
import { ReloadOutlined, CheckCircleOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';
import { useAuth } from '../../context/AuthContext.jsx';

const { RangePicker } = DatePicker;

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmtTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const STATUS = {
  pending_otp: { color: 'orange', label: 'Pending OTP' },
  completed: { color: 'green', label: 'Completed' },
  cancelled: { color: 'default', label: 'Cancelled' },
  expired: { color: 'red', label: 'Expired' },
};
const StatusTag = ({ status }) => <Tag color={STATUS[status]?.color}>{STATUS[status]?.label || status}</Tag>;

const handoverColumns = [
  { title: 'Handover #', dataIndex: 'handoverNumber', render: (v) => <span className="font-mono text-xs text-blue-600">{v}</span> },
  { title: 'Sales Executive', dataIndex: ['salesExecutive', 'name'] },
  { title: 'Accountant', dataIndex: ['accountant', 'name'] },
  { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v) => <span className="font-semibold">{money(v)}</span> },
  { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
  { title: 'Created', dataIndex: 'createdAt', render: fmtTime },
  { title: 'Completed', dataIndex: 'completedAt', render: fmtTime },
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
  const [otpInputs, setOtpInputs] = useState({});
  const [busyId, setBusyId] = useState('');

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
        await loadHistory(1); onChanged();
      }
    } catch (err) { message.error(err.message); }
    finally { setCreating(false); }
  };

  const act = async (id, fn, okMessage) => {
    setBusyId(id);
    try {
      const res = await fn();
      if (res.success) { message.success(okMessage || res.message); await loadHistory(); onChanged(); }
    } catch (err) { message.error(err.message); }
    finally { setBusyId(''); }
  };

  const openRows = history.filter((h) => h.status === 'pending_otp' || h.status === 'expired').slice(0, 5);
  const live = (h) => h.status === 'pending_otp' && new Date(h.otpExpiresAt).getTime() > Date.now();

  return (
    <div className="space-y-4">
      <Row gutter={12}>
        <Col xs={24} md={8}><Card size="small"><Statistic title="Cash in Hand" value={money(summary?.cashInHand)} valueStyle={{ color: '#d46b08' }} /></Card></Col>
        <Col xs={12} md={8}><Card size="small"><Statistic title="Waiting for OTP" value={money(summary?.reserved)} /></Card></Col>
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
          The accountant sees an OTP on their Cash Handover page. Ask them for it and enter it below. The cash stays in your hand until you do.
        </div>
      </Card>

      {openRows.length > 0 && (
        <Card size="small" title="Enter OTP to complete">
          <div className="space-y-2">
            {openRows.map((h) => (
              <div key={h._id} className="flex flex-wrap items-center gap-2 p-2 bg-gray-50 rounded border border-gray-100">
                <span className="font-mono text-xs text-blue-600">{h.handoverNumber}</span>
                <span className="font-semibold">{money(h.amount)}</span>
                <span className="text-gray-500 text-sm">to {h.accountant?.name}</span>
                <StatusTag status={h.status} />
                <span className="text-xs text-gray-400">{h.status === 'pending_otp' ? `OTP valid until ${fmtTime(h.otpExpiresAt)}` : 'OTP expired'}</span>
                {live(h) && (
                  <>
                    <Input
                      className="w-32" inputMode="numeric" maxLength={6} placeholder="6-digit OTP"
                      value={otpInputs[h._id] || ''}
                      onChange={(e) => setOtpInputs((p) => ({ ...p, [h._id]: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                      onPressEnter={() => (otpInputs[h._id] || '').length === 6 && act(h._id, () => financeService.verifyCashHandover(h._id, otpInputs[h._id]))}
                    />
                    <Button
                      type="primary" icon={<CheckCircleOutlined />} loading={busyId === h._id}
                      disabled={(otpInputs[h._id] || '').length !== 6}
                      onClick={() => act(h._id, () => financeService.verifyCashHandover(h._id, otpInputs[h._id]))}
                    >
                      Confirm
                    </Button>
                  </>
                )}
                <Button size="small" loading={busyId === h._id} onClick={() => act(h._id, () => financeService.regenerateHandoverOtp(h._id))}>New OTP</Button>
                {h.status === 'pending_otp' && (
                  <Popconfirm title="Cancel this handover?" onConfirm={() => act(h._id, () => financeService.cancelCashHandover(h._id))}>
                    <Button size="small" danger>Cancel</Button>
                  </Popconfirm>
                )}
                {live(h) && <span className="text-xs text-gray-400">Attempts used {h.attempts}/{h.maxAttempts}</span>}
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
        <Row gutter={[12, 12]}>
          {incoming.map((h) => (
            <Col xs={24} md={12} lg={8} key={h._id}>
              <Card size="small">
                <div className="text-sm font-semibold">{h.salesExecutive?.name}</div>
                <div className="text-xs text-gray-500 mb-2">{h.handoverNumber} · {money(h.amount)}</div>
                <div className="text-xs text-gray-500">OTP (tell it to the executive after you receive the cash)</div>
                <div className="text-3xl font-bold tracking-[0.4em] text-blue-700 my-1">{h.otp || '------'}</div>
                <div className="text-xs text-gray-400">Valid until {fmtTime(h.otpExpiresAt)}</div>
              </Card>
            </Col>
          ))}
        </Row>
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
            { title: 'Waiting for OTP', dataIndex: 'reserved', align: 'right', render: money },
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
            ? 'Receive cash from sales executives with an OTP, see their cash in hand and verify bank receipts'
            : 'Hand over the cash you collected to an accountant'}
        </p>
      </div>
      {isExecutive && <ExecutiveSection summary={summary?.mine} onChanged={loadSummary} />}
      {isAccountant && <AccountantSection salesExecutives={summary?.salesExecutives || []} onChanged={loadSummary} />}
    </div>
  );
};

export default CashHandover;
