import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Spin, Tabs } from 'antd';
import { PrinterOutlined, SettingOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import api from '../../config/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import stickerService from '../../services/stickerService.js';
import { findPrinter, NOT_RUNNING_MESSAGE } from '../../utils/zebraBrowserPrint.js';
import { DEFAULT_STICKER_SIZE, DEFAULT_DPI, DEFAULT_QR_BASE_URL } from '../../utils/stickerZpl.js';
import PrintStickerTab from './PrintStickerTab.jsx';
import LabelSettingTab from './LabelSettingTab.jsx';
import PrinterSetupHelp from './PrinterSetupHelp.jsx';

const FALLBACK_SETTINGS = {
  defaultSize: DEFAULT_STICKER_SIZE, printerName: '', dpi: DEFAULT_DPI, showPriceDefault: true, qrBaseUrl: DEFAULT_QR_BASE_URL,
  darkness: null, speed: null, isDefault: true, branchSelected: false,
};

/**
 * /sticker-print. Open with ?productId=<id> (or ?productIds=a,b) to start with those products ticked.
 */
export default function StickerPrintPage() {
  const { hasAnyPermission, hasPermission, activeBranch } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState('print');
  const [settings, setSettings] = useState(null);
  const [settingsError, setSettingsError] = useState('');
  const [printer, setPrinter] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [printerState, setPrinterState] = useState('checking');
  const [helpOpen, setHelpOpen] = useState(false);
  const [incoming, setIncoming] = useState(null);

  const canPrint = hasAnyPermission(['products.update', 'grn.entry']);
  const canEditSettings = hasPermission('products.update');

  const loadSettings = useCallback(async () => {
    setSettingsError('');
    try {
      const res = await stickerService.getSettings();
      setSettings({ ...FALLBACK_SETTINGS, ...res.data });
    } catch (error) {
      setSettingsError(error.message || 'Label settings could not be loaded; defaults are in use.');
      setSettings(FALLBACK_SETTINGS);
    }
  }, []);

  /** Looks for the Zebra. Resolves with the printer, or throws a message for the user. */
  const refreshPrinter = useCallback(async (preferred) => {
    setPrinterState('checking');
    try {
      const found = await findPrinter(preferred ?? settings?.printerName ?? '');
      setPrinters(found.printers);
      setPrinter(found.printer);
      if (!found.printer) {
        setPrinterState('no-printer');
        throw new Error('Zebra Browser Print is running but sees no printer. Switch the printer on, check the USB cable and press Refresh.');
      }
      setPrinterState('connected');
      return found.printer;
    } catch (error) {
      if (error.code === 'BROWSER_PRINT_UNAVAILABLE') {
        setPrinter(null); setPrinters([]); setPrinterState('not-running');
        throw new Error(NOT_RUNNING_MESSAGE);
      }
      throw error;
    }
  }, [settings?.printerName]);

  useEffect(() => { loadSettings(); }, [loadSettings, activeBranch?._id]);
  useEffect(() => { if (settings) refreshPrinter().catch(() => {}); }, [settings?.printerName]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deep link from the Product page: /sticker-print?productId=...
  useEffect(() => {
    const ids = [...new Set([params.get('productId'), ...(params.get('productIds') || '').split(',')].filter(Boolean))].slice(0, 50);
    if (!ids.length) return;
    Promise.all(ids.map((id) => api.get(`/products/${id}`).then((r) => r.data).catch(() => null)))
      .then((list) => { const products = list.filter(Boolean); if (products.length) { setIncoming({ products, at: Date.now() }); setTab('print'); } });
  }, [params]);

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Sticker Print</h1>
          <p className="text-sm text-gray-500 mt-0.5">Product stickers with QR code for the Zebra label printer</p>
        </div>
        <Button icon={<QuestionCircleOutlined />} onClick={() => setHelpOpen(true)}>Printer Setup Help</Button>
      </div>

      {settingsError && <Alert type="warning" showIcon className="mb-3" message={settingsError} action={<Button size="small" onClick={loadSettings}>Retry</Button>} />}
      {printerState === 'not-running' && (
        <Alert type="error" showIcon className="mb-3" message={NOT_RUNNING_MESSAGE}
          description="Download ZPL and Browser Print still work without it."
          action={<Button size="small" onClick={() => setHelpOpen(true)}>How to set up</Button>} />
      )}

      {!settings ? (
        <div className="flex justify-center py-20"><Spin size="large" /></div>
      ) : (
        <Tabs activeKey={tab} onChange={setTab} items={[
          {
            key: 'print', label: <span><PrinterOutlined /> Print Sticker</span>,
            children: <PrintStickerTab settings={settings} printer={printer} printerState={printerState} onRefreshPrinter={refreshPrinter} canPrint={canPrint} canEditPrice={hasPermission('products.update')} incoming={incoming} />,
          },
          {
            key: 'settings', label: <span><SettingOutlined /> Label Setting</span>,
            children: <LabelSettingTab settings={settings} onSaved={(s) => setSettings({ ...FALLBACK_SETTINGS, ...s })} printers={printers}
              onRefreshPrinter={refreshPrinter} canEdit={canEditSettings} branchName={activeBranch?.name} />,
          },
        ]} />
      )}
      <PrinterSetupHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
