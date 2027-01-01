import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Pane, Polyline, useMap } from 'react-leaflet';
import L from '../lib/leafletGuards';
import { FIT_ZOOM_EVENT } from '../lib/useFitToScreen';
import { stopPinState } from '../lib/tripLegs';
import { USER_DOT_PANE, USER_DOT_PANE_Z } from '../lib/userDot';
import FullScreenMap, { FullScreenView } from './FullScreenMap';
import 'leaflet/dist/leaflet.css';

// Onboarding's first check-in map (2026-12-06): the trip's stops as
// numbered pins (the same pins as the planner's map, PlanMap.jsx), your
// you-are-here dot when there's a fix, and the road route to stop 1 when
// directions came back. Without a fix it's the map and the stops, nothing
// missing. It has the trip maps' full-screen button (FullScreenMap.jsx,
// owner 2026-12-16): the same map over the whole screen, every numbered
// stop and you in view.

// Satellite basemap with the place-labels overlay, as on the Itinerary.
const SAT_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
};
const LABELS_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Place labels &copy; Esri',
};
const ROUTE_BLUE = '#2b7fff';
// Kept objects, so the line's style is never set again on a re-render.
const HALO_LINE = { color: '#ffffff', weight: 8, opacity: 0.55 };
const ROUTE_LINE = { color: ROUTE_BLUE, weight: 4, opacity: 0.95 };

// Made once each: a new icon object makes Leaflet draw the pin again, and
// this map re-renders on every GPS fix (owner, 2026-12-16: the pins were
// redrawn 32 times and the blue dot 16 times in 10 s of drift).
// done: checked in there, so the pin is green; blue until then, like every
// itinerary pin (tripLegs.js stopPinState, owner 2027-01-01).
const ICONS = new Map();
const numberedIcon = (n, done = false) => {
  const key = `${n}:${done ? 1 : 0}`;
  if (!ICONS.has(key)) ICONS.set(key, L.divIcon({ className: '', html: `<div class="route-map-num ${stopPinState(done)}">${n}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }));
  return ICONS.get(key);
};
// The iOS blue dot, as on the onboarding pitch's map (ux-3.css).
let YOU_ICON = null;
const youIcon = () => {
  if (!YOU_ICON) {
    YOU_ICON = L.divIcon({
      className: 'oo-you-are-here',
      html: '<span class="oo-you-are-here-halo"></span><span class="oo-you-are-here-dot"></span>',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
  }
  return YOU_ICON;
};

// steady (onboarding, owner 2026-12-16): framed once as the step opens,
// and again only when the stops change: never on a GPS fix, and not when
// the road route arrives, so the map never pans or re-zooms while you look
// at it. The frame is where you were then and stop 1, or every stop with
// no fix yet. One exception: when the first fix comes after a frame that
// didn't have you in it, it frames once more to include you, then stays.
// Elsewhere (the Itinerary +): framed again whenever the points change
// (your fix, the route), as before.
function Frame({ points, frameKey, withUser, steady }) {
  const map = useMap();
  const framed = useRef({ key: null, withUser: false, late: false });
  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    // The onboarding's fit-to-screen zoom changed: re-read the box.
    const resize = () => map.invalidateSize();
    window.addEventListener(FIT_ZOOM_EVENT, resize);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener(FIT_ZOOM_EVENT, resize);
    };
  }, [map]);
  useEffect(() => {
    const f = framed.current;
    const fresh = f.key !== frameKey;
    const lateFix = steady && !fresh && withUser && !f.withUser && !f.late;
    if (!fresh && !lateFix) return;
    framed.current = { key: frameKey, withUser, late: f.late || lateFix };
    if (points.length === 1) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [36, 36] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, frameKey, withUser]);
  return null;
}

// stops: the trip's stops in visit order. origin: { lat, lng } or null.
// path: the route to stop 1 as [[lat, lng], ...], or null.
// The blue dot follows your fix in place (the same marker moved, never made
// again); the pins and the route line are kept for the same stops and path.
// steady: onboarding's framing (see Frame). claimedMap: the places you've
// checked in ({ [id]: true }), whose pins are green.
export default function OnboardingFirstStopMap({ stops = [], origin = null, path = null, steady = false, claimedMap = null }) {
  const first = stops[0];
  const stopsKey = stops.map((s) => `${s.id}|${s.lat},${s.lng}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pins = useMemo(() => stops.map((s, i) => ({ id: s.id, name: s.name, n: i + 1, at: [s.lat, s.lng] })), [stopsKey]);
  const frame = [
    ...(origin ? [[origin.lat, origin.lng]] : []),
    // Elsewhere the route is framed too, as before.
    ...(!steady && path?.length ? path : []),
    ...(origin && first ? [[first.lat, first.lng]] : stops.map((s) => [s.lat, s.lng])),
  ];
  const frameKey = steady ? stopsKey : frame.map((p) => `${p[0]},${p[1]}`).join(';');
  const pathKey = path?.length > 1 ? path.map((p) => `${p[0]},${p[1]}`).join(';') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const line = useMemo(() => (pathKey ? path : null), [pathKey]);
  const lat = origin?.lat;
  const lng = origin?.lng;
  const here = useMemo(() => (Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null), [lat, lng]);
  const label = first ? `Map of ${first.name}, your first stop${origin ? ', and where you are' : ''}` : 'Map';
  // Full screen shows every stop, and you when there's a fix.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => [...(here ? [here] : []), ...pins.map((p) => p.at)], [here, pins]);
  return (
    <FullScreenMap className="oof-map" hostClass="oof-map-live" label={label}>
      <MapContainer center={frame[0] || [25.77, -80.19]} zoom={14} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <Frame points={frame} frameKey={frameKey} withUser={!!origin} steady={steady} />
        <FullScreenView points={all} />
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />
        {line && (
          <>
            <Polyline positions={line} pathOptions={HALO_LINE} />
            <Polyline positions={line} pathOptions={ROUTE_LINE} />
          </>
        )}
        {pins.map((p) => (
          <Marker key={p.id} position={p.at} icon={numberedIcon(p.n, !!claimedMap?.[p.id])} title={`${p.n}. ${p.name}`} />
        ))}
        {/* Your dot above the numbered pins (owner, 2027-01-01), in its
            own pane over the marker pane (lib/userDot.js); no taps. */}
        {here && (
          <Pane name={USER_DOT_PANE} style={{ zIndex: USER_DOT_PANE_Z }}>
            <Marker position={here} icon={youIcon()} title="You are here" pane={USER_DOT_PANE} interactive={false} keyboard={false} />
          </Pane>
        )}
      </MapContainer>
    </FullScreenMap>
  );
}
