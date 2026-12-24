import { useState, useEffect, useMemo, useRef } from 'react';
import { Table, Button, Input, InputNumber, Select, Tag, Card, Alert, Result, message } from 'antd';
import { SearchOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';
import { createIdempotencyKey } from '../../config/api.js';

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');

const BANK_METHODS = [
  { value: 'upi', label: 'UPI' },
  { value: 'neft', label: 'NEFT / IMPS' },
  { value: 'rtgs', label: 'RTGS' },
];

let lineSeq = 0;
const newLine = (mode = 'cash') => ({ key: `l${++lineSeq}`, mode, amount: null, bankAccount: undefined, method: 'neft', utr: '' });

const itemColumns = [
  { title: 'Product', dataIndex: 'productName', render: (v, r) => (<span>{v}{r.productCode ? <span className="text-gray-400 text-xs ml-1">({r.productCode})</span> : null}</span>) },
  { title: 'Qty', dataIndex: 'quantity', width: 70, align: 'right' },
  { title: 'Unit', dataIndex: 'unit', width: 70 },
  { title: 'Rate', dataIndex: 'rate', width: 100, align: 'right', render: money },
  { title: 'Amount', dataIndex: 'totalAmount', width: 110, align: 'right', render: money },
];

const SeReceiptEntry = () => {
  const [mobile, setMobile] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [dealer, setDealer] = useState(null);
  const [matches, setMatches] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [expandedKeys, setExpandedKeys] = useState([]);
  const [lines, setLines] = useState([newLine('cash')]);
  const [remarks, setRemarks] = useState('');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const idemRef = useRef({ payload: '', key: '' });

  useEffect(() => {
    financeService.getReceiptBankAccounts().then((r) => { if (r.success) setBankAccounts(r.data); }).catch(() => {});
  }, []);

  const reset = () => {
    setMobile(''); setDealer(null); setMatches([]); setInvoices([]); setSelectedKeys([]); setExpandedKeys([]);
    setLines([newLine('cash')]); setRemarks(''); setLookupError(''); setResult(null);
  };

  const search = async (dealerId) => {
    if (mobile.length !== 10) return;
    setSearching(true); setLookupError(''); setResult(null);
    try {
      const res = await financeService.lookupReceiptDealer({ mobile, ...(dealerId ? { dealerId } : {}) });
      const data = res.data || {};
      setMatches(data.matches || []);
      setDealer(data.dealer || null);
      setInvoices(data.invoices || []);
      setSelectedKeys([]); setExpandedKeys([]);
    } catch (err) {
      setDealer(null); setMatches([]); setInvoices([]); setSelectedKeys([]);
      setLookupError(err.message || 'Dealer not found.');
    } finally { setSearching(false); }
  };

  const selectedInvoices = useMemo(() => invoices.filter((i) => selectedKeys.includes(i._id)), [invoices, selectedKeys]);
  const outstanding = round2(selectedInvoices.reduce((s, i) => s + Number(i.balanceAmount || 0), 0));
  const entered = round2(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0));
  const remaining = round2(outstanding - entered);

  const updateLine = (key, patch) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const validate = () => {
    if (!dealer) return 'Find a dealer first.';
    if (!selectedKeys.length) return 'Select at least one invoice.';
    if (entered <= 0) return 'Enter an amount.';
    if (entered > outstanding + 0.005) return 'Total received is more than the selected invoices\' balance.';
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      if (!(Number(l.amount) > 0)) return `Line ${i + 1}: enter an amount.`;
      if (l.mode === 'bank') {
        if (!l.bankAccount) return `Line ${i + 1}: select the company bank account.`;
        if (!/^[A-Za-z0-9][A-Za-z0-9\-_/ ]{3,49}$/.test(l.utr.trim())) return `Line ${i + 1}: enter a valid UTR / reference number.`;
      }
    }
    return '';
  };

  const save = async () => {
    const problem = validate();
    if (problem) { message.error(problem); return; }
    const payload = {
      dealerId: dealer._id,
      invoices: selectedKeys,
      remarks,
      lines: lines.map((l) => ({
        mode: l.mode,
        amount: round2(l.amount),
        ...(l.mode === 'bank' ? { bankAccount: l.bankAccount, method: l.method, utr: l.utr.trim() } : {}),
      })),
    };
    // Same payload retried (e.g. after a network error) reuses the key, so it cannot post twice.
    const serialized = JSON.stringify(payload);
    if (idemRef.current.payload !== serialized) idemRef.current = { payload: serialized, key: createIdempotencyKey() };

    setSaving(true);
    try {
      const res = await financeService.createSeReceipt(payload, idemRef.current.key);
      if (res.success) {
        setResult(res.data);
        message.success(res.message || 'Receipt recorded.');
      }
    } catch (err) { message.error(err.message || 'Unable to save receipt'); }
    finally { setSaving(false); }
  };

  if (result) {
    return (
      <Result
        status="success"
        title={`Receipt ${result.receiptNumber} recorded`}
        subTitle={`${money(result.total)} received from ${dealer?.businessName || 'dealer'}.${result.dealerOutstanding != null ? ` Dealer outstanding is now ${money(result.dealerOutstanding)}.` : ''}`}
        extra={<Button type="primary" onClick={reset}>New Receipt</Button>}
      >
        <div className="text-sm space-y-1">
          {result.payments.map((p) => (
            <div key={p._id} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-blue-600">{p.paymentNumber}</span>
              <Tag color={p.paymentMode === 'cash' ? 'green' : 'blue'}>{p.paymentMode.toUpperCase()}</Tag>
              <span className="font-semibold">{money(p.amount)}</span>
              {p.transactionRef ? <span className="text-gray-500">UTR {p.transactionRef}</span> : null}
              {p.bankVerification === 'pending' ? <Tag color="orange">Awaiting accountant verification</Tag> : null}
              <span className="text-gray-400 text-xs">{p.allocations.map((a) => `${a.invoiceNumber}: ${money(a.amount)}`).join(', ')}</span>
            </div>
          ))}
          <div className="text-gray-500 pt-2">Cash lines are added to your Cash in Hand until you hand them over to an accountant.</div>
        </div>
      </Result>
    );
  }

  const invoiceColumns = [
    { title: 'Invoice #', dataIndex: 'invoiceNumber', render: (v) => <span className="font-mono text-xs font-semibold text-blue-600">{v}</span> },
    { title: 'Date', dataIndex: 'invoiceDate', width: 95, render: fmtDate },
    { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: money },
    { title: 'Paid', dataIndex: 'paidAmount', align: 'right', render: money },
    { title: 'Balance', dataIndex: 'balanceAmount', align: 'right', render: (v) => <span className="font-semibold text-red-600">{money(v)}</span> },
    { title: 'Status', dataIndex: 'paymentStatus', width: 90, render: (s) => <Tag color={s === 'partial' ? 'orange' : 'red'}>{s === 'partial' ? 'Part paid' : 'Unpaid'}</Tag> },
  ];

  return (
    <div className="space-y-4">
      <Card size="small" title="Find dealer by mobile number">
        <div className="flex flex-wrap gap-2 items-center">
          <Input
            className="w-56" inputMode="numeric" maxLength={10} placeholder="10-digit mobile number"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
            onPressEnter={() => search()}
            allowClear
          />
          <Button type="primary" icon={<SearchOutlined />} disabled={mobile.length !== 10} loading={searching} onClick={() => search()}>
            Search
          </Button>
          {(dealer || lookupError) && <Button onClick={reset}>Clear</Button>}
        </div>
        {lookupError && <Alert className="mt-3" type="warning" showIcon message={lookupError} />}
        {matches.length > 1 && (
          <div className="mt-3">
            <div className="text-xs text-gray-500 mb-1">More than one dealer uses this number. Choose one:</div>
            <div className="flex flex-wrap gap-2">
              {matches.map((m) => (
                <Button key={m._id} size="small" onClick={() => search(m._id)}>{m.businessName} ({m.dealerCode})</Button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {dealer && (
        <>
          <Card size="small">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <div className="text-base font-semibold">{dealer.businessName} <span className="text-gray-400 text-xs">{dealer.dealerCode}</span></div>
                <div className="text-xs text-gray-500">{[dealer.ownerName, dealer.mobile, dealer.city].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-gray-500">Total outstanding</div>
                <div className="text-lg font-bold text-red-600">{money(dealer.currentOutstanding)}</div>
              </div>
            </div>
          </Card>

          <Card size="small" title="Unpaid / part-paid invoices">
            <Table
              size="small" rowKey="_id" dataSource={invoices} columns={invoiceColumns} pagination={false}
              scroll={{ x: 700 }}
              locale={{ emptyText: 'No unpaid invoices for this dealer.' }}
              rowSelection={{
                selectedRowKeys: selectedKeys,
                onChange: (keys) => { setSelectedKeys(keys); setExpandedKeys(keys); },
              }}
              expandable={{
                expandedRowKeys: expandedKeys,
                onExpandedRowsChange: (keys) => setExpandedKeys([...keys]),
                expandedRowRender: (inv) => (
                  <Table size="small" rowKey={(r, i) => `${inv._id}-${i}`} dataSource={inv.items || []} columns={itemColumns} pagination={false} />
                ),
              }}
            />
          </Card>

          <Card size="small" title="Payment received">
            <div className="space-y-2">
              {lines.map((l, idx) => (
                <div key={l.key} className="flex flex-wrap items-center gap-2 p-2 bg-gray-50 rounded border border-gray-100">
                  <span className="text-xs text-gray-400 w-5">{idx + 1}.</span>
                  <Select
                    className="w-28" value={l.mode} onChange={(v) => updateLine(l.key, { mode: v })}
                    options={[{ value: 'cash', label: 'Cash' }, { value: 'bank', label: 'Bank' }]}
                  />
                  <InputNumber
                    className="w-40" min={0} precision={2} prefix="₹" placeholder="Amount"
                    value={l.amount} onChange={(v) => updateLine(l.key, { amount: v })}
                  />
                  {remaining > 0 && (
                    <Button size="small" type="link" onClick={() => updateLine(l.key, { amount: round2((Number(l.amount) || 0) + remaining) })}>
                      Fill remaining
                    </Button>
                  )}
                  {l.mode === 'bank' && (
                    <>
                      <Select
                        className="w-56" placeholder="Company bank account" value={l.bankAccount}
                        onChange={(v) => updateLine(l.key, { bankAccount: v })}
                        options={bankAccounts.map((b) => ({ value: b._id, label: `${b.accountName} (${b.bankName} ••${b.accountLast4})` }))}
                      />
                      <Select className="w-32" value={l.method} onChange={(v) => updateLine(l.key, { method: v })} options={BANK_METHODS} />
                      <Input
                        className="w-48" placeholder="UTR / reference no." maxLength={50}
                        value={l.utr} onChange={(e) => updateLine(l.key, { utr: e.target.value })}
                      />
                    </>
                  )}
                  {lines.length > 1 && (
                    <Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} />
                  )}
                </div>
              ))}
              <div className="flex gap-2">
                <Button size="small" icon={<PlusOutlined />} onClick={() => setLines((prev) => [...prev, newLine('cash')])} disabled={lines.length >= 10}>Add line</Button>
              </div>
            </div>

            <Input.TextArea className="mt-3" rows={2} maxLength={500} placeholder="Remarks (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} />

            <div className={`mt-3 flex flex-wrap justify-end gap-6 text-sm px-3 py-2 rounded ${remaining < -0.005 ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-800'}`}>
              <span>Selected balance: <strong>{money(outstanding)}</strong></span>
              <span>Entered: <strong>{money(entered)}</strong></span>
              <span>Remaining: <strong>{money(remaining)}</strong></span>
            </div>

            <div className="mt-3 flex justify-end">
              <Button type="primary" size="large" loading={saving} onClick={save}
                disabled={!selectedKeys.length || entered <= 0 || entered > outstanding + 0.005}>
                Save Receipt
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};

export default SeReceiptEntry;
