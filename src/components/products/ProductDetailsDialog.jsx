// Product details, shown with Product Master's own view (ProductViewModal) so both screens
// display the same fields and layout. Loaded lazily by the quotation product browser.
//
// Like Product Master: the row data shows at once, then GET /products/:id fills in the full
// document. Sales executives see only the columns the owner allowed (same setting and
// masking as Product Master). The view is read-only here: no edit or download.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ProductViewModal, LOCKED_COLUMNS } from '../../pages/masters/productManagement/ProductManagement.jsx';
import { productApi, toPageProduct } from '../../pages/masters/productManagement/productApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import api from '../../config/api.js';
import '../../pages/masters/productManagement/productManagement.css';

const ProductDetailsDialog = ({ product, onClose }) => {
  const { user } = useAuth();
  const productId = product?._id || product?.id;
  const [view, setView] = useState(() => (product ? toPageProduct(product) : null));
  const [loading, setLoading] = useState(Boolean(productId));

  const isSalesExec = user?.role === 'sales_executive';
  const [seColumns, setSeColumns] = useState(null);
  useEffect(() => {
    if (!isSalesExec) return undefined;
    let cancelled = false;
    api.get('/products/sales-executive-columns', { silent: true })
      .then((res) => { if (!cancelled) setSeColumns(res?.data?.columns || res?.columns || LOCKED_COLUMNS); })
      .catch(() => { if (!cancelled) setSeColumns(LOCKED_COLUMNS); });
    return () => { cancelled = true; };
  }, [isSalesExec]);
  const allowedColumns = useMemo(
    () => (isSalesExec ? new Set([...(seColumns || []), ...LOCKED_COLUMNS]) : null),
    [isSalesExec, seColumns],
  );

  useEffect(() => {
    setView(product ? toPageProduct(product) : null);
    if (!productId) { setLoading(false); return undefined; }
    let cancelled = false;
    setLoading(true);
    productApi.get(productId)
      .then((res) => { if (!cancelled && res?.data?._id) setView(res.data); })
      .catch(() => { /* keep showing the row data */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [productId]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;
  // Rendered on <body> above the browser's Ant Design modal (z-index 1000). `pm-root` carries
  // the Product Master styles the view relies on.
  return createPortal(
    <div className="pm-root" style={{ position: 'relative', zIndex: 1100 }}>
      <ProductViewModal
        product={view}
        loading={loading}
        onClose={onClose}
        onEdit={() => {}}
        canEdit={false}
        canExport={false}
        allowedColumns={allowedColumns}
      />
    </div>,
    document.body,
  );
};

export default ProductDetailsDialog;
