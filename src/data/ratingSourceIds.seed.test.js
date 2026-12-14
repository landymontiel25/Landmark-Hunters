import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_LANDMARKS, canonicalRegionId } from './regions.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import RATING_SOURCE_IDS from './ratingSourceIds.json';

// ratingSourceIds.json was seeded (2026-12-14) with the Google place IDs the
// app had already found at runtime (Firestore place_ids, status ok, accepted
// by namesMatch within 250 m), so those places never need a Text Search
// again. Every key must still name a place the app ships: the catalog
// (src/data/landmarks.*.js) or a place pack (public/places/).

const shipped = new Set([
  ...ALL_LANDMARKS.map((l) => `${canonicalRegionId(l.regionId)}/${l.id}`),
  ...PLACE_PACKS.flatMap((p) =>
    JSON.parse(fs.readFileSync(path.join('public', p.file), 'utf8')).map((l) => `${canonicalRegionId(l.region)}/${l.id}`)
  ),
]);

describe('ratingSourceIds.json', () => {
  it.each(['handle-park-city', 'firewood-on-main', 'miners-park-park-city', 'riverhorse-on-main'])(
    'has a Google place ID for park-city/%s',
    (id) => {
      expect(RATING_SOURCE_IDS[`park-city/${id}`]?.googlePlaceId).toMatch(/^ChIJ[\w-]+$/);
    }
  );

  it('only has keys for places in the catalog or a place pack', () => {
    const unknown = Object.keys(RATING_SOURCE_IDS).filter((k) => !shipped.has(k));
    expect(unknown).toEqual([]);
  });

  it('keeps every entry to a non-empty googlePlaceId', () => {
    const bad = Object.entries(RATING_SOURCE_IDS).filter(([, v]) => typeof v?.googlePlaceId !== 'string' || !v.googlePlaceId);
    expect(bad).toEqual([]);
  });
});
