import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Button, Dropdown, Popover, Input, Checkbox, Pagination, message, Spin } from 'antd';
import {
  PlusOutlined, DeleteOutlined, EyeOutlined, EditOutlined, CopyOutlined, DownOutlined,
  SortAscendingOutlined, SortDescendingOutlined, EyeInvisibleOutlined, SearchOutlined,
  ArrowLeftOutlined, ArrowRightOutlined, ColumnWidthOutlined, UndoOutlined,
} from '@ant-design/icons';

/**
 * Excel-style grid for the Product Master.
 *
 * - Column letters (A, B, C...), row numbers, gridlines, frozen header / row number / first column.
 * - Click a cell to select, arrow keys / Tab to move, type or double-click / F2 / Enter to edit.
 * - Every edit is saved to the product record straight away (same API as the edit form).
 * - Drag a header edge to resize; the header menu sorts, moves and hides columns.
 * - "+" at the end of the header adds a column (any product field); "+ Add row" creates a product.
 * - Ctrl+C copies the selected cell; Ctrl+V pastes text, including multi-row / multi-column blocks from Excel.
 */

const ROWNUM_W = 48;
const ADDCOL_W = 44;
const LS_ORDER = 'productSheet.columns.v1';
const LS_WIDTH = 'productSheet.widths.v1';

const T = 'text', N = 'number', S = 'select', R = 'ref', B = 'bool';

const buildColumns = (lists) => {
  const opts = (arr, blank) => [...(blank ? [{ value: '', label: '' }] : []), ...arr.map((v) => ({ value: v, label: String(v) }))];
  const yesNo = [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];
  const num = (key, label, width = 90) => ({ key, label, type: N, width, align: 'right' });
  return [
    { key: 'productCode', label: 'Code', type: T, width: 110, mono: true },
    { key: 'itemName', label: 'Product Name', type: T, width: 260, required: true },
    { key: 'brand', label: 'Brand', type: R, width: 130, sortable: false },
    { key: 'category', label: 'Category', type: R, width: 140, required: true, sortable: false },
    { key: 'subcategory', label: 'Subcategory', type: R, width: 140, sortable: false },
    { key: 'tileSize', label: 'Size (mm)', type: T, width: 100, suggest: lists.tileSizes },
    { key: 'finish', label: 'Finish', type: T, width: 100, suggest: lists.finishes },
    { key: 'colour', label: 'Colour', type: T, width: 110 },
    { key: 'unit', label: 'Unit', type: S, width: 80, required: true, options: opts(lists.units) },
    { key: 'piecesPerBox', label: 'Pcs/Box', type: N, width: 80, align: 'right' },
    { key: 'sqftPerBox', label: 'Sqft/Box', type: N, width: 85, align: 'right' },
    { key: 'gst', label: 'GST %', type: S, numeric: true, width: 75, required: true, align: 'right', options: opts(lists.gstRates) },
    num('mrp', 'MRP (₹)', 90),
    num('minStockLevel', 'Min Stock', 90),
    { key: 'status', label: 'Status', type: S, width: 90, required: true, options: opts(['active', 'inactive', 'draft']) },
    // Hidden by default; added with the "+" column button.
    { key: 'aliasName', label: 'Alias Name', type: T, width: 150 },
    { key: 'hsnCode', label: 'HSN Code', type: T, width: 100 },
    { key: 'description', label: 'Description', type: T, width: 220 },
    { key: 'thickness', label: 'Thickness', type: T, width: 90 },
    { key: 'surface', label: 'Surface', type: T, width: 100 },
    { key: 'design', label: 'Design', type: T, width: 110 },
    { key: 'grade', label: 'Grade', type: S, width: 70, options: opts(['A', 'B', 'C'], true) },
    { key: 'collection', label: 'Collection', type: T, width: 120 },
    { key: 'tileType', label: 'Tile Type', type: T, width: 110, suggest: lists.tileTypes },
    { key: 'applicationArea', label: 'Application', type: T, width: 110, suggest: lists.applicationAreas },
    { key: 'antiSkidRating', label: 'Anti-Skid', type: T, width: 85, suggest: lists.antiSkid.filter(Boolean) },
    { key: 'waterAbsorption', label: 'Water Absorption', type: T, width: 120 },
    { key: 'breakingStrength', label: 'Breaking Strength', type: T, width: 120 },
    { key: 'countryOfOrigin', label: 'Origin', type: T, width: 100, suggest: lists.origins },
    { key: 'manufacturer', label: 'Manufacturer', type: T, width: 140 },
    { key: 'barcode', label: 'Barcode', type: T, width: 120 },
    num('weightPerBox', 'Weight/Box', 90),
    num('basicPrice', 'Basic Price', 90),
    num('excessPrice', 'Excess Price', 90),
    num('purchaseRate', 'Purchase Rate', 100),
    num('landingCost', 'Landing Cost', 100),
    num('retailRate', 'Retail Rate', 90),
    num('dealerRate', 'Dealer Rate', 90),
    num('wholesaleRate', 'Wholesale Rate', 105),
    num('distributorRate', 'Distributor Rate', 105),
    num('projectRate', 'Project Rate', 90),
    num('builderRate', 'Builder Rate', 90),
    num('minimumSellingRate', 'Min Selling Rate', 110),
    num('reorderLevel', 'Reorder Level', 95),
    { key: 'salesType', label: 'Sales Type', type: S, width: 110, options: opts(['Regular Sale', 'CD Sales']) },
    { key: 'productType', label: 'Product Type', type: S, width: 120, options: opts(['Regular Product', 'AO Product']) },
    { key: 'isNewArrival', label: 'New Arrival', type: B, width: 90, options: yesNo },
    { key: 'isFeatured', label: 'Featured', type: B, width: 80, options: yesNo },
    { key: 'onlineVisible', label: 'Online Visible', type: B, width: 100, options: yesNo },
    { key: 'dealerVisible', label: 'Dealer Visible', type: B, width: 100, options: yesNo },
  ];
};

const DEFAULT_ORDER = ['productCode', 'itemName', 'brand', 'category', 'subcategory', 'tileSize', 'finish', 'colour', 'unit', 'piecesPerBox', 'sqftPerBox', 'gst', 'mrp', 'minStockLevel', 'status'];

const colLetter = (i) => {
  let n = i, s = '';
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
};

const idOf = (v) => (v && typeof v === 'object' ? v._id : v) ?? '';

const rawOf = (row, col) => {
  const v = row[col.key];
  if (col.type === R) return idOf(v);
  if (col.type === N) return v ?? 0;
  if (col.type === B) return Boolean(v);
  return v ?? '';
};

const readLS = (key, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
};
const writeLS = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

const parseValue = (col, raw, options) => {
  const s = typeof raw === 'string' ? raw.trim() : raw;
  const bad = (m) => ({ error: m });
  switch (col.type) {
    case N: {
      if (s === '' || s == null) return { value: 0 };
      const n = Number(String(s).replace(/,/g, ''));
      return Number.isFinite(n) && n >= 0 ? { value: n } : bad(`${col.label} must be a number, 0 or more`);
    }
    case B: {
      const t = String(s).toLowerCase();
      if (['true', 'yes', 'y', '1'].includes(t)) return { value: true };
      if (['false', 'no', 'n', '0', ''].includes(t)) return { value: false };
      return bad(`${col.label} must be Yes or No`);
    }
    case S: {
      const t = String(s).toLowerCase();
      const o = options.find((x) => String(x.value).toLowerCase() === t || String(x.label).toLowerCase() === t);
      if (!o) return bad(`"${s}" is not a valid ${col.label}`);
      return { value: col.numeric ? Number(o.value) : o.value };
    }
    case R: {
      if (s === '' || s == null) return col.required ? bad(`${col.label} is required`) : { value: null };
      const t = String(s).toLowerCase();
      const o = options.find((x) => x.value === s || String(x.label).toLowerCase() === t);
      return o ? { value: o.value } : bad(`"${s}" is not a known ${col.label}`);
    }
    default:
      if (col.required && !s) return bad(`${col.label} is required`);
      return { value: s ?? '' };
  }
};

const labelFor = (col, raw, options) => {
  if (col.type === B) return raw ? 'Yes' : 'No';
  if (col.type === R || col.type === S) {
    const o = options.find((x) => String(x.value) === String(raw));
    return o ? o.label : (raw === '' || raw == null ? '' : String(raw));
  }
  if (raw === '' || raw == null) return '';
  return String(raw);
};

const CSS = `
.xs-root{display:flex;flex-direction:column;background:#fff;border:1px solid #c6c6c6;border-radius:4px;font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:13px;color:#1f1f1f}
.xs-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;background:#f3f3f3;border-bottom:1px solid #c6c6c6}
.xs-toolbar .xs-sep{width:1px;height:20px;background:#c6c6c6;margin:0 4px}
.xs-hint{margin-left:auto;font-size:11px;color:#6b6b6b;white-space:nowrap}
.xs-formula{display:flex;align-items:center;border-bottom:1px solid #c6c6c6;background:#fff;height:26px}
.xs-namebox{width:70px;text-align:center;border-right:1px solid #c6c6c6;font-weight:600;line-height:26px;background:#fff}
.xs-fx{width:34px;text-align:center;font-style:italic;color:#6b6b6b;border-right:1px solid #c6c6c6;line-height:26px}
.xs-fbar{flex:1;border:0;outline:0;padding:0 8px;height:25px;font:inherit;background:transparent}
.xs-scroll{position:relative;overflow:auto;height:calc(100vh - 360px);min-height:320px;outline:0;scroll-padding-top:48px;scroll-padding-left:${ROWNUM_W + 120}px;background:#fff}
.xs-table{border-collapse:separate;border-spacing:0;table-layout:fixed}
.xs-table th,.xs-table td{height:24px;padding:0;overflow:hidden;white-space:nowrap;box-sizing:border-box;border-right:1px solid #d4d4d4;border-bottom:1px solid #d4d4d4}
.xs-table th{background:#f3f3f3;font-weight:400;color:#444;text-align:center;position:sticky;z-index:3;user-select:none}
.xs-letters th{top:0;height:20px;font-size:11px;color:#555}
.xs-names th{top:20px;height:28px;font-weight:600;border-bottom:1px solid #9a9a9a}
.xs-table th.xs-hl{background:#d3e9dc;color:#0e5a2c}
.xs-corner{left:0;z-index:5!important}
.xs-rownum{position:sticky;left:0;z-index:2;background:#f3f3f3;text-align:center;color:#555;font-size:12px;cursor:default;user-select:none}
.xs-rownum.xs-hl{background:#d3e9dc;color:#0e5a2c;font-weight:600}
.xs-first{position:sticky;left:${ROWNUM_W}px;z-index:2;background:#fff;border-right:2px solid #9a9a9a!important}
th.xs-first{z-index:4;background:#f3f3f3}
.xs-cell{padding:0 6px!important;line-height:23px;text-overflow:ellipsis;cursor:cell}
.xs-cell.xs-num{text-align:right}
.xs-cell.xs-mono{font-family:Consolas,monospace;font-size:12px;color:#1d4ed8}
.xs-cell.xs-sel{outline:2px solid #217346;outline-offset:-2px;z-index:1}
.xs-cell.xs-saving{background:#fff8dc}
.xs-row:hover .xs-cell:not(.xs-sel){background-color:#f5faf7}
.xs-row.xs-rowsel .xs-cell{background-color:#eef7f1}
.xs-row.xs-draft .xs-cell{background-color:#fffbe6}
.xs-row.xs-draft .xs-rownum{background:#fde68a;color:#78350f}
.xs-input{width:100%;height:100%;border:0;outline:0;padding:0 6px;font:inherit;background:#fff;box-sizing:border-box}
.xs-cell.xs-editing{padding:0!important;background:#fff!important;outline:2px solid #217346;outline-offset:-2px;overflow:visible;z-index:6}
.xs-hcell{display:flex;align-items:center;justify-content:space-between;height:100%;padding:0 4px 0 8px;position:relative}
.xs-hlabel{overflow:hidden;text-overflow:ellipsis;flex:1;text-align:left;cursor:pointer}
.xs-hbtn{border:0;background:transparent;cursor:pointer;color:#666;font-size:10px;padding:2px 4px;border-radius:2px}
.xs-hbtn:hover{background:#d9d9d9}
.xs-resize{position:absolute;right:-3px;top:0;bottom:0;width:7px;cursor:col-resize;z-index:6}
.xs-resize:hover{background:#217346;opacity:.5}
.xs-addrow td{background:#fafafa;color:#217346;cursor:pointer;padding:0 8px;font-weight:600}
.xs-addrow:hover td{background:#e8f4ec}
.xs-footer{display:flex;align-items:center;gap:12px;padding:0 8px;background:#f3f3f3;border-top:1px solid #c6c6c6;min-height:34px;flex-wrap:wrap}
.xs-tab{background:#fff;border:1px solid #c6c6c6;border-top:0;border-bottom:3px solid #217346;padding:3px 18px;font-weight:600;color:#217346;margin-bottom:-1px}
.xs-status{font-size:12px;color:#444}
.xs-load{position:absolute;inset:0;background:rgba(255,255,255,.55);display:flex;align-items:center;justify-content:center;z-index:20}
`;

const CellEditor = ({ col, options, draft, onChange, onFinish, onCancel }) => {
  const ref = useRef(null);
  const done = useRef(false);
  const isSelect = col.type === S || col.type === R || col.type === B;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (isSelect) { try { el.showPicker?.(); } catch { /* picker needs a user gesture in some browsers */ } }
    else { const n = el.value.length; el.setSelectionRange(n, n); }
  }, [isSelect]);

  const finish = (value, dr, dc) => { if (done.current) return; done.current = true; onFinish(value, dr, dc); };
  const cancel = () => { if (done.current) return; done.current = true; onCancel(); };

  const keys = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    else if (e.key === 'Enter' && !isSelect) { e.preventDefault(); finish(e.target.value, 1, 0); }
    else if (e.key === 'Tab') { e.preventDefault(); if (isSelect) cancel(); else finish(e.target.value, 0, e.shiftKey ? -1 : 1); }
  };

  if (isSelect) {
    return (
      <select ref={ref} className="xs-input" value={draft} onKeyDown={keys}
        onChange={(e) => finish(e.target.value, 0, 0)} onBlur={cancel}>
        {col.type !== B && !col.required && !options.some((o) => o.value === '') && <option value="">—</option>}
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label || '—'}</option>)}
      </select>
    );
  }
  const listId = col.suggest ? `xs-list-${col.key}` : undefined;
  return (
    <>
      <input ref={ref} className="xs-input" value={draft} list={listId}
        inputMode={col.type === N ? 'decimal' : undefined}
        onChange={(e) => onChange(e.target.value)} onKeyDown={keys}
        onBlur={(e) => finish(e.target.value, 0, 0)} />
      {listId && <datalist id={listId}>{col.suggest.map((v) => <option key={v} value={v} />)}</datalist>}
    </>
  );
};

const ProductSheet = ({
  products, loading, filterOptions, lists, pagination, onPageChange,
  sort, onSortChange, onUpdate, onCreate, onDelete, onView, onEditForm, onDuplicate, derive,
}) => {
  const allColumns = useMemo(() => buildColumns(lists), [lists]);
  const colMap = useMemo(() => Object.fromEntries(allColumns.map((c) => [c.key, c])), [allColumns]);

  const [order, setOrder] = useState(() => {
    const saved = readLS(LS_ORDER, null);
    return Array.isArray(saved) && saved.length ? saved : DEFAULT_ORDER;
  });
  const [widths, setWidths] = useState(() => readLS(LS_WIDTH, {}));
  useEffect(() => writeLS(LS_ORDER, order), [order]);
  useEffect(() => writeLS(LS_WIDTH, widths), [widths]);

  const cols = useMemo(() => order.map((k) => colMap[k]).filter(Boolean), [order, colMap]);
  const widthOf = useCallback((c) => widths[c.key] || c.width, [widths]);
  const totalWidth = ROWNUM_W + cols.reduce((n, c) => n + widthOf(c), 0) + ADDCOL_W;

  const [drafts, setDrafts] = useState([]);
  const draftSeq = useRef(0);
  const creating = useRef(new Set());
  const rows = useMemo(() => [...products, ...drafts], [products, drafts]);

  const [sel, setSel] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState(null); // { r, c, draft }
  const [pending, setPending] = useState({});
  const [saving, setSaving] = useState(0);
  const [colSearch, setColSearch] = useState('');
  const wrapRef = useRef(null);

  const clamp = useCallback((r, c) => ({
    r: Math.max(0, Math.min(rows.length - 1, r)),
    c: Math.max(0, Math.min(cols.length - 1, c)),
  }), [rows.length, cols.length]);

  // Keep the selection inside the grid when rows/columns change.
  useEffect(() => { setSel((s) => clamp(s.r, s.c)); }, [clamp]);

  useEffect(() => {
    const el = wrapRef.current?.querySelector(`[data-cell="${sel.r}-${sel.c}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [sel]);

  const optionsFor = useCallback((col, row) => {
    if (col.type === R) {
      if (col.key === 'brand') return filterOptions.brands.map((b) => ({ value: b._id, label: b.name }));
      if (col.key === 'category') return filterOptions.categories.map((x) => ({ value: x._id, label: x.name }));
      const cid = idOf(row?.category);
      return filterOptions.subcategories
        .filter((s) => !cid || String(idOf(s.category)) === String(cid))
        .map((s) => ({ value: s._id, label: s.name }));
    }
    return col.options || [];
  }, [filterOptions]);

  const cellText = useCallback((row, col) => {
    const pk = `${row._id}:${col.key}`;
    const raw = pk in pending ? pending[pk] : rawOf(row, col);
    const label = labelFor(col, raw, optionsFor(col, row));
    // Category/subcategory lists may not contain this id; use the populated name from the row.
    if (col.type === R && raw && label === String(raw) && row[col.key]?.name) return row[col.key].name;
    return label;
  }, [pending, optionsFor]);

  const tryCreate = useCallback(async (draft) => {
    if (!draft.itemName || !draft.category || creating.current.has(draft._id)) return;
    creating.current.add(draft._id);
    setSaving((n) => n + 1);
    try {
      const { _id, _draft, ...payload } = draft;
      Object.keys(payload).forEach((k) => { if (payload[k] === '' || payload[k] == null) delete payload[k]; });
      await onCreate(payload);
      setDrafts((ds) => ds.filter((d) => d._id !== draft._id));
    } catch (err) {
      message.error(err?.message || 'Could not create the product');
    } finally {
      creating.current.delete(draft._id);
      setSaving((n) => n - 1);
    }
  }, [onCreate]);

  const commitCell = useCallback(async (r, c, raw) => {
    const col = cols[c];
    const row = rows[r];
    if (!col || !row) return false;
    const parsed = parseValue(col, raw, optionsFor(col, row));
    if (parsed.error) { message.error(parsed.error); return false; }
    const { value } = parsed;
    const norm = (v) => (v == null ? '' : String(v));
    if (norm(rawOf(row, col)) === norm(value)) return true;

    const patch = { [col.key]: value };
    if (col.key === 'category') patch.subcategory = null;
    Object.assign(patch, derive?.(row, col.key, value) || {});

    if (row._draft) {
      const next = { ...row, ...patch };
      setDrafts((ds) => ds.map((d) => (d._id === row._id ? next : d)));
      tryCreate(next);
      return true;
    }
    const pk = `${row._id}:${col.key}`;
    setPending((p) => ({ ...p, [pk]: value }));
    setSaving((n) => n + 1);
    try {
      await onUpdate(row, patch);
      return true;
    } catch (err) {
      message.error(err?.message || 'Could not save the change');
      return false;
    } finally {
      setPending((p) => { const n = { ...p }; delete n[pk]; return n; });
      setSaving((n) => n - 1);
    }
  }, [cols, rows, optionsFor, derive, tryCreate, onUpdate]);

  const focusGrid = () => wrapRef.current?.focus({ preventScroll: true });

  const startEdit = (initial) => {
    const col = cols[sel.c];
    const row = rows[sel.r];
    if (!col || !row) return;
    const isSelect = col.type === S || col.type === R || col.type === B;
    if (isSelect && initial !== undefined) return;
    const draft = initial !== undefined ? initial : String(rawOf(row, col));
    setEditing({ r: sel.r, c: sel.c, draft });
  };

  const finishEdit = (value, dr, dc) => {
    const { r, c } = editing;
    setEditing(null);
    setSel(clamp(r + dr, c + dc));
    focusGrid();
    commitCell(r, c, value);
  };

  const cancelEdit = () => { setEditing(null); focusGrid(); };

  const move = (dr, dc) => setSel((s) => clamp(s.r + dr, s.c + dc));

  const onKeyDown = (e) => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(1, 0); break;
      case 'ArrowUp': e.preventDefault(); move(-1, 0); break;
      case 'ArrowLeft': e.preventDefault(); move(0, -1); break;
      case 'ArrowRight': e.preventDefault(); move(0, 1); break;
      case 'Tab': e.preventDefault(); move(0, e.shiftKey ? -1 : 1); break;
      case 'Enter': case 'F2': e.preventDefault(); startEdit(); break;
      case 'Delete': case 'Backspace': e.preventDefault(); commitCell(sel.r, sel.c, ''); break;
      case 'Home': e.preventDefault(); setSel((s) => clamp(s.r, 0)); break;
      case 'End': e.preventDefault(); setSel((s) => clamp(s.r, cols.length - 1)); break;
      default:
        if (!mod && !e.altKey && e.key.length === 1) { e.preventDefault(); startEdit(e.key); }
    }
  };

  const onCopy = (e) => {
    if (editing) return;
    const row = rows[sel.r]; const col = cols[sel.c];
    if (!row || !col) return;
    e.clipboardData.setData('text/plain', cellText(row, col));
    e.preventDefault();
  };

  const onPaste = async (e) => {
    if (editing) return;
    const text = e.clipboardData.getData('text');
    if (!text) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, '').split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    for (let i = 0; i < lines.length; i += 1) {
      const cells = lines[i].split('\t');
      for (let j = 0; j < cells.length; j += 1) {
        const r = sel.r + i; const c = sel.c + j;
        if (r < rows.length && c < cols.length) await commitCell(r, c, cells[j]);
      }
    }
  };

  const addRow = () => {
    draftSeq.current += 1;
    const d = {
      _id: `draft-${draftSeq.current}`, _draft: true, itemName: '', unit: 'Box', gst: 18, status: 'active',
      brand: filterOptions.brands.length === 1 ? filterOptions.brands[0]._id : undefined,
    };
    setDrafts((ds) => [...ds, d]);
    const r = products.length + drafts.length;
    setSel({ r, c: Math.max(0, cols.findIndex((c) => c.key === 'itemName')) });
    focusGrid();
  };

  const startResize = (e, col) => {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX; const startW = widthOf(col);
    const onMove = (ev) => setWidths((w) => ({ ...w, [col.key]: Math.max(50, Math.round(startW + ev.clientX - startX)) }));
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const swap = (i, j) => setOrder((o) => {
    if (j < 0 || j >= o.length) return o;
    const n = [...o]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });

  const headerMenu = (col, i) => ({
    items: [
      { key: 'asc', icon: <SortAscendingOutlined />, label: 'Sort A → Z', disabled: col.sortable === false },
      { key: 'desc', icon: <SortDescendingOutlined />, label: 'Sort Z → A', disabled: col.sortable === false },
      { type: 'divider' },
      { key: 'left', icon: <ArrowLeftOutlined />, label: 'Move left', disabled: i === 0 },
      { key: 'right', icon: <ArrowRightOutlined />, label: 'Move right', disabled: i === cols.length - 1 },
      { key: 'width', icon: <ColumnWidthOutlined />, label: 'Reset width' },
      { key: 'hide', icon: <EyeInvisibleOutlined />, label: 'Hide column', danger: true, disabled: cols.length <= 1 },
    ],
    onClick: ({ key }) => {
      if (key === 'asc' || key === 'desc') onSortChange({ sortBy: col.key, order: key });
      if (key === 'left') swap(i, i - 1);
      if (key === 'right') swap(i, i + 1);
      if (key === 'width') setWidths((w) => { const n = { ...w }; delete n[col.key]; return n; });
      if (key === 'hide') setOrder((o) => o.filter((k) => k !== col.key));
    },
  });

  const rowMenu = (row) => (row._draft
    ? { items: [{ key: 'discard', icon: <DeleteOutlined />, label: 'Discard row', danger: true }],
        onClick: () => setDrafts((ds) => ds.filter((d) => d._id !== row._id)) }
    : {
        items: [
          { key: 'view', icon: <EyeOutlined />, label: 'View details' },
          { key: 'edit', icon: <EditOutlined />, label: 'Edit in full form' },
          { key: 'dup', icon: <CopyOutlined />, label: 'Duplicate row' },
          { type: 'divider' },
          { key: 'del', icon: <DeleteOutlined />, label: 'Delete row', danger: true },
        ],
        onClick: ({ key }) => {
          if (key === 'view') onView(row);
          if (key === 'edit') onEditForm(row);
          if (key === 'dup') onDuplicate(row);
          if (key === 'del') onDelete(row._id);
        },
      });

  const hiddenCols = allColumns.filter((c) => !order.includes(c.key)
    && c.label.toLowerCase().includes(colSearch.toLowerCase()));

  const addColumnPanel = (
    <div style={{ width: 230 }}>
      <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Find a column..."
        value={colSearch} onChange={(e) => setColSearch(e.target.value)} />
      <div style={{ maxHeight: 260, overflow: 'auto', marginTop: 6 }}>
        {hiddenCols.length === 0 && <div style={{ color: '#888', padding: 6 }}>No more columns</div>}
        {hiddenCols.map((c) => (
          <div key={c.key} style={{ padding: '3px 4px' }}>
            <Checkbox checked={false} onChange={() => setOrder((o) => [...o, c.key])}>{c.label}</Checkbox>
          </div>
        ))}
      </div>
      <Button size="small" type="link" icon={<UndoOutlined />} style={{ paddingLeft: 0 }}
        onClick={() => { setOrder(DEFAULT_ORDER); setWidths({}); }}>Reset layout</Button>
    </div>
  );

  const selRow = rows[sel.r];
  const selCol = cols[sel.c];
  const barValue = editing ? editing.draft : (selRow && selCol ? cellText(selRow, selCol) : '');
  const numericSum = useMemo(() => {
    if (!selCol || selCol.type !== N) return null;
    const vals = products.map((p) => Number(p[selCol.key]) || 0);
    const sum = vals.reduce((a, b) => a + b, 0);
    return { sum, avg: vals.length ? sum / vals.length : 0 };
  }, [products, selCol]);
  const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN');

  const realRow = selRow && !selRow._draft ? selRow : null;

  return (
    <div className="xs-root">
      <style>{CSS}</style>

      <div className="xs-toolbar">
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addRow}>Add Row</Button>
        <Popover trigger="click" placement="bottomLeft" content={addColumnPanel} title="Add column"
          onOpenChange={(o) => { if (o) setColSearch(''); }}>
          <Button size="small" icon={<PlusOutlined />}>Add Column</Button>
        </Popover>
        <span className="xs-sep" />
        <Button size="small" icon={<EyeOutlined />} disabled={!realRow} onClick={() => onView(realRow)}>View</Button>
        <Button size="small" icon={<EditOutlined />} disabled={!realRow} onClick={() => onEditForm(realRow)}>Edit Form</Button>
        <Button size="small" icon={<CopyOutlined />} disabled={!realRow} onClick={() => onDuplicate(realRow)}>Duplicate</Button>
        <Button size="small" danger icon={<DeleteOutlined />} disabled={!selRow}
          onClick={() => (realRow ? onDelete(realRow._id) : setDrafts((ds) => ds.filter((d) => d._id !== selRow._id)))}>Delete Row</Button>
        <span className="xs-hint">Type or double-click to edit · Enter/Tab saves · Right-click row number for more</span>
      </div>

      <div className="xs-formula">
        <div className="xs-namebox">{selCol ? `${colLetter(sel.c)}${sel.r + 1}` : ''}</div>
        <div className="xs-fx">fx</div>
        <input className="xs-fbar" value={barValue} readOnly={!editing}
          onChange={(e) => editing && setEditing((ed) => ({ ...ed, draft: e.target.value }))} />
      </div>

      <div className="xs-scroll" ref={wrapRef} tabIndex={0}
        onKeyDown={onKeyDown} onCopy={onCopy} onPaste={onPaste}>
        {loading && <div className="xs-load"><Spin /></div>}
        <table className="xs-table" style={{ width: totalWidth }}>
          <colgroup>
            <col style={{ width: ROWNUM_W }} />
            {cols.map((c) => <col key={c.key} style={{ width: widthOf(c) }} />)}
            <col style={{ width: ADDCOL_W }} />
          </colgroup>
          <thead>
            <tr className="xs-letters">
              <th className="xs-corner" rowSpan={1} />
              {cols.map((c, i) => (
                <th key={c.key} className={`${i === 0 ? 'xs-first' : ''} ${i === sel.c ? 'xs-hl' : ''}`}>{colLetter(i)}</th>
              ))}
              <th />
            </tr>
            <tr className="xs-names">
              <th className="xs-corner" />
              {cols.map((c, i) => (
                <th key={c.key} className={`${i === 0 ? 'xs-first' : ''} ${i === sel.c ? 'xs-hl' : ''}`}>
                  <div className="xs-hcell">
                    <span className="xs-hlabel" title={c.label}
                      onClick={() => c.sortable !== false && onSortChange({ sortBy: c.key, order: sort.sortBy === c.key && sort.order === 'asc' ? 'desc' : 'asc' })}>
                      {c.label}{c.required ? ' *' : ''}
                      {sort.sortBy === c.key && (sort.order === 'asc' ? ' ▲' : ' ▼')}
                    </span>
                    <Dropdown trigger={['click']} menu={headerMenu(c, i)}>
                      <button type="button" className="xs-hbtn" aria-label={`${c.label} column menu`}><DownOutlined /></button>
                    </Dropdown>
                    <span className="xs-resize" onMouseDown={(e) => startResize(e, c)}
                      onDoubleClick={() => setWidths((w) => { const n = { ...w }; delete n[c.key]; return n; })} />
                  </div>
                </th>
              ))}
              <th>
                <Popover trigger="click" placement="bottomRight" content={addColumnPanel} title="Add column"
                  onOpenChange={(o) => { if (o) setColSearch(''); }}>
                  <button type="button" className="xs-hbtn" style={{ fontSize: 14, color: '#217346' }} aria-label="Add column"><PlusOutlined /></button>
                </Popover>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const rowNo = row._draft ? '*' : (pagination.current - 1) * pagination.pageSize + r + 1;
              return (
                <tr key={row._id} className={`xs-row ${row._draft ? 'xs-draft' : ''} ${r === sel.r ? 'xs-rowsel' : ''}`}>
                  <Dropdown trigger={['contextMenu']} menu={rowMenu(row)}>
                    <td className={`xs-rownum ${r === sel.r ? 'xs-hl' : ''}`}
                      title={row._draft ? 'New row: fill Product Name and Category to save' : 'Right-click for row actions'}
                      onMouseDown={() => { setSel((s) => ({ r, c: s.c })); focusGrid(); }}>
                      {rowNo}
                    </td>
                  </Dropdown>
                  {cols.map((col, c) => {
                    const isSel = r === sel.r && c === sel.c;
                    const isEditing = editing && editing.r === r && editing.c === c;
                    const text = cellText(row, col);
                    const cls = ['xs-cell',
                      c === 0 ? 'xs-first' : '',
                      col.align === 'right' ? 'xs-num' : '',
                      col.mono ? 'xs-mono' : '',
                      isSel ? 'xs-sel' : '',
                      isEditing ? 'xs-editing' : '',
                      `${row._id}:${col.key}` in pending ? 'xs-saving' : ''].join(' ');
                    let style;
                    if (col.key === 'status' && !isEditing) {
                      style = { color: { active: '#15803d', draft: '#b45309', inactive: '#b91c1c' }[text], fontWeight: 600 };
                    }
                    return (
                      <td key={col.key} data-cell={`${r}-${c}`} className={cls} style={style} title={isEditing ? undefined : text}
                        onMouseDown={() => { if (!isEditing) { setSel({ r, c }); if (editing) setEditing(null); } }}
                        onDoubleClick={() => { setSel({ r, c }); setEditing({ r, c, draft: String(rawOf(row, col)) }); }}>
                        {isEditing ? (
                          <CellEditor col={col} options={optionsFor(col, row)} draft={editing.draft}
                            onChange={(v) => setEditing((ed) => ({ ...ed, draft: v }))}
                            onFinish={finishEdit} onCancel={cancelEdit} />
                        ) : text}
                      </td>
                    );
                  })}
                  <td />
                </tr>
              );
            })}
            <tr className="xs-addrow" onClick={addRow}>
              <td className="xs-rownum" style={{ color: '#217346', fontWeight: 700 }}>+</td>
              <td colSpan={cols.length + 1}>Click to add a new row</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="xs-footer">
        <div className="xs-tab">Products</div>
        <span className="xs-status">{saving > 0 ? 'Saving…' : 'All changes saved'}</span>
        {numericSum && (
          <span className="xs-status">
            {selCol.label} · Sum: <b>{fmt(numericSum.sum)}</b> · Average: <b>{fmt(numericSum.avg)}</b>
          </span>
        )}
        <span style={{ marginLeft: 'auto' }}>
          <Pagination size="small" current={pagination.current} pageSize={pagination.pageSize} total={pagination.total}
            showSizeChanger pageSizeOptions={['20', '50', '100']}
            showTotal={(t, range) => `${range[0]}-${range[1]} of ${t} rows`}
            onChange={(page, size) => onPageChange(page, size)} />
        </span>
      </div>
    </div>
  );
};

export default ProductSheet;
