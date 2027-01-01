import { distanceMeters } from './geo';
import { API_BASE } from './apiBase';
import { fetchJson } from './friendlyError';
import { authHeaders } from './apiAuth';

// Rough average speeds for a mixed walk/transit/drive city trip.
const WALK_SPEED_MPS = 1.3; // ~4.7 km/h
const DRIVE_SPEED_MPS = 8.3; // ~30 km/h incl. stops/parking

export function estimateTravelMinutes(meters) {
  const speed = meters > 1200 ? DRIVE_SPEED_MPS : WALK_SPEED_MPS;
  const seconds = meters / speed;
  return Math.max(1, Math.round(seconds / 60));
}

/**
 * Nearest-neighbor route: starting at `origin` ({lat,lng}), repeatedly hop to the
 * closest not-yet-visited landmark. Returns landmarks in visit order, each annotated
 * with distanceFromPrevMeters and travelMinutesFromPrev.
 */
export function buildNearestNeighborRoute(origin, landmarks) {
  return annotateLegs(origin, improveTwoOpt(origin, nearestNeighborOrder(origin, landmarks)));
}

// The same leg distances for a route in an order the traveler chose (the
// Map's route editor), with no reshuffling.
export function routeInOrder(origin, ordered) {
  return ordered.length ? annotateLegs(origin || ordered[0], ordered) : [];
}

function annotateLegs(origin, ordered) {
  let prev = origin;
  return ordered.map((l) => {
    const d = distanceMeters(prev.lat, prev.lng, l.lat, l.lng);
    prev = l;
    return { ...l, distanceFromPrevMeters: Math.round(d), travelMinutesFromPrev: estimateTravelMinutes(d) };
  });
}

// Greedy: from wherever you are, go to the closest place you haven't been.
function nearestNeighborOrder(origin, landmarks) {
  const remaining = [...landmarks];
  const ordered = [];
  let current = origin;

  while (remaining.length) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = distanceMeters(current.lat, current.lng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    ordered.push(next);
    current = next;
  }

  return ordered;
}

// 2-opt: keep reversing any stretch of the path whose reversal shortens the
// total walk until nothing improves. Fixes the crossings a greedy chain
// leaves behind (the classic "back and forth across the island" route).
// Start point (you) stays fixed; the path is open-ended.
export function improveTwoOpt(origin, ordered) {
  const pts = [origin, ...ordered];
  const n = pts.length;
  if (n < 4) return ordered;
  const d = (a, b) => distanceMeters(a.lat, a.lng, b.lat, b.lng);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 1; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const before = d(pts[i - 1], pts[i]) + (k + 1 < n ? d(pts[k], pts[k + 1]) : 0);
        const after = d(pts[i - 1], pts[k]) + (k + 1 < n ? d(pts[i], pts[k + 1]) : 0);
        if (after + 0.5 < before) {
          const seg = pts.slice(i, k + 1).reverse();
          pts.splice(i, seg.length, ...seg);
          improved = true;
        }
      }
    }
  }
  return pts.slice(1);
}

/**
 * "Near Me" ordering: sort landmarks by straight-line distance from `origin`
 * (your current location), nearest first — so the top stop is always the one to
 * go to next. Each is annotated with distanceFromMeMeters + travelMinutesFromMe.
 */
export function buildNearestFirstList(origin, landmarks) {
  return landmarks
    .map((l) => {
      const d = Math.round(distanceMeters(origin.lat, origin.lng, l.lat, l.lng));
      return { ...l, distanceFromMeMeters: d, travelMinutesFromMe: estimateTravelMinutes(d) };
    })
    .sort((a, b) => a.distanceFromMeMeters - b.distanceFromMeMeters);
}

// The itinerary's two orders (ItinerarySort.jsx, owner 2027-01-01):
//   'optimized'  Optimized route: the real route optimizer from where you
//                are (or the start you entered): nearest-neighbor, then
//                2-opt (buildNearestNeighborRoute), so the stops run as one
//                walk with no back and forth. With no origin (a group trip
//                with no GPS fix yet) the order given is kept, so callers
//                pass the saved order.
//   'custom'     Custom order: the order the traveler dragged the stops
//                into (useDragReorder.js). Anything not in it (just added,
//                or from before a custom order existed) falls in at the
//                end, nearest-first among themselves, rather than vanishing.
// Anything else (an old 'nearest', 'reviews', 'route' saved before) reads
// as Optimized route. annotateRoute then fills in each leg, so the list, the
// totals and the map's numbered pins all follow the same order.
export function orderStops(sortId, origin, landmarks, customOrder = []) {
  const dist = (l) => (origin ? distanceMeters(origin.lat, origin.lng, l.lat, l.lng) : 0);
  const list = [...landmarks];
  if (sortId === 'custom') {
    const byId = new Map(list.map((l) => [l.id, l]));
    const ordered = customOrder.map((id) => byId.get(id)).filter(Boolean);
    const placed = new Set(ordered.map((l) => l.id));
    // Stable sort: with no origin the given order breaks the tie.
    const rest = list.filter((l) => !placed.has(l.id)).sort((a, b) => dist(a) - dist(b));
    return [...ordered, ...rest];
  }
  if (!origin) return list;
  return improveTwoOpt(origin, nearestNeighborOrder(origin, list));
}

// Where a stop put back on a route goes (the Map's route editor): the
// position that adds the least distance to the walk from `origin` through
// `ordered`, so a re-added stop slots in between its neighbours instead of
// trailing at the end (the map read 3, 12, 4, 13). Returns an index into
// `ordered` (0 = first, ordered.length = last). With no origin the walk
// starts at the first stop.
export function cheapestInsertIndex(origin, ordered, stop) {
  if (!ordered.length) return 0;
  const d = (a, b) => distanceMeters(a.lat, a.lng, b.lat, b.lng);
  let best = ordered.length;
  let bestCost = d(ordered[ordered.length - 1], stop);
  for (let i = 0; i < ordered.length; i++) {
    const prev = i === 0 ? origin : ordered[i - 1];
    // No origin: nothing comes before the first stop, so going first
    // costs only the hop to it.
    const cost = prev ? d(prev, stop) + d(stop, ordered[i]) - d(prev, ordered[i]) : d(stop, ordered[i]);
    if (cost < bestCost - 0.5) {
      best = i;
      bestCost = cost;
    }
  }
  return best;
}

// Leg distance/time from the previous stop (or from `origin` for the first),
// for stops in a given visit order.
export function annotateRoute(origin, ordered) {
  let prev = origin;
  return ordered.map((l) => {
    const d = Math.round(distanceMeters(prev.lat, prev.lng, l.lat, l.lng));
    prev = l;
    return { ...l, distanceFromPrevMeters: d, travelMinutesFromPrev: estimateTravelMinutes(d) };
  });
}

const OSRM_DRIVING_BASE = 'https://router.project-osrm.org/route/v1/driving';

/**
 * Real road-based driving distance/duration between two points, via the free public
 * OSRM demo server (no API key). Returns null on any failure so callers can fall back
 * to the straight-line estimate.
 */
export async function fetchDrivingRoute(origin, dest) {
  // The public OSRM demo can hang; give up after 10s and keep the estimate.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const url = `${OSRM_DRIVING_BASE}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=false`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const leg = data?.routes?.[0];
    if (!leg) return null;
    return { distanceMeters: Math.round(leg.distance), durationSeconds: leg.duration };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Replaces each drive-length leg's straight-line estimate with a real road-based
 * distance/duration from OSRM. Walking-length legs keep the straight-line estimate
 * (the free OSRM demo only reliably serves driving routes). Legs where OSRM fails
 * (offline, rate-limited) silently keep their straight-line estimate too.
 */
export async function enhanceRouteWithDrivingTimes(origin, route) {
  return Promise.all(
    route.map(async (stop, idx) => {
      if (stop.distanceFromPrevMeters <= 1200) return stop;
      const prev = idx === 0 ? origin : route[idx - 1];
      const real = await fetchDrivingRoute(prev, stop);
      if (!real) return stop;
      return {
        ...stop,
        distanceFromPrevMeters: real.distanceMeters,
        travelMinutesFromPrev: Math.max(1, Math.round(real.durationSeconds / 60)),
      };
    })
  );
}

/**
 * Turn-by-turn directions from the Routes API via api/directions.js:
 * { mode, distanceMeters, durationSeconds, staticDurationSeconds,
 *   points: [[lat, lng], ...], steps: [{ instruction, distanceMeters, durationSeconds }] }.
 * Throws with the server's message on failure.
 */
// mode: the itinerary's travel mode (travelModes.js); walk and drive are
// passed on, anything else lets the server pick by distance.
// The road route service's travel mode for each of ours (travelModes.js).
// Boat and Fly never go to it.
const API_MODES = { walk: 'WALK', car: 'DRIVE', bike: 'BICYCLE', bus: 'TRANSIT' };

export async function fetchDirections(origin, destination, mode = null) {
  const apiMode = API_MODES[mode];
  const data = await fetchJson(`${API_BASE}/api/directions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      ...(apiMode ? { mode: apiMode } : {}),
    }),
  });
  if (!data?.points?.length) throw Object.assign(new Error('No route'), { userMessage: 'Could not get directions right now.' });
  return data;
}

// Apple Maps' dirflg per travel mode (travelModes.js ids): drive, walk,
// transit. Apple's web links have no bike, boat or flight.
const APPLE_DIRFLG = { car: 'd', walk: 'w', bus: 'r' };

/**
 * The route for a trip in the mode you picked (owner, 2026-11-23: a picked
 * mode is never dropped). Boat goes through the water, around the islands
 * (boatRoute.js), never to the road route service, which can't cross
 * water; Fly has no route to draw. Everything else is the road route in
 * that mode. Throws a plain-language error when there's no route.
 */
export async function routeFor(origin, destination, mode = null) {
  if (mode === 'boat') {
    const { findBoatRoute, boatRouteData } = await import('./boatRoute');
    const route = await findBoatRoute(origin, destination);
    if (!route) {
      const msg = "There's no boat route from here: boat routes cover the Abacos and Biscayne Bay, from the water nearest you to the water nearest the place.";
      throw Object.assign(new Error(msg), { userMessage: msg, noBoatRoute: true });
    }
    return boatRouteData(route);
  }
  if (mode === 'plane') {
    const msg = 'Flights have no route to draw. Pick another way of getting there for directions.';
    throw Object.assign(new Error(msg), { userMessage: msg });
  }
  return fetchDirections(origin, destination, mode);
}

export function appleMapsLink(destination, destLat, destLng, mode = null) {
  const dest = destLat != null && destLng != null ? `${destLat},${destLng}` : encodeURIComponent(destination);
  const flg = APPLE_DIRFLG[mode];
  return `https://maps.apple.com/?daddr=${dest}&q=${encodeURIComponent(destination)}${flg ? `&dirflg=${flg}` : ''}`;
}

// googleMode: Google's travelmode (travelModes.js `google`), or none.
export function googleMapsLink(destination, destLat, destLng, googleMode = null) {
  const dest = destLat != null && destLng != null ? `${destLat},${destLng}` : encodeURIComponent(destination);
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}${googleMode ? `&travelmode=${googleMode}` : ''}`;
}

export function mapsDeepLink(destination, destLat, destLng) {
  const dest = destLat != null && destLng != null ? `${destLat},${destLng}` : encodeURIComponent(destination);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isIOS) {
    return `https://maps.apple.com/?daddr=${dest}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
}

// Google Maps with every stop in order (Apple Maps' web links can't take
// more than one destination). Google allows up to 9 waypoints between
// origin and destination; with no origin it starts from your location.
// Only the first 10 stops fit one link -- use googleMapsMultiStopLegs for more.
export const MAPS_STOPS_PER_LINK = 10;
export function googleMapsMultiStopLink(stops, origin, mode = 'driving') {
  const pt = (s) => `${s.lat},${s.lng}`;
  const list = stops.slice(0, MAPS_STOPS_PER_LINK);
  if (!list.length) return null;
  const params = new URLSearchParams({ api: '1', destination: pt(list[list.length - 1]), travelmode: mode });
  if (origin) params.set('origin', pt(origin));
  if (list.length > 1) params.set('waypoints', list.slice(0, -1).map(pt).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

// Every stop, split into consecutive links of up to 10 stops. Each part
// starts where the previous one ended, so nothing is dropped.
export function googleMapsMultiStopLegs(stops, origin, mode = 'driving') {
  const links = [];
  let from = origin;
  for (let i = 0; i < stops.length; i += MAPS_STOPS_PER_LINK) {
    const chunk = stops.slice(i, i + MAPS_STOPS_PER_LINK);
    links.push(googleMapsMultiStopLink(chunk, from, mode));
    from = chunk[chunk.length - 1];
  }
  return links;
}

// Sorts ids by their position in `saved`; ids not in it keep their order, last.
export function orderBySaved(ids, saved) {
  const pos = new Map(saved.map((id, i) => [id, i]));
  return ids
    .map((id, i) => ({ id, i, p: pos.has(id) ? pos.get(id) : Infinity }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.id);
}
