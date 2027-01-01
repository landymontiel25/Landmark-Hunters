// Back from a stop's page opened from the itinerary's map (owner,
// 2026-12-31): the itinerary opens on its Map again, at the same spot and
// zoom, with that stop's card open. Saved when Details is tapped, for that
// one history entry (its location key), so a fresh visit to the tab, or a
// stop opened from the list, still opens on the list.
export const ITIN_MAP_RETURN_KEY = 'lh.itinMapReturn';
export function saveItinMapReturn(value) {
  try {
    sessionStorage.setItem(ITIN_MAP_RETURN_KEY, JSON.stringify(value));
  } catch {
    /* private mode: Back opens the list, as before */
  }
}
// The saved view when `key` is the entry it was saved for, else null.
export function readItinMapReturn(key) {
  try {
    const v = JSON.parse(sessionStorage.getItem(ITIN_MAP_RETURN_KEY) || 'null');
    if (!v || v.key !== key || !Number.isFinite(v.lat) || !Number.isFinite(v.lng) || !Number.isFinite(v.zoom)) return null;
    return v;
  } catch {
    return null;
  }
}
export function clearItinMapReturn() {
  try {
    sessionStorage.removeItem(ITIN_MAP_RETURN_KEY);
  } catch {
    /* nothing saved */
  }
}
