import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Input, Tag, Card, Popconfirm, Segmented, Modal, message } from 'antd';
import { ReloadOutlined, WhatsAppOutlined, SettingOutlined, CopyOutlined, MessageOutlined } from '@ant-design/icons';
import financeService from '../../services/financeService.js';
import EnquiryReplyModal from '../../components/finance/EnquiryReplyModal.jsx';
import {
  AVAILABILITY, buildEnquiryMessage, copyText, replyDetails, sendEnquiryToWhatsApp, whatsappResultMessage,
} from '../../utils/enquiryWhatsApp.js';

export { buildEnquiryMessage };

const STATUS = {
  open: { color: 'orange', label: 'Open' },
  sent: { color: 'cyan', label: 'Shared on WhatsApp' },
  answered: { color: 'green', label: 'Answered' },
  closed: { color: 'default', label: 'Closed' },
};
const fmtTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const errorText = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function ProductEnquiries() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [groupLink, setGroupLink] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkSaving, setLinkSaving] = useState(false);
  const [replyFor, setReplyFor] = useState(null);
  const pageSize = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await financeService.getProductEnquiries({
        page, limit: pageSize, ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}),
      });
      // The API client already returns the body: { success, data: [...], pagination }.
      setRows(Array.isArray(res?.data) ? res.data : []);
      setTotal(res?.pagination?.totalItems || 0);
    } catch (error) {
      message.error(errorText(error, 'Could not load enquiries.'));
    } finally {
      setLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => { load(); }, [load]);
  // The accounts popup marks enquiries as sent; refresh the list when it does.
  useEffect(() => {
    const onChange = () => load();
    window.addEventListener('bdmtiles:product-enquiry-changed', onChange);
    return () => window.removeEventListener('bdmtiles:product-enquiry-changed', onChange);
  }, [load]);
  useEffect(() => {
    financeService.getProductEnquirySettings()
      .then((res) => setGroupLink(res?.data?.whatsappGroupLink || ''))
      .catch(() => {});
  }, []);

  const sendOnWhatsApp = async (row) => {
    const result = await sendEnquiryToWhatsApp(row, groupLink);
    message.info(whatsappResultMessage(result), 6);
    try {
      await financeService.markProductEnquirySent(row._id);
      load();
    } catch (error) {
      message.error(errorText(error, 'Could not mark as sent.'));
    }
  };

  const copyMessage = async (row) => {
    if (await copyText(buildEnquiryMessage(row))) message.success('Message copied');
    else message.error('Could not copy the message.');
  };

  const close = async (row) => {
    try {
      await financeService.closeProductEnquiry(row._id);
      message.success('Enquiry closed');
      load();
    } catch (error) {
      message.error(errorText(error, 'Could not close the enquiry.'));
    }
  };

  const saveLink = async () => {
    setLinkSaving(true);
    try {
      const res = await financeService.saveProductEnquirySettings({ whatsappGroupLink: linkDraft.trim() });
      setGroupLink(res?.data?.whatsappGroupLink || '');
      message.success('WhatsApp group saved');
      setLinkOpen(false);
    } catch (error) {
      message.error(errorText(error, 'Could not save the group link.'));
    } finally {
      setLinkSaving(false);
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
          {r.sentAt && r.sentBy?.name ? <div className="text-xs text-gray-500">WhatsApp by {r.sentBy.name}</div> : null}
        </div>
      ),
    },
    {
      title: 'Reply', width: 240, render: (_, r) => (r.reply?.repliedAt ? (
        <div className="text-xs">
          <Tag color={AVAILABILITY[r.reply.availability]?.color} className="mb-1">{AVAILABILITY[r.reply.availability]?.label}</Tag>
          <div className="text-gray-700">{replyDetails(r.reply) || '-'}</div>
          <div className="text-gray-400">
            {r.reply.repliedBy?.name || ''} · {fmtTime(r.reply.repliedAt)}{r.replySeenAt ? ' · seen by SE' : ''}
          </div>
        </div>
      ) : <span className="text-xs text-gray-400">Not answered</span>),
    },
    {
      title: '', fixed: 'right', width: 330, render: (_, r) => (
        <div className="flex gap-2">
          {r.status !== 'closed' ? (
            <Button size="small" type="primary" icon={<MessageOutlined />} onClick={() => setReplyFor(r)}>
              {r.reply?.repliedAt ? 'Edit reply' : 'Reply'}
            </Button>
          ) : null}
          {r.status !== 'closed' ? (
            <Button
              size="small" icon={<WhatsAppOutlined />} onClick={() => sendOnWhatsApp(r)}
              style={{ backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' }}
            >
              Send to WhatsApp
            </Button>
          ) : null}
          <Button size="small" icon={<CopyOutlined />} onClick={() => copyMessage(r)} title="Copy message" />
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
        extra={(
          <div className="flex gap-2">
            <Button icon={<SettingOutlined />} onClick={() => { setLinkDraft(groupLink); setLinkOpen(true); }}>
              {groupLink ? 'WhatsApp group: set' : 'Set WhatsApp group'}
            </Button>
            <Button icon={<ReloadOutlined />} onClick={load}>Refresh</Button>
          </div>
        )}
      >
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Segmented
            value={status}
            onChange={(v) => { setPage(1); setStatus(v); }}
            options={[
              { label: 'Open', value: 'open' },
              { label: 'On WhatsApp', value: 'sent' },
              { label: 'Answered', value: 'answered' },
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
          rowKey="_id" size="small" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 1400 }}
          pagination={{ current: page, pageSize, total, showSizeChanger: false, onChange: setPage }}
        />
        <p className="mt-2 text-xs text-gray-500">
          {groupLink
            ? 'Send to WhatsApp opens the saved group and copies the message: paste it (Ctrl+V) and send.'
            : 'No WhatsApp group saved: Send to WhatsApp opens WhatsApp with the message and you pick the group.'}
          {' '}The picture is sent as a link on the first line, so WhatsApp shows it as a preview.
        </p>
      </Card>

      <EnquiryReplyModal enquiry={replyFor} open={!!replyFor} onClose={() => setReplyFor(null)} onReplied={load} />

      <Modal
        title="Accounts WhatsApp group" open={linkOpen} onCancel={() => setLinkOpen(false)}
        onOk={saveLink} okText="Save" confirmLoading={linkSaving} destroyOnHidden
      >
        <div className="space-y-2 pt-2">
          <div className="text-xs text-gray-500">
            In WhatsApp open the group, then Group info → Invite via link → Copy link, and paste it here.
            Leave empty to pick the group each time.
          </div>
          <Input
            value={linkDraft} onChange={(e) => setLinkDraft(e.target.value)} allowClear
            placeholder="https://chat.whatsapp.com/..."
          />
        </div>
      </Modal>
    </div>
  );
}
