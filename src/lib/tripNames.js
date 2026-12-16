// Trip names (owner, 2026-12-16): a trip is named for its city, or the
// state when the region has no city ("Park City", not "Your First Trip ·
// Park City" or "Park City trip"). An automatic name is never stored: a
// solo itinerary with no name of its own shows its city's name
// (TripContext's itineraryName), so a name in storage is always one you
// gave it. Pure, so TripContext, the planner and the Itinerary list share it.
import { getRegion } from '../data/regions';
import { CITIES } from '../data/planCities';

// A region's automatic trip name: its city, else its state (a state-wide or
// island region with no city), else its own name. The worldwide Formula 1
// catalog's city is "Worldwide", so it keeps its name. A string is a city
// label already (the planner's "Villanova / Philly") and stays as it is.
export function autoTripName(place) {
  if (!place) return '';
  if (typeof place === 'string') return place.trim();
  if (place.worldwide) return place.name || '';
  return place.city || place.state || place.name || '';
}

// The automatic name for a region id ('' for an unknown region).
export const autoTripNameFor = (regionId) => autoTripName(getRegion(regionId));

// TripContext's namesV: the saved trip's names were migrated to this rule
// (migrateItineraryNames runs once, for a save below it).
export const TRIP_NAMES_VERSION = 2;

const norm = (s) => String(s || '').trim().toLowerCase();

// The labels a region's trips were ever named after: its city, its name,
// its new automatic name (its state only when that is the automatic name,
// so a trip you named "Utah" stays yours) and the planner city card that covers it
// ("Villanova / Philly" for both Villanova and Philadelphia).
function labelsFor(regionId) {
  const region = getRegion(regionId);
  const card = CITIES.find((c) => c.regions.includes(regionId));
  return [region?.city, region?.name, autoTripName(region), card?.label].filter(Boolean).map(norm);
}

// True for a name the app made, not you: "Your First Trip · <anything>"
// (onboarding), "<city> trip" (the Itinerary + and "<city> Trip" for a
// new group trip or Mapr's new itinerary), or the region's own name or
// city (the old fallback, and the new automatic name).
export function isAutoTripName(name, regionId) {
  const n = norm(name);
  if (!n) return true;
  if (n.startsWith('your first trip · ')) return true;
  const labels = labelsFor(regionId);
  return labels.includes(n) || labels.some((l) => n === `${l} trip`);
}

// TripContext's load: every stored solo name the app made goes, so it shows
// the new automatic name; anything else is a rename you made and stays.
// hasContent(regionId): whether that itinerary has stops or places. One
// without (a new, still-empty itinerary) exists only by its name, so it
// keeps one: the new automatic name.
export function migrateItineraryNames(names, hasContent = () => true) {
  const out = {};
  for (const [regionId, name] of Object.entries(names || {})) {
    if (!isAutoTripName(name, regionId)) out[regionId] = name;
    else if (!hasContent(regionId)) {
      const auto = autoTripNameFor(regionId);
      if (auto) out[regionId] = auto;
    }
  }
  return out;
}

// A group trip's shown name: its own, unless the app made it ("Park City
// Trip" from an older build), then the automatic one. The stored name in
// Firestore is left alone.
export const groupTripName = (g) => (g && !isAutoTripName(g.name, g.regionId) ? g.name : autoTripNameFor(g?.regionId) || g?.name || 'Group trip');

// A trip's date as a millisecond time: a Firestore Timestamp, a Date, a
// number or a date string; null for none.
function timeOf(d) {
  if (d == null || d === '') return null;
  if (typeof d?.toMillis === 'function') return d.toMillis();
  if (Number.isFinite(d?.seconds)) return d.seconds * 1000;
  const t = d instanceof Date ? d.getTime() : typeof d === 'number' ? d : Date.parse(d);
  return Number.isFinite(t) ? t : null;
}
const shortDate = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Labels for a list of trips so no two read the same. entries:
// [{ key, name, date, newest }], date a trip's start date or, without one,
// its created date (or none); newest: a trip just made whose created date
// isn't back from the server yet. Two or more with the same name (any case)
// each get their date: "Park City · Dec 16"; one without a date keeps the
// plain name. Labels still equal after that are numbered, oldest first (no
// date counts as oldest, a newest one as newest, then list order): the
// first stays as it is, the next "Park City · Dec 16 (2)", then (3).
// Returns a Map of key -> label.
export function disambiguateTripNames(entries) {
  const list = (entries || []).map((e, i) => {
    const t = e.newest ? null : timeOf(e.date);
    return { ...e, i, t, order: e.newest ? Infinity : t ?? -Infinity };
  });
  const count = (keyOf) => list.reduce((m, e) => m.set(keyOf(e), (m.get(keyOf(e)) || 0) + 1), new Map());
  const byName = count((e) => norm(e.name));
  for (const e of list) e.label = byName.get(norm(e.name)) > 1 && e.t != null ? `${e.name} · ${shortDate(e.t)}` : e.name;
  const byLabel = count((e) => norm(e.label));
  const seen = new Map();
  const ordered = [...list].sort((a, b) => (a.order === b.order ? 0 : a.order < b.order ? -1 : 1) || a.i - b.i);
  for (const e of ordered) {
    const k = norm(e.label);
    if (byLabel.get(k) < 2) continue;
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    if (n > 1) e.label = `${e.label} (${n})`;
  }
  return new Map(list.map((e) => [e.key, e.label]));
}

// The labels of every trip you have, solo and group together, so a trip
// reads the same in every list (the Itinerary, the Save-to sheet, Mapr),
// whatever tab or search shows it. soloIds: your solo itineraries' region
// ids; nameOf: TripContext's itineraryName; groups: your group trips.
// Keys: `s:<regionId>` and `g:<group id>`. Solo trips have no date; a
// group trip's is its startDate, else createdAt, and one with neither yet
// (just made, the server's time not back) counts as the newest.
export function allTripLabels(soloIds = [], nameOf = autoTripNameFor, groups = []) {
  return disambiguateTripNames([
    ...(groups || []).map((g) => {
      const date = g.startDate || g.createdAt || null;
      return { key: `g:${g.id}`, name: groupTripName(g), date, newest: !date };
    }),
    ...(soloIds || []).map((rid) => ({ key: `s:${rid}`, name: nameOf(rid), date: null })),
  ]);
}
