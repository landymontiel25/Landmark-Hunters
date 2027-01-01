import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
// leafletGuards: Leaflet plus a fix for two timers that outlive their map.
import L from '../lib/leafletGuards';
import 'leaflet/dist/leaflet.css';

// The small map in PrivatePlaceForm (My Places, Add a landmark): one pin
// you drag, or tap the map to move it there. Its own file so Leaflet loads
// only when the form opens (PrivatePlaceForm lazy-loads it), never with
// the My Places list.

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

// Keeps the map on the pin when it moves from outside (Use my location, an
// address found).
function Recenter({ lat, lng }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng]);
  return null;
}

function TapToMove({ onMove }) {
  useMapEvents({ click: (e) => onMove({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function PrivatePinMap({ lat, lng, onMove, label = 'Pin location' }) {
  return (
    <div className="ppf-map" role="group" aria-label={label}>
      <MapContainer center={[lat, lng]} zoom={17} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />
        <Recenter lat={lat} lng={lng} />
        <TapToMove onMove={onMove} />
        <Marker
          position={[lat, lng]}
          icon={PIN_ICON}
          draggable
          eventHandlers={{
            dragend: (e) => {
              const p = e.target.getLatLng();
              onMove({ lat: p.lat, lng: p.lng });
            },
          }}
        />
      </MapContainer>
    </div>
  );
}
