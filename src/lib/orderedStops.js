import { distanceMeters } from './geo';

// The numbered stop list (owner, 2026-12-14): a starting point you entered
// ("Where are you starting from?", or the Itinerary's saved start) is stop 1
// in the list and pin 1 on the map, and the landmarks count on from 2. With
// no start entered they count from 1, as always. The planner
// (components/planBuilder) and the saved Itinerary (screens/Itinerary.jsx)
// both number from here, so the list, the pins and the header's count can't
// disagree. A location fix alone is not an entered start: it stays the
// unnumbered "you" origin.
//
// start: { name, lat, lng } or null (lat/lng may be missing when an address
//   couldn't be found: it's still stop 1, with no pin and no leg).
// stops: the landmark stops in visit order.
// legs: minutes to each landmark stop from the point before it; legs[0] is
//   from the start (ignored with no start). null or missing = not known.
// Returns { entries, offset, count, totalMinutes }: entries in list order,
// each { kind: 'start' | 'stop', key, n, legMinutes } (a stop's also has
// `stop` and its `index` in stops); offset is what a landmark's index adds
// to get its number (index + 1 + offset); totalMinutes is the drive to the
// first landmark, the visits and the legs between.

const DEFAULT_VISIT_MINUTES = 45;
const visitOf = (s) => Number(s?.minutes ?? s?.typicalMinutes) || DEFAULT_VISIT_MINUTES;

export function orderedStops(start, stops = [], legs = [], { visitMinutes = visitOf } = {}) {
  const offset = start ? 1 : 0;
  const entries = [];
  if (start) entries.push({ kind: 'start', key: 'start', n: 1, name: start.name, lat: start.lat, lng: start.lng, legMinutes: null });
  let totalMinutes = 0;
  stops.forEach((stop, index) => {
    const raw = index === 0 && !start ? null : legs[index];
    const legMinutes = Number.isFinite(raw) ? raw : null;
    totalMinutes += visitMinutes(stop) + (legMinutes || 0);
    entries.push({ kind: 'stop', key: stop.id, n: index + 1 + offset, stop, index, legMinutes });
  });
  return { entries, offset, count: entries.length, totalMinutes };
}

// The route line and the map's frame take the start in only when it's near
// the stops (same metro): farther, a line across states would zoom the map
// out to the whole coast. The list still numbers it 1 either way.
export const START_ON_MAP_KM = 80;
const isPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
export function startOnMap(start, stops = []) {
  if (!isPoint(start)) return false;
  const near = stops.filter(isPoint).map((s) => distanceMeters(start.lat, start.lng, s.lat, s.lng));
  return near.length ? Math.min(...near) / 1000 <= START_ON_MAP_KM : true;
}
