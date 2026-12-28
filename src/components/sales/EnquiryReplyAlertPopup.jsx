import { useCallback, useEffect, useState } from 'react';
import { Button, Modal, Tag } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import financeService from '../../services/financeService.js';
import { AVAILABILITY, PRICE_UNITS } from '../../utils/enquiryWhatsApp.js';

// Sales executive popup: shows accounts' reply to a product enquiry as soon as it
// arrives (checked every 30 s). OK marks it as read; it stays in My Enquiries.

const POLL_MS = 30 * 1000;
const inr = (v) => `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const chime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.15].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = i ? 1320 : 880;
      const t = ctx.currentTime + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.27);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1000);
  } catch { /* sound blocked until the page is clicked */ }
};

export default function EnquiryReplyAlertPopup() {
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const enabled = !!(user?._id || user?.id)
    && (user?.role === 'sales_executive' || hasPermission('product.enquiry.create') || hasPermission('quotation.management'))
    && !['owner', 'super_admin', 'finance_manager'].includes(user?.role);
  const [queue, setQueue] = useState([]);
  const current = queue[0];

  const poll = useCallback(async () => {
    try {
      const res = await financeService.getMyProductEnquiries();
      const unread = (Array.isArray(res?.data) ? res.data : [])
        .filter((e) => e.reply?.repliedAt && !e.replySeenAt)
        .sort((a, b) => new Date(a.reply.repliedAt) - new Date(b.reply.repliedAt));
      setQueue((q) => {
        const ids = new Set(q.map((e) => String(e._id)));
        const fresh = unread.filter((e) => !ids.has(String(e._id)));
        if (fresh.length) chime();
        return [...q.filter((e) => unread.some((u) => String(u._id) === String(e._id))), ...fresh];
      });
    } catch { /* try again on the next poll */ }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, poll]);

  const markRead = async (then) => {
    const enquiry = current;
    setQueue((q) => q.slice(1));
    try { await financeService.markProductEnquiryReplySeen(enquiry._id); } catch { /* shown again next poll */ }
    window.dispatchEvent(new CustomEvent('bdmtiles:product-enquiry-changed'));
    then?.();
  };

  if (!enabled) return null;
  const reply = current?.reply || {};
  const p = current?.productSnapshot || {};

  return (
    <Modal
      open={!!current}
      title={<span><CheckCircleOutlined className="mr-2 text-green-600" />Accounts replied to your enquiry{queue.length > 1 ? ` (${queue.length})` : ''}</span>}
      closable={false}
      maskClosable={false}
      footer={[
        <Button key="all" onClick={() => markRead(() => navigate('/approvals?tab=enquiries'))}>All Enquiries</Button>,
        <Button key="ok" type="primary" onClick={() => markRead()}>OK</Button>,
      ]}
    >
      {current && (
        <div className="flex gap-3 text-sm">
          {p.imageUrl
            ? <img src={p.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded border object-cover" />
            : <div className="h-20 w-20 shrink-0 rounded border bg-gray-100" />}
          <div className="min-w-0 space-y-1.5">
            <div className="text-base font-semibold">{p.name} {p.code ? <Tag className="ml-1">{p.code}</Tag> : null}</div>
            {current.customerName && <div className="text-gray-500">Customer: {current.customerName}</div>}
            <div className="flex flex-wrap items-center gap-2">
              <Tag color={AVAILABILITY[reply.availability]?.color} className="mr-0 text-sm">{AVAILABILITY[reply.availability]?.label}</Tag>
              {Number(reply.price) > 0 && <span className="text-base font-bold">{inr(reply.price)} / {PRICE_UNITS[reply.priceUnit] || 'box'}</span>}
            </div>
            {Number(reply.availableQty) > 0 && <div>Available: <b>{reply.availableQty} box</b></div>}
            {Number(reply.deliveryDays) > 0 && <div>Delivery in: <b>{reply.deliveryDays} day{Number(reply.deliveryDays) === 1 ? '' : 's'}</b></div>}
            {reply.note && <div className="rounded bg-gray-50 px-2 py-1 text-gray-700">{reply.note}</div>}
            <div className="text-xs text-gray-400">
              By {reply.repliedBy?.name || 'Accounts'} · {new Date(reply.repliedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
