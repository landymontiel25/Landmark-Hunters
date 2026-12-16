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
//   (d) every catalog landmark has a photo source the app can show without
//       a Text Search (2026-12-14): a stored image, or a verified Google
//       place ID in ratingSourceIds.json (its Google photo then comes from a
//       free Place Details call, docs/photos.md). A reason in photoless.json
//       is no escape: Text Search is capped at 100 a day, and places that
//       depend on it go blank once the cap is spent. Places with neither are
//       in photoGuard.pending.json, every region alike (Park City included):
//       it may only shrink. docs/photos.md lists them by region, with why
//       each has no allowed source yet. A ski run that shows its
//       lift's photo (`photoFrom`, src/lib/photoFrom.js) is covered when that
//       lift is; photoFrom must name a catalog place in the same region that
//       doesn't borrow in turn. A borrowed photo is never a shared photo for
//       (a): the run stores no image, it points at the lift. A run with a
//       stored photo of its own has no photoFrom (2026-12-16).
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
import RATING_SOURCE_IDS from './ratingSourceIds.json';
// Catalog landmarks with neither a stored image nor a verified Google place
// ID (rule (d), 2026-12-14), keyed like everything here. It may only shrink:
// a place not on it fails, and so does a listed place that has a source now,
// or one listed twice. The list, by region and reason, is in docs/photos.md
// ("Photo guard").
import PENDING_SOURCELESS from './photoGuard.pending.json';

// A Google place ID as Google writes them (ChIJ..., GhIJ..., Ei...).
const verifiedPlaceId = (pid) => typeof pid === 'string' && /^[A-Za-z0-9_-]{20,}$/.test(pid);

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

const catalog = ALL_LANDMARKS.map((l) => ({ key: `catalog:${l.regionId}:${l.id}`, place: l }));
const places = [
  ...catalog,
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

  const { lenderOf, sourceless } = sourceCheck(catalog, RATING_SOURCE_IDS);

  it('photoFrom names a catalog place in the same region that has no photoFrom of its own', () => {
    const problems = [];
    for (const { key, place } of catalog) {
      if (place.photoFrom === undefined) continue;
      const lender = lenderOf(place);
      if (typeof place.photoFrom !== 'string' || !lender) problems.push(`${key} (${place.name}): photoFrom "${place.photoFrom}" is not a ${place.regionId} catalog place.`);
      else if (lender.photoFrom) problems.push(`${key} (${place.name}): photoFrom "${place.photoFrom}" borrows its photo too; point at the place the photo shows.`);
      else if (lender.id === place.id) problems.push(`${key} (${place.name}): photoFrom points at itself.`);
    }
    expect(problems).toEqual([]);
  });

  // A run with a stored photo of its own (2026-12-16) borrows nothing.
  it('every ski run with no photo of its own shows its lift: photoFrom pointing at a lift', () => {
    const runs = catalog.filter(({ place }) => place.skiRun && !(place.images || []).some(Boolean));
    expect(runs.length).toBeGreaterThan(0);
    const bad = runs.filter(({ place }) => !lenderOf(place)?.lift).map(({ key }) => key);
    expect(bad).toEqual([]);
  });

  it('every catalog landmark has a stored photo or a verified Google place ID (pending list may only shrink)', () => {
    expect(pendingProblems(sourceless, PENDING_SOURCELESS)).toEqual([]);
  });

  // The rule itself, on made-up places, so a regression in it can't hide
  // behind the real data.
  describe('rule (d) on made-up places', () => {
    const fake = (id, over = {}) => ({ key: `catalog:testville:${id}`, place: { id, regionId: 'testville', name: id, images: [], ...over } });
    const ids = { 'testville/known': { googlePlaceId: 'ChIJ0123456789abcdefghij' }, 'testville/bad-id': { googlePlaceId: 'x' } };
    const world = [
      fake('stored', { images: ['https://example.com/a.jpg'] }),
      fake('known'),
      fake('bad-id'),
      fake('lift', { images: ['https://example.com/lift.jpg'] }),
      fake('run', { photoFrom: 'lift' }),
      fake('run-dead-lift', { photoFrom: 'nowhere' }),
      fake('brand-new'),
    ];
    const { sourceless: none } = sourceCheck(world, ids);
    const keys = none.map((p) => p.key);

    it('a stored image, a verified place ID, or a lift with a source counts; nothing else does', () => {
      expect(keys).toEqual(['catalog:testville:bad-id', 'catalog:testville:run-dead-lift', 'catalog:testville:brand-new']);
    });

    it('a brand-new place with no image and no ID fails, even with the others pending', () => {
      const problems = pendingProblems(none, ['catalog:testville:bad-id', 'catalog:testville:run-dead-lift']);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('catalog:testville:brand-new');
    });

    it('a listed place that has a source now, or one listed twice, fails too', () => {
      const all = ['catalog:testville:bad-id', 'catalog:testville:run-dead-lift', 'catalog:testville:brand-new'];
      expect(pendingProblems(none, [...all, 'catalog:testville:known'])).toEqual([expect.stringContaining('lists catalog:testville:known')]);
      expect(pendingProblems(none, [...all, all[0]])).toEqual(['src/data/photoGuard.pending.json lists a place twice.']);
      expect(pendingProblems(none, all)).toEqual([]);
    });
  });
});

// (d): which catalog places have no photo source. A stored image, or a
// verified Google place ID (ratingSourceIds.json), its own or, for a run
// with photoFrom, its lift's.
function sourceCheck(catalogPlaces, ratingIds) {
  const byKey = new Map(catalogPlaces.map(({ key, place }) => [key, place]));
  const ownSource = (place) => (place.images || []).some(Boolean) || verifiedPlaceId(ratingIds[`${place.regionId}/${place.id}`]?.googlePlaceId);
  const lenderOf = (place) => (place.photoFrom ? byKey.get(`catalog:${place.regionId}:${place.photoFrom}`) || null : null);
  const hasSource = (place) => ownSource(place) || (!!lenderOf(place) && !lenderOf(place).photoFrom && ownSource(lenderOf(place)));
  return { lenderOf, sourceless: catalogPlaces.filter(({ place }) => !hasSource(place)).map(({ key, place }) => ({ key, name: place.name })) };
}

// What's wrong with the pending list for these sourceless places: a place
// not on it, a listed place that has a source now, a place listed twice.
function pendingProblems(sourceless, pendingList) {
  const problems = [];
  const pending = new Set(pendingList);
  const sourcelessKeys = new Set(sourceless.map((p) => p.key));
  for (const { key, name } of sourceless) {
    if (!pending.has(key))
      problems.push(
        `${key} (${name}) has no stored photo and no verified Google place ID. Add a free-licensed Commons photo of this exact place (docs/photos.md, reviewed by eye), or its Google place ID as "${key.split(':').slice(1).join('/')}": { "googlePlaceId": "..." } in src/data/ratingSourceIds.json. A photoless.json reason is not enough, and do not add it to photoGuard.pending.json.`
      );
  }
  for (const key of pending) {
    if (!sourcelessKeys.has(key)) problems.push(`src/data/photoGuard.pending.json lists ${key}, which has a stored photo or a verified Google place ID now (or is not a place any more). Remove it.`);
  }
  if (pending.size !== pendingList.length) problems.push('src/data/photoGuard.pending.json lists a place twice.');
  return problems;
}
