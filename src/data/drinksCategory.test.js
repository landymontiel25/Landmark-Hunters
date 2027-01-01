// The Drinks chip (category id local-life) is bars and clubs, places people
// go out to drink or dance (owner, 2026-12-31). Park City had none: its
// hand-written bars are filed under Food, so OpenStreetMap's bars came in as
// a Drinks-only pack (scripts/osm-import/regions.js parkcity), and the same
// pull filled El Escorial, Aranjuez, Lake Como and the Abacos.
import { describe, expect, it } from 'vitest';
import { countCategory, loadCatalogWithPacks } from '../../scripts/count-category.mjs';
import { isDrinksPlace } from '../../scripts/osm-import/regions.js';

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

describe('Drinks-only import filter', () => {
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

describe('Drinks in the shipped catalog', async () => {
  const regions = await loadCatalogWithPacks();
  const drinksOf = (id) => regions.find((r) => r.id === id).landmarks.filter((l) => l.categories.includes('local-life'));

  it('Park City Drinks is not empty and has the Main Street bars OpenStreetMap maps there', () => {
    const names = drinksOf('park-city').map((l) => l.name);
    expect(names.length).toBeGreaterThan(0);
    // Each one's OpenStreetMap address is on Main Street (pack summary).
    for (const n of ["Flanagan's", 'The Marquis', 'Top of Main Brew Pub']) {
      expect(names).toContain(n);
      expect(drinksOf('park-city').find((l) => l.name === n).summary).toMatch(/on Main Street/);
    }
  });

  it('keeps Park City restaurants out of Drinks', () => {
    const food = regions.find((r) => r.id === 'park-city').landmarks.filter((l) => l.source !== 'osm' && l.categories.includes('food'));
    expect(food.length).toBeGreaterThan(0);
    for (const l of food) expect([l.id, l.categories.includes('local-life')]).toEqual([l.id, false]);
  });

  it('puts no restaurant-only place in Drinks: every imported Drinks place is a bar, pub, beer garden or nightclub', () => {
    for (const r of regions) {
      for (const l of drinksOf(r.id)) {
        expect([r.id, l.name, /restaurant|café|cafe|bakery|ice cream/i.test(l.topic || '')]).toEqual([r.id, l.name, false]);
        if (DRINKS_ONLY_REGIONS.includes(r.id) && l.source === 'osm') expect([l.name, DRINKS_TOPICS.has(l.topic)]).toEqual([l.name, true]);
      }
    }
  });

  it('leaves no Drinks-only region empty', () => {
    const rows = countCategory(regions);
    for (const id of DRINKS_ONLY_REGIONS) expect([id, rows.find((r) => r.region === id).any > 0]).toEqual([id, true]);
  });
});
