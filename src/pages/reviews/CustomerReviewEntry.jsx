import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, DatePicker, Input, Result, Table, Tag, Tooltip, message } from 'antd';
import {
  BulbOutlined, CameraOutlined, DeleteOutlined, GoogleOutlined, PlusOutlined, StarFilled, ThunderboltOutlined, WhatsAppOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import reviewService from '../../services/reviewService.js';
import Stars from './Stars.jsx';
import { formatDate, formatInr } from '../self/format.js';
import {
  QUICK_PHRASES, appendSentence, applyCompletion, buildWhatsAppMessage, composeReview, nextPhraseSuggestions,
} from './reviewSuggestions.js';

const RATING = 5;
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
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  // Empty until the customer taps the 5th star; stars 1–4 cannot be picked.
  const [starred, setStarred] = useState(false);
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

  const mobileValid = /^[6-9]\d{9}$/.test(mobile);
  const completions = useMemo(() => nextPhraseSuggestions(text), [text]);
  const addPhrase = (phrase) => setText((prev) => appendSentence(prev, phrase).slice(0, settings.maxTextLength));
  const addCompletion = (phrase) => setText((prev) => applyCompletion(prev, phrase).slice(0, settings.maxTextLength));

  const sendWhatsApp = () => {
    if (!mobileValid) return;
    const msg = buildWhatsAppMessage(name.trim().replace(/\s+/g, ' '), settings.googleReviewUrl);
    window.open(`https://wa.me/91${mobile}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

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
    setName(''); setMobile(''); setText(''); clearPhoto(); setSaved(null); setStarred(false);
  };

  const submit = async () => {
    if (!starred) return message.warning('Tap the 5th star to give a 5-star review.');
    const cleanName = name.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2 || cleanName.length > 100) return message.warning('Enter the customer name (2 to 100 characters).');
    if (!mobileValid) return message.warning('Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.');

    const form = new FormData();
    form.append('customerName', cleanName);
    form.append('customerMobile', mobile);
    form.append('rating', String(RATING));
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

  return (
    <div className="space-y-3 max-w-3xl mx-auto">
      <h1 className="text-lg font-semibold text-gray-800">Customer Reviews</h1>

      {saved ? (
        <Card size="small">
          <Result
            status="success"
            title={saved.earningAmount > 0 ? `Review sent. You earned ${formatInr(saved.earningAmount)}` : 'Review sent. No earning for this review.'}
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
              <div className="text-sm font-medium mb-1">Rating</div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => {
                    const isFifth = n === 5;
                    const star = (
                      <StarFilled
                        style={{ fontSize: 32, color: starred ? '#faad14' : '#d9d9d9' }}
                        className={isFifth ? 'cursor-pointer transition-transform hover:scale-110' : 'cursor-not-allowed'}
                        onClick={isFifth ? () => setStarred((v) => !v) : undefined}
                        role={isFifth ? 'radio' : undefined}
                        aria-checked={isFifth ? starred : undefined}
                      />
                    );
                    return isFifth
                      ? <Tooltip key={n} title="Tap to give 5 stars">{star}</Tooltip>
                      : <Tooltip key={n} title="Only 5-star reviews can be given">{star}</Tooltip>;
                  })}
                </div>
                <span className={`text-sm ${starred ? 'text-gray-700 font-medium' : 'text-gray-400'}`}>
                  {starred ? '5-star review' : 'Tap the 5th star'}
                </span>
              </div>
            </div>


            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-sm font-medium mb-1">Customer name <span className="text-red-500">*</span></div>
                <Input size="large" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Customer name" />
              </div>
              <div>
                <div className="text-sm font-medium mb-1">Mobile <span className="text-red-500">*</span></div>
                <Input
                  size="large"
                  value={mobile}
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile"
                />
                <Button
                  block
                  size="large"
                  className="mt-2"
                  icon={<WhatsAppOutlined />}
                  disabled={!mobileValid}
                  onClick={sendWhatsApp}
                  style={mobileValid ? { backgroundColor: '#25D366', borderColor: '#25D366', color: '#fff' } : undefined}
                >
                  Send to WhatsApp
                </Button>
                {mobileValid && !settings.googleReviewUrl && (
                  <div className="text-xs text-blue-600 mt-1">The Google review link is not configured, so the message will have no link.</div>
                )}
                <div className="text-xs text-gray-500 mt-1">
                  Mobile number is required (10 digits, starts with 6 to 9). One customer can give only one review.
                </div>
              </div>
            </div>

            <div>
              <div className="text-sm font-medium mb-1">Review text (optional)</div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Tooltip title="Suggestions are offline templates. No AI service is used and nothing is sent anywhere.">
                  <span className="text-xs font-medium text-gray-600 cursor-help"><BulbOutlined style={{ color: '#faad14' }} /> Writing assistant</span>
                </Tooltip>
                <Button size="small" icon={<ThunderboltOutlined />} onClick={() => setText(composeReview().slice(0, settings.maxTextLength))}>Write for me</Button>
              </div>
              <div className="flex flex-wrap gap-1 mb-2">
                {QUICK_PHRASES.map((p) => (
                  <Tag key={p} color="blue" className="cursor-pointer m-0" onClick={() => addPhrase(p)}>{p}</Tag>
                ))}
              </div>
              <Input.TextArea
                rows={4}
                value={text}
                maxLength={settings.maxTextLength}
                showCount
                onChange={(e) => setText(e.target.value)}
                placeholder="What did the customer say?"
              />
              {completions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 mt-2">
                  <span className="text-xs text-gray-500">Continue:</span>
                  {completions.map((c) => (
                    <Tag key={c} color="green" className="cursor-pointer m-0" onClick={() => addCompletion(c)}>{c}</Tag>
                  ))}
                </div>
              )}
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

            <Button type="primary" size="large" block loading={saving} disabled={!starred} onClick={submit}>Send Review</Button>
          </div>
        </Card>
      )}
      {/* The month's own reviews and earnings are shown on My Account → My Salary, not here. */}
    </div>
  );
}
