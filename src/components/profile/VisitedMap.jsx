import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';

// The Map tab: every place you've checked in, as a gold dot on the Map tab's
// satellite with labels (the same tiles as the Itinerary and onboarding
// maps), zoomed to fit. Tap a dot to open the place. Loaded on its own
// (React.lazy in Profile.jsx), so Leaflet only downloads when the tab opens.
const SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const ATTRIBUTION = 'Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const PIN = { color: '#ffffff', weight: 2, fillColor: '#c9971a', fillOpacity: 1 };

function Fit({ points }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join(';');
  useEffect(() => {
    map.invalidateSize();
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(points, { padding: [28, 28], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export default function VisitedMap({ places }) {
  const navigate = useNavigate();
  const points = places.map((p) => [p.lat, p.lng]);
  return (
    <div className="pfx-map" role="region" aria-label={`Map of ${places.length} ${places.length === 1 ? 'place' : 'places'} visited`}>
      <MapContainer center={points[0] || [25.77, -80.19]} zoom={12} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <Fit points={points} />
        <TileLayer url={SATELLITE} attribution={ATTRIBUTION} />
        <TileLayer url={LABELS} attribution="Place labels &copy; Esri" zIndex={650} />
        {places.map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={8} pathOptions={PIN} eventHandlers={{ click: () => navigate(`/landmarks/${p.regionId}/${p.id}`) }}>
            <Tooltip direction="top" offset={[0, -8]}>
              {p.name}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
