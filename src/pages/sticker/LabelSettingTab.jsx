import { useEffect, useState } from 'react';
import { Alert, AutoComplete, Button, Form, Input, InputNumber, Radio, Select, message } from 'antd';
import { SaveOutlined, ReloadOutlined } from '@ant-design/icons';
import stickerService from '../../services/stickerService.js';
import { STICKER_SIZES, STICKER_SIZE_KEYS, SUPPORTED_DPI } from '../../utils/stickerZpl.js';

/** Tab 3. Branch-wise label settings. */
export default function LabelSettingTab({ settings, onSaved, printers, onRefreshPrinter, canEdit, branchName }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => { form.setFieldsValue({ ...settings, darkness: settings.darkness ?? null, speed: settings.speed ?? null }); }, [settings, form]);

  const save = async (values) => {
    setSaving(true);
    try {
      const res = await stickerService.saveSettings({ ...values, darkness: values.darkness ?? null, speed: values.speed ?? null });
      message.success('Label settings saved.');
      onSaved(res.data);
    } catch (error) {
      message.error(error.message);
    } finally { setSaving(false); }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 max-w-2xl">
      <Alert type="info" showIcon className="mb-4"
        message={<>These settings are saved for the branch <b>{branchName || 'selected in the header'}</b>. Every computer of this branch uses them.</>} />
      {!settings.branchSelected && <Alert type="warning" showIcon className="mb-4" message="Pick one branch in the header (not All Branches) to change the settings." />}
      {settings.isDefault && <Alert type="warning" showIcon className="mb-4" message="Nothing saved for this branch yet; the defaults below are in use." />}
      <Form form={form} layout="vertical" onFinish={save} disabled={!canEdit || !settings.branchSelected}>
        <Form.Item name="defaultSize" label="Default sticker size" rules={[{ required: true }]}>
          <Select options={STICKER_SIZE_KEYS.map((k) => ({ value: k, label: STICKER_SIZES[k].label }))} />
        </Form.Item>
        <Form.Item label="Printer name" extra="The printer Zebra Browser Print shows. Leave empty to use its default printer.">
          <div className="flex gap-2">
            <Form.Item name="printerName" noStyle>
              <AutoComplete options={printers.map((p) => ({ value: p.name, label: `${p.name}${p.connection ? ` (${p.connection})` : ''}` }))} placeholder="e.g. ZDesigner ZD421-203dpi ZPL" style={{ flex: 1 }}>
                <Input allowClear />
              </AutoComplete>
            </Form.Item>
            <Button icon={<ReloadOutlined />} onClick={() => onRefreshPrinter().catch(() => {})} disabled={false}>Find printers</Button>
          </div>
        </Form.Item>
        <Form.Item name="dpi" label="Printer DPI" rules={[{ required: true }]} extra="ZD421 comes as 203 dpi or 300 dpi. A wrong value makes stickers print too big or too small.">
          <Radio.Group optionType="button" buttonStyle="solid" options={SUPPORTED_DPI.map((d) => ({ value: d, label: `${d} dpi` }))} />
        </Form.Item>
        <Form.Item name="showPriceDefault" label="Show price by default">
          <Radio.Group optionType="button" buttonStyle="solid" options={[{ value: true, label: 'Haan' }, { value: false, label: 'Nahi' }]} />
        </Form.Item>
        <Form.Item name="qrBaseUrl" label="QR base URL" extra="The QR code opens this address followed by the BDM code."
          rules={[{ required: true }, { pattern: /^https?:\/\/\S+$/i, message: 'Must start with http:// or https://' }, { max: 200 }]}>
          <Input placeholder="https://bdmtiles.com/product/" />
        </Form.Item>
        <div className="grid grid-cols-2 gap-4">
          <Form.Item name="darkness" label="Print darkness (0 to 30)" extra="Empty = keep the printer's own setting.">
            <InputNumber min={0} max={30} className="w-full" placeholder="printer default" />
          </Form.Item>
          <Form.Item name="speed" label="Print speed (2 to 8 inch/s)" extra="Empty = keep the printer's own setting.">
            <InputNumber min={2} max={8} className="w-full" placeholder="printer default" />
          </Form.Item>
        </div>
        {canEdit ? (
          <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>Save settings</Button>
        ) : (
          <Alert type="info" showIcon message="Changing label settings needs the Edit Products permission." />
        )}
      </Form>
    </div>
  );
}
