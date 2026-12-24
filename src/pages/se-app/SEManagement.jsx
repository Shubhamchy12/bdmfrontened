import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, DatePicker, Image, Input, Segmented, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../../context/AuthContext.jsx';
import fieldService from '../../services/fieldService.js';
import FieldMap from '../../components/field/FieldMap.jsx';
import getImageUrl from '../../utils/imageUrl.js';
import { formatKm } from '../../utils/fieldDevice.js';

const { Title, Text } = Typography;
const BRAND = '#FF5F03';
const money = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const t = (d) => (d ? dayjs(d).format('hh:mm A') : '—');

export const WORK_STATUS = {
  not_started: { text: 'Not started', color: 'default' },
  on_duty: { text: 'On duty', color: 'blue' },
  on_visit: { text: 'On a visit', color: 'orange' },
  day_ended: { text: 'Day ended', color: 'purple' },
};
// Never "live" unless a fix arrived within the stale window; see fieldDayService.workStatus.
export const TRACKING = {
  live: { text: 'Live', color: 'green', dot: '#16a34a' },
  stale: { text: 'Not updating', color: 'gold', dot: '#f59e0b' },
  gps_off: { text: 'GPS off', color: 'red', dot: '#dc2626' },
  offline: { text: 'Offline', color: 'default', dot: '#6b7280' },
  ended: { text: 'Day ended', color: 'purple', dot: '#7c3aed' },
  no_data: { text: 'No location', color: 'default', dot: '#9ca3af' },
};
export const lastSeen = (row) => {
  if (row.lastPingAgeMinutes == null) return '';
  const m = row.lastPingAgeMinutes;
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
};

/** Managers only. Sales executives use /field. */
export function useSeManagerGate() {
  const { user, hasPermission } = useAuth();
  const allowed = user?.role !== 'sales_executive'
    && (hasPermission('se.management') || hasPermission('se.attendance.view') || hasPermission('sales.executive.app'));
  return { allowed, isExecutive: user?.role === 'sales_executive' };
}

export default function SEManagement() {
  const navigate = useNavigate();
  const { allowed, isExecutive } = useSeManagerGate();
  const [params, setParams] = useSearchParams();
  const [day, setDay] = useState(params.get('date') ? dayjs(params.get('date')) : dayjs());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState('table');
  const [search, setSearch] = useState('');
  const isToday = day.isSame(dayjs(), 'day');

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fieldService.team(day.format('YYYY-MM-DD'), { silent: quiet });
      setData(res.data);
      setError('');
    } catch (e) {
      setError(e.message || 'Could not load the team.');
    } finally { setLoading(false); }
  }, [day]);
  useEffect(() => { if (allowed) load(); }, [load, allowed]);
  useEffect(() => {
    if (!allowed || !isToday) return undefined;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 60000);
    return () => clearInterval(timer);
  }, [load, isToday, allowed]);

  const rows = useMemo(() => (data?.rows || []).filter((r) => {
    const q = search.trim().toLowerCase();
    return !q || [r.executive.name, r.executive.username, r.employee?.empId].some((v) => String(v || '').toLowerCase().includes(q));
  }), [data, search]);

  if (isExecutive) return <Navigate to="/field" replace />;
  if (!allowed) return <Navigate to="/unauthorized" replace />;

  const s = data?.summary || {};
  const open = (r) => navigate(`/se-app/management/${r.executive._id}?date=${day.format('YYYY-MM-DD')}`);
  const columns = [
    {
      title: 'Executive', key: 'name', fixed: 'left', width: 200,
      render: (_, r) => (
        <Space>
          {r.attendance?.punchInSelfie
            ? <Image src={getImageUrl(r.attendance.punchInSelfie)} width={36} height={36} className="rounded-full object-cover" onClick={(e) => e.stopPropagation()} />
            : <div className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-50 font-semibold text-[#FF5F03]">{r.executive.name?.[0]}</div>}
          <div>
            <div className="font-medium">{r.executive.name}</div>
            <div className="text-xs text-gray-500">{r.employee?.empId || r.executive.username}</div>
          </div>
        </Space>
      ),
    },
    {
      title: 'Status', key: 'status', width: 160,
      render: (_, r) => (
        <div>
          <Tag color={WORK_STATUS[r.status]?.color}>{WORK_STATUS[r.status]?.text}</Tag>
          {r.activeVisit && <div className="truncate text-xs text-gray-500">at {r.activeVisit.name} since {t(r.activeVisit.since)}</div>}
        </div>
      ),
    },
    {
      title: 'Location', key: 'track', width: 150,
      render: (_, r) => (
        <Tooltip title={r.lastLocation?.address || (r.lastLocation ? `${r.lastLocation.lat.toFixed(5)}, ${r.lastLocation.lng.toFixed(5)}` : '')}>
          <Tag color={TRACKING[r.tracking]?.color}>{TRACKING[r.tracking]?.text}</Tag>
          <div className="text-xs text-gray-500">{lastSeen(r)}{r.lastLocation?.battery != null ? ` · ${r.lastLocation.battery}%` : ''}</div>
        </Tooltip>
      ),
    },
    { title: 'Login', key: 'in', width: 90, render: (_, r) => <div>{t(r.attendance?.punchIn)}{r.attendance?.lateMinutes > 0 && <div className="text-xs text-amber-600">{r.attendance.lateMinutes}m late</div>}</div> },
    { title: 'Logout', key: 'out', width: 90, render: (_, r) => t(r.attendance?.punchOut) },
    { title: 'Visits', key: 'visits', width: 90, sorter: (a, b) => a.visits - b.visits, render: (_, r) => <div><b>{r.visits}</b><div className="text-xs text-gray-500">{r.completed} done{r.missed ? ` · ${r.missed} missed` : ''}</div></div> },
    { title: 'Distance', key: 'km', width: 100, sorter: (a, b) => a.km - b.km, render: (_, r) => formatKm(r.km) },
    { title: 'Leads', dataIndex: 'leads', width: 70, sorter: (a, b) => a.leads - b.leads },
    { title: 'Quotations', key: 'q', width: 110, render: (_, r) => <div>{r.quotations}<div className="text-xs text-gray-500">{money(r.quotationValue)}</div></div> },
    { title: 'Orders', key: 'o', width: 110, sorter: (a, b) => a.orderValue - b.orderValue, render: (_, r) => <div>{r.orders}<div className="text-xs text-gray-500">{money(r.orderValue)}</div></div> },
  ];

  const mapPoints = rows.filter((r) => r.lastLocation).map((r) => ({
    id: r.executive._id,
    lat: r.lastLocation.lat,
    lng: r.lastLocation.lng,
    color: TRACKING[r.tracking]?.dot,
    label: `${r.executive.name} · ${TRACKING[r.tracking]?.text}${lastSeen(r) ? ` (${lastSeen(r)})` : ''}`,
    sub: `${WORK_STATUS[r.status]?.text}${r.activeVisit ? ` at ${r.activeVisit.name}` : ''} · ${r.visits} visits · ${formatKm(r.km)}`,
  }));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Title level={4} style={{ margin: 0, color: BRAND }}>Market Executive Management</Title>
          <Text type="secondary">Attendance, visits, distance and results for every market executive.</Text>
        </div>
        <Space wrap>
          <DatePicker value={day} allowClear={false} format="ddd, DD MMM YYYY" disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))}
            onChange={(d) => { if (d) { setDay(d); setParams({ date: d.format('YYYY-MM-DD') }, { replace: true }); } }} />
          <Button icon={<ReloadOutlined />} onClick={() => load()} loading={loading}>Refresh</Button>
          <Button onClick={() => navigate('/se-app/live-tracking')}>Live map</Button>
        </Space>
      </div>
      {error && <Alert className="mb-3" type="error" showIcon message={error} />}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        {[
          ['Executives', s.executives], ['Present', s.present], ['On a visit', s.onVisit], ['Live now', isToday ? s.live : '—'],
          ['Visits', s.visits], ['Distance', formatKm(s.km)], ['Leads', s.leads], ['Orders', `${s.orders || 0} · ${money(s.orderValue)}`],
        ].map(([k, v]) => (
          <Card key={k} size="small"><div className="text-xs text-gray-500">{k}</div><div className="text-lg font-semibold" style={{ color: BRAND }}>{v ?? 0}</div></Card>
        ))}
      </div>

      <Card size="small" title={(
        <Space wrap>
          <Segmented value={view} onChange={setView} options={[{ value: 'table', label: 'Team' }, { value: 'map', label: 'Map' }]} />
          <Input.Search allowClear placeholder="Search name or employee id" onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
        </Space>
      )}>
        {view === 'table' ? (
          <Table
            rowKey={(r) => r.executive._id}
            loading={loading}
            columns={columns}
            dataSource={rows}
            size="small"
            scroll={{ x: 1200 }}
            pagination={{ pageSize: 25, hideOnSinglePage: true }}
            onRow={(r) => ({ onClick: () => open(r), style: { cursor: 'pointer' } })}
          />
        ) : (
          <>
            <FieldMap points={mapPoints} height={520} />
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-500">
              {Object.entries(TRACKING).map(([k, v]) => <span key={k}><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: v.dot }} />{v.text}</span>)}
            </div>
            <p className="mt-1 text-xs text-gray-400">Each dot is the executive's latest reported position. The browser app sends location only while it is open, so a dot can be older than the time on the map; the label says how old.</p>
          </>
        )}
      </Card>
    </div>
  );
}
