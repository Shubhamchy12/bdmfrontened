import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Collapse, Input, Modal, Progress, Result, Segmented, Select, Tag, Upload, message } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import catalogueImportService from '../../services/catalogueImportService.js';
import { productApi, taxonomyApi, warehouseApi } from '../../pages/masters/productManagement/productApi.js';
import { PRODUCT_TYPES } from '../../pages/masters/productManagement/productFieldSchema.js';
import DesignCard from './DesignCard.jsx';
import JobImage, { clearImageCache } from './JobImage.jsx';
import {
  BATCH_FIELDS, GST_OPTIONS, MAX_IMAGES, MAX_IMAGE_BYTES, UNITS,
  applyField, batchProblems, buildProductPayload, cardProblems, lower, makeBatch, makeCard, needsReview,
} from './catalogueHelpers.js';

const POLL_MS = 2000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Import products from a design catalogue PDF whose pages are pictures.
 * Steps: upload -> processing -> review (edit everything) -> saving -> done.
 * The server only reads the PDF and keeps temporary crops. Products are created here, one by one,
 * with the same productApi.save call the Add Product form uses, and only after the user confirms.
 */
export default function DesignCatalogueImportModal({ open = true, onClose, onDone }) {
  const [step, setStep] = useState('upload'); // upload | processing | review | done
  const [jobId, setJobId] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [uploadPct, setUploadPct] = useState(0);
  const [progress, setProgress] = useState({ stage: 'Starting', done: 0, total: 0 });
  const [result, setResult] = useState(null);
  const [tax, setTax] = useState({ brands: [], categories: [], subCategories: [] });
  const [warehouses, setWarehouses] = useState([]);
  const [batch, setBatch] = useState(null);
  const [cards, setCards] = useState([]);
  const [dupMap, setDupMap] = useState({}); // lower-case name -> { code }
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showProblems, setShowProblems] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewId, setPreviewId] = useState('');
  const [uploading, setUploading] = useState(false);

  const jobRef = useRef('');
  const savedRef = useRef(false); // at least one product was created
  const keepUrlsRef = useRef([]);
  const dupTimers = useRef({});
  const closedRef = useRef(false); // the dialog was closed while the PDF was still uploading
  jobRef.current = jobId;

  // Category / brand lists for the defaults panel.
  useEffect(() => {
    taxonomyApi.load().then(setTax).catch(() => {});
    warehouseApi.list().then(setWarehouses).catch(() => setWarehouses([]));
    return () => { clearImageCache(); Object.values(dupTimers.current).forEach(clearTimeout); };
  }, []);

  // ── Duplicates ────────────────────────────────────────────────────────────────────────
  const checkNames = useCallback(async (names) => {
    const clean = [...new Set(names.map((n) => String(n || '').trim()).filter(Boolean))];
    if (!clean.length) return {};
    const res = await catalogueImportService.checkDuplicates(clean);
    const found = {};
    (res.data || []).forEach((p) => { found[lower(p.name)] = { code: p.code }; });
    setDupMap((prev) => {
      const next = { ...prev };
      clean.forEach((n) => { if (found[lower(n)]) next[lower(n)] = found[lower(n)]; else delete next[lower(n)]; });
      return next;
    });
    return found;
  }, []);

  // ── Upload and read the PDF ───────────────────────────────────────────────────────────
  const startUpload = async (file) => {
    setError('');
    if (!/\.pdf$/i.test(file.name)) { setError('Choose a PDF file.'); return false; }
    if (file.size > 100 * 1024 * 1024) { setError('The PDF is larger than 100 MB.'); return false; }
    setFileName(file.name);
    setUploadPct(0);
    setProgress({ stage: 'Uploading', done: 0, total: 0 });
    setStep('processing');
    try {
      const res = await catalogueImportService.start(file, (e) => { if (e.total) setUploadPct(Math.round((e.loaded / e.total) * 100)); });
      if (closedRef.current) { catalogueImportService.cancel(res.data.jobId).catch(() => {}); return false; }
      setJobId(res.data.jobId);
    } catch (err) {
      setError(err.message || 'Upload failed.');
      setStep('upload');
    }
    return false; // stop antd from uploading by itself
  };

  const onReady = useCallback(async (data) => {
    const nextBatch = makeBatch(data.defaults, tax);
    setBatch(nextBatch);
    setCards(data.drafts.map((d) => makeCard(d, nextBatch)));
    setResult(data);
    setStep('review');
    try {
      const found = await checkNames(data.drafts.map((d) => d.fields.name));
      // A design that already exists starts excluded so it cannot be duplicated by accident.
      setCards((prev) => prev.map((c) => (found[lower(c.name)] ? { ...c, included: false } : c)));
    } catch { /* the check is repeated before saving */ }
  }, [tax, checkNames]);

  useEffect(() => {
    if (step !== 'processing' || !jobId) return undefined;
    let stopped = false;
    let timer;
    const tick = async () => {
      try {
        const { data } = await catalogueImportService.status(jobId);
        if (stopped) return;
        setProgress({ stage: data.stage, done: data.progress.done, total: data.progress.total });
        if (data.state === 'done') { onReady(data.result); return; }
        if (data.state === 'failed' || data.state === 'cancelled') { setError(data.error || 'The PDF could not be read.'); catalogueImportService.cancel(jobId).catch(() => {}); setJobId(''); setStep('upload'); return; }
      } catch (err) {
        if (!stopped) { setError(err.message || 'Lost contact with the server.'); setJobId(''); setStep('upload'); }
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [step, jobId, onReady]);

  // ── Card editing (stable actions so unchanged cards do not re-render) ──────────────────
  const patchCard = useCallback((id, fn) => setCards((prev) => prev.map((c) => (c.id === id ? fn(c) : c))), []);

  const actions = useMemo(() => ({
    change: (id, key, value) => {
      patchCard(id, (c) => applyField(c, key, value, true));
      if (key === 'name') {
        clearTimeout(dupTimers.current[id]);
        dupTimers.current[id] = setTimeout(() => { if (String(value).trim()) checkNames([value]).catch(() => {}); }, 600);
      }
    },
    toggleInclude: (id) => patchCard(id, (c) => ({ ...c, included: !c.included })),
    setReviewed: (id, reviewed) => patchCard(id, (c) => ({ ...c, reviewed })),
    removeImage: (id, imageId) => patchCard(id, (c) => {
      const gone = c.images.find((i) => i.id === imageId);
      return gone ? { ...c, images: c.images.filter((i) => i.id !== imageId), removed: [...c.removed, gone] } : c;
    }),
    makeMain: (id, imageId) => patchCard(id, (c) => {
      const pick = c.images.find((i) => i.id === imageId);
      return pick ? { ...c, images: [pick, ...c.images.filter((i) => i.id !== imageId)] } : c;
    }),
    restoreImages: (id) => patchCard(id, (c) => ({ ...c, images: [...c.images, ...c.removed].slice(0, MAX_IMAGES), removed: [] })),
    preview: (imageId) => setPreviewId(imageId),
    replaceMain: async (id, file) => {
      const img = await uploadReplacement(file);
      if (!img) return;
      patchCard(id, (c) => {
        const [oldMain, ...rest] = c.images;
        return { ...c, images: [img, ...rest], removed: oldMain ? [...c.removed, oldMain] : c.removed };
      });
    },
    addImage: async (id, file) => {
      const img = await uploadReplacement(file);
      if (!img) return;
      patchCard(id, (c) => (c.images.length >= MAX_IMAGES ? c : { ...c, images: [...c.images, img] }));
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [patchCard, checkNames]);

  async function uploadReplacement(file) {
    if (!IMAGE_TYPES.includes(file.type)) { message.error('Use a JPG, PNG or WEBP image.'); return null; }
    if (file.size > MAX_IMAGE_BYTES) { message.error('The image is larger than 5 MB.'); return null; }
    setUploading(true);
    try {
      const res = await catalogueImportService.uploadImage(jobRef.current, file);
      return { id: res.data.id, kind: 'upload', label: res.data.label };
    } catch (err) {
      message.error(err.message || 'Could not upload the image.');
      return null;
    } finally {
      setUploading(false);
    }
  }

  // ── Defaults for all designs ──────────────────────────────────────────────────────────
  const updateBatch = (key, value) => {
    setBatch((b) => ({ ...b, [key]: value, ...(key === 'category_id' ? { sub_category_id: '' } : {}) }));
    if (BATCH_FIELDS.includes(key)) {
      // Only designs whose own value was never edited follow the default.
      setCards((prev) => prev.map((c) => (c.touched[key] || c.status === 'saved' ? c : applyField(c, key, value, false))));
    }
  };
  const subOptions = useMemo(
    () => (tax.subCategories || []).filter((s) => String(s.parent_id) === String(batch?.category_id)),
    [tax.subCategories, batch?.category_id],
  );

  // ── Derived review state ──────────────────────────────────────────────────────────────
  const nameCounts = useMemo(() => {
    const counts = {};
    cards.forEach((c) => { if (c.included && c.status !== 'saved' && c.name.trim()) counts[lower(c.name)] = (counts[lower(c.name)] || 0) + 1; });
    return counts;
  }, [cards]);
  const hasWarehouse = !!batch?.warehouse_id;
  const included = cards.filter((c) => c.included && c.status !== 'saved');
  const savedCount = cards.filter((c) => c.status === 'saved').length;
  const problemsOf = (c) => cardProblems(c, { dupInfo: dupMap[lower(c.name)], nameCount: nameCounts[lower(c.name)] || 0, hasWarehouse });
  const counts = {
    needsReview: cards.filter((c) => c.included && needsReview(c) && !c.reviewed).length,
    excluded: cards.filter((c) => !c.included).length,
    exists: cards.filter((c) => dupMap[lower(c.name)]).length,
  };
  const visible = cards.filter((c) => {
    if (filter === 'review' && !(c.included && needsReview(c) && !c.reviewed)) return false;
    if (filter === 'excluded' && c.included) return false;
    if (filter === 'exists' && !dupMap[lower(c.name)]) return false;
    if (filter === 'failed' && c.status !== 'error') return false;
    if (search.trim() && !lower(c.name).includes(lower(search))) return false;
    return true;
  });

  // ── Save (only after the user confirms) ───────────────────────────────────────────────
  const handleSave = async () => {
    const globalProblems = batchProblems(batch, subOptions);
    const bad = included.filter((c) => problemsOf(c).length);
    if (globalProblems.length || bad.length) {
      setShowProblems(true);
      message.error(globalProblems.length ? globalProblems[0] : `${bad.length} design(s) need attention. Fix them or exclude them.`);
      if (!globalProblems.length) document.getElementById(`dc-card-${bad[0].id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!included.length) { message.info('Nothing is selected to save.'); return; }
    try {
      const found = await checkNames(included.map((c) => c.name));
      const clash = included.filter((c) => found[lower(c.name)]);
      if (clash.length) { setShowProblems(true); message.error(`"${clash[0].name}" was just created by someone else. Rename or exclude it.`); return; }
    } catch { message.error('Could not check for existing products. Try again.'); return; }
    Modal.confirm({
      title: `Create ${included.length} product${included.length === 1 ? '' : 's'}?`,
      content: `${included.length} design${included.length === 1 ? '' : 's'} will be added to Product Management.${counts.excluded ? ` ${counts.excluded} excluded design(s) will be left out.` : ''}`,
      okText: `Create ${included.length}`,
      onOk: saveAll,
    });
  };

  const saveAll = async () => {
    setSaving(true);
    let failures = 0;
    const queue = cards.filter((c) => c.included && c.status !== 'saved');
    for (const card of queue) {
      patchCard(card.id, (c) => ({ ...c, status: 'saving', error: '' }));
      try {
        const ids = card.images.map((i) => i.id);
        const promoted = await catalogueImportService.promote(jobRef.current, ids);
        const urls = ids.map((id) => promoted.data.urls[id]);
        const res = await productApi.save(null, buildProductPayload(card, batch, urls));
        if (res?.success === false) throw new Error(res.message || 'The product was not saved.');
        savedRef.current = true;
        keepUrlsRef.current.push(...urls);
        patchCard(card.id, (c) => ({ ...c, status: 'saved', savedCode: res?.data?.code || '' }));
      } catch (err) {
        failures += 1;
        patchCard(card.id, (c) => ({ ...c, status: 'error', error: err.message || 'The product was not saved.' }));
      }
    }
    setSaving(false);
    if (failures === 0) setStep('done');
  };

  // ── Closing ───────────────────────────────────────────────────────────────────────────
  const cleanupAndClose = async () => {
    closedRef.current = true;
    const id = jobRef.current;
    if (id) {
      try {
        if (savedRef.current) await catalogueImportService.finish(id, keepUrlsRef.current);
        else await catalogueImportService.cancel(id);
      } catch { /* temporary files expire on their own */ }
    }
    if (savedRef.current) onDone?.(); else onClose?.();
  };

  const requestClose = () => {
    if (saving) return;
    if (step === 'review' && included.length > 0) {
      Modal.confirm({
        title: 'Close this import?',
        content: savedCount
          ? `${savedCount} product(s) are already saved. Your edits to the remaining designs will be lost.`
          : 'Nothing has been saved yet. Your review will be lost.',
        okText: 'Close', okButtonProps: { danger: true }, cancelText: 'Keep reviewing',
        onOk: cleanupAndClose,
      });
      return;
    }
    cleanupAndClose();
  };

  // ── Render ────────────────────────────────────────────────────────────────────────────
  const failedCount = cards.filter((c) => c.status === 'error').length;
  let body = null;
  let footer = [<Button key="c" onClick={requestClose}>Cancel</Button>];

  if (step === 'upload') {
    body = (
      <>
        <p className="text-sm text-gray-500 mb-3">
          Upload a design catalogue PDF whose pages are pictures (for example the BDM MasterArt poster catalogue). Each design page is read, its name and details are
          detected, and its images are cropped. You review and edit everything before any product is created.
        </p>
        <Upload.Dragger accept=".pdf,application/pdf" maxCount={1} showUploadList={false} beforeUpload={startUpload}>
          <p className="text-3xl text-blue-500"><InboxOutlined /></p>
          <p className="font-medium">Click or drag the catalogue PDF here</p>
          <p className="text-xs text-gray-400">.pdf, up to 100 MB. Reading about 90 pages takes a few minutes.</p>
        </Upload.Dragger>
      </>
    );
  } else if (step === 'processing') {
    const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    body = (
      <div className="py-6 text-center">
        <p className="font-medium mb-1">{fileName}</p>
        {!jobId
          ? (<><p className="text-sm text-gray-500 mb-2">Uploading... {uploadPct}%</p><Progress percent={uploadPct} /></>)
          : (<><p className="text-sm text-gray-500 mb-2">{progress.stage}{progress.total ? `: page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}` : ''}</p><Progress percent={pct} /></>)}
        <p className="text-xs text-gray-400 mt-3">You can keep this window open. Nothing is saved until you confirm.</p>
      </div>
    );
    footer = [<Button key="c" onClick={requestClose}>Cancel</Button>];
  } else if (step === 'review' && batch) {
    footer = [
      <Button key="c" onClick={requestClose} disabled={saving}>Close</Button>,
      <Button key="s" type="primary" loading={saving} disabled={!included.length} onClick={handleSave}>
        Review &amp; create {included.length} product{included.length === 1 ? '' : 's'}
      </Button>,
    ];
    body = (
      <>
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
          <b>{cards.length} designs found</b>
          <span className="text-gray-500">in {result?.pageCount} pages.</span>
          <Tag color="blue">{included.length} to create</Tag>
          {counts.needsReview > 0 && <Tag color="orange">{counts.needsReview} need your check</Tag>}
          {counts.exists > 0 && <Tag color="red">{counts.exists} already exist</Tag>}
          {counts.excluded > 0 && <Tag>{counts.excluded} excluded</Tag>}
          {savedCount > 0 && <Tag color="green">{savedCount} saved</Tag>}
        </div>
        {failedCount > 0 && <Alert className="mb-3" type="error" showIcon message={`${failedCount} product(s) could not be saved. See the red cards, fix them and create again. Saved products are not repeated.`} />}
        {(result?.warnings || []).map((w) => <Alert key={w} className="mb-2" type="warning" showIcon message={w} />)}
        {batch._found && (!batch._found.category || !batch._found.sub || !batch._found.brand) && (
          <Alert className="mb-3" type="warning" showIcon message="Suggested category, sub-category or brand was not found"
            description='Looked for "Wall Decor & Art" > "Wall Art" and brand "BISHNOI". Nothing is created automatically. Choose the right ones below.' />
        )}
        {(result?.skippedPages?.length > 0) && (
          <p className="text-xs text-gray-500 mb-2">Skipped pages (not designs): {result.skippedPages.map((p) => p.page).join(', ')}.</p>
        )}

        <Collapse
          className="mb-3"
          defaultActiveKey={['defaults']}
          items={[{
            key: 'defaults',
            label: <b>Defaults for all designs</b>,
            children: (
              <>
                <p className="text-xs text-gray-500 mb-2">Changing a value here updates every design whose own value you have not edited.</p>
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                  <BField label="Product type" required>
                    <Select className="w-full" value={batch.product_type} options={PRODUCT_TYPES} onChange={(v) => updateBatch('product_type', v)} />
                  </BField>
                  <BField label="Category" required>
                    <Select showSearch optionFilterProp="label" className="w-full" status={showProblems && !batch.category_id ? 'error' : undefined} value={batch.category_id || undefined} placeholder="Select category"
                      options={(tax.categories || []).map((c) => ({ value: c._id, label: c.name }))} onChange={(v) => updateBatch('category_id', v)} />
                  </BField>
                  <BField label="Sub-category" required={subOptions.length > 0}>
                    <Select showSearch optionFilterProp="label" className="w-full" status={showProblems && subOptions.length > 0 && !batch.sub_category_id ? 'error' : undefined} value={batch.sub_category_id || undefined} placeholder="Select sub-category"
                      options={subOptions.map((s) => ({ value: s._id, label: s.name }))} onChange={(v) => updateBatch('sub_category_id', v)} />
                  </BField>
                  <BField label="Brand" required>
                    <Select showSearch optionFilterProp="label" className="w-full" status={showProblems && !batch.brand_id ? 'error' : undefined} value={batch.brand_id || undefined} placeholder="Select brand"
                      options={(tax.brands || []).map((b) => ({ value: b._id, label: b.name }))} onChange={(v) => updateBatch('brand_id', v)} />
                  </BField>
                  <BField label="Collection"><Input value={batch.collection} onChange={(e) => updateBatch('collection', e.target.value)} /></BField>
                  <BField label="Size"><Input value={batch.size} onChange={(e) => updateBatch('size', e.target.value)} placeholder="600x1200" /></BField>
                  <BField label="Thickness"><Input value={batch.thickness} onChange={(e) => updateBatch('thickness', e.target.value)} placeholder="9mm" /></BField>
                  <BField label="Colour"><Input value={batch.color} onChange={(e) => updateBatch('color', e.target.value)} /></BField>
                  <BField label="Grade"><Input value={batch.grade} onChange={(e) => updateBatch('grade', e.target.value)} /></BField>
                  <BField label="Tile type"><Input value={batch.tile_type} onChange={(e) => updateBatch('tile_type', e.target.value)} /></BField>
                  <BField label="Application"><Input value={batch.application} onChange={(e) => updateBatch('application', e.target.value)} /></BField>
                  <BField label="Pieces / box"><Input type="number" min={0} value={batch.pcs_per_box} onChange={(e) => updateBatch('pcs_per_box', e.target.value)} /></BField>
                  <BField label="Sqft / box"><Input type="number" min={0} value={batch.sqft_per_box} onChange={(e) => updateBatch('sqft_per_box', e.target.value)} /></BField>
                  <BField label="Weight / box (kg)"><Input type="number" min={0} value={batch.weight_per_box} onChange={(e) => updateBatch('weight_per_box', e.target.value)} /></BField>
                  <BField label="Unit" required><Select className="w-full" value={batch.unit} options={UNITS.map((v) => ({ value: v, label: v }))} onChange={(v) => updateBatch('unit', v)} /></BField>
                  <BField label="GST %"><Select className="w-full" value={batch.gst_percent} options={GST_OPTIONS.map((v) => ({ value: v, label: `${v}%` }))} onChange={(v) => updateBatch('gst_percent', v)} /></BField>
                  <BField label="Price (MRP)"><Input type="number" min={0} value={batch.mrp} onChange={(e) => updateBatch('mrp', e.target.value)} /></BField>
                  <BField label="Opening stock"><Input type="number" min={0} value={batch.opening_stock} onChange={(e) => updateBatch('opening_stock', e.target.value)} /></BField>
                  {warehouses.length > 0 && (
                    <BField label="Warehouse for opening stock">
                      <Select allowClear className="w-full" status={showProblems && cards.some((c) => c.included && Number(c.opening_stock) > 0) && !batch.warehouse_id ? 'error' : undefined}
                        value={batch.warehouse_id || undefined} placeholder="Only needed if stock > 0"
                        options={warehouses.filter((w) => w.is_active).map((w) => ({ value: w._id, label: w.name }))} onChange={(v) => updateBatch('warehouse_id', v || '')} />
                    </BField>
                  )}
                </div>
              </>
            ),
          }]}
        />

        <div className="flex flex-wrap items-center gap-3 mb-3">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { label: `All (${cards.length})`, value: 'all' },
              { label: `Need check (${counts.needsReview})`, value: 'review' },
              { label: `Already exist (${counts.exists})`, value: 'exists' },
              { label: `Excluded (${counts.excluded})`, value: 'excluded' },
              ...(failedCount ? [{ label: `Failed (${failedCount})`, value: 'failed' }] : []),
            ]}
          />
          <Input allowClear placeholder="Search design name" className="!w-60" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button size="small" disabled={saving} onClick={() => setCards((p) => p.map((c) => (c.status === 'saved' ? c : { ...c, included: true })))}>Include all</Button>
          <Button size="small" disabled={saving} onClick={() => setCards((p) => p.map((c) => (c.status === 'saved' ? c : { ...c, included: false })))}>Exclude all</Button>
          {uploading && <span className="text-xs text-gray-500">Uploading image...</span>}
        </div>

        {visible.length === 0 && <p className="text-center text-gray-400 py-8">No designs match this filter.</p>}
        {visible.map((c) => (
          <DesignCard
            key={c.id}
            card={c}
            jobId={jobId}
            batch={batch}
            dupInfo={dupMap[lower(c.name)]}
            nameCount={nameCounts[lower(c.name)] || 0}
            hasWarehouse={hasWarehouse}
            showProblems={showProblems}
            actions={actions}
          />
        ))}
      </>
    );
  } else if (step === 'done') {
    footer = [<Button key="d" type="primary" onClick={cleanupAndClose}>Done</Button>];
    body = (
      <Result
        status="success"
        title={`${savedCount} product${savedCount === 1 ? '' : 's'} created`}
        subTitle="They are now in Product Management. Prices and stock can be edited there at any time."
        extra={<div className="text-left text-xs text-gray-500 max-h-40 overflow-auto">{cards.filter((c) => c.status === 'saved').map((c) => <div key={c.id}>{c.savedCode || '-'} · {c.name}</div>)}</div>}
      />
    );
  }

  return (
    <>
      <Modal open={open} onCancel={requestClose} title="Add Products from Design Catalogue PDF" width={step === 'review' ? 1280 : 760} destroyOnHidden footer={footer} maskClosable={false} keyboard={!saving}>
        {error && <Alert className="mb-3" type="error" showIcon message="Something went wrong" description={error} closable onClose={() => setError('')} />}
        {/* The app's global CSS forces .ant-modal-body to overflow: visible, so the review list scrolls in its own box. */}
        <div className={saving ? 'pointer-events-none select-none' : ''} style={step === 'review' ? { maxHeight: '66vh', overflowY: 'auto', paddingRight: 6 } : undefined}>{body}</div>
      </Modal>
      <Modal open={!!previewId} onCancel={() => setPreviewId('')} footer={null} width={900} centered destroyOnHidden title="Image preview">
        {previewId && <JobImage jobId={jobId} imageId={previewId} thumb={false} fit="contain" className="mx-auto" style={{ width: '100%', height: '70vh', background: '#f5f5f5' }} />}
      </Modal>
    </>
  );
}

function BField({ label, required, children }) {
  return (
    <label className="block">
      <span className="block text-xs text-gray-500 mb-0.5">{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
    </label>
  );
}
