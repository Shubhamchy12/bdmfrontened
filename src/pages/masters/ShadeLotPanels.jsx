import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, DatePicker, Empty, Form, Input, Modal, Select, Space, Switch, Table, Tag, Tooltip, message,
} from 'antd';
import { EditOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import shadeLotService from '../../services/shadeLotService.js';
import productService from '../../services/productService.js';

const GRADES = [
  { value: 'premium', label: 'Premium' },
  { value: 'standard', label: 'Standard' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'economy', label: 'Economy' },
];
const GRADE_COLOR = { premium: 'gold', standard: 'blue', commercial: 'cyan', economy: 'default' };
const fmtQty = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtDate = (v) => (v ? dayjs(v).format('DD MMM YYYY') : '—');
const productLabel = (p) => (p ? `${p.itemName || ''}${p.productCode ? ` (${p.productCode})` : ''}` : '—');

// Product search box shared by both panels.
export function ProductPicker({ value, onChange, placeholder = 'Search product (name / code)', style, initialLabel, disabled }) {
  const [options, setOptions] = useState(initialLabel && value ? [{ value, label: initialLabel }] : []);
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);
  const search = (text) => {
    clearTimeout(timer.current);
    if (String(text || '').trim().length < 2) return;
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await productService.getProducts({ search: text.trim(), limit: 20, page: 1 });
        setOptions((res.data || []).map((p) => ({ value: p._id, label: productLabel(p) })));
      } catch { /* list stays as it was */ } finally { setLoading(false); }
    }, 300);
  };
  return (
    <Select
      showSearch allowClear value={value} onChange={onChange} onSearch={search} filterOption={false}
      loading={loading} options={options} placeholder={placeholder} style={style} disabled={disabled}
      notFoundContent={loading ? 'Searching…' : 'Type 2+ letters'}
    />
  );
}

// ── Lot Master: register shade / batch / caliber / grade per product ───────────
export function LotMasterPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState({ current: 1, pageSize: 25, total: 0 });
  const [editing, setEditing] = useState(null); // null closed, {} new, lot = edit
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput.trim()); setPage((p) => ({ ...p, current: 1 })); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await shadeLotService.list({ page: page.current, limit: page.pageSize, search: search || undefined });
      setRows(res.data || []);
      setPage((p) => ({ ...p, total: res.pagination?.totalItems || 0 }));
    } catch (err) { message.error(err.message || 'Could not load lots'); }
    finally { setLoading(false); }
  }, [page.current, page.pageSize, search]);
  useEffect(() => { load(); }, [load]);

  const open = (lot) => {
    setEditing(lot || {});
    form.setFieldsValue(lot?._id ? {
      product: lot.product?._id, shade: lot.shade, batch: lot.batch, caliber: lot.caliber, grade: lot.grade || undefined,
      productionDate: lot.productionDate ? dayjs(lot.productionDate) : null, remarks: lot.remarks, active: lot.status !== 'inactive',
    } : { active: true });
  };
  const close = () => { setEditing(null); form.resetFields(); };

  const save = async () => {
    const values = await form.validateFields();
    const payload = {
      shade: values.shade, batch: values.batch || '', caliber: values.caliber || '', grade: values.grade || '',
      productionDate: values.productionDate ? values.productionDate.format('YYYY-MM-DD') : null,
      remarks: values.remarks || '', status: values.active ? 'active' : 'inactive',
    };
    setSaving(true);
    try {
      if (editing?._id) await shadeLotService.update(editing._id, payload);
      else await shadeLotService.create({ ...payload, product: values.product });
      message.success(editing?._id ? 'Lot updated' : 'Lot added');
      close();
      load();
    } catch (err) { message.error(err.message || 'Could not save'); }
    finally { setSaving(false); }
  };

  const columns = [
    { title: 'Product', key: 'product', render: (_, r) => (
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-gray-800">{r.product?.itemName || '—'}</div>
        <div className="text-[11px] text-gray-400">{[r.product?.productCode, r.product?.tileSize].filter(Boolean).join(' · ')}</div>
      </div>
    ) },
    { title: 'Shade', dataIndex: 'shade', width: 120, render: (v) => <Tag color="orange" className="mr-0 font-mono">{v}</Tag> },
    { title: 'Batch', dataIndex: 'batch', width: 120, render: (v) => (v ? <span className="font-mono text-xs">{v}</span> : '—') },
    { title: 'Caliber', dataIndex: 'caliber', width: 90, render: (v) => v || '—' },
    { title: 'Grade', dataIndex: 'grade', width: 110, render: (v) => (v ? <Tag color={GRADE_COLOR[v]} className="mr-0 capitalize">{v}</Tag> : '—') },
    { title: 'Production', dataIndex: 'productionDate', width: 115, render: fmtDate },
    { title: 'Status', dataIndex: 'status', width: 90, render: (v) => <Tag color={v === 'inactive' ? 'default' : 'green'} className="mr-0">{v === 'inactive' ? 'Inactive' : 'Active'}</Tag> },
    { title: '', key: 'edit', width: 50, render: (_, r) => <Tooltip title="Edit"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => open(r)} /></Tooltip> },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-500">Har product ke production lot (shade, batch, caliber, grade) yahan register karein. GRN mein yahi lots suggest honge, taaki spelling ki galti se stock na bate.</div>
        <Space wrap>
          <Input allowClear prefix={<SearchOutlined className="text-gray-400" />} placeholder="Product, shade, batch" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="w-56" />
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
          <Button type="primary" icon={<PlusOutlined />} style={{ background: '#FF5F03', borderColor: '#FF5F03' }} onClick={() => open(null)}>Add Lot</Button>
        </Space>
      </div>
      <Table
        size="small" rowKey="_id" columns={columns} dataSource={rows} loading={loading} scroll={{ x: 900 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Abhi koi lot register nahi hai" /> }}
        pagination={{ ...page, showSizeChanger: true, showTotal: (t) => `${t} lot(s)` }}
        onChange={(pag) => setPage((p) => ({ ...p, current: pag.current, pageSize: pag.pageSize }))}
      />

      <Modal open={!!editing} title={editing?._id ? 'Edit Lot' : 'Add Lot'} onCancel={close} onOk={save} confirmLoading={saving} okText="Save" destroyOnHidden>
        <Form form={form} layout="vertical" className="mt-3">
          <Form.Item name="product" label="Product" rules={[{ required: true, message: 'Select a product' }]}>
            <ProductPicker style={{ width: '100%' }} disabled={Boolean(editing?._id)} initialLabel={editing?._id ? productLabel(editing.product) : undefined} />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="shade" label="Shade / Tone" rules={[{ required: true, whitespace: true, message: 'Shade is required' }]}>
              <Input placeholder="e.g. SH-01, Tone 44" maxLength={60} />
            </Form.Item>
            <Form.Item name="batch" label="Batch No.">
              <Input placeholder="e.g. B2405" maxLength={60} />
            </Form.Item>
            <Form.Item name="caliber" label="Caliber (size grade)">
              <Input placeholder="e.g. C1, 03" maxLength={30} />
            </Form.Item>
            <Form.Item name="grade" label="Grade">
              <Select allowClear options={GRADES} placeholder="Select" />
            </Form.Item>
            <Form.Item name="productionDate" label="Production date">
              <DatePicker className="w-full" format="DD/MM/YYYY" />
            </Form.Item>
            <Form.Item name="active" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          <Form.Item name="remarks" label="Remarks"><Input.TextArea rows={2} maxLength={500} /></Form.Item>
          {editing?._id && <div className="text-xs text-gray-400">Jis lot mein stock hai uska shade / batch naam nahi badla ja sakta.</div>}
        </Form>
      </Modal>
    </div>
  );
}

// ── Lot-wise stock: product + shade + batch, boxes and sq.ft ─────────────────
export function LotStockPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [product, setProduct] = useState(undefined);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await shadeLotService.stock({ product: product || undefined, onlyAvailable, search: search || undefined });
      setRows(res.data || []);
    } catch (err) { message.error(err.message || 'Could not load lot stock'); }
    finally { setLoading(false); }
  }, [product, onlyAvailable, search]);
  useEffect(() => { load(); }, [load]);

  // How many lots each product's stock is split across (mixed shade risk).
  const lotsPerProduct = rows.reduce((map, r) => {
    const key = String(r.product?._id);
    map.set(key, (map.get(key) || 0) + 1);
    return map;
  }, new Map());

  const columns = [
    { title: 'Product', key: 'product', render: (_, r) => (
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-gray-800">{r.product?.itemName || '—'}</div>
        <div className="text-[11px] text-gray-400">{[r.product?.productCode, r.product?.tileSize].filter(Boolean).join(' · ')}</div>
      </div>
    ) },
    { title: 'Shade', dataIndex: 'shade', width: 120, render: (v, r) => (v
      ? <Space size={4}><Tag color="orange" className="mr-0 font-mono">{v}</Tag>{!r.registered && <Tooltip title="Ye shade Lot Master mein register nahi hai"><Tag className="mr-0">not in master</Tag></Tooltip>}</Space>
      : <span className="text-xs italic text-gray-400">no shade</span>) },
    { title: 'Batch', dataIndex: 'batch', width: 110, render: (v) => (v ? <span className="font-mono text-xs">{v}</span> : '—') },
    { title: 'Caliber', dataIndex: 'caliber', width: 80, render: (v) => v || '—' },
    { title: 'Grade', dataIndex: 'grade', width: 100, render: (v) => (v ? <Tag color={GRADE_COLOR[v]} className="mr-0 capitalize">{v}</Tag> : '—') },
    { title: 'Available', dataIndex: 'availableQty', width: 110, align: 'right', render: (v, r) => <span className="font-semibold text-green-700">{fmtQty(v)} <span className="text-[11px] font-normal text-gray-400">{r.product?.unit || ''}</span></span> },
    { title: 'Sq.ft', dataIndex: 'availableSqft', width: 100, align: 'right', render: (v) => (v ? fmtQty(v) : '—') },
    { title: 'Reserved', dataIndex: 'reservedQty', width: 95, align: 'right', render: (v) => (v ? <span className="text-orange-600">{fmtQty(v)}</span> : '—') },
    { title: 'Total', dataIndex: 'totalQty', width: 90, align: 'right', render: fmtQty },
    { title: 'Godowns', dataIndex: 'warehouseCount', width: 85, align: 'center' },
    { title: 'Lots of product', key: 'split', width: 120, align: 'center', render: (_, r) => {
      const n = lotsPerProduct.get(String(r.product?._id)) || 1;
      return n > 1 ? <Tooltip title="Is product ka stock kai shades mein bata hai. Ek site ke liye ek hi shade bhejein."><Tag color="red" className="mr-0">{n} shades</Tag></Tooltip> : <Tag color="green" className="mr-0">1 shade</Tag>;
    } },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-500">Har product ka stock shade aur batch ke hisaab se. Ek customer / site ko ek hi shade ka maal bhejein, taaki floor par rang alag na dikhe.</div>
        <Space wrap>
          <ProductPicker value={product} onChange={setProduct} style={{ width: 260 }} placeholder="Filter by product" />
          <Input allowClear prefix={<SearchOutlined className="text-gray-400" />} placeholder="Shade, batch, product" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="w-48" />
          <span className="text-xs text-gray-500">Only in stock</span>
          <Switch size="small" checked={onlyAvailable} onChange={setOnlyAvailable} />
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
        </Space>
      </div>
      <Table
        size="small" columns={columns} dataSource={rows} loading={loading} scroll={{ x: 1150 }}
        rowKey={(r) => `${r.product?._id}|${r.shade}|${r.batch}`}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Abhi stock nahi hai. GRN post hone ke baad yahan lot-wise stock dikhega." /> }}
        pagination={{ pageSize: 25, showSizeChanger: true, showTotal: (t) => `${t} lot row(s)` }}
      />
    </div>
  );
}
