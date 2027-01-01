// Park City photo-or-delete guard (owner, 2026-12-16): every Park City place
// shows a correct, credited photo, or it isn't in the app. A place is covered
// when it has
//   (a) a stored image with a credit (licence, author unless public domain
//       or CC0, and the page it came from) in imageCredits.js, or
//   (b) a Google photo verified in production: parkcityGooglePhotos.json
//       lists the places whose /api/place-photo answer was checked by eye on
//       2026-12-16 ("real photo OK", 100 places, each with its Google place
//       ID in ratingSourceIds.json). A test can't ask Google, so a place
//       joins that list only after the same production check, or
//   (c) since 2026-12-31 (tasks A13/A14), an honest "No photo yet": the
//       place is in googlePhotoBlocked.json (its Google photo showed a
//       different place, or it is a ski run with no Google listing), so it
//       shows the designed NoPhotoTile, never a neighbour's photo. A ski run
//       no longer borrows its lift's photo (photoFrom is gone).
// That day 22 places with none of these were deleted; DELETED keeps them
// out. Stored photos are free-licensed (public domain, CC0, CC BY, CC BY-SA)
// with one exception by id: Homerun's Unsplash License photo of the trail
// sign (docs/photos.md, a manager decision pending the owner's confirmation).
import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS as ALL } from './landmarks.parkcity.js';
import { ALL_LANDMARKS } from './regions.js';
import { IMAGE_CREDITS } from './imageCredits.js';
import RATING_SOURCE_IDS from './ratingSourceIds.json';
import GOOGLE_VERIFIED from './parkcityGooglePhotos.json';
import { googlePhotoBlocked } from '../lib/googlePhotoBlocked.js';

const UNSPLASH_EXCEPTION = 'homerun-park-city';
const FREE_LICENSE = /^(public domain|cc0|cc by(-sa)? \d\.\d)\b/i;

const DELETED = [
  'bonanza-express-park-city',
  'mcconkeys-express-park-city',
  'pioneer-lift-park-city',
  'tommyknocker-carpet-park-city',
  'hot-shot-carpet-canyons',
  'canyons-village-skyway',
  'bonanza-run-park-city',
  'shortline-park-city',
  'flat-iron-park-city',
  'jonesys-park-city',
  'muckers-park-city',
  'powder-monkey-park-city',
  'mid-mountain-meadows-park-city',
  'black-forest-park-city',
  'belmont-park-city',
  'mountain-village-plaza-eagle-statue',
  'flying-eagle-zipline-park-city',
  'canyons-village-forum',
  'build-a-bear-workshop-canyons',
  'snowglobe-stroll',
  'pantheon-of-muses',
  'deer-valley-east-village',
];

const byId = new Map(ALL.map((l) => [l.id, l]));
const google = new Set(GOOGLE_VERIFIED);

// What's wrong with one stored image's credit, or null.
function creditProblem(place, url) {
  const c = IMAGE_CREDITS[url];
  if (!c) return `${place.id}: ${url} has no entry in imageCredits.js`;
  if (!c.license) return `${place.id}: ${url} has no licence`;
  if (!c.author && !/^(public domain|cc0)/i.test(c.license)) return `${place.id}: ${url} has no author`;
  if (!/^https:\/\//.test(c.pageUrl || '')) return `${place.id}: ${url} has no source page`;
  const unsplash = new URL(url).host === 'images.unsplash.com' || c.license === 'Unsplash License';
  if (unsplash && place.id !== UNSPLASH_EXCEPTION) return `${place.id}: ${url} is an Unsplash photo; only ${UNSPLASH_EXCEPTION} may use one`;
  if (!unsplash && !FREE_LICENSE.test(c.license)) return `${place.id}: ${url} has licence "${c.license}", not public domain, CC0, CC BY or CC BY-SA`;
  return null;
}

const ownPhoto = (place) => (place.images || []).filter(Boolean).length > 0 && place.images.every((u) => !creditProblem(place, u));
const covered = (place) => ownPhoto(place) || google.has(place.id);

describe('Park City: a correct, credited photo for every place, or no place', () => {
  it('covers every Park City place with a credited stored photo, a production-verified Google photo, or an honest "No photo yet"', () => {
    const problems = [];
    for (const l of ALL) {
      if (covered(l) || googlePhotoBlocked({ ...l, region: 'park-city' })) continue;
      problems.push(
        `${l.id} (${l.name}) has no correct, credited photo: store a free-licensed photo of it with its credit (docs/photos.md), add it to parkcityGooglePhotos.json only after production shows Google's photo of it, or, if Google's photo shows another place, list it in googlePhotoBlocked.json with the reason.`
      );
    }
    expect(problems).toEqual([]);
  });

  it('credits every stored Park City photo, free-licensed except the one Unsplash exception', () => {
    const problems = ALL.flatMap((l) => (l.images || []).map((u) => creditProblem(l, u)).filter(Boolean));
    expect(problems).toEqual([]);
  });

  it('allows the Unsplash exception for Homerun alone, in every region', () => {
    const unsplash = ALL_LANDMARKS.filter((l) => (l.images || []).some((u) => /^https?:\/\/images\.unsplash\.com\//.test(u || '')));
    expect(unsplash.map((l) => `${l.regionId}/${l.id}`)).toEqual([`park-city/${UNSPLASH_EXCEPTION}`]);
    const credited = Object.entries(IMAGE_CREDITS).filter(([, c]) => c.license === 'Unsplash License').map(([u]) => u);
    expect(credited).toEqual(byId.get(UNSPLASH_EXCEPTION).images);
  });

  it('lists only current Park City places with a Google place ID as Google-verified, each once, and none that is blocked', () => {
    expect(GOOGLE_VERIFIED.length).toBe(google.size);
    expect(GOOGLE_VERIFIED.filter((id) => googlePhotoBlocked({ id, region: 'park-city' }))).toEqual([]);
    expect(GOOGLE_VERIFIED.filter((id) => !byId.has(id))).toEqual([]);
    expect(GOOGLE_VERIFIED.filter((id) => !/^[A-Za-z0-9_-]{20,}$/.test(RATING_SOURCE_IDS[`park-city/${id}`]?.googlePlaceId || ''))).toEqual([]);
  });

  // The rule on made-up places, so a regression can't hide behind the data.
  it('rejects a place with no photo, an uncredited photo, or a non-free or Unsplash photo on any other id', () => {
    const fake = (id, images) => ({ id, images });
    expect(covered(fake('nothing', []))).toBe(false);
    expect(covered(fake('uncredited', ['https://example.com/x.jpg']))).toBe(false);
    const homerunPhoto = byId.get(UNSPLASH_EXCEPTION).images[0];
    expect(creditProblem(fake('not-homerun', [homerunPhoto]), homerunPhoto)).toMatch(/only homerun-park-city may use one/);
    expect(covered(fake(UNSPLASH_EXCEPTION, [homerunPhoto]))).toBe(true);
    expect(covered(fake(GOOGLE_VERIFIED[0], []))).toBe(true);
  });

  it('no place borrows another place\'s photo (photoFrom is gone, 2026-12-31)', () => {
    expect(ALL.filter((l) => 'photoFrom' in l).map((l) => l.id)).toEqual([]);
  });

  it('keeps the 22 places deleted on 2026-12-16 out of the catalog', () => {
    expect(DELETED).toHaveLength(22);
    expect(ALL_LANDMARKS.filter((l) => l.regionId === 'park-city' && DELETED.includes(l.id)).map((l) => l.id)).toEqual([]);
    const named = ALL.flatMap((l) => [...(l.skiRun?.lifts || []), ...(l.skiRun?.sections || []).flatMap((s) => s.lifts)]);
    expect(named.filter((id) => DELETED.includes(id))).toEqual([]);
  });
});
