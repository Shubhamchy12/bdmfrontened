import { useEffect, useState } from 'react';
import { Alert, Card, DatePicker, Spin, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import selfService from '../../services/selfService.js';
import Stars from '../reviews/Stars.jsx';
import { formatDate, formatInr } from './format.js';

// "Review Earnings" on My Salary: the signed-in user's own customer-review earnings for a month.
export default function ReviewEarningsCard() {
  const [month, setMonth] = useState(dayjs());
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res = await selfService.getMyReviewEarnings(month.format('YYYY-MM'));
        if (active) setData(res?.success ? res.data : null);
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [month]);

  const slabRows = (data?.bySlab || []).filter((row) => row.count > 0);

  return (
    <Card
      size="small"
      title="Review Earnings"
      extra={<DatePicker picker="month" allowClear={false} format="MM/YYYY" value={month} onChange={(v) => v && setMonth(v)} disabledDate={(d) => d.isAfter(dayjs(), 'month')} />}
    >
      {loading ? (
        <div className="flex justify-center py-8"><Spin /></div>
      ) : !data ? (
        <Alert type="error" showIcon message="Could not load your review earnings. Please try again." />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-6">
            <div>
              <div className="text-xs text-gray-500">Total this month</div>
              <div className="text-xl font-semibold text-green-700">{formatInr(data.totalEarning)}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">Reviews</div>
              <div className="text-xl font-semibold">{data.reviewCount}</div>
            </div>
          </div>

          <Table
            size="small"
            rowKey="slab"
            pagination={false}
            dataSource={slabRows}
            locale={{ emptyText: 'No reviews this month' }}
            columns={[
              { title: 'Slab', dataIndex: 'label' },
              { title: 'Reviews', dataIndex: 'count', align: 'right', width: 80 },
              { title: 'Rate', dataIndex: 'rate', align: 'right', width: 90, render: formatInr },
              { title: 'Subtotal', dataIndex: 'earning', align: 'right', width: 110, render: (v, r) => <span title={`${r.count} x ${formatInr(r.rate)}`}><b>{formatInr(v)}</b></span> },
            ]}
          />

          <Table
            size="small"
            rowKey="_id"
            dataSource={data.reviews}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: 'No reviews this month' }}
            columns={[
              { title: 'Date', dataIndex: 'createdAt', width: 95, render: formatDate },
              { title: 'Customer', dataIndex: 'customerName', ellipsis: true },
              { title: 'Mobile', dataIndex: 'customerMobileMasked', width: 110, render: (v) => v || '-' },
              { title: 'Rating', dataIndex: 'rating', width: 100, render: (v) => <Stars value={v} /> },
              { title: 'Slab', dataIndex: 'slabLabel', width: 160, render: (v, r) => <Tag color={r.earningAmount > 0 ? 'green' : 'default'}>{v}</Tag> },
              { title: 'Earning', dataIndex: 'earningAmount', align: 'right', width: 90, render: (v) => <b>{formatInr(v)}</b> },
            ]}
          />
        </div>
      )}
    </Card>
  );
}
