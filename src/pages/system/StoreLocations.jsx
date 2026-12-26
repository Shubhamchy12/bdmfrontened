import { useEffect, useState } from 'react';
import { Alert, Button, Card, Input, Spin, Typography, message } from 'antd';
import { DeleteOutlined, EnvironmentOutlined, ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import salesService from '../../services/salesService';

const { Title, Text } = Typography;
const MAX_STORES = 10;

const toRows = (stores) => stores.map((s) => ({ label: s.label || '', link: s.link || `${s.lat}, ${s.lng}` }));

// Admin-only page: the stores customer distances are measured from (quotation and lead location).
const StoreLocations = () => {
  const [saved, setSaved] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await salesService.getStoreLocation();
      const stores = Array.isArray(res?.data) ? res.data : [];
      setSaved(stores);
      setRows(stores.length ? toRows(stores) : [{ label: 'BDMTILES', link: '' }]);
    } catch (error) {
      message.error(error?.response?.data?.message || error.message || 'Could not load the store locations.');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const updateRow = (index, key, value) => setRows((list) => list.map((r, i) => (i === index ? { ...r, [key]: value } : r)));

  const save = async () => {
    const stores = rows.filter((r) => r.link.trim()).map((r) => ({ label: r.label.trim(), link: r.link.trim() }));
    setSaving(true);
    try {
      const res = await salesService.saveStoreLocation({ stores });
      const next = Array.isArray(res?.data) ? res.data : [];
      setSaved(next);
      setRows(next.length ? toRows(next) : [{ label: '', link: '' }]);
      message.success('Store locations saved');
    } catch (error) {
      message.error(error?.response?.data?.message || error.message || 'Could not save the store locations.');
    } finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-4xl p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <Title level={4} className="!mb-0">Store Locations</Title>
          <Text type="secondary" className="text-xs">Customer distance in quotations is measured from these stores. The nearest store is shown first.</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={load} disabled={loading || saving}>Refresh</Button>
      </div>

      <Alert
        type="info"
        showIcon
        className="mb-3"
        message="How to get the location"
        description={(
          <span className="text-xs">
            Paste the store's Google link: a Google Maps share link (maps.app.goo.gl), a share.google link of the business,
            or the numbers from a long-press on the map, e.g. <i>12.97, 77.59</i>.
            After saving, check the pin with <b>Open in Maps</b>.
          </span>
        )}
      />

      <Card size="small">
        {loading ? (
          <div className="py-8 text-center"><Spin /></div>
        ) : (
          <div className="space-y-2">
            {rows.map((row, index) => (
              <div key={index} className="grid grid-cols-1 items-center gap-2 md:grid-cols-[200px_1fr_auto]">
                <Input value={row.label} maxLength={80} placeholder={`Name, e.g. Store ${index + 1}`}
                  onChange={(e) => updateRow(index, 'label', e.target.value)} />
                <Input value={row.link} placeholder="https://maps.app.goo.gl/...  or  12.97, 77.59"
                  onChange={(e) => updateRow(index, 'link', e.target.value)} />
                <Button type="text" danger icon={<DeleteOutlined />} onClick={() => setRows((list) => list.filter((_, i) => i !== index))}>Remove</Button>
              </div>
            ))}
            {rows.length < MAX_STORES && (
              <Button type="dashed" block icon={<EnvironmentOutlined />} onClick={() => setRows((list) => [...list, { label: '', link: '' }])}>Add location</Button>
            )}
            <div className="flex justify-end pt-2">
              <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>Save</Button>
            </div>
          </div>
        )}
      </Card>

      <Card size="small" className="mt-3" title="Saved now">
        {saved.length === 0 ? (
          <Text type="secondary">No store location set yet. Distances will not show in quotations until one is saved.</Text>
        ) : (
          <ul className="m-0 list-none space-y-1 p-0 text-sm">
            {saved.map((s, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <EnvironmentOutlined className="text-orange-500" />
                <b>{s.label}</b>
                <span className="text-gray-500">{Number(s.lat).toFixed(5)}, {Number(s.lng).toFixed(5)}</span>
                <a href={`https://www.google.com/maps?q=${s.lat},${s.lng}`} target="_blank" rel="noreferrer" className="text-xs">Open in Maps</a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default StoreLocations;
