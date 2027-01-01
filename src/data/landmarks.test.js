import { existsSync, readFileSync } from 'node:fs';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { describe, expect, it } from 'vitest';
import { SECOND_CATEGORIES } from './secondCategories.js';
import { ALL_LANDMARKS, INTERESTS, REGIONS, sortInterests, canonicalLandmarkId, legacyLandmarkIds, getRegion, getLandmark } from './regions';

const KNOWN = new Set(INTERESTS.map((i) => i.id));

describe('landmark catalog', () => {
  // One category each, except a place on the evidence-backed list in
  // secondCategories.js, which has exactly that second one (2026-12-31).
  it('gives every landmark exactly one known category, or the listed second one', () => {
    const ok = (l) => {
      if (!Array.isArray(l.categories) || !l.categories.every((c) => KNOWN.has(c))) return false;
      const second = SECOND_CATEGORIES[`${l.regionId}/${l.id}`];
      return second ? l.categories.length === 2 && l.categories[1] === second.category && l.categories[0] !== second.category : l.categories.length === 1;
    };
    const bad = ALL_LANDMARKS.filter((l) => !ok(l));
    expect(bad.map((l) => `${l.regionId}/${l.id}: ${JSON.stringify(l.categories)}`)).toEqual([]);
  });

  it('lists a second category only with evidence, for a landmark that exists', () => {
    // Imported places (place packs) are listed too; they get it as they load.
    const packed = PLACE_PACKS.flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
    for (const [key, { category, evidence }] of Object.entries(SECOND_CATEGORIES)) {
      expect(KNOWN.has(category)).toBe(true);
      expect(evidence).toMatch(/^https:\/\//);
      const l = ALL_LANDMARKS.find((x) => `${x.regionId}/${x.id}` === key) || packed.find((x) => `${x.region}/${x.id}` === key);
      expect(l, key).toBeTruthy();
      // An OpenStreetMap element, or a source the landmark itself cites.
      const osm = /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(evidence);
      expect([key, osm || Object.values(l.factSources || {}).includes(evidence)]).toEqual([key, true]);
    }
  });

  it('keeps Nightlife to bars, clubs, live music and shows (Entertainment folded in)', () => {
    const local = ALL_LANDMARKS.filter((l) => l.categories[0] === 'local-life').map((l) => l.id);
    expect(local.length).toBeLessThanOrEqual(160);
    expect(local).toContain('ball-and-chain');
    expect(local).not.toContain('calle-ocho');
  });

  // A hotel is not a restaurant: the Test tab's "Something to eat" mood is
  // every Food landmark, so a lodging filed under Food shows up as dinner.
  // These are real restaurants (a hotel's restaurant, a roadside burger inn,
  // and Park City Mountain's on-mountain ski lodges, which serve food and
  // have no rooms).
  it('never files lodging under Food (except restaurants with a hotel/inn in the name)', () => {
    const LODGING = /\b(hotel|inn|motel|hostel|resort|lodge|suites)\b/i;
    const RESTAURANTS_IN_HOTELS = new Set(['hotel-ristorante-la-darsena', 'derby-grill-monza', 'alpine-inn-zotts-rossottis', 'hope-town-inn-marina', 'abaco-inn', 'abaco-beach-resort', 'firefly-sunset-resort', 'glitretind-stein-eriksen', 'royal-street-cafe', 'mid-mountain-lodge-park-city', 'red-pine-lodge-canyons']);
    const bad = ALL_LANDMARKS.filter(
      (l) => l.categories[0] === 'food' && LODGING.test(l.name) && !RESTAURANTS_IN_HOTELS.has(l.id)
    );
    expect(bad.map((l) => `${l.regionId}/${l.id}: ${l.name}`)).toEqual([]);
    const stays = ALL_LANDMARKS.filter((l) => l.categories[0] === 'food' && /\b(modern|boutique) hotel\b|\bguest rooms\b/i.test(l.summary));
    expect(stays.map((l) => `${l.regionId}/${l.id}`)).toEqual([]);
  });

  it('files theaters, opera houses and cinemas under Art & Culture (or Nightlife for music clubs), and nightclubs under Nightlife', () => {
    const VENUE = /\b(theat(er|re)|teatro|cinema|opera house|music hall|concert hall)\b/i;
    const badVenue = ALL_LANDMARKS.filter((l) => VENUE.test(l.name) && !['history-culture', 'local-life'].includes(l.categories[0]));
    expect(badVenue.map((l) => `${l.regionId}/${l.id}: ${l.categories[0]}`)).toEqual([]);
    const badClub = ALL_LANDMARKS.filter((l) => /\bnightclub\b/i.test(l.summary) && !['local-life', 'entertainment'].includes(l.categories[0]));
    expect(badClub.map((l) => `${l.regionId}/${l.id}`)).toEqual([]);
    expect(ALL_LANDMARKS.find((l) => l.id === 'le-duplex').categories).toEqual(['local-life']);
  });

  it('keeps cost and the free flag consistent for paid venues', () => {
    const PAID_KINDS = new Set(['food', 'stadiums', 'local-life', 'formula-1']);
    const bad = ALL_LANDMARKS.filter((l) => PAID_KINDS.has(l.categories[0]) && l.free === true && /^\$/.test(l.cost || ''));
    expect(bad.map((l) => `${l.regionId}/${l.id}: ${l.cost}`)).toEqual([]);
  });

  it('never repeats a region/id pair', () => {
    const keys = ALL_LANDMARKS.map((l) => `${l.regionId}/${l.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// Per-landmark records are looked up by id alone in several places (check-ins,
// ratings, reviews, photos), so an id shared by two cities makes a visit to one
// show up as a visit to the other.
describe('landmark ids and data', () => {
  it('uses every landmark id in only one region', () => {
    const seen = new Map();
    const dupes = [];
    for (const l of ALL_LANDMARKS) {
      if (seen.has(l.id)) dupes.push(`${l.id}: ${seen.get(l.id)}, ${l.regionId}`);
      else seen.set(l.id, l.regionId);
    }
    expect(dupes).toEqual([]);
  });

  it('only lists real image URLs (https, or a file that exists in public/)', () => {
    const bad = [];
    for (const l of ALL_LANDMARKS)
      for (const src of l.images || []) {
        const ok =
          typeof src === 'string' &&
          (/^https:\/\/[^\s"\\]+$/.test(src) || (src.startsWith('/landmarks/') && existsSync(`public${src}`)));
        if (!ok) bad.push(`${l.regionId}/${l.id}: ${src}`);
      }
    expect(bad).toEqual([]);
  });

  it('has numeric coordinates, minutes, facts and a free flag for every landmark', () => {
    const bad = ALL_LANDMARKS.filter(
      (l) =>
        !Number.isFinite(l.lat) ||
        !Number.isFinite(l.lng) ||
        !(l.typicalMinutes > 0) ||
        typeof l.free !== 'boolean' ||
        !Array.isArray(l.facts) ||
        !l.name?.trim()
    );
    expect(bad.map((l) => `${l.regionId}/${l.id}`)).toEqual([]);
  });

  it('keeps each landmark near its own city (catches mis-geocoded pins)', () => {
    // Real exceptions: airports and a NASA station that sit well outside
    // their city's search box. A serving airport is often in another town
    // (Salt Lake City for Park City, Beauvais for Paris), so the Airports
    // category is exempt; airports.test.js pins each new airport to its
    // OpenStreetMap aerodrome instead.
    const allowed = new Set(['milan-malpensa-airport', 'nasa-robledo-de-chavela']);
    const MARGIN = 0.1; // degrees, roughly 11 km
    const bad = [];
    for (const r of REGIONS) {
      if (r.worldwide) continue;
      const v = r.viewbox;
      for (const l of r.landmarks) {
        if (allowed.has(l.id) || l.categories?.[0] === 'airports') continue;
        if (l.lat < v.minLat - MARGIN || l.lat > v.maxLat + MARGIN || l.lng < v.minLng - MARGIN || l.lng > v.maxLng + MARGIN)
          bad.push(`${r.id}/${l.id} (${l.lat}, ${l.lng})`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('catalog text and image hygiene', () => {
  const textOf = (l) => [l.name, l.summary, l.tip, l.neighborhood, l.cost, ...(l.facts || [])].filter((s) => typeof s === 'string');

  it('has no escape/entity artifacts or placeholder text in user-visible strings', () => {
    // Control characters are what this check looks for.
    // eslint-disable-next-line no-control-regex
    const ARTIFACT = /&(?:[a-z]+|#\d+|#x[0-9a-f]+);|[a-z]x(?:27|22|26)[a-z]|\\u[0-9a-f]{4}|\\[nt"']|%[0-9A-F]{2}|\*\*|`|\bundefined\b|\bnull\b|\bNaN\b|\bTODO\b|lorem ipsum|[\u0000-\u001f ​�]/i;
    const bad = [];
    for (const l of ALL_LANDMARKS)
      for (const s of textOf(l)) {
        if (ARTIFACT.test(s) || / {2,}/.test(s) || s !== s.trim() || !s.length) bad.push(`${l.regionId}/${l.id}: ${s.slice(0, 80)}`);
      }
    expect(bad).toEqual([]);
  });

  it('has balanced curly quotes and parentheses', () => {
    const count = (s, re) => (s.match(re) || []).length;
    const bad = [];
    for (const l of ALL_LANDMARKS)
      for (const s of textOf(l))
        if (count(s, /“/g) !== count(s, /”/g) || count(s, /\(/g) !== count(s, /\)/g)) bad.push(`${l.regionId}/${l.id}: ${s.slice(0, 80)}`);
    expect(bad).toEqual([]);
  });

  // The Abacos summaries are the owner's own "What it is" lines, some short ("A local craft stop.").
  it('gives every landmark a name and a summary of real sentences', () => {
    const bad = ALL_LANDMARKS.filter((l) => !l.summary || l.summary.trim().length < (l.whatItIs ? 10 : 20) || !/[.!?)"”']$/.test(l.summary.trim()));
    expect(bad.map((l) => `${l.regionId}/${l.id}`)).toEqual([]);
  });

  it('uses only valid, in-range coordinates (no zeros, no flipped signs for the Americas)', () => {
    const WEST = new Set(['miami', 'san-francisco', 'silicon-valley', 'nyc', 'philly', 'villanova']);
    const bad = ALL_LANDMARKS.filter(
      (l) => l.lat === 0 || l.lng === 0 || Math.abs(l.lat) > 90 || Math.abs(l.lng) > 180 || (WEST.has(l.regionId) && (l.lng >= 0 || l.lat <= 0))
    );
    expect(bad.map((l) => `${l.regionId}/${l.id}`)).toEqual([]);
  });

  it('folds Coral Gables and Key Biscayne into Miami, old ids still resolve', () => {
    expect(REGIONS.map((r) => r.id)).not.toContain('coral-gables');
    expect(REGIONS.map((r) => r.id)).not.toContain('key-biscayne');
    expect(getRegion('coral-gables')?.id).toBe('miami');
    expect(getLandmark('coral-gables', 'merrick-house')?.name).toMatch(/Merrick/);
    expect(ALL_LANDMARKS.find((l) => l.id === 'merrick-house')?.regionId).toBe('miami');
  });

  // Owner, 2026-10-27 cut Miami to their top 100; owner, 2026-11-07 put every
  // removed place back (179 hand-picked, 881 imported). Airports are always
  // landmarks (owner, 2026-10-29).
  it('keeps every Miami place, the top 100 and the ones put back', () => {
    const packed = PLACE_PACKS.filter((p) => p.region === 'miami').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
    const all = [...getRegion('miami').landmarks, ...packed];
    expect(new Set(all.map((l) => l.id)).size).toBe(all.length);
    // 178: Miami Seaquarium deleted (closed for good; owner, 2026-11-08).
    // 177: 1 Alhambra Plaza deleted for good (an office building; owner, 2026-11-11).
    // 176: Hyatt Regency Coral Gables deleted for good (just a hotel, not a
    // landmark; owner, 2026-11-15).
    // 178: 176 + Fort Lauderdale-Hollywood and President Donald J. Trump
    // International Airports (2026-12-26, landmarks.airports.js).
    expect(getRegion('miami').landmarks).toHaveLength(178);
    expect(all.some((l) => l.id === 'hyatt-regency-coral-gables' || /hyatt/i.test(l.name))).toBe(false);
    expect(all.some((l) => l.id === 'one-alhambra-plaza' || /alhambra (tower )?plaza/i.test(l.name))).toBe(false);
    expect(all.some((l) => l.id === 'miami-seaquarium' || /seaquarium/i.test(l.name))).toBe(false);
    // 881: Alhambra Tower Plaza (an office plaza mapped as a park) dropped too (owner, 2026-11-12).
    // 869: 12 places closed for good dropped (overrides.json, 2026-12-08).
    expect(packed).toHaveLength(869);
    expect(all.filter((l) => (l.categories || []).includes('airports')).map((l) => l.name)).toEqual(expect.arrayContaining(['Miami International Airport']));
    expect(all.map((l) => l.name)).toEqual(expect.arrayContaining(['Vizcaya Museum and Gardens', 'Wynwood Walls', 'The Kampong', 'World Erotic Art Museum', 'Venetian Pool']));
  });

  it('keeps every region well formed (unique id, center inside its own map bounds)', () => {
    expect(new Set(REGIONS.map((r) => r.id)).size).toBe(REGIONS.length);
    const bad = REGIONS.filter((r) => {
      const v = r.viewbox;
      const c = r.center;
      return !r.name || !(v.minLat < v.maxLat && v.minLng < v.maxLng) || (c && (c.lat < v.minLat || c.lat > v.maxLat || c.lng < v.minLng || c.lng > v.maxLng));
    });
    expect(bad.map((r) => r.id)).toEqual([]);
  });

  it('only lists https image URLs on known hosts, with no repeats inside one landmark', () => {
    // live.staticflickr.com: CC BY / CC BY-SA Flickr photos of Park City
    // runs (2026-12-16, credits in imageCredits.js).
    const HOSTS = new Set(['commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org', 'www.miamibeachfl.gov', 'www.villanova.edu', 'live.staticflickr.com']);
    // The one Unsplash License photo (docs/photos.md, exception of
    // 2026-12-16, pending the owner's confirmation): Homerun's trail sign.
    // Unsplash is not a known host for any other place.
    const ONE_OFF = { 'park-city/homerun-park-city': 'images.unsplash.com' };
    const bad = [];
    for (const l of ALL_LANDMARKS) {
      const imgs = l.images || [];
      if (new Set(imgs).size !== imgs.length) bad.push(`${l.regionId}/${l.id}: repeated image`);
      for (const src of imgs) {
        const host = src.startsWith('https://') ? new URL(src).host : null;
        if (host && !HOSTS.has(host) && ONE_OFF[`${l.regionId}/${l.id}`] !== host) bad.push(`${l.regionId}/${l.id}: ${src}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('never reuses one photo across different cities (a photo of Rome on a Philly arboretum)', () => {
    const owner = new Map();
    const bad = [];
    for (const l of ALL_LANDMARKS)
      for (const src of l.images || []) {
        const prev = owner.get(src);
        if (prev && prev !== l.regionId) bad.push(`${prev} & ${l.regionId}/${l.id}: ${src.slice(0, 90)}`);
        else owner.set(src, l.regionId);
      }
    expect(bad).toEqual([]);
  });
});

describe('image credits', () => {
  it('has a credit (author + license) for every stored Commons photo that has one, and none for photos not in use', async () => {
    const { IMAGE_CREDITS } = await import('./imageCredits.js');
    const used = new Set(ALL_LANDMARKS.flatMap((l) => l.images || []));
    const unused = Object.keys(IMAGE_CREDITS).filter((u) => !used.has(u));
    expect(unused).toEqual([]);
    for (const c of Object.values(IMAGE_CREDITS)) {
      expect(c.license).toBeTruthy();
      if (!/^(public domain|cc0)/i.test(c.license)) expect(c.author).toBeTruthy();
    }
  });
});

describe('canonicalLandmarkId (renamed San Francisco ids)', () => {
  it('maps pre-rename San Francisco records to the new ids and leaves everything else alone', () => {
    expect(canonicalLandmarkId('washington-square-park', 'san-francisco')).toBe('washington-square-park-sf');
    expect(canonicalLandmarkId('the-battery', 'san-francisco')).toBe('the-battery-sf');
    expect(canonicalLandmarkId('the-battery', 'nyc')).toBe('the-battery');
    expect(canonicalLandmarkId('ferry-building', 'san-francisco')).toBe('ferry-building');
    const sfIds = new Set(ALL_LANDMARKS.filter((l) => l.regionId === 'san-francisco').map((l) => l.id));
    expect(sfIds.has(canonicalLandmarkId('the-battery', 'san-francisco'))).toBe(true);
  });

  it('lists the old ids a renamed landmark was stored under', () => {
    expect(legacyLandmarkIds('washington-square-park-sf', 'san-francisco')).toEqual(['washington-square-park']);
    expect(legacyLandmarkIds('ferry-building', 'san-francisco')).toEqual([]);
    expect(legacyLandmarkIds('the-battery-sf', 'nyc')).toEqual([]);
  });
});

describe('sortInterests', () => {
  it('orders A–Z by default, newest and oldest by when the category was added', () => {
    expect(sortInterests(INTERESTS)[0].label).toBe('10/10 Benches');
    expect(sortInterests(INTERESTS, 'newest')[0].id).toBe('attractions');
    expect(sortInterests(INTERESTS, 'oldest')[0].id).toBe('history-culture');
    expect(new Set(INTERESTS.map((i) => i.added)).size).toBe(INTERESTS.length);
  });
});
