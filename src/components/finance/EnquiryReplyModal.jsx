import { useEffect, useState } from 'react';
import { Modal, Radio, DatePicker, Input, Tag, Alert, message } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import financeService from '../../services/financeService.js';
import { AVAILABILITY, REPLY_CHOICES } from '../../utils/enquiryWhatsApp.js';

const inr = (v) => `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// Accounts answers a product enquiry: is it available, and by which date it can be delivered.
// Price and quantity are the sales executive's (from the quotation line) and cannot be changed here.
// The answer appears on the sales executive's quotation line next to the Enquiry button.
export default function EnquiryReplyModal({ enquiry, open, onClose, onReplied }) {
  const [hint, setHint] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !enquiry) return;
    const r = enquiry.reply?.repliedAt ? enquiry.reply : {};
    setForm({
      availability: REPLY_CHOICES.includes(r.availability) ? r.availability : undefined,
      deliveryDate: r.deliveryDate ? dayjs(r.deliveryDate) : null,
      note: r.note || '',
    });
    setHint(null);
    financeService.getProductEnquiryHint(enquiry._id).then((res) => setHint(res?.data || null)).catch(() => {});
  }, [open, enquiry]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    if (!form.availability) { message.error('Choose whether the product is available.'); return; }
    setSaving(true);
    try {
      const payload = {
        availability: form.availability,
        note: form.note?.trim() || '',
        ...(form.deliveryDate ? { deliveryDate: form.deliveryDate.format('YYYY-MM-DD') } : {}),
      };
      const res = await financeService.replyProductEnquiry(enquiry._id, payload);
      message.success('Reply sent: it shows on the sales executive\'s quotation');
      window.dispatchEvent(new CustomEvent('bdmtiles:product-enquiry-changed'));
      onReplied?.(res?.data);
      onClose();
    } catch (error) {
      message.error(error?.response?.data?.message || error?.message || 'Could not send the reply.');
    } finally {
      setSaving(false);
    }
  };

  const p = enquiry?.productSnapshot || {};
  // The price the sales executive quoted (else the Product Master MRP); it is not changed by accounts.
  const price = Number(enquiry?.quotedPrice) || Number(p.mrp) || Number(hint?.mrp) || 0;
  const qty = Number(enquiry?.quantity) || 0;
  return (
    <Modal
      title="Reply to sales executive" open={open} onCancel={onClose} onOk={save}
      okText="Send reply" confirmLoading={saving} destroyOnHidden width={540}
    >
      {enquiry && (
        <div className="space-y-4 pt-1">
          <div className="flex gap-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
            {p.imageUrl ? <img src={p.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded border object-cover" /> : null}
            <div className="min-w-0 text-sm">
              <div className="font-semibold">{p.name} {p.code ? <Tag className="ml-1">{p.code}</Tag> : null}</div>
              <div className="text-xs text-gray-500">
                {enquiry.requestedBy?.name || 'Sales executive'}
                {enquiry.customerName ? ` · Customer: ${enquiry.customerName}` : ''}
              </div>
              {enquiry.note ? <div className="text-xs text-gray-600">Note: {enquiry.note}</div> : null}
            </div>
          </div>

          {/* Fixed by the sales executive's quotation: shown, not editable. */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-gray-200 px-3 py-2">
              <div className="text-[11px] font-semibold uppercase text-gray-500"><LockOutlined className="mr-1" />Quantity</div>
              <div className="text-sm font-bold text-gray-800">
                {qty > 0 ? `${qty} box${Number(enquiry.sqft) > 0 ? ` (${enquiry.sqft} sq.ft)` : ''}` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-gray-200 px-3 py-2">
              <div className="text-[11px] font-semibold uppercase text-gray-500"><LockOutlined className="mr-1" />Price</div>
              <div className="text-sm font-bold text-gray-800">{price > 0 ? `${inr(price)} / box` : '—'}</div>
            </div>
          </div>
          <div className="-mt-2 text-[11px] text-gray-400">Price and quantity come from the quotation and cannot be changed here.</div>

          {hint && (
            <Alert
              type={hint.stockAvailable > 0 ? 'success' : 'info'} showIcon
              message={hint.stockRows
                ? `System stock in this branch: ${hint.stockAvailable} available (of ${hint.stockTotal})`
                : 'No stock entry for this product in this branch.'}
            />
          )}

          <div>
            <div className="mb-1 text-sm font-semibold text-gray-700">Is it available? *</div>
            <Radio.Group value={form.availability} onChange={(e) => set('availability')(e.target.value)} optionType="button" buttonStyle="solid"
              options={REPLY_CHOICES.map((value) => ({ value, label: AVAILABILITY[value].label }))} />
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold text-gray-600">Date of delivery</div>
            <DatePicker
              className="w-full" format="DD MMM YYYY" value={form.deliveryDate} onChange={set('deliveryDate')}
              disabledDate={(d) => d && (d.isBefore(dayjs().startOf('day')) || d.isAfter(dayjs().add(1, 'year')))}
              placeholder="Pick the date it can be delivered"
            />
          </div>

          <div>
            <div className="mb-1 text-xs font-semibold text-gray-600">Details for the sales executive</div>
            <Input.TextArea rows={3} maxLength={500} showCount value={form.note} onChange={(e) => set('note')(e.target.value)}
              placeholder="e.g. Shade B available, alternative product code ..." />
          </div>
        </div>
      )}
    </Modal>
  );
}
