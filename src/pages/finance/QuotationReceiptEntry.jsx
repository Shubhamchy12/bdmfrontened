import { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, Button, Input, InputNumber, Select, Tag, Alert, Result, message } from 'antd';
import { SearchOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';

// Accountant takes a customer payment against an accepted quotation:
// enter the customer's mobile → pick the quotation → amount fills with the balance → save.
const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');

const BANK_METHODS = [
  { value: 'upi', label: 'UPI' },
  { value: 'neft', label: 'NEFT / IMPS' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'cheque', label: 'Cheque' },
];

let lineSeq = 0;
const newLine = (amount = null) => ({ key: `q${++lineSeq}`, mode: 'cash', amount, bankAccount: undefined, method: 'upi', utr: '' });

const QuotationReceiptEntry = ({ prefill = null, onSaved }) => {
  const [mobile, setMobile] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [quotations, setQuotations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [lines, setLines] = useState([newLine()]);
  const [remarks, setRemarks] = useState('');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    financeService.getBankAccounts().then((r) => { if (r.success) setBankAccounts(r.data || []); }).catch(() => {});
  }, []);

  const selected = useMemo(() => quotations.find((q) => q._id === selectedId) || null, [quotations, selectedId]);
  const balance = round2(selected?.balanceAmount || 0);
  const entered = round2(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0));
  const remaining = round2(balance - entered);

  const pick = (q) => {
    setSelectedId(q?._id || null);
    setLines([newLine(q ? round2(q.balanceAmount) : null)]); // amount fills with the full balance
  };

  const search = useCallback(async (number, preferId) => {
    const value = String(number || '').replace(/\D/g, '').slice(-10);
    if (value.length !== 10) return;
    setSearching(true); setLookupError(''); setResult(null);
    try {
      const res = await financeService.lookupQuotationReceipt(value);
      const list = (res.data || []).filter((q) => q.balanceAmount > 0.004);
      setQuotations(res.data || []);
      const preferred = list.find((q) => q._id === preferId) || (list.length === 1 ? list[0] : null);
      pick(preferred);
      if (!list.length) setLookupError('Is number ki sabhi accepted quotations ka payment ho chuka hai.');
    } catch (err) {
      setQuotations([]); pick(null);
      setLookupError(err.message || 'No accepted quotation found for this mobile number.');
    } finally { setSearching(false); }
  }, []);

  // "Receive" clicked in the list below: fill the mobile and load that quotation.
  useEffect(() => {
    if (!prefill?.mobile) return;
    const value = String(prefill.mobile).replace(/\D/g, '').slice(-10);
    setMobile(value);
    search(value, prefill.quotationId);
  }, [prefill, search]);

  const reset = () => {
    setMobile(''); setQuotations([]); pick(null); setRemarks(''); setLookupError(''); setResult(null);
  };

  const updateLine = (key, patch) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const validate = () => {
    if (!selected) return 'Select a quotation.';
    if (entered <= 0) return 'Enter an amount.';
    if (entered > balance + 0.005) return `Amount is more than the balance ${money(balance)}.`;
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
    setSaving(true);
    try {
      const res = await financeService.createQuotationReceipt({
        quotationId: selected._id,
        remarks,
        lines: lines.map((l) => ({
          mode: l.mode,
          amount: round2(l.amount),
          ...(l.mode === 'bank' ? { bankAccount: l.bankAccount, method: l.method, utr: l.utr.trim() } : {}),
        })),
      });
      if (res.success) {
        setResult({ ...res.data, party: selected.customerName || selected.dealerName });
        message.success(res.message || 'Payment recorded.');
        onSaved?.();
      }
    } catch (err) { message.error(err.message || 'Unable to save payment'); }
    finally { setSaving(false); }
  };

  if (result) {
    return (
      <div className="rounded-xl border border-green-200 bg-white">
        <Result
          status="success"
          title={`${money(result.total)} received against ${result.quotationNumber}`}
          subTitle={`${result.party || 'Customer'} · Total received ${money(result.receivedAmount)} · Balance ${money(result.balanceAmount)}`}
          extra={<Button type="primary" onClick={reset}>New Payment</Button>}
        >
          <div className="space-y-1 text-sm">
            {result.vouchers.map((v) => (
              <div key={v._id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-blue-600">{v.voucherNumber}</span>
                <Tag color={v.paymentMode === 'cash' ? 'green' : 'blue'}>{String(v.paymentMode).toUpperCase()}</Tag>
                <span className="font-semibold">{money(v.amount)}</span>
                {v.transactionRef ? <span className="text-gray-500">UTR {v.transactionRef}</span> : null}
              </div>
            ))}
          </div>
        </Result>
      </div>
    );
  }

  const columns = [
    { title: 'Quotation No.', dataIndex: 'quotationNumber', render: (v) => <span className="font-mono text-xs font-semibold text-blue-600">{v}</span> },
    { title: 'Customer', key: 'customer', render: (_, q) => q.customerName || q.dealerName || '—' },
    { title: 'Date', dataIndex: 'quotationDate', width: 95, render: fmtDate },
    { title: 'Total', dataIndex: 'grandTotal', align: 'right', render: money },
    { title: 'Received', dataIndex: 'receivedAmount', align: 'right', render: (v) => <span className="text-green-700">{money(v)}</span> },
    {
      title: 'Balance', dataIndex: 'balanceAmount', align: 'right',
      render: (v) => (v > 0.004 ? <span className="font-semibold text-red-600">{money(v)}</span> : <Tag color="green" className="mr-0">Fully paid</Tag>),
    },
  ];

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-1 text-base font-semibold text-gray-900">Receive payment against quotation</div>
      <div className="mb-3 text-xs text-gray-500">Customer ka mobile number daaliye. Uski accepted quotation aur pura amount apne aap aa jayega.</div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-56" inputMode="numeric" maxLength={10} placeholder="Customer 10-digit mobile"
          value={mobile}
          onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
          onPressEnter={() => search(mobile)}
          allowClear
        />
        <Button type="primary" icon={<SearchOutlined />} disabled={mobile.length !== 10} loading={searching} onClick={() => search(mobile)}>
          Search
        </Button>
        {(quotations.length > 0 || lookupError) && <Button onClick={reset}>Clear</Button>}
      </div>
      {lookupError && <Alert className="mt-3" type="warning" showIcon message={lookupError} />}

      {quotations.length > 0 && (
        <Table
          className="mt-3"
          size="small" rowKey="_id" dataSource={quotations} columns={columns} pagination={false}
          scroll={{ x: 700 }}
          rowSelection={{
            type: 'radio',
            selectedRowKeys: selectedId ? [selectedId] : [],
            getCheckboxProps: (q) => ({ disabled: !(q.balanceAmount > 0.004) }),
            onChange: (keys) => pick(quotations.find((q) => q._id === keys[0])),
          }}
          onRow={(q) => ({ onClick: () => { if (q.balanceAmount > 0.004) pick(q); }, style: { cursor: 'pointer' } })}
        />
      )}

      {selected && (
        <div className="mt-4 border-t border-gray-100 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-gray-800">
              Payment for {selected.quotationNumber}
              <span className="ml-2 text-xs font-normal text-gray-500">{selected.customerName || selected.dealerName}</span>
            </div>
            <div className="text-sm">Balance: <strong className="text-red-600">{money(balance)}</strong></div>
          </div>

          <div className="space-y-2">
            {lines.map((l, idx) => (
              <div key={l.key} className="flex flex-wrap items-center gap-2 rounded border border-gray-100 bg-gray-50 p-2">
                <span className="w-5 text-xs text-gray-400">{idx + 1}.</span>
                <Select className="w-28" value={l.mode} onChange={(v) => updateLine(l.key, { mode: v })}
                  options={[{ value: 'cash', label: 'Cash' }, { value: 'bank', label: 'Bank' }]} />
                <InputNumber className="w-40" min={0} precision={2} prefix="₹" placeholder="Amount"
                  value={l.amount} onChange={(v) => updateLine(l.key, { amount: v })} />
                {remaining > 0.004 && (
                  <Button size="small" type="link" onClick={() => updateLine(l.key, { amount: round2((Number(l.amount) || 0) + remaining) })}>
                    Fill remaining
                  </Button>
                )}
                {l.mode === 'bank' && (
                  <>
                    <Select className="w-56" placeholder="Company bank account" value={l.bankAccount}
                      onChange={(v) => updateLine(l.key, { bankAccount: v })}
                      options={bankAccounts.map((b) => ({ value: b._id, label: `${b.accountName} (${b.bankName || ''} ••${String(b.accountNumber || '').slice(-4)})` }))} />
                    <Select className="w-32" value={l.method} onChange={(v) => updateLine(l.key, { method: v })} options={BANK_METHODS} />
                    <Input className="w-48" placeholder="UTR / cheque / ref no." maxLength={50}
                      value={l.utr} onChange={(e) => updateLine(l.key, { utr: e.target.value })} />
                  </>
                )}
                {lines.length > 1 && (
                  <Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} />
                )}
              </div>
            ))}
            <Button size="small" icon={<PlusOutlined />} onClick={() => setLines((prev) => [...prev, newLine(remaining > 0 ? remaining : null)])} disabled={lines.length >= 10}>
              Add line (cash + bank split)
            </Button>
          </div>

          <Input.TextArea className="mt-3" rows={2} maxLength={500} placeholder="Remarks (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} />

          <div className={`mt-3 flex flex-wrap justify-end gap-6 rounded px-3 py-2 text-sm ${remaining < -0.005 ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-800'}`}>
            <span>Total: <strong>{money(selected.grandTotal)}</strong></span>
            <span>Already received: <strong>{money(selected.receivedAmount)}</strong></span>
            <span>Now entering: <strong>{money(entered)}</strong></span>
            <span>Balance after: <strong>{money(remaining)}</strong></span>
          </div>

          <div className="mt-3 flex justify-end">
            <Button type="primary" size="large" loading={saving} onClick={save} disabled={entered <= 0 || entered > balance + 0.005}>
              Save Receipt
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuotationReceiptEntry;
