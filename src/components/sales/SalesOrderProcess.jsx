import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Popconfirm, Steps, Tag, Tooltip, message } from 'antd';
import { PrinterOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import salesService from '../../services/salesService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { buildInvoicePrintHtml } from '../../utils/invoicePrint.js';

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const label = (value) => (value ? String(value).replace(/_/g, ' ') : '');
const PR_COLORS = { draft: 'default', submitted: 'processing', approved: 'blue', rejected: 'red', po_created: 'green' };
const PO_COLORS = { draft: 'default', submitted: 'processing', pending_approval: 'orange', approved: 'blue', sent: 'cyan', partial_received: 'gold', received: 'green', cancelled: 'red', rejected: 'red' };
const DISPATCHED = ['partial_dispatch', 'partially_closed', 'dispatched', 'delivered'];

/**
 * The order's journey on one line, as a tiles business runs it:
 * Quotation -> Sales Order confirmed -> Stock reserved (short items go to purchase:
 * requisition -> supplier quotation -> PO -> GRN) -> Pick list -> Dispatch -> Tax Invoice -> Payment.
 * Each step shows its documents and the next action.
 */
export default function SalesOrderProcess({ order, branchId, readOnlyBranch, refreshKey, onChanged }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [process, setProcess] = useState(null);
  const [raising, setRaising] = useState(false);
  const [reserving, setReserving] = useState(false);

  const load = useCallback(() => {
    if (!order?._id) return;
    salesService.getOrderProcess(order._id, branchId ? { branch: branchId } : undefined)
      .then((res) => setProcess(res?.data || null))
      .catch(() => setProcess(null));
  }, [order?._id, branchId]);
  useEffect(() => { load(); }, [load, refreshKey, order?.status, order?.reservationStatus]);

  const raiseRequisition = async () => {
    setRaising(true);
    try {
      const res = await salesService.raiseShortageRequisition(order._id);
      message.success(res?.message || 'Purchase requisition created');
      load();
      onChanged?.();
    } catch (error) {
      message.error(error?.response?.data?.message || error.message || 'Could not create the requisition.');
    } finally {
      setRaising(false);
    }
  };

  const reserveStock = async () => {
    setReserving(true);
    try {
      const res = await salesService.reserveOrderStock(order._id);
      message.success(res?.message || 'Stock reserved');
      load();
      onChanged?.();
    } catch (error) {
      message.error(error?.response?.data?.message || error.message || 'Could not reserve stock.');
    } finally {
      setReserving(false);
    }
  };

  const printInvoice = async () => {
    try {
      const res = await salesService.getInvoice(process.invoice._id);
      const win = window.open('', '_blank');
      if (!win) { message.error('Allow pop-ups to print the invoice.'); return; }
      win.document.write(buildInvoicePrintHtml(res.data));
      win.document.close();
      setTimeout(() => { win.focus(); win.print(); }, 600);
    } catch (error) {
      message.error(error.message || 'Could not open the invoice.');
    }
  };

  if (!order) return null;
  const cancelled = ['cancelled', 'expired'].includes(order.status);
  const shortage = (process?.shortage || []).filter((line) => line.shortage > 0);
  const toRequest = shortage.filter((line) => line.toRequest > 0);
  const requisitions = process?.requisitions || [];
  const pickLists = process?.pickLists || [];
  const trips = process?.dispatchTrips || [];
  const invoice = process?.invoice || null;

  // Step states.
  const quotationDone = Boolean(order.sourceQuotation);
  const confirmed = !['draft', 'cancelled', 'expired'].includes(order.status);
  const stockReady = confirmed && !shortage.length && ['reserved', 'consumed'].includes(order.reservationStatus);
  const purchaseWaiting = shortage.length > 0;
  const picked = pickLists.length > 0;
  const dispatched = DISPATCHED.includes(order.status);
  const delivered = order.status === 'delivered';
  const invoiced = Boolean(invoice);
  const paid = invoice ? invoice.paymentStatus === 'paid' || Number(invoice.balanceAmount || 0) <= 0.01 : order.paymentStatus === 'paid';

  const steps = [
    {
      title: 'Quotation',
      status: quotationDone ? 'finish' : 'wait',
      description: order.sourceQuotation?.quotationNumber
        ? <span>{order.sourceQuotation.quotationNumber}<br /><span className="text-[11px] text-slate-400">accepted</span></span>
        : 'Direct order',
    },
    {
      title: 'Sales Order',
      status: cancelled ? 'error' : confirmed ? 'finish' : 'process',
      description: cancelled ? label(order.status) : confirmed ? `${label(order.status)}${Number(order.advanceAmount) > 0 ? ` · advance ${money(order.advanceAmount)}` : ''}` : 'Confirm the order',
    },
    {
      title: 'Stock / Purchase',
      status: !confirmed ? 'wait' : stockReady ? 'finish' : purchaseWaiting ? 'process' : 'process',
      description: !confirmed ? 'After confirmation'
        : stockReady ? 'Stock reserved'
          : purchaseWaiting ? `${shortage.length} item${shortage.length === 1 ? '' : 's'} short`
            : label(order.reservationStatus) || 'Reserving',
    },
    {
      title: 'Pick List',
      status: picked ? 'finish' : stockReady ? 'process' : 'wait',
      description: picked ? pickLists.map((p) => p.pickListNumber).join(', ') : 'Pick from warehouse',
    },
    {
      title: 'Dispatch',
      status: delivered ? 'finish' : dispatched ? 'process' : picked ? 'process' : 'wait',
      description: delivered ? 'Delivered' : dispatched ? (label(order.status) || 'Dispatched') : trips.length ? trips.map((t) => t.tripNumber).join(', ') : 'Load & send',
    },
    {
      title: 'Tax Invoice',
      status: invoiced ? 'finish' : dispatched ? 'process' : 'wait',
      description: invoiced ? invoice.invoiceNumber : dispatched ? 'Generate invoice' : 'After dispatch',
    },
    {
      title: 'Payment',
      status: paid ? 'finish' : invoiced || Number(order.advanceAmount) > 0 ? 'process' : 'wait',
      description: invoice
        ? paid ? 'Paid' : `Balance ${money(invoice.balanceAmount)}`
        : Number(order.balanceAmount) > 0 ? `Balance ${money(order.balanceAmount)}` : label(order.paymentStatus),
    },
  ];
  const current = Math.max(0, steps.findIndex((s) => s.status !== 'finish'));

  return (
    <Card size="small" title={<span className="font-semibold text-slate-700">Order process</span>} className="shadow-2xs border-slate-200">
      <Steps size="small" current={current === -1 ? steps.length - 1 : current} items={steps} responsive />

      {/* Purchase for the short quantity */}
      {confirmed && !cancelled && (shortage.length > 0 || requisitions.length > 0) && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-amber-800">
              <ShoppingCartOutlined className="mr-1" />
              {shortage.length ? 'Not in stock: purchase needed' : 'Purchase for this order'}
            </div>
            {toRequest.length > 0 && !readOnlyBranch && process?.canRaiseRequisition && (
              hasPermission('po.management') ? (
                <Popconfirm
                  title="Create a purchase requisition?"
                  description={`${toRequest.length} item${toRequest.length === 1 ? '' : 's'} will be requested. It then goes for approval, supplier quotation and PO.`}
                  okText="Create" onConfirm={raiseRequisition}
                >
                  <Button type="primary" size="small" loading={raising}>Raise purchase requisition</Button>
                </Popconfirm>
              ) : (
                <Tooltip title="Needs the Purchase (PO management) permission"><Button size="small" disabled>Raise purchase requisition</Button></Tooltip>
              )
            )}
          </div>
          {shortage.length > 0 && (
            <table className="w-full text-xs">
              <thead><tr className="text-left text-slate-500"><th className="py-1">Product</th><th className="py-1 text-right">Short</th><th className="py-1 text-right">Requested</th><th className="py-1 text-right">Still to request</th></tr></thead>
              <tbody>
                {shortage.map((line) => (
                  <tr key={line.product} className="border-t border-amber-100">
                    <td className="py-1">{line.productName} <span className="text-slate-400">{line.productCode}</span></td>
                    <td className="py-1 text-right font-semibold">{line.shortage} {line.unit}</td>
                    <td className="py-1 text-right">{line.requested || 0}</td>
                    <td className={`py-1 text-right ${line.toRequest > 0 ? 'font-semibold text-red-600' : 'text-emerald-700'}`}>{line.toRequest > 0 ? line.toRequest : '✓'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {requisitions.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              {requisitions.map((pr) => (
                <span key={pr._id} className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1">
                  <b>{pr.prNumber}</b><Tag color={PR_COLORS[pr.status]} className="!m-0">{label(pr.status)}</Tag>
                  {pr.linkedPO && <>→ <b>{pr.linkedPO.poNumber}</b><Tag color={PO_COLORS[pr.linkedPO.status]} className="!m-0">{label(pr.linkedPO.status)}</Tag></>}
                </span>
              ))}
              <Button size="small" type="link" onClick={() => navigate('/sales-purchase/purchase-requisition')}>Open Purchase</Button>
            </div>
          )}
          {Number(process?.reservableQty) > 0 && !readOnlyBranch && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">
              <span><b>{process.reservableQty}</b> of the short quantity is now in the warehouse.</span>
              <Button type="primary" size="small" loading={reserving} onClick={reserveStock}
                style={{ background: '#059669', borderColor: '#059669' }}>
                Reserve arrived stock
              </Button>
            </div>
          )}
          <div className="mt-1 text-[11px] text-slate-500">
            {hasPermission('po.management')
              ? 'When the goods arrive (GRN), click "Reserve arrived stock", then generate the pick list.'
              : 'The purchase team raises the requisition for the short items. When the goods arrive (GRN), reserve the stock here.'}
          </div>
        </div>
      )}

      {invoice && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <Tag color="green" className="!m-0">Invoice {invoice.invoiceNumber}</Tag>
          <span>Total {money(invoice.grandTotal)} · Paid {money(invoice.paidAmount)} · Balance <b>{money(invoice.balanceAmount)}</b></span>
          <Button size="small" icon={<PrinterOutlined />} onClick={printInvoice}>Print Tax Invoice</Button>
          {!paid && hasPermission('payment') && (
            <Button size="small" onClick={() => navigate('/sales-purchase/dealer-payments')}>Record payment</Button>
          )}
        </div>
      )}
      {!invoice && dispatched && !cancelled && (
        <Alert className="mt-3" type="info" showIcon message="Dispatched: generate the GST Tax Invoice from the button at the top." />
      )}
    </Card>
  );
}
