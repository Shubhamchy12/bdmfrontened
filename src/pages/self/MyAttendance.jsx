import { useEffect, useState } from 'react';
import { Alert, Card, Collapse, DatePicker, Image, Spin, Table, Tag } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import selfService from '../../services/selfService.js';
import getImageUrl from '../../utils/imageUrl.js';
import AttendanceCalendar from './AttendanceCalendar.jsx';
import { NOT_LINKED_TEXT, formatDate, formatTime } from './format.js';

const STATUS_COLORS = {
  Present: 'green', Late: 'orange', 'Half Day': 'gold', Absent: 'red', Leave: 'blue',
  Holiday: 'purple', 'Week Off': 'default', 'On Duty': 'cyan',
};

const STAT_STYLES = [
  ['present', 'Present', 'text-green-600'],
  ['absent', 'Absent', 'text-red-600'],
  ['late', 'Late', 'text-orange-500'],
  ['halfDay', 'Half Day', 'text-yellow-600'],
  ['leave', 'Leave', 'text-blue-600'],
  ['weekOff', 'Week Off', 'text-slate-500'],
  ['holiday', 'Holidays', 'text-purple-600'],
  ['totalWorkingDays', 'Working Days', 'text-slate-800'],
];

const thumb = (url) => (url ? <Image src={getImageUrl(url)} width={36} height={36} style={{ objectFit: 'cover' }} className="rounded" /> : <span className="text-slate-300">—</span>);

// embedded: shown inside My Profile (no page title). refreshKey: reload after a check-in.
export default function MyAttendance({ embedded = false, refreshKey = 0 }) {
  const [month, setMonth] = useState(dayjs());
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res = await selfService.getAttendance(month.format('YYYY-MM'));
        if (active) setData(res?.success ? res.data : null);
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [month, refreshKey]);

  const columns = [
    { title: 'Date', dataIndex: 'date', width: 100, render: (v) => formatDate(v) },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v) => <Tag color={STATUS_COLORS[v] || 'default'}>{v}</Tag> },
    { title: 'Check-in', dataIndex: 'punchIn', width: 90, render: formatTime },
    { title: 'In Photo', dataIndex: 'punchInSelfie', width: 70, render: thumb },
    { title: 'Check-out', dataIndex: 'punchOut', width: 90, render: formatTime },
    { title: 'Out Photo', dataIndex: 'punchOutSelfie', width: 70, render: thumb },
    { title: 'Hours', dataIndex: 'totalHours', width: 70, align: 'right', render: (v) => (v ? Number(v).toFixed(2) : '—') },
    { title: 'Late (min)', dataIndex: 'lateMinutes', width: 80, align: 'right', render: (v) => v || '—' },
    { title: 'Location', dataIndex: 'locationIn', ellipsis: true, render: (v) => v || '—' },
  ];

  const visitColumns = [
    { title: 'Date', dataIndex: 'date', width: 100, render: (v) => formatDate(v) },
    { title: 'Party', dataIndex: 'party', render: (v) => v || '—' },
    { title: 'Type', dataIndex: 'visitType', width: 90 },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v) => <Tag>{String(v || '').replace(/_/g, ' ')}</Tag> },
    { title: 'Check-in', dataIndex: 'checkInAt', width: 90, render: formatTime },
    { title: 'Check-out', dataIndex: 'checkOutAt', width: 90, render: formatTime },
    { title: 'Location', dataIndex: 'location', ellipsis: true, render: (v) => v || '—' },
  ];

  const summary = data?.summary;
  const picker = (
    <DatePicker
      picker="month"
      value={month}
      allowClear={false}
      format="MMM YYYY"
      onChange={(value) => value && setMonth(value)}
      disabledDate={(d) => d.isAfter(dayjs(), 'month')}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        {embedded ? <div className="text-sm font-semibold text-slate-700">Attendance for {month.format('MMMM YYYY')}</div>
          : <h1 className="text-lg font-semibold text-gray-800">My Attendance</h1>}
        {picker}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spin /></div>
      ) : !data ? (
        <Alert type="error" showIcon message="Could not load your attendance. Please try again." />
      ) : !data.linked ? (
        <Alert type="warning" showIcon message={NOT_LINKED_TEXT} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {STAT_STYLES.map(([key, label, color]) => (
              <div key={key} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
                <div className={`text-xl font-bold ${color}`}>{summary?.[key] ?? 0}</div>
              </div>
            ))}
          </div>

          {/* Closed by default; tap to open the full month. */}
          <Collapse
            className="bg-white"
            items={[{
              key: 'calendar',
              label: (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700"><CalendarOutlined className="mr-2 text-[#FF5F03]" />Month Calendar · {month.format('MMMM YYYY')}</span>
                  <span className="text-xs text-slate-500">
                    {summary?.present ?? 0} present · {summary?.absent ?? 0} absent · {summary?.leave ?? 0} leave — tap to open
                  </span>
                </div>
              ),
              children: <AttendanceCalendar calendar={data.calendar || []} />,
            }]}
          />

          <Card size="small" title="Daily Check-in / Check-out">
            <Table size="small" rowKey="_id" columns={columns} dataSource={data.records} pagination={false} scroll={{ x: 'max-content', y: 420 }} locale={{ emptyText: 'No attendance recorded for this month' }} />
          </Card>

          {data.fieldCheckIns?.length > 0 && (
            <Card size="small" title="Field Visit Check-ins (Sales Executive app)">
              <Table size="small" rowKey="_id" columns={visitColumns} dataSource={data.fieldCheckIns} pagination={{ pageSize: 15, size: 'small' }} scroll={{ x: 'max-content' }} />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
