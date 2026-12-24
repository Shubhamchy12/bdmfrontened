import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert, Button, Card, DatePicker, Descriptions, Form, Image, Input, InputNumber, Modal, Select, Skeleton, Space, Table, Tabs, Tag, Typography, message,
} from 'antd';
import { ArrowLeftOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import getImageUrl from '../../utils/imageUrl.js';
import { formatKm } from '../../utils/fieldDevice.js';
import { DayView } from '../field/FieldTracking.jsx';
import { PerformanceView } from '../field/FieldProgress.jsx';
import { TargetBar, purposeLabel, VISIT_STATUS, VISIT_TYPE_LABEL } from '../field/fieldUi.jsx';
import { lastSeen, TRACKING, useSeManagerGate, WORK_STATUS } from './SEManagement.jsx';

const { Title, Text } = Typography;
const money = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const tm = (d) => (d ? dayjs(d).format('hh:mm A') : '—');
const dt = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
const fix = (loc) => (loc && Number.isFinite(Number(loc.lat))
  ? <a href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=17/${loc.lat}/${loc.lng}`} target="_blank" rel="noreferrer">{Number(loc.lat).toFixed(5)}, {Number(loc.lng).toFixed(5)}</a>
  : '—');

function RangePick({ value, onChange }) {
  return (
    <DatePicker.RangePicker value={value} allowClear={false} format="DD MMM YYYY" onChange={(v) => v && onChange(v)}
      disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))}
      presets={[
        { label: 'Last 7 days', value: [dayjs().subtract(6, 'day'), dayjs()] },
        { label: 'This month', value: [dayjs().startOf('month'), dayjs()] },
        { label: 'Last 30 days', value: [dayjs().subtract(29, 'day'), dayjs()] },
      ]} />
  );
}

function AssignTarget({ open, executive, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [meta, setMeta] = useState(null);
  const [busy, setBusy] = useState(false);
  const period = Form.useWatch('period', form);
  const metric = Form.useWatch('targetMetric', form);
  useEffect(() => {
    if (!open) return;
    fieldService.targetMeta().then((r) => setMeta(r.data)).catch(() => setMeta(null));
    form.setFieldsValue({ targetMetric: 'visits', period: 'daily', range: [dayjs(), dayjs().endOf('month')] });
  }, [open, form]);
  const unit = meta?.metrics?.find((m) => m.value === metric)?.unit;
  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      await fieldService.createTarget({
        title: v.title, targetMetric: v.targetMetric, period: v.period, targetValue: v.targetValue,
        salesExecutive: executive._id, startDate: v.range[0].format('YYYY-MM-DD'), endDate: v.range[1].format('YYYY-MM-DD'), notes: v.notes,
      });
      message.success('Target assigned.');
      onSaved();
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title={`Assign a target to ${executive?.name || ''}`} okText="Assign" confirmLoading={busy} onOk={save} onCancel={onClose} destroyOnHidden>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="targetMetric" label="Measure" rules={[{ required: true }]}>
          <Select options={(meta?.metrics || []).map((m) => ({ value: m.value, label: m.label }))} />
        </Form.Item>
        <Form.Item name="period" label="Period" rules={[{ required: true }]}
          extra={period === 'daily' ? 'The value applies to each day in the date range.' : period === 'weekly' ? 'The value applies to each Monday-Sunday week in the range.' : 'The value applies to the whole date range.'}>
          <Select options={(meta?.periods || ['daily', 'weekly', 'monthly', 'quarterly']).map((p) => ({ value: p, label: p.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase()) }))} />
        </Form.Item>
        <Form.Item name="targetValue" label={unit === 'currency' ? 'Target (₹)' : 'Target (count)'} rules={[{ required: true, message: 'Enter the target' }, { type: 'number', min: 1, message: 'Must be more than 0' }]}>
          <InputNumber min={1} className="w-full" />
        </Form.Item>
        <Form.Item name="range" label="Valid from - to" rules={[{ required: true }]}><DatePicker.RangePicker className="w-full" format="DD MMM YYYY" /></Form.Item>
        <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Give the target a name' }]}><Input placeholder="e.g. Daily dealer visits - December" /></Form.Item>
        <Form.Item name="notes" label="Notes"><Input.TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  );
}

export default function SEExecutiveDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { allowed, isExecutive } = useSeManagerGate();
  const [params] = useSearchParams();
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [day, setDay] = useState(params.get('date') ? dayjs(params.get('date')) : dayjs());
  const [dayData, setDayData] = useState(null);
  const [dayLoading, setDayLoading] = useState(true);
  const [range, setRange] = useState([dayjs().subtract(29, 'day'), dayjs()]);
  const [rangeData, setRangeData] = useState(null);
  const [visits, setVisits] = useState(null);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    fieldService.executiveProfile(id).then((r) => setProfile(r.data)).catch((e) => setProfileError(e.message));
  }, [id, allowed]);
  useEffect(() => {
    if (!allowed) return;
    setDayLoading(true);
    fieldService.executiveDay(id, day.format('YYYY-MM-DD')).then((r) => setDayData(r.data)).catch(() => setDayData(null)).finally(() => setDayLoading(false));
  }, [id, day, allowed]);
  const loadRange = useCallback(() => {
    const [from, to] = range.map((d) => d.format('YYYY-MM-DD'));
    setRangeData(null); setVisits(null);
    fieldService.executiveRange(id, from, to).then((r) => setRangeData(r.data)).catch(() => setRangeData({ error: true }));
    fieldService.executiveVisits(id, { from, to }).then((r) => setVisits(r.data || [])).catch(() => setVisits([]));
  }, [id, range]);
  useEffect(() => { if (allowed) loadRange(); }, [loadRange, allowed]);

  if (isExecutive) return <Navigate to="/field" replace />;
  if (!allowed) return <Navigate to="/unauthorized" replace />;
  if (profileError) return <Alert type="error" showIcon message={profileError} action={<Button onClick={() => navigate('/se-app/management')}>Back</Button>} />;
  if (!profile) return <Skeleton active paragraph={{ rows: 10 }} />;

  const { user, employee } = profile;
  const status = dayData?.status;

  const visitColumns = [
    { title: 'Date', key: 'd', width: 110, render: (_, v) => <div>{dt(v.checkInAt)}<div className="text-xs text-gray-500">{tm(v.checkInAt)} – {tm(v.checkOutAt)}</div></div> },
    { title: 'Visited', key: 'n', width: 200, render: (_, v) => <div><b>{v.dealerName}</b><div><Tag className="!text-[10px]">{VISIT_TYPE_LABEL[v.visitType]}</Tag>{v.target?.code && <span className="text-xs text-gray-500">{v.target.code}</span>}</div></div> },
    { title: 'Address / PIN', key: 'a', width: 220, render: (_, v) => <div className="text-xs">{v.placeAddress || '—'}{v.placePincode && <div><b>PIN {v.placePincode}</b></div>}</div> },
    { title: 'GPS', key: 'g', width: 170, render: (_, v) => <div className="text-xs">{fix(v.checkInLocation)}{v.checkInLocation?.accuracy ? ` ±${Math.round(v.checkInLocation.accuracy)}m` : ''}{v.checkInLocation?.mocked && <Tag color="red" className="!ml-1 !text-[10px]">mock GPS reported</Tag>}</div> },
    { title: 'From previous', key: 'l', width: 150, render: (_, v) => (v.leg?.distanceKm != null ? <div><b>{formatKm(v.leg.distanceKm)}</b><div className="text-xs text-gray-500">from {v.leg.fromLabel}</div></div> : '—') },
    { title: 'Time', key: 'm', width: 70, render: (_, v) => (v.durationMinutes ? `${v.durationMinutes} min` : '—') },
    { title: 'Purpose / details', key: 'p', width: 240, render: (_, v) => (
      <div className="text-xs">
        <div>{purposeLabel(v.purpose)}</div>
        {v.productsDiscussed?.length > 0 && <div>Products: {v.productsDiscussed.join(', ')}</div>}
        {v.requirement && <div>Need: {v.requirement}</div>}
        {v.outcome && <div>Outcome: {v.outcome}</div>}
        {v.missedReason && <div className="text-red-600">Missed: {v.missedReason}</div>}
      </div>
    ) },
    { title: 'Result', key: 'r', width: 170, render: (_, v) => (
      <Space size={2} wrap>
        {v.generatedLead?._id && <Tag color="green">Lead {v.generatedLead.leadNumber}</Tag>}
        {v.quotation?._id && <Tag color="blue">{v.quotation.quotationNumber}</Tag>}
        {v.orderReceived && <Tag color="purple">Order {v.salesOrder?.orderNumber || ''} {v.orderValue ? money(v.orderValue) : ''}</Tag>}
        {v.nextFollowUpDate && <Tag>Follow-up {dayjs(v.nextFollowUpDate).format('DD MMM')}</Tag>}
      </Space>
    ) },
    { title: 'Status', key: 's', width: 100, render: (_, v) => <Tag color={VISIT_STATUS[v.status]?.color}>{VISIT_STATUS[v.status]?.text}</Tag> },
    { title: 'Photo', key: 'ph', width: 70, render: (_, v) => (v.checkInPhoto ? <Image src={getImageUrl(v.checkInPhoto)} width={44} height={44} className="rounded object-cover" /> : '—') },
  ];

  const attendanceColumns = [
    { title: 'Date', key: 'd', render: (_, a) => dt(a.date) },
    { title: 'Login', key: 'i', render: (_, a) => <div>{tm(a.punchIn)}<div className="text-xs text-gray-500">{a.punchInLocation?.address || fix(a.punchInLocation)}</div></div> },
    { title: 'Selfie', key: 'si', render: (_, a) => (a.punchInSelfie ? <Image src={getImageUrl(a.punchInSelfie)} width={44} height={44} className="rounded object-cover" /> : '—') },
    { title: 'Logout', key: 'o', render: (_, a) => <div>{tm(a.punchOut)}<div className="text-xs text-gray-500">{a.punchOut ? (a.punchOutLocation?.address || fix(a.punchOutLocation)) : ''}</div></div> },
    { title: 'Selfie', key: 'so', render: (_, a) => (a.punchOutSelfie ? <Image src={getImageUrl(a.punchOutSelfie)} width={44} height={44} className="rounded object-cover" /> : '—') },
    { title: 'Hours', dataIndex: 'totalHours' },
    { title: 'Status', key: 's', render: (_, a) => <Space size={2}><Tag color={{ Present: 'green', Late: 'gold', Absent: 'red' }[a.status]}>{a.status}</Tag>{a.lateMinutes > 0 && <Tag color="gold">{a.lateMinutes}m: {a.lateReason}</Tag>}</Space> },
    { title: 'Via', dataIndex: 'source' },
  ];

  const fu = profile.followUps || { leads: [], visits: [], scheduledVisits: [] };
  const followRows = [
    ...fu.leads.map((l) => ({ key: `l${l._id}`, due: l.dueAt, kind: 'Lead follow-up', who: `${l.name} (${l.leadNumber})`, note: l.status })),
    ...fu.visits.map((v) => ({ key: `v${v._id}`, due: v.dueAt, kind: 'Visit follow-up', who: v.target?.name, note: v.outcome })),
    ...fu.scheduledVisits.map((v) => ({ key: `s${v._id}`, due: v.dueAt, kind: 'Scheduled lead visit', who: v.lead?.name, note: v.remarks })),
  ].sort((a, b) => new Date(a.due) - new Date(b.due));

  const tabs = [
    {
      key: 'day', label: 'Day',
      children: (
        <>
          <DatePicker className="!mb-3" value={day} allowClear={false} format="ddd, DD MMM YYYY" onChange={(d) => d && setDay(d)} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
          <DayView data={dayData} loading={dayLoading} />
        </>
      ),
    },
    {
      key: 'performance', label: 'Performance',
      children: (
        <>
          <div className="mb-3"><RangePick value={range} onChange={setRange} /></div>
          {!rangeData ? <Skeleton active /> : rangeData.error ? <Alert type="error" showIcon message="Could not load performance" /> : <PerformanceView data={rangeData} />}
        </>
      ),
    },
    {
      key: 'visits', label: `Visits${visits ? ` (${visits.length})` : ''}`,
      children: (
        <>
          <div className="mb-3"><RangePick value={range} onChange={setRange} /></div>
          <Table rowKey="_id" size="small" loading={!visits} dataSource={visits || []} columns={visitColumns} scroll={{ x: 1600 }} pagination={{ pageSize: 25 }} />
        </>
      ),
    },
    { key: 'attendance', label: 'Attendance', children: <Table rowKey="_id" size="small" dataSource={profile.attendance} columns={attendanceColumns} scroll={{ x: 900 }} pagination={{ pageSize: 31, hideOnSinglePage: true }} /> },
    {
      key: 'expenses', label: 'Expenses',
      children: <Table rowKey="_id" size="small" dataSource={profile.expenses} pagination={{ pageSize: 20, hideOnSinglePage: true }} columns={[
        { title: 'No.', dataIndex: 'expenseNumber' }, { title: 'Date', render: (_, e) => dt(e.expenseDate) }, { title: 'Category', dataIndex: 'category' },
        { title: 'Description', dataIndex: 'description' }, { title: 'Amount', render: (_, e) => money(e.amount) }, { title: 'Status', render: (_, e) => <Tag>{e.status}</Tag> },
        { title: 'Bill', render: (_, e) => (e.billUpload?.[0] ? <Image src={getImageUrl(e.billUpload[0])} width={40} height={40} /> : '—') },
      ]} />,
    },
    {
      key: 'collections', label: 'Collections',
      children: <Table rowKey="_id" size="small" dataSource={profile.collections} pagination={{ pageSize: 20, hideOnSinglePage: true }} columns={[
        { title: 'No.', dataIndex: 'paymentNumber' }, { title: 'Date', render: (_, c) => dt(c.paymentDate) }, { title: 'Dealer', dataIndex: 'partyName' },
        { title: 'Mode', dataIndex: 'paymentMode' }, { title: 'Amount', render: (_, c) => money(c.amount) }, { title: 'Status', render: (_, c) => <Tag>{c.status}</Tag> },
        { title: 'Receipt', render: (_, c) => (c.receiptImage ? <Image src={getImageUrl(c.receiptImage)} width={40} height={40} /> : '—') },
      ]} />,
    },
    {
      key: 'followups', label: `Follow-ups (${followRows.length})`,
      children: <Table rowKey="key" size="small" dataSource={followRows} pagination={false} columns={[
        { title: 'Due', render: (_, r) => <span className={dayjs(r.due).isBefore(dayjs().startOf('day')) ? 'font-semibold text-red-600' : ''}>{dt(r.due)}</span> },
        { title: 'Type', dataIndex: 'kind' }, { title: 'With', dataIndex: 'who' }, { title: 'Note', dataIndex: 'note' },
      ]} />,
    },
    {
      key: 'targets', label: 'Targets',
      children: (
        <>
          <Button type="primary" icon={<PlusOutlined />} className="!mb-3" onClick={() => setAssigning(true)}>Assign target</Button>
          {!rangeData ? <Skeleton active /> : (rangeData.targets || []).length
            ? <Card size="small">{rangeData.targets.map((target) => <TargetBar key={target.incentiveId} t={target} />)}</Card>
            : <Alert type="info" showIcon message="No active targets for this executive." />}
          <AssignTarget open={assigning} executive={user} onClose={() => setAssigning(false)} onSaved={() => { setAssigning(false); loadRange(); }} />
        </>
      ),
    },
    {
      key: 'profile', label: 'Profile',
      children: (
        <>
          <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }} items={[
            { key: 'n', label: 'Name', children: user?.name },
            { key: 'e', label: 'Employee ID', children: employee?.empId || '—' },
            { key: 'd', label: 'Designation', children: employee?.designation || '—' },
            { key: 'dp', label: 'Department', children: employee?.department || '—' },
            { key: 'p', label: 'Phone', children: user?.phone || employee?.mobile || '—' },
            { key: 'em', label: 'Email', children: user?.email || '—' },
            { key: 'b', label: 'Branch', children: user?.defaultBranch?.name || '—' },
            { key: 'j', label: 'Joined', children: dt(employee?.joiningDate || employee?.dateOfJoining) },
            { key: 'l', label: 'Last login', children: user?.lastLogin ? dayjs(user.lastLogin).format('DD MMM YYYY hh:mm A') : '—' },
            { key: 's', label: 'Account', children: <Tag color={user?.status === 'Active' ? 'green' : 'red'}>{user?.status}</Tag> },
          ]} />
          <Card size="small" title={`Routes (${profile.routes.length})`} className="!mt-3">
            {profile.routes.length ? profile.routes.map((r) => <Tag key={r._id} color="orange">{r.name} · {r.visitFrequency === 'daily' ? 'Daily' : r.dayOfWeek || r.visitFrequency}</Tag>) : '—'}
          </Card>
          <Card size="small" title={`Dealers (${profile.dealers.length})`} className="!mt-3">
            <Table rowKey="_id" size="small" dataSource={profile.dealers} pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
              { title: 'Dealer', dataIndex: 'businessName' }, { title: 'Code', dataIndex: 'dealerCode' }, { title: 'City', dataIndex: 'city' }, { title: 'Phone', dataIndex: 'mobile' },
            ]} />
          </Card>
        </>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/se-app/management?date=${day.format('YYYY-MM-DD')}`)} />
        <div className="min-w-0 flex-1">
          <Title level={4} style={{ margin: 0 }}>{user?.name}</Title>
          <Text type="secondary">{employee?.empId || user?.username} · {employee?.designation || 'Market Executive'} · {user?.phone}</Text>
        </div>
        {status && (
          <Space wrap>
            <Tag color={WORK_STATUS[status.status]?.color}>{WORK_STATUS[status.status]?.text}</Tag>
            {status.tracking !== 'ended' && (
              <Tag color={TRACKING[status.tracking]?.color}>{TRACKING[status.tracking]?.text}{lastSeen(status) ? ` · ${lastSeen(status)}` : ''}</Tag>
            )}
          </Space>
        )}
      </div>
      <Tabs items={tabs} destroyOnHidden={false} />
    </div>
  );
}
