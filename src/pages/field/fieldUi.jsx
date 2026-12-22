// Small shared pieces for the Sales Executive web app.
import { Card, Empty, Progress } from 'antd';
import dayjs from 'dayjs';
import getImageUrl from '../../utils/imageUrl.js';
import fieldService from '../../services/fieldService.js';
import { retryNetwork } from '../../utils/fieldDevice.js';

export const money = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const time = (d) => (d ? dayjs(d).format('hh:mm A') : '—');
export const dateTime = (d) => (d ? dayjs(d).format('DD MMM, hh:mm A') : '—');
export const date = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
export const today = () => dayjs().format('YYYY-MM-DD');
export const imageUrl = getImageUrl;

export const VISIT_PURPOSES = [
  { value: 'sales', label: 'Sales / order' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'collection', label: 'Payment collection' },
  { value: 'new_business', label: 'New business' },
  { value: 'relationship', label: 'Relationship' },
  { value: 'complaint', label: 'Complaint' },
  { value: 'other', label: 'Other' },
];
export const purposeLabel = (v) => VISIT_PURPOSES.find((p) => p.value === v)?.label || v || '—';
export const VISIT_TYPE_LABEL = { dealer: 'Dealer', retailer: 'Retailer', customer: 'Customer', lead: 'Lead', prospect: 'New prospect' };
/** Label for who was visited: a retailer is a dealer record tagged partyType 'retailer'. */
export const partyLabel = (visit) => VISIT_TYPE_LABEL[visit?.partyType] || VISIT_TYPE_LABEL[visit?.visitType] || 'Visit';
export const VISIT_STATUS = {
  checked_in: { text: 'In progress', color: 'orange' },
  completed: { text: 'Completed', color: 'green' },
  missed: { text: 'Missed', color: 'red' },
  cancelled: { text: 'Cancelled', color: 'default' },
};

/** Upload one photo and return its URL. Retries on a dropped connection. */
export async function uploadPhoto(file) {
  const res = await retryNetwork(() => fieldService.upload(file));
  const url = res?.data?.[0]?.url;
  if (!url) throw new Error('The photo could not be uploaded.');
  return url;
}

export function Stat({ label, value, sub, onClick, accent = '#FF5F03' }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="rounded-xl border border-gray-200 bg-white p-3 text-left disabled:cursor-default">
      <div className="text-[11px] uppercase tracking-wide text-gray-500">{label}</div>
      <div className="mt-0.5 text-xl font-bold" style={{ color: accent }}>{value}</div>
      {sub && <div className="text-[11px] text-gray-400">{sub}</div>}
    </button>
  );
}

export function Section({ title, extra, children, className = '' }) {
  return (
    <Card size="small" title={title} extra={extra} className={`!mb-3 !rounded-xl ${className}`} styles={{ body: { padding: 12 } }}>
      {children}
    </Card>
  );
}

export const Nothing = ({ text }) => <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />;

export function TargetBar({ t }) {
  const unit = t.unit === 'currency' ? money : (v) => (Number(v) || 0).toLocaleString('en-IN');
  const pct = Math.min(100, Math.round(t.progressPercent || 0));
  const window = t.repeating
    ? (t.period === 'daily' ? 'Today' : 'This week')
    : `${date(t.periodStart || t.startDate)} – ${date(t.periodEnd || t.endDate)}`;
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-gray-800">{t.incentiveName || t.title}</span>
        <span className="text-xs text-gray-500">{window}</span>
      </div>
      <Progress percent={pct} status={t.isAchieved ? 'success' : 'active'} size="small" strokeColor={t.isAchieved ? undefined : '#FF5F03'} />
      <div className="text-xs text-gray-500">{t.metricLabel}: <b className="text-gray-700">{unit(t.achievedValue)}</b> of {unit(t.targetValue)}{t.remainingValue > 0 ? ` · ${unit(t.remainingValue)} to go` : ''}</div>
    </div>
  );
}
