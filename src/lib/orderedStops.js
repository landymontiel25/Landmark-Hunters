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
// A start counts only when it's near the stops: within START_ON_MAP_KM of
// one of them (startOnMap). Farther (a home address in another city, filled
// in from the profile), or with no point (an address that couldn't be
// found), it isn't a stop at all: no row, no pin, no leg, the stops count
// from 1 and the total leaves the trip out, exactly as before the start was
// numbered.
//
// entered: the start you entered, { name, lat, lng }, or null.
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

export function orderedStops(entered, stops = [], legs = [], { visitMinutes = visitOf } = {}) {
  const start = startOnMap(entered, stops) ? entered : null;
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

// A start is a stop (and on the map) only near the stops (same metro):
// farther, a line across states would zoom the map out to the whole coast
// and its leg would swamp the trip's time.
export const START_ON_MAP_KM = 80;
const isPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
export function startOnMap(start, stops = []) {
  if (!isPoint(start)) return false;
  return stops.some((s) => isPoint(s) && distanceMeters(start.lat, start.lng, s.lat, s.lng) / 1000 <= START_ON_MAP_KM);
}

// The start as a numbered stop, or null when it doesn't count (see above).
export const numberedStart = (start, stops = []) => (startOnMap(start, stops) ? start : null);
