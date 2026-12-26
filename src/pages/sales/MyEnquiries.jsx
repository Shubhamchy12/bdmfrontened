import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Empty, Segmented, Table, Tag, message } from 'antd';
import { QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';
import { AVAILABILITY, PRICE_UNITS } from '../../utils/enquiryWhatsApp.js';

// Sales executive: every product enquiry they sent to accounts, with accounts' reply
// (available or not, quantity, price, delivery, details).

const fmtTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const inr = (v) => `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export default function MyEnquiries() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeService.getMyProductEnquiries();
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (error) {
      message.error(error?.response?.data?.message || error?.message || 'Could not load your enquiries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // The reply popup marks replies as seen; refresh when it does.
  useEffect(() => {
    const onChange = () => load();
    window.addEventListener('bdmtiles:product-enquiry-changed', onChange);
    return () => window.removeEventListener('bdmtiles:product-enquiry-changed', onChange);
  }, [load]);

  // Opening this page counts as reading every reply shown on it.
  useEffect(() => {
    rows.filter((r) => r.reply?.repliedAt && !r.replySeenAt)
      .forEach((r) => financeService.markProductEnquiryReplySeen(r._id).catch(() => {}));
  }, [rows]);

  const counts = useMemo(() => ({
    all: rows.length,
    waiting: rows.filter((r) => !r.reply?.repliedAt && r.status !== 'closed').length,
    answered: rows.filter((r) => r.reply?.repliedAt).length,
  }), [rows]);
  const shown = rows.filter((r) => (filter === 'waiting' ? !r.reply?.repliedAt && r.status !== 'closed'
    : filter === 'answered' ? r.reply?.repliedAt : true));

  const columns = [
    {
      title: 'Product', render: (_, r) => (
        <div className="flex items-center gap-3">
          {r.productSnapshot?.imageUrl
            ? <img src={r.productSnapshot.imageUrl} alt="" className="h-12 w-12 rounded border object-cover" />
            : <div className="h-12 w-12 rounded border bg-gray-100" />}
          <div className="min-w-0">
            <div className="font-medium">{r.productSnapshot?.name}</div>
            <div className="text-xs text-gray-500">{r.productSnapshot?.code}</div>
          </div>
        </div>
      ),
    },
    { title: 'Customer', dataIndex: 'customerName', width: 140, render: (v) => v || '-' },
    {
      title: 'Asked', width: 130, render: (_, r) => (
        <div className="text-xs">
          {Number(r.quantity) > 0 ? <div>{r.quantity} box{Number(r.sqft) > 0 ? ` (${r.sqft} sq.ft)` : ''}</div> : null}
          <div className="text-gray-400">{fmtTime(r.createdAt)}</div>
        </div>
      ),
    },
    {
      title: 'Accounts reply', render: (_, r) => {
        const reply = r.reply;
        if (!reply?.repliedAt) {
          return r.status === 'closed'
            ? <Tag>Closed without reply</Tag>
            : <Tag color="orange">Waiting for accounts</Tag>;
        }
        return (
          <div className="space-y-1 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Tag color={AVAILABILITY[reply.availability]?.color} className="mr-0">{AVAILABILITY[reply.availability]?.label}</Tag>
              {Number(reply.price) > 0 && <span className="font-semibold">{inr(reply.price)} / {PRICE_UNITS[reply.priceUnit] || 'box'}</span>}
              {Number(reply.availableQty) > 0 && <span className="text-gray-600">{reply.availableQty} box available</span>}
              {Number(reply.deliveryDays) > 0 && <span className="text-gray-600">Delivery in {reply.deliveryDays} day{Number(reply.deliveryDays) === 1 ? '' : 's'}</span>}
            </div>
            {reply.note && <div className="text-gray-700">{reply.note}</div>}
            <div className="text-xs text-gray-400">{reply.repliedBy?.name || 'Accounts'} · {fmtTime(reply.repliedAt)}</div>
          </div>
        );
      },
    },
  ];

  return (
    <div className="p-4">
      <Card
        title={<span><QuestionCircleOutlined className="mr-2 text-blue-600" />My Product Enquiries</span>}
        extra={<Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Segmented
            value={filter} onChange={setFilter}
            options={[
              { label: `All (${counts.all})`, value: 'all' },
              { label: `Waiting (${counts.waiting})`, value: 'waiting' },
              { label: `Answered (${counts.answered})`, value: 'answered' },
            ]}
          />
          <span className="text-xs text-gray-500">Send an enquiry from a quotation line with the "Enquiry" button.</span>
        </div>
        <Table
          rowKey="_id" size="middle" loading={loading} dataSource={shown} columns={columns} scroll={{ x: 900 }}
          rowClassName={(r) => (r.reply?.repliedAt && !r.replySeenAt ? 'bg-green-50' : '')}
          locale={{ emptyText: <Empty description="No enquiries yet" /> }}
          pagination={{ pageSize: 20, showSizeChanger: false }}
        />
      </Card>
    </div>
  );
}
