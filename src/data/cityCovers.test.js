import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { CITY_COVERS } from './cityCovers';
import { PLAN_CITIES, cityCover, pinnedCityCover } from '../lib/planBuilder';
import { ALL_LANDMARKS } from './regions';
import { commonsCreditFor } from '../components/CommonsCredit';

const file = (src) => new URL(`../../public${src}`, import.meta.url);

describe('the planner city tiles\' pinned covers (2026-12-16)', () => {
  it.each(PLAN_CITIES.map((c) => [c.id, c]))('%s has a small pinned cover in public/, named by its hash, with a Commons credit', (id, city) => {
    const pin = CITY_COVERS[id];
    expect(pin).toBeTruthy();
    expect(pin.src).toMatch(new RegExp(`^/covers/${id}-[0-9a-f]{8}\\.(jpg|webp)$`));
    expect(existsSync(file(pin.src))).toBe(true);
    const bytes = readFileSync(file(pin.src));
    // Cached for good (vercel.json): the name must change with the content.
    expect(pin.src).toContain(`-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.`);
    expect(statSync(file(pin.src)).size).toBeLessThan(40 * 1024);
    expect(pin.credit.author).toBeTruthy();
    expect(pin.credit.license).toBeTruthy();
    expect(pin.credit.pageUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);

    // The same place and photo the tile showed before.
    const place = ALL_LANDMARKS.find((l) => l.id === pin.landmarkId && (l.regionId || l.region) === pin.regionId);
    expect(place?.images?.[0]).toBe(pin.original);
    // Still the place the bundled catalog's own pick (cityCover) shows: a
    // change there means the pinned cover is out of date.
    expect(cityCover(city).id).toBe(pin.landmarkId);
    expect(city.regions).toContain(pin.regionId);

    // The tile's landmark: the pinned file first, credited; the place's own
    // photos after it.
    const cover = pinnedCityCover(city);
    expect(cover.id).toBe(pin.landmarkId);
    expect(cover.images[0]).toBe(pin.src);
    expect(cover.images).toContain(pin.original);
    expect(commonsCreditFor(cover, pin.src)).toEqual(pin.credit);
  });

  it('a city with no pinned cover has none (its tile uses cityCover)', () => {
    expect(pinnedCityCover({ id: 'nowhere', label: 'Nowhere', regions: ['nowhere'] })).toBeNull();
  });
});
