// Latitude / longitude from a pasted Google Maps link or "LAT, LNG".
// Full links are read in the browser; short links (maps.app.goo.gl) are followed by the
// backend (POST /quotations/resolve-location), since the browser cannot read their redirect.
import api from '../config/api.js';

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PATTERNS = [
  new RegExp(`!3d${NUM}!4d${NUM}`),                       // exact place pin
  new RegExp(`@${NUM},${NUM}`),                           // map centre
  new RegExp(`[?&](?:q|query|ll|destination|center|daddr|sll)=${NUM},\\s*${NUM}`),
  new RegExp(`/place/${NUM},\\s*${NUM}`),
  new RegExp(`/dir/[^/]*/${NUM},\\s*${NUM}`),
];
const PLAIN = new RegExp(`^\\s*${NUM}\\s*[,;\\s]\\s*${NUM}\\s*$`);

const point = (lat, lng) => {
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  if (a === 0 && b === 0) return null;
  return { lat: Math.round(a * 1e6) / 1e6, lng: Math.round(b * 1e6) / 1e6 };
};

export function parseMapLocation(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  const plain = text.match(PLAIN);
  if (plain) return point(plain[1], plain[2]);
  let decoded = text;
  try { decoded = decodeURIComponent(text); } catch { /* keep raw */ }
  for (const source of [text, decoded]) {
    for (const pattern of PATTERNS) {
      const match = source.match(pattern);
      if (match) {
        const found = point(match[1], match[2]);
        if (found) return found;
      }
    }
  }
  return null;
}

/** { lat, lng } or throws with a message the page can show. */
export async function resolveMapLocation(input) {
  const local = parseMapLocation(input);
  if (local) return local;
  const response = await api.post('/quotations/resolve-location', { location: String(input || '').trim() }, { silent: true });
  const data = response?.data || {};
  if (data.ok && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lng))) {
    return { lat: Number(data.lat), lng: Number(data.lng) };
  }
  throw new Error(data.message || 'Link se location nahi mili.');
}
