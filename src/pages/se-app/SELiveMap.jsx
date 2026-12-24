import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, List, Segmented, Space, Tag, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import FieldMap from '../../components/field/FieldMap.jsx';
import { formatKm } from '../../utils/fieldDevice.js';
import { lastSeen, TRACKING, useSeManagerGate, WORK_STATUS } from './SEManagement.jsx';

const { Title, Text } = Typography;
const REFRESH_MS = 30000;
const FRESHNESS = { live: 0, stale: 1, gps_off: 2, offline: 3, no_data: 4, ended: 5 };

/**
 * Where every sales executive was last seen, on OpenStreetMap.
 * The browser app reports only while it is open, so each dot says how old it is and only
 * a fix newer than the stale window is called "Live".
 */
export default function SELiveMap() {
  const navigate = useNavigate();
  const { allowed, isExecutive } = useSeManagerGate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('on_duty');
  const [loadedAt, setLoadedAt] = useState(null);

  const load = useCallback(async (quiet = false) => {
    try {
      const res = await fieldService.team(dayjs().format('YYYY-MM-DD'), { silent: quiet });
      setData(res.data);
      setLoadedAt(new Date());
      setError('');
    } catch (e) {
      setError(e.message || 'Could not load positions.');
    }
  }, []);
  useEffect(() => {
    if (!allowed) return undefined;
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [load, allowed]);

  const rows = useMemo(() => (data?.rows || [])
    .filter((r) => (filter === 'all' ? true : filter === 'live' ? r.tracking === 'live' : r.attendance?.punchIn && !r.attendance?.punchOut))
    .sort((a, b) => (FRESHNESS[a.tracking] ?? 9) - (FRESHNESS[b.tracking] ?? 9) || (a.lastPingAgeMinutes ?? 1e9) - (b.lastPingAgeMinutes ?? 1e9)), [data, filter]);

  if (isExecutive) return <Navigate to="/field" replace />;
  if (!allowed) return <Navigate to="/unauthorized" replace />;

  const points = rows.filter((r) => r.lastLocation).map((r) => ({
    id: r.executive._id,
    lat: r.lastLocation.lat,
    lng: r.lastLocation.lng,
    color: TRACKING[r.tracking]?.dot,
    label: `${r.executive.name} · ${TRACKING[r.tracking]?.text}${lastSeen(r) ? ` (${lastSeen(r)})` : ''}`,
    sub: `${WORK_STATUS[r.status]?.text}${r.activeVisit ? ` at ${r.activeVisit.name}` : ''}${r.lastLocation.address ? ` · ${r.lastLocation.address}` : ''}`,
  }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <Title level={4} style={{ margin: 0, color: '#FF5F03' }}>Live Tracking</Title>
          <Text type="secondary">Latest reported position of each market executive today{loadedAt ? ` · updated ${dayjs(loadedAt).format('hh:mm:ss A')}` : ''}</Text>
        </div>
        <Space wrap>
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'on_duty', label: 'On duty' }, { value: 'live', label: 'Live only' }, { value: 'all', label: 'Everyone' }]} />
          <Button icon={<ReloadOutlined />} onClick={() => load()}>Refresh</Button>
          <Button onClick={() => navigate('/se-app/management')}>Team view</Button>
        </Space>
      </div>
      {error && <Alert className="mb-3" type="error" showIcon message={error} />}
      <Alert className="mb-3" type="info" showIcon message="Positions come from the executive's phone while the app (web or mobile) is open and the day is started. A dot that is not updating keeps its last position and shows how old it is." />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2"><FieldMap points={points} height={560} /></div>
        <Card size="small" title={`${rows.length} executive(s)`} styles={{ body: { maxHeight: 520, overflowY: 'auto', padding: 8 } }}>
          <List
            dataSource={rows}
            locale={{ emptyText: 'Nobody matches this filter right now.' }}
            renderItem={(r) => (
              <List.Item className="cursor-pointer !px-2 hover:bg-gray-50" onClick={() => navigate(`/se-app/management/${r.executive._id}`)}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: TRACKING[r.tracking]?.dot }} />
                    <b className="truncate">{r.executive.name}</b>
                  </div>
                  <div className="text-xs text-gray-500">
                    {TRACKING[r.tracking]?.text}{lastSeen(r) ? ` · ${lastSeen(r)}` : ''} · {WORK_STATUS[r.status]?.text}
                    {r.activeVisit ? ` at ${r.activeVisit.name}` : ''}
                  </div>
                  <div className="text-xs text-gray-400">{r.visits} visits · {formatKm(r.km)}{r.lastLocation?.battery != null ? ` · battery ${r.lastLocation.battery}%` : ''}</div>
                </div>
                {r.tracking === 'gps_off' && <Tag color="red">GPS off</Tag>}
              </List.Item>
            )}
          />
        </Card>
      </div>
    </div>
  );
}
