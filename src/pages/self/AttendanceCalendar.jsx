import { Image, Popover } from 'antd';
import dayjs from 'dayjs';
import getImageUrl from '../../utils/imageUrl.js';

// Colour per day status. '' = nothing yet (today / future / before joining).
const DAY_STYLES = {
  Present: { bg: 'bg-green-50', border: 'border-green-300', text: 'text-green-700', label: 'Present' },
  Late: { bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', label: 'Late' },
  'On Duty': { bg: 'bg-cyan-50', border: 'border-cyan-300', text: 'text-cyan-700', label: 'On Duty' },
  'Half Day': { bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', label: 'Half Day' },
  Absent: { bg: 'bg-red-50', border: 'border-red-300', text: 'text-red-600', label: 'Absent' },
  Leave: { bg: 'bg-blue-50', border: 'border-blue-300', text: 'text-blue-700', label: 'Leave' },
  Holiday: { bg: 'bg-purple-50', border: 'border-purple-300', text: 'text-purple-700', label: 'Holiday' },
  'Week Off': { bg: 'bg-slate-100', border: 'border-slate-200', text: 'text-slate-500', label: 'Week Off' },
  '': { bg: 'bg-white', border: 'border-slate-200', text: 'text-slate-300', label: '' },
};

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const time = (v) => (v ? dayjs(v).format('hh:mm A') : '—');

function DayDetail({ day }) {
  return (
    <div className="w-56 space-y-2 text-xs">
      <div className="font-semibold">{dayjs(day.date).format('dddd, DD MMM YYYY')}</div>
      <div>Status: <b>{day.status || '—'}</b>{day.leaveType ? ` (${day.leaveType})` : ''}</div>
      {day.missing && <div className="text-red-600">No check-in on this day.</div>}
      {(day.punchIn || day.punchOut) && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-slate-400">Check In</div>
            <div className="font-semibold text-green-600">{time(day.punchIn)}</div>
            {day.punchInSelfie && <Image src={getImageUrl(day.punchInSelfie)} width={80} height={80} style={{ objectFit: 'cover' }} className="rounded" />}
          </div>
          <div>
            <div className="text-slate-400">Check Out</div>
            <div className="font-semibold text-red-500">{time(day.punchOut)}</div>
            {day.punchOutSelfie && <Image src={getImageUrl(day.punchOutSelfie)} width={80} height={80} style={{ objectFit: 'cover' }} className="rounded" />}
          </div>
        </div>
      )}
      {day.totalHours > 0 && <div>Worked: <b>{Number(day.totalHours).toFixed(2)} h</b></div>}
    </div>
  );
}

export default function AttendanceCalendar({ calendar = [] }) {
  if (!calendar.length) return null;
  const leadingBlanks = dayjs(calendar[0].date).day();
  const todayKey = dayjs().format('YYYY-MM-DD');

  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEK.map((w) => <div key={w} className="pb-1 text-[11px] font-semibold uppercase text-slate-400">{w}</div>)}
        {Array.from({ length: leadingBlanks }, (_, i) => <div key={`b${i}`} />)}
        {calendar.map((day) => {
          const style = DAY_STYLES[day.status] || DAY_STYLES[''];
          const isToday = day.date === todayKey;
          return (
            <Popover key={day.date} content={<DayDetail day={day} />} trigger={['click', 'hover']}>
              <div className={`cursor-pointer rounded-lg border ${style.bg} ${style.border} px-1 py-1.5 transition hover:shadow ${isToday ? 'ring-2 ring-[#FF5F03]' : ''}`}>
                <div className="text-sm font-bold text-slate-800">{dayjs(day.date).date()}</div>
                <div className={`truncate text-[10px] font-medium ${style.text}`}>{style.label || ' '}</div>
                {day.punchIn && <div className="truncate text-[9px] text-slate-500">{dayjs(day.punchIn).format('hh:mm')}{day.punchOut ? `–${dayjs(day.punchOut).format('hh:mm')}` : ''}</div>}
              </div>
            </Popover>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
        {['Present', 'Late', 'Half Day', 'Absent', 'Leave', 'Holiday', 'Week Off'].map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className={`inline-block h-3 w-3 rounded border ${DAY_STYLES[s].bg} ${DAY_STYLES[s].border}`} />{s}
          </span>
        ))}
      </div>
    </div>
  );
}
