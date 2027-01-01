// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { ALL_LANDMARKS, getRegion } from '../data/regions';
import {
  DEFAULT_DISTANCE_MI,
  DISTANCE_OPTIONS_MI,
  METERS_PER_MILE,
  PICKS_CACHE_TTL_MS,
  chainedPick,
  composePicks,
  eligiblePlaces,
  fallbackReason,
  hasPhoto,
  isClosedNow,
  lowRatedIds,
  mealPicks,
  moodPlaces,
  nearbyPicksCacheKey,
  pickKey,
  rankNearbyCandidates,
  toPick,
  readNearbyPicksCache,
  selectReady,
  unratedPlaces,
  favoriteReviews,
  visitedReviewIds,
  withReasons,
  matchedCategory,
  reasonBacked,
  optionToMiles,
  withinDistance,
  writeNearbyPicksCache,
  NEARBY_PICKS_CACHE_LIMIT,
} from './nearbyPicks';

afterEach(() => localStorage.clear());

const ORIGIN = { lat: 40.0, lng: -75.0 };
// A point `miles` due north of ORIGIN (1 degree of latitude ~ 69.05 miles).
const north = (miles) => ({ lat: ORIGIN.lat + miles / 69.05, lng: ORIGIN.lng });
const place = (id, miles, extra = {}) => ({
  id,
  regionId: 'test',
  name: id,
  categories: ['food'],
  images: [`https://img.example/${id}.jpg`],
  ...north(miles),
  ...extra,
});
const pick = (id, extra = {}) => ({ id, region: 'test', name: id, categories: ['food'], image: `https://img.example/${id}.jpg`, pickType: 'usual', ...extra });

describe('distance filter', () => {
  it('offers 1, 5, 10, 15, 20, 30, 50 and 100 miles, 10 by default', () => {
    expect(DISTANCE_OPTIONS_MI).toEqual([1, 5, 10, 15, 20, 30, 50, 100]);
    expect(DEFAULT_DISTANCE_MI).toBe(10);
  });

  it('keeps only places inside the chosen distance, closest first', () => {
    const places = [place('far', 12), place('near', 0.5), place('mid', 9.5)];
    expect(withinDistance(places, ORIGIN, 10).map((p) => p.id)).toEqual(['near', 'mid']);
    expect(withinDistance(places, ORIGIN, 1).map((p) => p.id)).toEqual(['near']);
    expect(withinDistance(places, ORIGIN, 15).map((p) => p.id)).toEqual(['near', 'mid', 'far']);
  });

  it('measures from a saved pin correction, like the map list does', () => {
    const p = { ...place('moved', 0.5), regionId: 'villanova' };
    const moved = { lat: p.lat + 0.2, lng: p.lng }; // ~14 mi north
    expect(eligiblePlaces({ origin: ORIGIN, miles: 5, landmarks: [p] })).toHaveLength(1);
    expect(eligiblePlaces({ origin: ORIGIN, miles: 5, landmarks: [p], overrides: { 'villanova/moved': moved } })).toHaveLength(0);
  });

  it('reads the chip number in km when the units are metric', () => {
    expect(optionToMiles(10, 'imperial')).toBe(10);
    expect(optionToMiles(10, 'metric')).toBeCloseTo(6.21, 2);
  });

  it('includes the edge and attaches each distance', () => {
    const [p] = withinDistance([place('edge', 4.99)], ORIGIN, 5);
    expect(p.distanceMeters).toBeLessThanOrEqual(5 * METERS_PER_MILE);
    expect(withinDistance([place('just-out', 5.05)], ORIGIN, 5)).toEqual([]);
  });

  it('shows nothing without a location', () => {
    expect(withinDistance([place('near', 0.1)], null, 10)).toEqual([]);
  });

  it('never ranks a pick from outside the filter, on real catalog data', () => {
    const villanova = getRegion('villanova').center;
    const now = Date.now();
    const profile = {
      tagScores: { villanova: { 'history-culture': 40, food: 20 } },
      tagScoresAt: { villanova: { 'history-culture': now, food: now } },
      tagCounts: { villanova: { 'history-culture': 8, food: 5 } },
    };
    for (const miles of [1, 10]) {
      const { usual, fresh } = rankNearbyCandidates({ profile, origin: villanova, miles, now });
      expect(usual.length).toBeGreaterThan(0);
      for (const p of [...usual, ...fresh]) expect(p.distanceMeters).toBeLessThanOrEqual(miles * METERS_PER_MILE);
    }
  });
});

describe('photos: loading, missing or broken', () => {
  it('treats a place without an image in its own data as having no photo', () => {
    expect(hasPhoto(place('a', 1))).toBe(true);
    expect(hasPhoto(place('b', 1, { images: [] }))).toBe(false);
    expect(hasPhoto(pick('c', { image: null }))).toBe(false);
    expect(hasPhoto(pick('d', { image: '' }))).toBe(false);
  });

  it('skips a still-loading pick and shows the next one in its place', () => {
    const usual = [pick('u1'), pick('u2-loading'), pick('u3'), pick('u4')];
    const fresh = [pick('n1', { pickType: 'new' })];
    const loaded = new Set(['u1', 'u3', 'u4', 'n1']);
    const shown = composePicks({ usual, fresh, isReady: (p) => loaded.has(p.id) });
    expect(shown.map((p) => p.id)).toEqual(['u1', 'u3', 'n1', 'u4']);
  });

  it('keeps a pick with no photo, and a new pick that is loading falls back to the next new one', () => {
    const usual = [pick('u1', { image: null }), pick('u2'), pick('u3'), pick('u4')];
    const fresh = [pick('n1', { pickType: 'new' }), pick('n2', { pickType: 'new' })];
    const shown = composePicks({ usual, fresh, isReady: (p) => p.id !== 'n1' });
    expect(shown.map((p) => p.id)).toEqual(['u1', 'u2', 'n2', 'u3']);
  });

  it('the other rows skip a still-loading photo but keep a place with no photo (shown on a tile)', () => {
    const rows = [pick('a'), pick('b', { image: null }), pick('c'), pick('d')];
    expect(selectReady(rows, (p) => p.id !== 'c', 3).map((p) => p.id)).toEqual(['a', 'b', 'd']);
  });

  it('keeps places with no photo in the pool and as top picks (best match wins)', () => {
    const landmarks = [place('has', 1), place('none', 1, { images: [] })];
    const ids = eligiblePlaces({ origin: ORIGIN, miles: 10, landmarks }).map((p) => p.id);
    expect(ids).toEqual(['has', 'none']);
    const shown = composePicks({ usual: [pick('none', { image: null }), pick('has')], fresh: [] });
    expect(shown.map((p) => p.id)).toEqual(['none', 'has']);
  });

  it('a chained pick can land on a place with no photo', () => {
    const links = [{ from: 'art-museums', to: 'food', count: 3 }];
    const usual = [pick('bare', { image: null }), pick('photo')];
    expect(chainedPick({ usual, links, lastCategory: 'art-museums' }).id).toBe('bare');
  });
});

describe('mood "Something to eat" finds real nearby food places', () => {
  // Regression: every Villanova food spot (Campus Corner, The Grog Grill,
  // Hope's Cookies) ships without a photo, and the pool used to drop
  // photo-less places, so the mood row said "Nothing for that mood within
  // your distance" right next to them.
  const campusCorner = ALL_LANDMARKS.find((l) => l.regionId === 'villanova' && l.id === 'campus-corner');
  const nearby = { lat: campusCorner.lat + 0.02, lng: campusCorner.lng }; // ~1.4 mi north

  it('Campus Corner is a food place with no photo, and within 10 miles of here', () => {
    expect(campusCorner.categories).toContain('food');
    expect(hasPhoto(campusCorner)).toBe(false);
  });

  it('shows up for the eat mood and the meal card at the default 10 miles', () => {
    const pool = eligiblePlaces({ origin: nearby, miles: DEFAULT_DISTANCE_MI, date: new Date(2026, 8, 29, 12) });
    const eat = moodPlaces({ moodId: 'eat', pool, limit: 50 }).map((p) => p.id);
    expect(eat).toContain('campus-corner');
    expect(mealPicks({ pool, limit: 50 }).map((p) => p.id)).toContain('campus-corner');
    // ...and the row keeps it rather than skipping it for having no photo.
    expect(selectReady(moodPlaces({ moodId: 'eat', pool, limit: 50 }), () => false).map((p) => p.id)).toContain('campus-corner');
  });
});

describe('mostly usual, one something new', () => {
  it('orders usual, usual, new, usual so the top three hold the one new pick', () => {
    const usual = ['u1', 'u2', 'u3', 'u4', 'u5'].map((id) => pick(id));
    const fresh = ['n1', 'n2'].map((id) => pick(id, { pickType: 'new' }));
    const shown = composePicks({ usual, fresh });
    expect(shown.map((p) => p.pickType)).toEqual(['usual', 'usual', 'new', 'usual']);
  });

  it('puts a chained pick first, labeled with the link that produced it', () => {
    const usual = [pick('u1'), pick('cafe', { categories: ['local-life'] }), pick('u3'), pick('u4')];
    const fresh = [pick('n1', { pickType: 'new', categories: ['parks-nature'] })];
    const links = [{ from: 'art-museums', to: 'local-life', count: 4 }];
    const chained = chainedPick({ usual, fresh, links, lastCategory: 'art-museums' });
    expect(chained.chain).toEqual({ from: 'art-museums', to: 'local-life', count: 4 });
    const shown = composePicks({ usual, fresh, chained });
    expect(shown.map((p) => p.id)).toEqual(['cafe', 'u1', 'n1', 'u3']);
    // One way: coming from local-life, that link doesn't apply.
    expect(chainedPick({ usual, fresh, links, lastCategory: 'local-life' })).toBeNull();
  });
});

describe('closed places and low ratings', () => {
  const tuesday = (h, m = 0) => new Date(2026, 8, 29, h, m); // 2026-09-29 is a Tuesday

  it('reads common hours lines', () => {
    const hours = 'Mon–Sat 10am–11pm, Sun 12pm–8pm';
    expect(isClosedNow({ hours }, tuesday(12))).toBe(false);
    expect(isClosedNow({ hours }, tuesday(23, 30))).toBe(true);
    expect(isClosedNow({ hours: 'Open 24 hours' }, tuesday(3))).toBe(false);
    expect(isClosedNow({ hours: 'Daily 6pm-2am' }, tuesday(1))).toBe(false);
    expect(isClosedNow({ hours: 'Daily 6pm-2am' }, tuesday(15))).toBe(true);
    expect(isClosedNow({ hours: 'Closed Tuesdays' }, tuesday(12))).toBe(true);
    expect(isClosedNow({ permanentlyClosed: true }, tuesday(12))).toBe(true);
  });

  it('reads a day list split by a comma as sharing the next range', () => {
    const hours = 'Mon–Thu, Sun 11am–10pm; Fri–Sat 11am–11pm';
    expect(isClosedNow({ hours }, new Date(2026, 8, 28, 19, 0))).toBe(false); // Mon 7pm
    expect(isClosedNow({ hours }, new Date(2026, 9, 1, 22, 30))).toBe(true); // Thu 10:30pm
    expect(isClosedNow({ hours }, new Date(2026, 9, 3, 22, 30))).toBe(false); // Sat 10:30pm
    expect(isClosedNow({ hours }, new Date(2026, 9, 4, 19, 0))).toBe(false); // Sun 7pm
    expect(isClosedNow({ hours }, tuesday(9))).toBe(true);
  });

  it('reads a bare "9-5" as 9am-5pm, and "12-8pm" as noon to 8pm', () => {
    expect(isClosedNow({ hours: '9-5' }, tuesday(3))).toBe(true);
    expect(isClosedNow({ hours: '9-5' }, tuesday(12))).toBe(false);
    expect(isClosedNow({ hours: '9-5' }, tuesday(18))).toBe(true);
    expect(isClosedNow({ hours: '12-8pm' }, tuesday(0, 30))).toBe(true);
    expect(isClosedNow({ hours: '12-8pm' }, tuesday(15))).toBe(false);
  });

  it('keeps a late-night range open past midnight into the next day', () => {
    // Tuesday 1am is still Monday night's session.
    expect(isClosedNow({ hours: 'Mon-Sat 6pm-2am' }, tuesday(1))).toBe(false);
    expect(isClosedNow({ hours: 'Mon 6pm-2am' }, tuesday(1))).toBe(false);
    expect(isClosedNow({ hours: 'Mon 6pm-2am' }, tuesday(3))).toBe(true);
    // Sunday 1am is Saturday night's session; Sunday is otherwise closed.
    const sunday1am = new Date(2026, 9, 4, 1, 0);
    expect(isClosedNow({ hours: 'Sat 6pm-2am, Sun closed' }, sunday1am)).toBe(false);
  });

  it('treats missing or unreadable hours as open', () => {
    expect(isClosedNow({}, tuesday(3))).toBe(false);
    expect(isClosedNow({ hours: 'Varies by season' }, tuesday(3))).toBe(false);
  });

  it('rules out places rated 2 stars or lower, and keeps better-rated ones', () => {
    const reviews = {
      a: { landmarkId: 'a', ratingTier: 'probably-skip' },
      b: { landmarkId: 'b', ratingTier: 'worth-trying' },
      c: { landmarkId: 'c', stars: 2 },
      d: { landmarkId: 'd', ratingTier: 'highly-recommend' },
    };
    expect(lowRatedIds(reviews).sort()).toEqual(['a', 'c']);
    const landmarks = ['a', 'b', 'c', 'd'].map((id) => place(id, 1));
    const ids = eligiblePlaces({ origin: ORIGIN, miles: 5, lowRated: lowRatedIds(reviews), landmarks }).map((p) => p.id);
    expect(ids.sort()).toEqual(['b', 'd']);
  });

  it('drops a closed place from the pool', () => {
    const landmarks = [place('open', 1), place('shut', 1, { hours: 'Closed Tuesdays' })];
    expect(eligiblePlaces({ origin: ORIGIN, miles: 5, landmarks, date: tuesday(12) }).map((p) => p.id)).toEqual(['open']);
  });
});

describe('fallback reason', () => {
  const NOW = Date.UTC(2026, 11, 31);
  // Loves food in the test city: 40 on the type score, written just now.
  const foodie = { tagScores: { test: { food: 40 } }, tagScoresAt: { test: { food: NOW } } };

  it('uses the AI line when there is one for that exact pick and the pick is backed', () => {
    const [p] = withReasons([pick('a')], { 'test/a': 'Crisp croissants two blocks away.' }, { profile: foodie, now: NOW });
    expect(p).toMatchObject({ reason: 'Crisp croissants two blocks away.', reasonSource: 'ai', matchedCategory: 'food' });
  });

  it('falls back to a plain line when the call failed, skipped a pick, or sent a blank', () => {
    const picks = [pick('a'), pick('b', { pickType: 'new', categories: ['parks-nature'] }), pick('c')];
    const out = withReasons(picks, { 'test/c': '   ', 'test/zzz': 'not ours' }, { profile: foodie, now: NOW });
    expect(out.map((p) => p.reasonSource)).toEqual(['fallback', 'fallback', 'fallback']);
    expect(out[0].reason).toBe('Food is one of your favorite kinds of places.');
    expect(out[1].reason).toBe('Something new for you: Parks & Nature.');
    expect(withReasons(picks, undefined).every((p) => p.reason && p.reasonSource === 'fallback')).toBe(true);
  });
});

describe('a pick reason matches the data behind it (pre-launch, 2026-12-31)', () => {
  const NOW = Date.UTC(2026, 11, 31);
  const profile = { tagScores: { test: { food: 40, 'parks-nature': -30 } }, tagScoresAt: { test: { food: NOW, 'parks-nature': NOW } } };

  it('names the category the taste matched, not just the first one', () => {
    const p = pick('a', { categories: ['parks-nature', 'food'] });
    expect(matchedCategory(p, profile, NOW)).toBe('food');
    expect(withReasons([p], {}, { profile, now: NOW })[0].reason).toBe('Food is one of your favorite kinds of places.');
  });

  it('never calls a place a favorite kind without a matched category', () => {
    const p = pick('a', { categories: ['parks-nature'] });
    expect(matchedCategory(p, profile, NOW)).toBeNull();
    const [out] = withReasons([p], { 'test/a': 'Your favorite kind of place, right here.' }, { profile, now: NOW });
    // The AI line is dropped: nothing in the data backs this pick's "why".
    expect(out).toMatchObject({ reasonSource: 'fallback', reason: "You haven't rated this Parks & Nature spot yet." });
    expect(out.reason).not.toMatch(/favorite/);
    // No taste at all (a new account): same plain line.
    expect(withReasons([pick('b')])[0].reason).toBe("You haven't rated this Food spot yet.");
  });

  it('keeps the AI line for favorites, chains and new kinds, which carry their own data', () => {
    const ai = { 'test/f': 'x', 'test/c': 'y', 'test/n': 'z' };
    const out = withReasons([pick('f', { favorite: true, favoriteStars: 5 }), pick('c', { chain: { from: 'food', to: 'local-life' } }), pick('n', { pickType: 'new' })], ai);
    expect(out.map((p) => p.reasonSource)).toEqual(['ai', 'ai', 'ai']);
    expect(reasonBacked(pick('u'))).toBe(false);
  });

  it('explains a chained pick by its link', () => {
    expect(fallbackReason(pick('a', { chain: { from: 'art-museums', to: 'food', count: 3 } }))).toBe(
      'You often go for Food after Art & Culture.'
    );
  });
});

describe('mood sort and the cached set', () => {
  it('sorts a mood closest first or by highest rating', () => {
    const pool = withinDistance([place('near', 1), place('far', 3), place('park', 2, { categories: ['parks-nature'] })], ORIGIN, 10);
    const ratings = { far: { avg: 4.9, count: 10 }, near: { avg: 3.1, count: 4 } };
    const google = { far: { google: { rating: 4.8, count: 900 } }, near: { google: { rating: 3.9, count: 40 } } };
    expect(moodPlaces({ moodId: 'eat', pool, sort: 'closest', ratings }).map((p) => p.id)).toEqual(['near', 'far']);
    expect(moodPlaces({ moodId: 'eat', pool, sort: 'rated', ratings, google }).map((p) => p.id)).toEqual(['far', 'near']);
    // Google only (owner, 2026-11-08): the app's own ratings never reorder.
    expect(moodPlaces({ moodId: 'eat', pool, sort: 'rated', ratings }).map((p) => p.id)).toEqual(['near', 'far']);
  });

  it('keeps the last set and marks it stale after 4 hours', () => {
    const key = nearbyPicksCacheKey({ uid: 'u', ratingsCount: 12, origin: ORIGIN, miles: 10 });
    writeNearbyPicksCache(key, [pick('a')], 1000);
    expect(readNearbyPicksCache(key, 1000 + 60_000)).toMatchObject({ stale: false, picks: [{ id: 'a' }] });
    expect(readNearbyPicksCache(key, 1000 + PICKS_CACHE_TTL_MS + 1)).toMatchObject({ stale: true, picks: [{ id: 'a' }] });
    expect(pickKey(pick('a'))).toBe('test/a');
  });

  it('keeps only the newest few saved sets as ratings and places change', () => {
    localStorage.setItem('other-setting', 'x');
    const keys = [];
    for (let n = 0; n < 40; n++) {
      const key = nearbyPicksCacheKey({ uid: 'u', ratingsCount: n, origin: ORIGIN, miles: 10 });
      keys.push(key);
      writeNearbyPicksCache(key, [pick('a')], 1000 + n);
    }
    const saved = Object.keys(localStorage).filter((k) => k.startsWith('lh-nearby-picks:'));
    expect(saved).toHaveLength(NEARBY_PICKS_CACHE_LIMIT);
    expect(readNearbyPicksCache(keys[39], 2000)).toMatchObject({ picks: [{ id: 'a' }] });
    expect(readNearbyPicksCache(keys[39 - NEARBY_PICKS_CACHE_LIMIT + 1], 2000)).not.toBeNull();
    expect(readNearbyPicksCache(keys[0], 2000)).toBeNull();
    expect(localStorage.getItem('other-setting')).toBe('x');
  });
});

describe('regressions: moving and already-rated places', () => {
  it('builds a different cache key once you have moved a few miles', () => {
    const moved = { lat: ORIGIN.lat + 3 / 69.05, lng: ORIGIN.lng };
    const a = nearbyPicksCacheKey({ uid: 'u', ratingsCount: 12, origin: ORIGIN, miles: 1 });
    const b = nearbyPicksCacheKey({ uid: 'u', ratingsCount: 12, origin: moved, miles: 1 });
    expect(a).not.toBe(b);
  });

  it('never picks a place the user already rated', () => {
    const now = Date.now();
    const villanova = getRegion('villanova').center;
    const profile = {
      tagScores: { villanova: { 'history-culture': 40, food: 20 } },
      tagScoresAt: { villanova: { 'history-culture': now, food: now } },
      tagCounts: { villanova: { 'history-culture': 8, food: 5 } },
    };
    const before = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now });
    const ratedId = before.usual[0].id;
    const myReviews = { [ratedId]: { landmarkId: ratedId, ratingTier: 'highly-recommend' } };
    const after = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now, myReviews });
    expect([...after.usual, ...after.fresh].map((p) => p.id)).not.toContain(ratedId);
  });
});

import { ratePlacesText } from './nearbyPicks';
describe('ratePlacesText', () => {
  it('counts what is left, not the full threshold', () => {
    expect(ratePlacesText(0)).toBe('Rate 10 places');
    expect(ratePlacesText(3)).toBe('Rate 7 more places');
    expect(ratePlacesText(9)).toBe('Rate 1 more place');
    expect(ratePlacesText(undefined)).toBe('Rate 10 places');
  });
});

describe('unratedPlaces', () => {
  it('drops places the user already rated so suggestion rows never recommend them', () => {
    const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const myReviews = { x: { landmarkId: 'b' }, y: {}, z: null };
    expect(unratedPlaces(pool, myReviews).map((l) => l.id)).toEqual(['a', 'c']);
    expect(unratedPlaces(pool, null)).toHaveLength(3);
    expect(unratedPlaces(undefined, myReviews)).toEqual([]);
  });
});

describe('rated without a visit is not "been there"', () => {
  it('visitedReviewIds / unratedPlaces / favoriteReviews skip reviews flagged visited:false', () => {
    const myReviews = {
      a: { landmarkId: 'a', ratingTier: 'highly-recommend', visited: true },
      b: { landmarkId: 'b', ratingTier: 'highly-recommend', visited: false },
      c: { landmarkId: 'c', ratingTier: 'worth-trying' }, // unstamped counts as visited
    };
    expect(visitedReviewIds(myReviews).sort()).toEqual(['a', 'c']);
    expect(unratedPlaces([{ id: 'a' }, { id: 'b' }, { id: 'c' }], myReviews).map((l) => l.id)).toEqual(['b']);
    expect(favoriteReviews(myReviews).map((f) => f.landmarkId)).toEqual(['a']);
  });

  it('still suggests a place rated "I loved it" without visiting, but not one actually visited', () => {
    const now = Date.now();
    const villanova = getRegion('villanova').center;
    const profile = {
      tagScores: { villanova: { 'history-culture': 40, food: 20 } },
      tagScoresAt: { villanova: { 'history-culture': now, food: now } },
      tagCounts: { villanova: { 'history-culture': 8, food: 5 } },
    };
    const before = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now });
    const id = before.usual[0].id;
    const review = { landmarkId: id, ratingTier: 'highly-recommend' };
    const visited = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now, myReviews: { [id]: { ...review, visited: true } } });
    expect([...visited.usual, ...visited.fresh].map((p) => p.id)).not.toContain(id);
    const notVisited = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now, myReviews: { [id]: { ...review, visited: false } } });
    expect([...notVisited.usual, ...notVisited.fresh].map((p) => p.id)).toContain(id);
  });

  it('keeps a place you rated "I didn\'t like it" out even without a visit', () => {
    const now = Date.now();
    const villanova = getRegion('villanova').center;
    const profile = {
      tagScores: { villanova: { 'history-culture': 40, food: 20 } },
      tagScoresAt: { villanova: { 'history-culture': now, food: now } },
      tagCounts: { villanova: { 'history-culture': 8, food: 5 } },
    };
    const before = rankNearbyCandidates({ profile, origin: villanova, miles: 10, now });
    const id = before.usual[0].id;
    const after = rankNearbyCandidates({
      profile, origin: villanova, miles: 10, now,
      myReviews: { [id]: { landmarkId: id, ratingTier: 'probably-skip', visited: false } },
    });
    expect([...after.usual, ...after.fresh].map((p) => p.id)).not.toContain(id);
  });
});

describe('places told at sign-up (profile.onboardingPlaces)', () => {
  const l = ALL_LANDMARKS[0];
  const profile = { onboardingPlaces: [{ regionId: l.regionId, id: l.id, name: l.name }] };

  it('count as visited, so they are never picks', async () => {
    const { visitedReviewIds, unratedPlaces } = await import('./nearbyPicks');
    expect(visitedReviewIds({}, profile)).toEqual([l.id]);
    expect(unratedPlaces([l], {}, profile)).toEqual([]);
    expect(unratedPlaces([l], {})).toEqual([l]);
  });

  it('seed "Because you liked" until a loved rating exists', async () => {
    const { lovedSeed } = await import('./nearbyPicks');
    expect(lovedSeed({}, undefined, profile)).toBe(l);
    expect(lovedSeed({}, undefined, null)).toBeNull();
  });
});

// Owner, 2026-11-05: the Map sheet's Top landmarks button leaves restaurants
// and malls to its Something to eat and Some shopping moods.
describe('Top landmarks mood skips restaurants and malls', () => {
  const pool = [
    { id: 'a', categories: ['history-culture'], distanceMeters: 300 },
    { id: 'diner', categories: ['food'], distanceMeters: 100 },
    { id: 'mall', categories: ['shopping'], mall: true, distanceMeters: 50 },
  ];
  it('lists only the landmarks for top, but keeps the eat mood', () => {
    expect(moodPlaces({ moodId: 'top', pool, limit: 10 }).map((p) => p.id)).toEqual(['a']);
    expect(moodPlaces({ moodId: 'eat', pool, limit: 10 }).map((p) => p.id)).toEqual(['diner']);
  });
});

describe('Top landmarks mood, highest rated: no hand-typed popularity (owner, 2026-11-06)', () => {
  const pool = [
    { id: 'a', regionId: 'miami', categories: ['history-culture'], distanceMeters: 100, popularity: 5 },
    { id: 'b', regionId: 'miami', categories: ['history-culture'], distanceMeters: 200, popularity: 10 },
    { id: 'c', regionId: 'miami', categories: ['history-culture'], distanceMeters: 300, popularity: 5 },
  ];
  it('orders by rating, then closest, whatever the popularity number says', () => {
    expect(moodPlaces({ moodId: 'top', pool, sort: 'rated', limit: 10 }).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(moodPlaces({ moodId: 'top', pool, sort: 'rated', google: { c: { google: { rating: 4.9, count: 90 } } }, limit: 10 }).map((p) => p.id)).toEqual(['c', 'a', 'b']);
    // The app's own ratings never count (owner, 2026-11-08).
    expect(moodPlaces({ moodId: 'top', pool, sort: 'rated', ratings: { c: { avg: 4.9, count: 90 } }, limit: 10 }).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

import { moodCandidates } from './nearbyPicks';
describe('Highest rated looks up hand-picked places first (owner, 2026-11-08)', () => {
  it('puts hand-picked places before imported ones, closest first in each', () => {
    const pool = [
      place('osm-near', 1, { categories: ['history-culture'], source: 'osm', distanceMeters: 1609 }),
      place('curated-far', 40, { categories: ['history-culture'], distanceMeters: 64360 }),
      place('curated-near', 3, { categories: ['history-culture'], distanceMeters: 4827 }),
      place('osm-far', 30, { categories: ['history-culture'], source: 'osm', distanceMeters: 48270 }),
    ];
    expect(moodCandidates({ moodId: 'top', pool }).map((p) => p.id)).toEqual(['curated-near', 'curated-far', 'osm-near', 'osm-far']);
    expect(moodCandidates({ moodId: 'top', pool, limit: 2 }).map((p) => p.id)).toEqual(['curated-near', 'curated-far']);
  });
});

describe('toPick photo credit', () => {
  it("carries an imported place's Commons credit for the photo it shows, and only that one", () => {
    const credit = { author: 'Ann', license: 'CC BY-SA 4.0' };
    const p = toPick({ id: 'x', name: 'X', images: ['a.jpg', 'b.jpg'], imageCredits: { 'a.jpg': credit, 'b.jpg': { author: 'Bo' } } });
    expect(p.imageCredits).toEqual({ 'a.jpg': credit });
    expect(toPick({ id: 'y', name: 'Y', images: ['c.jpg'] })).not.toHaveProperty('imageCredits');
  });
});
