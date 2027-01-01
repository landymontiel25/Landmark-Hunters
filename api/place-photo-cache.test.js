import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Place-ID cache behaviour of api/place-photo.js (Admin SDK + fetch mocked).
const verify = vi.fn();
// Quotas fail closed with no Firestore; these tests are about other things.
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: async () => ({ ok: true }) }));
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: (...a) => verify(...a) }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));

const store = new Map();
let adminMode = 'ok'; // 'ok' | 'missing' | 'broken'
const fakeDb = {
  collection: (c) => ({
    doc: (id) => ({
      get: async () => {
        if (adminMode === 'broken') throw new Error('firestore down');
        const d = store.get(`${c}/${id}`);
        return { exists: !!d, data: () => d };
      },
      set: async (d, opts) => {
        if (adminMode === 'broken') throw new Error('firestore down');
        // A merge (writePhotoVerdict) keeps the rest of the doc, verifiedAt included.
        if (opts?.merge) store.set(`${c}/${id}`, { ...store.get(`${c}/${id}`), ...d });
        else store.set(`${c}/${id}`, { ...d, verifiedAt: { toMillis: () => Date.now() } });
      },
      // markSearchFailed creates its doc only when there is none.
      create: async (d) => {
        if (store.has(`${c}/${id}`)) throw new Error('ALREADY_EXISTS');
        store.set(`${c}/${id}`, d);
      },
      delete: async () => void store.delete(`${c}/${id}`),
    }),
  }),
};
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => {
    if (adminMode === 'missing') throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
    return fakeDb;
  },
}));

const { default: handler, _setKnownPlaceIds, _setBlockedPhotoIds } = await import('./place-photo.js');

const realFetch = globalThis.fetch;
let n = 0;

async function call(query) {
  let status;
  let json;
  const res = {
    setHeader() {},
    status(s) {
      status = s;
      return this;
    },
    json(j) {
      json = j;
    },
  };
  verify.mockResolvedValue({ uid: `c${n++}` }); // fresh uid per call: rate limiter stays out of the way
  await handler({ method: 'GET', query, headers: {} }, res);
  return { status, json };
}

const Q = { name: 'Liberty Bell Center', lat: '39.9496', lng: '-75.1503' };
const KEY = 'place_ids/sf__lm1';
const CQ = { ...Q, region: 'sf', id: 'lm1' };
const DAY = 24 * 60 * 60 * 1000;
const PHOTO_URI = 'https://lh3.googleusercontent.com/p=s800';
const PHOTOS = [{ name: 'places/abc/photos/xyz', authorAttributions: [{ displayName: 'Jane Doe', uri: '//maps.google.com/maps/contrib/1' }] }];
const place = (over = {}) => ({
  id: 'ChIJnew',
  displayName: { text: 'Liberty Bell Center' },
  location: { latitude: 39.9496, longitude: -75.1503 },
  photos: PHOTOS,
  ...over,
});
const seeded = (over = {}) => ({
  placeId: 'ChIJold',
  matchedName: 'Liberty Bell Center',
  lat: 39.9496,
  lng: -75.1503,
  source: 'text-search',
  status: 'ok',
  match: 'strict',
  origin: 'photo',
  verifiedAt: { toMillis: () => Date.now() - DAY },
  ...over,
});

// searchText -> places; GET /places/{id} -> details; media -> PHOTO_URI
function mockApi({ places = [place()], detailsStatus = 200 } = {}) {
  globalThis.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes('searchText')) return { ok: true, status: 200, json: async () => ({ places }) };
    if (u.includes('/media')) return { ok: true, status: 200, json: async () => ({ photoUri: PHOTO_URI }) };
    if (u.includes('/v1/places/')) return { ok: detailsStatus === 200, status: detailsStatus, json: async () => ({ photos: PHOTOS }) };
    throw new Error(`unexpected ${u}`);
  });
}
const calls = (needle) =>
  globalThis.fetch.mock.calls.filter(([u]) => String(u).includes(needle) && (needle === '/media' || !String(u).includes('/media')));

beforeEach(() => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  store.clear();
  adminMode = 'ok';
  _setKnownPlaceIds({});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GOOGLE_PLACES_API_KEY;
  vi.restoreAllMocks();
});

describe('place-ID cache', () => {
  it('a miss does one Text Search and stores only the place ID + match metadata', async () => {
    mockApi();
    const r = await call(CQ);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(calls('searchText')).toHaveLength(1);
    const doc = store.get(KEY);
    expect(doc).toMatchObject({ placeId: 'ChIJnew', matchedName: 'Liberty Bell Center', lat: 39.9496, lng: -75.1503, source: 'text-search', status: 'ok', match: 'strict', origin: 'photo' });
    // no photo data of any kind in the cache doc
    expect(Object.keys(doc).sort()).toEqual(['lat', 'lng', 'match', 'matchedName', 'origin', 'placeId', 'source', 'status', 'verifiedAt']);
    const dump = JSON.stringify(doc);
    expect(dump).not.toContain('photos/');
    expect(dump).not.toContain('googleusercontent');
    expect(dump).not.toContain('Jane Doe');
  });

  it('a hit skips Text Search and uses Place Details with the photos-only mask', async () => {
    store.set(KEY, seeded());
    mockApi();
    const r = await call(CQ);
    expect(r.json).toEqual({ url: PHOTO_URI, attributions: [{ name: 'Jane Doe', uri: 'https://maps.google.com/maps/contrib/1' }] });
    expect(calls('searchText')).toHaveLength(0);
    const [detailsUrl, init] = calls('/v1/places/')[0];
    expect(detailsUrl).toContain('/v1/places/ChIJold');
    expect(init.headers['X-Goog-FieldMask']).toBe('photos');
    expect(calls('/media')).toHaveLength(1);
    expect(store.get(KEY).placeId).toBe('ChIJold'); // untouched
  });

  it('an ID older than the refresh window is re-verified (free) and its verifiedAt bumped', async () => {
    store.set(KEY, seeded({ verifiedAt: { toMillis: () => Date.now() - 400 * DAY } }));
    mockApi();
    await call(CQ);
    expect(calls('searchText')).toHaveLength(0);
    expect(store.get(KEY).verifiedAt.toMillis()).toBeGreaterThan(Date.now() - 5000);
  });

  it('an obsolete stored ID triggers exactly one re-lookup and stores the new ID', async () => {
    store.set(KEY, seeded());
    mockApi({ detailsStatus: 404 });
    const r = await call(CQ);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(calls('/v1/places/')).toHaveLength(1);
    expect(calls('searchText')).toHaveLength(1);
    expect(store.get(KEY).placeId).toBe('ChIJnew');
  });

  // Its own doc may go when its ID is obsolete, but the no-match written
  // after must never hide the landmark's Google rating.
  it("a 404 on the photo route's own doc, then no match: ratings are not blocked", async () => {
    store.set(KEY, seeded());
    mockApi({ detailsStatus: 404, places: [] });
    expect((await call(CQ)).json.url).toBeNull();
    expect(store.get(KEY)).toMatchObject({ status: 'no-match', origin: 'photo', v: 2 });
    const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
    const search = vi.fn(async () => [{ id: 'ChIJrate', name: 'Liberty Bell Center', lat: 39.9496, lng: -75.1503 }]);
    const id = await catalogGooglePlaceId({ region: 'sf', id: 'lm1', name: CQ.name, lat: 39.9496, lng: -75.1503, categories: ['history-culture'] }, { read: async () => store.get(KEY), write: vi.fn(), search });
    expect(search).toHaveBeenCalled();
    expect(id).toBe('ChIJrate');
  });

  // 2026-12-14: a rating search Google refuses (the daily SearchTextRequest
  // cap) leaves a marker the rating and the photo route wait out (the cap is
  // shared); the backfill ignores it.
  describe('a rating search that failed with a 429', () => {
    const lm = { region: 'sf', id: 'lm1', name: CQ.name, lat: 39.9496, lng: -75.1503, categories: ['history-culture'] };
    const quota = () => {
      const e = new Error('google search 429: RESOURCE_EXHAUSTED');
      e.status = 429;
      return e;
    };

    it("writes a 'search-failed' marker and waits it out without searching", async () => {
      const { catalogGooglePlaceId, SearchUnavailableError } = await import('./_lib/catalogRatingMatch.js');
      const failing = vi.fn(async () => {
        throw quota();
      });
      await expect(catalogGooglePlaceId(lm, { search: failing })).rejects.toThrow('429');
      expect(store.get(KEY)).toMatchObject({ status: 'search-failed', placeId: null, origin: 'rating' });
      expect(Number.isFinite(store.get(KEY).failedAt)).toBe(true);
      // The next views wait: no Google call at all.
      const again = vi.fn(async () => [{ id: 'ChIJrate', name: CQ.name, lat: 39.9496, lng: -75.1503 }]);
      await expect(catalogGooglePlaceId(lm, { search: again })).rejects.toBeInstanceOf(SearchUnavailableError);
      expect(again).not.toHaveBeenCalled();
      // Past the wait, it searches again.
      store.set(KEY, { ...store.get(KEY), failedAt: Date.now() - 7 * 60 * 60 * 1000 });
      expect(await catalogGooglePlaceId(lm, { search: again })).toBe('ChIJrate');
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJrate' });
      expect(store.get(KEY).failedAt).toBeUndefined();
    });

    it('the photo route honors a fresh marker (no search within 6 h, 503 search-unavailable), then searches, serves the photo and stores its ID', async () => {
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      await expect(catalogGooglePlaceId(lm, { search: async () => { throw quota(); } })).rejects.toThrow('429');
      mockApi();
      const waiting = await call(CQ);
      expect(waiting.status).toBe(503);
      expect(waiting.json.code).toBe('search-unavailable');
      expect(calls('searchText')).toHaveLength(0);
      // Past the wait it searches.
      store.set(KEY, { ...store.get(KEY), failedAt: Date.now() - 7 * 60 * 60 * 1000 });
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJnew', origin: 'photo' });
      // And the rating reads that ID with no search.
      const search = vi.fn();
      expect(await catalogGooglePlaceId(lm, { search })).toBe('ChIJnew');
      expect(search).not.toHaveBeenCalled();
    });

    it("on another writer's doc only the mark is added: its status and photo verdict stay", async () => {
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      const photoNoMatch = { status: 'no-match', placeId: null, matchedName: CQ.name, lat: 39.9496, lng: -75.1503, v: 2, origin: 'photo', verifiedAt: { toMillis: () => Date.now() } };
      store.set(KEY, photoNoMatch);
      await expect(catalogGooglePlaceId(lm, { search: async () => { throw quota(); } })).rejects.toThrow('429');
      expect(store.get(KEY)).toMatchObject({ status: 'no-match', origin: 'photo', v: 2 });
      expect(Number.isFinite(store.get(KEY).failedAt)).toBe(true);
      // The photo route still trusts its own no-match: no search.
      mockApi();
      expect((await call(CQ)).json.url).toBeNull();
      expect(calls('searchText')).toHaveLength(0);
    });

    it('a 400 is not a quota: no marker', async () => {
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      const bad = new Error('google search 400');
      bad.status = 400;
      await expect(catalogGooglePlaceId(lm, { search: async () => { throw bad; } })).rejects.toThrow('400');
      expect(store.get(KEY)).toBeUndefined();
    });
  });

  // Neither writer replaces the other's no-match, or they would undo each
  // other and pay for a Text Search on every visit (2026-12-11).
  describe('photo and rating lookups on a landmark Google has no match for', () => {
    const lm = { region: 'sf', id: 'lm1', name: CQ.name, lat: 39.9496, lng: -75.1503, categories: ['food'] };
    const alternate = async (first) => {
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      const ratingSearch = vi.fn(async () => []);
      mockApi({ places: [] });
      const photo = async () => expect((await call(CQ)).json.url).toBeNull();
      const rating = async () => expect(await catalogGooglePlaceId(lm, { search: ratingSearch })).toBeNull();
      const steps = first === 'photo' ? [photo, rating] : [rating, photo];
      for (let i = 0; i < 4; i++) for (const step of steps) await step();
      return { photoSearches: calls('searchText').length, ratingSearches: ratingSearch.mock.calls.length };
    };

    it('photo first: at most one Text Search per writer in the window', async () => {
      expect(await alternate('photo')).toEqual({ photoSearches: 1, ratingSearches: 1 });
      expect(store.get(KEY)).toMatchObject({ status: 'no-match', origin: 'rating', photoMatch: 'none', photoCheckedName: CQ.name });
    });

    it('rating first: at most one Text Search per writer in the window', async () => {
      expect(await alternate('rating')).toEqual({ photoSearches: 1, ratingSearches: 1 });
      expect(store.get(KEY)).toMatchObject({ status: 'no-match', origin: 'rating', photoMatch: 'none' });
    });

    it("a backfill no-match (v: 2, origin 'photo') is not searched again by the photo route", async () => {
      store.set(KEY, { status: 'no-match', placeId: null, matchedName: CQ.name, lat: 39.9496, lng: -75.1503, v: 2, origin: 'photo', verifiedAt: { toMillis: () => Date.now() } });
      mockApi();
      expect((await call(CQ)).json.url).toBeNull();
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });
  });

  it('a transient Place Details failure answers 502 and keeps the stored ID', async () => {
    store.set(KEY, seeded());
    mockApi({ detailsStatus: 500 });
    expect((await call(CQ)).status).toBe(502);
    expect(calls('searchText')).toHaveLength(0);
    expect(store.get(KEY).placeId).toBe('ChIJold');
  });

  it('a no-match is stored and suppresses re-search until its retry window passes', async () => {
    mockApi({ places: [place({ displayName: { text: 'Liberty Gift Shop' } })] });
    let r = await call(CQ);
    expect(r.json).toEqual({ url: null, attributions: [], none: true });
    expect(store.get(KEY)).toMatchObject({ status: 'no-match', placeId: null, v: 2 });
    // One strict search; there is no looser second try.
    expect(calls('searchText')).toHaveLength(1);

    r = await call(CQ);
    expect(r.json).toEqual({ url: null, attributions: [], none: true });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1); // the second request made no Google call

    store.set(KEY, { ...store.get(KEY), verifiedAt: { toMillis: () => Date.now() - 31 * DAY } });
    mockApi();
    r = await call(CQ);
    expect(calls('searchText')).toHaveLength(1);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJnew' });
  });

  it('a no-match from a different (junk) name does not hide the real landmark', async () => {
    mockApi({ places: [] });
    await call({ ...CQ, name: 'zzzz junk' });
    expect(store.get(KEY)).toMatchObject({ status: 'no-match', matchedName: 'zzzz junk' });
    mockApi();
    const r = await call(CQ);
    expect(calls('searchText')).toHaveLength(1);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJnew' });
  });

  it('an old no-match doc without a name is searched again once', async () => {
    store.set(KEY, { status: 'no-match', placeId: null, matchedName: null, lat: Number(CQ.lat), lng: Number(CQ.lng), verifiedAt: { toMillis: () => Date.now() } });
    mockApi();
    const r = await call(CQ);
    expect(calls('searchText')).toHaveLength(1);
    expect(r.json.url).toBe(PHOTO_URI);
  });

  it('searches again once past a no-match saved before the loose second try (no v)', async () => {
    store.set(KEY, { status: 'no-match', placeId: null, matchedName: CQ.name, lat: Number(CQ.lat), lng: Number(CQ.lng), verifiedAt: { toMillis: () => Date.now() } });
    mockApi();
    const r = await call(CQ);
    expect(calls('searchText')).toHaveLength(1);
    expect(r.json.url).toBe(PHOTO_URI);
  });

  it('ignores a stored ID when the request no longer describes the same place', async () => {
    store.set(KEY, seeded());
    mockApi();
    await call({ ...CQ, name: 'Totally Different Cafe' });
    expect(calls('/v1/places/')).toHaveLength(0);
    // The strict search doesn't take the other place.
    expect(calls('searchText')).toHaveLength(1);
    await call({ ...CQ, lat: '40.5' });
    expect(calls('/v1/places/')).toHaveLength(0);
  });

  // Docs from before 2026-12-11 have no `match`. One that may come from the
  // removed loose second try (it stored the request's own name) gets a strict
  // photo check of its own; one holding Google's own name, or a hinted one,
  // is trusted. Either way the stored ID is never replaced or removed: the
  // ratings use it (catalogRatingMatch.js).
  describe('stored IDs from before the strict-only rule', () => {
    it("checks an old doc that stored the request name strictly, keeping its ID and storing the photo's beside it", async () => {
      store.set(KEY, seeded({ match: undefined, placeId: 'ChIJloose' }));
      mockApi();
      const r = await call(CQ);
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(calls('searchText')).toHaveLength(1);
      expect(r.json.url).toBe(PHOTO_URI);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJloose', photoMatch: 'strict', photoPlaceId: 'ChIJnew' });
      // The next view uses the photo's own ID, with no search.
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJnew');
    });

    it('an old loose ID the strict search cannot confirm serves no photo but keeps its ID', async () => {
      store.set(KEY, seeded({ match: undefined, placeId: 'ChIJloose', matchedName: 'Coral Gables Garden Club Park' }));
      mockApi({ places: [place({ displayName: { text: 'Coral Gables Museum' } })] });
      const r = await call({ ...CQ, name: 'Coral Gables Garden Club Park' });
      expect(r.json).toEqual({ url: null, attributions: [], none: true });
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(calls('/media')).toHaveLength(0);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJloose', photoMatch: 'none', photoPlaceId: null });
    });

    // An old rating doc (catalogRatingMatch before `match`) holds Google's
    // own name and may sit a kilometer off: never a photo as it is.
    it("an old match-less doc holding Google's name gets no direct photo, only one through a strict verdict", async () => {
      store.set(KEY, seeded({ match: undefined, origin: undefined, placeId: 'ChIJarea', matchedName: 'The Liberty Bell Center Philadelphia' }));
      mockApi({ places: [] });
      expect((await call(CQ)).json.url).toBeNull();
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJarea', photoMatch: 'none' });
      // A strict verdict found later serves the photo's own ID, never ChIJarea.
      store.set(KEY, { ...store.get(KEY), photoCheckedAt: Date.now() - 31 * DAY });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJarea', photoMatch: 'strict', photoPlaceId: 'ChIJnew' });
      mockApi();
      await call(CQ);
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJnew');
      expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('ChIJarea'))).toBe(false);
    });

    it('an old hinted doc without `match` is kept too', async () => {
      store.set(KEY, seeded({ match: undefined, origin: undefined, hinted: true }));
      mockApi();
      await call(CQ);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJold', photoPlaceId: 'ChIJnew' });
    });

    it('an old doc with an unknown match kind is never trusted for a photo', async () => {
      store.set(KEY, seeded({ match: 'loose' }));
      mockApi();
      await call(CQ);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJold', match: 'loose', photoPlaceId: 'ChIJnew' });
    });
  });

  // catalogRatingMatch.js stores the IDs Google ratings use, matched more
  // loosely than a photo may be (an area up to a kilometer or more off).
  // The photo route checks those strictly on its own and never downgrades
  // the doc, or a landmark's Google rating would vanish for 30 days.
  describe("a rating match's stored ID (match: 'rating')", () => {
    const ratingDoc = () => seeded({ placeId: 'ChIJrating', match: 'rating', matchedName: 'Liberty Bell Center' });

    it('survives a failed strict photo check: no photo, ID kept for the ratings, no search again within the window', async () => {
      store.set(KEY, ratingDoc());
      // Google's place sits 400 m off: fine for a rating, too far for a photo.
      mockApi({ places: [place({ id: 'ChIJrating', location: { latitude: 39.9532, longitude: -75.1503 } })] });
      const r = await call(CQ);
      expect(r.json).toEqual({ url: null, attributions: [], none: true });
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(calls('/media')).toHaveLength(0);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJrating', match: 'rating', photoMatch: 'none' });

      // The ratings still find their ID.
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      const search = vi.fn();
      const id = await catalogGooglePlaceId({ region: 'sf', id: 'lm1', name: CQ.name, lat: 39.9496, lng: -75.1503 }, { read: async () => store.get(KEY), write: vi.fn(), search });
      expect(id).toBe('ChIJrating');
      expect(search).not.toHaveBeenCalled();

      // Within the 30-day window: no photo and no Google call at all.
      mockApi();
      expect((await call(CQ)).json).toEqual({ url: null, attributions: [], none: true });
      expect(globalThis.fetch).not.toHaveBeenCalled();

      // Past it: one strict search again, ID still kept.
      store.set(KEY, { ...store.get(KEY), photoCheckedAt: Date.now() - 31 * DAY });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJrating', match: 'rating', photoMatch: 'strict', photoPlaceId: 'ChIJnew' });
    });

    it('never serves a photo from the rating ID itself, only after the strict check passes', async () => {
      store.set(KEY, ratingDoc());
      mockApi({ places: [] });
      expect((await call(CQ)).json.url).toBeNull();
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(store.get(KEY).placeId).toBe('ChIJrating');
    });

    it("a hinted rating match is the landmark's own Google listing: its photo is used", async () => {
      store.set(KEY, seeded({ placeId: 'ChIJhint', match: 'hinted', hinted: true }));
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJhint');
    });

    it('a 404 on its photo ID clears only the verdict: the rating ID stays readable', async () => {
      store.set(KEY, { ...ratingDoc(), photoMatch: 'strict', photoPlaceId: 'ChIJphoto', photoCheckedName: CQ.name, photoCheckedAt: Date.now() });
      mockApi({ detailsStatus: 404, places: [] });
      expect((await call(CQ)).json.url).toBeNull();
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJphoto');
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJrating', match: 'rating', photoMatch: 'none', photoPlaceId: null });
      const { catalogGooglePlaceId } = await import('./_lib/catalogRatingMatch.js');
      const search = vi.fn();
      expect(await catalogGooglePlaceId({ region: 'sf', id: 'lm1', name: CQ.name, lat: 39.9496, lng: -75.1503 }, { read: async () => store.get(KEY), write: vi.fn(), search })).toBe('ChIJrating');
      expect(search).not.toHaveBeenCalled();
    });

    it('the known-ID path stores the known ID as the photo verdict and leaves the rating ID alone', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
      store.set(KEY, ratingDoc());
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJrating', match: 'rating', photoMatch: 'strict', photoPlaceId: 'ChIJknown' });
    });

    it('a strict verdict is not used for a request more than 250 m from the stored spot', async () => {
      store.set(KEY, { ...ratingDoc(), photoMatch: 'strict', photoPlaceId: 'ChIJphoto', photoCheckedName: CQ.name, photoCheckedAt: Date.now() });
      mockApi({ places: [] });
      await call({ ...CQ, lat: '39.9536' }); // ~445 m north
      expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('ChIJphoto'))).toBe(false);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY).placeId).toBe('ChIJrating');
    });

    it('a strict verdict holds for 365 days, then is checked again', async () => {
      const at = (days) => ({ ...ratingDoc(), photoMatch: 'strict', photoPlaceId: 'ChIJphoto', photoCheckedName: CQ.name, photoCheckedAt: Date.now() - days * DAY });
      store.set(KEY, at(364));
      mockApi();
      await call(CQ);
      expect(calls('searchText')).toHaveLength(0);
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJphoto');
      store.set(KEY, at(366));
      mockApi();
      await call(CQ);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJrating', photoPlaceId: 'ChIJnew' });
    });

    it("a 'none' found without the landmark's own Google name is checked again once it has one", async () => {
      const { photoVerdictFor } = await import('./_lib/placeLookup.js');
      const doc = { ...ratingDoc(), photoMatch: 'none', photoCheckedName: CQ.name, photoCheckedAt: Date.now(), photoHinted: false };
      const opts = { noneMs: 30 * DAY, strictMs: 365 * DAY };
      expect(photoVerdictFor(doc, CQ.name, 39.9496, -75.1503, opts)).toBe('none');
      expect(photoVerdictFor(doc, CQ.name, 39.9496, -75.1503, { ...opts, hinted: true })).toBeNull();
      expect(photoVerdictFor({ ...doc, photoHinted: true }, CQ.name, 39.9496, -75.1503, { ...opts, hinted: true })).toBe('none');
    });

    // A rating 'hinted' doc is used directly, but it isn't the photo route's
    // to delete: after a 404 the verdict beside it is what later views read.
    it('a 404 on a rating hinted doc stores a verdict, and the next view makes no new search', async () => {
      store.set(KEY, seeded({ placeId: 'ChIJdead', match: 'hinted', hinted: true, origin: 'rating', matchedName: CQ.name }));
      mockApi({ detailsStatus: 404, places: [] });
      expect((await call(CQ)).json.url).toBeNull();
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJdead');
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJdead', match: 'hinted', origin: 'rating', photoMatch: 'none' });
      mockApi();
      expect((await call(CQ)).json.url).toBeNull();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      // Found by the strict search instead: the next view uses that ID, not the dead one.
      store.set(KEY, seeded({ placeId: 'ChIJdead', match: 'hinted', hinted: true, origin: 'rating', matchedName: CQ.name }));
      mockApi({ detailsStatus: 404 });
      await call(CQ);
      expect(store.get(KEY)).toMatchObject({ placeId: 'ChIJdead', photoMatch: 'strict', photoPlaceId: 'ChIJnew' });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
      expect(calls('/v1/places/').map(([u]) => String(u))).toEqual([expect.stringContaining('/v1/places/ChIJnew')]);
    });

    it("a stored verdict only answers the name that was searched", async () => {
      store.set(KEY, { ...ratingDoc(), photoMatch: 'none', photoPlaceId: null, photoCheckedName: 'zzzz junk', photoCheckedAt: Date.now() });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY).placeId).toBe('ChIJrating');
    });
  });

  it('without region/id (or with an unsafe one) it behaves as before and never touches the cache', async () => {
    mockApi();
    await call(Q);
    await call({ ...Q, region: 'sf', id: '../x' });
    await call({ ...Q, region: 'a/b', id: 'x' });
    expect(store.size).toBe(0);
    expect(calls('searchText')).toHaveLength(3);
  });

  it('falls back to a plain Text Search when Admin credentials are missing', async () => {
    adminMode = 'missing';
    mockApi();
    const r = await call(CQ);
    expect(r.status).toBe(200);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(calls('searchText')).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('place-ID cache disabled'));
  });

  it('falls back to a plain Text Search when Firestore fails', async () => {
    adminMode = 'broken';
    mockApi();
    const r = await call(CQ);
    expect(r.status).toBe(200);
    expect(r.json.url).toBe(PHOTO_URI);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('place-ID cache read failed'));
  });

  describe('known Google place ID (src/data/ratingSourceIds.json)', () => {
    it('uses the known ID with Place Details and never calls Text Search', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
      mockApi();
      const r = await call(CQ);
      expect(r.json).toEqual({ url: PHOTO_URI, attributions: [{ name: 'Jane Doe', uri: 'https://maps.google.com/maps/contrib/1' }] });
      expect(calls('searchText')).toHaveLength(0);
      const [detailsUrl, init] = calls('/v1/places/')[0];
      expect(detailsUrl).toContain('/v1/places/ChIJknown');
      expect(init.headers['X-Goog-FieldMask']).toBe('photos');
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJknown', matchedName: 'Liberty Bell Center', match: 'known' });
    });

    it('beats a stored no-match', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
      store.set(KEY, { status: 'no-match', placeId: null, matchedName: CQ.name, lat: Number(CQ.lat), lng: Number(CQ.lng), v: 2, verifiedAt: { toMillis: () => Date.now() } });
      mockApi();
      const r = await call(CQ);
      expect(r.json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJknown' });
    });

    it('a trusted stored ID still wins over the known ID', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
      store.set(KEY, seeded());
      mockApi();
      await call(CQ);
      expect(calls('/v1/places/')).toHaveLength(1);
      expect(calls('/v1/places/')[0][0]).toContain('/v1/places/ChIJold');
    });

    it('falls back to Text Search when the known ID is obsolete', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJgone' } });
      mockApi({ detailsStatus: 404 });
      const r = await call(CQ);
      expect(r.json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY).placeId).toBe('ChIJnew');
    });

    it('an unknown region/id takes the Text Search path as before', async () => {
      _setKnownPlaceIds({ 'sf/other': { googlePlaceId: 'ChIJknown' } });
      mockApi();
      const r = await call(CQ);
      expect(r.json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(calls('/v1/places/')).toHaveLength(0);
      expect(store.get(KEY).placeId).toBe('ChIJnew');
    });
  });

  // 2026-12-14: Google caps Text Search at 100 a day. A search failing with
  // a 429/5xx answers 503 'search-unavailable' for that place only, and
  // leaves a marker so the place isn't searched again (burning the cap) on
  // every view for SEARCH_FAILED_RETRY_MS.
  describe("a failed Text Search ('search-failed' marker)", () => {
    const SIX_H = 6 * 60 * 60 * 1000;
    const capped = (status = 429) => {
      globalThis.fetch = vi.fn(async (url) => {
        const u = String(url);
        if (u.includes('searchText')) return { ok: false, status, json: async () => ({ error: { code: status, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }) };
        if (u.includes('/media')) return { ok: true, status: 200, json: async () => ({ photoUri: PHOTO_URI }) };
        if (u.includes('/v1/places/')) return { ok: true, status: 200, json: async () => ({ photos: PHOTOS }) };
        throw new Error(`unexpected ${u}`);
      });
    };

    it('answers 503 search-unavailable, uncached, writes the marker and logs the real Google status', async () => {
      capped();
      const headers = {};
      let status;
      let json;
      const res = { setHeader: (k, v) => void (headers[k] = v), status(s) { status = s; return this; }, json(j) { json = j; } };
      verify.mockResolvedValue({ uid: `c${n++}` });
      await handler({ method: 'GET', query: CQ, headers: {} }, res);
      expect(status).toBe(503);
      expect(json.code).toBe('search-unavailable');
      expect(headers['Cache-Control']).toBe('no-store');
      const doc = store.get(KEY);
      expect(doc).toMatchObject({ status: 'search-failed', placeId: null, matchedName: CQ.name, origin: 'photo' });
      expect(doc.failedAt).toBeGreaterThan(Date.now() - 5000);
      const lines = console.warn.mock.calls.map((c) => String(c[0]));
      expect(lines.some((l) => l.includes('search failed (Google status 429 RESOURCE_EXHAUSTED) for sf__lm1'))).toBe(true);
      expect(lines.join('\n')).not.toContain('Quota exceeded');
    });

    it('a 5xx marks it too; a 403 does not (502 upstream as before)', async () => {
      capped(500);
      expect((await call(CQ)).status).toBe(503);
      expect(store.get(KEY).status).toBe('search-failed');
      store.clear();
      capped(403);
      const r = await call(CQ);
      expect(r.status).toBe(502);
      expect(r.json.code).toBe('upstream');
      expect(store.get(KEY)).toBeUndefined();
    });

    it('no new search while the marker is fresh; searched again after 6 hours', async () => {
      store.set(KEY, { status: 'search-failed', failedAt: Date.now() - SIX_H + 60_000, placeId: null, matchedName: CQ.name, lat: 39.9496, lng: -75.1503, origin: 'photo' });
      mockApi();
      const r = await call(CQ);
      expect(r.status).toBe(503);
      expect(r.json.code).toBe('search-unavailable');
      expect(calls('searchText')).toHaveLength(0);
      store.get(KEY).failedAt = Date.now() - SIX_H - 1;
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(1);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJnew' });
    });

    it("honors catalogRatingMatch's marker (no name on it) the same way", async () => {
      store.set(KEY, { status: 'search-failed', failedAt: Date.now() });
      mockApi();
      expect((await call(CQ)).status).toBe(503);
      expect(calls('searchText')).toHaveLength(0);
    });

    it('a marker for a different (junk) name does not hold back the real landmark', async () => {
      store.set(KEY, { status: 'search-failed', failedAt: Date.now(), placeId: null, matchedName: 'Junk', lat: 39.9496, lng: -75.1503, origin: 'photo' });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
    });

    it('a known place ID still serves its photo past a fresh marker (no search)', async () => {
      _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
      store.set(KEY, { status: 'search-failed', failedAt: Date.now(), placeId: null, matchedName: CQ.name, lat: 39.9496, lng: -75.1503, origin: 'photo' });
      mockApi();
      expect((await call(CQ)).json.url).toBe(PHOTO_URI);
      expect(calls('searchText')).toHaveLength(0);
    });

    it("a rating's mark merged onto its own no-match is waited out too (failedAt as a Timestamp)", async () => {
      store.set(KEY, { status: 'no-match', placeId: null, matchedName: CQ.name, lat: 39.9496, lng: -75.1503, origin: 'rating', verifiedAt: { toMillis: () => Date.now() - 40 * DAY }, failedAt: { toMillis: () => Date.now() - 1000 } });
      mockApi();
      expect((await call(CQ)).status).toBe(503);
      expect(calls('searchText')).toHaveLength(0);
    });

    it("an older photoMatch 'search-failed' verdict beside a kept doc is honored", async () => {
      store.set(KEY, seeded({ placeId: 'ChIJrating', match: 'rating', origin: 'rating', photoMatch: 'search-failed', photoPlaceId: null, photoCheckedName: CQ.name, photoCheckedAt: Date.now() - 1000 }));
      mockApi();
      expect((await call(CQ)).status).toBe(503);
      expect(calls('searchText')).toHaveLength(0);
    });

    it('a kept rating ID keeps its status and ID: only failedAt is merged in', async () => {
      store.set(KEY, seeded({ placeId: 'ChIJrating', match: 'rating', origin: 'rating' }));
      capped();
      expect((await call(CQ)).status).toBe(503);
      expect(store.get(KEY)).toMatchObject({ status: 'ok', placeId: 'ChIJrating', match: 'rating', origin: 'rating' });
      expect(store.get(KEY).failedAt).toBeGreaterThan(Date.now() - 5000);
      expect(store.get(KEY).photoMatch).toBeUndefined();
      // Within the window: no search, still 503.
      mockApi();
      expect((await call(CQ)).status).toBe(503);
      expect(calls('searchText')).toHaveLength(0);
    });
  });
});

// Audit 2026-12-31 (A13): a place in src/data/googlePhotoBlocked.json gets a
// definite "no photo" with no Google or Firestore call, for older builds and
// direct callers too.
describe('blocked places (googlePhotoBlocked.json)', () => {
  afterEach(() => {
    _setBlockedPhotoIds(null);
    globalThis.fetch = realFetch;
  });

  it('answers {url: null, none: true} for a listed region/id, asking Google nothing, even with a known place ID', async () => {
    mockApi();
    _setKnownPlaceIds({ 'sf/lm1': { googlePlaceId: 'ChIJknown' } });
    _setBlockedPhotoIds({ 'sf/lm1': 'Google photo shows another place' });
    store.set(KEY, seeded());
    const r = await call(CQ);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ url: null, attributions: [], none: true });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('still answers for a place that is not listed', async () => {
    mockApi();
    _setBlockedPhotoIds({ 'sf/other': 'x' });
    expect((await call(CQ)).json.url).toBe(PHOTO_URI);
  });

  it('reads the real list: Saddleback Express, 9990 Express and Kokopelli are blocked', async () => {
    mockApi();
    _setBlockedPhotoIds(null);
    for (const [name, id, lat, lng] of [
      ['Saddleback Express', 'saddleback-express-canyons', '40.677048', '-111.578016'],
      ['9990 Express', '9990-express-canyons', '40.663438', '-111.57723'],
      ['Kokopelli', 'kokopelli-canyons', '40.679949', '-111.587947'],
    ]) {
      const r = await call({ name, lat, lng, region: 'park-city', id });
      expect([id, r.status, r.json.none, r.json.url]).toEqual([id, 200, true, null]);
    }
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
