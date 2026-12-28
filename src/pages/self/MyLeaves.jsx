import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Checkbox, DatePicker, Form, Input, Modal, Popconfirm, Select, Spin, Table, Tag, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import selfService from '../../services/selfService.js';
import { NOT_LINKED_TEXT, formatDate } from './format.js';

const LEAVE_STATUS_COLORS = { Pending: 'gold', Approved: 'green', Rejected: 'red', Cancelled: 'default' };
const LEAVE_TYPES = ['Casual', 'Sick', 'Earned', 'Unpaid', 'Compensatory'];

export default function MyLeaves({ onChange }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const halfDay = Form.useWatch('isHalfDay', form);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await selfService.getLeaves();
      setData(res?.success ? res.data : null);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const apply = async () => {
    let values;
    try { values = await form.validateFields(); } catch { return; }
    const [from, to] = values.isHalfDay ? [values.day, values.day] : values.range;
    setSaving(true);
    try {
      const res = await selfService.applyLeave({
        leaveType: values.leaveType,
        fromDate: from.format('YYYY-MM-DD'),
        toDate: to.format('YYYY-MM-DD'),
        isHalfDay: Boolean(values.isHalfDay),
        reason: values.reason,
      });
      if (res?.success) {
        message.success(res.message || 'Leave applied');
        setOpen(false);
        form.resetFields();
        load();
        onChange?.();
      }
    } catch (error) {
      message.error(error.message || 'Could not apply leave');
    } finally {
      setSaving(false);
    }
  };

  const cancel = async (id) => {
    try {
      const res = await selfService.cancelLeave(id);
      if (res?.success) { message.success('Leave cancelled'); load(); onChange?.(); }
    } catch (error) {
      message.error(error.message || 'Could not cancel');
    }
  };

  if (loading) return <div className="flex justify-center py-16"><Spin /></div>;
  if (!data) return <Alert type="error" showIcon message="Could not load your leaves. Please try again." />;
  if (!data.linked) return <Alert type="warning" showIcon message={NOT_LINKED_TEXT} />;

  const balance = data.balance || {};
  const columns = [
    { title: 'Applied On', dataIndex: 'createdAt', width: 100, render: formatDate },
    { title: 'Type', dataIndex: 'leaveType', width: 100 },
    { title: 'From', dataIndex: 'fromDate', width: 100, render: formatDate },
    { title: 'To', dataIndex: 'toDate', width: 100, render: formatDate },
    { title: 'Days', dataIndex: 'days', width: 60, align: 'right' },
    { title: 'Reason', dataIndex: 'reason', ellipsis: true },
    {
      title: 'Status', dataIndex: 'status', width: 150,
      render: (v, r) => (
        <div>
          <Tag color={LEAVE_STATUS_COLORS[v] || 'default'}>{v}</Tag>
          {v === 'Rejected' && r.rejectionReason && <div className="text-[11px] text-red-500">{r.rejectionReason}</div>}
        </div>
      ),
    },
    {
      title: '', key: 'action', width: 80,
      render: (_, r) => (r.status === 'Pending' ? (
        <Popconfirm title="Cancel this leave request?" okText="Yes, cancel" onConfirm={() => cancel(r._id)}>
          <Button size="small" danger type="link">Cancel</Button>
        </Popconfirm>
      ) : null),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Casual', balance.casual], ['Sick', balance.sick], ['Earned', balance.earned], ['Unpaid taken', balance.unpaid]].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
            <div className="text-xl font-bold text-blue-600">{value ?? 0}</div>
          </div>
        ))}
      </div>

      <Card size="small" title="My Leave Requests"
        extra={<Button type="primary" icon={<PlusOutlined />} style={{ background: '#FF5F03', borderColor: '#FF5F03' }} onClick={() => setOpen(true)}>Apply Leave</Button>}>
        <Table size="small" rowKey="_id" columns={columns} dataSource={data.applications || []} pagination={{ pageSize: 10, size: 'small' }} scroll={{ x: 'max-content' }} locale={{ emptyText: 'No leave applications yet' }} />
      </Card>

      <Modal open={open} title="Apply for Leave" okText="Apply" confirmLoading={saving} onOk={apply} onCancel={() => setOpen(false)} destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={{ leaveType: 'Casual', isHalfDay: false }}>
          <Form.Item name="leaveType" label="Leave type" rules={[{ required: true }]}>
            <Select options={LEAVE_TYPES.map((t) => ({ value: t, label: t }))} />
          </Form.Item>
          <Form.Item name="isHalfDay" valuePropName="checked">
            <Checkbox>Half day</Checkbox>
          </Form.Item>
          {halfDay ? (
            <Form.Item name="day" label="Date" rules={[{ required: true, message: 'Choose the date' }]}>
              <DatePicker className="w-full" format="DD/MM/YYYY" disabledDate={(d) => d.isBefore(dayjs().subtract(7, 'day'), 'day')} />
            </Form.Item>
          ) : (
            <Form.Item name="range" label="From – To" rules={[{ required: true, message: 'Choose the dates' }]}>
              <DatePicker.RangePicker className="w-full" format="DD/MM/YYYY" disabledDate={(d) => d.isBefore(dayjs().subtract(7, 'day'), 'day')} />
            </Form.Item>
          )}
          <Form.Item name="reason" label="Reason" rules={[{ required: true, min: 3, message: 'Write the reason' }]}>
            <Input.TextArea rows={3} maxLength={500} placeholder="Reason for leave" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
