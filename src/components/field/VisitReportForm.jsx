import { useEffect, useState } from 'react';
import { Button, Collapse, DatePicker, Form, Input, InputNumber, Select, Tag } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';

/**
 * Structured visit report, rendered inside the parent antd <Form> under the `report` key.
 *
 * The choice lists come from GET /sales-executive/me/visits/form-options — the same list
 * the backend validates against and the mobile app reads — so the web form can never
 * offer a value the server will reject. Use reportToForm / formToReport to convert.
 */

let optionsCache = null;
let optionsPromise = null;
export function useVisitFormOptions() {
  const [options, setOptions] = useState(optionsCache);
  useEffect(() => {
    if (optionsCache) return undefined;
    let alive = true;
    optionsPromise = optionsPromise || fieldService.visitFormOptions().then((r) => { optionsCache = r?.data || {}; return optionsCache; });
    optionsPromise.then((o) => { if (alive) setOptions(o); }).catch(() => { optionsPromise = null; });
    return () => { alive = false; };
  }, []);
  return options || {};
}

const toDay = (v) => (v ? dayjs(v) : undefined);
const toIso = (v) => (v && dayjs.isDayjs(v) ? v.toISOString() : v || null);
const hasText = (o) => o && Object.values(o).some((v) => (Array.isArray(v) ? v.length : v !== undefined && v !== null && v !== ''));

/** Stored report -> form values (dates as dayjs, lists always arrays). */
export function reportToForm(report) {
  const r = report || {};
  return {
    contact: r.contact || {},
    outcomeCode: r.outcomeCode || undefined,
    products: r.products || [],
    competitors: r.competitors || [],
    stock: r.stock || [],
    display: { given: r.display?.given || [], needed: r.display?.needed || [], remarks: r.display?.remarks || '' },
    feedback: r.feedback || {},
    payment: { ...(r.payment || {}), promisedDate: toDay(r.payment?.promisedDate) },
    site: { ...(r.site || {}), expectedPurchaseDate: toDay(r.site?.expectedPurchaseDate) },
    nextAction: { ...(r.nextAction || {}), dueAt: toDay(r.nextAction?.dueAt) },
  };
}

/** Form values -> API `report`. Empty sections are sent as null so nothing stale stays. */
export function formToReport(values) {
  const v = values || {};
  const rows = (list, key) => (list || []).filter((row) => row && String(row[key] || '').trim());
  const section = (obj) => (hasText(obj) ? obj : null);
  return {
    contact: section(v.contact),
    outcomeCode: v.outcomeCode || '',
    products: rows(v.products, 'name'),
    competitors: rows(v.competitors, 'brand'),
    stock: rows(v.stock, 'name'),
    display: section(v.display),
    feedback: section(v.feedback),
    payment: section({ ...(v.payment || {}), promisedDate: toIso(v.payment?.promisedDate) }),
    site: section({ ...(v.site || {}), expectedPurchaseDate: toIso(v.site?.expectedPurchaseDate) }),
    nextAction: section({ ...(v.nextAction || {}), dueAt: toIso(v.nextAction?.dueAt) }),
  };
}

const notPast = (d) => d && d.isBefore(dayjs().startOf('day'));
const grid = 'grid grid-cols-1 gap-x-2 sm:grid-cols-2';

/** Repeating rows: product + quantity + unit (products discussed / stock observed). */
function ProductRows({ name, units, addLabel, placeholder }) {
  return (
    <Form.List name={['report', name]}>
      {(fields, { add, remove }) => (
        <div>
          {fields.map((field) => (
            <div key={field.key} className="mb-2 rounded-lg border border-gray-100 p-2">
              <div className="flex gap-2">
                <Form.Item name={[field.name, 'name']} className="!mb-1 flex-1"><Input placeholder={placeholder} /></Form.Item>
                <Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove row" onClick={() => remove(field.name)} />
              </div>
              <div className="flex gap-2">
                <Form.Item name={[field.name, 'quantity']} className="!mb-1 flex-1"><InputNumber min={0} placeholder="Qty" className="w-full" inputMode="decimal" /></Form.Item>
                <Form.Item name={[field.name, 'unit']} initialValue="box" className="!mb-1 w-28"><Select options={units} /></Form.Item>
              </div>
              <Form.Item name={[field.name, 'remarks']} className="!mb-0"><Input placeholder="Remarks (shade, size, finish…)" /></Form.Item>
            </div>
          ))}
          <Button size="small" icon={<PlusOutlined />} onClick={() => add({ unit: 'box' })}>{addLabel}</Button>
        </div>
      )}
    </Form.List>
  );
}

export default function VisitReportForm({ form, visitType }) {
  const o = useVisitFormOptions();
  const watch = Form.useWatch('report', form) || {};
  const count = (k) => {
    const v = watch[k];
    if (Array.isArray(v)) return v.filter((row) => row && Object.values(row).some(Boolean)).length;
    return hasText(v) ? 1 : 0;
  };
  const badge = (k) => (count(k) ? <Tag color="orange" className="!ml-2 !text-[10px]">{count(k)}</Tag> : null);
  // Builder / project details matter most for customers and prospects; dealers rarely.
  const siteFirst = ['customer', 'prospect', 'lead'].includes(visitType);

  const items = [
    {
      key: 'contact',
      label: <span>Contact person met{badge('contact')}</span>,
      children: (
        <div className={grid}>
          <Form.Item name={['report', 'contact', 'name']} label="Name"><Input /></Form.Item>
          <Form.Item name={['report', 'contact', 'phone']} label="Phone" rules={[{ pattern: /^[+\d\s-]{0,20}$/, message: 'Digits only' }]}><Input inputMode="tel" /></Form.Item>
          <Form.Item name={['report', 'contact', 'designation']} label="Designation"><Input placeholder="Owner, manager, purchase head…" /></Form.Item>
        </div>
      ),
    },
    {
      key: 'products',
      label: <span>Products &amp; quantity{badge('products')}</span>,
      children: <ProductRows name="products" units={o.quantityUnits || []} addLabel="Add product" placeholder="Product / design (e.g. 600x600 GVT Statuario)" />,
    },
    {
      key: 'competitors',
      label: <span>Competitor information{badge('competitors')}</span>,
      children: (
        <Form.List name={['report', 'competitors']}>
          {(fields, { add, remove }) => (
            <div>
              {fields.map((field) => (
                <div key={field.key} className="mb-2 rounded-lg border border-gray-100 p-2">
                  <div className="flex gap-2">
                    <Form.Item name={[field.name, 'brand']} className="!mb-1 flex-1"><Input placeholder="Brand (e.g. Kajaria)" /></Form.Item>
                    <Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove row" onClick={() => remove(field.name)} />
                  </div>
                  <Form.Item name={[field.name, 'product']} className="!mb-1"><Input placeholder="Product / range" /></Form.Item>
                  <div className="flex gap-2">
                    <Form.Item name={[field.name, 'price']} className="!mb-1 flex-1"><InputNumber min={0} prefix="₹" placeholder="Price" className="w-full" inputMode="decimal" /></Form.Item>
                    <Form.Item name={[field.name, 'priceUnit']} initialValue="sqft" className="!mb-1 w-32"><Select options={o.priceUnits || []} /></Form.Item>
                  </div>
                  <Form.Item name={[field.name, 'scheme']} className="!mb-1"><Input placeholder="Scheme / offer they run" /></Form.Item>
                  <Form.Item name={[field.name, 'remarks']} className="!mb-0"><Input placeholder="Remarks" /></Form.Item>
                </div>
              ))}
              <Button size="small" icon={<PlusOutlined />} onClick={() => add({ priceUnit: 'sqft' })}>Add competitor</Button>
            </div>
          )}
        </Form.List>
      ),
    },
    {
      key: 'stock',
      label: <span>Stock at the shop{badge('stock')}</span>,
      children: <ProductRows name="stock" units={o.quantityUnits || []} addLabel="Add stock line" placeholder="Our product seen in stock" />,
    },
    {
      key: 'display',
      label: <span>Display material{badge('display')}</span>,
      children: (
        <div>
          <Form.Item name={['report', 'display', 'given']} label="Given today"><Select mode="multiple" allowClear options={o.displayMaterials || []} placeholder="Select" /></Form.Item>
          <Form.Item name={['report', 'display', 'needed']} label="Needed / requested"><Select mode="multiple" allowClear options={o.displayMaterials || []} placeholder="Select" /></Form.Item>
          <Form.Item name={['report', 'display', 'remarks']} label="Remarks"><Input /></Form.Item>
        </div>
      ),
    },
    {
      key: 'feedback',
      label: <span>Feedback / complaint{badge('feedback')}</span>,
      children: (
        <div>
          <div className={grid}>
            <Form.Item name={['report', 'feedback', 'type']} label="Type"><Select allowClear options={o.feedbackTypes || []} /></Form.Item>
            <Form.Item name={['report', 'feedback', 'category']} label="About"><Select allowClear options={o.feedbackCategories || []} /></Form.Item>
          </div>
          <Form.Item name={['report', 'feedback', 'text']} label="Details"><Input.TextArea rows={2} /></Form.Item>
        </div>
      ),
    },
    {
      key: 'payment',
      label: <span>Payment commitment{badge('payment')}</span>,
      children: (
        <div className={grid}>
          <Form.Item name={['report', 'payment', 'amount']} label="Amount promised"><InputNumber min={0} prefix="₹" className="w-full" inputMode="decimal" /></Form.Item>
          <Form.Item name={['report', 'payment', 'promisedDate']} label="Promised by"><DatePicker className="w-full" format="DD MMM YYYY" disabledDate={notPast} inputReadOnly /></Form.Item>
          <Form.Item name={['report', 'payment', 'mode']} label="Mode"><Select allowClear options={o.paymentModes || []} /></Form.Item>
          <Form.Item name={['report', 'payment', 'remarks']} label="Remarks"><Input /></Form.Item>
        </div>
      ),
    },
    {
      key: 'site',
      label: <span>Site / project details{badge('site')}</span>,
      children: (
        <div className={grid}>
          <Form.Item name={['report', 'site', 'name']} label="Project / site name"><Input /></Form.Item>
          <Form.Item name={['report', 'site', 'stage']} label="Construction stage"><Select allowClear options={o.siteStages || []} /></Form.Item>
          <Form.Item name={['report', 'site', 'address']} label="Site address" className="sm:col-span-2"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name={['report', 'site', 'builder']} label="Builder"><Input /></Form.Item>
          <Form.Item name={['report', 'site', 'architect']} label="Architect"><Input /></Form.Item>
          <Form.Item name={['report', 'site', 'contractor']} label="Contractor"><Input /></Form.Item>
          <Form.Item name={['report', 'site', 'areaSqft']} label="Tile area (sq ft)"><InputNumber min={0} className="w-full" inputMode="decimal" /></Form.Item>
          <Form.Item name={['report', 'site', 'expectedPurchaseDate']} label="Expected purchase"><DatePicker className="w-full" format="DD MMM YYYY" inputReadOnly /></Form.Item>
        </div>
      ),
    },
    {
      key: 'nextAction',
      label: <span>Next action{badge('nextAction')}</span>,
      children: (
        <div className={grid}>
          <Form.Item name={['report', 'nextAction', 'type']} label="What next"><Select allowClear options={o.nextActionTypes || []} /></Form.Item>
          <Form.Item name={['report', 'nextAction', 'dueAt']} label="When" extra="Also sets the follow-up date."><DatePicker className="w-full" format="DD MMM YYYY" disabledDate={notPast} inputReadOnly /></Form.Item>
          <Form.Item name={['report', 'nextAction', 'notes']} label="Notes" className="sm:col-span-2"><Input /></Form.Item>
        </div>
      ),
    },
  ];
  if (siteFirst) items.splice(1, 0, items.splice(items.findIndex((i) => i.key === 'site'), 1)[0]);

  return (
    <div className="mb-3">
      <Form.Item name={['report', 'outcomeCode']} label="Visit outcome">
        <Select allowClear placeholder="What came out of this visit?" options={o.outcomeCodes || []} size="large" />
      </Form.Item>
      <Collapse size="small" items={items} defaultActiveKey={['contact']} />
    </div>
  );
}

/** Photos by category: capture, upload straight away, keep the list in the parent. */
export function photoCategoryLabel(options, value) {
  return (options.photoCategories || []).find((c) => c.value === value)?.label || value || 'Photo';
}
