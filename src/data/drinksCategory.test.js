// The Nightlife chip (category id local-life; it read "Drinks" until
// 2027-01-01) is bars, clubs and party places, places people go out to
// drink or dance (owner, 2026-12-31). Food stays separate. Park City had
// none: its hand-written bars are filed under Food, so OpenStreetMap's bars
// came in as a bars-only pack (scripts/osm-import/regions.js parkcity), and
// the same pull filled El Escorial, Aranjuez, Lake Como and the Abacos.
import { describe, expect, it } from 'vitest';
import { countCategory, loadCatalogWithPacks } from '../../scripts/count-category.mjs';
import { isDrinksPlace } from '../../scripts/osm-import/regions.js';
import { SECOND_CATEGORIES } from './secondCategories.js';
import { ALL_LANDMARKS, INTERESTS, registerPlaces } from './regions.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { readFileSync } from 'node:fs';
import { SHORT_CATEGORY } from './categoryLabels.js';
import { passesMapCategories } from '../components/MapCategoryBar.jsx';

const DRINKS_TOPICS = new Set(['bar', 'pub', 'beer garden', 'nightclub']);
const DRINKS_ONLY_REGIONS = ['park-city', 'el-escorial', 'aranjuez', 'lake-como', 'abacos'];

describe('count-category script', () => {
  it('counts a category per region, first and anywhere in categories', () => {
    const rows = countCategory(
      [
        { id: 'a', landmarks: [{ categories: ['local-life'] }, { categories: ['food', 'local-life'] }, { categories: ['food'] }] },
        { id: 'b', landmarks: [] },
      ],
      'local-life'
    );
    expect(rows).toEqual([
      { region: 'a', primary: 1, any: 2 },
      { region: 'b', primary: 0, any: 0 },
    ]);
  });
});

describe('Nightlife chip name', () => {
  it('reads Nightlife on the Landmarks and Map chips, and no category is called Drinks', () => {
    expect(SHORT_CATEGORY['local-life']).toBe('Nightlife');
    expect(INTERESTS.find((i) => i.id === 'local-life').label).toBe('Nightlife');
    expect(Object.values(SHORT_CATEGORY).filter((v) => /drinks/i.test(v))).toEqual([]);
    expect(INTERESTS.filter((i) => /drinks/i.test(i.label))).toEqual([]);
  });
});

describe('bars-only import filter', () => {
  it('keeps bars, pubs, beer gardens and nightclubs, and nothing else', () => {
    for (const amenity of ['bar', 'pub', 'biergarten', 'nightclub']) expect(isDrinksPlace({ amenity, name: 'The Marquis' })).toBe(true);
    for (const tags of [{ amenity: 'restaurant', name: 'Riverhorse' }, { amenity: 'cafe', name: 'Atticus' }, { shop: 'art', name: 'Lurie Gallery' }])
      expect(isDrinksPlace(tags)).toBe(false);
  });

  it('drops cafés, restaurants and sports-club bars by name or description, and a bar named just "Bar"', () => {
    for (const name of ['Café Abraxas', 'Café-Bar Paquito', 'Bar Caffè Mondo', 'Bar Pasticceria Cerutti', 'Mesón de Nico', 'Tennis Club', 'Bar'])
      expect([name, isDrinksPlace({ amenity: 'bar', name })]).toEqual([name, false]);
    expect(isDrinksPlace({ amenity: 'pub', name: 'Bar Los Chicos', description: 'Cafetería conocida como Los Chicos.' })).toBe(false);
  });

  it('where "bar" means a coffee bar (Italy), keeps a bar only when its name says drinks', () => {
    expect(isDrinksPlace({ amenity: 'bar', name: 'Bar Gianni' }, { barMeansCafe: true })).toBe(false);
    expect(isDrinksPlace({ amenity: 'bar', name: 'Vineria Vitani' }, { barMeansCafe: true })).toBe(true);
    expect(isDrinksPlace({ amenity: 'pub', name: 'Olde England' }, { barMeansCafe: true })).toBe(true);
  });
});

describe('Nightlife in the shipped catalog', async () => {
  const regions = await loadCatalogWithPacks();
  const drinksOf = (id) => regions.find((r) => r.id === id).landmarks.filter((l) => l.categories.includes('local-life'));

  it('Park City Nightlife is not empty and has the Main Street bars OpenStreetMap maps there', () => {
    const names = drinksOf('park-city').map((l) => l.name);
    expect(names.length).toBeGreaterThan(0);
    // Each one's OpenStreetMap address is on Main Street (pack summary).
    for (const n of ["Flanagan's", 'The Marquis', 'Top of Main Brew Pub']) {
      expect(names).toContain(n);
      expect(drinksOf('park-city').find((l) => l.name === n).summary).toMatch(/on Main Street/);
    }
  });

  it('keeps Park City restaurants out of Nightlife, except the bars on the evidence list (secondCategories.js)', () => {
    const food = regions.find((r) => r.id === 'park-city').landmarks.filter((l) => l.source !== 'osm' && l.categories.includes('food'));
    expect(food.length).toBeGreaterThan(0);
    const both = food.filter((l) => l.categories.includes('local-life')).map((l) => l.id);
    expect(both.sort()).toEqual(
      Object.keys(SECOND_CATEGORIES)
        .filter((k) => k.startsWith('park-city/'))
        .map((k) => k.slice('park-city/'.length))
        .sort()
    );
    // Restaurants with a bar inside stay Food only.
    for (const id of ['butchers-chop-house', 'baan-thai-park-city', 'sterling-steak-and-lounge', 'legends-bar-and-grill-park-city'])
      expect([id, food.find((l) => l.id === id).categories]).toEqual([id, ['food']]);
  });

  it('shows a two-category place under either chip on the Map (and in its clusters), once', () => {
    const saloon = regions.find((r) => r.id === 'park-city').landmarks.find((l) => l.id === 'no-name-saloon');
    expect(saloon.categories).toEqual(['food', 'local-life']);
    expect(passesMapCategories(['local-life'], saloon)).toBe(true);
    expect(passesMapCategories(['food'], saloon)).toBe(true);
    expect(passesMapCategories(['food', 'local-life'], saloon)).toBe(true);
    expect(passesMapCategories(['sports'], saloon)).toBe(false);
    expect(passesMapCategories('all', saloon)).toBe(true);
    // One catalog entry, so one pin: the Map plots ALL_LANDMARKS once each.
    expect(ALL_LANDMARKS.filter((l) => l.regionId === 'park-city' && l.id === 'no-name-saloon')).toHaveLength(1);
  });

  it('puts no restaurant-only place in Nightlife: every imported Nightlife place is a bar, pub, beer garden or nightclub', () => {
    for (const r of regions) {
      for (const l of drinksOf(r.id)) {
        // A restaurant on the evidence list is a bar too (Food first).
        if (SECOND_CATEGORIES[`${r.id}/${l.id}`]) continue;
        expect([r.id, l.name, /restaurant|café|cafe|bakery|ice cream/i.test(l.topic || '')]).toEqual([r.id, l.name, false]);
        if (DRINKS_ONLY_REGIONS.includes(r.id) && l.source === 'osm') expect([l.name, DRINKS_TOPICS.has(l.topic)]).toEqual([l.name, true]);
      }
    }
  });

  it('leaves no bars-only region empty', () => {
    const rows = countCategory(regions);
    for (const id of DRINKS_ONLY_REGIONS) expect([id, rows.find((r) => r.region === id).any > 0]).toEqual([id, true]);
  });

  // Lake Como's Nightlife chip listed nothing before the bars-only pack
  // (0 on 2026-12-30, count-category.mjs); the Map's filter now plots its
  // bars, and every one it plots is a bar, pub, beer garden or nightclub.
  it('the Nightlife filter shows Lake Como bars, where it used to come up empty', () => {
    const shown = ALL_LANDMARKS.filter((l) => l.regionId === 'lake-como' && passesMapCategories(['local-life'], l));
    expect(shown.length).toBeGreaterThan(0);
    const imported = shown.filter((l) => l.source === 'osm');
    expect(imported.length).toBeGreaterThan(0);
    for (const l of imported) expect([l.name, DRINKS_TOPICS.has(l.topic)]).toEqual([l.name, true]);
  });

  // Miami's imported restaurants whose own source calls them a bar
  // (secondCategories.js) show under both chips; the pack file still says Food.
  it('shows Miami restaurants that are also bars under Nightlife and Food, once each', () => {
    const miami = regions.find((r) => r.id === 'miami').landmarks;
    const listed = Object.keys(SECOND_CATEGORIES).filter((k) => k.startsWith('miami/')).map((k) => k.slice('miami/'.length));
    expect(listed.length).toBeGreaterThan(0);
    for (const id of listed) {
      const l = miami.find((x) => x.id === id);
      expect([id, l.categories]).toEqual([id, ['food', 'local-life']]);
      expect(passesMapCategories(['local-life'], l)).toBe(true);
      expect(passesMapCategories(['food'], l)).toBe(true);
      expect(ALL_LANDMARKS.filter((x) => x.regionId === 'miami' && x.id === id)).toHaveLength(1);
    }
  });

  // A pack can be registered again (a retried load, the server's loader):
  // it adds nothing and the second category isn't added twice.
  it('registering the Miami Food pack again adds no duplicates and keeps Food then Nightlife', () => {
    const pack = PLACE_PACKS.find((p) => p.region === 'miami' && p.category === 'food');
    const before = ALL_LANDMARKS.length;
    expect(registerPlaces(JSON.parse(readFileSync(`public/${pack.file}`, 'utf8')))).toBe(0);
    expect(registerPlaces(JSON.parse(readFileSync(`public/${pack.file}`, 'utf8')))).toBe(0);
    expect(ALL_LANDMARKS.length).toBe(before);
    const miami = regions.find((r) => r.id === 'miami').landmarks;
    for (const id of ['osm-n14190528506', 'osm-n6019697637']) {
      expect(miami.filter((l) => l.id === id)).toHaveLength(1);
      expect(ALL_LANDMARKS.filter((l) => l.regionId === 'miami' && l.id === id)).toHaveLength(1);
      expect([id, miami.find((l) => l.id === id).categories]).toEqual([id, ['food', 'local-life']]);
    }
  });

  it('keeps Nightlife-only places out of Food', () => {
    let nightOnly = 0;
    for (const r of regions) {
      for (const l of r.landmarks.filter((x) => x.categories[0] === 'local-life')) {
        nightOnly += 1;
        expect([r.id, l.name, passesMapCategories(['food'], l)]).toEqual([r.id, l.name, false]);
      }
    }
    expect(nightOnly).toBeGreaterThan(0);
    // Park City's Main Street bars are Nightlife, not Food.
    const pc = regions.find((r) => r.id === 'park-city').landmarks;
    for (const n of ["Flanagan's", 'The Marquis', 'Top of Main Brew Pub']) expect(passesMapCategories(['food'], pc.find((l) => l.name === n))).toBe(false);
  });
});
