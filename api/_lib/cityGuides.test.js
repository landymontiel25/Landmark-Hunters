// Mapr's guide list (api/_lib/cityGuides.js) is built from the app's
// (src/data/cityGuides.js), so the Itinerary buttons and Mapr's buttons never
// point at different PDFs; and those URLs are the ones Mapr's guide texts
// name.
import { existsSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { CITY_GUIDES } from './cityGuides.js';
import { CITY_GUIDES as APP_GUIDES, guidesFor } from '../../src/data/cityGuides.js';
import { PARK_CITY_GUIDE_PDF } from './parkCityGuide.js';
import { PARK_CITY_TOWN_GUIDE_PDF } from './parkCityTownGuide.js';

describe('city guides, one list', () => {
  it('Mapr has the same cities, names, titles and URLs as the app', () => {
    expect(Object.keys(CITY_GUIDES)).toEqual(Object.keys(APP_GUIDES));
    for (const [id, g] of Object.entries(APP_GUIDES)) {
      expect(CITY_GUIDES[id].name).toBe(g.name);
      expect(CITY_GUIDES[id].items).toEqual(g.items);
      expect(guidesFor(id)).toEqual(g.items);
    }
  });

  it("Park City's PDFs are the ones Mapr's guide texts name, and the line is unchanged", () => {
    expect(CITY_GUIDES['park-city'].items).toEqual([
      { title: 'City Guide', url: PARK_CITY_TOWN_GUIDE_PDF },
      { title: 'Ski Guide', url: PARK_CITY_GUIDE_PDF },
    ]);
    expect(CITY_GUIDES['park-city'].line).toBe(
      'For a more detailed overview, we also offer complimentary Park City guides, the City Guide and the Ski Guide, which you may download below.',
    );
  });

  it('every guide is a PDF in public/guides/', () => {
    for (const g of Object.values(APP_GUIDES)) {
      expect(g.name).toBeTruthy();
      expect(g.items.length).toBeGreaterThan(0);
      for (const i of g.items) {
        expect(i.url).toMatch(/^https:\/\/landmarkhunters\.com\/guides\/[^/]+\.pdf$/);
        expect(existsSync(new URL(`../../public/guides/${i.url.split('/').pop()}`, import.meta.url))).toBe(true);
      }
    }
  });

  it('a city without guides has none', () => {
    expect(guidesFor('unknown')).toEqual([]);
    expect(guidesFor('miami')).toEqual([]);
    expect(guidesFor(null)).toEqual([]);
  });
});
