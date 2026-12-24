import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, DatePicker, Input, Result, Table, Tag, message } from 'antd';
import { CameraOutlined, DeleteOutlined, GoogleOutlined, PlusOutlined, StarFilled } from '@ant-design/icons';
import dayjs from 'dayjs';
import reviewService from '../../services/reviewService.js';
import Stars from './Stars.jsx';
import { formatDate, formatInr } from '../self/format.js';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const FALLBACK_SETTINGS = {
  googleReviewUrl: '',
  minTextLength: 10,
  maxTextLength: 1000,
  slabs: [
    { slab: 'five_star', label: '5 star', amount: 30 },
    { slab: 'five_star_photo', label: '5 star + photo', amount: 40 },
    { slab: 'five_star_text', label: '5 star + text', amount: 50 },
    { slab: 'five_star_photo_text', label: '5 star + photo + text', amount: 50 },
  ],
};

const slabColor = (amount) => (amount >= 50 ? 'green' : amount > 0 ? 'blue' : 'default');

export default function CustomerReviewEntry() {
  const [settings, setSettings] = useState(FALLBACK_SETTINGS);
  const [rating, setRating] = useState(0);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [month, setMonth] = useState(dayjs());
  const [mine, setMine] = useState(null);
  const [mineLoading, setMineLoading] = useState(false);
  const fileRef = useRef(null);

  const loadMine = useCallback(async (m) => {
    setMineLoading(true);
    try {
      const res = await reviewService.getMine(m.format('YYYY-MM'));
      if (res?.success) setMine(res.data);
    } catch {
      setMine(null);
    } finally {
      setMineLoading(false);
    }
  }, []);

  useEffect(() => {
    reviewService.getSettings().then((res) => {
      if (res?.success) setSettings({ ...FALLBACK_SETTINGS, ...res.data });
    }).catch(() => {});
  }, []);

  useEffect(() => { loadMine(month); }, [month, loadMine]);

  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  const trimmedText = text.trim();
  const hasText = trimmedText.length >= settings.minTextLength;

  // Same highest-slab rule the server applies; the server value is what gets saved.
  const preview = useMemo(() => {
    if (!rating) return { tone: 'default', text: 'Select a star rating to see the earning.' };
    if (rating < 5) return { tone: 'warning', text: 'Only 5-star reviews earn. This review will earn ₹0.' };
    const key = photo && hasText ? 'five_star_photo_text' : hasText ? 'five_star_text' : photo ? 'five_star_photo' : 'five_star';
    const slab = settings.slabs.find((s) => s.slab === key);
    return { tone: 'success', text: `This review earns ${formatInr(slab?.amount || 0)} (${slab?.label || key})` };
  }, [rating, photo, hasText, settings.slabs]);

  const pickPhoto = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      message.error('Photo must be a JPG, PNG or WEBP image.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      message.error('Photo must be 5 MB or smaller.');
      return;
    }
    setPhoto(file);
    setPhotoUrl(URL.createObjectURL(file));
  };

  const clearPhoto = () => { setPhoto(null); setPhotoUrl(''); };

  const reset = () => {
    setRating(0); setName(''); setMobile(''); setText(''); clearPhoto(); setSaved(null);
  };

  const submit = async () => {
    const cleanName = name.trim().replace(/\s+/g, ' ');
    if (!rating) return message.warning('Select a star rating.');
    if (cleanName.length < 2 || cleanName.length > 100) return message.warning('Enter the customer name (2 to 100 characters).');
    if (mobile && !/^[6-9]\d{9}$/.test(mobile)) return message.warning('Enter a valid 10-digit mobile number, or leave it blank.');

    const form = new FormData();
    form.append('customerName', cleanName);
    if (mobile) form.append('customerMobile', mobile);
    form.append('rating', String(rating));
    if (trimmedText) form.append('reviewText', trimmedText);
    if (photo) form.append('photo', photo);

    setSaving(true);
    try {
      const res = await reviewService.create(form);
      if (res?.success) {
        setSaved({ ...res.data, reviewTextRaw: trimmedText });
        loadMine(month);
      }
    } catch {
      // The API layer already shows the server message (for example the duplicate-customer 409).
    } finally {
      setSaving(false);
    }
  };

  const shareOnGoogle = async () => {
    if (!saved || !settings.googleReviewUrl) return;
    if (saved.reviewTextRaw && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(saved.reviewTextRaw)
        .then(() => message.success('Review text copied. Paste it on the Google page.'))
        .catch(() => message.info('Could not copy automatically. Select and copy the review text manually.'));
    }
    window.open(settings.googleReviewUrl, '_blank', 'noopener,noreferrer');
    try {
      const res = await reviewService.markGoogleShared(saved._id);
      if (res?.success) {
        setSaved((prev) => ({ ...prev, googleShared: true }));
        loadMine(month);
      }
    } catch {
      // Marking is best effort; the Google tab is already open.
    }
  };

  const columns = [
    { title: 'Date', dataIndex: 'createdAt', width: 95, render: formatDate },
    { title: 'Customer', dataIndex: 'customerName', ellipsis: true },
    { title: 'Mobile', dataIndex: 'customerMobileMasked', width: 110, render: (v) => v || '-' },
    { title: 'Rating', dataIndex: 'rating', width: 100, render: (v) => <Stars value={v} /> },
    { title: 'Slab', dataIndex: 'slabLabel', width: 160, render: (v, r) => <Tag color={slabColor(r.earningAmount)}>{v}</Tag> },
    { title: 'Earning', dataIndex: 'earningAmount', align: 'right', width: 90, render: (v) => <b>{formatInr(v)}</b> },
    { title: 'Google', dataIndex: 'googleShared', width: 80, render: (v) => (v ? <Tag color="green">Shared</Tag> : <Tag>No</Tag>) },
  ];

  const starButtons = (
    <div className="flex gap-1 sm:gap-2" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={rating === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => setRating(n)}
          className="p-1 bg-transparent border-0 cursor-pointer"
        >
          <StarFilled style={{ fontSize: 44, color: n <= rating ? '#faad14' : '#d9d9d9' }} />
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3 max-w-3xl mx-auto">
      <h1 className="text-lg font-semibold text-gray-800">Customer Reviews</h1>

      {saved ? (
        <Card size="small">
          <Result
            status="success"
            title={saved.earningAmount > 0 ? `Review saved. You earned ${formatInr(saved.earningAmount)}` : 'Review saved. No earning for this review.'}
            subTitle={`${saved.customerName} · ${saved.rating} star · ${saved.slabLabel}`}
            extra={[
              settings.googleReviewUrl ? (
                <Button key="g" type="primary" size="large" icon={<GoogleOutlined />} onClick={shareOnGoogle}>
                  {saved.googleShared ? 'Open Google again' : 'Share on Google'}
                </Button>
              ) : null,
              <Button key="n" size="large" icon={<PlusOutlined />} onClick={reset}>Take another review</Button>,
            ].filter(Boolean)}
          >
            {!settings.googleReviewUrl && (
              <Alert type="info" showIcon message="The Google review link is not set up yet. Ask the admin to set GOOGLE_REVIEW_URL." />
            )}
            {settings.googleReviewUrl && (
              <div className="text-xs text-gray-500 text-center">
                {saved.reviewTextRaw ? 'The review text is copied to the clipboard; the customer pastes it on the Google page.' : 'The customer can write their review on the Google page.'}
              </div>
            )}
          </Result>
        </Card>
      ) : (
        <Card size="small" title="New review">
          <div className="space-y-4">
            <div>
              <div className="text-sm font-medium mb-1">Rating <span className="text-red-500">*</span></div>
              {starButtons}
            </div>

            <Alert type={preview.tone === 'default' ? 'info' : preview.tone} showIcon message={preview.text} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-sm font-medium mb-1">Customer name <span className="text-red-500">*</span></div>
                <Input size="large" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Customer name" />
              </div>
              <div>
                <div className="text-sm font-medium mb-1">Mobile (optional)</div>
                <Input
                  size="large"
                  value={mobile}
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile"
                />
                <div className="text-xs text-gray-500 mt-1">
                  Enter the mobile number to prevent duplicate reviews. One customer can give only one review.
                  Without a mobile number, only the same name entered by you within 30 days is blocked.
                </div>
              </div>
            </div>

            <div>
              <div className="text-sm font-medium mb-1">Review text (optional)</div>
              <Input.TextArea
                rows={4}
                value={text}
                maxLength={settings.maxTextLength}
                showCount
                onChange={(e) => setText(e.target.value)}
                placeholder="What did the customer say?"
              />
              <div className="text-xs text-gray-500 mt-1">
                Write at least {settings.minTextLength} characters for the written-review slab
                {trimmedText && !hasText ? ` (${trimmedText.length}/${settings.minTextLength} so far)` : ''}.
              </div>
            </div>

            <div>
              <div className="text-sm font-medium mb-1">Photo (optional, JPG/PNG/WEBP up to 5 MB)</div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={pickPhoto} className="hidden" />
              {photoUrl ? (
                <div className="flex items-center gap-3">
                  <img src={photoUrl} alt="Selected" className="w-24 h-24 object-cover rounded border border-gray-200" />
                  <Button icon={<DeleteOutlined />} onClick={clearPhoto}>Remove</Button>
                </div>
              ) : (
                <Button size="large" icon={<CameraOutlined />} onClick={() => fileRef.current?.click()}>Add photo</Button>
              )}
            </div>

            <Button type="primary" size="large" block loading={saving} onClick={submit}>Save review</Button>
          </div>
        </Card>
      )}

      <Card
        size="small"
        title="My reviews this month"
        extra={<DatePicker picker="month" allowClear={false} value={month} onChange={(v) => v && setMonth(v)} format="MM/YYYY" disabledDate={(d) => d.isAfter(dayjs(), 'month')} />}
      >
        <div className="flex flex-wrap gap-4 mb-2 text-sm">
          <span>Reviews: <b>{mine?.summary?.count ?? 0}</b></span>
          <span>Total earning: <b>{formatInr(mine?.summary?.totalEarning ?? 0)}</b></span>
        </div>
        <Table
          size="small"
          rowKey="_id"
          loading={mineLoading}
          columns={columns}
          dataSource={mine?.reviews || []}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No reviews this month' }}
        />
      </Card>
    </div>
  );
}
