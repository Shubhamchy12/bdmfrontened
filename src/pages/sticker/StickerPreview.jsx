import { QRCode } from 'antd';

/**
 * Draws a sticker from the shared layout (utils/stickerZpl.js buildLayout), so the screen shows
 * the same lines, positions and sizes the Zebra prints.
 *
 * Coordinates are printer dots. Text is drawn in SVG with `textLength`, which stretches or
 * squeezes it to exactly the width the printer will use, so a line that fits on screen fits
 * on the label. The QR code is antd's QRCode (same content, error level M as the printer).
 *
 *   mode="screen"  sized in pixels (scale = pixels per dot)
 *   mode="print"   sized in millimetres for the browser-print backup
 */
const FONT = "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif";

export default function StickerPreview({ layout, mode = 'screen', scale = 1, widthMm, heightMm, showBorder = true }) {
  if (!layout) return null;
  const { widthDots, heightDots, items } = layout;
  const mmPerDot = 25.4 / layout.dpi;
  const size = mode === 'print'
    ? { width: `${widthMm}mm`, height: `${heightMm}mm` }
    : { width: widthDots * scale, height: heightDots * scale };
  const unit = (dots) => (mode === 'print' ? `${(dots * mmPerDot).toFixed(3)}mm` : dots * scale);
  const qr = items.find((i) => i.kind === 'qr');

  return (
    <div
      className="sticker-label"
      style={{
        ...size, position: 'relative', background: '#fff', overflow: 'hidden', boxSizing: 'border-box',
        ...(showBorder ? { boxShadow: '0 0 0 1px #d9d9d9', borderRadius: mode === 'print' ? 0 : 6 } : {}),
      }}
    >
      <svg viewBox={`0 0 ${widthDots} ${heightDots}`} width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-label="Sticker preview">
        {items.filter((i) => i.kind === 'text').map((item) => (
          <text
            key={item.id}
            x={item.x}
            // ^FO is the top of the character cell; the baseline sits ~0.8 of h below it and a
            // capital letter is ~0.78 h tall, which for this font family is font-size ~1.08 h.
            y={item.y + item.h * 0.8}
            fontSize={item.h * 1.08}
            fontFamily={FONT}
            fontWeight={item.bold ? 800 : 700}
            textLength={item.widthDots}
            lengthAdjust="spacingAndGlyphs"
            fill="#000"
          >
            {item.text}
          </text>
        ))}
      </svg>
      {qr && (
        <div style={{ position: 'absolute', left: unit(qr.x), top: unit(qr.y), width: unit(qr.sizeDots), height: unit(qr.sizeDots) }} className="sticker-qr">
          <QRCode
            value={qr.data}
            type="svg"
            errorLevel="M"
            bordered={false}
            size={mode === 'print' ? 256 : Math.max(32, Math.round(qr.sizeDots * scale))}
            color="#000"
            bgColor="#fff"
            style={{ padding: 0, width: '100%', height: '100%' }}
          />
        </div>
      )}
    </div>
  );
}
