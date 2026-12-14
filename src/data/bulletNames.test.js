// Bullet name guard (owner, 2026-12-14): a place's name is the title of its
// card, so no fact bullet opens with the name as its subject ("Bill Baggs
// Cape Florida State Park is home to ..." shows as "Home to ..."). Checks
// every place the app ships, the catalog (src/data/landmarks.*.js) and every
// place pack (public/places/, listed in placePacks.manifest.js), through the
// same display path the cards use: factBullets for the trip builder's quick
// look and an itinerary stop, bulletText for every fact on the place's page.
// The stored facts keep their names (factRules, factSources, Mapr, search).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_LANDMARKS } from './regions.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { factBullets, bulletText, startsWithName } from '../lib/factBullets.js';

const places = [
  ...ALL_LANDMARKS.map((l) => ({ key: `catalog:${l.regionId}:${l.id}`, place: l })),
  ...PLACE_PACKS.flatMap((p) =>
    JSON.parse(fs.readFileSync(path.join('public', p.file), 'utf8')).map((l) => ({ key: `pack:${l.region}:${l.id}`, place: l }))
  ),
];

describe('fact bullets do not repeat the place name', () => {
  it('reads every catalog place and pack', () => {
    expect(ALL_LANDMARKS.length).toBeGreaterThan(100);
    expect(places.length).toBeGreaterThan(ALL_LANDMARKS.length);
  });

  it('no bullet on a card opens with the name (factBullets)', () => {
    const bad = [];
    for (const { key, place } of places) {
      for (const b of factBullets(place, { max: Infinity })) if (startsWithName(b, place.name)) bad.push(`${key}: ${b}`);
    }
    expect(bad).toEqual([]);
  });

  // Owner: keep every fact, reword only. The rewrite never changes which
  // facts a card shows, so the count matches the stored text's.
  it('the rewrite never hides a fact (same number of bullets with and without it)', () => {
    const bad = [];
    for (const { key, place } of places) {
      const shown = factBullets(place, { max: Infinity }).length;
      const raw = factBullets({ facts: place.facts, factSources: place.factSources }, { max: Infinity }).length;
      if (shown !== raw) bad.push(`${key}: ${shown} vs ${raw}`);
    }
    expect(bad).toEqual([]);
  });

  it("no fact on a place's page opens with the name (bulletText)", () => {
    const bad = [];
    for (const { key, place } of places) {
      for (const f of place.facts || []) {
        const shown = bulletText(f, place);
        if (startsWithName(shown, place.name)) bad.push(`${key}: ${shown}`);
        // Never empty, never a fragment.
        if (!shown || shown.split(/\s+/).length < 3) {
          if (shown !== f.trim()) bad.push(`${key}: short "${shown}"`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
