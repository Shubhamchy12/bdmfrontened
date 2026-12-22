import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, DatePicker, Descriptions, Image, List, Skeleton, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import FieldMap from '../../components/field/FieldMap.jsx';
import { TRACKING_LABEL } from '../../components/field/useFieldTracking.js';
import { formatKm, geoPermission, secureContext } from '../../utils/fieldDevice.js';
import { useField } from './FieldLayout.jsx';
import { DaySummaryModal, EndDayButton, StartDayButton } from './DayActions.jsx';
import { VisitRow } from './FieldVisits.jsx';
import { date, dateTime, imageUrl, money, Nothing, Section, Stat, time } from './fieldUi.jsx';

const place = (loc) => (loc ? (loc.address || `${Number(loc.lat).toFixed(5)}, ${Number(loc.lng).toFixed(5)}`) : '—');

// ── Attendance ────────────────────────────────────────────────────────────────────────
export function FieldAttendance() {
  const { attendance, day } = useField();
  const [history, setHistory] = useState(null);
  const [summary, setSummary] = useState(null);
  useEffect(() => { fieldService.attendanceHistory(31).then((r) => setHistory(r?.data || [])).catch(() => setHistory([])); }, [attendance?.punchIn, attendance?.punchOut]);
  return (
    <div>
      <Section title={`Today · ${dayjs().format('DD MMM YYYY')}`}>
        {!attendance?.punchIn ? <StartDayButton /> : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {[['Start', attendance.punchIn, attendance.punchInSelfie, attendance.punchInLocation], ['End', attendance.punchOut, attendance.punchOutSelfie, attendance.punchOutLocation]].map(([k, at, selfie, loc]) => (
                <div key={k} className="rounded-lg border border-gray-200 p-2 text-sm">
                  <div className="text-xs text-gray-500">{k}</div>
                  <div className="font-semibold">{at ? time(at) : '—'}</div>
                  {selfie && <Image src={imageUrl(selfie)} width={64} height={64} className="rounded object-cover" />}
                  {at && <div className="mt-1 text-[11px] text-gray-500">{place(loc)}{loc?.accuracy ? ` (±${loc.accuracy} m)` : ''}</div>}
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1 text-xs">
              <Tag color={attendance.status === 'Late' ? 'gold' : 'green'}>{attendance.status}</Tag>
              {attendance.lateMinutes > 0 && <Tag color="gold">{attendance.lateMinutes} min late: {attendance.lateReason}</Tag>}
              {attendance.totalHours > 0 && <Tag>{attendance.totalHours} h worked</Tag>}
              <Tag>via {attendance.source === 'Web' ? 'web' : 'app'}</Tag>
            </div>
            <div className="mt-3"><EndDayButton /></div>
            {attendance.punchOut && <Button block className="!mt-2" onClick={() => setSummary(day)}>View day summary</Button>}
          </>
        )}
      </Section>
      <Section title="History">
        {!history ? <Skeleton active /> : (
          <List
            dataSource={history}
            locale={{ emptyText: <Nothing text="No attendance yet" /> }}
            renderItem={(a) => (
              <List.Item className="!px-0">
                <div className="flex w-full items-center gap-3">
                  {a.punchInSelfie ? <Image src={imageUrl(a.punchInSelfie)} width={40} height={40} className="rounded-full object-cover" /> : <div className="h-10 w-10 rounded-full bg-gray-100" />}
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">{date(a.date)}</div>
                    <div className="text-xs text-gray-500">{time(a.punchIn)} – {time(a.punchOut)}{a.totalHours ? ` · ${a.totalHours} h` : ''}</div>
                  </div>
                  <Tag color={{ Present: 'green', Late: 'gold', Absent: 'red' }[a.status]}>{a.status}</Tag>
                </div>
              </List.Item>
            )}
          />
        )}
      </Section>
      <DaySummaryModal day={summary} onClose={() => setSummary(null)} />
    </div>
  );
}

// ── Live location ─────────────────────────────────────────────────────────────────────
export function FieldLocation() {
  const { tracking, onDuty, attendance } = useField();
  const [perm, setPerm] = useState('unknown');
  const [today, setToday] = useState(null);
  useEffect(() => { geoPermission().then(setPerm); }, [tracking.state]);
  const loadToday = useCallback(() => fieldService.day(undefined, { silent: true }).then((r) => setToday(r.data)).catch(() => {}), []);
  useEffect(() => { loadToday(); const t = setInterval(loadToday, 60000); return () => clearInterval(t); }, [loadToday]);
  const label = TRACKING_LABEL[tracking.state] || TRACKING_LABEL.off;
  const last = tracking.lastFix ? { ...tracking.lastFix, stale: tracking.state !== 'live' } : null;

  return (
    <div>
      <Section title="Location sharing">
        <div className="flex flex-wrap items-center gap-2">
          <Tag color={label.color} className="!text-sm">{label.text}</Tag>
          <span className="text-xs text-gray-500">Permission: {perm}</span>
          {tracking.lastSentAt && <span className="text-xs text-gray-500">Last sent {time(tracking.lastSentAt)}</span>}
          {onDuty && <Button size="small" icon={<ReloadOutlined />} onClick={() => tracking.restart()}>Retry</Button>}
        </div>
        {!secureContext() && <Alert className="mt-2" type="error" showIcon message="Location and camera need a secure (https) address." />}
        {tracking.error && <Alert className="mt-2" type={tracking.state === 'denied' ? 'error' : 'warning'} showIcon message={tracking.error} />}
        {!attendance?.punchIn && <Alert className="mt-2" type="info" showIcon message="Location is shared only between starting and ending your day." />}
        {attendance?.punchOut && <Alert className="mt-2" type="info" showIcon message="Your day has ended, so location is no longer shared." />}
        <Alert
          className="mt-2"
          type="info"
          showIcon
          message="How location works in the browser"
          description="Your position is sent every 30 seconds or so while this app is open on screen. A browser cannot send it when the phone is locked or the app is in the background, and your manager sees that as 'last seen' rather than live. Check-ins and punch-in/out always record your exact location."
        />
        {tracking.lastFix && (
          <Descriptions className="mt-2" size="small" column={1} items={[
            { key: 'p', label: 'Position', children: `${tracking.lastFix.lat.toFixed(5)}, ${tracking.lastFix.lng.toFixed(5)}` },
            { key: 'a', label: 'Accuracy', children: `±${tracking.lastFix.accuracy} m` },
            { key: 't', label: 'Fix time', children: dateTime(tracking.lastFix.at) },
          ]} />
        )}
      </Section>
      <FieldMap trail={today?.trail || []} visits={today?.visits || []} attendance={today?.attendance} last={last} height={380} />
    </div>
  );
}

// ── Route history ─────────────────────────────────────────────────────────────────────
export function DayView({ data, loading }) {
  if (loading && !data) return <Skeleton active paragraph={{ rows: 8 }} />;
  if (!data) return null;
  const t = data.totals || {};
  const a = data.attendance;
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Visits" value={t.visits || 0} sub={`${t.completed || 0} done · ${t.missed || 0} missed`} />
        <Stat label="Visit-to-visit" value={formatKm(data.distance?.legsKm)} sub="straight line" />
        <Stat label="GPS trail" value={formatKm(data.distance?.gpsKm)} sub={`${data.distance?.pingCount || 0} location points`} />
        <Stat label="Hours" value={a?.totalHours || (a?.punchIn ? '…' : 0)} sub={a?.punchIn ? `${time(a.punchIn)} – ${time(a.punchOut)}` : 'not started'} />
        <Stat label="Leads" value={t.leads || 0} />
        <Stat label="Quotations" value={t.quotations || 0} sub={money(t.quotationValue)} />
        <Stat label="Orders" value={t.orders || 0} sub={money(t.orderValue)} />
        <Stat label="Collected" value={money(t.collections?.amount)} />
      </div>
      <FieldMap trail={data.trail || []} visits={data.visits || []} attendance={a} height={420} className="!mb-3" />
      <Section title="Timeline">
        {a?.punchIn && <div className="border-b border-gray-100 py-2 text-sm"><Tag color="green">Start</Tag> {time(a.punchIn)} · {place(a.punchInLocation)}</div>}
        {(data.visits || []).map((v, i) => <VisitRow key={v._id} visit={v} index={i} />)}
        {a?.punchOut && (
          <div className="py-2 text-sm"><Tag>End</Tag> {time(a.punchOut)} · {place(a.punchOutLocation)}{data.distance?.returnLegKm ? ` · ${formatKm(data.distance.returnLegKm)} from last visit` : ''}</div>
        )}
        {!a?.punchIn && !(data.visits || []).length && <Nothing text="No field activity on this day" />}
      </Section>
    </>
  );
}

export function FieldRoute() {
  const [day, setDay] = useState(dayjs());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    fieldService.day(day.format('YYYY-MM-DD')).then((r) => setData(r.data)).catch(() => setData(null)).finally(() => setLoading(false));
  }, [day]);
  return (
    <div>
      <DatePicker className="!mb-3 w-full" size="large" value={day} onChange={(d) => d && setDay(d)} format="ddd, DD MMM YYYY" allowClear={false} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
      <DayView data={data} loading={loading} />
    </div>
  );
}
