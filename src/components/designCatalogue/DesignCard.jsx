import { memo, useMemo, useRef } from 'react';
import { Alert, AutoComplete, Button, Checkbox, Collapse, Input, Select, Tag, Tooltip } from 'antd';
import { CheckCircleFilled, CloseOutlined, PictureOutlined, StarFilled, StarOutlined, UndoOutlined } from '@ant-design/icons';
import JobImage from './JobImage.jsx';
import { GST_OPTIONS, MAX_IMAGES, UNITS, cardProblems, needsReview } from './catalogueHelpers.js';
import { PRODUCT_FIELD_SCHEMA } from '../../pages/masters/productManagement/productFieldSchema.js';

// Suggestions come from the same lists the Add Product form uses. Every box still accepts free text.
const optionsFor = (key) => {
  const field = (PRODUCT_FIELD_SCHEMA.tiles || []).find((f) => f.key === key);
  return (field?.options || []).map((value) => ({ value }));
};
const SUGGEST = {
  size: optionsFor('size'), surface: optionsFor('surface'), thickness: optionsFor('thickness'),
  grade: optionsFor('grade'), tile_type: optionsFor('tile_type'), application: optionsFor('application'),
};
const filterOption = (input, option) => String(option?.value || '').toLowerCase().includes(String(input || '').toLowerCase());

function Field({ label, required, span = 1, error, children }) {
  return (
    <label className="block" style={{ gridColumn: `span ${span}` }}>
      <span className="block text-xs text-gray-500 mb-0.5">{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
      {error && <span className="block text-xs text-red-500 mt-0.5">{error}</span>}
    </label>
  );
}

function DesignCard({ card, jobId, batch, dupInfo, nameCount, hasWarehouse, showProblems, actions }) {
  const replaceRef = useRef(null);
  const addRef = useRef(null);
  const locked = card.status === 'saved' || card.status === 'saving';
  const off = !card.included || locked;
  const problems = useMemo(
    () => cardProblems(card, { dupInfo, nameCount, hasWarehouse }),
    [card, dupInfo, nameCount, hasWarehouse],
  );
  const flagged = needsReview(card);
  const set = (key) => (value) => actions.change(card.id, key, value);
  const onText = (key) => (e) => actions.change(card.id, key, e.target.value);
  const main = card.images[0];
  const gallery = card.images.slice(1);
  const pick = (handler) => (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) handler(card.id, file); };

  return (
    <div
      id={`dc-card-${card.id}`}
      className={`rounded-lg border p-3 mb-3 ${card.status === 'saved' ? 'border-green-300 bg-green-50' : card.included ? 'border-gray-200 bg-white' : 'border-gray-200 bg-gray-50'} ${showProblems && card.included && problems.length && card.status !== 'saved' ? '!border-red-400' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Checkbox checked={card.included} disabled={locked} onChange={() => actions.toggleInclude(card.id)}>
          <span className="font-medium">{card.name || 'Unnamed design'}</span>
        </Checkbox>
        <span className="text-xs text-gray-400">
          Design page {card.pages?.design}{card.pages?.room ? ` · room page ${card.pages.room}` : ''}
        </span>
        {!card.included && <Tag>Excluded</Tag>}
        {dupInfo && <Tag color="red">Already exists{dupInfo.code ? `: ${dupInfo.code}` : ''}</Tag>}
        {flagged && !card.reviewed && card.included && <Tag color="orange">Needs your check</Tag>}
        {card.status === 'saved' && <Tag color="green" icon={<CheckCircleFilled />}>Saved{card.savedCode ? ` as ${card.savedCode}` : ''}</Tag>}
        {card.status === 'saving' && <Tag color="blue">Saving...</Tag>}
        {card.status === 'error' && <Tag color="red">Not saved</Tag>}
      </div>

      {card.status === 'error' && card.error && <Alert className="!mb-2" type="error" showIcon message={card.error} />}
      {card.flags.map((f) => (
        <Alert key={f.code} className="!mb-2" type={f.code === 'placeholder_name' || f.code === 'name_missing' || f.code === 'room_name_mismatch' ? 'warning' : 'info'} showIcon message={f.message} />
      ))}
      {flagged && card.included && !locked && (
        <div className="mb-2">
          <Checkbox checked={card.reviewed} onChange={(e) => actions.setReviewed(card.id, e.target.checked)}>
            I have checked this design (name, images and details)
          </Checkbox>
        </div>
      )}

      <div className={`flex gap-4 ${off ? 'opacity-60' : ''}`}>
        {/* Images */}
        <div style={{ width: 190, flexShrink: 0 }}>
          {main ? (
            <div className="relative">
              <JobImage jobId={jobId} imageId={main.id} alt={card.name} className="rounded cursor-zoom-in" style={{ width: 190, height: 300 }} onClick={() => actions.preview(main.id)} />
              <Tag color="gold" className="!absolute !top-1 !left-1 !m-0" icon={<StarFilled />}>Main</Tag>
              {!locked && <Tooltip title="Remove this image"><Button size="small" shape="circle" className="!absolute !top-1 !right-1" icon={<CloseOutlined />} onClick={() => actions.removeImage(card.id, main.id)} /></Tooltip>}
            </div>
          ) : (
            <div className="rounded bg-gray-100 flex flex-col items-center justify-center text-gray-400 text-xs" style={{ width: 190, height: 300 }}>
              <PictureOutlined style={{ fontSize: 28 }} />No image
            </div>
          )}
          <div className="grid grid-cols-3 gap-1 mt-1">
            {gallery.map((img) => (
              <div key={img.id} className="relative">
                <JobImage jobId={jobId} imageId={img.id} alt={img.label || ''} className="rounded cursor-zoom-in" style={{ width: '100%', height: 56 }} onClick={() => actions.preview(img.id)} />
                {!locked && (
                  <div className="absolute inset-x-0 bottom-0 flex justify-between px-0.5 bg-black/40 rounded-b">
                    <Tooltip title="Make this the main image"><StarOutlined className="!text-white cursor-pointer" onClick={() => actions.makeMain(card.id, img.id)} /></Tooltip>
                    <Tooltip title="Remove this image"><CloseOutlined className="!text-white cursor-pointer" onClick={() => actions.removeImage(card.id, img.id)} /></Tooltip>
                  </div>
                )}
              </div>
            ))}
          </div>
          {!locked && (
            <div className="flex flex-col gap-1 mt-2">
              <Button size="small" onClick={() => replaceRef.current?.click()}>Replace main image</Button>
              <Button size="small" disabled={card.images.length >= MAX_IMAGES} onClick={() => addRef.current?.click()}>Add gallery image</Button>
              {card.removed.length > 0 && <Button size="small" type="link" icon={<UndoOutlined />} onClick={() => actions.restoreImages(card.id)}>Restore {card.removed.length} removed</Button>}
              <input ref={replaceRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick(actions.replaceMain)} />
              <input ref={addRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick(actions.addImage)} />
            </div>
          )}
        </div>

        {/* Details */}
        <div className="flex-1 min-w-0">
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            <Field label="Product / design name" required span={2}><Input value={card.name} disabled={locked} status={!card.name.trim() || dupInfo || nameCount > 1 ? 'error' : undefined} onChange={onText('name')} /></Field>
            <Field label="Surface"><AutoComplete className="w-full" value={card.surface} disabled={locked} options={SUGGEST.surface} filterOption={filterOption} onChange={set('surface')} /></Field>
            <Field label="Size"><AutoComplete className="w-full" value={card.size} disabled={locked} options={SUGGEST.size} filterOption={filterOption} onChange={set('size')} placeholder="600x1200" /></Field>
            <Field label="Price (MRP)"><Input type="number" min={0} value={card.mrp} disabled={locked} onChange={onText('mrp')} /></Field>
            <Field label="GST %"><Select className="w-full" value={String(card.gst_percent)} disabled={locked} options={GST_OPTIONS.map((v) => ({ value: v, label: `${v}%` }))} onChange={set('gst_percent')} /></Field>
            <Field label="Unit" required><Select className="w-full" value={card.unit} disabled={locked} options={UNITS.map((v) => ({ value: v, label: v }))} onChange={set('unit')} /></Field>
            <Field label="Opening stock"><Input type="number" min={0} value={card.opening_stock} disabled={locked} onChange={onText('opening_stock')} /></Field>
            <Field label="Description" span={4}><Input.TextArea rows={3} value={card.description} disabled={locked} onChange={onText('description')} /></Field>
          </div>
          <Collapse
            ghost
            size="small"
            className="!mt-1"
            items={[{
              key: 'more',
              label: <span className="text-xs text-gray-600">More details (thickness, colour, grade, box packing...)</span>,
              children: (
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                  <Field label="Design"><Input value={card.design} disabled={locked} onChange={onText('design')} /></Field>
                  <Field label="Collection"><Input value={card.collection} disabled={locked} onChange={onText('collection')} /></Field>
                  <Field label="Thickness"><AutoComplete className="w-full" value={card.thickness} disabled={locked} options={SUGGEST.thickness} filterOption={filterOption} onChange={set('thickness')} /></Field>
                  <Field label="Colour"><Input value={card.color} disabled={locked} onChange={onText('color')} /></Field>
                  <Field label="Grade"><AutoComplete className="w-full" value={card.grade} disabled={locked} options={SUGGEST.grade} filterOption={filterOption} onChange={set('grade')} /></Field>
                  <Field label="Tile type"><AutoComplete className="w-full" value={card.tile_type} disabled={locked} options={SUGGEST.tile_type} filterOption={filterOption} onChange={set('tile_type')} /></Field>
                  <Field label="Application"><AutoComplete className="w-full" value={card.application} disabled={locked} options={SUGGEST.application} filterOption={filterOption} onChange={set('application')} /></Field>
                  <Field label="Pieces / box"><Input type="number" min={0} value={card.pcs_per_box} disabled={locked} onChange={onText('pcs_per_box')} /></Field>
                  <Field label="Sqft / box"><Input type="number" min={0} value={card.sqft_per_box} disabled={locked} onChange={onText('sqft_per_box')} /></Field>
                  <Field label="Weight / box (kg)"><Input type="number" min={0} value={card.weight_per_box} disabled={locked} onChange={onText('weight_per_box')} /></Field>
                </div>
              ),
            }]}
          />
          {showProblems && card.included && card.status !== 'saved' && problems.length > 0 && (
            <ul className="text-xs text-red-600 mt-1 list-disc pl-4">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default memo(DesignCard);
