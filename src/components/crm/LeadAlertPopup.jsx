import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, Tag } from 'antd';
import { BellOutlined, FileTextOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import crmService from '../../services/crmService.js';
import { subscribeToLeadEvents } from '../../services/leadEventStream.js';

// Shown on every CRM page. When a lead is assigned to the signed-in employee, a popup opens and
// an alarm beeps until they press OK, Open lead or Create Quotation. Leads are assigned directly,
// so there is nothing to accept or decline. Leads assigned while they were signed out are shown
// when they sign in. Each assignment alerts once (remembered in this browser).

const ALARM_EVERY_MS = 1500;
const ALARM_STOP_AFTER_MS = 2 * 60 * 1000;
const RECENT_MS = 3 * 24 * 60 * 60 * 1000; // on sign-in, alert for assignments from the last 3 days
const MAX_SEEN = 500;

let audioCtx = null;
const getAudio = () => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
};
// Browsers only allow sound after the user has clicked the page once; unlock on the first click.
if (typeof window !== 'undefined') {
  const unlock = () => { getAudio(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}
const beep = () => {
  const ctx = getAudio();
  if (!ctx) return;
  [0, 0.25, 0.5].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = i === 1 ? 1100 : 880;
    const t = ctx.currentTime + offset;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
};

const alertKey = (lead) => `${lead._id}:${lead.assignmentVersion || 0}`;
const seenStoreKey = (userId) => `bdm_seen_lead_alerts_${userId}`;
const readSeen = (userId) => {
  try { return new Set(JSON.parse(localStorage.getItem(seenStoreKey(userId)) || '[]')); } catch { return new Set(); }
};
const markSeen = (userId, key) => {
  const seen = [...readSeen(userId), key].slice(-MAX_SEEN);
  try { localStorage.setItem(seenStoreKey(userId), JSON.stringify([...new Set(seen)])); } catch { /* storage full or blocked */ }
};

export default function LeadAlertPopup() {
  const { user, hasPermission, activeBranchId } = useAuth();
  const navigate = useNavigate();
  const userId = user?._id || user?.id;
  // Anyone who works leads gets the alert: viewing, the lead app, or responding.
  const enabled = !!userId && (hasPermission('lead.view') || hasPermission('lead.app') || hasPermission('lead.respond'));
  const [queue, setQueue] = useState([]);
  const alarmRef = useRef(null);
  const current = queue[0];

  const stopAlarm = useCallback(() => {
    if (alarmRef.current) { clearInterval(alarmRef.current.timer); clearTimeout(alarmRef.current.stop); }
    alarmRef.current = null;
  }, []);
  const startAlarm = useCallback(() => {
    if (alarmRef.current) return;
    beep();
    alarmRef.current = {
      timer: setInterval(beep, ALARM_EVERY_MS),
      stop: setTimeout(() => stopAlarm(), ALARM_STOP_AFTER_MS),
    };
  }, [stopAlarm]);

  const addLead = useCallback((lead) => {
    if (!lead?._id || String(lead.assignedTo?._id || lead.assignedTo || '') !== String(userId)) return;
    // A lead the executive created is theirs from the start: no "assigned to you" alarm.
    if (String(lead.createdBy?._id || lead.createdBy || '') === String(userId) && Number(lead.assignmentVersion || 1) <= 1) return;
    if (readSeen(userId).has(alertKey(lead))) return;
    setQueue((q) => (q.some((l) => String(l._id) === String(lead._id)) ? q : [...q, lead]));
    if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('New lead assigned', { body: `${lead.name} (${lead.leadNumber})` }); } catch { /* ignore */ }
    }
  }, [userId]);

  // Leads assigned while the employee was signed out.
  useEffect(() => {
    if (!enabled) return;
    crmService.getMyLeads()
      .then((res) => {
        const data = res?.data || {};
        const cutoff = Date.now() - RECENT_MS;
        [...(data.pendingAcceptance || []), ...(data.active || [])]
          .filter((lead) => !lead.assignedAt || new Date(lead.assignedAt).getTime() >= cutoff)
          .forEach(addLead);
      })
      .catch(() => {});
  }, [enabled, activeBranchId, addLead]);

  // New assignments as they happen.
  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeToLeadEvents({
      onEvent: ({ event, data }) => {
        if (event === 'lead.assigned' && data?.leadId) {
          crmService.getLead(data.leadId).then((res) => addLead(res?.data)).catch(() => {});
        }
        if (data?.leadId && ['lead.unassigned', 'lead.deleted'].includes(event)) {
          setQueue((q) => q.filter((l) => String(l._id) !== String(data.leadId)));
        }
      },
    });
  }, [enabled, activeBranchId, addLead]);

  useEffect(() => { if (current) startAlarm(); else stopAlarm(); }, [current, startAlarm, stopAlarm]);
  useEffect(() => () => stopAlarm(), [stopAlarm]);
  useEffect(() => {
    if (current && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }, [current]);

  const dismiss = (then) => {
    const lead = current;
    markSeen(userId, alertKey(lead));
    setQueue((q) => q.slice(1));
    then?.(lead);
  };
  const leadPage = (lead, quote = false) => (hasPermission('lead.view')
    ? `/crm/lead-management?lead=${lead._id}${quote ? '&quote=1' : ''}`
    : quote ? `/sales-purchase/quotation-manager?fromLead=${lead._id}` : `/se-app/leads?lead=${lead._id}`);

  if (!enabled) return null;

  return (
    <Modal
      open={!!current}
      title={<span><BellOutlined className="text-orange-500 mr-2" />New lead assigned to you{queue.length > 1 ? ` (${queue.length})` : ''}</span>}
      closable={false}
      maskClosable={false}
      keyboard={false}
      footer={[
        <Button key="ok" onClick={() => dismiss()}>OK</Button>,
        <Button key="open" onClick={() => dismiss((lead) => navigate(leadPage(lead)))}>Open lead</Button>,
        hasPermission('quotation.management') && (
          <Button key="quote" type="primary" icon={<FileTextOutlined />} onClick={() => dismiss((lead) => navigate(leadPage(lead, true)))}>
            Create Quotation
          </Button>
        ),
      ].filter(Boolean)}
    >
      {current && (
        <div className="space-y-1 text-sm">
          <div className="text-base font-semibold">{current.name} <Tag className="ml-1">{current.leadNumber}</Tag></div>
          {current.phone && <div>Phone: <b>{current.phone}</b></div>}
          {(current.businessName || current.city) && <div>{[current.businessName, current.city].filter(Boolean).join(' · ')}</div>}
          {current.remarks && <div className="text-gray-600">Interest: {current.remarks}</div>}
          {current.assignedByName && <div className="text-gray-500 text-xs">Assigned by {current.assignedByName}</div>}
        </div>
      )}
    </Modal>
  );
}
