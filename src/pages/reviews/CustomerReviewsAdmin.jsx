import { useCallback, useEffect, useState } from 'react';
import { Button, Card, DatePicker, Input, Select, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import reviewService from '../../services/reviewService.js';
import { ProductImage } from '../../components/ImageLightbox.jsx';
import Stars from './Stars.jsx';
import { formatDate, formatInr } from '../self/format.js';

const SLAB_OPTIONS = [
  { value: 'none', label: 'Below 5 star' },
  { value: 'five_star', label: '5 star' },
  { value: 'five_star_photo', label: '5 star + photo' },
  { value: 'five_star_text', label: '5 star + text' },
  { value: 'five_star_photo_text', label: '5 star + photo + text' },
];

const slabColor = (amount) => (amount >= 50 ? 'green' : amount > 0 ? 'blue' : 'default');

export default function CustomerReviewsAdmin() {
  const [month, setMonth] = useState(dayjs());
  const [range, setRange] = useState(null);
  const [salesExecutive, setSalesExecutive] = useState(undefined);
  const [rating, setRating] = useState(undefined);
  const [slab, setSlab] = useState(undefined);
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [executives, setExecutives] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: pageSize };
      if (range?.[0] && range?.[1]) {
        params.from = range[0].format('YYYY-MM-DD');
        params.to = range[1].format('YYYY-MM-DD');
      } else if (month) {
        params.month = month.format('YYYY-MM');
      }
      if (salesExecutive) params.salesExecutive = salesExecutive;
      if (rating) params.rating = rating;
      if (slab) params.slab = slab;
      if (searchApplied) params.search = searchApplied;
      const res = await reviewService.listAll(params);
      if (res?.success) {
        setData(res.data);
        // The executive list is built from every period seen so far, so the dropdown keeps working once a filter is applied.
        setExecutives((prev) => {
          const next = { ...prev };
          (res.data.totals?.perExecutive || []).forEach((row) => { if (row.salesExecutive) next[row.salesExecutive] = row.name; });
          return next;
        });
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, range, month, salesExecutive, rating, slab, searchApplied]);

  useEffect(() => { load(); }, [load]);

  const resetFilters = () => {
    setMonth(dayjs()); setRange(null); setSalesExecutive(undefined); setRating(undefined);
    setSlab(undefined); setSearch(''); setSearchApplied(''); setPage(1);
  };

  const columns = [
    { title: 'Date', dataIndex: 'createdAt', width: 95, render: formatDate },
    { title: 'Sales Executive', key: 'se', width: 140, ellipsis: true, render: (_, r) => r.salesExecutive?.name || '-' },
    { title: 'Customer', dataIndex: 'customerName', width: 140, ellipsis: true },
    { title: 'Mobile', dataIndex: 'customerMobileMasked', width: 110, render: (v) => v || '-' },
    { title: 'Rating', dataIndex: 'rating', width: 100, render: (v) => <Stars value={v} /> },
    {
      title: 'Review',
      dataIndex: 'reviewText',
      width: 220,
      render: (v) => (v ? <span title={v}>{v.length > 80 ? `${v.slice(0, 80)}…` : v}</span> : <span className="text-gray-400">-</span>),
    },
    { title: 'Photo', dataIndex: 'photo', width: 70, render: (v) => (v ? <ProductImage src={v} size="lg" /> : '-') },
    { title: 'Slab', dataIndex: 'slabLabel', width: 160, render: (v, r) => <Tag color={slabColor(r.earningAmount)}>{v}</Tag> },
    { title: 'Earning', dataIndex: 'earningAmount', align: 'right', width: 90, render: (v) => <b>{formatInr(v)}</b> },
    { title: 'On Google', dataIndex: 'googleShared', width: 100, render: (v, r) => (v ? <Tag color="green" title={r.googleSharedAt ? formatDate(r.googleSharedAt) : ''}>Shared</Tag> : <Tag>No</Tag>) },
  ];

  const totals = data?.totals;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold text-gray-800">All Customer Reviews</h1>

      <Card size="small">
        <div className="flex flex-wrap gap-2 items-center">
          <DatePicker
            picker="month"
            format="MM/YYYY"
            allowClear={false}
            value={month}
            disabled={Boolean(range)}
            onChange={(v) => { if (v) { setMonth(v); setPage(1); } }}
          />
          <DatePicker.RangePicker
            format="DD/MM/YYYY"
            value={range}
            onChange={(v) => { setRange(v); setPage(1); }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Sales executive"
            style={{ width: 180 }}
            value={salesExecutive}
            options={Object.entries(executives).map(([value, label]) => ({ value, label }))}
            onChange={(v) => { setSalesExecutive(v); setPage(1); }}
          />
          <Select
            allowClear
            placeholder="Rating"
            style={{ width: 110 }}
            value={rating}
            options={[5, 4, 3, 2, 1].map((n) => ({ value: n, label: `${n} star` }))}
            onChange={(v) => { setRating(v); setPage(1); }}
          />
          <Select
            allowClear
            placeholder="Slab"
            style={{ width: 190 }}
            value={slab}
            options={SLAB_OPTIONS}
            onChange={(v) => { setSlab(v); setPage(1); }}
          />
          <Input.Search
            allowClear
            placeholder="Customer name or mobile"
            style={{ width: 220 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onSearch={(v) => { setSearchApplied(v.trim()); setPage(1); }}
          />
          <Button onClick={resetFilters}>Reset</Button>
        </div>
        {range && <div className="text-xs text-gray-500 mt-1">The date range overrides the month.</div>}
      </Card>

      <Card size="small" title="Totals for this period">
        <div className="flex flex-wrap gap-6 mb-2 text-sm">
          <span>Reviews: <b>{totals?.count ?? 0}</b></span>
          <span>Total earning: <b>{formatInr(totals?.totalEarning ?? 0)}</b></span>
        </div>
        <Table
          size="small"
          rowKey={(r) => String(r.salesExecutive)}
          pagination={false}
          dataSource={totals?.perExecutive || []}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No reviews in this period' }}
          columns={[
            { title: 'Sales Executive', dataIndex: 'name' },
            { title: 'Reviews', dataIndex: 'count', align: 'right', width: 90 },
            { title: 'Earning', dataIndex: 'totalEarning', align: 'right', width: 120, render: (v) => <b>{formatInr(v)}</b> },
          ]}
        />
      </Card>

      <Card size="small">
        <Table
          size="small"
          rowKey="_id"
          loading={loading}
          columns={columns}
          dataSource={data?.reviews || []}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No reviews found' }}
          pagination={{
            current: page,
            pageSize,
            total: data?.pagination?.total || 0,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100],
            onChange: (p, s) => { setPage(p); setPageSize(s); },
          }}
        />
      </Card>
    </div>
  );
}
