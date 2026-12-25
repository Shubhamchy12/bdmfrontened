import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Select, Tag, Card, Popconfirm, Segmented, message } from 'antd';
import { ReloadOutlined, WhatsAppOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';

const STATUS = {
  open: { color: 'orange', label: 'Open' },
  sent: { color: 'green', label: 'Sent' },
  closed: { color: 'default', label: 'Closed' },
};
const fmtTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

// WhatsApp message: bold is *asterisks*; lines with no value are left out.
// The image URL goes first so WhatsApp can show the picture as a link preview
// (wa.me cannot attach an image).
export const buildEnquiryMessage = (enquiry) => {
  const p = enquiry.productSnapshot || {};
  const lines = [];
  if (p.imageUrl) lines.push(p.imageUrl, '');
  if (p.name) lines.push(`*${String(p.name).toUpperCase()}*`);
  if (p.code) lines.push(`*Product Code* - ${p.code}`);
  if (p.colour) lines.push(`*Colour* - ${p.colour}`);
  if (p.dimension) lines.push(`*Dimension* - ${p.dimension}`);
  if (p.finish) lines.push(`*Finish* - ${p.finish}`);
  if (p.brand) lines.push(`*Brand* - ${p.brand}`);
  if (p.features) lines.push('*Features*', String(p.features).trim());
  if (Number(p.mrp) > 0) lines.push(`*MRP* - \u20B9 ${Number(p.mrp).toFixed(2)}`);
  if (p.knowMoreUrl) lines.push(`*Know More* - ${p.knowMoreUrl}`);
  if (Number(enquiry.quantity) > 0) {
    lines.push(`Qty: ${enquiry.quantity} box${Number(enquiry.sqft) > 0 ? ` (${enquiry.sqft} sq.ft)` : ''}`);
  }
  if (enquiry.customerName) lines.push(`Customer: ${enquiry.customerName}`);
  return lines.join('\n');
};

export default function ProductEnquiries() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeService.getProductEnquiries({
        page, limit: pageSize, ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}),
      });
      setRows(res.data?.data || []);
      setTotal(res.data?.pagination?.totalItems || 0);
    } catch (error) {
      message.error(error?.response?.data?.message || 'Could not load enquiries.');
    } finally {
      setLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => { load(); }, [load]);

  const sendOnWhatsApp = async (row) => {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildEnquiryMessage(row))}`, '_blank', 'noopener,noreferrer');
    try {
      await financeService.markProductEnquirySent(row._id);
      message.success('Marked as sent');
      load();
    } catch (error) {
      message.error(error?.response?.data?.message || 'Could not mark as sent.');
    }
  };

  const close = async (row) => {
    try {
      await financeService.closeProductEnquiry(row._id);
      message.success('Enquiry closed');
      load();
    } catch (error) {
      message.error(error?.response?.data?.message || 'Could not close the enquiry.');
    }
  };

  const columns = [
    {
      title: 'Product', render: (_, r) => (
        <div className="flex items-center gap-3">
          {r.productSnapshot?.imageUrl
            ? <img src={r.productSnapshot.imageUrl} alt="" className="h-12 w-12 rounded border object-cover" />
            : <div className="h-12 w-12 rounded border bg-gray-100" />}
          <div>
            <div className="font-medium">{r.productSnapshot?.name}</div>
            <div className="text-xs text-gray-500">{r.productSnapshot?.code}</div>
          </div>
        </div>
      ),
    },
    { title: 'Sales Executive', render: (_, r) => r.requestedBy?.name || '-' },
    { title: 'Customer', dataIndex: 'customerName', render: (v) => v || '-' },
    {
      title: 'Qty', render: (_, r) => (Number(r.quantity) > 0
        ? `${r.quantity} box${Number(r.sqft) > 0 ? ` (${r.sqft} sq.ft)` : ''}` : '-'),
    },
    { title: 'Note', dataIndex: 'note', render: (v) => v || '-' },
    { title: 'Time', dataIndex: 'createdAt', render: fmtTime },
    {
      title: 'Status', dataIndex: 'status', render: (v, r) => (
        <div>
          <Tag color={STATUS[v]?.color}>{STATUS[v]?.label || v}</Tag>
          {v === 'sent' && r.sentBy?.name ? <div className="text-xs text-gray-500">by {r.sentBy.name}</div> : null}
        </div>
      ),
    },
    {
      title: '', fixed: 'right', width: 220, render: (_, r) => (
        <div className="flex gap-2">
          {r.status !== 'closed' ? (
            <Button
              size="small" icon={<WhatsAppOutlined />} onClick={() => sendOnWhatsApp(r)}
              style={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' }}
            >
              Send on WhatsApp
            </Button>
          ) : null}
          {r.status !== 'closed' ? (
            <Popconfirm title="Close this enquiry?" onConfirm={() => close(r)}>
              <Button size="small">Close</Button>
            </Popconfirm>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="p-4">
      <Card
        title="Product Enquiries"
        extra={<Button icon={<ReloadOutlined />} onClick={load}>Refresh</Button>}
      >
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Segmented
            value={status}
            onChange={(v) => { setPage(1); setStatus(v); }}
            options={[
              { label: 'Open', value: 'open' },
              { label: 'Sent', value: 'sent' },
              { label: 'Closed', value: 'closed' },
              { label: 'All', value: '' },
            ]}
          />
          <Input.Search
            allowClear placeholder="Search product, code, customer or executive" style={{ width: 320 }}
            onSearch={(v) => { setPage(1); setSearch(v); }}
          />
        </div>
        <Table
          rowKey="_id" size="small" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 1000 }}
          pagination={{ current: page, pageSize, total, showSizeChanger: false, onChange: setPage }}
        />
        <p className="mt-2 text-xs text-gray-500">
          WhatsApp opens without a number: pick the group. The picture is sent as a link on the first line, so WhatsApp shows it as a preview.
        </p>
      </Card>
    </div>
  );
}
