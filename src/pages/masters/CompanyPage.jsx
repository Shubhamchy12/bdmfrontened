import { useCallback, useEffect, useState } from 'react';
import {
  Button, Card, Col, Form, Input, Modal, Popconfirm, Row, Select,
  Space, Statistic, Switch, Table, Tag, message,
} from 'antd';
import {
  DeleteOutlined, EditOutlined, EyeOutlined, PlusOutlined,
  ReloadOutlined, SearchOutlined, ShopOutlined,
} from '@ant-design/icons';
import RecordDetailModal from '../../components/RecordDetailModal.jsx';
import masterService from '../../services/masterService.js';

const STATES = [
  'Karnataka', 'Maharashtra', 'Gujarat', 'Tamil Nadu', 'Telangana', 'Kerala',
  'Andhra Pradesh', 'Delhi', 'Uttar Pradesh', 'Rajasthan', 'Madhya Pradesh', 'West Bengal',
];

const initialValues = { status: 'active', isDefault: false };

const CompanyPage = () => {
  const [form] = Form.useForm();
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(undefined);
  const [editing, setEditing] = useState(null);
  const [viewRecord, setViewRecord] = useState(null);
  const [open, setOpen] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });

  const load = useCallback(async (page = 1, pageSize = 20) => {
    setLoading(true);
    try {
      const response = await masterService.getCompanies({ page, limit: pageSize, search, status });
      if (response.success) {
        setCompanies(response.data || []);
        setPagination({
          current: response.pagination?.currentPage || page,
          pageSize,
          total: response.pagination?.totalItems || 0,
        });
      }
    } catch (error) {
      message.error(error.message || 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => { load(1, pagination.pageSize); }, [load]);

  const showCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue(initialValues);
    setOpen(true);
  };

  const showEdit = (record) => {
    setEditing(record);
    form.setFieldsValue({ ...initialValues, ...record });
    setOpen(true);
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const response = editing
        ? await masterService.updateCompany(editing._id, values)
        : await masterService.createCompany(values);
      if (response.success) {
        message.success(editing ? 'Company updated' : 'Company created');
        setOpen(false);
        form.resetFields();
        await load(editing ? pagination.current : 1, pagination.pageSize);
      }
    } catch (error) {
      if (!error.errorFields) message.error(error.message || 'Failed to save company');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      const response = await masterService.deleteCompany(id);
      if (response.success) {
        message.success(response.message || 'Company deleted');
        load(1, pagination.pageSize);
      }
    } catch (error) {
      message.error(error.message || 'Failed to delete company');
    }
  };

  const columns = [
    {
      title: 'Company',
      render: (_, record) => (
        <div>
          <div className="font-semibold text-gray-800">
            {record.legalName}
            {record.isDefault && <Tag color="orange" className="ml-2">PRIMARY</Tag>}
          </div>
          {record.tradeName && <div className="text-xs text-gray-500">{record.tradeName}</div>}
        </div>
      ),
    },
    { title: 'GSTIN', dataIndex: 'gstin', render: (value) => <span className="font-mono">{value || '—'}</span> },
    { title: 'PAN', dataIndex: 'pan', render: (value) => value || '—' },
    { title: 'Location', render: (_, record) => [record.city, record.state].filter(Boolean).join(', ') || '—' },
    {
      title: 'Status', dataIndex: 'status', width: 100,
      render: (value) => <Tag color={value === 'active' ? 'green' : 'default'}>{value?.toUpperCase()}</Tag>,
    },
    {
      title: 'Actions', width: 140,
      render: (_, record) => (
        <Space>
          <Button type="text" icon={<EyeOutlined />} className="text-blue-600" onClick={() => setViewRecord(record)} />
          <Button type="text" icon={<EditOutlined />} onClick={() => showEdit(record)} />
          <Popconfirm
            title="Delete this company?"
            description={record.isDefault ? 'Mark another company as primary first.' : 'It will be moved to the Recycle Bin.'}
            onConfirm={() => remove(record._id)}
          >
            <Button type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-orange-50 flex items-center justify-center">
            <ShopOutlined className="text-[#FF5F03] text-xl" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">Company Master</h1>
            <p className="text-sm text-gray-500">Legal entities and their GST registrations</p>
          </div>
        </div>
        <Button type="primary" icon={<PlusOutlined />} size="large" onClick={showCreate}>Add Company</Button>
      </div>

      <Row gutter={16} className="mb-5">
        <Col span={8}><Card size="small"><Statistic title="Total Companies" value={pagination.total} /></Card></Col>
        <Col span={8}><Card size="small"><Statistic title="Active on this page" value={companies.filter((item) => item.status === 'active').length} valueStyle={{ color: '#16a34a' }} /></Card></Col>
        <Col span={8}><Card size="small"><Statistic title="Inactive on this page" value={companies.filter((item) => item.status === 'inactive').length} /></Card></Col>
      </Row>

      <div className="bg-white rounded-lg border border-gray-200">
        <div className="p-4 border-b flex flex-wrap gap-3">
          <Input className="w-72" prefix={<SearchOutlined />} placeholder="Search name, GSTIN, PAN, city" value={search} onChange={(event) => setSearch(event.target.value)} allowClear />
          <Select className="w-40" placeholder="All statuses" value={status} onChange={setStatus} allowClear options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
          <Button icon={<ReloadOutlined />} onClick={() => load(1, pagination.pageSize)}>Refresh</Button>
        </div>
        <Table
          rowKey="_id"
          columns={columns}
          dataSource={companies}
          loading={loading}
          pagination={{ ...pagination, showSizeChanger: true, showTotal: (total) => `${total} companies` }}
          onChange={(next) => load(next.current, next.pageSize)}
        />
      </div>

      <RecordDetailModal
        open={Boolean(viewRecord)}
        onClose={() => setViewRecord(null)}
        title={`Company — ${viewRecord?.legalName || ''}`}
        subtitle={viewRecord?.gstin}
        sections={viewRecord ? [
          {
            title: 'Identification',
            fields: [
              { label: 'Legal Name', value: viewRecord.legalName, span: 2 },
              { label: 'Status', value: viewRecord.status, type: 'tag', tagColor: viewRecord.status === 'active' ? 'green' : 'default', alwaysShow: true },
              { label: 'Trade Name', value: viewRecord.tradeName, span: 2 },
              { label: 'Primary', value: viewRecord.isDefault ? 'Yes' : 'No', alwaysShow: true },
            ],
          },
          {
            title: 'Statutory',
            fields: [
              { label: 'GSTIN', value: viewRecord.gstin, type: 'code' },
              { label: 'PAN', value: viewRecord.pan, type: 'code' },
              { label: 'State', value: viewRecord.state },
            ],
          },
          {
            title: 'Address & Contact',
            fields: [
              { label: 'Address', value: viewRecord.address, span: 3 },
              { label: 'City', value: viewRecord.city },
              { label: 'PIN Code', value: viewRecord.pinCode },
              { label: 'Phone', value: viewRecord.phone },
              { label: 'Email', value: viewRecord.email },
            ],
          },
        ] : []}
      />

      <Modal title={editing ? 'Edit Company' : 'Add Company'} open={open} onCancel={() => setOpen(false)} onOk={save} confirmLoading={saving} width={900} destroyOnHidden>
        <Form form={form} layout="vertical" initialValues={initialValues} className="mt-4">
          <Row gutter={16}>
            <Col span={16}><Form.Item name="legalName" label="Legal Name" rules={[{ required: true, message: 'Legal name is required' }]}><Input placeholder="BDM Granimarmo Private Limited" /></Form.Item></Col>
            <Col span={8}><Form.Item name="status" label="Status"><Select options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></Form.Item></Col>
          </Row>
          <Row gutter={16}>
            <Col span={16}><Form.Item name="tradeName" label="Trade Name"><Input placeholder="BDM Tiles" /></Form.Item></Col>
            <Col span={8}><Form.Item name="isDefault" label="Primary Company" valuePropName="checked" tooltip="The primary company is the main identity printed on documents. Only one company can be primary."><Switch /></Form.Item></Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}><Form.Item name="gstin" label="GSTIN" rules={[{ required: true, message: 'GST number is required' }]}><Input maxLength={15} /></Form.Item></Col>
            <Col span={8}><Form.Item name="pan" label="PAN"><Input maxLength={10} /></Form.Item></Col>
            <Col span={8}><Form.Item name="state" label="State"><Select showSearch allowClear options={STATES.map((name) => ({ value: name, label: name }))} /></Form.Item></Col>
          </Row>
          <Form.Item name="address" label="Address"><Input.TextArea rows={2} /></Form.Item>
          <Row gutter={16}>
            <Col span={6}><Form.Item name="city" label="City"><Input /></Form.Item></Col>
            <Col span={6}><Form.Item name="pinCode" label="PIN Code"><Input maxLength={6} /></Form.Item></Col>
            <Col span={6}><Form.Item name="phone" label="Phone"><Input /></Form.Item></Col>
            <Col span={6}><Form.Item name="email" label="Email" rules={[{ type: 'email' }]}><Input /></Form.Item></Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
};

export default CompanyPage;
