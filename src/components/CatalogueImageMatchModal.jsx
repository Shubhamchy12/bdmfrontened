import { useState } from 'react';
import { Modal, Upload, Table, Alert, Button, Tag, Space, message } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import productService from '../services/productService.js';
import getImageUrl from '../utils/imageUrl.js';

/**
 * Catalogue PDF -> images for products that already exist.
 * Step 1: upload the PDF, the server matches pictures to product names.
 * Step 2: review, then apply. No product is created.
 */
export default function CatalogueImageMatchModal({ open, onClose, onApplied }) {
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]);

  const reset = () => { setData(null); setSelected([]); setError(''); setParsing(false); setSaving(false); };
  const close = () => { reset(); onClose(); };

  const handleFile = async (file) => {
    setParsing(true);
    setError('');
    try {
      const res = await productService.matchCatalogueImages(file);
      setData(res.data);
      // Products that already have an image stay unchecked, so nothing is replaced by accident.
      setSelected(res.data.matches.filter(m => !m.hasImage).map(m => m.productId));
    } catch (err) {
      setError(err.message || 'Could not read the PDF');
    } finally {
      setParsing(false);
    }
    return false;
  };

  const handleApply = async () => {
    const items = data.matches.filter(m => selected.includes(m.productId)).map(m => ({ productId: m.productId, imageUrl: m.imageUrl }));
    if (!items.length) { setError('Select at least one product.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await productService.applyCatalogueImages({ items });
      message.success(res.message);
      if (res.data?.failed?.length) message.warning(`${res.data.failed.length} image(s) could not be applied.`);
      onApplied?.();
      close();
    } catch (err) {
      setError(err.message || 'Could not save the images');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      title: 'Image from PDF', dataIndex: 'imageUrl', width: 110,
      render: (u) => <img src={getImageUrl(u)} alt="" style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 4 }} />,
    },
    {
      title: 'Matched product', key: 'p',
      render: (_, r) => (
        <div>
          <div className="font-medium">{r.productName}</div>
          <div className="text-xs text-gray-500">{r.productCode}</div>
        </div>
      ),
    },
    { title: 'Text near the picture', dataIndex: 'caption', ellipsis: true },
    { title: 'Page', dataIndex: 'page', width: 60 },
    {
      title: 'Status', key: 's', width: 150,
      render: (_, r) => (
        <Space size={4} wrap>
          <Tag color={r.confidence === 'high' ? 'green' : 'gold'}>{r.confidence === 'high' ? 'Exact name' : 'Name words'}</Tag>
          {r.hasImage && <Tag>Has image</Tag>}
        </Space>
      ),
    },
  ];

  return (
    <Modal
      open={open}
      title="Match Images from Catalogue PDF"
      width={980}
      onCancel={close}
      destroyOnClose
      maskClosable={false}
      footer={data ? [
        <Button key="b" onClick={reset}>Upload another PDF</Button>,
        <Button key="a" type="primary" loading={saving} disabled={!selected.length} onClick={handleApply}>
          Apply {selected.length} image{selected.length === 1 ? '' : 's'}
        </Button>,
      ] : [<Button key="c" onClick={close}>Cancel</Button>]}
    >
      {error && <Alert className="mb-3" type="error" showIcon message={error} closable onClose={() => setError('')} />}

      {!data && (
        <>
          <Alert
            className="mb-3"
            type="info"
            showIcon
            message="Products are matched by name to products already in the master. No new products are created."
            description="Each picture in the PDF is matched to the product name printed next to it. The PDF must hold product pictures as separate images with the name as text; a page that is one flattened picture cannot be split."
          />
          <Upload.Dragger accept=".pdf" maxCount={1} showUploadList={false} disabled={parsing} beforeUpload={handleFile}>
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p className="font-medium">{parsing ? 'Reading the PDF and matching names...' : 'Click or drag the catalogue PDF here'}</p>
            <p className="text-xs text-gray-400">.pdf, up to 60 MB</p>
          </Upload.Dragger>
        </>
      )}

      {data && (
        <>
          <div className="mb-3 flex flex-wrap gap-2 items-center text-sm">
            <span className="text-gray-500">{data.fileName}</span>
            <Tag>{data.imageCount} pictures in PDF</Tag>
            <Tag color="green">{data.matches.length} matched to a product</Tag>
            {data.unmatched > 0 && <Tag color="orange">{data.unmatched} with no matching product</Tag>}
            {data.ambiguous?.length > 0 && <Tag color="red">{data.ambiguous.length} skipped: name fits several products</Tag>}
          </div>
          <Table
            size="small"
            rowKey="productId"
            columns={columns}
            dataSource={data.matches}
            pagination={{ pageSize: 20, showSizeChanger: false }}
            scroll={{ y: 460 }}
            rowSelection={{ selectedRowKeys: selected, onChange: setSelected }}
            locale={{ emptyText: 'No picture in this PDF could be matched to an existing product name.' }}
          />
        </>
      )}
    </Modal>
  );
}
