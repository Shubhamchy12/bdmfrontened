import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Modal, Table, message } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import salesService from '../../services/salesService.js';

const blankSlab = () => ({ key: `new-${Date.now()}`, label: '', capacityKg: null, ratePerKm: null, minCharge: null });

/** Owner/admin editor for the freight vehicle slabs and road factor. */
export default function FreightRatesModal({ open, onClose, onSaved }) {
  const [slabs, setSlabs] = useState([]);
  const [roadFactor, setRoadFactor] = useState(1.25);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    salesService.getFreightConfig()
      .then((response) => {
        if (cancelled) return;
        setSlabs((response?.data?.slabs || []).map((slab) => ({ ...slab })));
        setRoadFactor(Number(response?.data?.roadFactor) || 1.25);
      })
      .catch(() => { if (!cancelled) message.error('Could not load freight rates.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  const update = (index, patch) => setSlabs((current) => current.map((slab, i) => (i === index ? { ...slab, ...patch } : slab)));

  const save = async () => {
    setSaving(true);
    try {
      const response = await salesService.updateFreightConfig({ slabs, roadFactor });
      message.success('Freight rates saved.');
      onSaved?.(response?.data);
      onClose();
    } catch (error) {
      message.error(error?.response?.data?.message || 'Could not save freight rates.');
    } finally {
      setSaving(false);
    }
  };

  const numberCell = (field, props = {}) => (value, _row, index) => (
    <InputNumber min={0} value={value} onChange={(next) => update(index, { [field]: next })} className="w-full" {...props} />
  );

  const columns = [
    { title: 'Vehicle', dataIndex: 'label', render: (value, _row, index) => <Input value={value} onChange={(event) => update(index, { label: event.target.value })} /> },
    { title: 'Capacity (kg)', dataIndex: 'capacityKg', width: 130, render: numberCell('capacityKg') },
    { title: 'Rate / km (₹)', dataIndex: 'ratePerKm', width: 130, render: numberCell('ratePerKm') },
    { title: 'Minimum (₹)', dataIndex: 'minCharge', width: 130, render: numberCell('minCharge') },
    {
      title: '', key: 'remove', width: 48,
      render: (_value, _row, index) => (
        <Button type="text" danger icon={<DeleteOutlined />} aria-label="Remove vehicle" disabled={slabs.length <= 1} onClick={() => setSlabs((current) => current.filter((_s, i) => i !== index))} />
      ),
    },
  ];

  return (
    <Modal title="Freight rates" open={open} onCancel={onClose} onOk={save} okText="Save" confirmLoading={saving} width={720} destroyOnClose>
      <p className="mb-2 text-xs text-gray-500">The smallest vehicle that fits the load is used. Freight = the larger of the minimum and km × rate. Capacities must increase down the list.</p>
      <Table size="small" rowKey="key" pagination={false} loading={loading} dataSource={slabs} columns={columns} />
      <div className="mt-3 flex items-center justify-between">
        <Button icon={<PlusOutlined />} onClick={() => setSlabs((current) => [...current, blankSlab()])}>Add vehicle</Button>
        <label className="flex items-center gap-2 text-sm">
          Road factor
          <InputNumber min={1} max={5} step={0.05} value={roadFactor} onChange={(value) => setRoadFactor(value)} />
        </label>
      </div>
    </Modal>
  );
}
