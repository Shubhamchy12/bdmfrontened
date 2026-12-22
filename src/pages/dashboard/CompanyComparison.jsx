import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Table, Tooltip } from 'antd';
import { ApartmentOutlined, ReloadOutlined } from '@ant-design/icons';
import reportService from '../../services/reportService.js';

const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const money = (value) => (value === null || value === undefined ? '—' : `₹${INR.format(Number(value) || 0)}`);
const count = (value) => (value === null || value === undefined ? '—' : INR.format(Number(value) || 0));

const METRICS = [
  { key: 'todaySales', title: 'Today Sales', format: money },
  { key: 'monthSales', title: 'Month Sales', format: money },
  { key: 'monthOrders', title: 'Month Orders', format: count },
  { key: 'todayCollection', title: 'Today Collection', format: money },
  { key: 'monthCollection', title: 'Month Collection', format: money },
  { key: 'outstanding', title: 'Outstanding', format: money },
  { key: 'overdue', title: 'Overdue', format: money },
  { key: 'pendingOrders', title: 'Pending Orders', format: count },
  { key: 'stockValue', title: 'Stock Value', format: money },
  { key: 'lowStockProducts', title: 'Low Stock', format: count },
];

/**
 * Figures for the companies chosen in the header, side by side: one row per
 * company plus a combined row. Shown to owners and super admins only.
 */
const CompanyComparison = ({ companyIds = [], profitParams }) => {
  const selected = companyIds;
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!selected.length) { setResult(null); return; }
    setLoading(true);
    setError('');
    try {
      const response = await reportService.getCompanyComparison({ companyIds: selected.join(','), ...profitParams });
      setResult(response.data);
    } catch (requestError) {
      setError(requestError.message || 'Unable to load company comparison');
    } finally {
      setLoading(false);
    }
  };

  // Reload whenever the selection or the profit window changes.
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [selected.join(','), JSON.stringify(profitParams)]);

  const dataSource = useMemo(() => {
    if (!result) return [];
    const rows = result.rows.map((row) => ({ ...row, key: row.companyId }));
    if (result.combined && rows.length > 1) {
      rows.push({ ...result.combined, key: 'combined', name: 'Combined', combined: true, branches: [] });
    }
    return rows;
  }, [result]);

  const columns = [
    {
      title: 'Company',
      dataIndex: 'name',
      key: 'name',
      fixed: 'left',
      width: 210,
      render: (name, row) => (row.combined ? (
        <span className="font-bold text-gray-800">{name}</span>
      ) : (
        <div>
          <div className="font-semibold text-gray-800">{name}</div>
          <Tooltip title={(row.branches || []).map((branch) => branch.name).join(', ') || 'No branch linked'}>
            <span className="text-[11px] text-gray-400">
              <ApartmentOutlined /> {row.branchCount || 0} branch{row.branchCount === 1 ? '' : 'es'}
              {row.gstin ? ` · ${row.gstin}` : ''}
            </span>
          </Tooltip>
        </div>
      )),
    },
    ...METRICS.map((metric) => ({
      title: metric.title,
      dataIndex: metric.key,
      key: metric.key,
      align: 'right',
      render: (value, row) => (row.empty ? <span className="text-gray-300">—</span> : (
        <span className={row.combined ? 'font-bold' : ''}>{metric.format(value)}</span>
      )),
    })),
  ];

  return (
    <Card
      size="small"
      className="dashboard-panel mb-3"
      title={<span className="font-semibold text-gray-700">Company comparison</span>}
      extra={<Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading} />}
    >
      {error && <Alert type="error" showIcon className="mb-2" message={error} />}
      {result?.sharedBranches && (
        <Alert
          type="info"
          showIcon
          className="mb-2"
          message="Some branches belong to more than one selected company. Their figures appear in each of those company rows, and are counted once in Combined."
        />
      )}
      {        <Table
          size="small"
          loading={loading}
          columns={columns}
          dataSource={dataSource}
          pagination={false}
          scroll={{ x: 1300 }}
          rowClassName={(row) => (row.combined ? 'bg-gray-50' : '')}
          locale={{ emptyText: 'No data' }}
          footer={() => (
            <span className="text-[11px] text-gray-400">
              Figures come from each company&apos;s linked branches. A company with no linked branch shows dashes.
            </span>
          )}
        />
      }
    </Card>
  );
};

export default CompanyComparison;
