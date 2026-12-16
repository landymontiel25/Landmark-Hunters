import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let status = 200;
let hold = false;
const waiting = [];
const calls = [];
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./communityPhotos', () => ({ getCommunityPhoto: async () => null }));
vi.mock('./friendlyError', () => ({
  fetchJson: async (url) => {
    calls.push(new URLSearchParams(url.split('?')[1]).get('name'));
    if (hold) await new Promise((r) => waiting.push(r));
    if (status !== 200) throw Object.assign(new Error('x'), { status });
    return { url: 'https://photo.example/x.jpg', attributions: [] };
  },
}));

const place = (n, region = 'miami') => ({ id: `p${n}`, region, name: `Place ${n}`, lat: 25.7 + n / 1000, lng: -80.2 });
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

beforeEach(async () => {
  calls.length = 0;
  waiting.length = 0;
  status = 200;
  hold = false;
  (await import('./placePhoto')).resetPlacePhotoCache();
});
afterEach(() => {
  vi.useRealTimers();
  delete globalThis.Image;
});

describe('placePhoto (owner, 2026-11-16)', () => {
  it("prefetches a page's photos once, and skips places with their own", async () => {
    const { prefetchPlacePhotos, loadPlacePhoto } = await import('./placePhoto');
    prefetchPlacePhotos([place(1), place(2), { ...place(3), images: ['own.jpg'] }]);
    await loadPlacePhoto(place(2));
    prefetchPlacePhotos([place(1), place(2)]);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toHaveLength(2);
  });

  // A 401 still pauses everything; a 429 with no real cap no longer does
  // (2026-12-15, placePhoto.transient.test.js).
  it('after a 401, holds the lookup through the pause and asks again the moment it ends', async () => {
    vi.useFakeTimers();
    const { loadPlacePhoto, placePhotoRetryInMs } = await import('./placePhoto');
    status = 401;
    let got;
    loadPlacePhoto(place(5)).then((p) => (got = p));
    await flush();
    const wait = placePhotoRetryInMs();
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60000);
    expect(got).toBeUndefined();
    status = 200;
    await vi.advanceTimersByTimeAsync(wait + 1000);
    expect(got).toEqual({ url: 'https://photo.example/x.jpg', attributions: [] });
    expect(calls).toEqual(['Place 5', 'Place 5']);
  });

  // 2026-12-15: a real cap pauses for CAP_PAUSE_MS (10 minutes), no longer
  // until the next hour.
  it('a real daily cap 429 pauses for minutes, answers waiting lookups "no photo for now" at once, and asks again when it ends', async () => {
    vi.useFakeTimers();
    // Local time: "the next hour" is local, so a UTC instant is off by
    // 30 minutes in a half-hour time zone.
    vi.setSystemTime(new Date(2026, 11, 8, 15, 10));
    const { loadPlacePhoto, placePhotoRetryInMs, peekPlacePhoto } = await import('./placePhoto');
    const fj = await import('./friendlyError');
    const spy = vi.spyOn(fj, 'fetchJson').mockRejectedValueOnce(Object.assign(new Error('x'), { status: 429, code: 'daily-limit', reason: 'user' }));
    expect(await loadPlacePhoto(place(6))).toBeNull();
    expect(placePhotoRetryInMs()).toBe(10 * 60_000);
    expect(await loadPlacePhoto(place(7))).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    // "No photo" holds only until the pause ends; then both are asked again
    // on their own (2026-12-14), never left blank.
    await vi.advanceTimersByTimeAsync(10 * 60_000 + 1000);
    await vi.advanceTimersByTimeAsync(100);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(peekPlacePhoto(place(6))).toEqual({ url: 'https://photo.example/x.jpg', attributions: [] });
    expect(peekPlacePhoto(place(7))).toEqual({ url: 'https://photo.example/x.jpg', attributions: [] });
    spy.mockRestore();
  });
});

describe('prefetching the whole list (2026-12-08)', () => {
  it('asks for every place in the list, in its order', async () => {
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const list = Array.from({ length: 30 }, (_, i) => place(i));
    prefetchPlacePhotos(list);
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(calls).toEqual(list.map((l) => l.name));
  });

  // Live, 2026-12-08: the list first renders "All cities" (alphabetical:
  // 10/10 Bench, a16z, Albert Lowe Museum...) until GPS picks Miami, and
  // those lookups held up Miami's.
  it('a new list drops the lookups still queued for places it no longer shows, and runs its own first', async () => {
    hold = true;
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const everywhere = Array.from({ length: 20 }, (_, i) => place(100 + i, 'switzerland'));
    const miami = Array.from({ length: 5 }, (_, i) => place(i));
    prefetchPlacePhotos(everywhere);
    await flush();
    // 8 were already on their way; the other 12 never are.
    expect(calls).toHaveLength(8);
    prefetchPlacePhotos(miami);
    hold = false;
    while (waiting.length) waiting.shift()();
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(calls.slice(8)).toEqual(miami.map((l) => l.name));
    expect(calls).toHaveLength(13);
  });

  // Owner, 2026-12-08: on page N, pages N and N+1 have their photos first.
  it("paging on puts the new page and the one after it at the front, and drops the page left behind", async () => {
    hold = true;
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const list = Array.from({ length: 125 }, (_, i) => place(300 + i));
    // Page 1: pages 1 to 4.
    prefetchPlacePhotos(list.slice(0, 100));
    await flush();
    expect(calls).toEqual(list.slice(0, 8).map((l) => l.name));
    // Next: pages 2 to 5, while page 1's first lookups are still out.
    prefetchPlacePhotos(list.slice(25, 125));
    const release = async () => {
      do {
        while (waiting.length) waiting.shift()();
        await new Promise((r) => setTimeout(r, 0));
        await flush();
      } while (waiting.length);
    };
    hold = false;
    await release();
    expect(calls.slice(8, 58)).toEqual(list.slice(25, 75).map((l) => l.name));
    expect(calls).not.toContain(list[8].name);
    expect(calls).toHaveLength(108);
  });

  it('a tile still showing a dropped place keeps its lookup', async () => {
    hold = true;
    const { prefetchPlacePhotos, loadPlacePhoto, releasePlacePhoto } = await import('./placePhoto');
    const first = Array.from({ length: 10 }, (_, i) => place(200 + i));
    prefetchPlacePhotos(first);
    const onScreen = first[9];
    let got;
    loadPlacePhoto(onScreen, { tile: true }).then((p) => (got = p));
    prefetchPlacePhotos([place(1)]);
    hold = false;
    while (waiting.length) waiting.shift()();
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(got).toEqual({ url: 'https://photo.example/x.jpg', attributions: [] });
    expect(calls).not.toContain(first[8].name);
    releasePlacePhoto(onScreen);
  });

  it('fetches and decodes the stored photo each of the first places shows first, never a street photo', async () => {
    const made = [];
    globalThis.Image = class {
      constructor() {
        made.push(this);
      }
      decode() {
        return Promise.resolve();
      }
    };
    const { prefetchPlacePhotos } = await import('./placePhoto');
    prefetchPlacePhotos(
      [
        { ...place(1), images: ['own.jpg'] },
        { ...place(2), fallbackImage: 'street.jpg' },
        { ...place(3), images: ['later.jpg'] },
      ],
      { preload: 2 }
    );
    // Place 2's leftover street photo (fallbackImage) is never preloaded
    // (owner, 2026-12-11); its tile waits for Google.
    expect(made.map((i) => i.src)).toEqual(['own.jpg']);
    // Once is enough.
    prefetchPlacePhotos([{ ...place(1), images: ['own.jpg'] }], { preload: 2 });
    expect(made).toHaveLength(1);
  });

  it('preloads a Wikimedia original through FilePath, the URL its tile loads', async () => {
    const made = [];
    globalThis.Image = class {
      constructor() {
        made.push(this);
      }
      decode() {
        return Promise.resolve();
      }
    };
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const original = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Paradise_Park.jpg';
    prefetchPlacePhotos([{ ...place(1), images: [original] }, { ...place(2), images: [original] }], { preload: 2 });
    expect(made.map((i) => i.src)).toEqual(['https://commons.wikimedia.org/wiki/Special:FilePath/Paradise_Park.jpg?width=1200']);
  });

  // 2026-12-08: the list holds Google lookups until it knows your city.
  it('lookup: false only preloads, and drops queued list lookups', async () => {
    hold = true;
    const made = [];
    globalThis.Image = class {
      constructor() {
        made.push(this);
      }
    };
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const everywhere = Array.from({ length: 12 }, (_, i) => place(300 + i, 'switzerland'));
    prefetchPlacePhotos(everywhere);
    await flush();
    // 8 on their way, 4 queued.
    expect(calls).toHaveLength(8);
    prefetchPlacePhotos([{ ...place(1), images: ['own.jpg'] }, place(2)], { preload: 2, lookup: false });
    expect(made.map((i) => i.src)).toEqual(['own.jpg']);
    hold = false;
    while (waiting.length) waiting.shift()();
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    // Neither the 4 queued nor the new list's place were asked for.
    expect(calls).toHaveLength(8);
  });

  it('a lookup test skips places outside it', async () => {
    const { prefetchPlacePhotos } = await import('./placePhoto');
    const list = [place(1), place(2, 'switzerland'), place(3)];
    prefetchPlacePhotos(list, { lookup: (l) => l.region === 'miami' });
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(calls).toEqual(['Place 1', 'Place 3']);
  });
});

