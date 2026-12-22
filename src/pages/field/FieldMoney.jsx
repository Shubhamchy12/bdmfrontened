import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, DatePicker, Drawer, Form, Input, InputNumber, List, Select, Segmented, Tag, message } from 'antd';
import { CameraOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import CameraCapture from '../../components/field/CameraCapture.jsx';
import { getPosition, newRef, retryNetwork } from '../../utils/fieldDevice.js';
import { date, imageUrl, money, Nothing, Section, Stat, uploadPhoto } from './fieldUi.jsx';

const EXPENSE_CATEGORIES = ['travel', 'fuel', 'food', 'lodging', 'phone', 'courier', 'marketing', 'loading', 'unloading', 'vehicle_repair', 'office', 'staff_welfare', 'warehouse', 'miscellaneous'];
const label = (v) => String(v).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const EXPENSE_STATUS = { pending: 'gold', approved: 'blue', rejected: 'red', reimbursed: 'green', cancelled: 'default' };
const COLLECTION_STATUS = { pending: 'gold', confirmed: 'green', bounced: 'red', cancelled: 'default' };

function PhotoField({ value, onChange, title }) {
  const [camera, setCamera] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(value || []).map((p, i) => <img key={i} src={p.url ? imageUrl(p.url) : URL.createObjectURL(p.file)} alt="" className="h-16 w-16 rounded object-cover" />)}
      {(value || []).length < 3 && <Button icon={<CameraOutlined />} onClick={() => setCamera(true)}>{(value || []).length ? 'Add another' : 'Take photo'}</Button>}
      <CameraCapture open={camera} title={title} facing="environment" onCancel={() => setCamera(false)} onCapture={(file) => { onChange([...(value || []), { file }]); setCamera(false); }} />
    </div>
  );
}

async function uploadAll(photos = []) {
  const urls = [];
  for (const p of photos) urls.push(p.url || await uploadPhoto(p.file));
  return urls;
}

// ── Expenses ──────────────────────────────────────────────────────────────────────────
export function FieldExpenses() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const key = useRef(newRef());

  const load = useCallback(() => {
    fieldService.expenses({ status: status === 'all' ? undefined : status, limit: 50 }).then((r) => setRows(r?.data || []));
    fieldService.expenseStats().then((r) => setStats(r?.data || null));
  }, [status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (params.get('new') === '1') { openForm(); params.delete('new'); setParams(params, { replace: true }); } }, [params, setParams]); // eslint-disable-line react-hooks/exhaustive-deps

  function openForm() {
    key.current = newRef();
    form.resetFields();
    form.setFieldsValue({ category: 'fuel', expenseDate: dayjs(), photos: [] });
    setOpen(true);
  }

  const submit = async () => {
    const values = await form.validateFields();
    setBusy(true);
    try {
      const bills = await uploadAll(values.photos);
      let gpsLocation;
      try { const p = await getPosition({ timeout: 8000, maximumAge: 120000 }); gpsLocation = { lat: p.lat, lng: p.lng }; } catch { /* optional */ }
      const res = await retryNetwork(() => fieldService.createExpense({
        category: values.category, amount: values.amount, description: values.description,
        expenseDate: values.expenseDate.toISOString(), billUpload: bills, ...(values.dealerRef ? { dealerRef: values.dealerRef } : {}),
        ...(gpsLocation ? { gpsLocation } : {}),
      }, key.current));
      message.success(res.message || 'Expense submitted.');
      setOpen(false);
      load();
    } finally { setBusy(false); }
  };

  return (
    <div>
      {stats && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Pending" value={stats.pending} sub={money(stats.pendingAmount)} />
          <Stat label="Approved" value={stats.approved} />
          <Stat label="Reimbursed" value={stats.reimbursed} sub={money(stats.reimbursedAmount)} accent="#16a34a" />
          <Stat label="Rejected" value={stats.rejected} accent="#dc2626" />
        </div>
      )}
      <Button type="primary" size="large" block icon={<PlusOutlined />} className="!mb-3" onClick={openForm}>New expense</Button>
      <Segmented block className="!mb-3" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'reimbursed', label: 'Paid' }, { value: 'rejected', label: 'Rejected' }]} />
      <List
        dataSource={rows}
        locale={{ emptyText: <Nothing text="No expenses" /> }}
        renderItem={(e) => (
          <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><b>{label(e.category)}</b><Tag color={EXPENSE_STATUS[e.status]}>{e.status}</Tag></div>
              <div className="truncate text-xs text-gray-500">{e.expenseNumber} · {date(e.expenseDate)} · {e.description}</div>
              {e.rejectionReason && <div className="text-xs text-red-600">{e.rejectionReason}</div>}
            </div>
            <b>{money(e.amount)}</b>
          </List.Item>
        )}
      />
      <Drawer open={open} onClose={() => !busy && setOpen(false)} placement="bottom" height="85%" title="New expense" destroyOnHidden
        extra={<Button type="primary" loading={busy} onClick={submit}>Submit</Button>}>
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="category" label="Category" rules={[{ required: true }]}><Select size="large" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: label(c) }))} /></Form.Item>
          <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true, message: 'Enter the amount' }, { type: 'number', min: 1, message: 'Amount must be more than 0' }]}><InputNumber size="large" min={1} className="w-full" inputMode="decimal" /></Form.Item>
          <Form.Item name="expenseDate" label="Date" rules={[{ required: true }]}><DatePicker size="large" className="w-full" format="DD MMM YYYY" disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} /></Form.Item>
          <Form.Item name="description" label="What was it for?" rules={[{ required: true, message: 'Describe the expense' }]}><Input.TextArea rows={2} maxLength={500} /></Form.Item>
          <Form.Item name="dealerRef" label="Dealer / trip (optional)"><Input /></Form.Item>
          <Form.Item name="photos" label="Bill photo" valuePropName="value"><PhotoField title="Bill photo" /></Form.Item>
        </Form>
        <Button type="primary" size="large" block loading={busy} onClick={submit}>Submit expense</Button>
      </Drawer>
    </div>
  );
}

// ── Collections ───────────────────────────────────────────────────────────────────────
export function FieldCollections() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dealers, setDealers] = useState([]);
  const [outstanding, setOutstanding] = useState(null);
  const [form] = Form.useForm();
  const key = useRef(newRef());
  const mode = Form.useWatch('paymentMode', form);
  const dealerId = Form.useWatch('dealer', form);

  const load = useCallback(() => {
    fieldService.collections({ limit: 50 }).then((r) => setRows(r?.data || []));
    fieldService.collectionStats().then((r) => setStats(r?.data || null));
  }, []);
  useEffect(() => { load(); fieldService.dealers({ limit: 50 }).then((r) => setDealers(r?.data || [])).catch(() => {}); }, [load]);
  useEffect(() => {
    if (params.get('new') === '1') {
      openForm(params.get('dealer') || undefined);
      params.delete('new'); params.delete('dealer'); setParams(params, { replace: true });
    }
  }, [params, setParams]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setOutstanding(null);
    if (dealerId) fieldService.dealerOutstanding(dealerId).then((r) => setOutstanding(r?.data || null)).catch(() => {});
  }, [dealerId]);

  function openForm(dealer) {
    key.current = newRef();
    form.resetFields();
    form.setFieldsValue({ paymentMode: 'cash', paymentDate: dayjs(), dealer, photos: [] });
    setOpen(true);
  }

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const [receiptImage] = await uploadAll(v.photos);
      let collectionLocation;
      try { const p = await getPosition({ timeout: 10000, maximumAge: 60000 }); collectionLocation = { lat: p.lat, lng: p.lng }; } catch { /* optional */ }
      const res = await retryNetwork(() => fieldService.createCollection({
        dealer: v.dealer, amount: v.amount, paymentMode: v.paymentMode, paymentDate: v.paymentDate.toISOString(),
        bankName: v.bankName, chequeNumber: v.chequeNumber, chequeDate: v.chequeDate?.toISOString(), transactionRef: v.transactionRef,
        remarks: v.remarks, ...(receiptImage ? { receiptImage } : {}), ...(collectionLocation ? { collectionLocation } : {}),
      }, key.current));
      message.success(res.message || 'Collection recorded.');
      setOpen(false);
      load();
    } finally { setBusy(false); }
  };

  return (
    <div>
      {stats && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Waiting verification" value={stats.pending} sub={money(stats.pendingAmount)} />
          <Stat label="Confirmed" value={stats.confirmed} sub={money(stats.confirmedAmount)} accent="#16a34a" />
          <Stat label="Bounced" value={stats.bounced} accent="#dc2626" />
          <Stat label="Cancelled" value={stats.cancelled} accent="#6b7280" />
        </div>
      )}
      <Button type="primary" size="large" block icon={<PlusOutlined />} className="!mb-3" onClick={() => openForm()}>Record a collection</Button>
      <List
        dataSource={rows}
        locale={{ emptyText: <Nothing text="No collections yet" /> }}
        renderItem={(c) => (
          <List.Item className="!rounded-xl !border !border-gray-200 !bg-white !px-3 !mb-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><b className="truncate">{c.dealer?.businessName || c.partyName}</b><Tag color={COLLECTION_STATUS[c.status]}>{c.status}</Tag></div>
              <div className="text-xs text-gray-500">{c.paymentNumber} · {date(c.paymentDate)} · {c.paymentMode.toUpperCase()}{c.chequeNumber ? ` #${c.chequeNumber}` : ''}{c.transactionRef ? ` ${c.transactionRef}` : ''}</div>
            </div>
            <b>{money(c.amount)}</b>
          </List.Item>
        )}
      />
      <Drawer open={open} onClose={() => !busy && setOpen(false)} placement="bottom" height="90%" title="Record a collection" destroyOnHidden
        extra={<Button type="primary" loading={busy} onClick={submit}>Save</Button>}>
        <Alert className="!mb-3" type="info" showIcon message="A field collection is sent to finance for verification. It reaches the dealer's ledger only after it is confirmed." />
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="dealer" label="Dealer" rules={[{ required: true, message: 'Choose the dealer' }]}>
            <Select size="large" showSearch optionFilterProp="label" options={dealers.map((d) => ({ value: d._id, label: d.businessName }))} />
          </Form.Item>
          {outstanding && (
            <div className="mb-3 rounded-lg bg-gray-50 p-2 text-xs">
              Outstanding <b>{money(outstanding.totalOutstanding)}</b> on {outstanding.invoices.length} invoice(s)
              {outstanding.invoices.slice(0, 4).map((i) => <div key={i._id} className="flex justify-between"><span>{i.invoiceNumber}</span><span>{money(i.balanceAmount)}</span></div>)}
            </div>
          )}
          <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true, message: 'Enter the amount' }, { type: 'number', min: 1, message: 'Amount must be more than 0' }]}><InputNumber size="large" min={1} className="w-full" inputMode="decimal" /></Form.Item>
          <Form.Item name="paymentMode" label="Mode" rules={[{ required: true }]}>
            <Segmented block options={[{ value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' }, { value: 'upi', label: 'UPI' }, { value: 'neft', label: 'NEFT' }, { value: 'rtgs', label: 'RTGS' }]} />
          </Form.Item>
          {mode === 'cheque' && (
            <>
              <Form.Item name="chequeNumber" label="Cheque number" rules={[{ required: true, message: 'Enter the cheque number' }]}><Input size="large" /></Form.Item>
              <Form.Item name="chequeDate" label="Cheque date"><DatePicker className="w-full" format="DD MMM YYYY" /></Form.Item>
              <Form.Item name="bankName" label="Bank"><Input /></Form.Item>
            </>
          )}
          {['upi', 'neft', 'rtgs'].includes(mode) && (
            <Form.Item name="transactionRef" label="Transaction reference" rules={[{ required: true, message: 'Enter the reference number' }]}><Input size="large" /></Form.Item>
          )}
          <Form.Item name="paymentDate" label="Date" rules={[{ required: true }]}><DatePicker className="w-full" format="DD MMM YYYY" disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} /></Form.Item>
          <Form.Item name="remarks" label="Remarks"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="photos" label="Receipt / cheque photo" valuePropName="value"><PhotoField title="Receipt photo" /></Form.Item>
        </Form>
        <Button type="primary" size="large" block loading={busy} onClick={submit}>Save collection</Button>
      </Drawer>
    </div>
  );
}
