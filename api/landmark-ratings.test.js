import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let signedIn = true;
// Quotas fail closed with no Firestore; these tests are about other things.
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: async () => ({ ok: true }) }));
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => (signedIn ? { uid: 'me' } : null) }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));

const { default: handler, _setRatingIds, _setCustomLookup, _setCatalogLookup, cannotHaveGoogleListing, GOOGLE_RETRY_AFTER_MS } = await import('./landmark-ratings.js');
const { catalogGooglePlaceId, SearchUnavailableError } = await import('./_lib/catalogRatingMatch.js');

const GOOGLE_OK = {
  rating: 4.7,
  userRatingCount: 1234,
  googleMapsUri: 'https://maps.google.com/?cid=1',
  reviews: [
    {
      rating: 5,
      text: { text: 'Worth the line.', languageCode: 'en' },
      relativePublishTimeDescription: '2 weeks ago',
      googleMapsUri: 'https://www.google.com/maps/reviews/1',
      authorAttribution: { displayName: 'Ana', uri: 'https://www.google.com/maps/contrib/1', photoUri: 'https://lh3.googleusercontent.com/a' },
    },
  ],
};
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
let google;
let search = async () => json({ places: [] });
const fetchMock = vi.fn(async (url) => {
  const u = String(url);
  if (u.includes('places:searchText')) return search();
  if (u.includes('places.googleapis.com')) return google();
  throw new Error(`unexpected ${u}`);
});

const call = async (query) => {
  const res = { headers: {}, status: vi.fn(() => res), json: vi.fn(() => res), setHeader: vi.fn((k, v) => (res.headers[k] = v)), end: vi.fn(() => res) };
  await handler({ method: 'GET', headers: { authorization: 'Bearer t' }, query }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0], res };
};

beforeEach(() => {
  signedIn = true;
  process.env.GOOGLE_PLACES_API_KEY = 'g-secret-key';
  _setRatingIds({ 'philly/liberty-bell-center': { googlePlaceId: 'ChIJabc' } });
  _setCatalogLookup(async () => null);
  google = async () => json(GOOGLE_OK);
  search = async () => json({ places: [] });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('api/landmark-ratings', () => {
  it('success: Google, with snippets on the detail screen', async () => {
    const { code, body, res } = await call({ region: 'philly', id: 'liberty-bell-center', detail: '1' });
    expect(code).toBe(200);
    expect(body.sources.google).toMatchObject({ rating: 4.7, count: 1234, url: 'https://maps.google.com/?cid=1' });
    expect(body.sources.google.snippets[0]).toMatchObject({ text: 'Worth the line.', author: 'Ana', url: 'https://www.google.com/maps/reviews/1' });
    expect(res.headers['Cache-Control']).toBe('no-store');
    // Keys never leave the server.
    expect(JSON.stringify(body)).not.toMatch(/secret-key/);
  });

  it('the card request asks for no reviews', async () => {
    const { body } = await call({ region: 'philly', id: 'liberty-bell-center' });
    expect(body.sources.google.snippets).toEqual([]);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/reviews'))).toBe(false);
    const googleCall = fetchMock.mock.calls.find(([u]) => String(u).includes('googleapis'));
    expect(googleCall[1].headers['X-Goog-FieldMask']).toBe('rating,userRatingCount,googleMapsUri');
  });

  it('Google errors: 200 with no rating, not "no ratings"', async () => {
    google = async () => json({ error: 'boom' }, 500);
    const { code, body } = await call({ region: 'philly', id: 'liberty-bell-center' });
    expect(code).toBe(200);
    expect(body.sources.google).toBeNull();
    expect(body.googleNoRating).toBe(false);
  });

  it('Google down: 200 with null', async () => {
    google = async () => json({}, 503);
    const { code, body } = await call({ region: 'philly', id: 'liberty-bell-center' });
    expect(code).toBe(200);
    expect(body.sources).toEqual({ google: null });
    // A failed lookup is not "no ratings".
    expect(body.googleNoRating).toBe(false);
  });

  it('a landmark with no IDs makes no outside calls', async () => {
    const { body } = await call({ region: 'philly', id: 'somewhere-else' });
    expect(body.sources).toEqual({ google: null });
    expect(body.googleNoRating).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a catalog landmark with no ID is matched on first sight from the name and spot the app sends', async () => {
    const lookup = vi.fn(async () => 'ChIJmatched');
    _setCatalogLookup(lookup);
    const q = { region: 'miami', id: 'art-deco-district', name: 'Art Deco Historic District and Ocean Drive', lat: '25.78', lng: '-80.13' };
    const { body } = await call(q);
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ region: 'miami', id: 'art-deco-district', name: q.name, lat: 25.78, lng: -80.13 }));
    expect(body.sources.google).toMatchObject({ rating: 4.7 });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('places/ChIJmatched'))).toBe(true);
  });

  it('a landmark that already has an ID is never searched for', async () => {
    const lookup = vi.fn(async () => 'ChIJother');
    _setCatalogLookup(lookup);
    await call({ region: 'philly', id: 'liberty-bell-center', name: 'Liberty Bell Center', lat: '39.9', lng: '-75.1' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('a failed catalog match does not say "no ratings"; no match does', async () => {
    _setCatalogLookup(async () => {
      throw new Error('google search 503');
    });
    expect((await call({ region: 'miami', id: 'x1', name: 'X', lat: '1', lng: '2' })).body.googleNoRating).toBe(false);
    _setCatalogLookup(async () => null);
    expect((await call({ region: 'miami', id: 'x1', name: 'X', lat: '1', lng: '2' })).body.googleNoRating).toBe(true);
  });

  // 2026-12-15: the app asks again until it gets a real answer, so a capped
  // Text Search tells it to wait instead of asking every few seconds.
  it('a catalog match that failed or is waiting out a capped search tells the app when to ask again; real answers carry no hint', async () => {
    for (const fail of [new SearchUnavailableError(), new Error('google search 429 RESOURCE_EXHAUSTED')]) {
      _setCatalogLookup(async () => {
        throw fail;
      });
      const { body } = await call({ region: 'miami', id: 'x1', name: 'X', lat: '1', lng: '2' });
      expect(body.googleNoRating).toBe(false);
      expect(body.googleRetryAfterMs).toBe(GOOGLE_RETRY_AFTER_MS);
    }
    expect(GOOGLE_RETRY_AFTER_MS).toBe(30 * 60 * 1000);
    _setCatalogLookup(async () => null);
    expect((await call({ region: 'miami', id: 'x1', name: 'X', lat: '1', lng: '2' })).body).not.toHaveProperty('googleRetryAfterMs');
    expect((await call({ region: 'philly', id: 'liberty-bell-center' })).body).not.toHaveProperty('googleRetryAfterMs');
  });

  it('a source with no rating yet is null', async () => {
    google = async () => json({ googleMapsUri: 'https://maps.google.com/?cid=1' });
    const { body } = await call({ region: 'philly', id: 'liberty-bell-center' });
    expect(body.sources.google).toBeNull();
    expect(body.googleNoRating).toBe(true);
  });

  it('a user-added landmark gets its Google rating through its own saved ID', async () => {
    const lookup = vi.fn(async () => 'ChIJcustom');
    _setCustomLookup(lookup);
    const { body } = await call({ region: 'miami', id: 'custom-1760000000000-abc123' });
    expect(lookup).toHaveBeenCalledWith('custom-1760000000000-abc123');
    expect(body.sources.google).toMatchObject({ rating: 4.7 });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('places/ChIJcustom'))).toBe(true);
  });

  it('a user-added landmark with no Google match says so; a failed lookup does not', async () => {
    _setCustomLookup(async () => null);
    expect((await call({ region: 'custom', id: 'custom-1-a' })).body.googleNoRating).toBe(true);
    _setCustomLookup(async () => {
      throw new Error('google search 503');
    });
    expect((await call({ region: 'custom', id: 'custom-1-a' })).body.googleNoRating).toBe(false);
  });

  // 2026-12-14: Google Maps has no listing for a ski run, and searching for
  // one spent the daily Text Search cap the lifts and restaurants need.
  it('a ski run with no known ID is answered "no Google rating" without any search', async () => {
    const lookup = vi.fn(async () => 'ChIJrun');
    _setCatalogLookup(lookup);
    const { code, body } = await call({ region: 'park-city', id: 'blueslip-bowl-park-city', name: 'Blueslip Bowl', lat: '40.623082', lng: '-111.530018' });
    expect(code).toBe(200);
    expect(lookup).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(body.sources.google).toBeNull();
    expect(body.googleNoRating).toBe(true);
  });

  it('a lift still looks itself up', async () => {
    const lookup = vi.fn(async () => 'ChIJlift');
    _setCatalogLookup(lookup);
    const { body } = await call({ region: 'park-city', id: 'mcconkeys-express-park-city', name: "McConkey's Express", lat: '40.62', lng: '-111.53' });
    expect(lookup).toHaveBeenCalled();
    expect(body.sources.google).toMatchObject({ rating: 4.7, count: 1234 });
  });

  it('cannotHaveGoogleListing: runs only', () => {
    expect(cannotHaveGoogleListing({ skiRun: { level: 'green' } })).toBe(true);
    expect(cannotHaveGoogleListing({ parkCityGroup: 'Run' })).toBe(true);
    expect(cannotHaveGoogleListing({ parkCityGroup: 'Lift', lift: {} })).toBe(false);
    expect(cannotHaveGoogleListing({ parkCityGroup: 'Eating' })).toBe(false);
    expect(cannotHaveGoogleListing(null)).toBe(false);
  });

  it('a 429 from Text Search: a search-failed marker, a 200 the app shows as nothing, and the real status in the log, never the key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Google's real 429 body: the status word comes after a long message and
    // a details array, so a raw first-200-characters cut would miss it.
    const LONG_429 = {
      error: {
        code: 429,
        message:
          "Quota exceeded for quota metric 'SearchTextRequest' and limit 'SearchTextRequest per day' of service 'places.googleapis.com' for consumer 'project_number:123456789012'.",
        status: 'RESOURCE_EXHAUSTED',
        details: [
          { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'RATE_LIMIT_EXCEEDED', domain: 'googleapis.com', metadata: { quota_limit: 'SearchTextRequestPerDayPerProject', quota_metric: 'places.googleapis.com/search_text_requests', service: 'places.googleapis.com', consumer: 'projects/123456789012', quota_limit_value: '100' } },
          { '@type': 'type.googleapis.com/google.rpc.Help', links: [{ description: 'Request a higher quota limit.', url: 'https://cloud.google.com/docs/quotas/help/request_increase' }] },
        ],
      },
    };
    search = async () => json(LONG_429, 429);
    const markFailed = vi.fn(async () => {});
    const write = vi.fn(async () => {});
    _setCatalogLookup((l) => catalogGooglePlaceId(l, { read: async () => null, write, markFailed }));
    try {
      const { code, body } = await call({ region: 'miami', id: 'new-cafe', name: 'New Cafe', lat: '25.78', lng: '-80.13' });
      expect(code).toBe(200);
      expect(body.sources.google).toBeNull();
      // Not "no rating": the app shows nothing and asks again on a later view.
      expect(body.googleNoRating).toBe(false);
      expect(markFailed).toHaveBeenCalledWith('miami__new-cafe', expect.objectContaining({ create: true }));
      expect(write).not.toHaveBeenCalled();
      const line = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('catalog match failed'));
      expect(line).toContain('google search 429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric');
      expect(line).not.toContain('details');
      expect(line.length).toBeLessThan(400);
      expect(warn.mock.calls.flat().join(' ')).not.toContain('g-secret-key');
    } finally {
      warn.mockRestore();
    }
  });

  it("Google's Place Details error is logged with its status and body", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    google = async () => json({ error: { code: 403, status: 'PERMISSION_DENIED' } }, 403);
    try {
      await call({ region: 'philly', id: 'liberty-bell-center' });
      const line = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('google failed'));
      expect(line).toContain('403');
      expect(line).toContain('PERMISSION_DENIED');
      expect(line).not.toContain('g-secret-key');
    } finally {
      warn.mockRestore();
    }
  });

  it('needs sign-in, and rejects a bad landmark id', async () => {
    signedIn = false;
    expect((await call({ region: 'philly', id: 'liberty-bell-center' })).code).toBe(401);
    signedIn = true;
    expect((await call({ region: 'philly', id: '../etc' })).code).toBe(400);
    expect((await call({ region: '', id: 'x' })).code).toBe(400);
  });
});
