import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Button, DatePicker, Drawer, Form, Input, InputNumber, Modal, Radio, Segmented, Select, Space, Switch, Tag, message,
} from 'antd';
import { CameraOutlined, CheckCircleOutlined, CloseCircleOutlined, EnvironmentOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '../../context/AuthContext.jsx';
import fieldService from '../../services/fieldService.js';
import crmService from '../../services/crmService.js';
import salesService from '../../services/salesService.js';
import CameraCapture from '../../components/field/CameraCapture.jsx';
import VisitReportForm, {
  formToReport, photoCategoryLabel, reportToForm, useVisitFormOptions,
} from '../../components/field/VisitReportForm.jsx';
import AuthoritativeQuotationModal from '../sales/AuthoritativeQuotationModal.jsx';
import { NewOrderRequestDrawer } from './FieldOrderTools.jsx';
import { formatKm, getPosition, newRef, retryNetwork } from '../../utils/fieldDevice.js';
import { useField } from './FieldLayout.jsx';
import { StartDayButton } from './DayActions.jsx';
import {
  imageUrl, money, Nothing, partyLabel, purposeLabel, Section, time, uploadPhoto, VISIT_PURPOSES, VISIT_STATUS, VISIT_TYPE_LABEL,
} from './fieldUi.jsx';

// Short labels for the visit list (full list comes from form-options).
const OUTCOME_LABEL = {
  order_taken: 'Order taken', quotation_given: 'Quotation given', follow_up: 'Follow-up', payment_collected: 'Paid',
  sample_requested: 'Sample', not_interested: 'Not interested', not_available: 'Not available', other: 'Other',
};

// ── Photos by category ────────────────────────────────────────────────────────────────
// Each photo is uploaded the moment it is taken and then saved on the visit, so nothing
// is lost if the browser is closed before check-out.
function VisitPhotos({ visit, onSaved }) {
  const o = useVisitFormOptions();
  const [category, setCategory] = useState('shop_front');
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const photos = visit.photos || [];
  const persist = async (next) => {
    setBusy(true);
    try {
      const res = await retryNetwork(() => fieldService.saveVisitDetails(visit._id, { photos: next }));
      onSaved(res.data);
    } finally { setBusy(false); }
  };
  const add = async (file) => {
    setCamera(false);
    setBusy(true);
    try {
      const url = await uploadPhoto(file);
      await persist([...photos, { url, category, takenAt: new Date().toISOString() }]);
      message.success(`${photoCategoryLabel(o, category)} photo saved.`);
    } catch (e) {
      message.error(e.message || 'Photo could not be saved.');
    } finally { setBusy(false); }
  };
  return (
    <div className="mb-3 rounded-lg border border-gray-200 p-2">
      <div className="mb-2 text-xs text-gray-500">Photos ({photos.length})</div>
      {photos.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <div key={`${p.url}-${i}`} className="relative">
              <img src={imageUrl(p.url)} alt={p.category} className="h-16 w-16 rounded object-cover" />
              <Tag className="!absolute !bottom-0 !left-0 !m-0 !max-w-[64px] !truncate !px-1 !text-[9px]">{photoCategoryLabel(o, p.category)}</Tag>
              <button type="button" aria-label="Remove photo" disabled={busy} onClick={() => persist(photos.filter((_, j) => j !== i))}
                className="absolute -right-1 -top-1 h-5 w-5 rounded-full bg-white text-xs text-red-500 shadow">×</button>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Select className="flex-1" value={category} onChange={setCategory} options={o.photoCategories || [{ value: 'shop_front', label: 'Shop front' }]} />
        <Button icon={<CameraOutlined />} loading={busy} disabled={photos.length >= 20} onClick={() => setCamera(true)}>Take photo</Button>
      </div>
      <CameraCapture liveOnly open={camera} facing="environment" title={`${photoCategoryLabel(o, category)} photo`} onCancel={() => setCamera(false)} onCapture={add} />
    </div>
  );
}

// ── Check-in ──────────────────────────────────────────────────────────────────────────
// Who can be visited. Dealer and Retailer both come from Dealer Master (retailer = dealer
// type "Retailer") and check in through the dealer endpoint; Customer comes from Customer
// Master; Lead from your leads; New prospect is typed in, after a duplicate check.
const PARTY_TYPES = [
  { value: 'dealer', label: 'Dealer' },
  { value: 'retailer', label: 'Retailer' },
  { value: 'customer', label: 'Customer' },
  { value: 'lead', label: 'Lead' },
  { value: 'prospect', label: 'New prospect' },
];
const SEARCH_HINT = {
  dealer: 'Search your dealers by name, code, phone or city',
  retailer: 'Search your retailers by name, code, phone or city',
  customer: 'Search Customer Master by name, phone or code',
  lead: 'Search your leads by name, phone or number',
};
// A record handed in from Today's plan (dealer or lead document) in picker shape.
const fromRecord = (type, r) => (r ? {
  id: r._id || r.id,
  type,
  name: r.businessName && r.name ? `${r.name} (${r.businessName})` : (r.businessName || r.name || ''),
  sub: [r.city, r.routeName].filter(Boolean).join(' · '),
  address: [r.address, r.city, r.pinCode].filter(Boolean).join(', '),
} : null);

function CheckInDrawer({ open, onClose, onDone, preset }) {
  const [type, setType] = useState('dealer');
  const [options, setOptions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState(null); // { id, type, name, sub, phone, address }
  const [prospect, setProspect] = useState({ name: '', businessName: '', phone: '', address: '', city: '', pincode: '' });
  const [duplicates, setDuplicates] = useState([]);
  const [purpose, setPurpose] = useState('sales');
  const [fix, setFix] = useState(null);
  const [fixError, setFixError] = useState('');
  const [locating, setLocating] = useState(false);
  const [photo, setPhoto] = useState(null); // { file, url }
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refKey = useRef(newRef());

  const locate = useCallback(async () => {
    setLocating(true);
    setFixError('');
    try {
      const p = await getPosition();
      setFix(p);
      // Fill the prospect's address/PIN from the map when a geocoder is configured.
      fieldService.geocode(p.lat, p.lng).then((r) => {
        const d = r?.data;
        if (!d?.address) return;
        setProspect((cur) => ({ ...cur, address: cur.address || d.address, pincode: cur.pincode || d.pincode, city: cur.city || d.city }));
      }).catch(() => {});
    } catch (e) {
      setFixError(e.message);
    } finally {
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    refKey.current = newRef();
    setError(''); setPhoto(null); setFix(null); setPurpose(preset?.purpose || 'sales');
    setProspect({ name: '', businessName: '', phone: '', address: '', city: '', pincode: '' });
    setDuplicates([]); setSearch('');
    const presetType = preset?.type || 'dealer';
    setType(presetType);
    setTarget(fromRecord(presetType, preset?.record));
    locate();
  }, [open, preset, locate]);

  // Search the chosen register as the executive types (debounced).
  useEffect(() => {
    if (!open || type === 'prospect') return undefined;
    let alive = true;
    setSearching(true);
    const t = setTimeout(() => {
      fieldService.visitParties(type, search, 30)
        .then((r) => { if (alive) setOptions(r?.data || []); })
        .catch(() => { if (alive) setOptions([]); })
        .finally(() => { if (alive) setSearching(false); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [open, type, search]);

  // New prospect: warn when the phone or name already exists, to avoid duplicates.
  useEffect(() => {
    if (!open || type !== 'prospect') return undefined;
    const phone = prospect.phone.replace(/\D/g, '');
    const name = (prospect.businessName || prospect.name).trim();
    if (phone.length < 10 && name.length < 3) { setDuplicates([]); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      fieldService.visitDuplicates({ phone: phone.length >= 10 ? phone : undefined, name: name.length >= 3 ? name : undefined })
        .then((r) => { if (alive) setDuplicates(r?.data || []); })
        .catch(() => {});
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [open, type, prospect.phone, prospect.name, prospect.businessName]);

  const pickList = target && !options.some((o) => String(o.id) === String(target.id)) ? [target, ...options] : options;
  const ready = fix && photo && (type === 'prospect' ? (prospect.name.trim() || prospect.businessName.trim()) : target);
  const pinBad = type === 'prospect' && prospect.pincode && !/^[1-9]\d{5}$/.test(prospect.pincode);

  const switchType = (next) => { setType(next); setTarget(null); setSearch(''); setOptions([]); };
  const chooseExisting = (dup) => {
    if (!dup.id) { message.info(`You visited ${dup.name} before as a prospect. Continue if this is the same place.`); return; }
    setType(dup.type);
    setTarget({ id: dup.id, type: dup.type, name: dup.name, phone: dup.phone });
    setDuplicates([]);
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const photoUrl = photo.url || await uploadPhoto(photo.file);
      setPhoto((p) => ({ ...p, url: photoUrl })); // a retry reuses the upload
      const base = { purpose, location: { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }, photo: photoUrl, clientRef: refKey.current };
      const call = () => {
        if (type === 'dealer' || type === 'retailer') return fieldService.checkInDealer(target.id, base);
        if (type === 'customer') return fieldService.checkInOther({ ...base, visitType: 'customer', customer: target.id });
        if (type === 'lead') return fieldService.checkInOther({ ...base, visitType: 'lead', lead: target.id });
        return fieldService.checkInOther({ ...base, visitType: 'prospect', prospect });
      };
      const res = await retryNetwork(call);
      message.success(res.message || 'Checked in.');
      onDone?.(res.data);
    } catch (e) {
      if (e.code === 'VISIT_IN_PROGRESS') { message.warning(e.message); onDone?.(e.details); return; }
      setError(e.message || 'Check-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onClose={onClose} placement="bottom" height="92%" title="Check in" destroyOnHidden
      extra={<Button type="primary" loading={busy} disabled={!ready || pinBad} onClick={submit}>Check in</Button>}>
      <div className="mb-1 text-xs text-gray-500">Who are you visiting?</div>
      <Radio.Group
        value={type}
        onChange={(e) => switchType(e.target.value)}
        optionType="button"
        buttonStyle="solid"
        className="flex flex-wrap gap-1 [&_.ant-radio-button-wrapper]:!rounded-md [&_.ant-radio-button-wrapper]:!border-l"
        options={PARTY_TYPES}
      />

      <div className="mt-4 space-y-3">
        {type !== 'prospect' && (
          <div>
            <div className="mb-1 text-xs text-gray-500">{VISIT_TYPE_LABEL[type]}</div>
            <Select
              showSearch size="large" className="w-full" placeholder={SEARCH_HINT[type]} filterOption={false}
              loading={searching} onSearch={setSearch} value={target?.id}
              onChange={(id) => setTarget(pickList.find((o) => String(o.id) === String(id)) || null)}
              options={pickList.map((o) => ({
                value: o.id,
                label: (
                  <div className="leading-tight">
                    <div className="truncate">{o.name}{o.code ? <span className="text-gray-400"> · {o.code}</span> : null}</div>
                    {(o.sub || o.phone) && <div className="truncate text-[11px] text-gray-400">{[o.sub, o.phone].filter(Boolean).join(' · ')}</div>}
                  </div>
                ),
              }))}
              notFoundContent={searching ? 'Searching…' : `No ${VISIT_TYPE_LABEL[type].toLowerCase()} found${type === 'customer' ? ' (only your own and unassigned customers are listed)' : type === 'lead' ? '' : ' assigned to you'}`}
            />
            {type === 'retailer' && <div className="mt-1 text-[11px] text-gray-400">Retailers are dealers whose dealer type is “Retailer” in Dealer Master.</div>}
          </div>
        )}
        {type === 'prospect' && (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input size="large" placeholder="Person's name" value={prospect.name} onChange={(e) => setProspect({ ...prospect, name: e.target.value })} />
              <Input size="large" placeholder="Business / shop name" value={prospect.businessName} onChange={(e) => setProspect({ ...prospect, businessName: e.target.value })} />
              <Input size="large" placeholder="Phone" inputMode="tel" value={prospect.phone} onChange={(e) => setProspect({ ...prospect, phone: e.target.value })} />
              <Input size="large" placeholder="PIN code" inputMode="numeric" maxLength={6} status={pinBad ? 'error' : undefined} value={prospect.pincode} onChange={(e) => setProspect({ ...prospect, pincode: e.target.value.replace(/\D/g, '') })} />
              <Input.TextArea className="sm:col-span-2" rows={2} placeholder="Address" value={prospect.address} onChange={(e) => setProspect({ ...prospect, address: e.target.value })} />
              <Input size="large" placeholder="City" value={prospect.city} onChange={(e) => setProspect({ ...prospect, city: e.target.value })} />
            </div>
            {duplicates.length > 0 && (
              <Alert
                type="warning"
                showIcon
                message="This may already exist"
                description={(
                  <div className="space-y-1">
                    {duplicates.map((d, i) => (
                      <div key={`${d.type}-${d.id || i}`} className="flex items-center gap-2">
                        <Tag className="!m-0">{VISIT_TYPE_LABEL[d.type]}</Tag>
                        <span className="min-w-0 flex-1 truncate text-sm">{d.name}{d.phone ? ` · ${d.phone}` : ''}</span>
                        {d.id && <Button size="small" type="link" onClick={() => chooseExisting(d)}>Visit this instead</Button>}
                      </div>
                    ))}
                  </div>
                )}
              />
            )}
          </>
        )}
        {target?.address && <div className="rounded-lg bg-gray-50 p-2 text-xs text-gray-600"><EnvironmentOutlined /> {target.address}</div>}

        <div>
          <div className="mb-1 text-xs text-gray-500">Purpose</div>
          <Select size="large" className="w-full" value={purpose} onChange={setPurpose} options={VISIT_PURPOSES} />
        </div>

        <div className="rounded-lg border border-gray-200 p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm">
              <EnvironmentOutlined className="mr-1" />
              {fix ? <>Location found <span className="text-xs text-gray-500">(±{fix.accuracy} m)</span></> : locating ? 'Finding your location…' : 'No location yet'}
            </div>
            <Button size="small" icon={<ReloadOutlined />} loading={locating} onClick={locate}>Refresh</Button>
          </div>
          {fix?.accuracy > 100 && <div className="mt-1 text-xs text-orange-600">Accuracy is low. Step outside or wait a few seconds, then refresh.</div>}
          {fixError && <Alert className="mt-2" type="error" showIcon message={fixError} />}
        </div>

        <div className="rounded-lg border border-gray-200 p-3">
          <div className="mb-2 text-sm">Visit photo <span className="text-xs text-gray-500">(selfie at the shop, or the shop front)</span></div>
          {photo ? (
            <div className="flex items-center gap-3">
              <img src={URL.createObjectURL(photo.file)} alt="Visit" className="h-20 w-20 rounded-lg object-cover" />
              <Button onClick={() => setCamera(true)}>Retake</Button>
            </div>
          ) : <Button size="large" icon={<CameraOutlined />} onClick={() => setCamera(true)}>Take photo</Button>}
        </div>

        {error && <Alert type="error" showIcon message={error} />}
        <Button type="primary" size="large" block loading={busy} disabled={!ready || pinBad} onClick={submit}>Check in</Button>
      </div>
      <CameraCapture liveOnly open={camera} title="Visit photo" onCancel={() => setCamera(false)} onCapture={(file) => { setPhoto({ file }); setCamera(false); }} />
    </Drawer>
  );
}

// ── Active visit: details, outputs, check-out ─────────────────────────────────────────
export function LeadQuickAdd({ open, visit, onClose, onCreated }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    const p = visit?.prospect || {};
    form.setFieldsValue({
      name: p.name || '', businessName: p.businessName || '', phone: p.phone || '',
      address: p.address || visit?.placeAddress || '', city: p.city || visit?.placeCity || '', pinCode: p.pincode || visit?.placePincode || '',
      remarks: visit ? `Met during visit to ${visit.dealerName}` : '',
    });
  }, [open, visit, form]);
  const save = async () => {
    const values = await form.validateFields();
    setBusy(true);
    try {
      const res = await crmService.createLead({ ...values, customerType: visit?.visitType === 'dealer' ? 'dealer_referral' : 'walk_in' });
      message.success(`Lead ${res.data?.leadNumber || ''} created.`);
      onCreated(res.data);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title="Create a lead from this visit" onCancel={onClose} onOk={save} okText="Create lead" confirmLoading={busy} destroyOnHidden>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="name" label="Name" rules={[{ required: true, message: 'Enter the name' }]}><Input /></Form.Item>
        <Form.Item name="phone" label="Phone" rules={[{ required: true, message: 'Enter the phone number' }]}><Input inputMode="tel" /></Form.Item>
        <Form.Item name="businessName" label="Business"><Input /></Form.Item>
        <Form.Item name="address" label="Address"><Input.TextArea rows={2} /></Form.Item>
        <Space.Compact block>
          <Form.Item name="city" label="City" className="!mb-0 w-1/2"><Input /></Form.Item>
          <Form.Item name="pinCode" label="PIN" className="!mb-0 w-1/2"><Input maxLength={6} inputMode="numeric" /></Form.Item>
        </Space.Compact>
        <Form.Item name="estimatedValue" label="Estimated value (₹)" className="!mt-3"><InputNumber min={0} className="w-full" /></Form.Item>
        <Form.Item name="remarks" label="Requirement / notes"><Input.TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  );
}

function ActiveVisit({ visit, onChanged }) {
  const { user, hasPermission } = useAuth();
  const [requestOpen, setRequestOpen] = useState(false);
  // Dealer order requests can only be raised for Dealer Master records (dealers, retailers).
  const canRequestOrder = visit.visitType === 'dealer' && visit.dealer && hasPermission('dealer.order_request.create');
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [missOpen, setMissOpen] = useState(false);

  useEffect(() => {
    form.setFieldsValue({
      purpose: visit.purpose,
      productsDiscussed: visit.productsDiscussed || [],
      requirement: visit.requirement,
      enquiry: visit.enquiry,
      orderReceived: visit.orderReceived,
      orderValue: visit.orderValue ?? undefined,
      salesOrder: visit.salesOrder?._id || visit.salesOrder || undefined,
      nextFollowUpDate: visit.nextFollowUpDate ? dayjs(visit.nextFollowUpDate) : undefined,
      notes: visit.notes,
      outcome: visit.outcome,
      report: reportToForm(visit.report),
    });
    // Load the saved values only when a different visit opens. The visit object is replaced
    // after every save and photo upload; resetting the form then would wipe what the
    // executive has typed but not saved yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit._id, form]);

  useEffect(() => {
    salesService.getOrders({ salesExecutive: user?._id, limit: 20, sortBy: 'orderDate', sortOrder: 'desc' })
      .then((r) => setOrders(Array.isArray(r?.data) ? r.data : r?.data?.orders || []))
      .catch(() => setOrders([]));
  }, [user?._id]);

  const payload = (values) => {
    const report = formToReport(values.report);
    // The next action date doubles as the follow-up date unless one was picked separately.
    const followUp = values.nextFollowUpDate ? values.nextFollowUpDate.toISOString() : (report.nextAction?.dueAt || null);
    return {
      ...values,
      report,
      nextFollowUpDate: followUp,
      salesOrder: values.salesOrder || null,
    };
  };

  const save = async (extra = {}) => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      const res = await retryNetwork(() => fieldService.saveVisitDetails(visit._id, { ...payload(values), ...extra }));
      message.success('Saved.');
      onChanged(res.data);
      return res.data;
    } finally {
      setSaving(false);
    }
  };

  const quotationPrefill = useMemo(() => {
    if (visit.visitType === 'lead' && visit.target) {
      return { leadId: visit.lead, leadNumber: visit.target.code, name: visit.target.name, phone: visit.target.phone, address: [visit.placeAddress, visit.placePincode].filter(Boolean).join(', ') };
    }
    if (visit.visitType === 'prospect') {
      const p = visit.prospect || {};
      return { name: p.businessName ? `${p.name} (${p.businessName})` : p.name, phone: p.phone, address: [visit.placeAddress, visit.placePincode].filter(Boolean).join(', ') };
    }
    if (visit.visitType === 'customer' && visit.target) {
      return { name: visit.target.name, phone: visit.target.phone, address: [visit.placeAddress, visit.placePincode].filter(Boolean).join(', ') };
    }
    return null;
  }, [visit]);

  return (
    <Section title={<span>On visit: {visit.dealerName} <Tag color="orange">{partyLabel(visit)}</Tag></span>} className="!border-orange-300">
      <div className="mb-3 text-xs text-gray-500">
        In since {time(visit.checkInAt)}{visit.leg?.distanceKm != null ? ` · ${formatKm(visit.leg.distanceKm)} from ${visit.leg.fromLabel}` : ''}
        {visit.placeAddress ? <div>{visit.placeAddress}{visit.placePincode ? ` - ${visit.placePincode}` : ''}</div> : null}
      </div>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="purpose" label="Purpose"><Select options={VISIT_PURPOSES} /></Form.Item>
        <Form.Item name="productsDiscussed" label="Products discussed"><Select mode="tags" placeholder="Type a product and press Enter" tokenSeparators={[',']} /></Form.Item>
        <Form.Item name="requirement" label="Customer requirement"><Input.TextArea rows={2} placeholder="e.g. 2,000 sq ft vitrified for a showroom" /></Form.Item>
        <Form.Item name="enquiry" label="Enquiry"><Input.TextArea rows={2} placeholder="What did they ask about?" /></Form.Item>

        <VisitReportForm form={form} visitType={visit.visitType} />
        <VisitPhotos visit={visit} onSaved={onChanged} />

        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-gray-200 p-2 text-sm">
            <div className="mb-1 text-xs text-gray-500">Lead created</div>
            {visit.generatedLead?._id
              ? <Tag color="green">{visit.generatedLead.leadNumber} · {visit.generatedLead.name}</Tag>
              : <Button size="small" icon={<PlusOutlined />} onClick={() => setLeadOpen(true)}>Create lead</Button>}
          </div>
          <div className="rounded-lg border border-gray-200 p-2 text-sm">
            <div className="mb-1 text-xs text-gray-500">Quotation</div>
            {visit.quotation?._id
              ? <Tag color="blue">{visit.quotation.quotationNumber} · {money(visit.quotation.grandTotal)}</Tag>
              : <Button size="small" icon={<PlusOutlined />} onClick={() => setQuoteOpen(true)}>Create quotation</Button>}
          </div>
          {canRequestOrder && (
            <div className="rounded-lg border border-gray-200 p-2 text-sm sm:col-span-2">
              <div className="mb-1 text-xs text-gray-500">Order for this {partyLabel(visit).toLowerCase()}</div>
              <Button size="small" icon={<PlusOutlined />} onClick={() => setRequestOpen(true)}>Dealer order request</Button>
            </div>
          )}
        </div>

        <Form.Item name="orderReceived" label="Order received" valuePropName="checked"><Switch /></Form.Item>
        <Form.Item noStyle shouldUpdate={(a, b) => a.orderReceived !== b.orderReceived}>
          {({ getFieldValue }) => getFieldValue('orderReceived') && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Form.Item name="orderValue" label="Order value (₹)"><InputNumber min={0} className="w-full" /></Form.Item>
              <Form.Item name="salesOrder" label="Link a sales order (optional)">
                <Select allowClear placeholder="Your recent orders" options={orders.map((o) => ({ value: o._id, label: `${o.orderNumber} · ${o.dealerName || o.customerName || ''} · ${money(o.grandTotal)}` }))} />
              </Form.Item>
            </div>
          )}
        </Form.Item>
        <Form.Item name="nextFollowUpDate" label="Follow-up date"><DatePicker className="w-full" format="DD MMM YYYY" disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))} /></Form.Item>
        <Form.Item name="outcome" label="Outcome notes"><Input placeholder="e.g. Order likely next week" /></Form.Item>
        <Form.Item name="notes" label="Remarks / notes"><Input.TextArea rows={3} /></Form.Item>
      </Form>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button size="large" loading={saving} onClick={() => save()}>Save details</Button>
        <Button size="large" type="primary" icon={<CheckCircleOutlined />} onClick={() => setCheckoutOpen(true)}>Check out</Button>
        <Button size="large" danger icon={<CloseCircleOutlined />} onClick={() => setMissOpen(true)}>Could not meet</Button>
      </div>

      <LeadQuickAdd open={leadOpen} visit={visit} onClose={() => setLeadOpen(false)} onCreated={async (lead) => { setLeadOpen(false); await save({ generatedLead: lead._id }); }} />
      {quoteOpen && (
        <AuthoritativeQuotationModal
          open
          leadPrefill={quotationPrefill}
          allowRateOverride={false}
          onClose={() => setQuoteOpen(false)}
          onSuccess={async (created) => { setQuoteOpen(false); if (created?._id) await save({ quotation: created._id }); }}
        />
      )}
      {canRequestOrder && (
        <NewOrderRequestDrawer
          open={requestOpen}
          presetDealer={{ id: visit.dealer, name: visit.dealerName }}
          onClose={() => setRequestOpen(false)}
          onCreated={async (created) => {
            setRequestOpen(false);
            // Record on the visit that an order was taken; the request itself lives in Orders.
            form.setFieldsValue({ orderReceived: true, report: { ...(form.getFieldValue('report') || {}), outcomeCode: form.getFieldValue(['report', 'outcomeCode']) || 'order_taken' } });
            await save();
            message.info(`Request ${created?.requestNumber || ''} is in Orders → Dealer requests.`);
          }}
        />
      )}
      <CheckOutModal open={checkoutOpen} visit={visit} getDetails={async () => payload(await form.validateFields())} onClose={() => setCheckoutOpen(false)} onDone={onChanged} />
      <MissModal open={missOpen} visit={visit} onClose={() => setMissOpen(false)} onDone={onChanged} />
    </Section>
  );
}

function CheckOutModal({ open, visit, getDetails, onClose, onDone }) {
  const o = useVisitFormOptions();
  const [photos, setPhotos] = useState([]); // [{ file, category, url? }]
  const [category, setCategory] = useState('display');
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setPhotos([]); setError(''); } }, [open]);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const details = await getDetails();
      let location;
      try { location = await getPosition({ timeout: 15000 }); } catch { /* check-out is allowed without a fresh fix */ }
      const fresh = [];
      for (const p of photos) {
        const url = p.url || await uploadPhoto(p.file);
        p.url = url; // a retry reuses the upload
        fresh.push({ url, category: p.category, takenAt: new Date().toISOString() });
      }
      const { notes, outcome, nextFollowUpDate, ...rest } = details;
      const allPhotos = [...(visit.photos || []), ...fresh];
      const res = await retryNetwork(() => fieldService.checkOut(visit._id, {
        ...rest, notes, outcome, ...(nextFollowUpDate ? { nextFollowUpDate } : {}),
        ...(location ? { location: { lat: location.lat, lng: location.lng, accuracy: location.accuracy } } : {}),
        // `attachments` for older readers; `photos` keeps the category of each one.
        ...(fresh.length ? { attachments: fresh.map((p) => p.url).slice(0, 5), photos: allPhotos } : {}),
      }));
      message.success(`Checked out of ${visit.dealerName}.`);
      onDone(res.data);
      onClose();
    } catch (e) {
      if (e.status === 409) { onDone(null); onClose(); return; } // already checked out
      setError(e.message || 'Check-out failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title={`Check out of ${visit.dealerName}`} okText="Check out" confirmLoading={busy} onOk={submit} onCancel={() => !busy && onClose()}>
      <p className="text-sm text-gray-600">Your departure time and location are recorded with the details you entered.</p>
      {(visit.photos || []).length > 0 && <p className="mt-2 text-xs text-gray-500">{visit.photos.length} photo(s) already saved on this visit.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {photos.map((p, i) => (
          <div key={i} className="relative">
            <img src={URL.createObjectURL(p.file)} alt="" className="h-16 w-16 rounded object-cover" />
            <Tag className="!absolute !bottom-0 !left-0 !m-0 !max-w-[64px] !truncate !px-1 !text-[9px]">{photoCategoryLabel(o, p.category)}</Tag>
          </div>
        ))}
      </div>
      {photos.length < 5 && (
        <div className="mt-2 flex gap-2">
          <Select className="flex-1" value={category} onChange={setCategory} options={o.photoCategories || [{ value: 'display', label: 'Display' }]} />
          <Button icon={<CameraOutlined />} onClick={() => setCamera(true)}>Add photo</Button>
        </div>
      )}
      {error && <Alert className="mt-3" type="error" showIcon message={error} />}
      <CameraCapture liveOnly open={camera} title={`${photoCategoryLabel(o, category)} photo`} facing="environment" onCancel={() => setCamera(false)} onCapture={(file) => { setPhotos((p) => [...p, { file, category }]); setCamera(false); }} />
    </Modal>
  );
}

function MissModal({ open, visit, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setReason(''); }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await fieldService.missVisit(visit._id, reason.trim());
      message.success('Visit marked as missed.');
      onDone(res.data);
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} title="Could not meet" okText="Mark missed" okButtonProps={{ danger: true, disabled: !reason.trim() }} confirmLoading={busy} onOk={submit} onCancel={onClose}>
      <Radio.Group className="!mb-2 flex flex-col gap-1" value={reason} onChange={(e) => setReason(e.target.value)}>
        {['Shop closed', 'Owner not available', 'Asked to come later', 'Wrong address'].map((r) => <Radio key={r} value={r}>{r}</Radio>)}
      </Radio.Group>
      <Input.TextArea rows={2} placeholder="Or type the reason" value={reason} onChange={(e) => setReason(e.target.value)} />
    </Modal>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────────────
export function VisitRow({ visit, index }) {
  const st = VISIT_STATUS[visit.status] || VISIT_STATUS.completed;
  return (
    <div className="flex gap-3 border-b border-gray-100 py-2 last:border-0">
      <div className="flex w-8 flex-shrink-0 flex-col items-center">
        <div className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: { completed: '#16a34a', checked_in: '#f97316', missed: '#dc2626' }[visit.status] || '#6b7280' }}>{index + 1}</div>
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-center gap-1">
          <b className="truncate">{visit.dealerName}</b>
          <Tag className="!m-0 !text-[10px]">{partyLabel(visit)}</Tag>
          <Tag color={st.color} className="!m-0 !text-[10px]">{st.text}</Tag>
        </div>
        <div className="text-xs text-gray-500">
          {time(visit.checkInAt)}{visit.checkOutAt ? ` – ${time(visit.checkOutAt)} · ${visit.durationMinutes} min` : ''} · {purposeLabel(visit.purpose)}
        </div>
        {visit.leg?.distanceKm != null && <div className="text-xs text-gray-500">{formatKm(visit.leg.distanceKm)} from {visit.leg.fromLabel}</div>}
        {visit.placeAddress && <div className="truncate text-xs text-gray-400">{visit.placeAddress}{visit.placePincode ? ` - ${visit.placePincode}` : ''}</div>}
        <div className="mt-1 flex flex-wrap gap-1">
          {visit.generatedLead?._id && <Tag color="green" className="!text-[10px]">Lead {visit.generatedLead.leadNumber}</Tag>}
          {visit.quotation?._id && <Tag color="blue" className="!text-[10px]">{visit.quotation.quotationNumber}</Tag>}
          {visit.orderReceived && <Tag color="purple" className="!text-[10px]">Order{visit.orderValue ? ` ${money(visit.orderValue)}` : ''}</Tag>}
          {visit.nextFollowUpDate && <Tag className="!text-[10px]">Follow-up {dayjs(visit.nextFollowUpDate).format('DD MMM')}</Tag>}
          {visit.missedReason && <Tag color="red" className="!text-[10px]">{visit.missedReason}</Tag>}
          {visit.report?.outcomeCode && <Tag color="geekblue" className="!text-[10px]">{OUTCOME_LABEL[visit.report.outcomeCode] || visit.report.outcomeCode}</Tag>}
          {visit.report?.payment?.amount ? <Tag color="gold" className="!text-[10px]">Promised {money(visit.report.payment.amount)}</Tag> : null}
          {(visit.photos || []).length > 0 && <Tag className="!text-[10px]">{visit.photos.length} photo(s)</Tag>}
        </div>
      </div>
      {visit.checkInPhoto && <img src={imageUrl(visit.checkInPhoto)} alt="" className="h-12 w-12 flex-shrink-0 rounded object-cover" />}
    </div>
  );
}

export default function FieldVisits() {
  const { day, refreshDay, onDuty, attendance } = useField();
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const [preset, setPreset] = useState(null);
  const [plan, setPlan] = useState(null);

  const loadPlan = useCallback(() => fieldService.plan().then((r) => setPlan(r.data)).catch(() => {}), []);
  useEffect(() => { loadPlan(); }, [loadPlan]);
  useEffect(() => {
    if (params.get('new') === '1' && onDuty && !day?.activeVisit) { setPreset(null); setDrawer(true); }
    if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); }
  }, [params, setParams, onDuty, day?.activeVisit]);

  const visits = day?.visits || [];
  const active = day?.activeVisit;
  const startVisit = (p) => { setPreset(p); setDrawer(true); };
  const changed = async () => { await refreshDay(); loadPlan(); };

  return (
    <div>
      {!attendance?.punchIn && (
        <Section title="Start your day first">
          <p className="mb-3 text-sm text-gray-600">Visits are recorded after you start the day, so the first visit's distance is measured from where you started.</p>
          <StartDayButton />
        </Section>
      )}
      {attendance?.punchOut && <Alert className="!mb-3" type="info" showIcon message="Your day has ended. Visits are closed for today." />}

      {active && <ActiveVisit visit={active} onChanged={changed} />}

      {onDuty && !active && (
        <Button type="primary" size="large" block icon={<PlusOutlined />} className="!mb-3" onClick={() => startVisit(null)}>Check in at a visit</Button>
      )}

      {plan && (plan.dealers.length > 0 || plan.scheduledLeadVisits.length > 0) && (
        <Section title="Today's plan">
          {plan.dealers.map((d) => (
            <div key={d._id} className="flex items-center gap-2 border-b border-gray-100 py-2 last:border-0">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate font-medium">{d.businessName}</div>
                <div className="truncate text-xs text-gray-500">{[d.address, d.city, d.pinCode].filter(Boolean).join(', ')} · {d.routeName}</div>
              </div>
              {d.visitedToday ? <Tag color="green">Visited</Tag>
                : <Button size="small" disabled={!onDuty || !!active} onClick={() => startVisit({ type: 'dealer', record: d })}>Check in</Button>}
            </div>
          ))}
          {plan.scheduledLeadVisits.map((v) => (
            <div key={v._id} className="flex items-center gap-2 border-b border-gray-100 py-2 last:border-0">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate font-medium">{v.lead?.name} <Tag className="!text-[10px]">Lead visit {time(v.scheduledAt)}</Tag></div>
                <div className="truncate text-xs text-gray-500">{[v.lead?.address, v.lead?.city].filter(Boolean).join(', ')}</div>
              </div>
              {v.visitedToday ? <Tag color="green">Visited</Tag>
                : <Button size="small" disabled={!onDuty || !!active} onClick={() => startVisit({ type: 'lead', record: v.lead, purpose: 'follow_up' })}>Check in</Button>}
            </div>
          ))}
        </Section>
      )}

      <Section title={`Today's visits (${visits.length})`} extra={day?.distance ? <span className="text-xs text-gray-500">{formatKm(day.distance.legsKm)} travelled</span> : null}>
        {visits.length ? visits.map((v, i) => <VisitRow key={v._id} visit={v} index={i} />) : <Nothing text="No visits yet today" />}
      </Section>

      <CheckInDrawer open={drawer} preset={preset} onClose={() => setDrawer(false)} onDone={async () => { setDrawer(false); await changed(); }} />
    </div>
  );
}
