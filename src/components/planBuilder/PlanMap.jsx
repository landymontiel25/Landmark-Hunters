import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from '../../lib/leafletGuards';
import { fanOutStops } from '../../lib/fanOutPins';
import { orderedStops, startOnMap } from '../../lib/orderedStops';
import 'leaflet/dist/leaflet.css';

// The plan's map: numbered pins in visit order and the line between them.
// The same pattern as the Itinerary's map (screens/Itinerary.jsx:
// ItineraryMap), without directions, since the plan isn't saved yet. A
// start you entered is pin 1 and the line begins there (owner, 2026-12-14);
// the stops count on from 2 (lib/orderedStops.js). A start more than 80 km
// from every stop keeps its number in the list but has no pin or line, so
// the map stays on the stops.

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
function numberedIcon(n, fan = null) {
  const [dx, dy] = fan || [0, 0];
  return L.divIcon({
    className: '',
    html: `<div class="route-map-num">${n}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15 - dx, 15 - dy],
  });
}

// Fit the map to every stop, refitting only when the coordinates change.
function FitRoute({ points }) {
  const map = useMap();
  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [map]);
  const pointsKey = points.map((p) => `${p[0]},${p[1]}`).join(';');
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) {
      // 48px around the route. Onboarding's map (.oof-plan) is sized to the
      // room left on the screen and can be short, so there it's less, and
      // the stops still get most of it. Elsewhere it's always 260px tall.
      const short = map.getContainer().closest('.oof-plan');
      const pad = short ? Math.min(48, Math.round(map.getSize().y / 5)) : 48;
      map.fitBounds(points, { padding: [pad, pad], maxZoom: 16 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pointsKey]);
  return null;
}

export default function PlanMap({ stops = [], start = null }) {
  const { entries } = orderedStops(start, stops);
  const shown = entries.filter((e) => e.kind === 'stop' || startOnMap(start, stops));
  const pins = shown.map((e) => (e.kind === 'start' ? { id: 'start', name: e.name, lat: e.lat, lng: e.lng, n: e.n } : { ...e.stop, n: e.n }));
  const points = pins.map((s) => [s.lat, s.lng]);
  const fan = fanOutStops(pins);
  return (
    <div className="pb-map" role="img" aria-label={`Map of ${entries.length} ${entries.length === 1 ? 'stop' : 'stops'} in visit order`}>
      <MapContainer center={points[0] || [25.77, -80.19]} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <FitRoute points={points} />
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
          <Marker key={s.id} position={[s.lat, s.lng]} icon={numberedIcon(s.n, fan[i])} title={`${s.n}. ${s.name}`} zIndexOffset={(pins.length - i) * 100} />
        ))}
      </MapContainer>
    </div>
  );
}
