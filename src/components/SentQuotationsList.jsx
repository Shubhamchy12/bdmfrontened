import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Table, Button, Input, Space, Tag, Tooltip, DatePicker, Empty, message } from 'antd';
import { SearchOutlined, EyeOutlined, ReloadOutlined, SwapOutlined } from '@ant-design/icons';
import salesService from '../services/salesService.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ViewQuotationModal } from '../pages/sales/QuotationManager.jsx';

const { RangePicker } = DatePicker;
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const NAVY = '#0f2b5b';
const noop = () => {};

/**
 * Read-only list of quotations marked as Sent (status 'sent').
 * Display only: nothing is created automatically. "Convert to Sales Order" hands the
 * user to the Quotation Manager, which owns the real convert flow and its checks.
 */
const SentQuotationsList = ({ allowConvert = false, onReceive = null, reloadKey = 0 }) => {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canConvert = allowConvert && hasPermission('quotation.management') && hasPermission('sales.order.create');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10, total: 0 });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [range, setRange] = useState({});
  const [viewId, setViewId] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPagination(current => ({ ...current, current: 1 }));
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await salesService.getQuotations({
        // Quotations the customer has accepted.
        status: 'accepted',
        page: pagination.current,
        limit: pagination.pageSize,
        search: search || undefined,
        dateFrom: range.from,
        dateTo: range.to,
        sortBy: 'updatedAt',
        sortOrder: 'desc',
      });
      setRows(response.data || []);
      setPagination(current => ({ ...current, total: response.pagination?.totalItems ?? (response.data || []).length }));
    } catch (error) {
      message.error(error?.message || 'Could not load sent quotations');
    } finally {
      setLoading(false);
    }
  }, [pagination.current, pagination.pageSize, search, range]);

  useEffect(() => { load(); }, [load, version, reloadKey]);

  const columns = [
    { title: 'Quotation No.', dataIndex: 'quotationNumber', width: 150, render: value => <span className="text-sm font-semibold" style={{ color: NAVY }}>{value}</span> },
    {
      title: 'Customer', key: 'customer', width: 210,
      render: (_, record) => (
        <div className="min-w-0">
          <div className="text-sm font-medium text-gray-800 truncate max-w-[190px]">{record.dealerName || record.customerName || '—'}</div>
          <div className="text-[11px] text-gray-400">{record.customerPhone || record.dealer?.mobile || record.dealerCode || ''}</div>
        </div>
      ),
    },
    { title: 'Total Amount', dataIndex: 'grandTotal', width: 120, align: 'right', render: value => <span className="text-sm font-bold" style={{ color: NAVY }}>₹{INR.format(Number(value) || 0)}</span> },
    { title: 'Received', dataIndex: 'receivedAmount', width: 110, align: 'right', render: value => <span className="text-sm font-semibold text-green-700">₹{INR.format(Number(value) || 0)}</span> },
    {
      title: 'Balance', key: 'balance', width: 110, align: 'right',
      render: (_, record) => {
        const balance = Math.max(0, (Number(record.grandTotal) || 0) - (Number(record.receivedAmount) || 0));
        return balance > 0
          ? <span className="text-sm font-bold text-red-600">₹{INR.format(balance)}</span>
          : <Tag color="green" className="mr-0">Fully paid</Tag>;
      },
    },
    { title: 'Accepted on', key: 'acceptedAt', width: 120, render: (_, record) => { const at = record.acceptedAt || record.updatedAt; return at ? dayjs(at).format('DD MMM YYYY') : '—'; } },
    {
      title: 'Valid until', dataIndex: 'validUntil', width: 140,
      render: value => {
        if (!value) return <span className="text-gray-400">—</span>;
        const expired = dayjs(value).isBefore(dayjs());
        return <span className="text-xs">{dayjs(value).format('DD MMM YYYY')}{expired && <Tag color="red" className="ml-1 mr-0">Expired</Tag>}</span>;
      },
    },
    { title: 'Prepared by', key: 'createdBy', width: 130, render: (_, record) => record.createdBy?.name || '—' },
    { title: 'Status', dataIndex: 'status', width: 90, render: () => <Tag color="green" className="mr-0">Accepted</Tag> },
    {
      title: '', key: 'actions', width: (canConvert ? 110 : 60) + (onReceive ? 90 : 0), fixed: 'right', align: 'right',
      render: (_, record) => (
        <Space size="small">
          {onReceive && (Number(record.grandTotal) || 0) - (Number(record.receivedAmount) || 0) > 0.004 && (
            <Button size="small" type="primary" ghost onClick={() => onReceive(record)}>Receive</Button>
          )}
          <Tooltip title="View quotation"><Button type="text" size="small" icon={<EyeOutlined />} style={{ color: NAVY }} onClick={() => setViewId(record._id)} /></Tooltip>
          {canConvert && (
            <Tooltip title="Open in Quotation Manager to convert to a Sales Order">
              <Button type="text" size="small" icon={<SwapOutlined />} style={{ color: '#FF5F03' }}
                onClick={() => navigate(`/sales-purchase/quotation-manager?quotation=${record._id}`)} />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" prefix={<SearchOutlined />} placeholder="Quotation no., customer or mobile" value={searchInput} onChange={event => setSearchInput(event.target.value)} allowClear />
        <RangePicker placeholder={['Quotation from', 'Quotation to']} onChange={(_, strings) => {
          setRange({ from: strings?.[0] || undefined, to: strings?.[1] || undefined });
          setPagination(current => ({ ...current, current: 1 }));
        }} />
        <Button icon={<ReloadOutlined />} onClick={() => setVersion(v => v + 1)} loading={loading}>Refresh</Button>
      </div>
      <Table
        columns={columns}
        dataSource={rows}
        rowKey="_id"
        loading={loading}
        size="small"
        scroll={{ x: 1150 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No accepted quotations" /> }}
        pagination={{
          ...pagination,
          showSizeChanger: true,
          showTotal: (total, r) => r?.length ? `${r[0]}–${r[1]} of ${total} quotations` : `${total} quotations`,
        }}
        onChange={next => setPagination(current => ({ ...current, current: next?.current || 1, pageSize: next?.pageSize || current.pageSize }))}
      />
      {viewId && <ViewQuotationModal quotationId={viewId} onClose={() => setViewId(null)} onConvert={noop} onStatusChange={() => setVersion(v => v + 1)} onQuotationUpdated={() => setVersion(v => v + 1)} />}
    </div>
  );
};

export default SentQuotationsList;
