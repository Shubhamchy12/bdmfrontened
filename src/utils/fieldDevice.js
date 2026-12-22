// Browser capabilities the Sales Executive web app depends on: GPS, camera, network.
// Every failure is turned into a sentence an executive in the field can act on.

export const geoSupported = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;
// Browsers only give location and camera to secure pages (https, or localhost in development).
export const secureContext = () => typeof window === 'undefined' || window.isSecureContext !== false;

const GEO_ERRORS = {
  1: 'Location permission is blocked. Allow location for this site in your browser settings, then try again.',
  2: 'Your location could not be found. Turn on GPS / Location on the phone and step outside if you are indoors.',
  3: 'Getting your location took too long. Check that GPS is on and try again.',
};

export function geoErrorMessage(error) {
  if (!secureContext()) return 'Location only works on a secure (https) address. Ask your admin to open the app over https.';
  if (!geoSupported()) return 'This browser cannot share location. Use Chrome or Safari on your phone.';
  return GEO_ERRORS[error?.code] || error?.message || 'Location is not available.';
}

/** Current permission state: 'granted' | 'denied' | 'prompt' | 'unknown'. */
export async function geoPermission() {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state;
  } catch {
    return 'unknown';
  }
}

/**
 * One fresh GPS fix. Resolves { lat, lng, accuracy, at } or rejects with a readable Error.
 * `maximumAge: 0` by default, because check-ins and punches must not reuse a stale position.
 */
// Latest fix delivered by the live-tracking watch (useFieldTracking). Chrome does not answer a
// one-off "fresh fix" request (maximumAge 0) while a watch is running, so check-ins and
// punches reuse the watch's fix when it is recent instead of waiting for a timeout.
let watchedFix = null;
export const rememberFix = (fix) => { watchedFix = fix ? { ...fix, at: fix.at ? new Date(fix.at) : new Date() } : null; };
const watchedFixWithin = (ms) => (watchedFix && Date.now() - watchedFix.at.getTime() <= ms ? watchedFix : null);

export function getPosition({ timeout = 25000, maximumAge = 0, highAccuracy = true } = {}) {
  return new Promise((resolve, reject) => {
    if (!secureContext() || !geoSupported()) { reject(new Error(geoErrorMessage())); return; }
    // A fix the watch delivered in the last 15 s is the current position.
    const live = watchedFixWithin(Math.max(15000, maximumAge));
    if (live) { resolve({ ...live }); return; }
    // A standing phone gets no new watch fixes. With a recent one in hand, try a fresh fix
    // briefly and then use it, instead of making the executive wait the full timeout.
    if (watchedFixWithin(120000)) timeout = Math.min(timeout, 5000);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 0),
        at: new Date(pos.timestamp || Date.now()),
      }),
      (error) => {
        // Timed out while a watch is running: its fix from the last 2 minutes is still good.
        const recent = error?.code === 3 ? watchedFixWithin(120000) : null;
        if (recent) { resolve({ ...recent }); return; }
        reject(Object.assign(new Error(geoErrorMessage(error)), { code: error?.code }));
      },
      { enableHighAccuracy: highAccuracy, timeout, maximumAge },
    );
  });
}

/** Straight-line distance in km (same formula as the server). */
export function distanceKm(a, b) {
  if (!a || !b) return 0;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const formatKm = (km) => {
  const value = Number(km) || 0;
  return value < 1 ? `${Math.round(value * 1000)} m` : `${value.toFixed(value < 10 ? 2 : 1)} km`;
};

export const cameraSupported = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/** Shrink a photo before upload: max side `maxSide` px, JPEG. Returns a File. */
export async function compressImage(blob, { maxSide = 1280, quality = 0.82, name = 'photo.jpg' } = {}) {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    return new File([out || blob], name, { type: 'image/jpeg' });
  } catch {
    return blob instanceof File ? blob : new File([blob], name, { type: blob.type || 'image/jpeg' });
  }
}

/** True when the request never reached the server (offline, timeout, DNS...). */
export const isNetworkError = (error) => !error?.status && (
  ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)
  || /network|timeout|failed to fetch|cannot reach|offline/i.test(String(error?.message || error))
);

/**
 * Retry a write that is safe to repeat (it carries an idempotency key), but only for
 * network failures. A server answer (400/409/422...) is final and is returned to the caller.
 */
export async function retryNetwork(fn, { attempts = 3, delayMs = 1500 } = {}) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isNetworkError(error) || i === attempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * (i + 1)));
    }
  }
  throw lastError;
}

export const newRef = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Battery level 0-100 and charging flag, when the browser exposes them (Chrome/Android). */
export async function batteryInfo() {
  try {
    if (!navigator.getBattery) return {};
    const b = await navigator.getBattery();
    return { battery: Math.round(b.level * 100), charging: b.charging === true };
  } catch {
    return {};
  }
}
