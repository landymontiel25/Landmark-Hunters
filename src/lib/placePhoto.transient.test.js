// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 2026-12-15: the server's daily-quota check refused some of the app's 8
// photo lookups at once with a 429 'daily-limit' / 'unavailable' (Firestore
// contention, not a cap), and the app then paused every photo until the
// next hour: the whole Park City list went blank. A transient 429/503 is now
// that request's own problem, asked again with a short jittered backoff;
// only a real cap ('user' or 'global') pauses everything, for minutes.
const h = vi.hoisted(() => ({ answers: {}, asked: [], authFails: false }));
vi.mock('./apiAuth', () => ({
  authHeaders: async () => {
    if (h.authFails) throw new Error('token refresh failed');
    return {};
  },
}));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./communityPhotos', () => ({ getCommunityPhoto: async () => null }));
vi.mock('./friendlyError', () => ({
  fetchJson: async (url) => {
    const id = new URLSearchParams(url.split('?')[1]).get('id');
    h.asked.push(id);
    const a = h.answers[id];
    const next = Array.isArray(a) ? (a.length > 1 ? a.shift() : a[0]) : a;
    if (next instanceof Error) throw next;
    return next;
  },
}));

const place = (id) => ({ id, region: 'park-city', name: `Place ${id}`, lat: 40.64, lng: -111.49 });
const PHOTO = { url: 'https://lh3.googleusercontent.com/p', attributions: [] };
const err = (status, extra = {}) => Object.assign(new Error(extra.message || 'x'), { status, ...extra });
const UNAVAILABLE = () => err(429, { code: 'daily-limit', reason: 'unavailable', message: "Photo isn't available right now. Try again in a few minutes." });
const fresh = async () => {
  vi.resetModules();
  return import('./placePhoto');
};

beforeEach(() => {
  localStorage.clear();
  h.answers = {};
  h.asked = [];
  h.authFails = false;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date(2026, 11, 15, 15, 10));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

describe('a transient 429/503 never pauses every photo (2026-12-15)', () => {
  it("a quota 'unavailable' 429 is retried for that place alone, and the rest of the list keeps loading", async () => {
    h.answers = { a: [UNAVAILABLE(), PHOTO], b: PHOTO, c: PHOTO };
    const m = await fresh();
    const a = m.loadPlacePhoto(place('a'));
    m.prefetchPlacePhotos([place('b'), place('c')]);
    await vi.advanceTimersByTimeAsync(10);
    expect(m.placePhotoRetryInMs()).toBe(0);
    expect(m.peekPlacePhoto(place('b'))).toEqual(PHOTO);
    expect(m.peekPlacePhoto(place('c'))).toEqual(PHOTO);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await a).toEqual(PHOTO);
    expect(h.asked.filter((id) => id === 'a')).toHaveLength(2);
  });

  it.each([
    ['a 503 with no code', () => err(503)],
    ['an older server\'s daily-limit 429 that says "not available right now"', () => err(429, { code: 'daily-limit', message: "Photo isn't available right now. Try again in a few minutes." })],
  ])('%s is retried, not a pause', async (_, make) => {
    h.answers = { a: [make(), make(), PHOTO] };
    const m = await fresh();
    const a = m.loadPlacePhoto(place('a'));
    await vi.advanceTimersByTimeAsync(10);
    expect(m.placePhotoRetryInMs()).toBe(0);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await a).toEqual(PHOTO);
  });

  it('backs off exponentially with jitter, never sooner than half the step', async () => {
    h.answers = { a: [UNAVAILABLE(), UNAVAILABLE(), UNAVAILABLE(), PHOTO] };
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const m = await fresh();
    m.loadPlacePhoto(place('a'));
    await vi.advanceTimersByTimeAsync(10);
    expect(h.asked).toHaveLength(1);
    // Steps of 1 s, 2 s, 4 s; jitter takes each to between half and all of it.
    await vi.advanceTimersByTimeAsync(500);
    expect(h.asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(h.asked).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(h.asked).toHaveLength(4);
  });

  it('a place that keeps getting transient 429s answers "not yet" (a failure, never "no photo"), never kept, asked again later', async () => {
    h.answers = { a: UNAVAILABLE() };
    const m = await fresh();
    const a = m.loadPlacePhoto(place('a'));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await a).toBeNull();
    expect(m.placePhotoFailed(place('a'))).toBe(true);
    expect(m.placePhotoRetryInMs()).toBe(0);
    expect(m.placePhotoRetryInMs(place('a'))).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(JSON.parse(localStorage.getItem('lh.placePhoto.v2') || '{}')).toEqual({});
  });

  it('a definite none: true is not a failure', async () => {
    h.answers = { none: { url: null, attributions: [], none: true } };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('none'))).toBeNull();
    expect(m.placePhotoFailed(place('none'))).toBe(false);
  });
});

describe('answers that are not "no photo" (review fixes, 2026-12-15)', () => {
  it('offline is a failure, asked again shortly, never a definite none and never kept', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toBeNull();
    expect(h.asked).toEqual([]);
    expect(m.placePhotoFailed(place('a'))).toBe(true);
    expect(m.placePhotoRetryInMs(place('a'))).toBeGreaterThan(0);
    expect(m.placePhotoRetryInMs(place('a'))).toBeLessThanOrEqual(15_000);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    h.answers = { a: PHOTO };
    await vi.advanceTimersByTimeAsync(16_000);
    expect(await m.loadPlacePhoto(place('a'))).toEqual(PHOTO);
    expect(JSON.parse(localStorage.getItem('lh.placePhoto.v2') || '{}')).toEqual({});
  });

  it('a lookup that throws before it is sent is a failure, not "no photo"', async () => {
    h.authFails = true;
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toBeNull();
    expect(m.placePhotoFailed(place('a'))).toBe(true);
    expect(m.placePhotoRetryInMs(place('a'))).toBeGreaterThan(0);
  });

  it('a place a pause answered "not now" is not a definite none', async () => {
    h.answers = { a: err(429, { code: 'daily-limit', reason: 'user' }), b: PHOTO };
    const m = await fresh();
    await m.loadPlacePhoto(place('a'));
    expect(await m.loadPlacePhoto(place('b'))).toBeNull();
    expect(m.placePhotoFailed(place('b'))).toBe(true);
  });
});

describe("the server's burst limit (a 429 with no code) pauses every photo briefly", () => {
  it('pauses about a minute, asks nothing meanwhile (no per-place retries), then asks again', async () => {
    h.answers = { a: [err(429, { message: 'Too many photo requests in a row — slow down a bit.' }), PHOTO], b: PHOTO };
    const m = await fresh();
    const a = m.loadPlacePhoto(place('a'));
    await vi.advanceTimersByTimeAsync(10);
    // Asked after the 429 landed: it waits out the pause.
    const b = m.loadPlacePhoto(place('b'));
    await vi.advanceTimersByTimeAsync(10);
    const wait = m.placePhotoRetryInMs();
    expect(wait).toBeGreaterThan(50_000);
    expect(wait).toBeLessThanOrEqual(60_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.asked).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await a).toEqual(PHOTO);
    expect(await b).toEqual(PHOTO);
    expect(h.asked.filter((id) => id === 'a')).toHaveLength(2);
  });
});

describe('a real cap pauses every photo, for minutes, not until the next hour', () => {
  it.each(['user', 'global'])("a '%s' cap, from the reply's reason, pauses for minutes", async (reason) => {
    h.answers = { a: err(429, { code: 'daily-limit', reason }), b: PHOTO };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toBeNull();
    const wait = m.placePhotoRetryInMs();
    expect(wait).toBeGreaterThanOrEqual(60_000);
    expect(wait).toBeLessThanOrEqual(15 * 60_000);
    // Not "until the next hour" (that would be 50 minutes at 15:10).
    expect(wait).toBeLessThan(50 * 60_000);
    // Nothing else is asked during it.
    m.prefetchPlacePhotos([place('b')]);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.asked).toEqual(['a']);
    // Asked again once it ends.
    await vi.advanceTimersByTimeAsync(wait + 2_000);
    expect(m.peekPlacePhoto(place('b'))).toEqual(PHOTO);
  });

  it("decodes an older server's cap from its message", async () => {
    h.answers = { a: err(429, { code: 'daily-limit', message: "You've hit today's limit for photo. It resets at midnight Pacific time." }) };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toBeNull();
    expect(m.placePhotoRetryInMs()).toBeGreaterThan(0);
  });
});

describe('Google photo URLs stay cached in memory while they are valid', () => {
  it('reopening the list within the cache time asks nothing; after it, asks again', async () => {
    h.answers = { a: PHOTO };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toEqual(PHOTO);
    await vi.advanceTimersByTimeAsync(m.GOOGLE_PHOTO_TTL_MS - 60_000);
    expect(m.peekPlacePhoto(place('a'))).toEqual(PHOTO);
    expect(await m.loadPlacePhoto(place('a'))).toEqual(PHOTO);
    expect(h.asked).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(m.peekPlacePhoto(place('a'))).toBeUndefined();
    expect(await m.loadPlacePhoto(place('a'))).toEqual(PHOTO);
    expect(h.asked).toEqual(['a', 'a']);
  });

  it('the cache time is well inside Google\'s photoUri lifetime and never written to the device', async () => {
    const m = await fresh();
    expect(m.GOOGLE_PHOTO_TTL_MS).toBeGreaterThanOrEqual(30 * 60_000);
    expect(m.GOOGLE_PHOTO_TTL_MS).toBeLessThanOrEqual(2 * 60 * 60_000);
  });
});
