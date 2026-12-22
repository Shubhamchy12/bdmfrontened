import { Modal, Steps, Alert, Typography } from 'antd';

const { Paragraph, Text } = Typography;

/** One-page setup guide for the Zebra ZD421, opened from the Sticker Print page. */
export default function PrinterSetupHelp({ open, onClose }) {
  return (
    <Modal open={open} onCancel={onClose} onOk={onClose} okText="Close" cancelButtonProps={{ style: { display: 'none' } }} width={760} title="Printer Setup Help (Zebra ZD421)">
      <Alert
        type="info"
        showIcon
        className="mb-4"
        message="Stickers are sent straight to the Zebra through Zebra Browser Print, a free Zebra program that runs on the computer the printer is plugged into."
      />
      <Typography>
        <h4 className="font-semibold mb-2">1. Install Zebra Browser Print (one time, per computer)</h4>
        <Steps direction="vertical" size="small" current={-1} items={[
          { title: 'Download', description: <>Search for <Text strong>&quot;Zebra Browser Print&quot;</Text> on zebra.com (Support &gt; Software &gt; Browser Print) and download the Windows installer.</> },
          { title: 'Install and start it', description: 'Run the installer. A small Zebra icon appears in the system tray (bottom right, near the clock). It must be running whenever you print.' },
          { title: 'Allow this website', description: 'The first time you print, Browser Print asks whether this website may use the printer. Click Yes / Allow.' },
          { title: 'Check', description: <>Open this page and press <Text strong>Refresh</Text> next to the printer status. It should turn green and show the printer name.</> },
        ]} />

        <h4 className="font-semibold mt-4 mb-2">2. Connect and load the roll</h4>
        <Steps direction="vertical" size="small" current={-1} items={[
          { title: 'Connect', description: 'Plug in the USB cable and power. Install the Zebra driver if Windows asks (ZDesigner driver from zebra.com).' },
          { title: 'Open the printer', description: 'Pull the two yellow release latches towards you and lift the lid.' },
          { title: 'Load the roll', description: 'Put the label roll on the holder with the labels facing UP. Push the media guides in so they just touch the roll edges (not tight).' },
          { title: 'Feed the labels', description: 'Pull the label liner over the front of the printer, under the guides and over the black roller. Close the lid until both sides click.' },
        ]} />

        <h4 className="font-semibold mt-4 mb-2">3. Calibrate (after every new roll or label size)</h4>
        <Paragraph>
          With the printer ON and idle, <Text strong>press and hold PAUSE + CANCEL together for 2 seconds</Text>. The printer feeds a few labels and measures the gap between them.
          If your model has only a FEED button: hold FEED until the status light flashes twice, then release. It feeds labels and stops on the gap.
        </Paragraph>
        <Paragraph>
          Calibrate again whenever you change between 40x60, 25x50 and 20x30 rolls, otherwise the print starts in the wrong place on the label.
        </Paragraph>

        <h4 className="font-semibold mt-4 mb-2">4. Test</h4>
        <Paragraph>
          On the Print Sticker tab press <Text strong>Test Print</Text>. It prints one sticker for the demo product BDM-4148-CL. Scan its QR code with a phone camera: it should open
          {' '}<Text code>https://bdmtiles.com/product/BDM-4148-CL</Text>.
        </Paragraph>

        <h4 className="font-semibold mt-4 mb-2">If it does not print</h4>
        <ul className="list-disc pl-5 text-sm space-y-1">
          <li><Text strong>&quot;Printer connect nahi hai&quot;</Text>: Browser Print is not running. Start it from the Start menu and press Refresh.</li>
          <li>Status green but nothing prints: check the printer light. Red/flashing means the lid is open, the roll is empty or labels are jammed.</li>
          <li>Print is too light or too dark: change <Text strong>Darkness</Text> in Label Setting (try 15 to 22).</li>
          <li>Print starts in the middle of a label: calibrate (step 3).</li>
          <li>Printer is 300 dpi (ZD421-300): set <Text strong>DPI = 300</Text> in Label Setting, otherwise stickers print too small.</li>
          <li>Still stuck: use <Text strong>Download ZPL</Text> (the file can be sent with Zebra Setup Utilities) or <Text strong>Browser Print</Text> (normal print dialog) as a backup.</li>
        </ul>
      </Typography>
    </Modal>
  );
}
