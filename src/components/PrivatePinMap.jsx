import { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
// leafletGuards: Leaflet plus a fix for two timers that outlive their map.
import L from '../lib/leafletGuards';
import 'leaflet/dist/leaflet.css';

// The small map in PrivatePlaceForm (My Places, Add a landmark): one pin
// you drag, or tap the map to move it there. Its own file so Leaflet loads
// only when the form opens (PrivatePlaceForm lazy-loads it), never with
// the My Places list.
//
// `pin`: where the place is, or null before one is placed (create with no
// spot from the Map): then there's no marker at all, only the map at
// `center` (your location once it's known), so nothing looks chosen that
// isn't.

const SAT_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
};
const LABELS_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Place labels &copy; Esri',
};

const PIN_ICON = L.divIcon({
  className: '',
  html: '<div class="map-pin-wrap"><div class="map-pin map-pin-focus"></div></div>',
  iconSize: [26, 30],
  iconAnchor: [13, 28],
});

// Follows the pin when it moves (Use my location, an address found, a tap).
// Before there is one, it follows `center` (a GPS fix arriving) only until
// you touch the map yourself: any press, drag, pinch, wheel or zoom
// button counts.
function Recenter({ pin, center }) {
  const map = useMap();
  const touched = useRef(false);
  useEffect(() => {
    const el = map.getContainer();
    const mark = () => (touched.current = true);
    const kinds = ['mousedown', 'touchstart', 'wheel', 'pointerdown', 'keydown'];
    kinds.forEach((k) => el.addEventListener(k, mark, { passive: true }));
    return () => kinds.forEach((k) => el.removeEventListener(k, mark));
  }, [map]);
  useEffect(() => {
    if (pin) map.setView([pin.lat, pin.lng], map.getZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin?.lat, pin?.lng]);
  useEffect(() => {
    if (!pin && !touched.current) map.setView([center.lat, center.lng], map.getZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lng]);
  return null;
}

function TapToMove({ onMove }) {
  useMapEvents({ click: (e) => onMove({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function PrivatePinMap({ pin, center, onMove, label = 'Pin location' }) {
  const at = pin || center;
  return (
    <div className="ppf-map" role="group" aria-label={label}>
      <MapContainer center={[at.lat, at.lng]} zoom={17} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />
        <Recenter pin={pin} center={center} />
        <TapToMove onMove={onMove} />
        {pin && (
          <Marker
            position={[pin.lat, pin.lng]}
            icon={PIN_ICON}
            draggable
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                onMove({ lat: p.lat, lng: p.lng });
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  );
}
