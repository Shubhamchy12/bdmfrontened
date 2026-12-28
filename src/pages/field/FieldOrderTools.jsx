import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Button, DatePicker, Drawer, Empty, Input, InputNumber, Modal, Select, Skeleton, Space, Switch, Tag, message,
} from 'antd';
import { DeleteOutlined, PlusOutlined, ReloadOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import fieldService from '../../services/fieldService.js';
import salesService from '../../services/salesService.js';
import SalesOrderView from '../sales/SalesOrderView.jsx';
import { newRef } from '../../utils/fieldDevice.js';
import { dateTime, money } from './fieldUi.jsx';

/**
 * Order work inside the field app. Everything opens as a drawer over /field, so the
 * executive never leaves the field layout and live location tracking keeps running.
 */

// Customer's sq.ft under a box quantity: empty until staff type what the customer asked for;
// boxes = customer sq.ft / coverage (SQFT per box from Product Master), rounded up.
function SqftBox({ sqftPerBox, value, onSqft }) {
  const coverage = Math.round(Number(sqftPerBox) * 100) / 100;
  const boxesFor = (sqft) => Math.max(1, Math.ceil(Math.round(sqft * 100) / 100 / Number(sqftPerBox) - 1e-9));
  const customer = Number(value) > 0 ? Number(value) : null;
  return (
    <div className="mt-1">
      <InputNumber
        className="w-full"
        min={0.01}
        controls={false}
        value={customer}
        placeholder="Customer sq.ft"
        addonAfter="sq.ft"
        inputMode="decimal"
        aria-label="Customer sq.ft"
        onChange={(next) => {
          const sqft = Number(next) > 0 ? Number(next) : null;
          onSqft(sqft, sqft ? boxesFor(sqft) : null);
        }}
      />
      {customer ? <div className="mt-0.5 text-[11px] font-semibold text-[#FF5F03]">{customer} ÷ {coverage} = {boxesFor(customer)} box</div> : null}
    </div>
  );
}

export const REQUEST_STATUS = {
  submitted: { text: 'Waiting for approval', color: 'gold' },
  approved: { text: 'Approved — ready to process', color: 'blue' },
  rejected: { text: 'Rejected', color: 'red' },
  partially_processed: { text: 'Part ordered', color: 'geekblue' },
  awaiting_dealer: { text: 'Waiting for dealer', color: 'orange' },
  awaiting_stock: { text: 'Waiting for stock', color: 'purple' },
  quotation_linked: { text: 'Quotation linked', color: 'cyan' },
  cancelled: { text: 'Cancelled', color: 'default' },
};
const statusTag = (s) => { const v = REQUEST_STATUS[s] || { text: String(s || '').replace(/_/g, ' '), color: 'default' }; return <Tag color={v.color}>{v.text}</Tag>; };

// ── Sales order, viewed in place ──────────────────────────────────────────────────────
// SalesOrderView draws its own full-screen overlay. readOnlyBranch hides the office
// actions (confirm, cancel, invoice, pick list) and its link to the inventory pages, so
// nothing here can take the executive out of /field.
export function OrderViewDrawer({ orderId, onClose }) {
  if (!orderId) return null;
  return <SalesOrderView orderId={orderId} readOnlyBranch onClose={onClose} />;
}

// ── New dealer order request ──────────────────────────────────────────────────────────
export function NewOrderRequestDrawer({ open, presetDealer = null, onClose, onCreated }) {
  const [dealers, setDealers] = useState([]);
  const [dealerSearch, setDealerSearch] = useState('');
  const [dealer, setDealer] = useState(null); // { _id, businessName }
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [lines, setLines] = useState([]); // [{ product, name, code, unit, stock, quantity }]
  const [remarks, setRemarks] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = useRef(newRef());

  useEffect(() => {
    if (!open) return;
    key.current = newRef(); // one key per form: a retried submit cannot create a duplicate
    setLines([]); setRemarks(''); setDeliveryAddress(''); setDeliveryDate(null); setError(''); setProductSearch('');
    setDealer(presetDealer ? { _id: presetDealer.id || presetDealer._id, businessName: presetDealer.name || presetDealer.businessName } : null);
  }, [open, presetDealer]);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => fieldService.orderRequestDealers(dealerSearch).then((r) => setDealers(r?.data || [])).catch(() => setDealers([])), 250);
    return () => clearTimeout(t);
  }, [open, dealerSearch]);

  useEffect(() => {
    if (!open || !dealer?._id) { setProducts([]); return undefined; }
    const t = setTimeout(() => fieldService.orderRequestProducts(dealer._id, productSearch).then((r) => setProducts(r?.data || [])).catch(() => setProducts([])), 250);
    return () => clearTimeout(t);
  }, [open, dealer?._id, productSearch]);

  const dealerList = dealer && !dealers.some((d) => d._id === dealer._id) ? [dealer, ...dealers] : dealers;
  const addProduct = (id) => {
    const p = products.find((x) => x._id === id);
    if (!p || lines.some((l) => l.product === id)) return;
    setLines((cur) => [...cur, { product: p._id, name: p.itemName, code: p.productCode, unit: p.unit || 'Box', stock: p.stockAvailable || 0, size: p.tileSize, itemType: p.itemType || '', sqftPerBox: Number(p.sqftPerBox) || 0, piecesPerBox: Number(p.piecesPerBox) || 0, quantity: 1 }]);
    setProductSearch('');
  };
  // Boxes changed by hand: the customer's sq.ft no longer matches, so it is cleared.
  const setQty = (id, quantity) => setLines((cur) => cur.map((l) => (l.product === id ? { ...l, quantity, customerSqft: null } : l)));
  const ready = dealer?._id && lines.length > 0 && lines.every((l) => Number(l.quantity) > 0);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fieldService.createOrderRequest({
        dealer: dealer._id,
        items: lines.map((l) => ({ product: l.product, quantity: Number(l.quantity) })),
        remarks: remarks.trim(),
        deliveryAddress: deliveryAddress.trim(),
        ...(deliveryDate ? { expectedDeliveryDate: deliveryDate.toISOString() } : {}),
      }, key.current);
      message.success(res.message || 'Order request submitted.');
      onCreated?.(res.data);
    } catch (e) {
      setError(e.message || 'Could not submit the request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onClose={onClose} placement="bottom" height="94%" title="New dealer order request" destroyOnHidden
      extra={<Button type="primary" loading={busy} disabled={!ready} onClick={submit}>Submit</Button>}>
      <div className="space-y-3">
        <div>
          <div className="mb-1 text-xs text-gray-500">Dealer (assigned to you)</div>
          <Select showSearch size="large" className="w-full" placeholder="Search your dealers" filterOption={false}
            onSearch={setDealerSearch} value={dealer?._id}
            onChange={(id) => { setDealer(dealerList.find((d) => d._id === id) || null); setLines([]); }}
            options={dealerList.map((d) => ({ value: d._id, label: `${d.businessName}${d.city ? ` · ${d.city}` : ''}${d.dealerType?.name ? ` · ${d.dealerType.name}` : ''}` }))}
            notFoundContent="No active dealer assigned to you matches" />
        </div>

        <div>
          <div className="mb-1 text-xs text-gray-500">Add products</div>
          <Select showSearch size="large" className="w-full" placeholder={dealer ? 'Search product name, code or barcode' : 'Choose a dealer first'} disabled={!dealer}
            filterOption={false} onSearch={setProductSearch} value={null} onChange={addProduct}
            options={products.map((p) => ({
              value: p._id,
              disabled: lines.some((l) => l.product === p._id),
              label: (
                <div className="leading-tight">
                  <div className="truncate">{p.itemName}{p.productCode ? <span className="text-gray-400"> · {p.productCode}</span> : null}</div>
                  <div className="text-[11px] text-gray-400">{[p.tileSize, p.finish].filter(Boolean).join(' · ')} · Stock {p.stockAvailable || 0} {p.unit || 'Box'}</div>
                </div>
              ),
            }))}
            notFoundContent="No product matches" />
        </div>

        {lines.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No products added" /> : (
          <div className="space-y-2">
            {lines.map((l) => (
              <div key={l.product} className="rounded-lg border border-gray-200 p-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="truncate font-medium">{l.name}</div>
                    <div className="text-[11px] text-gray-500">{[l.code, l.size].filter(Boolean).join(' · ')} · In stock {l.stock} {l.unit}</div>
                  </div>
                  <Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove" onClick={() => setLines((cur) => cur.filter((x) => x.product !== l.product))} />
                </div>
                <InputNumber className="!mt-1 w-full" min={0.001} value={l.quantity} onChange={(v) => setQty(l.product, v)} addonAfter={l.unit} inputMode="decimal" />
                {/* Sq.ft for tiles only; sanitaryware etc. keep the plain pc / box quantity. */}
                {/box/i.test(l.unit || '') && (l.itemType ? l.itemType === 'TILES' : Number(l.sqftPerBox) > 0) && (Number(l.sqftPerBox) > 0
                  ? <SqftBox sqftPerBox={l.sqftPerBox} value={l.customerSqft} onSqft={(customerSqft, boxes) => setLines((cur) => cur.map((x) => (x.product === l.product ? { ...x, customerSqft, ...(boxes ? { quantity: boxes } : {}) } : x)))} />
                  : <div className="mt-1 text-[11px] text-gray-400">Sq.ft: coverage not set in Product Master</div>)}
                {/* What the boxes actually are: total area and total pieces (tiles only). */}
                {/box/i.test(l.unit || '') && (l.itemType ? l.itemType === 'TILES' : Number(l.sqftPerBox) > 0) && Number(l.quantity) > 0 && (
                  <div className="mt-1 flex flex-wrap gap-x-3 rounded border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-semibold tabular-nums text-gray-700">
                    <span className="text-[10px] font-semibold uppercase text-gray-400">Total</span>
                    <span>{Number(l.quantity)} box</span>
                    {Number(l.piecesPerBox) > 0 && <span>{Math.round(Number(l.quantity) * Number(l.piecesPerBox) * 100) / 100} pc</span>}
                    {Number(l.sqftPerBox) > 0 && <span>{Math.round(Number(l.quantity) * Number(l.sqftPerBox) * 100) / 100} sq.ft</span>}
                  </div>
                )}
                {Number(l.quantity) > Number(l.stock) && <div className="mt-1 text-[11px] text-orange-600">More than current stock. The short part will go to the dealer with an expected date.</div>}
              </div>
            ))}
          </div>
        )}

        <Input.TextArea rows={2} placeholder="Remarks for the office (optional)" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={2000} />
        <Input.TextArea rows={2} placeholder="Delivery address (optional)" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} maxLength={500} />
        <DatePicker className="w-full" placeholder="Preferred delivery date (optional)" value={deliveryDate} onChange={setDeliveryDate} format="DD MMM YYYY" inputReadOnly disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))} />
        {error && <Alert type="error" showIcon message={error} />}
        <Button type="primary" size="large" block icon={<ShoppingCartOutlined />} loading={busy} disabled={!ready} onClick={submit}>Submit request</Button>
        <p className="text-center text-[11px] text-gray-400">The office approves the request; you can then reserve stock and create the order here.</p>
      </div>
    </Drawer>
  );
}

// ── One request: details, stock plan, process into a sales order ─────────────────────
export function OrderRequestDrawer({ requestId, onClose, onChanged, onOpenOrder }) {
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState(null); // { planHash, lines, totals, willSplit, canHold }
  const [answers, setAnswers] = useState({}); // productId -> { expectedDate, noEta, staffRemark }
  const [planning, setPlanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!requestId) return;
    setLoading(true);
    try {
      const r = await fieldService.myOrderRequest(requestId);
      setRequest(r.data);
    } catch (e) {
      setError(e.message);
    } finally { setLoading(false); }
  }, [requestId]);

  useEffect(() => { setRequest(null); setPlan(null); setAnswers({}); setError(''); if (requestId) load(); }, [requestId, load]);

  const checkStock = async () => {
    setPlanning(true);
    setError('');
    try {
      const r = await fieldService.orderRequestStockPlan(requestId);
      setPlan(r.data.plan);
      message.info(r.message);
    } catch (e) {
      setError(e.message);
    } finally { setPlanning(false); }
  };

  const shortLines = (plan?.lines || []).filter((l) => Number(l.shortfallQty) > 0);
  const answerFor = (id) => answers[String(id)] || {};
  const setAnswer = (id, patch) => setAnswers((cur) => ({ ...cur, [String(id)]: { ...answerFor(id), ...patch } }));
  const answered = shortLines.every((l) => { const a = answerFor(l.product); return a.noEta || a.expectedDate; });

  const confirmProcess = () => Modal.confirm({
    title: 'Reserve stock and create the order?',
    content: shortLines.length
      ? `Available stock becomes a sales order now. ${shortLines.length} short line(s) go to the dealer with your expected dates.`
      : 'All requested stock is available and will be reserved in one sales order.',
    okText: 'Create order',
    onOk: async () => {
      setProcessing(true);
      setError('');
      try {
        const r = await fieldService.processOrderRequest(requestId, {
          planHash: plan.planHash,
          shortfall: shortLines.map((l) => {
            const a = answerFor(l.product);
            return { product: l.product, noEta: a.noEta === true, ...(a.noEta ? {} : { expectedDate: a.expectedDate?.toISOString() }), staffRemark: a.staffRemark || '' };
          }),
        });
        message.success(r.message);
        setPlan(null);
        await load();
        onChanged?.();
        if (r.data?.salesOrder?._id) onOpenOrder?.(r.data.salesOrder._id);
      } catch (e) {
        // Stock moved since the plan was read: show the fresh plan to confirm again.
        if (e.code === 'SPLIT_PLAN_CHANGED') { message.warning(e.message); await checkStock(); return; }
        setError(e.message);
      } finally { setProcessing(false); }
    },
  });

  const linkedOrders = [
    ...(request?.outcomes || []).map((o) => o.salesOrder).filter((o) => o && o._id),
    ...(request?.sourceSalesOrder?._id ? [request.sourceSalesOrder] : []),
  ].filter((o, i, all) => all.findIndex((x) => x._id === o._id) === i);

  return (
    <Drawer open={Boolean(requestId)} onClose={onClose} placement="bottom" height="94%" destroyOnHidden
      title={request ? <span>{request.requestNumber} {statusTag(request.status)}</span> : 'Order request'}
      extra={<Button icon={<ReloadOutlined />} onClick={load} aria-label="Refresh" />}>
      {loading && !request ? <Skeleton active /> : request && (
        <div className="space-y-3">
          <div className="rounded-lg bg-gray-50 p-2 text-sm">
            <div className="font-medium">{request.dealer?.businessName || request.dealerSnapshot?.businessName}</div>
            <div className="text-xs text-gray-500">Submitted {dateTime(request.submittedAt || request.createdAt)}{request.expectedDeliveryDate ? ` · Delivery by ${dayjs(request.expectedDeliveryDate).format('DD MMM')}` : ''}</div>
            {request.remarks && <div className="mt-1 text-xs text-gray-600">{request.remarks}</div>}
            {request.rejectionReason && <Alert className="!mt-2" type="error" showIcon message={`Rejected: ${request.rejectionReason}`} />}
          </div>

          <div>
            <div className="mb-1 text-xs text-gray-500">Items ({(request.items || []).length})</div>
            {(request.items || []).map((it) => (
              <div key={String(it.product?._id || it.product)} className="flex justify-between border-b border-gray-100 py-1.5 text-sm last:border-0">
                <span className="min-w-0 flex-1 truncate">{it.productName}<span className="text-[11px] text-gray-400"> {it.productCode}</span></span>
                <b className="ml-2">{it.quantity} {it.unit}</b>
              </div>
            ))}
          </div>

          {linkedOrders.length > 0 && (
            <div>
              <div className="mb-1 text-xs text-gray-500">Sales orders</div>
              <Space wrap>
                {linkedOrders.map((o) => <Button key={o._id} size="small" onClick={() => onOpenOrder?.(o._id)}>{o.orderNumber} · {money(o.grandTotal)}</Button>)}
              </Space>
            </div>
          )}

          {request.status === 'submitted' && <Alert type="info" showIcon message="Waiting for the office to approve this request." />}

          {request.status === 'approved' && !plan && (
            <Button type="primary" size="large" block loading={planning} onClick={checkStock}>Check stock and prepare order</Button>
          )}

          {plan && (
            <div className="rounded-lg border border-blue-200 p-2">
              <div className="mb-2 text-sm font-medium">Stock plan</div>
              {(plan.lines || []).map((l) => (
                <div key={String(l.product)} className="border-b border-gray-100 py-1.5 text-sm last:border-0">
                  <div className="flex justify-between"><span className="truncate">{l.productName}</span><span className="text-xs text-gray-500">asked {l.requestedQty}</span></div>
                  <div className="flex gap-2 text-xs">
                    <Tag color="green">Reserve {l.availableQty}</Tag>
                    {Number(l.shortfallQty) > 0 && <Tag color="orange">Short {l.shortfallQty}</Tag>}
                  </div>
                  {Number(l.shortfallQty) > 0 && (
                    <div className="mt-1 space-y-1 rounded bg-orange-50 p-2">
                      <div className="flex items-center gap-2 text-xs"><Switch size="small" checked={answerFor(l.product).noEta === true} onChange={(v) => setAnswer(l.product, { noEta: v })} /> Not available (no date)</div>
                      {!answerFor(l.product).noEta && (
                        <DatePicker className="w-full" size="small" placeholder="Expected availability date" format="DD MMM YYYY" inputReadOnly
                          value={answerFor(l.product).expectedDate || null} onChange={(d) => setAnswer(l.product, { expectedDate: d })}
                          disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))} />
                      )}
                      <Input size="small" placeholder="Note to the dealer (optional)" maxLength={500} value={answerFor(l.product).staffRemark} onChange={(e) => setAnswer(l.product, { staffRemark: e.target.value })} />
                    </div>
                  )}
                </div>
              ))}
              <Button type="primary" size="large" block className="!mt-2" loading={processing} disabled={!answered || (!plan.canHold && !shortLines.length)} onClick={confirmProcess}>
                {plan.canHold ? 'Reserve stock and create order' : 'Send short lines to the dealer'}
              </Button>
              {!answered && <div className="mt-1 text-center text-[11px] text-orange-600">Give a date or mark “not available” for every short line.</div>}
            </div>
          )}
          {error && <Alert type="error" showIcon message={error} />}
        </div>
      )}
    </Drawer>
  );
}

// ── Quotation actions for the field app's quotation viewer ────────────────────────────
// Same rules as Quotation Manager, but the new order opens in the field app.
export function useFieldQuotationActions({ reload, closeViewer, openOrder }) {
  const [convertingId, setConvertingId] = useState(null);

  const onStatusChange = async (id, status) => {
    try {
      const r = await salesService.updateQuotationStatus(id, { status });
      message.success(r.message || `Quotation marked ${status}.`);
      closeViewer?.();
      reload?.();
    } catch { /* the API layer already showed the reason */ }
  };

  const onConvert = (record, mode = 'full') => {
    const readiness = record?.stockReadiness;
    if (!['approved', 'accepted'].includes(record?.status) || record.conversionState === 'full') {
      Modal.warning({ title: 'Cannot convert yet', content: 'Only approved or accepted quotations with remaining quantity can become an order.' });
      return;
    }
    if (!readiness || (mode === 'full' ? !readiness.allStockAvailable : !readiness.anyStockAvailable)) {
      Modal.warning({ title: 'Stock not available', content: mode === 'full' ? 'Not all lines are in stock. Use “Convert Available Stock” instead.' : 'No stock is available for this quotation right now.' });
      return;
    }
    const partial = (readiness.items || []).some((i) => i.status === 'partial' && Number(i.allocatedQty) > 0);
    Modal.confirm({
      title: mode === 'full' ? `Convert ${record.quotationNumber} to a sales order?` : `Convert the available stock of ${record.quotationNumber}?`,
      content: mode === 'full'
        ? 'Every remaining line is reserved in one sales order.'
        : `A sales order is created for the ${readiness.totalAllocatedQty} units in stock now. The rest stays on the quotation.${partial ? ' Partly available lines are included.' : ''}`,
      okText: 'Create order',
      onOk: async () => {
        setConvertingId(record._id);
        try {
          const r = await salesService.convertQuotation(record._id, { mode, includePartialLines: mode === 'available' && partial });
          const order = r.data?.salesOrder;
          message.success(r.idempotent ? `Sales order ${order?.orderNumber} was already created.` : `Sales order ${order?.orderNumber} created and stock reserved.`);
          closeViewer?.();
          reload?.();
          if (order?._id) openOrder?.(order._id);
        } catch { /* shown by the API layer */ } finally { setConvertingId(null); }
      },
    });
  };

  return { onConvert, onStatusChange, convertingId };
}
