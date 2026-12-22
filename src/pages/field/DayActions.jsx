import { useEffect, useState } from 'react';
import { Alert, Button, Input, Modal, Steps, Switch, message } from 'antd';
import { EnvironmentOutlined, LoginOutlined, LogoutOutlined } from '@ant-design/icons';
import CameraCapture from '../../components/field/CameraCapture.jsx';
import fieldService from '../../services/fieldService.js';
import { formatKm, getPosition, retryNetwork } from '../../utils/fieldDevice.js';
import { useField } from './FieldLayout.jsx';
import { money, time, uploadPhoto } from './fieldUi.jsx';

// Session flag so the auto-opened selfie camera appears once per sign-in, not again on
// every page change after the executive closes it. Cleared on sign-out (FieldLayout).
export const AUTO_SELFIE_KEY_PREFIX = 'bdm_field_autoselfie:';
const autoSelfieKey = (userId) => `${AUTO_SELFIE_KEY_PREFIX}${userId || 'me'}:${new Date().toISOString().slice(0, 10)}`;

/** Shown instead of Start Day when the login has no Employee record to attach attendance to. */
export function NoEmployeeProfileAlert({ className = '' }) {
  return (
    <Alert
      className={className}
      type="warning"
      showIcon
      message="Your login is not linked to an employee record"
      description="Attendance, location and expenses need an employee profile. Ask HR or your admin to link your user in HRMS → Employee Registration."
    />
  );
}

/**
 * Start the working day: live selfie -> GPS fix -> upload -> punch-in.
 * The server refuses a second punch-in for the day, so a retry after a network drop can
 * never create a duplicate; on 409 we simply re-read today's attendance.
 *
 * autoStart: open the selfie camera by itself (once per sign-in) when today's day has not
 * started — used by FieldLayout so the camera appears straight after login.
 * hideButton: render only the camera / progress dialogs, not the button.
 */
export function StartDayButton({ block = true, size = 'large', autoStart = false, hideButton = false, userId }) {
  const { refreshDay, onDuty, attendance, day, loadingDay } = useField();
  const [step, setStep] = useState(null); // null | 'selfie' | 'working' | 'late'
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null); // { selfie, location }
  const [lateReason, setLateReason] = useState('');

  // `day.employee` is null when the login has no Employee record: punch-in would fail.
  const noProfile = Boolean(day) && !day.employee;
  const dayDone = onDuty || Boolean(attendance?.punchIn) || Boolean(attendance?.punchOut);

  useEffect(() => {
    if (!autoStart || loadingDay || !day || dayDone || noProfile) return;
    const key = autoSelfieKey(userId);
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* private mode: still open once for this mount */ }
    setError('');
    setStep('selfie');
  }, [autoStart, loadingDay, day, dayDone, noProfile, userId]);

  if (dayDone && step !== 'working') return null;
  if (noProfile) return hideButton ? null : <NoEmployeeProfileAlert />;

  const fail = (e, fallback) => {
    if (e?.code === 'NO_EMPLOYEE_PROFILE') { refreshDay(); }
    setError(e?.message || fallback);
    setStep(null);
  };

  const submit = async (payload) => {
    setStep('working');
    setStatus('Starting your day…');
    try {
      const res = await retryNetwork(() => fieldService.punchIn(payload));
      message.success(res.message || 'Day started.');
      setStep(null);
      await refreshDay();
    } catch (e) {
      if (e.code === 'LATE_REASON_REQUIRED') { setPending(payload); setStep('late'); return; }
      if (e.status === 409) { setStep(null); await refreshDay(); return; }
      fail(e, 'Could not start the day.');
    }
  };

  const onSelfie = async (file) => {
    setError('');
    setStep('working');
    try {
      setStatus('Getting your location…');
      const location = await getPosition();
      setStatus('Uploading selfie…');
      const selfie = await uploadPhoto(file);
      if (!selfie) throw new Error('The selfie could not be uploaded. Check your internet and try again.');
      await submit({ location, selfie });
    } catch (e) {
      fail(e, 'Could not start the day.');
    }
  };

  return (
    <>
      {!hideButton && (
        <Button type="primary" size={size} block={block} icon={<LoginOutlined />} onClick={() => { setError(''); setStep('selfie'); }}>
          Start my day
        </Button>
      )}
      {error && !hideButton && <Alert className="mt-2" type="error" showIcon message={error} />}
      {/* The auto-start instance has no button to show errors under, so it uses a dialog. */}
      {hideButton && (
        <Modal open={Boolean(error)} title="Could not start your day" onCancel={() => setError('')} footer={<Button type="primary" onClick={() => { setError(''); setStep('selfie'); }}>Try again</Button>} centered>
          <p className="text-sm text-gray-600">{error}</p>
        </Modal>
      )}
      <CameraCapture liveOnly open={step === 'selfie'} title="Start of day selfie" onCancel={() => setStep(null)} onCapture={onSelfie} okText="Start day" />
      <Modal open={step === 'working'} footer={null} closable={false} centered width={320}>
        <div className="py-4 text-center text-sm text-gray-600"><EnvironmentOutlined spin className="mr-2" />{status}</div>
      </Modal>
      <Modal
        open={step === 'late'}
        title="You are past the shift start"
        okText="Start day"
        onCancel={() => setStep(null)}
        okButtonProps={{ disabled: !lateReason.trim() }}
        onOk={() => submit({ ...pending, lateReason: lateReason.trim() })}
      >
        <p className="mb-2 text-sm text-gray-600">Give a short reason for starting late.</p>
        <Input.TextArea rows={3} value={lateReason} onChange={(e) => setLateReason(e.target.value)} maxLength={300} placeholder="e.g. Traffic on Outer Ring Road" />
      </Modal>
    </>
  );
}

/** End the working day: final GPS fix (and optional selfie) -> punch-out -> day summary. */
export function EndDayButton({ block = true, size = 'large' }) {
  const { refreshDay, onDuty, day } = useField();
  const [open, setOpen] = useState(false);
  const [withSelfie, setWithSelfie] = useState(false);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);

  // Stay mounted after punch-out while the summary is open: punching out makes onDuty false.
  if (!onDuty) return <DaySummaryModal day={summary} onClose={() => setSummary(null)} />;
  const openVisit = day?.activeVisit;

  const finish = async (file) => {
    setCamera(false);
    setBusy(true);
    setError('');
    try {
      const location = await getPosition();
      const selfie = file ? await uploadPhoto(file) : undefined;
      try {
        await retryNetwork(() => fieldService.punchOut({ location, ...(selfie ? { selfie } : {}) }));
      } catch (e) {
        if (e.status !== 409) throw e; // already punched out: just show the summary
      }
      const fresh = await refreshDay();
      setSummary(fresh);
      setOpen(false);
    } catch (e) {
      setError(e.message || 'Could not end the day.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button danger size={size} block={block} icon={<LogoutOutlined />} onClick={() => { setError(''); setOpen(true); }}>
        End my day
      </Button>
      <Modal
        open={open}
        title="End the working day"
        okText={withSelfie ? 'Take selfie and end day' : 'End day'}
        okButtonProps={{ danger: true, loading: busy }}
        onCancel={() => !busy && setOpen(false)}
        onOk={() => (withSelfie ? setCamera(true) : finish())}
      >
        {openVisit && (
          <Alert className="mb-3" type="warning" showIcon message={`You are still checked in at ${openVisit.dealerName}.`} description="Check out of the visit first so its time and place are recorded." />
        )}
        <p className="text-sm text-gray-600">Your final location and punch-out time will be recorded, and location sharing stops.</p>
        <div className="mt-3 flex items-center gap-2 text-sm"><Switch checked={withSelfie} onChange={setWithSelfie} /> Add a punch-out selfie</div>
        {error && <Alert className="mt-3" type="error" showIcon message={error} />}
      </Modal>
      <CameraCapture liveOnly open={camera} title="End of day selfie" onCancel={() => setCamera(false)} onCapture={finish} okText="End day" />
      <DaySummaryModal day={summary} onClose={() => setSummary(null)} />
    </>
  );
}

export function DaySummaryModal({ day, onClose }) {
  if (!day) return null;
  const t = day.totals || {};
  const a = day.attendance || {};
  const rows = [
    ['Worked', `${time(a.punchIn)} – ${time(a.punchOut)} (${a.totalHours || 0} h)`],
    ['Visits', `${t.visits || 0} (${t.completed || 0} completed${t.missed ? `, ${t.missed} missed` : ''})`],
    ['Distance (visit to visit)', formatKm(day.distance?.legsKm)],
    ['Distance (GPS trail)', formatKm(day.distance?.gpsKm)],
    ['Leads generated', t.leads || 0],
    ['Quotations created', `${t.quotations || 0} (${money(t.quotationValue)})`],
    ['Orders received', `${t.orders || 0} (${money(t.orderValue)})`],
    ['Collections', money(t.collections?.amount)],
    ['Expenses', money(t.expenses?.amount)],
  ];
  return (
    <Modal open title="Your day" footer={<Button type="primary" onClick={onClose}>Done</Button>} onCancel={onClose} centered>
      <Steps
        size="small"
        direction="vertical"
        current={3}
        items={[
          { title: 'Day started', description: time(a.punchIn) },
          { title: `${t.visits || 0} visits`, description: formatKm(day.distance?.legsKm) },
          { title: 'Day ended', description: time(a.punchOut) },
        ]}
      />
      <table className="mt-2 w-full text-sm">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-b border-gray-100 last:border-0"><td className="py-1.5 text-gray-500">{k}</td><td className="py-1.5 text-right font-medium">{v}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-gray-400">Distances are straight-line between GPS points, so road distance is usually a little more.</p>
    </Modal>
  );
}
