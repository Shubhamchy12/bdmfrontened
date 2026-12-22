import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Button, Empty, Input, InputNumber, Modal, Radio, Select, Space, Table, Tag, Tooltip, message } from 'antd';
import { PrinterOutlined, DownloadOutlined, ExperimentOutlined, ReloadOutlined, SearchOutlined, FileTextOutlined } from '@ant-design/icons';
import api from '../../config/api.js';
import stickerService from '../../services/stickerService.js';
import {
  STICKER_SIZES, STICKER_SIZE_KEYS, MAX_COPIES, DEMO_PRODUCT, buildLayout, layoutToZpl, productToStickerData, formatPrice,
} from '../../utils/stickerZpl.js';
import { sendZpl, NOT_RUNNING_MESSAGE } from '../../utils/zebraBrowserPrint.js';
import StickerPreview from './StickerPreview.jsx';

const sizeOptions = STICKER_SIZE_KEYS.map((key) => ({ value: key, label: STICKER_SIZES[key].label }));
const attr = (p, key, fallback) => p?.itemAttributes?.[key] ?? fallback ?? '';
const MAX_BROWSER_STICKERS = 1000;

/**
 * Tab 1. Search products, tick one or many, preview the sticker, print it.
 * Real products: ZPL comes from POST /sticker/zpl (server reads the product). The demo sticker
 * and the on-screen preview use the same builder in the browser.
 */
export default function PrintStickerTab({ settings, printer, printerState, onRefreshPrinter, canPrint, canEditPrice, incoming }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20, total: 0 });
  const [selected, setSelected] = useState({}); // id -> product
  const [copies, setCopies] = useState({}); // id -> copies
  const [focusId, setFocusId] = useState(null);
  const [size, setSize] = useState(settings.defaultSize);
  const [defaultCopies, setDefaultCopies] = useState(1);
  const [showPrice, setShowPrice] = useState(settings.showPriceDefault);
  const [busy, setBusy] = useState('');
  const [lastResult, setLastResult] = useState(null);
  const [browserJob, setBrowserJob] = useState(null);
  const [priceDraft, setPriceDraft] = useState(null); // price being typed for the previewed product
  const [savingPrice, setSavingPrice] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => { setSize(settings.defaultSize); setShowPrice(settings.showPriceDefault); }, [settings.defaultSize, settings.showPriceDefault]);

  const load = useCallback(async (page = 1, text = search) => {
    const id = ++requestRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get('/products', { params: { search: text.trim() || undefined, page, limit: pagination.pageSize, status: 'active' } });
      if (id !== requestRef.current) return;
      setRows(res.data || []);
      setPagination((p) => ({ ...p, current: page, total: res.pagination?.totalItems || 0 }));
    } catch (error) {
      if (id === requestRef.current) setLoadError(error.message || 'Could not load products.');
    } finally {
      if (id === requestRef.current) setLoading(false);
    }
  }, [search, pagination.pageSize]);

  useEffect(() => { const t = setTimeout(() => load(1, search), 300); return () => clearTimeout(t); }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Products handed over from the import tab or from the Product page.
  useEffect(() => {
    if (!incoming?.products?.length) return;
    const next = {};
    for (const p of incoming.products) next[p._id] = p;
    setSelected(next);
    setFocusId(incoming.products[0]._id);
  }, [incoming]);

  const selectedList = useMemo(() => Object.values(selected), [selected]);
  const focused = (focusId && (selected[focusId] || rows.find((r) => r._id === focusId))) || selectedList[0] || null;
  const hasPrice = (p) => Number(p?.retailRate) > 0;
  // While a price is being typed, the preview already shows it.
  const previewProduct = useMemo(() => {
    if (!focused) return DEMO_PRODUCT;
    const draft = Number(priceDraft) > 0 ? { ...focused, retailRate: Number(priceDraft) } : focused;
    return productToStickerData(draft);
  }, [focused, priceDraft]);
  useEffect(() => { setPriceDraft(null); }, [focused?._id]);

  // Saves the retail rate through the existing product API and updates the rows on screen.
  const savePrice = async () => {
    const value = Number(priceDraft);
    if (!focused || !(value > 0)) return message.info('Enter a price above 0.');
    setSavingPrice(true);
    try {
      await api.put(`/products/${focused._id}`, { retailRate: value });
      const apply = (p) => (p._id === focused._id ? { ...p, retailRate: value } : p);
      setRows((list) => list.map(apply));
      setSelected((s) => (s[focused._id] ? { ...s, [focused._id]: apply(s[focused._id]) } : s));
      setPriceDraft(null);
      message.success(`Price ₹${formatPrice(value)} saved for ${focused.productCode}.`);
    } catch (error) {
      message.error(error.message || 'The price could not be saved.');
    } finally { setSavingPrice(false); }
  };
  const layout = useMemo(() => {
    try { return buildLayout({ size, dpi: settings.dpi, product: previewProduct, showPrice, qrBaseUrl: settings.qrBaseUrl }); }
    catch { return null; }
  }, [size, settings.dpi, settings.qrBaseUrl, showPrice, previewProduct]);

  const copiesFor = (id) => copies[id] ?? defaultCopies;
  const totalStickers = selectedList.reduce((sum, p) => sum + copiesFor(p._id), 0);

  // ── guards ────────────────────────────────────────────────────────────────────────────
  const confirmMissingPrices = (list) => new Promise((resolve) => {
    const missing = showPrice ? list.filter((p) => !(Number(p.retailRate) > 0)) : [];
    if (!missing.length) return resolve(true);
    Modal.confirm({
      title: 'Is product ka price nahi hai.',
      content: (
        <div>
          <p className="mb-2">These products have no price (retail rate), so their sticker will print without the price line:</p>
          <p className="font-mono text-xs">{missing.slice(0, 15).map((p) => p.productCode).join(', ')}{missing.length > 15 ? ` and ${missing.length - 15} more` : ''}</p>
        </div>
      ),
      okText: 'Print anyway', cancelText: 'Cancel',
      onOk: () => resolve(true), onCancel: () => resolve(false),
    });
  });

  const fetchZpl = async (list) => {
    const res = await stickerService.getZpl({
      productIds: list.map((p) => p._id), size, showPrice, copies: defaultCopies,
      copiesByProduct: Object.fromEntries(list.map((p) => [p._id, copiesFor(p._id)])),
    });
    return res.data;
  };

  const log = async (entries) => {
    try { await stickerService.logPrint(entries); }
    catch { message.warning('The stickers were handled, but the print log could not be saved.'); }
  };

  // ── print to Zebra ────────────────────────────────────────────────────────────────────
  const printToZebra = async () => {
    if (!selectedList.length) return message.info('Tick at least one product first.');
    if (!(await confirmMissingPrices(selectedList))) return;
    setBusy('print');
    setLastResult(null);
    try {
      const data = await fetchZpl(selectedList);
      const results = [];
      let target = null;
      let stopped = null;
      try { target = printer || await onRefreshPrinter(); } catch (error) { stopped = error.message; }
      for (const label of data.labels) {
        if (stopped) { results.push({ ...label, ok: false, error: stopped }); continue; }
        try { await sendZpl(target, label.zpl); results.push({ ...label, ok: true }); }
        catch (error) { stopped = error.message; results.push({ ...label, ok: false, error: error.message }); }
      }
      await log(results.map((r) => ({
        productId: r.productId, productCode: r.productCode, size, copies: r.copies, showPrice, method: 'zebra',
        status: r.ok ? 'success' : 'failed', errorMessage: r.error || '',
      })));
      setLastResult({ kind: 'zebra', results, notFound: data.notFound || [] });
      const ok = results.filter((r) => r.ok).length;
      if (ok === results.length) message.success(`${results.reduce((s, r) => s + r.copies, 0)} sticker(s) sent to the printer.`);
    } catch (error) {
      setLastResult({ kind: 'error', message: error.message });
    } finally { setBusy(''); }
  };

  const testPrint = async () => {
    setBusy('test');
    setLastResult(null);
    const zpl = layoutToZpl(buildLayout({ size, dpi: settings.dpi, product: DEMO_PRODUCT, showPrice, qrBaseUrl: settings.qrBaseUrl }), {
      copies: 1, darkness: settings.darkness, speed: settings.speed,
    });
    try {
      await sendZpl(printer || await onRefreshPrinter(), zpl);
      message.success('Test sticker sent. Scan its QR code with a phone to check it.');
      setLastResult({ kind: 'test', ok: true });
      await log([{ productCode: DEMO_PRODUCT.productCode, size, copies: 1, showPrice, method: 'zebra', status: 'success' }]);
    } catch (error) {
      setLastResult({ kind: 'test', ok: false, message: error.message });
      await log([{ productCode: DEMO_PRODUCT.productCode, size, copies: 1, showPrice, method: 'zebra', status: 'failed', errorMessage: error.message }]);
    } finally { setBusy(''); }
  };

  const downloadZpl = async () => {
    if (!selectedList.length) return message.info('Tick at least one product first.');
    if (!(await confirmMissingPrices(selectedList))) return;
    setBusy('download');
    try {
      const data = await fetchZpl(selectedList);
      const blob = new Blob([data.labels.map((l) => l.zpl).join('\n')], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stickers-${STICKER_SIZES[size].shopName}-${new Date().toISOString().slice(0, 10)}.zpl`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      await log(data.labels.map((l) => ({ productId: l.productId, productCode: l.productCode, size, copies: l.copies, showPrice, method: 'zpl_download', status: 'success' })));
      message.success(`ZPL for ${data.labels.length} product(s) downloaded.`);
    } catch (error) {
      message.error(error.message);
    } finally { setBusy(''); }
  };

  // Backup: normal print dialog with @page set to the label size.
  const browserPrint = async () => {
    if (!selectedList.length) return message.info('Tick at least one product first.');
    if (totalStickers > MAX_BROWSER_STICKERS) return message.error(`Browser Print is limited to ${MAX_BROWSER_STICKERS} stickers at a time. Use Print Sticker for more.`);
    if (!(await confirmMissingPrices(selectedList))) return;
    const spec = STICKER_SIZES[size];
    const stickers = selectedList.flatMap((p) => {
      const l = buildLayout({ size, dpi: settings.dpi, product: productToStickerData(p), showPrice, qrBaseUrl: settings.qrBaseUrl });
      return Array.from({ length: copiesFor(p._id) }, (_, i) => ({ key: `${p._id}-${i}`, layout: l }));
    });
    setBrowserJob({ spec, stickers });
  };

  useEffect(() => {
    if (!browserJob) return undefined;
    const done = () => setBrowserJob(null);
    window.addEventListener('afterprint', done, { once: true });
    // Let React paint the print area (and antd draw the QR codes) before opening the dialog.
    const t = setTimeout(() => {
      window.print();
      log(selectedList.map((p) => ({ productId: p._id, productCode: p.productCode, size, copies: copiesFor(p._id), showPrice, method: 'browser', status: 'success' })));
    }, 400);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [browserJob]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── table ─────────────────────────────────────────────────────────────────────────────
  const columns = [
    { title: 'BDM Code', dataIndex: 'productCode', width: 120, render: (v) => <span className="font-mono font-semibold">{v || '-'}</span> },
    { title: 'Product Name', dataIndex: 'itemName', ellipsis: true },
    { title: 'Size', width: 95, render: (_, p) => attr(p, 'size', p.tileSize) || '-' },
    { title: 'Thickness', width: 85, render: (_, p) => attr(p, 'thickness', p.thickness) || '-' },
    { title: 'Pkg', width: 60, render: (_, p) => attr(p, 'pkg', p.piecesPerBox || '') || '-' },
    { title: 'Surface', width: 95, render: (_, p) => attr(p, 'surface', p.surface || p.finish) || '-' },
    { title: 'Uses', width: 110, ellipsis: true, render: (_, p) => attr(p, 'uses', p.applicationArea) || '-' },
    {
      title: 'Price', width: 80, align: 'right',
      render: (_, p) => (Number(p.retailRate) > 0 ? `₹${formatPrice(p.retailRate)}` : <Tag color="orange">No price</Tag>),
    },
    { title: 'Stock Qty', width: 80, align: 'right', render: (_, p) => Number(p.stockAvailable ?? 0).toLocaleString('en-IN') },
    {
      title: 'Copies', width: 90,
      render: (_, p) => (selected[p._id]
        ? <InputNumber size="small" min={1} max={MAX_COPIES} value={copiesFor(p._id)} onClick={(e) => e.stopPropagation()}
          onChange={(v) => setCopies((c) => ({ ...c, [p._id]: Math.min(MAX_COPIES, Math.max(1, Number(v) || 1)) }))} />
        : <span className="text-gray-300">-</span>),
    },
  ];

  const rowSelection = {
    selectedRowKeys: Object.keys(selected),
    preserveSelectedRowKeys: true,
    // Ticking a product shows it in the live preview straight away.
    onSelect: (record, isSelected) => {
      setSelected((s) => {
        const next = { ...s };
        if (isSelected) next[record._id] = record; else delete next[record._id];
        return next;
      });
      if (isSelected) setFocusId(record._id);
      else if (focusId === record._id) setFocusId(null);
    },
    onSelectAll: (isSelected, _rows, changeRows) => {
      setSelected((s) => {
        const next = { ...s };
        for (const r of changeRows) { if (isSelected) next[r._id] = r; else delete next[r._id]; }
        return next;
      });
      if (isSelected && changeRows[0]) setFocusId(changeRows[0]._id);
      else if (!isSelected && changeRows.some((r) => r._id === focusId)) setFocusId(null);
    },
  };

  const printerDot = (
    <Space size={6}>
      <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: printerState === 'connected' ? '#22c55e' : printerState === 'checking' ? '#facc15' : '#ef4444' }} />
      <span className="text-sm">
        {printerState === 'connected' ? <>Connected: <b>{printer?.name}</b></> : printerState === 'checking' ? 'Checking printer…' : printerState === 'no-printer' ? 'Browser Print running, no Zebra found' : 'Not Connected'}
      </span>
      <Tooltip title="Look for the printer again"><Button size="small" icon={<ReloadOutlined />} onClick={() => onRefreshPrinter().catch(() => {})} /></Tooltip>
    </Space>
  );

  const failed = lastResult?.kind === 'zebra' ? lastResult.results.filter((r) => !r.ok) : [];

  return (
    <div className="flex flex-col xl:flex-row gap-4">
      {/* left: search + table */}
      <div className="flex-1 min-w-0 bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex flex-wrap gap-3 items-center mb-3">
          <Input allowClear value={search} onChange={(e) => setSearch(e.target.value)} prefix={<SearchOutlined className="text-gray-400" />}
            placeholder="Search BDM code or product name" style={{ maxWidth: 360 }} />
          <span className="text-sm text-gray-500">{selectedList.length} selected · {totalStickers} sticker(s)</span>
          {selectedList.length > 0 && <Button size="small" onClick={() => { setSelected({}); setCopies({}); }}>Clear selection</Button>}
        </div>
        {loadError && <Alert type="error" showIcon className="mb-3" message={loadError} action={<Button size="small" onClick={() => load(pagination.current)}>Retry</Button>} />}
        <Table
          rowKey="_id"
          size="small"
          loading={loading}
          columns={columns}
          dataSource={rows}
          rowSelection={rowSelection}
          scroll={{ x: 1000 }}
          locale={{ emptyText: <Empty description={search ? 'No product matches this search.' : 'No products.'} /> }}
          onRow={(record) => ({ onClick: () => setFocusId(record._id), style: { cursor: 'pointer', background: record._id === focused?._id ? '#fff7ed' : undefined } })}
          pagination={{ ...pagination, showSizeChanger: false, onChange: (page) => load(page) }}
        />
      </div>

      {/* right: preview + controls */}
      <div className="xl:w-[420px] shrink-0 bg-white rounded-lg border border-gray-200 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-gray-700">Live sticker preview</span>
          <Tag>{STICKER_SIZES[size].widthMm} x {STICKER_SIZES[size].heightMm} mm · {settings.dpi} dpi</Tag>
        </div>
        <div className="flex justify-center items-center bg-gray-50 rounded p-4" style={{ minHeight: 230 }}>
          {layout ? <StickerPreview layout={layout} scale={Math.min(360 / layout.widthDots, 200 / layout.heightDots)} /> : <Empty />}
        </div>
        <div className="text-xs text-gray-500">
          {focused ? <>Showing <b>{focused.productCode}</b> {focused.itemName}</> : <>Showing the demo product <b>{DEMO_PRODUCT.productCode}</b>. Tick or click a product to preview it.</>}
          {layout?.warnings?.length > 0 && <div className="text-orange-600 mt-1">{layout.warnings.join(' ')}</div>}
          {showPrice && focused && !hasPrice(focused) && !(Number(priceDraft) > 0) && <div className="text-orange-600 mt-1">Is product ka price nahi hai. Add it below, or the price line will be empty.</div>}
        </div>

        {focused && (
          <div className={`rounded border p-2 ${hasPrice(focused) ? 'border-gray-200' : 'border-orange-300 bg-orange-50'}`}>
            <label className="text-xs text-gray-600 block mb-1">
              {hasPrice(focused) ? <>Price (retail rate): <b>₹{formatPrice(focused.retailRate)}</b></> : 'Price (retail rate) nahi hai, yahan add karo'}
            </label>
            {canEditPrice ? (
              <Space.Compact className="w-full">
                <InputNumber className="w-full" min={0.01} max={10000000} step={1} prefix="₹" placeholder={hasPrice(focused) ? 'New price' : 'Enter price'}
                  value={priceDraft} onChange={setPriceDraft} onPressEnter={savePrice} />
                <Button type="primary" loading={savingPrice} disabled={!(Number(priceDraft) > 0)} onClick={savePrice}>
                  {hasPrice(focused) ? 'Update' : 'Add Price'}
                </Button>
              </Space.Compact>
            ) : (
              !hasPrice(focused) && <span className="text-xs text-gray-500">Price can be added by a user with the Edit Products permission.</span>
            )}
            {canEditPrice && <div className="text-[11px] text-gray-400 mt-1">Saved to the product in Product Master. The preview shows it while you type.</div>}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-gray-500 block mb-1">Sticker Size</label>
            <Select className="w-full" value={size} onChange={setSize} options={sizeOptions} />
          </div>
          <div>
            <label className="text-xs text-gray-500 block mb-1">Copies (each product)</label>
            <InputNumber className="w-full" min={1} max={MAX_COPIES} value={defaultCopies} onChange={(v) => setDefaultCopies(Math.min(MAX_COPIES, Math.max(1, Number(v) || 1)))} />
          </div>
          <div className="col-span-2">
            <label className="text-xs text-gray-500 block mb-1">Price dikhana hai?</label>
            <Radio.Group value={showPrice} onChange={(e) => setShowPrice(e.target.value)} optionType="button" buttonStyle="solid"
              options={[{ value: true, label: 'Haan' }, { value: false, label: 'Nahi' }]} />
          </div>
        </div>

        <div className="border-t pt-3">{printerDot}</div>

        {canPrint ? (
          <div className="grid grid-cols-2 gap-2">
            <Button type="primary" icon={<PrinterOutlined />} loading={busy === 'print'} disabled={!!busy || !selectedList.length} onClick={printToZebra}>Print Sticker</Button>
            <Button icon={<ExperimentOutlined />} loading={busy === 'test'} disabled={!!busy} onClick={testPrint}>Test Print</Button>
            <Button icon={<DownloadOutlined />} loading={busy === 'download'} disabled={!!busy || !selectedList.length} onClick={downloadZpl}>Download ZPL</Button>
            <Button icon={<FileTextOutlined />} disabled={!!busy || !selectedList.length} onClick={browserPrint}>Browser Print</Button>
          </div>
        ) : (
          <Alert type="info" showIcon message="You can preview stickers. Printing needs the Edit Products or GRN Entry permission." />
        )}

        {lastResult?.kind === 'error' && <Alert type="error" showIcon message={lastResult.message} />}
        {lastResult?.kind === 'test' && !lastResult.ok && <Alert type="error" showIcon message={lastResult.message || NOT_RUNNING_MESSAGE} />}
        {failed.length > 0 && (
          <Alert type="error" showIcon message={failed[0].error}
            description={`${lastResult.results.length - failed.length} of ${lastResult.results.length} product(s) printed. Not printed: ${failed.map((f) => f.productCode).join(', ')}.`} />
        )}
        {lastResult?.notFound?.length > 0 && <Alert type="warning" showIcon message={`${lastResult.notFound.length} product(s) no longer exist and were skipped.`} />}
      </div>

      {browserJob && createPortal(
        <div id="sticker-print-root">
          <style>{`
            @page { size: ${browserJob.spec.widthMm}mm ${browserJob.spec.heightMm}mm; margin: 0; }
            @media screen { #sticker-print-root { position: fixed; left: -10000px; top: 0; } }
            @media print {
              body > *:not(#sticker-print-root) { display: none !important; }
              #sticker-print-root { display: block; }
              #sticker-print-root .sticker-page { width: ${browserJob.spec.widthMm}mm; height: ${browserJob.spec.heightMm}mm; page-break-after: always; break-after: page; overflow: hidden; }
              #sticker-print-root .sticker-qr svg { width: 100% !important; height: 100% !important; }
            }
          `}</style>
          {browserJob.stickers.map((s) => (
            <div key={s.key} className="sticker-page">
              <StickerPreview layout={s.layout} mode="print" widthMm={browserJob.spec.widthMm} heightMm={browserJob.spec.heightMm} showBorder={false} />
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
