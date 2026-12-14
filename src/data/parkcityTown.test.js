import { describe, expect, it } from 'vitest';
import { TOWN_GUIDE_PLACES as TOWN, CITY_GUIDE } from './landmarks.parkcity.town.js';
import { PARK_CITY_LANDMARKS } from './landmarks.parkcity.js';
import { checkPlace } from './factRules.js';

// The Park City city guide's 18 new town places (owner, 2026-12-14), at the
// owner's verified points (OpenStreetMap, 2026-12-14), each with 5 sourced
// facts, guide facts first, under the shared fact rules.

// [id, name, lat, lng], the owner's table, exactly.
const TABLE = [
  ['no-name-saloon', 'No Name Saloon & Grill', 40.643845, -111.496227],
  ['dollys-bookstore', "Dolly's Bookstore", 40.644507, -111.49586],
  ['atticus-coffee-teahouse', 'Atticus Coffee & Teahouse', 40.647248, -111.497823],
  ['java-cow-cafe-bakery', 'Java Cow Café & Bakery', 40.643251, -111.495332],
  ['mountain-town-olive-oil', 'Mountain Town Olive Oil Co', 40.645956, -111.497371],
  ['old-town-cellars', 'Old Town Cellars', 40.643347, -111.495317],
  ['alpine-distilling-social-club', 'Alpine Distilling Social Aid & Pleasure Club', 40.643109, -111.495081],
  ['burns-cowboy-shop', 'Burns Cowboy Shop', 40.642951, -111.49568],
  ['summit-gallery-park-city', 'Summit Gallery', 40.647529, -111.498447],
  ['trove-gallery-park-city', 'Trove Gallery', 40.647792, -111.498173],
  ['montgomery-lee-fine-art', 'Montgomery-Lee Fine Art', 40.645827, -111.496922],
  ['gallery-mar-park-city', 'Gallery MAR', 40.643749, -111.49564],
  ['banksy-camera-man-and-flower', 'Banksy "Camera Man and Flower"', 40.643153, -111.495421],
  ['franz-the-bear', 'Franz the Bear', 40.645239, -111.49659],
  ['pantheon-of-muses', 'A Pantheon of Muses', 40.646363, -111.49578],
  ['ecker-hill-ski-jump', 'Ecker Hill', 40.740781, -111.575202],
  ['le-depot-park-city', 'Le Depot', 40.646708, -111.497416],
  ['snowglobe-stroll', 'Snowglobe Stroll', 40.645746, -111.497007],
];

describe('Park City city guide town places', () => {
  it('has each of the 18 exactly once, at its exact verified point', () => {
    expect(TOWN).toHaveLength(18);
    for (const [id, name, lat, lng] of TABLE) {
      const hits = TOWN.filter((l) => l.id === id);
      expect([id, hits.length]).toEqual([id, 1]);
      expect([hits[0].name, hits[0].lat, hits[0].lng]).toEqual([name, lat, lng]);
    }
    expect(new Set(TOWN.map((l) => l.name)).size).toBe(18);
  });

  it('uses ids no other Park City place has', () => {
    const town = new Map(TOWN.map((l) => [l.id, l.name]));
    // Once wired into PARK_CITY_LANDMARKS, an id there may only be the same place.
    const clashes = PARK_CITY_LANDMARKS.filter((l) => town.has(l.id) && town.get(l.id) !== l.name).map((l) => l.id);
    expect(clashes).toEqual([]);
    for (const id of town.keys()) expect([id, PARK_CITY_LANDMARKS.filter((l) => l.id === id).length <= 1]).toEqual([id, true]);
  });

  it('files every place in Park City with a summary, no stored photo, and Main Street or Pinebrook', () => {
    for (const l of TOWN) {
      expect([l.id, l.region, l.images, typeof l.summary, typeof l.free, l.typicalMinutes > 0]).toEqual([l.id, 'park-city', [], 'string', 'boolean', true]);
      expect([l.id, l.categories.every(Boolean)]).toEqual([l.id, true]);
      expect([l.id, l.neighborhood]).toEqual([l.id, l.id === 'ecker-hill-ski-jump' ? 'Pinebrook' : 'Main Street']);
    }
  });

  it('gives every place exactly 5 facts, guide first, each citing an https page', () => {
    const bad = [];
    for (const l of TOWN) {
      if (l.facts.length !== 5) bad.push(`${l.id}: ${l.facts.length} facts`);
      if (new Set(l.facts).size !== l.facts.length) bad.push(`${l.id}: a fact is listed twice`);
      if (l.factSources[l.facts[0]] !== CITY_GUIDE) bad.push(`${l.id}: first fact is not the guide's`);
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources)) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
      // Real web facts alongside the guide's: at least 3 from other pages.
      if (l.facts.filter((f) => l.factSources[f] !== CITY_GUIDE).length < 3) bad.push(`${l.id}: under 3 web facts`);
    }
    expect(bad).toEqual([]);
  });

  it('keeps facts, summaries and tips to the shared fact rules', () => {
    expect(TOWN.flatMap(checkPlace)).toEqual([]);
  });

  it('keeps summaries free of "free", "first" claims and dashes, and makes no Sundance claim', () => {
    const bad = [];
    for (const l of TOWN) {
      if (/\bfree\b|\bfirst\b|[–—]/i.test(l.summary)) bad.push(`${l.id} summary: ${l.summary}`);
      for (const s of [...l.facts, l.summary]) if (/sundance/i.test(s)) bad.push(`${l.id}: ${s}`);
    }
    expect(bad).toEqual([]);
  });

  it('marks the Banksy as the guide\'s must check-in through firstTimerPriority', () => {
    expect(TOWN.filter((l) => l.firstTimerPriority === 'High').map((l) => l.id)).toEqual(['banksy-camera-man-and-flower']);
  });

  it('flags the derived Pantheon of Muses pin and only it', () => {
    expect(TOWN.filter((l) => l.pinNote).map((l) => l.id)).toEqual(['pantheon-of-muses']);
    expect(TOWN.find((l) => l.id === 'pantheon-of-muses').pinNote).toMatch(/^DERIVED/);
  });

  it('marks the Snowglobe Stroll seasonal (December to early January) and says so in a fact', () => {
    const globes = TOWN.find((l) => l.id === 'snowglobe-stroll');
    expect(globes.seasonalClosure).toMatchObject({ fromMonth: 2, toMonth: 11 });
    expect(globes.facts.some((f) => /seasonal, Winter 2026-27/.test(f))).toBe(true);
    expect(TOWN.filter((l) => l.seasonalClosure).map((l) => l.id)).toEqual(['snowglobe-stroll']);
  });

  it('notes the 21-and-over bars in their facts', () => {
    for (const id of ['no-name-saloon', 'old-town-cellars', 'alpine-distilling-social-club'])
      expect([id, TOWN.find((l) => l.id === id).facts.some((f) => /\b21 and over\b/.test(f))]).toEqual([id, true]);
  });
});
