// Every PDF guide gets a picture (owner, 2026-12-30). Every guide the app
// knows has its own (owner, 2026-12-31): no known guide falls back to a
// topic picture, no two share a file or a source, and every picture is a
// local file with a full credit. guideCoverFor picks a topic picture by type
// or title only for a guide published later.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { GUIDE_COVERS, GUIDE_COVER_OVERRIDES, KNOWN_GUIDES, coverChanges, coverCredits, guideCoverFor, guideCoverKey } from './guideCovers';
import { allCityGuides } from './cityGuides';

const known = (title) => KNOWN_GUIDES.find((g) => g.title === title);
const coverOf = (g) => guideCoverFor(g.key.startsWith('g_') ? { guideId: g.key, title: g.title, type: 'other' } : { title: g.title }, g.cityId);
const fallbacks = new Set(Object.values(GUIDE_COVERS));

// A WebP's width and height from its header (lossy VP8, lossless VP8L or VP8X).
function webpSize(buf) {
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  return [0, 0];
}

const LICENSES = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};

describe('guideCoverFor, a guide with no override (one published later)', () => {
  it("Park City's city guide gets its Main Street", () => {
    expect(guideCoverFor({ title: 'Town Walks City Guide' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
    expect(guideCoverFor({ title: 'Winter Guide', type: 'city', guideId: 'g_new' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
  });

  it("another city's city guide gets the city street lights", () => {
    expect(guideCoverFor({ title: 'Miami City Guide' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Miami', type: 'city' }, 'miami')).toBe(GUIDE_COVERS.city);
  });

  it('a ski guide gets the skier, by type or title, anywhere', () => {
    expect(guideCoverFor({ title: 'Ski Guide' }, 'miami')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Canyons 2026', type: 'ski', guideId: 'g_new' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Skiing the Alps' }, 'global-world')).toBe(GUIDE_COVERS.ski);
  });

  it('the type decides before the title; the title only matches whole ski words', () => {
    expect(guideCoverFor({ title: 'Skiathos City Guide' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Ski Town Walks', type: 'city' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
    expect(guideCoverFor({ title: 'Ski Town Walks', type: 'city' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Ski & City Guide' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Ski & City Guide', type: 'other' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'City Guide', type: 'ski', guideId: 'g_new' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Skiers and Skiing' }, 'miami')).toBe(GUIDE_COVERS.ski);
  });

  it('Global/World and other guides get the compass, and every guide gets one', () => {
    expect(guideCoverFor({ title: 'World Travel Guide' }, 'global-world')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Any City Guide', type: 'city' }, 'global-world')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Food Guide', type: 'other' }, 'miami')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Whiskey Bars' }, 'miami')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ guideId: 'g_future', title: 'Taj Mahal' }, 'global-world')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor(null, undefined)).toBe(GUIDE_COVERS.travel);
  });
});

describe('the known guides each have their own picture', () => {
  it('lists every static guide and the 15 published ones, and each has an override', () => {
    for (const city of allCityGuides()) for (const item of city.items) expect(KNOWN_GUIDES.map((g) => g.key)).toContain(guideCoverKey(item, city.regionId));
    expect(KNOWN_GUIDES.filter((g) => g.key.startsWith('g_'))).toHaveLength(15);
    expect(KNOWN_GUIDES).toHaveLength(17);
    expect(Object.keys(GUIDE_COVER_OVERRIDES).sort()).toEqual(KNOWN_GUIDES.map((g) => g.key).sort());
  });

  it('no known guide resolves to a topic fallback (the Park City City Guide keeps its Main Street)', () => {
    for (const g of KNOWN_GUIDES) {
      const cover = coverOf(g);
      expect(cover, g.title).toBe(GUIDE_COVER_OVERRIDES[g.key]);
      if (g.key !== 'park-city/city-guide') expect(fallbacks.has(cover), g.title).toBe(false);
    }
  });

  it('no two known guides share a picture file or a source photo', () => {
    const covers = KNOWN_GUIDES.map(coverOf);
    const srcs = covers.map((c) => c.src);
    expect(new Set(srcs).size).toBe(KNOWN_GUIDES.length);
    const sources = covers.flatMap((c) => coverCredits(c).map((x) => x.pageUrl));
    expect(new Set(sources).size).toBe(sources.length);
  });

  it('single-landmark guides show that landmark', () => {
    const page = (title) => coverOf(known(title)).credit.pageUrl;
    expect(coverOf(known('Taj Mahal')).src).toBe('/guides/covers/taj-mahal.webp');
    expect(page('Taj Mahal')).toMatch(/File:Taj_Mahal/);
    expect(coverOf(known('Great Wall')).src).toBe('/guides/covers/great-wall.webp');
    expect(page('Great Wall')).toMatch(/Great_Wall_of_China/);
    expect(coverOf(known('Pyramids of Giza')).src).toBe('/guides/covers/pyramids-of-giza.webp');
    expect(page('Pyramids of Giza')).toMatch(/Gizah_Pyramids/);
    expect(page('Machu Picchu')).toMatch(/Machu_Picchu/);
    expect(page('Eiffel Tower')).toMatch(/Eiffel_tower/);
    expect(page('Sagrada Familia')).toMatch(/Sagrada_Fam/);
    expect(page('Burj Khalifa')).toMatch(/Burj_Khalifa/);
  });

  it('Park City Winter Edition gets Main Street in snow, not the City Guide picture', () => {
    const winter = guideCoverFor({ guideId: 'g_a37fd43d3b2fb43a6862bef8', title: 'Park City, Utah: Winter Edition', type: 'city' }, 'park-city');
    const cityGuide = guideCoverFor({ title: 'City Guide' }, 'park-city');
    expect(winter.src).toBe('/guides/covers/park-city-main-street-snow.webp');
    expect(winter.credit.pageUrl).toMatch(/After_the_snow_Main_Street,_Park_City/);
    expect(cityGuide.src).toBe('/guides/covers/park-city-main-street.webp');
    expect(winter.src).not.toBe(cityGuide.src);
    expect(winter.credit.pageUrl).not.toBe(cityGuide.credit.pageUrl);
  });

  it('the two Abacos guides get two different Abacos pictures', () => {
    const a = coverOf(known('The Abacos Top 25 Must-See Places'));
    const b = coverOf(known('The Abacos Top 25 Must-See Places Expanded'));
    expect(a.alt).toMatch(/Abacos/);
    expect(b.alt).toMatch(/Abacos/);
    expect(a.src).not.toBe(b.src);
  });

  it('guides about many landmarks get a collage of three or four, each part credited with its landmark', () => {
    for (const title of ['Top 8 Articles', 'Most Beautiful Places', 'Seven Wonders', '150 Most Famous Landmarks', 'Most Photographed Landmarks']) {
      const c = coverOf(known(title));
      expect(c.src, title).toMatch(/-collage\.webp$/);
      expect(c.credits.length, title).toBeGreaterThanOrEqual(3);
      expect(c.credits.length, title).toBeLessThanOrEqual(4);
      for (const part of c.credits) expect(part.subject, title).toBeTruthy();
    }
  });

  it('the collages show landmarks their guides cover (checked against the guide text, 2026-12-31)', () => {
    const subjects = (title) => coverOf(known(title)).credits.map((x) => x.subject);
    expect(subjects('Most Photographed Landmarks')).toEqual(['Times Square', 'Eiffel Tower', 'Big Ben']);
    expect(subjects('Most Beautiful Places')).toEqual(['Moraine Lake', 'Oia, Santorini', 'Matterhorn']);
    // The collage's Eiffel Tower is a different photo from the Eiffel Tower guide's cover.
    const eiffel = coverOf(known('Eiffel Tower')).credit.pageUrl;
    expect(coverOf(known('Most Photographed Landmarks')).credits[1].pageUrl).not.toBe(eiffel);
  });
});

describe('every picture', () => {
  const all = [...new Set([...Object.values(GUIDE_COVERS), ...Object.values(GUIDE_COVER_OVERRIDES)])];

  it('is a local 1600 x 900 WebP under /guides/covers/ (under 250 KB) with alt text', () => {
    for (const c of all) {
      expect(c.src).toMatch(/^\/guides\/covers\/[a-z0-9-]+\.webp$/);
      const file = new URL(`../../public${c.src}`, import.meta.url);
      expect(existsSync(file), c.src).toBe(true);
      expect(statSync(file).size, c.src).toBeLessThan(250 * 1024);
      expect(webpSize(readFileSync(file)), c.src).toEqual([1600, 900]);
      expect(c.alt).toBeTruthy();
    }
  });

  it('credits every photo in it: source, author, license and license URL, from Wikimedia Commons', () => {
    for (const c of all) {
      const credits = coverCredits(c);
      expect(credits.length, c.src).toBeGreaterThan(0);
      for (const x of credits) {
        expect(x.author, c.src).toBeTruthy();
        expect(x.title, c.src).toBeTruthy();
        expect(Object.keys(LICENSES), c.src).toContain(x.license);
        expect(x.licenseUrl, c.src).toBe(LICENSES[x.license]);
        expect(x.pageUrl, c.src).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
        expect(() => new URL(x.pageUrl)).not.toThrow();
      }
    }
  });

  it('says what was changed: a photo is cropped; a collage is cropped and combined, shared under CC BY-SA 4.0', () => {
    for (const c of all) {
      const ch = coverChanges(c);
      if (Array.isArray(c.credits)) {
        expect(ch, c.src).toEqual({ changes: 'cropped and combined', shareAlike: { license: 'CC BY-SA 4.0', licenseUrl: LICENSES['CC BY-SA 4.0'] } });
        // Every part allows an adaptation under CC BY-SA 4.0.
        for (const x of c.credits) expect(x.license, c.src).toMatch(/^(CC0 1\.0|CC BY [234]\.0|CC BY-SA [234]\.0)$/);
      } else expect(ch, c.src).toEqual({ changes: 'cropped' });
    }
  });

  it('the topic fallbacks stay CC0', () => {
    for (const c of Object.values(GUIDE_COVERS)) expect(c.credit.license).toBe('CC0 1.0');
  });
});
