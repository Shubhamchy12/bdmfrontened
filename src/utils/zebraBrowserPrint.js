/**
 * Zebra Browser Print, without the vendor SDK file.
 *
 * Browser Print is a small program Zebra provides for Windows/Mac. It runs on the user's own
 * computer and listens on http://127.0.0.1:9100 (and https on 9101). The vendor's
 * BrowserPrint-x.js only wraps three HTTP calls, so they are made directly here:
 *
 *   GET  /available   printers it can see
 *   GET  /default     the default printer
 *   POST /write       { device, data } sends raw ZPL to a printer
 *
 * Every call has a short timeout, so a closed Browser Print gives a clear error instead of a
 * page that hangs. Nothing here talks to our backend.
 */

const BASES = ['http://127.0.0.1:9100', 'https://127.0.0.1:9101'];
const TIMEOUT_MS = 3500;

export const NOT_RUNNING_MESSAGE = 'Printer connect nahi hai. Zebra Browser Print chalu karo. (Printer is not connected. Start Zebra Browser Print.)';

let workingBase = null;

async function call(path, { method = 'GET', body, timeout = TIMEOUT_MS } = {}) {
  const bases = workingBase ? [workingBase, ...BASES.filter((b) => b !== workingBase)] : BASES;
  let lastError = null;
  // Each address is tried twice when the connection itself fails (not on a timeout): a kept-alive
  // connection to a Browser Print that was just restarted fails once and then works.
  const attempts = bases.flatMap((base) => [base, base]);
  for (let i = 0; i < attempts.length; i++) {
    const base = attempts[i];
    if (i % 2 === 1 && lastError?.name === 'AbortError') continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(`${base}${path}`, {
        method,
        // text/plain keeps the request "simple", so the browser does not send a CORS preflight
        // that Browser Print may not answer.
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) throw new Error(text || `Browser Print answered ${response.status}`);
      workingBase = base;
      return text;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  const reason = lastError?.name === 'AbortError' ? 'no answer' : lastError?.message || 'unreachable';
  throw Object.assign(new Error(NOT_RUNNING_MESSAGE), { code: 'BROWSER_PRINT_UNAVAILABLE', reason });
}

const parseJson = (text) => { try { return JSON.parse(text); } catch { return null; } };
const asDevice = (d) => (d && d.uid ? { name: d.name || d.uid, uid: d.uid, connection: d.connection || '', deviceType: d.deviceType || 'printer', provider: d.provider || '', manufacturer: d.manufacturer || '', version: d.version || 0 } : null);

/** All printers Browser Print can see. Throws NOT_RUNNING_MESSAGE when it is not running. */
export async function listPrinters() {
  const data = parseJson(await call('/available'));
  const list = Array.isArray(data?.printer) ? data.printer : Array.isArray(data) ? data : [];
  return list.map(asDevice).filter(Boolean);
}

export async function getDefaultPrinter() {
  const text = await call('/default?type=printer');
  return asDevice(parseJson(text));
}

/**
 * Finds the printer to use: the one named in the settings, else the default, else the first
 * Zebra in the list. Returns null when Browser Print runs but sees no printer.
 */
export async function findPrinter(preferredName = '') {
  const printers = await listPrinters();
  if (preferredName) {
    const named = printers.find((p) => p.name === preferredName || p.uid === preferredName);
    if (named) return { printer: named, printers };
  }
  let fallback = null;
  try { fallback = await getDefaultPrinter(); } catch { /* use the list */ }
  return { printer: fallback || printers[0] || null, printers };
}

/** Sends raw ZPL. Resolves when Browser Print has accepted the job. */
export async function sendZpl(printer, zpl) {
  if (!printer) throw Object.assign(new Error('No Zebra printer found. Switch the printer on, connect the USB cable and press Refresh.'), { code: 'NO_PRINTER' });
  await call('/write', { method: 'POST', body: { device: printer, data: zpl }, timeout: 15000 });
}
