// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 2026-12-14: Park City tiles stayed blank for hours, even for places whose
// Google place ID is known (Handle). Only a definite "no photo" may be kept
// on this device; a failure (one place's search hitting Google's daily Text
// Search cap, a 502, a timeout, a pause) never is, and never blanks other
// places.
const h = vi.hoisted(() => ({ answers: {}, asked: [] }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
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
const NONE = { url: null, attributions: [], none: true };
const err = (status, code, reason) => Object.assign(new Error('x'), { status, ...(code ? { code } : {}), ...(reason ? { reason } : {}) });
const fresh = async () => {
  vi.resetModules();
  return import('./placePhoto');
};
const saved = () => JSON.parse(localStorage.getItem('lh.placePhoto.v2') || '{}');

beforeEach(() => {
  localStorage.clear();
  h.answers = {};
  h.asked = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('placePhoto failures are never cached as "no photo" (2026-12-14)', () => {
  it('drops the old v1 store, which could hold "no photo" answers from failed lookups', async () => {
    localStorage.setItem('lh.placePhoto.v1', JSON.stringify({ 'Place handle|40.64000|-111.49000': [null, Date.now() + 60_000] }));
    const m = await fresh();
    expect(localStorage.getItem('lh.placePhoto.v1')).toBeNull();
    expect(m.peekPlacePhoto(place('handle'))).toBeUndefined();
  });

  it('keeps only a definite "no photo" (none: true) on this device', async () => {
    h.answers = { definite: NONE, unflagged: { url: null, attributions: [] } };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('definite'))).toBeNull();
    expect(await m.loadPlacePhoto(place('unflagged'))).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(Object.keys(saved())).toEqual(['Place definite|40.64000|-111.49000']);
  });

  it("one place's search-unavailable 503 pauses nothing and isn't kept; a place with a known ID still loads", async () => {
    h.answers = { capped: err(503, 'search-unavailable'), handle: PHOTO };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('capped'))).toBeNull();
    expect(m.placePhotoRetryInMs()).toBe(0);
    // Its own retry is due later (the tile asks again then).
    expect(m.placePhotoRetryInMs(place('capped'))).toBeGreaterThan(0);
    expect(await m.loadPlacePhoto(place('handle'))).toEqual(PHOTO);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({});
    // Asked again once its short memory runs out.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    h.answers.capped = PHOTO;
    expect(await m.loadPlacePhoto(place('capped'))).toEqual(PHOTO);
  });

  it('a 502 is retried with a short backoff, not answered "no photo", and pauses nothing', async () => {
    h.answers = { flaky: [err(502, 'upstream'), err(502, 'upstream'), PHOTO], other: PHOTO };
    const m = await fresh();
    const flaky = m.loadPlacePhoto(place('flaky'));
    expect(await m.loadPlacePhoto(place('other'))).toEqual(PHOTO);
    expect(m.placePhotoRetryInMs()).toBe(0);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await flaky).toEqual(PHOTO);
    expect(h.asked.filter((id) => id === 'flaky')).toHaveLength(3);
  });

  it('a place that keeps failing answers "no photo for now" after its retries, never kept', async () => {
    h.answers = { down: err(502, 'upstream') };
    const m = await fresh();
    const p = m.loadPlacePhoto(place('down'));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await p).toBeNull();
    expect(h.asked).toHaveLength(3);
    expect(m.placePhotoRetryInMs(place('down'))).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({});
  });

  it('a timeout or network error is retried the same way', async () => {
    h.answers = { slow: [Object.assign(new Error('Request timed out'), { name: 'TimeoutError' }), PHOTO] };
    const m = await fresh();
    const p = m.loadPlacePhoto(place('slow'));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await p).toEqual(PHOTO);
  });

  it('a long pause answers queued places "not now" without keeping it, then asks for each again when it ends', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 15, 10));
    h.answers = { a: [err(429, 'daily-limit', 'user'), PHOTO], b: PHOTO, c: PHOTO };
    const m = await fresh();
    expect(await m.loadPlacePhoto(place('a'))).toBeNull();
    m.prefetchPlacePhotos([place('b'), place('c')]);
    await vi.advanceTimersByTimeAsync(10);
    // Not asked during the pause; answered "not now" so tiles stop shimmering.
    expect(h.asked).toEqual(['a']);
    expect(m.peekPlacePhoto(place('b'))).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved()).toEqual({});
    // A real cap pauses for minutes (2026-12-15), not until the next hour.
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 1_000);
    for (const id of ['a', 'b', 'c']) expect(m.peekPlacePhoto(place(id))).toEqual(PHOTO);
  });
});
