import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Empty, Modal, Spin, Tag } from 'antd';
import { CameraOutlined, PictureOutlined } from '@ant-design/icons';
import salesService from '../../services/salesService.js';
import getImageUrl from '../../utils/imageUrl.js';
import { splitProductCode } from '../../utils/productCode.js';

/**
 * Search products by photo: upload or take a picture of a tile and pick from the
 * products whose photo looks alike. The chosen product codes go to onAdd(codes),
 * which adds them the same way as "Add by product code".
 */
const ImageProductSearch = ({ disabled, onAdd }) => {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState([]);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);

  // Free the local preview URL when it is replaced or the component goes away.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const reset = () => {
    setPreview('');
    setResults(null);
    setNote('');
    setError('');
    setSelected([]);
  };

  const search = async (file) => {
    if (!file) return;
    reset();
    setPreview(URL.createObjectURL(file));
    setLoading(true);
    try {
      const res = await salesService.searchProductsByImage(file);
      const rows = Array.isArray(res?.data) ? res.data : [];
      setResults(rows);
      if (res?.message) setNote(res.message);
      else if (!rows.length) setNote('No product photo looks like this one. Try a clearer, closer picture of the tile.');
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Image search failed.');
    } finally {
      setLoading(false);
    }
  };

  const onPick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';      // choosing the same file again still triggers a search
    search(file);
  };

  const toggle = (code) => setSelected((list) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]));

  const addSelected = async () => {
    if (!selected.length) return;
    setAdding(true);
    try {
      await onAdd(selected);
      setOpen(false);
      reset();
    } finally {
      setAdding(false);
    }
  };

  return (
    <>
      <Button icon={<CameraOutlined />} disabled={disabled} onClick={() => setOpen(true)}>Search by photo</Button>
      <Modal
        title="Search product by photo"
        open={open}
        onCancel={() => { setOpen(false); reset(); }}
        width={760}
        destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => { setOpen(false); reset(); }}>Close</Button>,
          <Button key="add" type="primary" disabled={!selected.length} loading={adding} onClick={addSelected}>
            Add selected {selected.length ? `(${selected.length})` : ''}
          </Button>,
        ]}
      >
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPick} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />

        <div className="flex flex-wrap items-start gap-3">
          <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded border border-dashed border-gray-300 bg-gray-50">
            {preview
              ? <img src={preview} alt="Searched" className="h-full w-full object-cover" />
              : <PictureOutlined className="text-3xl text-gray-300" />}
          </div>
          <div className="flex flex-col gap-2">
            <Button icon={<PictureOutlined />} onClick={() => fileRef.current?.click()} disabled={loading}>Upload photo</Button>
            <Button icon={<CameraOutlined />} onClick={() => cameraRef.current?.click()} disabled={loading}>Take photo</Button>
            <span className="max-w-xs text-[11px] text-gray-400">
              A close, straight photo of one tile works best. Products are compared by their photo in Product Master.
            </span>
          </div>
        </div>

        <div className="mt-4">
          {loading && <div className="py-8 text-center"><Spin tip="Matching photos…"><div className="h-8" /></Spin></div>}
          {error && <Alert type="error" showIcon message={error} />}
          {!loading && note && <Alert type="info" showIcon message={note} className="mb-3" />}
          {!loading && results?.length > 0 && (
            <>
              <div className="mb-2 text-xs text-gray-500">Tick the matching products and press Add selected.</div>
              <div className="grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
                {results.map((p) => {
                  const checked = selected.includes(p.productCode);
                  return (
                    <button
                      type="button"
                      key={p._id}
                      onClick={() => toggle(p.productCode)}
                      className={`relative rounded border p-1 text-left transition ${checked ? 'border-orange-500 ring-2 ring-orange-200' : 'border-gray-200 hover:border-orange-300'}`}
                    >
                      <Checkbox checked={checked} className="absolute left-2 top-2 z-10" />
                      <Tag color={p.match >= 70 ? 'green' : p.match >= 50 ? 'gold' : 'default'} className="absolute right-1 top-1 z-10 !mr-0">{p.match}%</Tag>
                      <div className="aspect-square w-full overflow-hidden rounded bg-gray-100">
                        {p.image && <img src={getImageUrl(p.image)} alt={p.itemName} className="h-full w-full object-cover" loading="lazy" />}
                      </div>
                      <div className="mt-1 truncate text-xs font-semibold">
                        {splitProductCode(p.productCode).code}
                        {splitProductCode(p.productCode).location && <span className="ml-1 font-normal text-slate-500">· {splitProductCode(p.productCode).location}</span>}
                      </div>
                      <div className="truncate text-[11px] text-gray-600" title={p.itemName}>{p.itemName}</div>
                      <div className="truncate text-[10px] text-gray-400">{[p.brandName, p.tileSize, p.finish].filter(Boolean).join(' · ')}</div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {!loading && results && !results.length && !note && <Empty description="No match" />}
        </div>
      </Modal>
    </>
  );
};

export default ImageProductSearch;
