import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatKm } from '../../utils/fieldDevice.js';

/**
 * OpenStreetMap view of a field day (or of a team's latest positions).
 *
 * Props
 *   trail       [{ lat, lng, at, kind }]   every fix of the day in time order
 *   visits      fieldVisitView rows          numbered markers + leg labels
 *   attendance  { punchIn, punchInLocation, punchOut, punchOutLocation }
 *   points      [{ id, lat, lng, label, color, sub }]  free markers (team live view)
 *   last        { lat, lng, at, stale }      latest known position
 */
const OSM_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const has = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));
const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');
const STATUS_COLOR = { completed: '#16a34a', checked_in: '#f97316', missed: '#dc2626', cancelled: '#6b7280' };

const badge = (text, bg, fg = '#fff') => L.divIcon({
  className: 'field-map-badge',
  html: `<div style="background:${bg};color:${fg};width:26px;height:26px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;font:600 12px/1 sans-serif">${text}</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    const valid = points.filter(has);
    if (!valid.length) return;
    if (valid.length === 1) { map.setView([valid[0].lat, valid[0].lng], 15); return; }
    map.fitBounds(L.latLngBounds(valid.map((p) => [p.lat, p.lng])), { padding: [30, 30], maxZoom: 16 });
  }, [map, points]);
  return null;
}

export default function FieldMap({ trail = [], visits = [], attendance = null, points = [], last = null, height = 360, className = '' }) {
  const start = attendance?.punchIn && has(attendance.punchInLocation) ? attendance.punchInLocation : null;
  const end = attendance?.punchOut && has(attendance.punchOutLocation) ? attendance.punchOutLocation : null;
  const visitPoints = visits.filter((v) => has(v.checkInLocation));

  // Legs between consecutive stops: start -> visit 1 -> visit 2 ... -> end.
  const legs = useMemo(() => {
    const out = [];
    visitPoints.forEach((v) => {
      if (v.leg && Number.isFinite(Number(v.leg.fromLat))) {
        out.push({ key: v._id, from: { lat: v.leg.fromLat, lng: v.leg.fromLng }, to: v.checkInLocation, km: v.leg.distanceKm });
      }
    });
    if (end && visitPoints.length) {
      const lastVisit = visitPoints[visitPoints.length - 1];
      const from = has(lastVisit.checkOutLocation) ? lastVisit.checkOutLocation : lastVisit.checkInLocation;
      const R = 6371;
      const toRad = (d) => (d * Math.PI) / 180;
      const dLat = toRad(end.lat - from.lat); const dLng = toRad(end.lng - from.lng);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(from.lat)) * Math.cos(toRad(end.lat)) * Math.sin(dLng / 2) ** 2;
      out.push({ key: 'end', from, to: end, km: 2 * R * Math.asin(Math.sqrt(h)) });
    }
    return out;
  }, [visitPoints, end]);

  const all = useMemo(() => [
    ...trail, ...visitPoints.map((v) => v.checkInLocation), ...points, ...(start ? [start] : []), ...(end ? [end] : []), ...(has(last) ? [last] : []),
  ], [trail, visitPoints, points, start, end, last]);

  const center = all.find(has) || { lat: 20.5937, lng: 78.9629 }; // India
  const trailLine = trail.filter(has).map((p) => [p.lat, p.lng]);

  return (
    <div className={`overflow-hidden rounded-lg border border-gray-200 ${className}`} style={{ height }}>
      <MapContainer center={[center.lat, center.lng]} zoom={all.some(has) ? 13 : 5} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        <FitBounds points={all} />

        {trailLine.length > 1 && <Polyline positions={trailLine} pathOptions={{ color: '#2563eb', weight: 3, opacity: 0.55 }} />}

        {legs.map((leg) => (
          <Polyline key={`leg-${leg.key}`} positions={[[leg.from.lat, leg.from.lng], [leg.to.lat, leg.to.lng]]} pathOptions={{ color: '#f97316', weight: 2, dashArray: '6 6' }}>
            <Tooltip permanent direction="center" className="field-leg-label" opacity={0.9}>{formatKm(leg.km)}</Tooltip>
          </Polyline>
        ))}

        {start && (
          <Marker position={[start.lat, start.lng]} icon={badge('S', '#16a34a')}>
            <Popup><b>Day start</b><br />{time(attendance.punchIn)}{start.address ? <><br />{start.address}</> : null}</Popup>
          </Marker>
        )}

        {visitPoints.map((v, i) => (
          <Marker key={v._id} position={[v.checkInLocation.lat, v.checkInLocation.lng]} icon={badge(String(i + 1), STATUS_COLOR[v.status] || '#2563eb')}>
            <Popup>
              <div style={{ minWidth: 180 }}>
                <b>{i + 1}. {v.dealerName || v.target?.name}</b> <span style={{ color: '#888' }}>({v.visitType})</span><br />
                {time(v.checkInAt)}{v.checkOutAt ? ` - ${time(v.checkOutAt)}` : ' (in progress)'}{v.durationMinutes ? ` · ${v.durationMinutes} min` : ''}<br />
                {v.placeAddress ? <>{v.placeAddress}{v.placePincode ? ` - ${v.placePincode}` : ''}<br /></> : null}
                {v.leg?.distanceKm != null ? <>From {v.leg.fromLabel || 'previous point'}: <b>{formatKm(v.leg.distanceKm)}</b><br /></> : null}
                GPS {Number(v.checkInLocation.lat).toFixed(5)}, {Number(v.checkInLocation.lng).toFixed(5)}
                {v.checkInLocation.accuracy ? ` (±${Math.round(v.checkInLocation.accuracy)} m)` : ''}
                {v.status === 'missed' && <><br /><span style={{ color: '#dc2626' }}>Missed: {v.missedReason}</span></>}
              </div>
            </Popup>
          </Marker>
        ))}

        {end && (
          <Marker position={[end.lat, end.lng]} icon={badge('E', '#111827')}>
            <Popup><b>Day end</b><br />{time(attendance.punchOut)}{end.address ? <><br />{end.address}</> : null}</Popup>
          </Marker>
        )}

        {points.filter(has).map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: p.color || '#2563eb', fillOpacity: 0.95 }}>
            <Tooltip direction="top" offset={[0, -8]}>{p.label}</Tooltip>
            {p.sub && <Popup><b>{p.label}</b><br />{p.sub}</Popup>}
          </CircleMarker>
        ))}

        {has(last) && (
          <CircleMarker center={[last.lat, last.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: last.stale ? '#9ca3af' : '#2563eb', fillOpacity: 1 }}>
            <Tooltip direction="top" offset={[0, -8]}>{last.stale ? 'Last known position' : 'Current position'} · {time(last.at)}</Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
