import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, Tag, Tooltip, message } from 'antd';
import { BellOutlined, WhatsAppOutlined, MessageOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import financeService from '../../services/financeService.js';
import EnquiryReplyModal from './EnquiryReplyModal.jsx';
import { sendEnquiryToWhatsApp, whatsappResultMessage } from '../../utils/enquiryWhatsApp.js';

// Accounts popup: when a sales executive sends a product enquiry, everyone who handles
// enquiries (product.enquiry.manage / finance.management) gets a popup with an alarm.
// "Send to WhatsApp" opens the accounts group (or WhatsApp's chat picker) with the
// message and marks the enquiry as sent. "OK" only closes the popup; the enquiry stays
// open in Finance > Product Enquiries. Each enquiry alerts once per browser.

const POLL_MS = 20 * 1000;
const ALARM_EVERY_MS = 1500;
const ALARM_STOP_AFTER_MS = 60 * 1000;
const RECENT_MS = 24 * 60 * 60 * 1000; // on sign-in, alert for open enquiries from the last day
const MAX_SEEN = 500;

let audioCtx = null;
const getAudio = () => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
};
// Browsers only allow sound after the first click on the page.
if (typeof window !== 'undefined') {
  const unlock = () => { getAudio(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}
const beep = () => {
  const ctx = getAudio();
  if (!ctx) return;
  [0, 0.2].forEach((offset) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 990;
    const t = ctx.currentTime + offset;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  });
};

const seenKey = (userId) => `bdm_seen_enquiry_alerts_${userId}`;
const readSeen = (userId) => {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(userId)) || '[]')); } catch { return new Set(); }
};
const markSeen = (userId, id) => {
  const seen = [...readSeen(userId), String(id)].slice(-MAX_SEEN);
  try { localStorage.setItem(seenKey(userId), JSON.stringify([...new Set(seen)])); } catch { /* storage blocked */ }
};

export default function ProductEnquiryAlertPopup() {
  const { user, hasPermission, activeBranchId } = useAuth();
  const navigate = useNavigate();
  const userId = user?._id || user?.id;
  const enabled = !!userId && user?.role !== 'sales_executive'
    && (hasPermission('product.enquiry.manage') || hasPermission('finance.management'));
  const [queue, setQueue] = useState([]);
  const [groupLink, setGroupLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyFor, setReplyFor] = useState(null);
  const alarmRef = useRef(null);
  const current = queue[0];

  const stopAlarm = useCallback(() => {
    if (alarmRef.current) { clearInterval(alarmRef.current.timer); clearTimeout(alarmRef.current.stop); }
    alarmRef.current = null;
  }, []);
  const startAlarm = useCallback(() => {
    if (alarmRef.current) return;
    beep();
    alarmRef.current = { timer: setInterval(beep, ALARM_EVERY_MS), stop: setTimeout(stopAlarm, ALARM_STOP_AFTER_MS) };
  }, [stopAlarm]);

  const poll = useCallback(async () => {
    try {
      const res = await financeService.getProductEnquiries({ status: 'open', limit: 50 });
      const open = Array.isArray(res?.data) ? res.data : [];
      const openIds = new Set(open.map((e) => String(e._id)));
      const seen = readSeen(userId);
      const cutoff = Date.now() - RECENT_MS;
      const fresh = open
        .filter((e) => !seen.has(String(e._id)) && new Date(e.createdAt).getTime() >= cutoff)
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      setQueue((q) => {
        // Drop enquiries someone else already sent or closed; add new ones.
        const kept = q.filter((e) => openIds.has(String(e._id)));
        const keptIds = new Set(kept.map((e) => String(e._id)));
        return [...kept, ...fresh.filter((e) => !keptIds.has(String(e._id)))];
      });
      if (fresh.length && document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification('New product enquiry', { body: `${fresh[0].productSnapshot?.name || 'Product'} from ${fresh[0].requestedBy?.name || 'sales executive'}` }); } catch { /* ignore */ }
      }
    } catch { /* offline or no access: try again next poll */ }
  }, [userId]);

  useEffect(() => {
    if (!enabled) return undefined;
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, activeBranchId, poll]);

  useEffect(() => {
    if (!enabled) return;
    financeService.getProductEnquirySettings()
      .then((res) => setGroupLink(res?.data?.whatsappGroupLink || ''))
      .catch(() => {});
  }, [enabled, current]);

  useEffect(() => { if (current) startAlarm(); else stopAlarm(); }, [current, startAlarm, stopAlarm]);
  useEffect(() => () => stopAlarm(), [stopAlarm]);
  useEffect(() => {
    if (current && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }, [current]);

  const next = () => {
    markSeen(userId, current._id);
    setQueue((q) => q.slice(1));
  };

  const sendToWhatsApp = async () => {
    const enquiry = current;
    stopAlarm();
    const result = await sendEnquiryToWhatsApp(enquiry, groupLink);
    message.info(whatsappResultMessage(result), 6);
    next();
    setBusy(true);
    try {
      await financeService.markProductEnquirySent(enquiry._id);
      window.dispatchEvent(new CustomEvent('bdmtiles:product-enquiry-changed'));
    } catch (error) {
      message.error(error?.response?.data?.message || error?.message || 'Could not mark the enquiry as sent.');
    } finally {
      setBusy(false);
    }
  };

  if (!enabled) return null;
  const p = current?.productSnapshot || {};

  return (
    <>
    <EnquiryReplyModal enquiry={replyFor} open={!!replyFor} onClose={() => setReplyFor(null)} />
    <Modal
      open={!!current}
      title={<span><BellOutlined className="mr-2 text-orange-500" />New product enquiry{queue.length > 1 ? ` (${queue.length})` : ''}</span>}
      // X only closes the popup; the enquiry stays in Finance > Product Enquiries.
      closable
      onCancel={() => { stopAlarm(); next(); }}
      maskClosable={false}
      keyboard={false}
      // Two actions only: Reply, and the WhatsApp logo.
      footer={[
        <Button key="reply" type="primary" icon={<MessageOutlined />} onClick={() => { stopAlarm(); setReplyFor(current); next(); }}>Reply</Button>,
        <Tooltip key="wa" title="Send to WhatsApp">
          <Button
            shape="circle" size="large" aria-label="Send to WhatsApp" loading={busy} onClick={sendToWhatsApp}
            icon={<WhatsAppOutlined style={{ fontSize: 22, color: '#fff' }} />}
            style={{ backgroundColor: '#25D366', borderColor: '#25D366' }}
          />
        </Tooltip>,
      ]}
    >
      {current && (
        <div className="flex gap-3 text-sm">
          {p.imageUrl
            ? <img src={p.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded border object-cover" />
            : <div className="h-20 w-20 shrink-0 rounded border bg-gray-100" />}
          <div className="min-w-0 space-y-1">
            <div className="text-base font-semibold">{p.name || 'Product'} {p.code ? <Tag className="ml-1">{p.code}</Tag> : null}</div>
            {Number(current.quantity) > 0 && (
              <div>Qty: <b>{current.quantity} box{Number(current.sqft) > 0 ? ` (${current.sqft} sq.ft)` : ''}</b></div>
            )}
            {current.customerName && <div>Customer: <b>{current.customerName}</b></div>}
            {current.note && <div className="text-gray-600">Note: {current.note}</div>}
            <div className="text-xs text-gray-500">
              From {current.requestedBy?.name || 'sales executive'} · {new Date(current.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </div>
            <div className="text-[11px] text-gray-400">
              {groupLink ? 'The WhatsApp logo opens the accounts group and copies the message: paste and send.' : 'The WhatsApp logo opens WhatsApp with the message: pick the group and send.'}
            </div>
          </div>
        </div>
      )}
    </Modal>
    </>
  );
}
