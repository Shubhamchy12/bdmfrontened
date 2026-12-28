import { useEffect, useState } from 'react';
import { Alert, Button, Card, Descriptions, Drawer, Select, Spin, Table, Tag } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import selfService from '../../services/selfService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ReviewEarningsCard from './ReviewEarningsCard.jsx';
import { MONTH_NAMES, NOT_LINKED_TEXT, formatDate, formatInr } from './format.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const periodLabel = (slip) => `${MONTH_NAMES[slip.month - 1]} ${slip.year}`;

function printSlip({ slip, components, employee }) {
  const rows = (items) => items.map((r) => `<tr><td>${escapeHtml(r.label)}</td><td style="text-align:right">${escapeHtml(formatInr(r.amount))}</td></tr>`).join('');
  const html = `<!doctype html><html><head><title>Salary Slip ${escapeHtml(periodLabel(slip))}</title>
<style>body{font-family:Arial,sans-serif;font-size:12px;color:#111;padding:24px}h2{margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:8px}
td,th{border:1px solid #bbb;padding:4px 6px;text-align:left}.meta td{border:none;padding:2px 6px}.tot td{font-weight:bold;background:#f3f3f3}</style></head><body>
<h2>Salary Slip - ${escapeHtml(periodLabel(slip))}</h2>
<table class="meta"><tr><td>Name: <b>${escapeHtml(employee.name)}</b></td><td>Employee Code: <b>${escapeHtml(employee.empId)}</b></td></tr>
<tr><td>Designation: ${escapeHtml(employee.designation)}</td><td>Department: ${escapeHtml(employee.department)}</td></tr>
<tr><td>PAN: ${escapeHtml(employee.pan || '-')}</td><td>Bank A/c: ${escapeHtml(employee.accountNumber || '-')}</td></tr>
<tr><td>Days Present: ${escapeHtml(slip.presentDays)} / ${escapeHtml(slip.totalDays)}</td><td>Status: ${escapeHtml(slip.status)}${slip.paymentDate ? ` (paid ${escapeHtml(formatDate(slip.paymentDate))})` : ''}</td></tr></table>
<table><thead><tr><th>Earnings</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows(components.earnings)}
<tr class="tot"><td>Gross Earnings</td><td style="text-align:right">${escapeHtml(formatInr(slip.grossEarnings))}</td></tr></tbody></table>
<table><thead><tr><th>Deductions</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows(components.deductions)}
<tr class="tot"><td>Total Deductions</td><td style="text-align:right">${escapeHtml(formatInr(slip.grossDeductions))}</td></tr></tbody></table>
<table><tr class="tot"><td>Net Salary</td><td style="text-align:right">${escapeHtml(formatInr(slip.netSalary))}</td></tr></table>
<p style="margin-top:16px;color:#666">This is a system generated salary slip.</p>
<script>window.onload=function(){window.print();}</script></body></html>`;
  const win = window.open('', '_blank', 'width=800,height=900');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

const amountRows = (items) => (
  <Table
    size="small"
    rowKey="label"
    pagination={false}
    dataSource={items}
    columns={[
      { title: 'Component', dataIndex: 'label' },
      { title: 'Amount', dataIndex: 'amount', align: 'right', render: formatInr },
    ]}
  />
);

// embedded: shown inside My Profile (no page title).
export default function MySalary({ embedded = false }) {
  const { hasPermission } = useAuth();
  const currentYear = dayjs().year();
  const [year, setYear] = useState(currentYear);
  const [loading, setLoading] = useState(true);
  const [slips, setSlips] = useState(null);
  const [linked, setLinked] = useState(true);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res = await selfService.getSalarySlips({ year });
        if (!active) return;
        if (res?.success) {
          setLinked(res.data.linked !== false);
          setSlips(res.data.slips || []);
        } else {
          setSlips(null);
        }
      } catch {
        if (active) setSlips(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [year]);

  const openSlip = async (id) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await selfService.getSalarySlip(id);
      if (res?.success) setDetail(res.data);
    } catch {
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = [
    { title: 'Month', key: 'period', width: 130, render: (_, r) => periodLabel(r) },
    { title: 'Gross', dataIndex: 'grossEarnings', align: 'right', render: formatInr },
    { title: 'Deductions', dataIndex: 'grossDeductions', align: 'right', render: formatInr },
    { title: 'Net Pay', dataIndex: 'netSalary', align: 'right', render: (v) => <b>{formatInr(v)}</b> },
    { title: 'Status', dataIndex: 'status', width: 100, render: (v) => <Tag color={v === 'Paid' ? 'green' : 'blue'}>{v}</Tag> },
    { title: '', key: 'view', width: 80, render: (_, r) => <Button size="small" type="link" onClick={() => openSlip(r._id)}>View</Button> },
  ];

  const yearOptions = Array.from({ length: 6 }, (_, i) => ({ value: currentYear - i, label: String(currentYear - i) }));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        {embedded ? <div className="text-sm font-semibold text-slate-700">Salary &amp; Salary Slips</div>
          : <h1 className="text-lg font-semibold text-gray-800">My Salary</h1>}
        <Select value={year} options={yearOptions} onChange={setYear} style={{ width: 100 }} />
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spin /></div>
      ) : !slips ? (
        <Alert type="error" showIcon message="Could not load your salary slips. Please try again." />
      ) : !linked ? (
        <Alert type="warning" showIcon message={NOT_LINKED_TEXT} />
      ) : (
        <Card size="small">
          <Table size="small" rowKey="_id" columns={columns} dataSource={slips} pagination={false} scroll={{ x: 'max-content' }} locale={{ emptyText: `No approved salary slips for ${year}` }} />
        </Card>
      )}

      {hasPermission('review.entry') && <ReviewEarningsCard />}

      <Drawer
        title={detail ? `Salary Slip - ${periodLabel(detail.slip)}` : 'Salary Slip'}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        width={520}
        extra={detail && <Button size="small" icon={<PrinterOutlined />} onClick={() => printSlip(detail)}>Print / Save PDF</Button>}
      >
        {detailLoading || !detail ? (
          <div className="flex justify-center py-10"><Spin /></div>
        ) : (
          <div className="space-y-3">
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="Name">{detail.employee.name}</Descriptions.Item>
              <Descriptions.Item label="Emp. Code">{detail.employee.empId}</Descriptions.Item>
              <Descriptions.Item label="Designation">{detail.employee.designation}</Descriptions.Item>
              <Descriptions.Item label="Department">{detail.employee.department}</Descriptions.Item>
              <Descriptions.Item label="Present Days">{detail.slip.presentDays} / {detail.slip.totalDays}</Descriptions.Item>
              <Descriptions.Item label="Status"><Tag color={detail.slip.status === 'Paid' ? 'green' : 'blue'}>{detail.slip.status}</Tag></Descriptions.Item>
              {detail.slip.paymentDate && <Descriptions.Item label="Paid On">{formatDate(detail.slip.paymentDate)}</Descriptions.Item>}
              {detail.slip.paymentDate && <Descriptions.Item label="Mode">{detail.slip.paymentMode}</Descriptions.Item>}
            </Descriptions>
            <div>
              <div className="text-xs font-semibold text-gray-600 mb-1">Earnings</div>
              {amountRows(detail.components.earnings)}
              <div className="flex justify-between text-sm font-semibold mt-1 px-2"><span>Gross Earnings</span><span>{formatInr(detail.slip.grossEarnings)}</span></div>
            </div>
            <div>
              <div className="text-xs font-semibold text-gray-600 mb-1">Deductions</div>
              {amountRows(detail.components.deductions)}
              <div className="flex justify-between text-sm font-semibold mt-1 px-2"><span>Total Deductions</span><span>{formatInr(detail.slip.grossDeductions)}</span></div>
            </div>
            <div className="flex justify-between text-base font-bold bg-gray-50 rounded px-3 py-2">
              <span>Net Salary</span><span>{formatInr(detail.slip.netSalary)}</span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
