import { Marker, Popup } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import L from '../lib/leafletGuards';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import { kindOf, ownPrivatePins } from '../lib/privatePlaces';

// My Places on the Map: the signed-in user's own private places, as a
// small dark pin with a lock (not gold, not a landmark's blue or green), so
// they never read as landmarks. Only your own: ownPrivatePins drops
// anything that isn't yours.
const LOCK_GLYPH =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const privatePinIcon = L.divIcon({
  className: '',
  html: `<div class="map-pin-private" role="img" aria-label="Your private place">${LOCK_GLYPH}</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -14],
});

export default function PrivatePlacesLayer() {
  const navigate = useNavigate();
  const { uid, places } = usePrivatePlaces();
  const pins = ownPrivatePins(places, uid);
  if (!pins.length) return null;
  return pins.map((p) => (
    <Marker key={`private-${p.id}`} position={[p.lat, p.lng]} icon={privatePinIcon} zIndexOffset={400} title={`${p.name}, your private place`}>
      <Popup>
        <div className="map-popup map-pin-popup">
          <h4 style={{ margin: 0 }}>
            <span aria-hidden="true">{kindOf(p.kind).icon} </span>
            {p.name}
          </h4>
          <p className="map-popup-desc">Private place. Only you see it.</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/my-places', { state: { focusId: p.id } })}>
            Open in My Places
          </button>
        </div>
      </Popup>
    </Marker>
  ));
}
