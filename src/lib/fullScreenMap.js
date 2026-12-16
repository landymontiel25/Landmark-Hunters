// Full screen for the trip maps (owner, 2026-12-16): the plan's map
// (components/planBuilder/PlanMap.jsx: Your First Trip, the Itinerary's +
// builder, the Test tab) and the Itinerary's own map (screens/Itinerary.jsx).
// The pieces that don't need React or Leaflet live here, so they're tested
// on their own; the frame and the map's side are components/FullScreenMap.jsx.

// The street-level zoom a lone pin opens at, and the most a fit may zoom in.
export const FULL_FIT_MAX_ZOOM = 16;

const isPair = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// How full screen opens: the whole route, every numbered pin and the start.
// points: [lat, lng] pairs. One pin: centered on it at street zoom. None:
// null (the map stays where it is).
export function routeView(points = []) {
  const pts = points.filter(isPair);
  if (!pts.length) return null;
  if (pts.length === 1) return { center: pts[0], zoom: FULL_FIT_MAX_ZOOM };
  return { bounds: pts };
}

// Padding around the route in full screen: room for the pins and the Exit
// button at the top.
export const fullPadding = (size) => {
  const y = Number(size?.y) || 0;
  const pad = Math.max(24, Math.min(64, Math.round(y / 10)));
  return { paddingTopLeft: [pad, pad + 56], paddingBottomRight: [pad, pad] };
};

// Every scroll position that could move while the map is full screen: the
// page and each scrolling box around the map (onboarding's step body).
// Read before going full screen and put back after, so you land exactly
// where you were.
export function saveScroll(node) {
  const saved = [];
  for (let el = node?.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollTop || el.scrollLeft) saved.push({ el, top: el.scrollTop, left: el.scrollLeft });
  }
  saved.push({ el: null, top: window.scrollY || 0, left: window.scrollX || 0 });
  return saved;
}

export function restoreScroll(saved = []) {
  for (const { el, top, left } of saved) {
    if (el) {
      el.scrollTop = top;
      el.scrollLeft = left;
    } else if ((window.scrollY || 0) !== top || (window.scrollX || 0) !== left) {
      window.scrollTo?.(left, top);
    }
  }
}

// A phone or tablet (a finger, not a mouse). There, a map inside a page
// that scrolls moves with two fingers and the page scrolls with one
// (cooperative gestures, as on map embeds); full screen moves with one.
export const coarsePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)')?.matches;
