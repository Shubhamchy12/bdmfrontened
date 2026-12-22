import React, { useState, useEffect, useMemo } from 'react';
import { Table, Card, Tag, Row, Col, Statistic, Space, Button, Input, Typography, Modal, Descriptions } from 'antd';
import { CarOutlined, ReloadOutlined, SearchOutlined, EyeOutlined } from '@ant-design/icons';
import api from '../../config/api';
import dayjs from 'dayjs';

const { Title, Text } = Typography;

const statusColor = {
  assigned: 'gold', in_transit: 'blue', reached: 'cyan', delivered: 'green',
  partially_delivered: 'orange', failed: 'red', rescheduled: 'purple',
};
const OPEN_STATUSES = ['assigned', 'in_transit', 'reached', 'rescheduled'];
const DONE_STATUSES = ['delivered', 'partially_delivered'];
const label = (s) => (s ? s.replace(/_/g, ' ').toUpperCase() : '—');

export default function DEMyDeliveries() {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [detailModal, setDetailModal] = useState(false);
  const [stats, setStats] = useState({ total: 0, inTransit: 0, completed: 0, pending: 0 });

  const load = async () => {
    setLoading(true);
    try {
      // The server limits this list to the signed-in delivery executive's own deliveries.
      const res = await api.get('/deliveries', { params: { limit: 100 } });
      const all = res?.data || [];
      setDeliveries(all);
      setStats({
        total: all.length,
        inTransit: all.filter((d) => ['in_transit', 'reached'].includes(d.status)).length,
        completed: all.filter((d) => DONE_STATUSES.includes(d.status)).length,
        pending: all.filter((d) => OPEN_STATUSES.includes(d.status) && !['in_transit', 'reached'].includes(d.status)).length,
      });
    } catch (err) {
      console.error('DEMyDeliveries load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    if (!search) return deliveries;
    const q = search.toLowerCase();
    return deliveries.filter((d) =>
      d.deliveryNumber?.toLowerCase().includes(q)
      || d.orderNumber?.toLowerCase().includes(q)
      || d.dealerName?.toLowerCase().includes(q)
      || d.vehicleNumber?.toLowerCase().includes(q)
    );
  }, [deliveries, search]);

  const columns = [
    { title: '#', key: 'idx', render: (_, __, i) => i + 1, width: 55 },
    {
      title: 'Delivery #', dataIndex: 'deliveryNumber', key: 'deliveryNumber',
      render: (v) => <Text strong style={{ color: '#FF5F03' }}>{v || '—'}</Text>,
    },
    { title: 'Order #', dataIndex: 'orderNumber', key: 'orderNumber', render: (v) => v || <Text type="secondary">—</Text> },
    { title: 'Dealer', dataIndex: 'dealerName', key: 'dealerName', render: (v) => v || <Text type="secondary">—</Text> },
    {
      title: 'Vehicle', dataIndex: 'vehicleNumber', key: 'vehicleNumber',
      render: (v) => v ? <Tag color="cyan"><CarOutlined /> {v}</Tag> : <Text type="secondary">—</Text>,
    },
    { title: 'Trip', dataIndex: 'tripNumber', key: 'tripNumber', render: (v) => v || <Text type="secondary">—</Text> },
    {
      title: 'Date', dataIndex: 'deliveryDate', key: 'deliveryDate',
      render: (d) => d ? dayjs(d).format('DD MMM YYYY') : '—',
    },
    {
      title: 'Status', dataIndex: 'status', key: 'status',
      render: (s) => <Tag color={statusColor[s] || 'default'}>{label(s)}</Tag>,
    },
    {
      title: 'Actions', key: 'actions',
      render: (_, r) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => { setSelected(r); setDetailModal(true); }}>View</Button>
      ),
    },
  ];

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: '#FF5F03' }}>My Deliveries</Title>
          <Text type="secondary">Deliveries assigned to you</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ background: '#fff7f0', border: '1px solid #FF5F03' }}>
            <Statistic title="Total" value={stats.total} valueStyle={{ color: '#FF5F03' }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ background: '#fffbe6', border: '1px solid #faad14' }}>
            <Statistic title="Pending" value={stats.pending} valueStyle={{ color: '#faad14' }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ background: '#e6f7ff', border: '1px solid #1890ff' }}>
            <Statistic title="In Transit" value={stats.inTransit} valueStyle={{ color: '#1890ff' }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false} style={{ background: '#f6ffed', border: '1px solid #52c41a' }}>
            <Statistic title="Completed" value={stats.completed} valueStyle={{ color: '#52c41a' }} />
          </Card>
        </Col>
      </Row>

      <Card style={{ marginBottom: 16 }}>
        <Input
          prefix={<SearchOutlined />}
          placeholder="Search delivery #, order #, dealer, vehicle..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: 400 }}
          allowClear
        />
      </Card>

      <Card>
        <Table
          columns={columns}
          dataSource={filtered}
          rowKey="_id"
          loading={loading}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t) => `${t} deliveries` }}
          scroll={{ x: 1000 }}
          locale={{ emptyText: 'No deliveries assigned yet.' }}
        />
      </Card>

      <Modal
        title={<Space><CarOutlined style={{ color: '#FF5F03' }} />Delivery — {selected?.deliveryNumber}</Space>}
        open={detailModal}
        onCancel={() => { setDetailModal(false); setSelected(null); }}
        footer={null}
        width={600}
      >
        {selected && (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="Delivery #">{selected.deliveryNumber}</Descriptions.Item>
            <Descriptions.Item label="Status">
              <Tag color={statusColor[selected.status] || 'default'}>{label(selected.status)}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Order #">{selected.orderNumber || '—'}</Descriptions.Item>
            <Descriptions.Item label="Dealer">{selected.dealerName || '—'}</Descriptions.Item>
            <Descriptions.Item label="Driver">{selected.driverName || '—'}</Descriptions.Item>
            <Descriptions.Item label="Vehicle">{selected.vehicleNumber || '—'}</Descriptions.Item>
            <Descriptions.Item label="Trip">{selected.tripNumber || '—'}</Descriptions.Item>
            <Descriptions.Item label="Date">{selected.deliveryDate ? dayjs(selected.deliveryDate).format('DD MMM YYYY') : '—'}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}
