import { useCallback, useEffect, useRef, useState } from 'react';
import fieldService from '../../services/fieldService.js';
import { batteryInfo, distanceKm, geoErrorMessage, geoSupported, rememberFix, secureContext } from '../../utils/fieldDevice.js';

/**
 * Live location while the Sales Executive web app is open, using the same
 * /me/tracking/ping endpoint as the mobile app.
 *
 * A browser cannot track in the background: when the tab is hidden or the screen is off,
 * the browser stops delivering positions. This hook therefore reports its real state
 * instead of pretending:
 *   off          not on duty (not punched in, or already punched out)
 *   starting     asking for permission / first fix
 *   live         a fix reached the server within the last 2 minutes
 *   waiting      on duty, no fresh fix yet (indoors, weak GPS)
 *   paused       app is in the background; resumes when reopened
 *   denied       location permission blocked (reported to the server as gps_off)
 *   unsupported  no GPS / not a secure page
 *   offline      fixes cannot reach the server right now
 */
const HEARTBEAT_MS = 60000;
const MOVE_KM = 0.05;

export default function useFieldTracking({ enabled, activeVisit }) {
  const [state, setState] = useState('off');
  const [lastFix, setLastFix] = useState(null);
  const [lastSentAt, setLastSentAt] = useState(null);
  const [error, setError] = useState('');
  const watchRef = useRef(null);
  const heartbeatRef = useRef(null);
  const sentRef = useRef({ at: 0, fix: null });
  const minGapRef = useRef(30000);
  const visitRef = useRef(activeVisit);
  const stoppedRef = useRef(true);
  visitRef.current = activeVisit;

  const stop = useCallback((next = 'off') => {
    if (watchRef.current != null && geoSupported()) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    clearInterval(heartbeatRef.current);
    heartbeatRef.current = null;
    stoppedRef.current = true;
    rememberFix(null);
    setState(next);
  }, []);

  const send = useCallback(async (fix, { force = false } = {}) => {
    const prev = sentRef.current;
    const moved = prev.fix ? distanceKm(prev.fix, fix) : Infinity;
    if (!force && Date.now() - prev.at < minGapRef.current && moved < MOVE_KM) return;
    sentRef.current = { at: Date.now(), fix };
    const visit = visitRef.current;
    try {
      const res = await fieldService.ping({
        location: fix,
        context: visit ? 'visit' : 'duty',
        ...(visit?.visitType === 'dealer' && visit.dealer ? { dealer: visit.dealer } : {}),
        ...(await batteryInfo()),
      });
      if (res?.success) {
        setLastSentAt(new Date());
        setState('live');
        setError('');
      }
    } catch (e) {
      if (e?.status === 409) { stop('off'); return; } // server says not on duty any more
      setState('offline');
      setError('Location could not be sent. It will retry automatically.');
      sentRef.current = { at: 0, fix: prev.fix }; // let the next fix go straight out
    }
  }, [stop]);

  const onFix = useCallback((pos) => {
    const fix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: Math.round(pos.coords.accuracy || 0),
      ...(Number.isFinite(pos.coords.speed) ? { speed: pos.coords.speed } : {}),
    };
    const at = new Date(pos.timestamp || Date.now());
    setLastFix({ ...fix, at });
    rememberFix({ ...fix, at });
    send(fix);
  }, [send]);

  const onError = useCallback(async (err) => {
    if (err?.code === 1) {
      setError(geoErrorMessage(err));
      stop('denied');
      // Tell the server, so the admin sees "location off" rather than a frozen dot.
      fieldService.ping({ status: 'gps_off' }).catch(() => {});
      return;
    }
    setState((s) => (s === 'live' ? s : 'waiting'));
    setError(geoErrorMessage(err));
  }, [stop]);

  const begin = useCallback(async () => {
    if (!secureContext() || !geoSupported()) { setError(geoErrorMessage()); setState('unsupported'); return; }
    try {
      const status = await fieldService.trackingStatus();
      if (!status?.data?.shouldTrack) { stop('off'); return; }
      minGapRef.current = Math.max(15, Number(status.data.minPingSeconds) || 30) * 1000;
    } catch {
      // Status unknown (offline): still collect fixes; pings will tell us.
    }
    if (watchRef.current != null) return;
    stoppedRef.current = false;
    setState('starting');
    watchRef.current = navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
    // A phone standing still may not report new positions; a heartbeat keeps "live" honest.
    clearInterval(heartbeatRef.current);
    heartbeatRef.current = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      navigator.geolocation.getCurrentPosition((pos) => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0) };
        setLastFix({ ...fix, at: new Date() });
        rememberFix({ ...fix, at: new Date() });
        send(fix, { force: true });
      }, onError, { enableHighAccuracy: true, maximumAge: 20000, timeout: 30000 });
    }, HEARTBEAT_MS);
  }, [onFix, onError, send, stop]);

  useEffect(() => {
    if (!enabled) { stop('off'); return undefined; }
    begin();
    const onVisibility = () => {
      if (stoppedRef.current && document.visibilityState === 'visible') { begin(); return; }
      if (document.visibilityState === 'hidden') setState((s) => (s === 'denied' || s === 'off' ? s : 'paused'));
      else { sentRef.current.at = 0; begin(); }
    };
    const onOnline = () => { sentRef.current.at = 0; };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      stop('off');
    };
  }, [enabled, begin, stop]);

  // "live" decays to "waiting" if nothing has reached the server for 2 minutes.
  useEffect(() => {
    if (state !== 'live') return undefined;
    const t = setInterval(() => {
      if (lastSentAt && Date.now() - lastSentAt.getTime() > 120000) setState('waiting');
    }, 15000);
    return () => clearInterval(t);
  }, [state, lastSentAt]);

  return { state, lastFix, lastSentAt, error, restart: begin };
}

export const TRACKING_LABEL = {
  off: { text: 'Not tracking', color: 'default' },
  starting: { text: 'Starting GPS…', color: 'processing' },
  live: { text: 'Location live', color: 'green' },
  waiting: { text: 'Waiting for GPS', color: 'gold' },
  paused: { text: 'Paused (app in background)', color: 'gold' },
  denied: { text: 'Location blocked', color: 'red' },
  unsupported: { text: 'Location unavailable', color: 'red' },
  offline: { text: 'Offline, retrying', color: 'orange' },
};
