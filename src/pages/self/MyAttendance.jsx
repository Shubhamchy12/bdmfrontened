import { useEffect, useState } from 'react';
import { Alert, Card, DatePicker, Descriptions, Spin, Statistic, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import selfService from '../../services/selfService.js';
import { NOT_LINKED_TEXT, formatDate, formatTime } from './format.js';

const STATUS_COLORS = {
  Present: 'green', Late: 'orange', 'Half Day': 'gold', Absent: 'red', Leave: 'blue',
  Holiday: 'purple', 'Week Off': 'default', 'On Duty': 'cyan',
};

const LEAVE_STATUS_COLORS = { Pending: 'gold', Approved: 'green', Rejected: 'red', Cancelled: 'default' };

const stat = (title, value) => (
  <Card size="small" bodyStyle={{ padding: 10 }}><Statistic title={title} value={value} valueStyle={{ fontSize: 18 }} /></Card>
);

export default function MyAttendance() {
  const [month, setMonth] = useState(dayjs());
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [leaves, setLeaves] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const [attendanceRes, leaveRes] = await Promise.all([
          selfService.getAttendance(month.format('YYYY-MM')),
          selfService.getLeaves(),
        ]);
        if (!active) return;
        setData(attendanceRes?.success ? attendanceRes.data : null);
        setLeaves(leaveRes?.success ? leaveRes.data : null);
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [month]);

  const columns = [
    { title: 'Date', dataIndex: 'date', width: 100, render: (v) => formatDate(v) },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v) => <Tag color={STATUS_COLORS[v] || 'default'}>{v}</Tag> },
    { title: 'Check-in', dataIndex: 'punchIn', width: 90, render: formatTime },
    { title: 'Check-out', dataIndex: 'punchOut', width: 90, render: formatTime },
    { title: 'Hours', dataIndex: 'totalHours', width: 70, align: 'right', render: (v) => (v ? Number(v).toFixed(2) : '—') },
    { title: 'Late (min)', dataIndex: 'lateMinutes', width: 80, align: 'right', render: (v) => v || '—' },
    { title: 'Source', dataIndex: 'source', width: 80, render: (v) => v || '—' },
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

  const leaveColumns = [
    { title: 'Type', dataIndex: 'leaveType', width: 100 },
    { title: 'From', dataIndex: 'fromDate', width: 100, render: formatDate },
    { title: 'To', dataIndex: 'toDate', width: 100, render: formatDate },
    { title: 'Days', dataIndex: 'days', width: 60, align: 'right' },
    { title: 'Reason', dataIndex: 'reason', ellipsis: true },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v) => <Tag color={LEAVE_STATUS_COLORS[v] || 'default'}>{v}</Tag> },
  ];

  const summary = data?.summary;
  const balance = leaves?.balance || data?.leaveBalance || {};

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-lg font-semibold text-gray-800">My Attendance</h1>
        <DatePicker
          picker="month"
          value={month}
          allowClear={false}
          format="MMM YYYY"
          onChange={(value) => value && setMonth(value)}
          disabledDate={(d) => d.isAfter(dayjs(), 'month')}
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spin /></div>
      ) : !data ? (
        <Alert type="error" showIcon message="Could not load your attendance. Please try again." />
      ) : !data.linked ? (
        <Alert type="warning" showIcon message={NOT_LINKED_TEXT} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {stat('Present', summary.present)}
            {stat('Half Day', summary.halfDay)}
            {stat('Absent', summary.absent)}
            {stat('Leave', summary.leave)}
            {stat('Late', summary.late)}
            {stat('Week Off', summary.weekOff)}
            {stat('Holidays', summary.holiday)}
            {stat('Working Days', summary.totalWorkingDays)}
          </div>

          <Card size="small" title="Daily Attendance (HR record)">
            <Table size="small" rowKey="_id" columns={columns} dataSource={data.records} pagination={false} scroll={{ x: 'max-content', y: 420 }} locale={{ emptyText: 'No attendance recorded for this month' }} />
          </Card>

          {data.fieldCheckIns?.length > 0 && (
            <Card size="small" title="Field Visit Check-ins (Sales Executive app)">
              <Table size="small" rowKey="_id" columns={visitColumns} dataSource={data.fieldCheckIns} pagination={{ pageSize: 15, size: 'small' }} scroll={{ x: 'max-content' }} />
            </Card>
          )}

          <Card size="small" title="Leave Balance & Applications">
            <Descriptions size="small" column={{ xs: 2, sm: 4 }} bordered className="mb-2">
              <Descriptions.Item label="Casual">{balance.casual ?? 0}</Descriptions.Item>
              <Descriptions.Item label="Sick">{balance.sick ?? 0}</Descriptions.Item>
              <Descriptions.Item label="Earned">{balance.earned ?? 0}</Descriptions.Item>
              <Descriptions.Item label="Unpaid taken">{balance.unpaid ?? 0}</Descriptions.Item>
            </Descriptions>
            <Table size="small" rowKey="_id" columns={leaveColumns} dataSource={leaves?.applications || []} pagination={{ pageSize: 10, size: 'small' }} scroll={{ x: 'max-content' }} locale={{ emptyText: 'No leave applications' }} />
          </Card>
        </>
      )}
    </div>
  );
}
