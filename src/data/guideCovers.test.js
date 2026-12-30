// Every PDF guide gets a topic picture (owner, 2026-12-30): guideCoverFor
// picks it by the guide's type or title, and every picture is a local
// file with a full credit.
import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { GUIDE_COVERS, guideCoverFor } from './guideCovers';

describe('guideCoverFor', () => {
  it("Park City's city guide gets its Main Street", () => {
    expect(guideCoverFor({ title: 'City Guide' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
    expect(guideCoverFor({ title: 'Winter Guide', type: 'city' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
  });

  it("another city's city guide gets the city street lights", () => {
    expect(guideCoverFor({ title: 'Miami City Guide' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Miami', type: 'city' }, 'miami')).toBe(GUIDE_COVERS.city);
  });

  it('a ski guide gets the skier, by type or title, anywhere', () => {
    expect(guideCoverFor({ title: 'Ski Guide' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Canyons 2026', type: 'ski' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Skiing the Alps' }, 'global-world')).toBe(GUIDE_COVERS.ski);
  });

  it('the type decides before the title; the title only matches whole ski words', () => {
    expect(guideCoverFor({ title: 'Skiathos City Guide' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Ski Town Walks', type: 'city' }, 'park-city')).toBe(GUIDE_COVERS['park-city-city']);
    expect(guideCoverFor({ title: 'Ski Town Walks', type: 'city' }, 'miami')).toBe(GUIDE_COVERS.city);
    expect(guideCoverFor({ title: 'Ski & City Guide' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Ski & City Guide', type: 'other' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'City Guide', type: 'ski' }, 'park-city')).toBe(GUIDE_COVERS.ski);
    expect(guideCoverFor({ title: 'Skiers and Skiing' }, 'miami')).toBe(GUIDE_COVERS.ski);
  });

  it('Global/World and other guides get the compass, and every guide gets one', () => {
    expect(guideCoverFor({ title: 'World Travel Guide' }, 'global-world')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Any City Guide', type: 'city' }, 'global-world')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Food Guide', type: 'other' }, 'miami')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor({ title: 'Whiskey Bars' }, 'miami')).toBe(GUIDE_COVERS.travel);
    expect(guideCoverFor(null, undefined)).toBe(GUIDE_COVERS.travel);
  });
});

describe('GUIDE_COVERS', () => {
  it('each is a local WebP under /guides/covers/ (under 250 KB) with alt text and a CC0 Commons credit', () => {
    for (const c of Object.values(GUIDE_COVERS)) {
      expect(c.src).toMatch(/^\/guides\/covers\/[a-z-]+\.webp$/);
      const file = new URL(`../../public${c.src}`, import.meta.url);
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(250 * 1024);
      expect(c.alt).toBeTruthy();
      expect(c.credit.author).toBeTruthy();
      expect(c.credit.title).toBeTruthy();
      expect(c.credit.license).toBe('CC0 1.0');
      expect(c.credit.licenseUrl).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
      expect(c.credit.pageUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });
});
