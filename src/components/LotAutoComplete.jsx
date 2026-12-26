import { useState } from 'react';
import { AutoComplete } from 'antd';
import shadeLotService from '../services/shadeLotService.js';

// Shade / batch box for GRN-style lines: suggests the product's registered lots from
// Lot Master (Masters → Shade & Batch Registry). Picking a lot fills shade and batch
// together; typing a new value still works. Leading / trailing spaces are removed on
// blur, since " SH01" and "SH01" would otherwise become two separate stock buckets.
const lotCache = new Map();
const loadLots = (productId) => {
  const key = String(productId || '');
  if (!key) return Promise.resolve([]);
  if (!lotCache.has(key)) {
    lotCache.set(key, shadeLotService.list({ product: key, status: 'active', limit: 100 })
      .then((res) => res.data || [])
      .catch(() => { lotCache.delete(key); return []; }));
  }
  return lotCache.get(key);
};

export default function LotAutoComplete({ productId, field = 'shade', value, onChange, onPickLot, size = 'small', placeholder = '—' }) {
  const [lots, setLots] = useState([]);
  const id = productId && typeof productId === 'object' ? productId._id : productId;

  const options = lots
    .filter((lot) => (field === 'batch' ? lot.batch : lot.shade))
    .map((lot) => ({
      value: `${lot._id}`,
      label: (
        <div className="text-xs">
          <span className="font-mono font-semibold">{field === 'batch' ? lot.batch : lot.shade}</span>
          <span className="ml-1 text-gray-400">{[field === 'batch' ? lot.shade : lot.batch, lot.caliber && `Cal ${lot.caliber}`, lot.grade].filter(Boolean).join(' · ')}</span>
        </div>
      ),
      lot,
    }));

  return (
    <AutoComplete
      size={size}
      value={value}
      options={options}
      placeholder={placeholder}
      style={{ width: '100%' }}
      popupMatchSelectWidth={220}
      onFocus={() => { loadLots(id).then(setLots); }}
      onChange={(next, option) => {
        if (option?.lot) return; // handled in onSelect
        onChange?.(next);
      }}
      onSelect={(_, option) => {
        if (onPickLot) onPickLot(option.lot);
        else onChange?.(field === 'batch' ? option.lot.batch : option.lot.shade);
      }}
      onBlur={() => { if (typeof value === 'string' && value !== value.trim()) onChange?.(value.trim()); }}
      filterOption={(input, option) => {
        const text = String(field === 'batch' ? option.lot.batch : option.lot.shade).toLowerCase();
        return !input || text.includes(String(input).toLowerCase());
      }}
    />
  );
}
