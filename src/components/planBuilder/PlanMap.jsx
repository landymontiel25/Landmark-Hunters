import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from '../../lib/leafletGuards';
import { fanOutStops } from '../../lib/fanOutPins';
import { orderedStops, startOnMap } from '../../lib/orderedStops';
import { FIT_ZOOM_EVENT } from '../../lib/useFitToScreen';
import { prefersReducedMotion } from '../../lib/fluidSpring';
import { START_ZOOM, autoFitAllowed, shouldZoomToStart } from './planMapView';
import 'leaflet/dist/leaflet.css';

// The plan's map: numbered pins in visit order and the line between them.
// The same pattern as the Itinerary's map (screens/Itinerary.jsx:
// ItineraryMap), without directions, since the plan isn't saved yet. A
// start you entered is pin 1 and the line begins there (owner, 2026-12-14);
// the stops count on from 2 (lib/orderedStops.js). A start more than 80 km
// from every stop isn't a stop: no pin or line, and the stops count from 1,
// as in the list.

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

// fan: [dx, dy] screen pixels off the stop's point when another stop
// shares it (lib/fanOutPins.js); the marker and the line keep the point.
// One icon per number and offset, made once: a new icon object makes
// Leaflet draw the pin again, and the plan re-renders on every GPS fix
// (owner, 2026-12-16: pins and line were redrawn 22 times in 10 s).
const ICONS = new Map();
function numberedIcon(n, fan = null) {
  const [dx, dy] = fan || [0, 0];
  const key = `${n}:${dx},${dy}`;
  if (!ICONS.has(key)) {
    ICONS.set(
      key,
      L.divIcon({
        className: '',
        html: `<div class="route-map-num">${n}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15 - dx, 15 - dy],
      })
    );
  }
  return ICONS.get(key);
}

// Fit the map to every stop, refitting when the stops change, until you
// move the map yourself or a start you picked has been zoomed to
// (planMapView.js). A newly picked start zooms right into it. Never on a
// GPS fix alone: the plan's map has no you-are-here.
function FitRoute({ points, pointsKey, focusStart }) {
  const map = useMap();
  const userMoved = useRef(false);
  const startZoomed = useRef(null);
  // A setView or fitBounds of ours is moving the map: its zoomstart isn't you.
  const moving = useRef(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    // The onboarding's fit-to-screen zoom changed: re-read the box.
    const resize = () => map.invalidateSize();
    window.addEventListener(FIT_ZOOM_EVENT, resize);
    // A drag is always you; a zoom is you unless we're moving the map.
    const dragged = () => {
      userMoved.current = true;
    };
    const zoomed = () => {
      if (!moving.current) userMoved.current = true;
    };
    const settled = () => {
      moving.current = false;
    };
    map.on('dragstart', dragged);
    map.on('zoomstart', zoomed);
    map.on('moveend', settled);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener(FIT_ZOOM_EVENT, resize);
      map.off('dragstart', dragged);
      map.off('zoomstart', zoomed);
      map.off('moveend', settled);
    };
  }, [map]);
  const startPoint = focusStart ? `${focusStart.lat},${focusStart.lng}` : '';
  useEffect(() => {
    const zoomTo = shouldZoomToStart(startZoomed.current, focusStart);
    if (zoomTo) {
      startZoomed.current = zoomTo;
      moving.current = true;
      map.setView([focusStart.lat, focusStart.lng], START_ZOOM, { animate: !prefersReducedMotion() });
      return;
    }
    if (!autoFitAllowed({ userMoved: userMoved.current, startZoomed: !!startZoomed.current })) return;
    moving.current = true;
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) {
      // 48px around the route. Onboarding's map (.oof-plan) is sized to the
      // room left on the screen and can be short, so there it's less, and
      // the stops still get most of it. Elsewhere it's always 260px tall.
      const short = map.getContainer().closest('.oof-plan');
      const pad = short ? Math.min(48, Math.round(map.getSize().y / 5)) : 48;
      map.fitBounds(points, { padding: [pad, pad], maxZoom: 16 });
    } else moving.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pointsKey, startPoint]);
  return null;
}

// focusStart: the start you picked ("Where are you starting from?"), or
// null. Picking one zooms the map into it; a location fix never does. Only
// one with a pin (near the stops, lib/orderedStops.js) is zoomed to.
export default function PlanMap({ stops = [], start = null, focusStart = null }) {
  const { entries } = orderedStops(start, stops);
  const focus = startOnMap(focusStart, stops) ? focusStart : null;
  const all = entries.map((e) => (e.kind === 'start' ? { id: 'start', name: e.name, lat: e.lat, lng: e.lng, n: e.n } : { ...e.stop, n: e.n }));
  // The same stops (ids, names, points, numbers) keep the same pins, points
  // and line, so a re-render (a rebuilt trip) changes nothing on the map.
  const pinsKey = all.map((s) => `${s.id}|${s.n}|${s.name}|${s.lat},${s.lng}`).join(';');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pins = useMemo(() => all, [pinsKey]);
  const points = useMemo(() => pins.map((s) => [s.lat, s.lng]), [pins]);
  const fan = useMemo(() => fanOutStops(pins), [pins]);
  const pointsKey = points.map((p) => `${p[0]},${p[1]}`).join(';');
  return (
    <div className="pb-map" role="img" aria-label={`Map of ${entries.length} ${entries.length === 1 ? 'stop' : 'stops'} in visit order`}>
      <MapContainer center={points[0] || [25.77, -80.19]} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <FitRoute points={points} pointsKey={pointsKey} focusStart={focus} />
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />
        {points.length > 1 && (
          <>
            <Polyline positions={points} pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.55 }} />
            <Polyline positions={points} pathOptions={{ color: ROUTE_BLUE, weight: 4, opacity: 0.95 }} />
          </>
        )}
        {pins.map((s, i) => (
          // Earlier stops sit on top, so pin 1 is never hidden under pin 2.
          <Marker key={s.id} position={points[i]} icon={numberedIcon(s.n, fan[i])} title={`${s.n}. ${s.name}`} zIndexOffset={(pins.length - i) * 100} />
        ))}
      </MapContainer>
    </div>
  );
}
