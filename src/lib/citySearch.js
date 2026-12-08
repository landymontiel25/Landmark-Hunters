import { PICKABLE_REGIONS } from '../data/regions';
import { planCityFor } from './planBuilder';
// cityKeyFor from cityArrival (what cityRequests re-exports), so this stays
// Firebase-free.
import { CITY_LABEL_MAX, cityKeyFor, countryCodeFor, regionForCityRequest } from './cityArrival';

// The hometown step's city search (onboarding, 2026-12-07): one list, the
// cities already in Landmark Hunters first, then real-world cities from
// Google Places (the /api/places-autocomplete proxy, cities only). The pure
// parts live here; the combobox is components/CitySearch.jsx.

const placeLabel = (r) => [r.state, r.country].filter(Boolean).join(', ');

const fold = (x) =>
  String(x || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const words = (x) => fold(x).split(/[^a-z0-9]+/).filter(Boolean);

// The names a city goes by: the region's name, city ("Milan / Monza" is
// two), searchNames and the planner city's own label parts ("Philly"). Not
// its tagline, state or country, so "lake" isn't Kandersteg ("Alpine
// lakes") and "como" isn't Miami.
const cityNames = (r, city) => [r.name, r.city, city?.label, ...(r.searchNames || [])].flatMap((n) => String(n || '').split('/')).map((n) => n.trim()).filter(Boolean);

// Every typed word starts a word of one of those names, in the same name:
// "lake co" finds Lake Como, "gables" finds Coral Gables (Miami).
const nameMatches = (names, query) => {
  const qw = words(query);
  return !qw.length || names.some((n) => {
    const nw = words(n);
    return qw.every((w) => nw.some((t) => t.startsWith(w)));
  });
};

// The planner cities the query finds, by name only (prefix or word match),
// mapped to the planner's city ids (Villanova and Philadelphia are one
// city) and deduplicated. An empty query lists them all, A to Z.
export function supportedCities(query = '', regions = PICKABLE_REGIONS) {
  const q = query.trim();
  const seen = new Map();
  for (const r of regions) {
    const city = planCityFor(r.id);
    if (!city || seen.has(city.id)) continue;
    if (q && !nameMatches(cityNames(r, city), q)) continue;
    seen.set(city.id, { id: city.id, label: city.label, detail: placeLabel(r), supported: true });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

// countryCodeFor ("United States" -> "us") lives in cityArrival, which
// also reads each region's own country with it; re-exported here.
export { countryCodeFor };

// A Google suggestion's country, the last part of "TX, USA".
export const suggestionCountry = (s) => String(s?.secondary || '').split(',').pop().trim();

// The planner city a Google suggestion actually is, or null. Decided by
// cityArrival's strict regionForCityRequest (the same check the nightly
// "your city's here" job makes), not the fuzzy search matcher, which finds
// Miami for Rome or Coral Springs.
export function supportedCityForSuggestion(s) {
  if (!String(s?.primary || '').trim()) return null;
  const { cityKey, cityLabel } = cityRequestFor(s);
  const region = regionForCityRequest({ cityKey, cityLabel });
  const city = region ? planCityFor(region.id) : null;
  return city ? { id: city.id, label: city.label, detail: placeLabel(region), supported: true } : null;
}

// What onCityRequest saves for a city that isn't in the app:
// { cityKey: 'austin-us', cityLabel: 'Austin, TX, USA', country: 'USA' }.
export function cityRequestFor(s) {
  const name = String(s?.primary || '').trim();
  const country = suggestionCountry(s);
  const cityLabel = [name, String(s?.secondary || '').trim()].filter(Boolean).join(', ').slice(0, CITY_LABEL_MAX).trim();
  return { cityKey: cityKeyFor({ name, countryCode: countryCodeFor(country) }), cityLabel, country };
}

// The dropdown's rows: the supported cities the query finds, then each Google suggestion, as its
// supported city (once) when it is one, else as a new city. Each row has a
// unique `key`.
export function cityOptions(query, suggestions = [], regions = PICKABLE_REGIONS) {
  const supported = supportedCities(query, regions);
  const ids = new Set(supported.map((c) => c.id));
  const others = [];
  const seenOther = new Set();
  for (const s of suggestions) {
    const city = supportedCityForSuggestion(s);
    if (city) {
      if (!ids.has(city.id)) {
        ids.add(city.id);
        supported.push(city);
      }
      continue;
    }
    const k = `${s.primary}|${s.secondary}`.toLowerCase();
    if (!s.primary || seenOther.has(k)) continue;
    seenOther.add(k);
    others.push({ id: s.placeId, label: s.primary, detail: s.secondary || '', supported: false, suggestion: s });
  }
  return [...supported.map((c) => ({ ...c, key: `app:${c.id}` })), ...others.map((c) => ({ ...c, key: `g:${c.id}` }))];
}
