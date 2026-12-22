import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Segmented, Skeleton, Tooltip } from 'antd';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import { formatKm } from '../../utils/fieldDevice.js';
import { money, Nothing, Section, Stat, TargetBar } from './fieldUi.jsx';

// ── Targets ───────────────────────────────────────────────────────────────────────────
export function FieldTargets() {
  const [targets, setTargets] = useState(null);
  useEffect(() => { fieldService.targetProgress().then((r) => setTargets(r?.data?.targets || [])).catch(() => setTargets([])); }, []);
  if (!targets) return <Skeleton active />;
  if (!targets.length) return <Nothing text="No targets are set for you right now. Your manager assigns them." />;
  const groups = [
    ['Today', targets.filter((t) => t.period === 'daily')],
    ['This week', targets.filter((t) => t.period === 'weekly')],
    ['This month and longer', targets.filter((t) => !['daily', 'weekly'].includes(t.period))],
  ];
  const achieved = targets.filter((t) => t.isAchieved).length;
  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Stat label="Targets" value={targets.length} />
        <Stat label="Achieved" value={`${achieved} / ${targets.length}`} accent="#16a34a" />
      </div>
      {groups.map(([title, list]) => list.length > 0 && (
        <Section key={title} title={title}>{list.map((t) => <TargetBar key={t.incentiveId} t={t} />)}</Section>
      ))}
    </div>
  );
}

// ── Performance ───────────────────────────────────────────────────────────────────────
export function PerformanceView({ data }) {
  const t = data.totals || {};
  const series = useMemo(() => {
    const byDay = new Map((data.days || []).map((d) => [d.day, d]));
    const out = [];
    for (let d = dayjs(data.from); !d.isAfter(dayjs(data.to)); d = d.add(1, 'day')) {
      const key = d.format('YYYY-MM-DD');
      out.push({ key, label: d.format(out.length > 14 ? 'D' : 'DD MMM'), ...(byDay.get(key) || { visits: 0, completed: 0, km: 0 }) });
    }
    return out;
  }, [data]);
  const maxVisits = Math.max(1, ...series.map((s) => s.visits));
  const conversion = t.visits ? Math.round(((t.ordersFromVisits || 0) / t.visits) * 100) : 0;
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Visits" value={t.visits || 0} sub={`${t.completed || 0} completed · ${t.missed || 0} missed`} />
        <Stat label="Distance" value={formatKm(t.km)} sub="visit to visit" />
        <Stat label="Days present" value={t.daysPresent || 0} sub={`${t.hoursWorked || 0} h worked`} />
        <Stat label="Leads generated" value={t.leads || 0} />
        <Stat label="Quotations" value={t.quotations || 0} sub={money(t.quotationValue)} />
        <Stat label="Orders" value={t.orders || 0} sub={money(t.orderValue)} />
        <Stat label="Deals won" value={t.closedWon || 0} sub="leads closed" accent="#16a34a" />
        <Stat label="Visit to order" value={`${conversion}%`} sub={`${t.ordersFromVisits || 0} visits gave an order`} />
        <Stat label="Collected" value={money(t.collections?.amount)} sub={`${money(t.collections?.confirmedAmount)} confirmed`} />
        <Stat label="Expenses" value={money(t.expenses?.amount)} sub={`${t.expenses?.count || 0} claims`} />
      </div>
      <Section title="Visits per day">
        <div className="flex h-36 items-end gap-1 overflow-x-auto">
          {series.map((s) => (
            <Tooltip key={s.key} title={`${dayjs(s.key).format('ddd DD MMM')}: ${s.visits} visits, ${formatKm(s.km)}`}>
              <div className="flex min-w-[14px] flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-t bg-orange-400" style={{ height: `${(s.visits / maxVisits) * 100}px`, minHeight: s.visits ? 4 : 1, opacity: s.visits ? 1 : 0.25 }} />
                <span className="text-[9px] text-gray-400">{s.label}</span>
              </div>
            </Tooltip>
          ))}
        </div>
      </Section>
      {(data.targets || []).length > 0 && (
        <Section title="Targets">{data.targets.map((target) => <TargetBar key={target.incentiveId} t={target} />)}</Section>
      )}
    </>
  );
}

export function FieldPerformance() {
  const [range, setRange] = useState('week');
  const [custom, setCustom] = useState([dayjs().subtract(29, 'day'), dayjs()]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const window = useMemo(() => {
    // Monday-to-today, the same week the server uses for weekly targets.
    if (range === 'week') return [dayjs().subtract((dayjs().day() + 6) % 7, 'day'), dayjs()];
    if (range === 'month') return [dayjs().startOf('month'), dayjs()];
    return custom;
  }, [range, custom]);
  useEffect(() => {
    setLoading(true);
    fieldService.range(window[0].format('YYYY-MM-DD'), window[1].format('YYYY-MM-DD'))
      .then((r) => setData(r.data)).catch(() => setData(null)).finally(() => setLoading(false));
  }, [window]);
  return (
    <div>
      <Segmented block className="!mb-3" value={range} onChange={setRange} options={[{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }, { value: 'custom', label: 'Custom' }]} />
      {range === 'custom' && (
        <DatePicker.RangePicker className="!mb-3 w-full" value={custom} onChange={(v) => v && setCustom(v)} format="DD MMM" allowClear={false} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
      )}
      {loading && !data ? <Skeleton active paragraph={{ rows: 8 }} /> : data ? <PerformanceView data={data} /> : <Nothing text="Could not load performance" />}
    </div>
  );
}
