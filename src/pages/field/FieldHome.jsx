import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Skeleton, Tag } from 'antd';
import { CarOutlined, DollarOutlined, FileAddOutlined, UserAddOutlined, WalletOutlined } from '@ant-design/icons';
import { useAuth } from '../../context/AuthContext.jsx';
import fieldService from '../../services/fieldService.js';
import crmService from '../../services/crmService.js';
import { formatKm } from '../../utils/fieldDevice.js';
import { useField } from './FieldLayout.jsx';
import { EndDayButton, StartDayButton } from './DayActions.jsx';
import { imageUrl, money, partyLabel, Section, Stat, TargetBar, time } from './fieldUi.jsx';

export default function FieldHome() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { day, loadingDay, dayError, onDuty, attendance, tracking } = useField();
  const [targets, setTargets] = useState([]);
  const [due, setDue] = useState(null);
  const [leadCount, setLeadCount] = useState(null);

  useEffect(() => {
    if (hasPermission('se.targets.view')) fieldService.targetProgress().then((r) => setTargets(r?.data?.targets || [])).catch(() => {});
    fieldService.followUps(0).then((r) => setDue(r?.data || null)).catch(() => {});
    if (hasPermission('lead.app')) {
      crmService.getMyLeads()
        .then((r) => setLeadCount({ pending: r?.data?.pendingAcceptance?.length || 0, active: r?.data?.active?.length || 0 }))
        .catch(() => {});
    }
  }, [hasPermission]);

  if (loadingDay && !day) return <Skeleton active paragraph={{ rows: 6 }} />;
  const t = day?.totals || {};
  const dueCount = due ? due.leads.length + due.visits.length + due.scheduledVisits.length : 0;
  const active = day?.activeVisit;

  return (
    <div>
      {dayError && <Alert className="mb-3" type="error" showIcon message={dayError} />}

      <Section title="Today">
        {!attendance?.punchIn && (
          <>
            <p className="mb-3 text-sm text-gray-600">Start your day with a live selfie (the camera opens by itself after you sign in). Your location is recorded at the start, at every visit, and while this app is open, until you end the day.</p>
            <StartDayButton />
          </>
        )}
        {attendance?.punchIn && (
          <div className="flex flex-wrap items-center gap-3">
            {attendance.punchInSelfie && <img src={imageUrl(attendance.punchInSelfie)} alt="Start selfie" className="h-14 w-14 rounded-full object-cover" />}
            <div className="min-w-0 flex-1 text-sm">
              <div>Started <b>{time(attendance.punchIn)}</b>{attendance.lateMinutes ? <Tag color="gold" className="!ml-2">{attendance.lateMinutes} min late</Tag> : null}</div>
              {attendance.punchOut
                ? <div>Ended <b>{time(attendance.punchOut)}</b> · {attendance.totalHours} h</div>
                : <div className="text-xs text-gray-500">{attendance.punchInLocation?.address || `${Number(attendance.punchInLocation?.lat).toFixed(4)}, ${Number(attendance.punchInLocation?.lng).toFixed(4)}`}</div>}
            </div>
          </div>
        )}
        {onDuty && tracking.state === 'denied' && (
          <Alert className="mt-3" type="error" showIcon message="Location is blocked" description={tracking.error} />
        )}
        {onDuty && tracking.state === 'paused' && (
          <Alert className="mt-3" type="warning" showIcon message="Location pauses while this app is in the background." description="Keep the app open while travelling so your route is recorded. Check-ins always record your location." />
        )}
      </Section>

      {active && (
        <Alert
          className="!mb-3"
          type="warning"
          showIcon
          message={<span>On a visit: <b>{active.dealerName}</b> ({partyLabel(active)}) since {time(active.checkInAt)}</span>}
          action={<Button size="small" type="primary" onClick={() => navigate('/field/visits')}>Continue</Button>}
        />
      )}

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Visits" value={t.visits || 0} sub={`${t.completed || 0} completed`} onClick={() => navigate('/field/visits')} />
        <Stat label="Distance" value={formatKm(day?.distance?.legsKm)} sub="visit to visit" onClick={() => navigate('/field/route')} />
        <Stat label="Leads" value={t.leads || 0} sub={leadCount ? `${leadCount.pending} waiting · ${leadCount.active} open` : 'generated today'} onClick={() => navigate('/field/leads')} />
        <Stat label="Quotations" value={t.quotations || 0} sub={money(t.quotationValue)} onClick={() => navigate('/field/quotations')} />
        <Stat label="Orders" value={t.orders || 0} sub={money(t.orderValue)} onClick={() => navigate('/field/orders')} />
        <Stat label="Collected" value={money(t.collections?.amount)} sub={`${t.collections?.count || 0} receipts`} onClick={() => navigate('/field/collections')} />
        <Stat label="Follow-ups due" value={dueCount} sub="today or overdue" onClick={() => navigate('/field/follow-ups')} />
        <Stat label="Expenses" value={money(t.expenses?.amount)} sub="claimed today" onClick={() => navigate('/field/expenses')} />
      </div>

      <Section title="Quick actions">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Button size="large" icon={<CarOutlined />} disabled={!onDuty} onClick={() => navigate('/field/visits?new=1')}>New visit</Button>
          <Button size="large" icon={<UserAddOutlined />} onClick={() => navigate('/field/leads?add=1')}>Add lead</Button>
          <Button size="large" icon={<FileAddOutlined />} onClick={() => navigate('/field/quotations?new=1')}>Quotation</Button>
          <Button size="large" icon={<DollarOutlined />} onClick={() => navigate('/field/collections?new=1')}>Collect</Button>
          <Button size="large" icon={<WalletOutlined />} onClick={() => navigate('/field/expenses?new=1')}>Expense</Button>
        </div>
        {!onDuty && !attendance?.punchOut && <p className="mt-2 text-xs text-gray-500">Start your day to check in at visits.</p>}
      </Section>

      {targets.length > 0 && (
        <Section title="Targets" extra={<Button type="link" size="small" onClick={() => navigate('/field/targets')}>All</Button>}>
          {targets.slice(0, 3).map((target) => <TargetBar key={target.incentiveId} t={target} />)}
        </Section>
      )}

      {/* Always mounted: it hides itself off duty but must survive punch-out to show the summary. */}
      <div className="mt-2"><EndDayButton /></div>
    </div>
  );
}
