// The trip plan builder (owner's dad's design, 2026-12-06): city, then
// categories, then the landmarks, then the plan. One builder for the real
// onboarding, the Itinerary's new trip and the Test tab
// (components/planBuilder/PlanBuilder.jsx). Pure: nothing here saves or
// navigates; saveTripToItinerary takes the TripContext actions it writes with.
import { ALL_LANDMARKS, PICKABLE_REGIONS } from '../data/regions';
import { CITIES, OTHER_CITIES, cityCategories } from '../screens/officialOnboardingSteps';
import { CITY_COVERS } from '../data/cityCovers';
import { onboardingRateQueue } from './onboardingRatePicks';
import { hasPhoto } from './nearbyPicks';
import { isPermanentlyClosed } from './closedPlace';
import { distanceMeters } from './geo';
import { annotateRoute, buildNearestNeighborRoute } from './routing';
import { legMinutes, travelModesFor } from './travelModes';
import { numberedStart, orderedStops } from './orderedStops';
import { autoTripName, isAutoTripName } from './tripNames';

// The builder's four screens, in order. The Itinerary + adds a fifth, the
// check-in (PlanBuilder withCheckin); onboarding has its own.
export const PLAN_STEPS = ['city', 'categories', 'pick', 'plan'];

// The city cards: the same six cities onboarding has always offered.
// Any other app city comes from the search box (planCityFor).
export const PLAN_CITIES = CITIES;

// Not exported by officialOnboardingSteps.js; the same one-liner.
const regionOf = (l) => l.regionId || l.region;
const inCity = (city) => (l) => city.regions.includes(regionOf(l));
// Never a trip stop or a city's cover: airports and benches lead with their
// own kind (same rule as the onboarding day, officialOnboardingSteps.js).
// A place closed for good (closedPlace.js) is never offered for a new trip.
const HIDE_KINDS = new Set(['airports', 'benches']);
const shown = (l) =>
  !HIDE_KINDS.has(l.categories?.[0]) && !isPermanentlyClosed(l) && Number.isFinite(l.lat) && Number.isFinite(l.lng);
const byPopularity = (a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0);

// A visit with no stored length counts as this long.
const DEFAULT_VISIT_MINUTES = 45;

// The plan city for an app region: the listed city that covers it
// (Villanova is part of "Villanova / Philly"), else its own city.
export function planCityFor(regionId) {
  if (!regionId) return null;
  const listed = CITIES.find((c) => c.regions.includes(regionId)) || OTHER_CITIES.find((c) => c.id === regionId);
  if (listed) return listed;
  const region = PICKABLE_REGIONS.find((r) => r.id === regionId);
  return region ? { id: region.id, label: region.city || region.name, regions: [region.id] } : null;
}

// The real interest categories that have places in this city.
export const categoriesFor = (city, landmarks = ALL_LANDMARKS) => cityCategories(city, landmarks);

// A city card's photo: the most popular place there with a photo, else the
// most popular place (its card looks its photo up like any thumbnail).
export function cityCover(city, landmarks = ALL_LANDMARKS) {
  if (!city) return null;
  const all = landmarks.filter(inCity(city)).filter(shown).sort(byPopularity);
  return all.find(hasPhoto) || all[0] || null;
}

// A listed city's tile photo: its pinned cover (data/cityCovers.js), as the
// place it shows with the small pinned file first and the place's own
// photos after it (a pinned file that fails falls through to them), credited
// as before. Never changes when the place packs load. Null for a city with
// no pinned cover (it uses cityCover).
export function pinnedCityCover(city, landmarks = ALL_LANDMARKS) {
  const pin = city && CITY_COVERS[city.id];
  if (!pin) return null;
  const place = landmarks.find((l) => l.id === pin.landmarkId && regionOf(l) === pin.regionId);
  const base = place || { id: pin.landmarkId, regionId: pin.regionId, name: city.label, categories: [] };
  return {
    ...base,
    images: [pin.src, ...(base.images || []).filter((src) => src !== pin.src)],
    imageCredits: { ...base.imageCredits, [pin.src]: pin.credit },
  };
}

// The landmarks to pick from: in the city, of a picked category, ranked the
// way onboarding's rate step ranks (popularity first, a category match and a
// photo as bonuses, kinds spread out). Every pickable category is rateable,
// so onboardingRateQueue's own filter never drops one of these. The ranking
// is greedy, so a longer limit only adds to the end: { limit: Infinity }
// (the planner's pick step, 2026-12-16) is every place, with the same top.
export function recommendedLandmarks(city, categoryIds = [], { limit = 12, landmarks = ALL_LANDMARKS } = {}) {
  if (!city || !categoryIds.length) return [];
  const want = new Set(categoryIds);
  const pool = landmarks.filter(inCity(city)).filter(shown).filter((l) => (l.categories || []).some((c) => want.has(c)));
  return onboardingRateQueue({ landmarks: pool, lovedTags: categoryIds, limit }).map((l) => {
    const { distanceMeters: _d, ...rest } = l;
    return { ...rest, regionId: regionOf(l) };
  });
}

const isPoint = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);

// When the plan starts: the next half hour (never before 9:00 AM), or
// 9:00 AM tomorrow once it's 3 PM or later.
export function nextStartTime(now = new Date()) {
  const t = new Date(now);
  if (t.getHours() >= 15) {
    t.setDate(t.getDate() + 1);
    t.setHours(9, 0, 0, 0);
    return t;
  }
  t.setSeconds(0, 0);
  t.setMinutes(t.getMinutes() < 30 ? 30 : 60);
  const nine = new Date(now);
  nine.setHours(9, 0, 0, 0);
  return t < nine ? nine : t;
}

// "9:00 AM", built by hand: toLocaleTimeString puts a narrow space before AM.
export function timeLabel(date) {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

// "45 min" under an hour, else hours to the half: "1.5 h".
export function durationLabel(minutes) {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const h = Math.round((minutes / 60) * 2) / 2;
  return `${h} h`;
}

// How the plan gets between stops ("walk" when every leg is short). With a
// start you entered, its leg to the first stop counts too.
export const tripTravelMode = (stops, start = null) => travelModesFor({ origin: isPoint(start) ? start : null, stops }).suggested;

const FIVE_MIN = 5 * 60000;
const roundUpTo5 = (ms) => Math.ceil(ms / FIVE_MIN) * FIVE_MIN;

// Each stop's start time, in visit order: the last stop's visit, then the
// travel to this one, rounded up to the next 5 minutes. With a start you
// entered ({ lat, lng }), you leave it at startAt and the first stop is the
// travel from there; else the first stop starts at startAt.
export function buildSchedule(stops = [], { startAt = nextStartTime(), start = null } = {}) {
  if (!stops.length) return [];
  const from = isPoint(start) ? start : null;
  const mode = tripTravelMode(stops, from);
  const legs = annotateRoute(from || stops[0], stops);
  let cursor = new Date(startAt).getTime();
  return stops.map((s, i) => {
    const travel = i === 0 && !from ? 0 : legMinutes(legs[i].distanceFromPrevMeters, mode);
    const begin = i === 0 && !from ? cursor : roundUpTo5(cursor + travel * 60000);
    const minutes = Number(s.typicalMinutes) || DEFAULT_VISIT_MINUTES;
    cursor = begin + minutes * 60000;
    const at = new Date(begin);
    return { id: s.id, start: at.toISOString(), startLabel: timeLabel(at), minutes, travelMinutesFromPrev: travel };
  });
}

// A trip is named for its city, the same in every mode (owner,
// 2026-12-16): "Park City", no longer "Your First Trip · Park City" or
// "Park City trip" (lib/tripNames.js). mode stays for the callers.
export const tripName = (mode, cityLabel) => autoTripName(cityLabel);

// The plan from the picks: the most popular pick first, then nearest next.
// With an origin ({ lat, lng }: where you are, or the start you chose), the
// pick nearest it comes first instead, then nearest next. (The route's 2-opt
// pass can move the stop next to the origin, so the nearest is set first.)
function orderPicks(picks, origin) {
  if (isPoint(origin)) {
    const away = (l) => distanceMeters(origin.lat, origin.lng, l.lat, l.lng);
    const first = picks.reduce((best, l) => (!best || away(l) < away(best) ? l : best), null);
    return first ? [first, ...buildNearestNeighborRoute(first, picks.filter((l) => l !== first))] : [];
  }
  const [first, ...rest] = [...picks].sort(byPopularity);
  return first ? [first, ...buildNearestNeighborRoute(first, rest)] : [];
}

// A location fix counts as a trip's starting point only near the trip: within
// this far of the nearest pick. Farther (planning Miami from Philadelphia),
// the planner asks where you're starting from instead.
export const NEAR_TRIP_METERS = 50000;
export function isNearTrip(point, picks = [], meters = NEAR_TRIP_METERS) {
  if (!isPoint(point)) return false;
  return picks.some((l) => isPoint(l) && distanceMeters(point.lat, point.lng, l.lat, l.lng) <= meters);
}

// start: the starting point you entered ({ name, lat, lng }), or null. It
// orders the stops like origin does (and wins over it). Within 80 km of a
// pick it's also stop 1 of the plan (lib/orderedStops.js): trip.start, with
// the time you leave it, and the first leg runs from it. Farther, it only
// orders the stops, as before. trip.stops stay the landmarks only, so the
// check-in is the same.
export function buildTrip({ mode, city, categoryIds = [], picks = [], startAt = nextStartTime(), origin = null, start = null }) {
  const from = numberedStart(start, picks);
  const ordered = orderPicks(picks, isPoint(start) ? start : origin);
  const stops = ordered.map((l) => ({
    id: l.id,
    regionId: regionOf(l),
    name: l.name,
    lat: l.lat,
    lng: l.lng,
    image: (l.images || []).find(Boolean) || l.image || null,
    typicalMinutes: Number(l.typicalMinutes) || DEFAULT_VISIT_MINUTES,
  }));
  const schedule = buildSchedule(stops, { startAt, start: from });
  const last = schedule[schedule.length - 1];
  const leave = new Date(from ? startAt : schedule[0]?.start || startAt);
  const totalMinutes = last ? Math.round((new Date(last.start) - leave) / 60000) + last.minutes : 0;
  return {
    cityId: city.id,
    regionId: stops[0]?.regionId || city.regions[0],
    cityLabel: city.label,
    name: tripName(mode, city.label),
    categoryIds: [...categoryIds],
    start: from ? { name: start.name || 'Your starting point', lat: from.lat, lng: from.lng, startLabel: timeLabel(leave) } : null,
    stops,
    schedule,
    totalMinutes,
    travelMode: tripTravelMode(stops, from),
  };
}

// The plan's numbered list: the start you entered as 1, then the stops,
// each with the travel to it (lib/orderedStops.js).
export const planStops = (trip) =>
  orderedStops(
    trip?.start || null,
    trip?.stops || [],
    (trip?.schedule || []).map((s) => s.travelMinutesFromPrev)
  );

// "1 day · 5 stops · ~6 hours". A start you entered is one of the stops, and
// the time runs from leaving it to the end of the last visit.
export function planSummary(trip) {
  const n = planStops(trip).count;
  const total = trip?.totalMinutes || 0;
  const days = Math.max(1, Math.ceil(total / (12 * 60)));
  const hours = Math.round(total / 60);
  const time = total < 60 ? `~${Math.max(1, Math.round(total))} min` : `~${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `${days} ${days === 1 ? 'day' : 'days'} · ${n} ${n === 1 ? 'stop' : 'stops'} · ${time}`;
}

// Saves the trip into the itinerary (TripContext: its `trip` state,
// setRegionSelection, renameItinerary and updateTrip). Never loses a stop: a city that
// already has an itinerary keeps its stops in their order and its name, and
// the trip's new stops go on the end. An empty city gets the trip's stops in
// visit order and the trip's name, unless that's the automatic city name
// (lib/tripNames.js), which is never stored: the name goes, so it shows
// its own city's name. A trip over two app cities (Villanova
// and Philly) does the same for each; the main city goes last so it's the
// one the Itinerary opens on. Returns the main city's region id.
export function saveTripToItinerary(tripActions, trip) {
  const byRegion = new Map();
  for (const s of trip.stops || []) {
    if (!byRegion.has(s.regionId)) byRegion.set(s.regionId, []);
    byRegion.get(s.regionId).push(s.id);
  }
  const main = trip.regionId;
  const order = [...byRegion.keys()].filter((r) => r !== main);
  if (byRegion.has(main)) order.push(main);
  const state = tripActions.trip || {};
  // The start you entered (trip.start: only an entered one, near the stops,
  // never where you are) becomes the start of this trip's cities' itineraries
  // only (TripContext's startsByRegion), so the saved trip opens with it as
  // stop 1 and no other city's start changes. A trip with no start marks its
  // new cities as having none, so another trip's start never turns up as
  // their stop 1; a city that already had a planned start keeps it.
  const starts = { ...(state.startsByRegion || {}) };
  for (const regionId of order) {
    if (isPoint(trip.start)) starts[regionId] = { name: trip.start.name, lat: trip.start.lat, lng: trip.start.lng };
    else if (!(regionId in starts)) starts[regionId] = null;
  }
  tripActions.updateTrip?.({ startsByRegion: starts });
  for (const regionId of order) {
    const had = state.byRegion?.[regionId] || [];
    const hadPlaces = state.placesByRegion?.[regionId] || [];
    const added = byRegion.get(regionId).filter((id) => !had.includes(id));
    tripActions.setRegionSelection(regionId, [...had, ...added]);
    if (!had.length && !hadPlaces.length) tripActions.renameItinerary(regionId, isAutoTripName(trip.name, regionId) ? '' : trip.name);
  }
  return main;
}
