import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Form, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { CheckOutlined, CloseOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import userService from '../../services/userService.js';

const PendingSignups = () => {
  const [rows, setRows] = useState([]);
  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pending, options, catalogue] = await Promise.all([
        userService.getPendingSignups(),
        userService.getAssignmentOptions(),
        userService.getRoleCatalogue().catch(() => null),
      ]);
      setRows(pending.data || []);
      setBranches(options.data?.branches || []);
      const list = catalogue?.data?.roles || [];
      setRoles(Array.isArray(list) ? list : []);
    } catch (error) {
      message.error(error.message || 'Unable to load pending requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openReview = (row) => {
    setReviewing(row);
    form.setFieldsValue({ role: row.role, assignedBranches: branches.length === 1 ? [branches[0]._id] : [] });
  };

  const approve = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const response = await userService.approveSignup(reviewing._id, {
        role: values.role,
        assignedBranches: values.assignedBranches,
        permissionMode: 'role_default',
      });
      message.success(response.message || 'Approved');
      setReviewing(null);
      load();
    } catch (error) {
      if (error?.errorFields) return;
      message.error(error.message || 'Unable to approve');
    } finally {
      setSaving(false);
    }
  };

  const reject = async (row) => {
    try {
      const response = await userService.rejectSignup(row._id);
      message.success(response.message || 'Request rejected');
      load();
    } catch (error) {
      message.error(error.message || 'Unable to reject');
    }
  };

  const roleName = (value) => roles.find((role) => role.key === value)?.name
    || String(value || '').replace(/_/g, ' ');
  // Self-service roles only: staff and manager roles, never global, admin or dealer.
  const roleOptions = (roles.length ? roles.filter((role) => (role.rank ?? 0) <= 50 && role.key !== 'dealer') : [{ key: reviewing?.role }])
    .map((role) => ({ value: role.key, label: role.name || roleName(role.key) }))
    .filter((option) => option.value);

  const columns = [
    { title: 'Name', dataIndex: 'name', key: 'name' },
    { title: 'Mobile', dataIndex: 'phone', key: 'phone' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    {
      title: 'Requested role',
      dataIndex: 'role',
      key: 'role',
      render: (value) => <Tag color="orange" style={{ textTransform: 'capitalize' }}>{roleName(value)}</Tag>,
    },
    {
      title: 'Requested on',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value) => dayjs(value).format('DD MMM YYYY, hh:mm A'),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_, row) => (
        <Space>
          <Button type="primary" size="small" icon={<CheckOutlined />} onClick={() => openReview(row)}>Review</Button>
          <Popconfirm
            title="Reject this request?"
            description="The pending account is removed."
            okText="Reject"
            okButtonProps={{ danger: true }}
            onConfirm={() => reject(row)}
          >
            <Button size="small" danger icon={<CloseOutlined />}>Reject</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800 m-0">Pending Sign-up Requests</h2>
          <p className="text-xs text-gray-500 m-0">
            New staff request a role at sign-in. Approving assigns branches and gives that role&apos;s default access.
            Fine-tune or remove access afterwards in User Management.
          </p>
        </div>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
      </div>
      <Table
        rowKey="_id"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={false}
        locale={{ emptyText: <Empty description="No pending requests" /> }}
      />
      <Modal
        title={reviewing ? `Approve ${reviewing.name}` : ''}
        open={Boolean(reviewing)}
        onCancel={() => setReviewing(null)}
        onOk={approve}
        okText="Approve and activate"
        confirmLoading={saving}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="role" label="Role" rules={[{ required: true, message: 'Select a role' }]}>
            <Select options={roleOptions} />
          </Form.Item>
          <Form.Item
            name="assignedBranches"
            label="Branches"
            rules={[{ required: true, type: 'array', min: 1, message: 'Assign at least one branch' }]}
          >
            <Select
              mode="multiple"
              placeholder="Select branches"
              optionFilterProp="label"
              options={branches.map((branch) => ({
                value: branch._id,
                label: `${branch.branchCode ? `${branch.branchCode} — ` : ''}${branch.name}`,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default PendingSignups;
