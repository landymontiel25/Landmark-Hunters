// Mapr's published guides (PDF DROPPER, owner, 2026-12-25): the context
// builder puts a published guide's text in for its own city and never for
// another, skips retired guides, and the download list and the guide line's
// city include live guides. Fake Firestore only.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeDb } from './fakeDb.testutil.js';
import { liveGuides, publishedGuideContext, publishedGuidesFor, resetCityGuideCacheForTests } from './cityGuideText.js';
import { CITY_GUIDES, guideCityOf, guideListsFor, withoutGuideLines } from './cityGuides.js';

const MIAMI_TEXT = '--- Page 1 ---\nMiami City Guide. Start at the Wynwood Walls, then cafecito at Versailles.';
const seeded = () =>
  fakeDb({
    'city_guides/g_miami0001': { cityId: 'miami', title: 'Miami City Guide', type: 'city', url: 'https://x/m.pdf', fileName: 'Miami-City-Guide.pdf', status: 'live' },
    'city_guides/g_old000001': { cityId: 'miami', title: 'Old Miami Guide', type: 'city', url: 'https://x/o.pdf', status: 'retired', replacedBy: 'g_miami0001' },
    'city_guide_text/g_miami0001': { cityId: 'miami', chunks: 2 },
    'city_guide_text/g_miami0001/chunks/1': { text: ' then cafecito at Versailles.' },
    'city_guide_text/g_miami0001/chunks/0': { text: '--- Page 1 ---\nMiami City Guide. Start at the Wynwood Walls,' },
    'city_guide_text/g_old000001/chunks/0': { text: 'RETIRED TEXT' },
  });

beforeEach(() => {
  resetCityGuideCacheForTests();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('publishedGuidesFor + publishedGuideContext', () => {
  it("includes a published guide's text, chunks in order, for its own city", async () => {
    const cities = await publishedGuidesFor(seeded(), ['miami']);
    expect(cities).toEqual([{ cityId: 'miami', name: 'Miami', guides: [{ guideId: 'g_miami0001', title: 'Miami City Guide', type: 'city', text: MIAMI_TEXT }] }]);
    const ctx = publishedGuideContext(cities);
    expect(ctx.block).toContain(MIAMI_TEXT);
    expect(ctx.block).toContain('PUBLISHED MIAMI GUIDE 1 OF 1: Miami City Guide');
    expect(ctx.block).not.toContain('RETIRED TEXT');
    expect(ctx.rules).toMatch(/from these guides first/);
    expect(ctx.rules).toMatch(/use web_search as usual/);
  });

  it('never for another city, nor for too many cities at once', async () => {
    const db = seeded();
    expect(await publishedGuidesFor(db, ['madrid'])).toEqual([]);
    expect(publishedGuideContext(await publishedGuidesFor(db, ['madrid']))).toBeNull();
    expect(await publishedGuidesFor(db, ['madrid', 'paris', 'milan', 'miami'])).toEqual([]);
    const two = await publishedGuidesFor(db, ['madrid', 'miami']);
    expect(two.map((c) => c.cityId)).toEqual(['miami']);
  });

  it('caches per instance: a new guide shows after the TTL, and no db or a broken one gives none', async () => {
    const db = seeded();
    expect((await liveGuides(db, { now: 1000 })).map((g) => g.guideId)).toEqual(['g_miami0001']);
    db.docs['city_guides/g_paris0001'] = { cityId: 'paris', title: 'Paris Guide', url: 'https://x/p.pdf', status: 'live' };
    expect(await liveGuides(db, { now: 2000 })).toHaveLength(1);
    expect(await liveGuides(db, { now: 1000 + 6 * 60 * 1000 })).toHaveLength(2);
    resetCityGuideCacheForTests();
    expect(await publishedGuidesFor(null, ['miami'])).toEqual([]);
    expect(await publishedGuidesFor({ collection: () => { throw new Error('down'); } }, ['miami'])).toEqual([]);
  });
});

describe("Mapr's download list includes live guides", () => {
  it('guideListsFor merges a live guide under its city with a line; Park City stays', async () => {
    const lists = await guideListsFor(seeded());
    expect(lists['park-city']).toEqual(CITY_GUIDES['park-city']);
    expect(lists.miami.items).toEqual([{ title: 'Miami City Guide', url: 'https://x/m.pdf', fileName: 'Miami-City-Guide.pdf' }]);
    expect(lists.miami.line).toBe('For a more detailed overview, we also offer a complimentary Miami guide, the Miami City Guide, which you may download below.');
    expect(withoutGuideLines(`Answer.\n\n${lists.miami.line}`, lists)).toBe('Answer.');
  });

  it("guideCityOf: Park City as before, else the chat's first city with guides", async () => {
    const lists = await guideListsFor(seeded());
    expect(guideCityOf({ aboutParkCity: true, focus: ['miami'], lists })).toBe('park-city');
    expect(guideCityOf({ aboutParkCity: false, focus: ['madrid', 'miami'], lists })).toBe('miami');
    expect(guideCityOf({ aboutParkCity: false, focus: ['madrid'], lists })).toBeNull();
    expect(guideCityOf({ aboutParkCity: false, focus: ['miami'] })).toBeNull();
  });
});
