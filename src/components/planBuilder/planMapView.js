// When the plan's map (PlanMap.jsx) moves by itself (owner, 2026-12-16).
// Picking where you start from zooms right into it, close enough to see the
// streets. After that the map is yours: re-renders, a GPS fix, a reordered
// route or new picks never move it. Only a newly picked start (a different
// point from the last one zoomed to) zooms again. Before either, the map
// fits the route as it always has.

// Zoom 16 is street level: street names and blocks show on the labels
// layer, with a few blocks around the pin.
export const START_ZOOM = 16;

const isPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
export const startKey = (start) => (isPoint(start) ? `${start.lat},${start.lng}` : null);

// The key to zoom to when `start` is a point other than the last one zoomed
// to (lastKey), else null.
export function shouldZoomToStart(lastKey, start) {
  const key = startKey(start);
  return key && key !== lastKey ? key : null;
}

// The map refits to the route only until you've moved it yourself or it
// has zoomed to a start you picked.
export const autoFitAllowed = ({ userMoved, startZoomed }) => !userMoved && !startZoomed;

// Tapping a stop in the plan's list (owner, 2026-12-16): the map flies to
// that stop at street zoom and, like a pan of your own, nothing refits it
// after. `focus` is { lat, lng, seq }: seq counts the taps, so a second tap
// on the same row (after you've panned away) flies there again. Returns
// the seq to fly for, or null when there's nothing new.
export const STOP_ZOOM = START_ZOOM;
export function shouldFocusStop(lastSeq, focus) {
  if (!isPoint(focus) || focus.seq == null) return null;
  return focus.seq !== lastSeq ? focus.seq : null;
}
