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
