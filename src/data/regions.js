import { MIAMI_LANDMARKS } from './landmarks.miami.js';
import { nightlifeHome } from './nightlifeSort.js';
import { MADRID_LANDMARKS } from './landmarks.madrid.js';
import { EL_ESCORIAL_LANDMARKS } from './landmarks.elescorial.js';
import { ARANJUEZ_LANDMARKS } from './landmarks.aranjuez.js';
import { MILAN_LANDMARKS } from './landmarks.milan.js';
import { LAKE_COMO_LANDMARKS } from './landmarks.lakecomo.js';
import { ABACOS_LANDMARKS } from './landmarks.abacos.js';
import { PARK_CITY_LANDMARKS } from './landmarks.parkcity.js';
import { PHILLY_LANDMARKS } from './landmarks.philly.js';
import { VILLANOVA_LANDMARKS } from './landmarks.villanova.js';
import { FRANKFURT_LANDMARKS } from './landmarks.frankfurt.js';
import { NYC_LANDMARKS } from './landmarks.nyc.js';
import { CAPETOWN_LANDMARKS } from './landmarks.capetown.js';
import { KEYBISCAYNE_LANDMARKS } from './landmarks.keybiscayne.js';
import { CORALGABLES_LANDMARKS } from './landmarks.coralgables.js';
import { F1_LANDMARKS } from './landmarks.f1.js';
import { SANFRANCISCO_LANDMARKS } from './landmarks.sanfrancisco.js';
import { SILICONVALLEY_LANDMARKS } from './landmarks.siliconvalley.js';
import { SWITZERLAND_LANDMARKS } from './landmarks.switzerland.js';
import { PARIS_LANDMARKS } from './landmarks.paris.js';
import { applySpecialPlace } from './specialPlaces.js';
import { withSecondCategory } from './secondCategories.js';
import { AIRPORT_LANDMARKS } from './landmarks.airports.js';

// Major airports live in landmarks.airports.js (one entry per airport, in
// its home region; servesRegions names the neighboring regions it also
// serves). Each region's list below appends its own airports.
const airportsFor = (regionId) => AIRPORT_LANDMARKS.filter((l) => l.region === regionId);

export const REGIONS = [
  {
    id: 'miami',
    // Greater Miami (the city plus Miami Beach, Coral Gables, Key Biscayne...).
    // Called South Florida for a while; named Miami again 2026-10-13.
    name: 'Miami',
    tagline: 'Miami, Miami Beach, Coral Gables, Key Biscayne, Coconut Grove, South Miami, Pinecrest & Doral',
    city: 'Miami',
    // The towns with places in the app today, shown under the name in city
    // pickers so people know Miami is in here.
    subtitle: 'Miami, Miami Beach, Coral Gables, Key Biscayne, Coconut Grove, South Miami, Pinecrest, Doral',
    // Typing any of these in a city search finds this region.
    searchNames: ['Miami', 'Miami Beach', 'Coral Gables', 'Key Biscayne', 'Virginia Key', 'Doral', 'Hialeah', 'Coconut Grove', 'Brickell', 'Wynwood', 'Little Havana', 'Little Haiti', 'Kendall', 'Pinecrest', 'South Miami', 'Miami Springs', 'Westchester', 'Sweetwater', 'Aventura', 'North Miami', 'Sunny Isles', 'Bal Harbour', 'Surfside', 'Homestead', 'Miami-Dade', 'Dade'],
    state: 'Florida',
    country: 'USA',
    center: { lat: 25.7743, lng: -80.1937 },
    viewbox: { minLat: 25.3, minLng: -80.6, maxLat: 25.95, maxLng: -80.05 },
    // Greater Miami: the city plus Coral Gables and Key Biscayne, which used
    // to be regions of their own (see REGION_ALIASES).
    landmarks: [...MIAMI_LANDMARKS, ...CORALGABLES_LANDMARKS, ...KEYBISCAYNE_LANDMARKS, ...airportsFor('miami')],
  },
  {
    id: 'san-francisco',
    name: 'San Francisco',
    tagline: 'Golden Gate icons, AI-era offices & founder cafés',
    city: 'San Francisco',
    state: 'California',
    country: 'USA',
    center: { lat: 37.7749, lng: -122.4194 },
    // Reaches Oakland (Block HQ) and Angel Island; the Peninsula south of
    // South San Francisco belongs to silicon-valley.
    viewbox: { minLat: 37.7, minLng: -122.55, maxLat: 37.9, maxLng: -122.25 },
    landmarks: [...SANFRANCISCO_LANDMARKS, ...airportsFor('san-francisco')],
  },
  {
    id: 'silicon-valley',
    name: 'Silicon Valley',
    tagline: 'Founding garages, HQ campuses & Sand Hill Road',
    city: 'Silicon Valley',
    state: 'California',
    country: 'USA',
    center: { lat: 37.4419, lng: -122.143 },
    // South San Francisco down to San Jose, the coast at Moss Beach out to
    // Lick Observatory on Mount Hamilton.
    viewbox: { minLat: 37.15, minLng: -122.55, maxLat: 37.7, maxLng: -121.6 },
    landmarks: [...SILICONVALLEY_LANDMARKS, ...airportsFor('silicon-valley')],
  },
  {
    id: 'nyc',
    name: 'New York City',
    tagline: 'Skyscrapers, museums, parks & historic restaurants',
    city: 'New York',
    state: 'New York',
    country: 'USA',
    center: { lat: 40.7549, lng: -73.984 },
    viewbox: { minLat: 40.49, minLng: -74.1, maxLat: 40.92, maxLng: -73.7 },
    landmarks: [...NYC_LANDMARKS, ...airportsFor('nyc')],
  },
  {
    id: 'cape-town',
    name: 'Cape Town',
    tagline: 'Table Mountain, beaches, wine & Cape heritage',
    city: 'Cape Town',
    state: 'Western Cape',
    country: 'South Africa',
    center: { lat: -33.925, lng: 18.424 },
    viewbox: { minLat: -34.36, minLng: 18.3, maxLat: -33.8, maxLng: 18.58 },
    landmarks: [...CAPETOWN_LANDMARKS, ...airportsFor('cape-town')],
  },
  {
    id: 'madrid',
    name: 'Madrid',
    tagline: 'Royal palaces, art museums & tapas',
    city: 'Madrid',
    state: 'Community of Madrid',
    country: 'Spain',
    center: { lat: 40.4168, lng: -3.7038 },
    viewbox: { minLat: 40.3, minLng: -3.85, maxLat: 40.55, maxLng: -3.55 },
    landmarks: [...MADRID_LANDMARKS, ...airportsFor('madrid')],
  },
  {
    id: 'el-escorial',
    name: 'El Escorial',
    tagline: 'Royal monastery, mountains & Castilian cooking',
    city: 'San Lorenzo de El Escorial',
    state: 'Community of Madrid',
    country: 'Spain',
    center: { lat: 40.589, lng: -4.148 },
    viewbox: { minLat: 40.56, minLng: -4.2, maxLat: 40.66, maxLng: -4.1 },
    landmarks: EL_ESCORIAL_LANDMARKS,
  },
  {
    id: 'aranjuez',
    name: 'Aranjuez',
    tagline: 'Royal palace, riverside gardens & strawberries',
    city: 'Aranjuez',
    state: 'Community of Madrid',
    country: 'Spain',
    center: { lat: 40.0349, lng: -3.6087 },
    viewbox: { minLat: 39.99, minLng: -3.70, maxLat: 40.09, maxLng: -3.53 },
    landmarks: ARANJUEZ_LANDMARKS,
  },
  {
    id: 'milan',
    name: 'Milan / Monza',
    tagline: 'Fashion, cathedrals & canals',
    city: 'Milan / Monza',
    state: 'Lombardy',
    country: 'Italy',
    center: { lat: 45.4642, lng: 9.19 },
    viewbox: { minLat: 45.4, minLng: 9.0, maxLat: 45.65, maxLng: 9.35 },
    landmarks: [...MILAN_LANDMARKS, ...airportsFor('milan')],
  },
  {
    id: 'lake-como',
    name: 'Lake Como',
    tagline: 'Historic villas, lakeside villages & mountain views',
    city: 'Lake Como',
    state: 'Lombardy',
    country: 'Italy',
    center: { lat: 45.93, lng: 9.15 },
    viewbox: { minLat: 45.78, minLng: 9.0, maxLat: 46.05, maxLng: 9.35 },
    landmarks: LAKE_COMO_LANDMARKS,
  },
  {
    id: 'abacos',
    name: 'Abacos',
    tagline: 'Loyalist villages, lighthouses & island-hopping cays',
    city: 'Abacos',
    state: 'Abaco Islands',
    country: 'Bahamas',
    searchNames: ['Abaco', 'Hope Town', 'Elbow Cay', 'Man-O-War Cay', 'Great Guana Cay', 'Green Turtle Cay', 'New Plymouth'],
    center: { lat: 26.65, lng: -77.2 },
    viewbox: { minLat: 26.35, minLng: -77.55, maxLat: 26.95, maxLng: -76.9 },
    landmarks: ABACOS_LANDMARKS,
  },
  {
    id: 'park-city',
    name: 'Park City',
    tagline: 'Ski resorts, a silver-mining Main Street & winter nights out',
    city: 'Park City',
    state: 'Utah',
    country: 'USA',
    searchNames: ['Park City', 'Deer Valley', 'Canyons Village', 'Kimball Junction', 'Jordanelle', 'Guardsman Pass'],
    center: { lat: 40.67, lng: -111.5 },
    viewbox: { minLat: 40.58, minLng: -111.62, maxLat: 40.78, maxLng: -111.38 },
    landmarks: [...PARK_CITY_LANDMARKS, ...airportsFor('park-city')],
  },
  {
    id: 'philly',
    name: 'Philadelphia',
    tagline: 'Colonial history, Main Line towns & cheesesteaks',
    city: 'Philadelphia',
    state: 'Pennsylvania',
    country: 'USA',
    center: { lat: 40.02, lng: -75.3 },
    viewbox: { minLat: 39.9, minLng: -75.55, maxLat: 40.15, maxLng: -75.05 },
    landmarks: [...PHILLY_LANDMARKS, ...airportsFor('philly')],
  },
  {
    id: 'villanova',
    name: 'Villanova University',
    tagline: 'Campus halls and Augustinian history',
    city: 'Villanova',
    state: 'Pennsylvania',
    country: 'USA',
    center: { lat: 40.037, lng: -75.342 },
    viewbox: { minLat: 40.025, minLng: -75.355, maxLat: 40.048, maxLng: -75.33 },
    landmarks: VILLANOVA_LANDMARKS,
  },
  {
    id: 'frankfurt',
    name: 'Frankfurt',
    tagline: 'Museums, skyscrapers, Apfelwein taverns & the airport',
    city: 'Frankfurt',
    state: 'Hesse',
    country: 'Germany',
    center: { lat: 50.0379, lng: 8.5622 },
    viewbox: { minLat: 49.95, minLng: 8.45, maxLat: 50.12, maxLng: 8.72 },
    landmarks: [...FRANKFURT_LANDMARKS, ...airportsFor('frankfurt')],
  },
  {
    id: 'paris',
    name: 'Paris',
    tagline: 'Monuments, museums & Left Bank cafés',
    city: 'Paris',
    state: 'Île-de-France',
    country: 'France',
    center: { lat: 48.8566, lng: 2.3522 },
    viewbox: { minLat: 48.81, minLng: 2.22, maxLat: 48.91, maxLng: 2.42 },
    landmarks: [...PARIS_LANDMARKS, ...airportsFor('paris')],
  },
  {
    id: 'switzerland',
    name: 'Switzerland',
    tagline: 'Alpine lakes, mountain villages & Bernese Oberland views',
    city: 'Kandersteg',
    state: 'Bern',
    country: 'Switzerland',
    center: { lat: 46.4998, lng: 7.7275 },
    viewbox: { minLat: 45.9, minLng: 6.0, maxLat: 47.65, maxLng: 8.7 },
    landmarks: [...SWITZERLAND_LANDMARKS, ...airportsFor('switzerland')],
  },
  {
    // Not a city: every Formula 1 circuit outside the cities above, spread
    // across the world. `worldwide` keeps it out of "which city is nearest"
    // (GPS auto-pick, filing a new landmark) so it never swallows a real city.
    id: 'f1-circuits',
    name: 'Formula 1 Circuits',
    tagline: 'Formula 1 circuits around the world',
    city: 'Worldwide',
    state: '',
    country: '',
    worldwide: true,
    center: { lat: 52.0786, lng: -1.0169 }, // Silverstone, where it all started
    viewbox: { minLat: -60, minLng: -180, maxLat: 75, maxLng: 180 },
    landmarks: F1_LANDMARKS,
  },
];

// Regions a user can pick as a city. The Formula 1 catalog is worldwide,
// not a place, so it stays out of city pickers -- its circuits are still
// on the map, in search, and in "All cities" landmark lists.
export const PICKABLE_REGIONS = REGIONS.filter((r) => !r.worldwide);

// Regions folded into another one. Check-ins, reviews, itineraries and links
// saved before the merge still carry the old id, so every lookup maps it to
// the region that absorbed it. Landmark ids did not change.
export const REGION_ALIASES = {
  'key-biscayne': 'miami',
  'coral-gables': 'miami',
};

// Everything a city search should match for a region: its name, city,
// state or province ("Western Cape" finds Cape Town), country, tagline and any other names it goes by (searchNames).
export const regionSearchText = (r) => [r.name, r.city, r.state, r.country, r.tagline, ...(r.searchNames || [])].filter(Boolean).join(' ');

export const canonicalRegionId = (id) => REGION_ALIASES[id] || id;

export function getRegion(id) {
  const rid = canonicalRegionId(id);
  return REGIONS.find((r) => r.id === rid) || null;
}

// Retired category ids and where their landmarks live now. Dorms folded
// into Campus Life, Art & Museums into Art & Culture (id
// history-culture), and Entertainment into Nightlife (id local-life). Landmark files, place packs, saved filters, check-ins
// and older custom landmarks may still carry the old id; the catalog is
// normalized on load (here and in registerPlaces).
export const CATEGORY_ALIASES = { dorms: 'campus-life', 'art-museums': 'history-culture', entertainment: 'local-life' };
export const normalizeCategories = (cats) => [...new Set((cats || []).map((c) => CATEGORY_ALIASES[c] || c))];
// Local Life used to hold shops and markets too; once it became Nightlife a
// bookstore there read as a nightclub. By topic (imports) or `mall: true`
// (hand-picked), shops move to Shopping and farmers markets to Food. The
// pack files keep their old category, so other regions' packs don't change.
const SHOP_TOPICS = new Set(['bookstore', 'record store', 'mall', 'department store', 'antique shop', 'art shop']);
const normalizeLandmark = (l) => {
  if (!Array.isArray(l?.categories)) return l;
  if (l.categories.some((c) => CATEGORY_ALIASES[c])) l.categories = normalizeCategories(l.categories);
  if (l.categories[0] === 'local-life') {
    if (SHOP_TOPICS.has(l.topic) || l.mall === true) l.categories = ['shopping', ...l.categories.slice(1)];
    else if (l.topic === 'market') l.categories = ['food', ...l.categories.slice(1)];
    else {
      // Zoos, aquariums and theme parks to Attractions, theaters and cinemas
      // to Art & Culture (data/nightlifeSort.js); bars and clubs stay.
      const home = nightlifeHome(l);
      if (home) l.categories = [home, ...l.categories.slice(1).filter((c) => c !== home)];
    }
  }
  return l;
};
for (const r of REGIONS) r.landmarks.forEach(normalizeLandmark);

export const ALL_LANDMARKS = REGIONS.flatMap((r) => r.landmarks.map((l) => ({ ...l, regionId: r.id })));

export const ALL_LANDMARKS_BOUNDS = ALL_LANDMARKS.reduce(
  (b, l) => [
    [Math.min(b[0][0], l.lat), Math.min(b[0][1], l.lng)],
    [Math.max(b[1][0], l.lat), Math.max(b[1][1], l.lng)],
  ],
  [
    [ALL_LANDMARKS[0].lat, ALL_LANDMARKS[0].lng],
    [ALL_LANDMARKS[0].lat, ALL_LANDMARKS[0].lng],
  ]
);

// Places loaded at runtime from public/places (src/lib/placePacks.js in the
// browser, api/_lib/placePacks.js on the server) join the catalog here, so
// every reader of ALL_LANDMARKS / getLandmark sees them once they arrive.
const packIndex = new Map();
let catalogVersion = 0;
const catalogListeners = new Set();

export const getCatalogVersion = () => catalogVersion;
export function subscribeCatalog(fn) {
  catalogListeners.add(fn);
  return () => catalogListeners.delete(fn);
}

export function registerPlaces(places) {
  let added = 0;
  const idsByRegion = new Map();
  const idsOf = (region) => {
    if (!idsByRegion.has(region.id)) idsByRegion.set(region.id, new Set(region.landmarks.map((l) => l.id)));
    return idsByRegion.get(region.id);
  };
  for (const p of places || []) {
    const region = getRegion(p?.region);
    const key = `${p?.region}/${p?.id}`;
    if (!region || !p.id || packIndex.has(key) || idsOf(region).has(p.id)) continue;
    idsOf(region).add(p.id);
    normalizeLandmark(p);
    // A restaurant that is also a bar (secondCategories.js) shows under
    // Nightlife too.
    if (Array.isArray(p.categories)) p.categories = withSecondCategory(region.id, p).categories;
    applySpecialPlace(p);
    region.landmarks.push(p);
    const entry = { ...p, regionId: region.id };
    ALL_LANDMARKS.push(entry);
    packIndex.set(key, p);
    added += 1;
  }
  if (added) {
    catalogVersion += 1;
    for (const fn of catalogListeners) fn(catalogVersion);
  }
  return added;
}

export function getLandmark(regionId, landmarkId) {
  const packed = packIndex.get(`${canonicalRegionId(regionId)}/${landmarkId}`);
  if (packed) return packed;
  const region = getRegion(regionId);
  return region?.landmarks.find((l) => l.id === landmarkId) || null;
}

// `added` is the order each category was introduced to the app (1 = the
// original four), so lists can show the newest categories first.
export const INTERESTS = [
  // Art & Culture is museums, galleries, historic sites, monuments,
  // churches. It used to be two categories (History & Culture, Art &
  // Museums); the id stayed history-culture.
  { id: 'history-culture', label: 'Art & Culture', icon: '\u{1F3DB}\u{FE0F}', added: 1 },
  // Food is restaurants, cafés, bakeries, gelato, food markets. Nightlife
  // (id local-life; its chip reads Nightlife too, categoryLabels.js) is
  // bars, pubs, beer gardens, clubs, live-music venues and going-out
  // neighborhoods. Shows, zoos, aquariums and amusement parks that came with
  // Entertainment are sorted out on load (nightlifeSort.js); shops and
  // markets too (normalizeLandmark above). A restaurant that is also a bar
  // keeps Food first and adds Nightlife (secondCategories.js).
  { id: 'food', label: 'Food', icon: '\u{1F37D}\u{FE0F}', added: 8 },
  { id: 'local-life', label: 'Nightlife', icon: '\u{1F378}', added: 9 },
  { id: 'parks-nature', label: 'Parks & Nature', icon: '\u{1F333}', added: 4 },
  // Stadiums is every stadium, arena, ballpark and race track. Sports
  // Activities is things you do (courts, golf, go-karts, pools, kayaking).
  { id: 'stadiums', label: 'Stadiums', icon: '\u{1F3DF}\u{FE0F}', added: 11 },
  { id: 'formula-1', label: 'Formula 1 Circuits', icon: '\u{1F3CE}\u{FE0F}', added: 12 },
  { id: 'sports', label: 'Sports', icon: '\u{1F3C0}', added: 10 },
  { id: 'airports', label: 'Airports', icon: '\u{2708}\u{FE0F}', added: 7 },
  // Personal-favourite sitting spots with a view, like The 10/10 Bench.
  { id: 'benches', label: '10/10 Benches', icon: '\u{1FA91}', added: 13 },
  // Bookstores, record stores, malls, department stores, antique and art shops.
  { id: 'shopping', label: 'Shopping', icon: '\u{1F6CD}\u{FE0F}', added: 15 },
  // A fun day out: aquariums, zoos, theme parks, bowling, arcades, boat tours.
  { id: 'attractions', label: 'Attractions', icon: '\u{1F3A2}', added: 16 },
  // Where tech happened and happens: founding garages, HQ campuses, labs,
  // founder hangouts, hacker houses. The Bay Area catalog is mostly this.
  { id: 'tech', label: 'Tech & Startups', icon: '\u{1F4BB}', added: 14 },
  { id: 'campus-life', label: 'Campus Life', icon: '\u{1F3EB}', added: 3 },
];

// Categories left out of the pickers (category dropdowns, trip interests,
// taste chips) for now. Their landmarks still exist, show on the map and in
// search; remove an id here to bring the category back everywhere.
export const HIDDEN_INTEREST_IDS = new Set(['formula-1', 'benches', 'stadiums', 'campus-life', 'airports']);
export const PICKABLE_INTERESTS = INTERESTS.filter((i) => !HIDDEN_INTEREST_IDS.has(i.id));


export const INTEREST_ORDERS = [
  { id: 'abc', label: 'A–Z' },
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
];

export function sortInterests(list, orderId = 'abc') {
  const out = [...list];
  if (orderId === 'newest') return out.sort((a, b) => (b.added || 0) - (a.added || 0));
  if (orderId === 'oldest') return out.sort((a, b) => (a.added || 0) - (b.added || 0));
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

// Interest ids that no longer exist, mapped to what replaced them. Saved
// interests (localStorage) and old review docs can still carry these.
const RETIRED_INTERESTS = {
  'food-local-life': ['food', 'local-life'],
  'art-museums': ['history-culture'],
  entertainment: ['local-life'],
};

// Landmark ids that were renamed because two cities shared one. Check-ins,
// reviews and saved itineraries written before the rename still carry the old
// id plus their region, so reads map (region, oldId) -> the current id.
const LEGACY_LANDMARK_IDS = {
  'san-francisco': {
    'washington-square-park': 'washington-square-park-sf',
    'the-battery': 'the-battery-sf',
  },
};

export function canonicalLandmarkId(id, region) {
  return LEGACY_LANDMARK_IDS[region]?.[id] || LEGACY_LANDMARK_IDS[canonicalRegionId(region)]?.[id] || id;
}

// The reverse: old ids a current landmark was stored under before the rename
// (docs keyed `${uid}_${oldId}` are still there under the old id).
export function legacyLandmarkIds(id, region) {
  return Object.entries({ ...(LEGACY_LANDMARK_IDS[canonicalRegionId(region)] || {}), ...(LEGACY_LANDMARK_IDS[region] || {}) })
    .filter(([, next]) => next === id)
    .map(([old]) => old);
}

export function migrateInterests(ids) {
  const out = [];
  for (const id of ids || []) {
    for (const next of RETIRED_INTERESTS[id] || [id]) {
      if (!out.includes(next)) out.push(next);
    }
  }
  return out;
}
