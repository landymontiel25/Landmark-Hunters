import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet';
import L from '../lib/leafletGuards';
import 'leaflet/dist/leaflet.css';

// Onboarding's first check-in map (2026-12-06): the trip's stops as
// numbered pins (the same pins as the planner's map, PlanMap.jsx), your
// you-are-here dot when there's a fix, and the road route to stop 1 when
// directions came back. Without a fix it's the map and the stops, nothing
// missing.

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

const numberedIcon = (n) => L.divIcon({ className: '', html: `<div class="route-map-num">${n}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
// The iOS blue dot, as on the onboarding pitch's map (ux-3.css).
const youIcon = () =>
  L.divIcon({
    className: 'oo-you-are-here',
    html: '<span class="oo-you-are-here-halo"></span><span class="oo-you-are-here-dot"></span>',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });

function Fit({ points }) {
  const map = useMap();
  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [map]);
  const key = points.map((p) => `${p[0]},${p[1]}`).join(';');
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [36, 36] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

// stops: the trip's stops in visit order. origin: { lat, lng } or null.
// path: the route to stop 1 as [[lat, lng], ...], or null.
export default function OnboardingFirstStopMap({ stops = [], origin = null, path = null }) {
  const first = stops[0];
  const fitTo = [
    ...(origin ? [[origin.lat, origin.lng]] : []),
    ...(path?.length ? path : []),
    ...(origin && first ? [[first.lat, first.lng]] : stops.map((s) => [s.lat, s.lng])),
  ];
  const label = first ? `Map of ${first.name}, your first stop${origin ? ', and where you are' : ''}` : 'Map';
  return (
    <div className="oof-map" role="img" aria-label={label}>
      <MapContainer center={fitTo[0] || [25.77, -80.19]} zoom={14} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <Fit points={fitTo} />
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />
        {path?.length > 1 && (
          <>
            <Polyline positions={path} pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.55 }} />
            <Polyline positions={path} pathOptions={{ color: ROUTE_BLUE, weight: 4, opacity: 0.95 }} />
          </>
        )}
        {stops.map((s, i) => (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={numberedIcon(i + 1)} title={`${i + 1}. ${s.name}`} />
        ))}
        {origin && <Marker position={[origin.lat, origin.lng]} icon={youIcon()} title="You are here" interactive={false} />}
      </MapContainer>
    </div>
  );
}
