import { Marker, Popup } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import L from '../lib/leafletGuards';
import { kindOf, ownPrivatePins } from '../lib/privatePlaces';
import DirectionsButton from './DirectionsButton';

// My Places on the Map: the signed-in user's own private places, as a
// small dark pin with a lock badge (not gold, not a landmark's blue or
// green), so they never read as landmarks. The pin shows the place's photo
// when it has one, else its initial. Only your own: ownPrivatePins drops
// anything that isn't yours. `uid` and `places` come from the Map's one
// usePrivatePlaces subscription (it also feeds search and the My Places
// chip).
const LOCK_GLYPH =
  '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// An http(s) photo only: anything else falls back to the initial.
const safePhoto = (url) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null);

// The first letter of the name (a whole emoji or accented letter, not half of one).
export const placeInitial = (name) => {
  const first = [...String(name ?? '').trim()][0];
  return first ? first.toLocaleUpperCase() : '?';
};

// One icon per look, reused so the map doesn't rebuild pins on every render.
const ICON_CACHE = new Map();
export function privatePinIcon(place) {
  const photo = safePhoto(place?.photoURL);
  const initial = placeInitial(place?.name);
  const key = photo ? `p|${photo}` : `i|${initial}`;
  if (!ICON_CACHE.has(key)) {
    const face = photo
      ? `<img class="map-pin-private-photo" src="${escapeHtml(photo)}" alt="" draggable="false" />`
      : `<span class="map-pin-private-initial">${escapeHtml(initial)}</span>`;
    ICON_CACHE.set(
      key,
      L.divIcon({
        className: '',
        html: `<div class="map-pin-private${photo ? ' has-photo' : ''}" role="img" aria-label="Your private place">${face}<span class="map-pin-private-lock">${LOCK_GLYPH}</span></div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16],
      })
    );
  }
  return ICON_CACHE.get(key);
}

export default function PrivatePlacesLayer({ uid, places }) {
  const navigate = useNavigate();
  const pins = ownPrivatePins(places, uid);
  if (!pins.length) return null;
  return pins.map((p) => {
    const kind = kindOf(p.kind);
    const photo = safePhoto(p.photoURL);
    return (
      <Marker key={`private-${p.id}`} position={[p.lat, p.lng]} icon={privatePinIcon(p)} zIndexOffset={400} title={`${p.name}, your private place`}>
        <Popup>
          <div className="map-popup map-pin-popup map-private-popup">
            <div className="map-private-head">
              {photo ? (
                <img className="map-private-thumb" src={photo} alt="" />
              ) : (
                <span className="map-private-thumb map-private-thumb-empty" aria-hidden="true">
                  {kind.icon}
                </span>
              )}
              <div className="map-private-title">
                <h4 style={{ margin: 0 }}>{p.name}</h4>
                <p className="map-popup-desc map-private-kind">
                  <span aria-hidden="true">{kind.icon} </span>
                  {kind.label}
                </p>
              </div>
            </div>
            <p className="map-popup-desc">Private place. Only you see it.</p>
            <div className="map-private-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate(`/my-places?place=${encodeURIComponent(p.id)}`, { state: { focusId: p.id } })}
              >
                Open in My Places
              </button>
              <DirectionsButton name={p.name} lat={p.lat} lng={p.lng} className="btn btn-ghost btn-sm" />
            </div>
          </div>
        </Popup>
      </Marker>
    );
  });
}
