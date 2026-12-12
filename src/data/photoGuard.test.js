// Photo guard (owner, 2026-12-11): every photo must genuinely show the place
// it is attached to, and a wrong photo must never stay in place. Checks every
// place the app ships, the catalog (src/data/landmarks.*.js) and every place
// pack (public/places/, listed in placePacks.manifest.js):
//
//   (a) no two different places share a stored image (compared by Commons
//       file name, or by URL for anything else). One file can't be a photo
//       of two places; a shared one is a street, area or wrong-place photo.
//   (b) a place with no stored image is listed in photoless.json with the
//       reason no correct free photo could be sourced. The app then uses its
//       no-photo fallback: Google's runtime photo (the place's known Google
//       place ID, else a strict namesMatch within 250 m, no looser retry;
//       api/place-photo.js), else "No photo yet". The list may grow, but only
//       with a reviewed reason.
//   (c) no place carries `fallbackImage`, the street/neighborhood photo that
//       used to stand in for the place. It is gone for good.
//
// Keys are "<source>:<city>:<id>": source is catalog or pack, city the app
// region id (regions.js), id the place's id. docs/photos.md has the process.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_LANDMARKS } from './regions.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { commonsFileFromUrl } from '../lib/commonsMatch.js';
import PHOTOLESS from './photoless.json';
// Shared-photo groups that existed when this guard was added, tolerated
// until the per-city photo audit fixes them. This list may only shrink:
// never add an entry to it. The test fails on any shared photo not listed
// here, and on any entry that no longer matches the data (fixed, or changed),
// so a fix must also delete (or narrow) its entry.
import PENDING_DUPES from './photoDupes.pending.json';

// One stored image -> the file it shows. Commons URLs in any shape (FilePath,
// upload, thumb) name the same file; anything else is its host and path.
function photoKey(url) {
  const f = commonsFileFromUrl(url);
  if (f) return `${f.wiki}:${f.name}`.toLowerCase();
  try {
    const u = new URL(url);
    return `${u.host}${decodeURIComponent(u.pathname)}`.toLowerCase();
  } catch {
    return String(url).trim().toLowerCase();
  }
}

const places = [
  ...ALL_LANDMARKS.map((l) => ({ key: `catalog:${l.regionId}:${l.id}`, place: l })),
  ...PLACE_PACKS.flatMap((p) =>
    JSON.parse(fs.readFileSync(path.join('public', p.file), 'utf8')).map((l) => ({ key: `pack:${l.region}:${l.id}`, place: l }))
  ),
];

// Photo file -> the places that store it.
const byPhoto = new Map();
for (const { key, place } of places) {
  for (const src of (place.images || []).filter(Boolean)) {
    const k = photoKey(src);
    if (!byPhoto.has(k)) byPhoto.set(k, new Set());
    byPhoto.get(k).add(key);
  }
}
const sharedNow = new Map([...byPhoto].filter(([, keys]) => keys.size > 1).map(([k, keys]) => [k, [...keys].sort()]));

describe('photo guard', () => {
  it('reads every shipped place', () => {
    expect(places.length).toBeGreaterThan(3000);
  });

  it('no place carries a street/neighborhood fallbackImage', () => {
    const bad = places.filter(({ place }) => place.fallbackImage !== undefined).map(({ key }) => key);
    expect(
      bad,
      `These places still carry fallbackImage, a photo of the street or neighborhood, not the place. Remove the field (and its imageCredits entry); a place with no photo of its own goes in src/data/photoless.json.`
    ).toEqual([]);
  });

  it('no two places share a stored photo (except the pending list, which may only shrink)', () => {
    const problems = [];
    for (const [file, keys] of sharedNow) {
      const listed = PENDING_DUPES[file];
      if (!listed) {
        problems.push(
          `NEW shared photo "${file}" is stored by ${keys.join(', ')}. One photo can only show one place: give each of them a photo of that exact place, or remove it from the wrong ones (a place left with none goes in src/data/photoless.json). Do not add it to photoDupes.pending.json.`
        );
      } else if ([...listed].sort().join('|') !== keys.join('|')) {
        const added = keys.filter((k) => !listed.includes(k));
        problems.push(
          added.length
            ? `Photo "${file}" is now also stored by ${added.join(', ')}. Remove it from them (photoDupes.pending.json may only shrink).`
            : `Photo "${file}" is now shared only by ${keys.join(', ')}. Update its entry in src/data/photoDupes.pending.json to that list.`
        );
      }
    }
    for (const [file, listed] of Object.entries(PENDING_DUPES)) {
      if (!sharedNow.has(file))
        problems.push(`photoDupes.pending.json lists "${file}" (${listed.join(', ')}), but no two places share it any more. Delete that entry.`);
    }
    expect(problems).toEqual([]);
  });

  it('every place with no stored photo is in photoless.json, with a reason', () => {
    const problems = [];
    const known = new Set();
    for (const { key, place } of places) {
      known.add(key);
      const hasPhoto = (place.images || []).some(Boolean);
      if (!hasPhoto && !(key in PHOTOLESS))
        problems.push(
          `${key} (${place.name}) has no stored photo. Add a free-licensed Commons photo of this exact place (docs/photos.md, reviewed by eye), or, if none exists, add "${key}": "<why no correct free photo could be sourced>" to src/data/photoless.json.`
        );
      if (hasPhoto && key in PHOTOLESS) problems.push(`${key} (${place.name}) has a stored photo now. Remove it from src/data/photoless.json.`);
    }
    for (const [key, reason] of Object.entries(PHOTOLESS)) {
      if (!known.has(key)) problems.push(`src/data/photoless.json lists ${key}, which is not a place any more. Remove it.`);
      if (typeof reason !== 'string' || !reason.trim()) problems.push(`src/data/photoless.json: ${key} needs a reason (why no correct free photo could be sourced).`);
    }
    expect(problems).toEqual([]);
  });
});
