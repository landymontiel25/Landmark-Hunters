import { getLandmark } from '../data/regions';

// Where a place Mapr names links to (owner, 2026-12-29): the name itself is
// the link, never a line under it. Tapping it offers Google Maps and the
// Landmark Hunters map (src/components/MaprPlaceLink.jsx).

const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

// {{placeq:...}}'s place, shaped like a card's stop for MaprPlaceLink: a
// catalog place with its page and coordinates, else a name and area that
// the sheet looks up on tap (like a web stop) to show on our map.
export function placeqStop(body) {
  const [name = '', area = '', ref = ''] = String(body || '').split('|').map((s) => s.trim());
  const [region, id] = ref.split('/');
  const lm = region && id ? getLandmark(region, id) : null;
  if (lm) return { region, id, name: lm.name, lat: lm.lat, lng: lm.lng, place: area };
  return name ? { external: true, name, place: area } : null;
}

// Google Maps' search link for one place. With a Google place id it opens
// that exact place (query is still required: the name); with coordinates a
// pin there; else a text search for the name and where it is.
// https://developers.google.com/maps/documentation/urls/get-started#search-action
export function googleMapsPlaceUrl({ name = '', lat, lng, placeId = '', address = '', place = '' } = {}) {
  const params = new URLSearchParams({ api: '1' });
  const la = num(lat);
  const ln = num(lng);
  const id = String(placeId || '').trim();
  if (id && String(name).trim()) {
    params.set('query', String(name).trim());
    params.set('query_place_id', id);
  } else if (Number.isFinite(la) && Number.isFinite(ln)) {
    params.set('query', `${la},${ln}`);
  } else {
    const q = [name, address || place].map((s) => String(s || '').trim()).filter(Boolean).join(', ');
    if (!q) return null;
    params.set('query', q);
  }
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

// What the Map tab needs to center on one place and pin it:
// navigate('/', { state: { focusPlace } }). id and region only for a place
// the app has a page for.
export function focusPlaceFor({ name, lat, lng, id = null, region = null } = {}) {
  const la = num(lat);
  const ln = num(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  return { lat: la, lng: ln, name: String(name || ''), id: id || null, region: region || null };
}

// MapExplore's side: location.state.focusPlace as the map's focus point
// ({ lat, lng, name, regionId, id }, the shape "See it on the Map" uses),
// or null when it isn't a usable place.
export function mapFocusFromState(state) {
  const f = state?.focusPlace;
  const p = f ? focusPlaceFor(f) : null;
  return p ? { lat: p.lat, lng: p.lng, name: p.name, regionId: p.region, id: p.id } : null;
}
