// Finds a fallback photo for landmarks that have no photo of their own: the
// nearest free-licensed Wikimedia Commons photo of their surroundings (same
// street, square or neighborhood). Uses the free Commons API (no key).
//   node scripts/find-fallback-photos.mjs <missing.json> <out.json>
//   node scripts/apply-fallback-photos.mjs <out.json>     # sets fallbackImage + credit
// missing.json: [{ id, name, region, source: 'core:<file>' | 'pack:<path>', lat, lng, area? }]
// Each landmark gets one Commons geosearch out to 10 km (Commons' maximum),
// nearest 100 files; the nearest usable photo in the first radius tier
// (250 m, 1 km, 5 km, 10 km) that has one wins. With nothing within 10 km, a text search for the landmark's area or
// region name is tried, kept only when the file names the region's area.
// A file already chosen for another landmark (or stored as a landmark's own
// photo) is taken again only when its tier has nothing else, and at most
// REUSE_CAP times while anything else is left.
// Photos of a rejected subject (animals, food, people, interiors, signs,
// vehicles, art objects, ...) are never used; streets, buildings, squares,
// parks, beaches and views come first (subjectOf, pickByTier).
// Safe to re-run: done landmarks are skipped, and failed lookups and results
// from an older SUBJECT_FILTER are redone; the output is saved every 20.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { toCandidate, commonsFileFromUrl, norm } from '../src/lib/commonsMatch.js';
import { commonsApi as api } from './commons-api.mjs';

export const TIERS = [250, 1000, 5000, 10000];

// A fallback must show the place's surroundings (street, building exterior,
// square, neighborhood, skyline, park, waterfront, beach), not a subject that
// happens to be geotagged nearby. Bump SUBJECT_FILTER when these rules change:
// results written under an older version are looked up again on the next run.
export const SUBJECT_FILTER = 5;
// A file is shown as the fallback of at most this many landmarks while any
// other usable file is left within 10 km.
export const REUSE_CAP = 3;
// Rejected subjects, tested on the file title and its visible categories:
// animals and plants, food, people, interiors, signs and logos, maps and
// documents, vehicles and aircraft, art objects and products.
const SUBJECT_NO = new RegExp(
  `\\b(${[
    'animals?', 'fauna', 'wildlife', 'birds?', 'aves', 'owls?', 'gulls?', 'pelicans?', 'herons?', 'egrets?', 'ibis', 'pigeons?', 'parrots?', 'ducks?', 'geese', 'insects?', 'lepidoptera', 'moths?', 'butterfl(?:y|ies)', 'bees?', 'beetles?', 'dragonfl(?:y|ies)', 'spiders?', 'arachnida', 'mammals?', 'mammalia', 'reptiles?', 'reptilia', 'lizards?', 'iguanas?', 'anoles?', 'snakes?', 'turtles?', 'alligators?', 'crocodiles?', 'frogs?', 'fish(?:es)?', 'squirrels?', 'dogs?', 'cats?', 'horses?', 'cattle', 'specimens?', 'crocodylus', 'alligator mississippiensis',
    'plants?', 'flora', 'flowers?', 'blossoms?', 'inflorescences?', 'leaf', 'leaves', 'fungi', 'mushrooms?', 'close ?ups?', 'macro',
    'food', 'foods', 'dish(?:es)?', 'meals?', 'cuisine', 'plates?', 'drinks?', 'cocktails?', 'beverages?', 'desserts?', 'pizzas?', 'burgers?', 'hamburgers?', 'sandwich(?:es)?', 'tacos?', 'sushi', 'coffee', 'beers?', 'wines?', 'breakfast', 'lunch', 'dinner', 'menus?',
    'people', 'persons?', 'portraits?', 'selfies?', 'men', 'women', 'girls?', 'boys?', 'children', 'faces?', 'headshots?', 'crowds?', 'musicians?', 'singers?', 'actors?', 'actresses', 'politicians?', 'athletes?', 'players?', 'drivers?', 'podiums?', 'press conferences?', 'directors?', 'personalit(?:y|ies)', 'judges?', 'officers?', 'lawyers?', 'sheriffs?', 'ceos?', 'mayors?', 'presidents?', 'senators?', 'governors?', 'chefs?', 'models?', 'dancers?', 'speakers?', 'founders?', 'award ceremonies', 'weddings?', 'concerts?', 'performances?', 'mass', 'masses', 'ceremon(?:y|ies)', 'commencements?', 'graduations?', 'parades?', 'festivals?', 'protests?', 'demonstrations?', 'rall(?:y|ies)', 'marathons?', 'events?', 'meetings?', 'conferences?', 'ted', 'tedx', 'games?', 'matches', 'teams?',
    'interiors?', 'inside', 'indoors?', 'rooms?', 'lobb(?:y|ies)', 'mezzanines?', 'elevators?', 'lifts?', 'escalators?', 'restrooms?', 'bathrooms?', 'toilets?', 'ceilings?', 'stairs?', 'staircases?', 'shop windows?', 'store interiors?',
    'signs?', 'signage', 'logos?', 'emblems?', 'flags?', 'seals?', 'coats? of arms', 'plaques?', 'historical markers?', 'texts?', 'inscriptions?', 'banners?', 'billboards?', 'posters?', 'icons?',
    'maps?', 'locator', 'diagrams?', 'charts?', 'graphs?', 'plans?', 'floor ?plans?', 'svg', 'documents?', 'letters?', 'signatures?', 'screenshots?', 'tickets?', 'brochures?', 'postcards?', 'stamps?', 'coins?', 'banknotes?', 'newspapers?', 'books?', 'sheets? \\d+ of \\d+', 'drawings?', 'lithographs?', 'engravings?', 'illustrations?', 'sketch(?:es)?', 'blueprints?', 'iss', 'iss\\d+', 'earth observations', 'view of earth', 'astronauts?', 'spacecraft', 'satellite images?', 'satellite imagery',
    'vehicles?', 'cars?', 'automobiles?', 'trucks?', 'motorcycles?', 'bicycles?', 'buses', 'locomotives?', 'rolling stock', 'aircraft', 'airplanes?', 'aeroplanes?', 'airliners?', 'helicopters?', 'boats?', 'yachts?', 'license plates?', 'number plates?', 'dashboards?', 'cockpits?', 'engines?', 'wheels?', 'tyres?', 'tires?',
    'artworks?', 'paintings?', 'murals?', 'sculptures?', 'statues?', 'art objects?', 'museum objects?', 'exhibits?', 'exhibitions?', 'installations?', 'products?', 'packaging', 'bottles?', 'merchandise', 'clothing', 'shoes', 'jewelry', 'toys?', 'computers?', 'phones?',
  ].join('|')})\\b`,
);
// Preferred subjects, tested on the title and visible categories (plus the
// region's own place names) but not on dated categories ("October 2025 in
// Miami") or the description, which name the city on any photo taken there:
// ranked ahead of neutral files at any distance (pickByTier).
const SUBJECT_YES = new RegExp(
  `\\b(${[
    'streets?', 'avenues?', 'roads?', 'boulevards?', 'drives?', 'lanes?', 'alleys?', 'highways?', 'intersections?', 'corners?', 'bridges?', 'buildings?', 'architecture', 'facades?', 'exteriors?', 'houses?', 'homes?', 'towers?', 'skyscrapers?', 'hotels?', 'churches?', 'cathedrals?', 'chapels?', 'temples?', 'synagogues?', 'mosques?',
    'neighbou?rhoods?', 'districts?', 'downtown', 'historic districts?', 'quarters?', 'villages?', 'towns?', 'cities', 'city', 'squares?', 'plazas?', 'piazzas?', 'plazas?', 'markets?',
    'parks?', 'gardens?', 'beach(?:es)?', 'waterfronts?', 'harbou?rs?', 'marinas?', 'piers?', 'bay', 'shores?', 'coast', 'rivers?', 'lakes?', 'canals?', 'skylines?', 'cityscapes?', 'views?', 'panoramas?', 'aerial', 'landscapes?', 'campus(?:es)?', 'stations?', 'malls?', 'shopping centers?', 'circuits?', 'race ?tracks?', 'raceways?', 'speedways?', 'grandstands?', 'stadiums?', 'arenas?',
  ].join('|')})\\b`,
  'g',
);
const SUBJECT_YES_ONE = new RegExp(`^(?:${SUBJECT_YES.source.slice(2, -2)})$`);

// What a candidate shows: { ok: false, no: [...] } when a rejected subject
// matches the title or a visible category, else { ok: true, yes: [...] }
// (empty when neutral). c: { titleNorm, cats: [normalized category names] }.
const DATED = /^(?:[a-z]+ )?(?:1[89]|20)\d\d\b|\b(?:1[89]|20)\d\d in\b|photographed in (?:1[89]|20)\d\d/;
// Wildlife and plant photos named by their Latin binomial, which the word
// list can't catch: a title that starts "Thalasseus maximus (Royal Tern)" or
// "Crocodylus acutus2", or a category that is a binomial ("Thalasseus
// maximus") or a family/order taxon ("Laridae", "Charadriiformes"). Tested
// on the raw (cased) title and category names.
// Titles get the narrower epithet endings ("Miami florida." is no taxon);
// a category named as a bare binomial is almost always one.
const LATIN = '[a-z]+(?:us|um|is|ae|ii|ensis|oides|atus|ata|ina|ella|ana|alis|ica|ea|ia)';
const LATIN_CAT = '[a-z]{2,}(?:us|um|is|ae|a|i)';
const TAXON_TITLE = new RegExp(`^[A-Z][a-z]{2,} ${LATIN}(?:$|\\s*[(\\d]|\\s+-|\\.)`);
// "Centaurea cyanus in California" is a species photo; "Arecaceae in
// Miami-Dade County" only says palms are in the shot, so the "in <place>"
// form counts for binomials, not families.
const TAXON_CAT = new RegExp(`^(?:[A-Z][a-z]{2,} ${LATIN_CAT}(?: \\([^)]*\\)| in .+)?|[A-Z][a-z]+(?:idae|inae|iformes|aceae)(?: \\([^)]*\\))?)$`);
export const isTaxon = (title, catList = []) =>
  TAXON_TITLE.test(String(title || '').replace(/^File:/, '').replace(/\.[a-z]+$/i, '')) || catList.some((x) => TAXON_CAT.test(String(x)));

export function subjectOf(c, area) {
  const cats = [].concat(c.cats || []);
  const no = [...new Set(`${c.titleNorm} ${cats.join(' ')}`.match(new RegExp(SUBJECT_NO.source, 'g')) || [])];
  if (isTaxon(c.title, c.catList)) no.push('taxon');
  if (no.length) return { ok: false, no, yes: [] };
  const text = `${c.titleNorm} ${cats.filter((x) => !DATED.test(x)).join(' ')}`;
  const yes = [...new Set(text.match(SUBJECT_YES) || [])];
  const place = area ? text.match(new RegExp(area.source, 'g')) : null;
  return { ok: true, no: [], yes: [...yes, ...new Set(place || [])] };
}

export const meters = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

// A Commons file title -> the URL stored on the landmark (same encoding as
// commonsMatch.resultFor, including ' so it fits in a quoted string).
export const fileUrl = (title) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(String(title).replace(/^File:/, '').replace(/ /g, '_')).replace(/'/g, '%27')}?width=1200`;

// The used-set key for an image URL or file title: the file name, so a
// Special:FilePath URL and an upload.wikimedia.org URL of the same file match.
export const fileKey = (urlOrTitle) => {
  const s = String(urlOrTitle || '');
  const f = /^https?:/.test(s) ? commonsFileFromUrl(s) : { name: s.replace(/^File:/, '').replace(/ /g, '_') };
  return f ? f.name.toLowerCase() : null;
};

// Imageinfo pages -> usable candidates with their distance from (lat, lng)
// and subject, nearest first. Pages without a usable photo, and photos of a
// rejected subject, are dropped (counted in `rejected` when given).
export function candidatesNear(pages, lat, lng, area = null, rejected = null) {
  const out = [];
  for (const p of pages) {
    const base = toCandidate(p);
    if (!base) continue;
    const catList = (p.categories || []).map((x) => String(x.title || '').replace(/^Category:/, ''));
    const c = { ...base, cats: catList.map(norm), catList };
    const subject = subjectOf(c, area);
    if (!subject.ok) {
      if (rejected) for (const w of subject.no) rejected[w] = (rejected[w] || 0) + 1;
      continue;
    }
    const co = p.coordinates?.[0];
    const distanceM = co ? Math.round(meters(lat, lng, co.lat, co.lon)) : null;
    out.push({ candidate: c, distanceM, subject });
  }
  return out.sort((x, y) => (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity));
}

// How strongly a candidate's subject is preferred: 2 for a place word
// (street, building, square, ...), 1 for only the region's place names, 0
// for neutral.
export const strength = (x) => {
  const yes = x.subject?.yes || [];
  if (!yes.length) return 0;
  return yes.some((w) => SUBJECT_YES_ONE.test(w)) ? 2 : 1;
};

// How many landmarks already show a file. used: Map of file key -> count
// (or a Set, counting 1).
const usedCount = (used, x) => {
  const k = fileKey(x.candidate.title);
  return used instanceof Map ? used.get(k) || 0 : used.has(k) ? 1 : 0;
};

// Nearest candidate: unused files first, then files used fewer than
// REUSE_CAP times, then any; the stronger subject first within each.
// Returns { candidate, distanceM, subject, reused, overCap } or null.
export function pickNearest(list, used) {
  if (!list.length) return null;
  const band = (x) => {
    const n = usedCount(used, x);
    return n === 0 ? 0 : n < REUSE_CAP ? 1 : 2;
  };
  for (const b of [0, 1, 2]) {
    for (const k of [2, 1, 0]) {
      const hit = list.find((x) => band(x) === b && strength(x) === k);
      if (hit) return { ...hit, reused: b > 0, overCap: b === 2 };
    }
  }
  return null;
}

// The pick from the first radius tier (250 m, 1 km, 5 km, 10 km) that has
// a file with a preferred subject; only with none of those within 10 km, the
// first tier with a neutral file. Reuse is weighed within a tier, except
// that a file already shown REUSE_CAP times is taken only when no other
// usable file is left at any distance.
export function pickByTier(list, used, tiers = TIERS) {
  const pref = list.filter((x) => x.subject?.yes?.length > 0);
  let last = null;
  for (const pool of [pref, list]) {
    for (const tier of tiers) {
      const pick = pickNearest(pool.filter((x) => x.distanceM != null && x.distanceM <= tier), used);
      if (pick && !pick.overCap) return { pick, tier };
      if (pick && !last) last = { pick, tier };
    }
  }
  return last;
}

export function entryFor(l, pick, tier, how) {
  const base = { id: l.id, region: l.region, source: l.source, name: l.name };
  if (!pick) return { ...base, status: 'none', why: how, filter: SUBJECT_FILTER };
  const c = pick.candidate;
  return {
    ...base,
    status: 'found',
    imageUrl: fileUrl(c.title),
    fileTitle: c.title,
    distanceM: pick.distanceM,
    author: c.author,
    license: c.license,
    licenseUrl: c.licenseUrl,
    pageUrl: c.pageUrl,
    tier,
    reused: pick.reused,
    subjectReason: pick.subject?.yes?.length ? `preferred: ${pick.subject.yes.slice(0, 6).join(', ')}` : 'neutral: no rejected subject, no preferred one',
    categories: c.catList || [],
    filter: SUBJECT_FILTER,
  };
}

// Words the region's files must contain to count in the text-search fallback
// (the catalog's area words from find-commons-photos.mjs).
const PHILLY_AREA = /\b(philadelphia|philly|villanova|radnor|wayne|rosemont|bryn mawr|haverford|ardmore|narberth|wynnewood|merion|conshohocken|manayunk|roxborough|east falls|fishtown|kensington|northern liberties|old city|society hill|center city|rittenhouse|fairmount|university city|south philly|passyunk|delaware county|montgomery county|main line)\b/;
export const REGION_AREA = {
  miami: /\b(miami|coral gables|key biscayne|coconut grove|little havana|wynwood|brickell|south beach|virginia key|pinecrest|doral|hialeah|westchester|kendall|sweetwater|dade|biscayne|surfside|bal harbour|aventura|north miami|homestead)\b/,
  'san-francisco': /\b(san francisco|sf|mission district|north beach|chinatown|soma|hayes valley|castro|haight|richmond district|sunset district|marina|pacific heights|nob hill|russian hill|dogpatch|jackson square|presidio|golden gate park|embarcadero|fishermans wharf|noe valley|bernal heights|potrero hill|japantown|mission bay)\b/,
  'silicon-valley': /\b(palo alto|menlo park|atherton|woodside|portola valley|los altos|mountain view|sunnyvale|cupertino|santa clara|san jose|stanford|silicon valley)\b/,
  philly: PHILLY_AREA,
  villanova: PHILLY_AREA,
  nyc: /\b(new york|nyc|manhattan|brooklyn|queens|bronx|staten island|harlem)\b/,
  'cape-town': /\b(cape town|western cape|table mountain|south africa)\b/,
  madrid: /\b(madrid)\b/,
  'el-escorial': /\b(escorial|san lorenzo)\b/,
  aranjuez: /\b(aranjuez)\b/,
  milan: /\b(milan|milano|monza|lombardy|lombardia)\b/,
  'lake-como': /\b(como|lago di como|bellagio|varenna|menaggio|tremezzo|cernobbio|lecco)\b/,
  abacos: /\b(abaco|abacos|hope town|elbow cay|man o war|guana|green turtle|new plymouth|marsh harbour|bahamas)\b/,
  'park-city': /\b(park city|summit county|deer valley|utah)\b/,
  frankfurt: /\b(frankfurt)\b/,
  paris: /\b(paris)\b/,
  switzerland: /\b(switzerland|schweiz|suisse|svizzera|kandersteg|bern|zurich|geneve|geneva|genf|basel|luzern|lucerne|interlaken|zermatt|lausanne)\b/,
};
// Text-search hits must name the area itself, not just its country:
// "Bahamas" alone matched a cloud photo over the Exumas.
const SEARCH_AREA = {
  abacos: /\b(abaco|abacos|hope town|elbow cay|man o war|guana|green turtle|new plymouth|marsh harbour)\b/,
};
const REGION_QUERY = {
  miami: 'Miami', 'san-francisco': 'San Francisco', 'silicon-valley': 'Palo Alto', philly: 'Philadelphia', villanova: 'Villanova',
  nyc: 'New York City', 'cape-town': 'Cape Town', madrid: 'Madrid', 'el-escorial': 'El Escorial', aranjuez: 'Aranjuez', milan: 'Milan',
  'lake-como': 'Lake Como', abacos: ['Abaco Bahamas', 'Green Turtle Cay', 'Hope Town', 'Marsh Harbour'], 'park-city': 'Park City Utah', frankfurt: 'Frankfurt', paris: 'Paris', switzerland: 'Switzerland',
};

// Visible categories only: hidden ones are tracking noise ("Pages with maps",
// "Uploaded via Flickr2Commons") that would trip the subject filter.
const IMAGEINFO = { prop: 'imageinfo|coordinates|categories', iiprop: 'url|size|mime|extmetadata', colimit: 'max', coprimary: 'primary', clshow: '!hidden', cllimit: 'max' };

// One generator query, following prop continuation (extmetadata for many
// files can spill over) and merging the pages.
async function queryPages(params) {
  const pages = new Map();
  let cont = {};
  for (let round = 0; round < 6; round++) {
    let j;
    // An API error must not read as "no photos here": a busy search backend
    // is waited out, anything else fails the landmark (retried next run).
    for (let tries = 0; ; tries++) {
      j = await api({ action: 'query', ...params, ...IMAGEINFO, ...cont });
      if (!j.error) break;
      if (tries >= 5 || !/too-busy|ratelimited|maxlag|readonly|timeout/i.test(j.error.code || '')) throw new Error(`${j.error.code}: ${j.error.info}`);
      await new Promise((r) => setTimeout(r, 5000 * 2 ** tries));
    }
    for (const p of Object.values(j.query?.pages || {})) {
      const prev = pages.get(p.pageid ?? p.title);
      pages.set(p.pageid ?? p.title, prev ? { ...prev, ...p, imageinfo: prev.imageinfo || p.imageinfo, coordinates: prev.coordinates || p.coordinates, categories: [...(prev.categories || []), ...(p.categories || [])] } : p);
    }
    if (!j.continue) break;
    cont = j.continue;
  }
  return [...pages.values()];
}

async function findFor(l, used) {
  const area = REGION_AREA[l.region] || null;
  const rejected = {};
  // Geosearch returns the nearest files first, so one 10 km query with a
  // generous limit covers every tier; the tiers are applied to its distances.
  const pages = await queryPages({ generator: 'geosearch', ggscoord: `${l.lat}|${l.lng}`, ggsradius: String(TIERS.at(-1)), ggsnamespace: '6', ggslimit: '100' });
  const geo = candidatesNear(pages, l.lat, l.lng, area, rejected);
  let hit = pickByTier(geo, used);
  if (!hit || strength(hit.pick) === 0) {
    // The nearest 100 files can all be wildlife or plants (nature preserves):
    // also ask the search index for place photos geotagged within 10 km.
    const more = await queryPages({ generator: 'search', gsrsearch: `nearcoord:10km,${l.lat},${l.lng} filetype:bitmap (street OR park OR beach OR building OR view OR aerial OR skyline)`, gsrnamespace: '6', gsrlimit: '50' });
    const seen = new Set(geo.map((x) => x.candidate.title));
    const both = [...geo, ...candidatesNear(more, l.lat, l.lng, area, rejected).filter((x) => !seen.has(x.candidate.title))].sort((x, y) => (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity));
    hit = pickByTier(both, used) || hit;
  }
  if (hit) return entryFor(l, hit.pick, hit.tier);
  const top = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([w, n]) => `${w} ${n}`).join(', ');
  const geoWhy = `${pages.length} files within 10 km, none usable${Object.keys(rejected).length ? ` (rejected subjects: ${top(rejected)})` : ''}`;
  // Nothing usable geotagged within 10 km: a photo of the landmark's area or city.
  const words = [l.area, ...[].concat(REGION_QUERY[l.region] || [])].filter(Boolean);
  if (!area || !words.length) return entryFor(l, null, null, `${geoWhy}; no area words for the region`);
  const searchArea = SEARCH_AREA[l.region] || area;
  // Every query's hits are pooled. A geotagged area photo must still be
  // within 25 km ("Ocean Cay" is not Powell Cay); one without a geotag is
  // used only when no geotagged one is left.
  const pool = new Map();
  for (const q of words) {
    const found = await queryPages({ generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '50' });
    for (const x of candidatesNear(found, l.lat, l.lng, area)) {
      if (searchArea.test(`${x.candidate.text} ${x.candidate.cats.join(' ')}`) && (x.distanceM == null || x.distanceM <= 25000)) pool.set(x.candidate.title, x);
    }
  }
  const list = [...pool.values()].sort((x, y) => (x.distanceM ?? Infinity) - (y.distanceM ?? Infinity));
  const near = list.filter((x) => x.distanceM != null);
  const pick = pickNearest(near.length ? near : list, used);
  if (pick) return entryFor(l, pick, 'search', null);
  return entryFor(l, null, null, `${geoWhy}; no usable area photo from a text search for ${words.join(' / ')}`);
}

// Every image already stored on a landmark (core and pack), so a fallback
// prefers a file nobody shows yet.
async function storedImages() {
  const keys = new Map();
  const add = (u) => {
    const k = fileKey(u);
    if (k) keys.set(k, (keys.get(k) || 0) + 1);
  };
  const { ALL_LANDMARKS } = await import('../src/data/regions.js');
  for (const l of ALL_LANDMARKS) for (const u of l.images || []) add(u);
  for (const region of fs.readdirSync('public/places').filter((d) => !d.startsWith('.'))) {
    for (const f of fs.readdirSync(`public/places/${region}`).filter((n) => n.endsWith('.json'))) {
      const data = JSON.parse(fs.readFileSync(`public/places/${region}/${f}`, 'utf8'));
      for (const p of Array.isArray(data) ? data : data.places || []) for (const u of p.images || []) add(u);
    }
  }
  return keys;
}

// A stored pick re-tested against the current title/category rules (and the
// text-search area), so a rule change that needs no new data doesn't force a
// full re-run. Picks that fail are looked up again.
export function stillOk(r) {
  if (r.status !== 'found') return true;
  const cats = r.categories || [];
  const c = { title: r.fileTitle, titleNorm: norm(String(r.fileTitle || '').replace(/^File:/, '').replace(/\.[a-z]+$/i, '')), cats: cats.map(norm), catList: cats };
  if (!subjectOf(c, REGION_AREA[r.region] || null).ok) return false;
  const searchArea = SEARCH_AREA[r.region];
  if (r.tier === 'search' && searchArea && !searchArea.test(`${c.titleNorm} ${c.cats.join(' ')}`)) return false;
  return true;
}

async function main() {
  const [inFile, outFile] = process.argv.slice(2);
  if (!inFile || !outFile) throw new Error('usage: find-fallback-photos.mjs <missing.json> <out.json>');
  const todo = JSON.parse(fs.readFileSync(inFile, 'utf8'));
  const key = (r) => `${r.region}/${r.id}`;
  const done = new Map();
  if (fs.existsSync(outFile)) for (const r of JSON.parse(fs.readFileSync(outFile, 'utf8'))) if (r.filter === SUBJECT_FILTER && !String(r.why || '').startsWith('error') && stillOk(r)) done.set(key(r), r);
  const used = await storedImages();
  const markUsed = (title) => used.set(fileKey(title), (used.get(fileKey(title)) || 0) + 1);
  for (const r of done.values()) if (r.status === 'found') markUsed(r.fileTitle);

  const save = () => {
    const order = new Map(todo.map((l, i) => [key(l), i]));
    const list = [...done.values()].sort((a, b) => (order.get(key(a)) ?? 1e9) - (order.get(key(b)) ?? 1e9));
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(list, null, 1));
  };
  let n = 0;
  for (const l of todo) {
    if (done.has(key(l))) continue;
    let r;
    if (!Number.isFinite(l.lat) || !Number.isFinite(l.lng)) {
      r = { id: l.id, region: l.region, source: l.source, name: l.name, status: 'none', why: 'no lat/lng', filter: SUBJECT_FILTER };
    } else {
      try {
        r = await findFor(l, used);
      } catch (e) {
        r = { id: l.id, region: l.region, source: l.source, name: l.name, status: 'none', why: `error: ${e.message}` };
      }
    }
    if (r.status === 'found') markUsed(r.fileTitle);
    done.set(key(l), r);
    n++;
    console.log(`${done.size}/${todo.length} ${key(l)} ${r.status}${r.status === 'found' ? ` ${r.distanceM ?? '?'} m${r.reused ? ' (reused)' : ''}` : ` (${r.why})`}`);
    if (n % 20 === 0) save();
  }
  save();
  const all = [...done.values()];
  console.log(JSON.stringify({ total: all.length, found: all.filter((r) => r.status === 'found').length, none: all.filter((r) => r.status !== 'found').length }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
