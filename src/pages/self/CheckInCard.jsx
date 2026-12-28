import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Image, Input, Modal, Spin, Tag, message } from 'antd';
import { CameraOutlined, ClockCircleOutlined, EnvironmentOutlined, LoginOutlined, LogoutOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import CameraCapture from '../../components/field/CameraCapture.jsx';
import selfService from '../../services/selfService.js';
import getImageUrl from '../../utils/imageUrl.js';
import { getPosition } from '../../utils/fieldDevice.js';

const STATUS_COLORS = { Present: 'green', Late: 'orange', 'Half Day': 'gold', Absent: 'red', Leave: 'blue', 'On Duty': 'cyan' };

// Location is optional: office staff on a desktop may not share it. Never blocks the punch.
async function tryLocation() {
  try {
    const fix = await getPosition({ timeout: 8000, maximumAge: 60000, highAccuracy: true });
    return { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy };
  } catch {
    return undefined;
  }
}

const mapLink = (loc) => (loc?.lat != null && loc?.lng != null ? `https://www.google.com/maps?q=${loc.lat},${loc.lng}` : null);

function PunchBlock({ label, color, time, selfie, location }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
      {selfie ? (
        <Image src={getImageUrl(selfie)} width={56} height={56} className="rounded-md object-cover" style={{ objectFit: 'cover' }} />
      ) : (
        <div className="flex h-14 w-14 items-center justify-center rounded-md bg-white text-slate-300"><CameraOutlined /></div>
      )}
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
        <div className={`text-base font-bold ${color}`}>{time ? dayjs(time).format('hh:mm A') : '—'}</div>
        <div className="text-[11px] text-slate-500">{time ? dayjs(time).format('DD MMM YYYY') : ''}</div>
        {mapLink(location) && (
          <a href={mapLink(location)} target="_blank" rel="noreferrer" className="text-[11px] text-blue-600">
            <EnvironmentOutlined className="mr-0.5" />{location.address || 'View location'}
          </a>
        )}
      </div>
    </div>
  );
}

export default function CheckInCard({ onChange }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [now, setNow] = useState(dayjs());
  const [camera, setCamera] = useState(null); // 'in' | 'out'
  const [saving, setSaving] = useState(false);
  const [lateAsk, setLateAsk] = useState(null); // pending selfie url when a reason is wanted
  const [lateReason, setLateReason] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await selfService.getToday();
      if (res?.success) setData(res.data);
    } catch {
      // api client shows the error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 30000);
    return () => clearInterval(timer);
  }, []);

  const attendance = data?.attendance;
  const checkedIn = Boolean(attendance?.punchIn);
  const checkedOut = Boolean(attendance?.punchOut);

  // Late if past shift start + 15 min grace (server decides the final status).
  const isLateNow = () => {
    const [h, m] = String(data?.shiftStart || '09:00').split(':').map(Number);
    return now.isAfter(now.hour(h).minute(m + 15).second(0));
  };

  const submit = async (kind, selfie, reason = '') => {
    setSaving(true);
    try {
      const location = await tryLocation();
      const res = kind === 'in'
        ? await selfService.checkIn({ selfie, location, lateReason: reason })
        : await selfService.checkOut({ selfie, location });
      if (res?.success) {
        message.success(res.message || (kind === 'in' ? 'Checked in' : 'Checked out'));
        await load();
        onChange?.();
      }
    } catch (error) {
      message.error(error.message || 'Could not save attendance');
    } finally {
      setSaving(false);
    }
  };

  const onPhoto = async (file) => {
    const kind = camera;
    setCamera(null);
    setSaving(true);
    let url;
    try {
      const up = await selfService.uploadSelfie(file);
      url = up?.data?.url;
      if (!url) throw new Error('Photo upload failed');
    } catch (error) {
      setSaving(false);
      message.error(error.message || 'Photo upload failed');
      return;
    }
    setSaving(false);
    if (kind === 'in' && isLateNow()) { setLateReason(''); setLateAsk(url); return; }
    submit(kind, url);
  };

  if (loading) return <div className="flex justify-center rounded-xl border border-slate-200 bg-white py-8"><Spin /></div>;
  if (!data?.linked) {
    return <Alert type="warning" showIcon message="Attendance cannot be marked: your login is not linked to an employee. Ask HR to link it." />;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="h-1 w-full bg-[#FF5F03]" />
      <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Today's Attendance</div>
          <div className="text-lg font-bold text-slate-800">{now.format('dddd, DD MMM YYYY')}</div>
          <div className="text-sm text-slate-500"><ClockCircleOutlined className="mr-1" />{now.format('hh:mm A')} · Shift {data.shiftStart} – {data.shiftEnd}</div>
          {attendance?.status && checkedIn && (
            <Tag color={STATUS_COLORS[attendance.status] || 'default'} className="mt-1">
              {attendance.status}{attendance.lateMinutes ? ` · ${attendance.lateMinutes} min late` : ''}
            </Tag>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {checkedIn && <PunchBlock label="Check In" color="text-green-600" time={attendance.punchIn} selfie={attendance.punchInSelfie} location={attendance.punchInLocation} />}
          {checkedOut && <PunchBlock label="Check Out" color="text-red-500" time={attendance.punchOut} selfie={attendance.punchOutSelfie} location={attendance.punchOutLocation} />}
          {checkedOut && (
            <div className="text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Worked</div>
              <div className="text-lg font-bold text-slate-800">{Number(attendance.totalHours || 0).toFixed(2)} h</div>
            </div>
          )}

          {!checkedIn && (
            <Button type="primary" size="large" icon={<LoginOutlined />} loading={saving}
              style={{ background: '#16a34a', borderColor: '#16a34a' }} onClick={() => setCamera('in')}>
              Check In
            </Button>
          )}
          {checkedIn && !checkedOut && (
            <Button type="primary" danger size="large" icon={<LogoutOutlined />} loading={saving} onClick={() => setCamera('out')}>
              Check Out
            </Button>
          )}
          {checkedOut && <Tag color="green" className="px-3 py-1 text-sm">Done for today</Tag>}
        </div>
      </div>

      <CameraCapture
        open={Boolean(camera)}
        liveOnly
        title={camera === 'in' ? 'Check In — take a selfie' : 'Check Out — take a selfie'}
        okText={camera === 'in' ? 'Check In' : 'Check Out'}
        onCapture={onPhoto}
        onCancel={() => setCamera(null)}
      />

      <Modal
        open={Boolean(lateAsk)}
        title="You are late today"
        okText="Check In"
        confirmLoading={saving}
        onCancel={() => setLateAsk(null)}
        onOk={async () => { const url = lateAsk; setLateAsk(null); await submit('in', url, lateReason); }}
      >
        <p className="mb-2 text-sm text-slate-500">Write a short reason for coming late (optional).</p>
        <Input.TextArea rows={2} maxLength={300} value={lateReason} onChange={(e) => setLateReason(e.target.value)} placeholder="e.g. Traffic, bank work..." />
      </Modal>
    </div>
  );
}
