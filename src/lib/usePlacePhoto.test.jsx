// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));

import LandmarkThumb from '../components/LandmarkThumb';
import { loadPlacePhoto, placePhotoRetryInMs, resetPlacePhotoCache } from './placePhoto';

let container;
let observers;
let fetchMock;

class FakeIO {
  constructor(cb) {
    this.cb = cb;
    observers.push(this);
  }
  observe(el) {
    this.el = el;
  }
  disconnect() {
    this.gone = true;
  }
  fire() {
    this.cb([{ isIntersecting: true, target: this.el }]);
  }
}

const PHOTO = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Jane Doe', uri: 'https://maps.google.com/maps/contrib/1' }] };
const lm = (over = {}) => ({ id: 'a', name: 'Cafe A', lat: 40, lng: -75, categories: [], images: [], ...over });

const render = async (ui) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(ui));
};
const reveal = async () => {
  await act(async () => observers.filter((o) => !o.gone).forEach((o) => o.fire()));
  await act(async () => {});
};

beforeEach(() => {
  observers = [];
  resetPlacePhotoCache();
  globalThis.IntersectionObserver = FakeIO;
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => PHOTO }));
  globalThis.fetch = fetchMock;
});
afterEach(() => {
  if (container?.parentNode) container.parentNode.removeChild(container);
  container = null;
});

describe('LandmarkThumb Google photo fallback', () => {
  // 2026-12-08: no waiting for the tile to scroll into view; a photo that
  // has arrived shows wherever the tile is.
  it('asks as soon as the tile renders, without waiting to be on screen, and shows the photo with credit', async () => {
    await render(<LandmarkThumb landmark={lm()} />);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/api/place-photo?name=Cafe+A&lat=40&lng=-75');
    expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
    const credit = container.querySelector('.place-photo-credit');
    expect(credit.getAttribute('title')).toBe('Photo: Jane Doe via Google Maps');
    expect(credit.getAttribute('href')).toBe('https://maps.google.com/maps/contrib/1');
  });

  it('shows the full credit text on large tiles', async () => {
    await render(<LandmarkThumb landmark={lm()} width={228} height={110} />);
    await reveal();
    expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Jane Doe via Google Maps');
    expect(container.querySelector('.place-photo-credit a').getAttribute('href')).toBe('https://maps.google.com/maps/contrib/1');
  });

  it('never fetches when the landmark already has an image or a personal photo', async () => {
    await render(<LandmarkThumb landmark={lm({ images: ['https://x/y.jpg'] })} />);
    await reveal();
    expect(observers).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    container.remove();
    await render(<LandmarkThumb landmark={lm()} myPhoto="https://x/mine.jpg" />);
    await reveal();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the placeholder on failure, and on a no-match answer', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({ error: 'x' }) });
    await render(<LandmarkThumb landmark={lm()} />);
    await reveal();
    expect(container.querySelector('.landmark-thumb-fallback')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();

    container.remove();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ url: null, attributions: [] }) });
    await render(<LandmarkThumb landmark={lm({ id: 'b', name: 'Other', lat: 41 })} />);
    await reveal();
    expect(container.querySelector('.landmark-thumb-fallback')).toBeTruthy();
  });

  it('a photo already fetched shows on the first render', async () => {
    await loadPlacePhoto(lm());
    fetchMock.mockClear();
    container = document.createElement('div');
    createRoot(container).render(<LandmarkThumb landmark={lm()} />);
    await act(async () => {});
    expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says "No photo yet" (never an icon) on a large tile once the lookup finds nothing, not before and not on tiny ones', async () => {
    const answers = [];
    fetchMock.mockImplementation(() => new Promise((r) => answers.push(r)));
    await render(
      <>
        <LandmarkThumb landmark={lm({ id: 'big', name: 'Big', lat: 42 })} size={140} />
        <LandmarkThumb landmark={lm({ id: 'tiny', name: 'Tiny', lat: 43 })} size={44} />
      </>
    );
    expect(container.textContent).not.toContain('No photo yet');
    await act(async () => answers.forEach((r) => r({ ok: true, status: 200, json: async () => ({ url: null, attributions: [] }) })));
    await reveal();
    expect(container.querySelectorAll('.no-image-label')).toHaveLength(1);
    expect(container.textContent).toContain('No photo yet');
  });

  describe('while lookups are paused (401/429/503)', () => {
    const NONE = { ok: true, status: 200, json: async () => ({ url: null, attributions: [] }) };
    let seen;
    const watch = () => {
      const mo = new MutationObserver(() => {
        if (container.textContent.includes('No photo yet')) seen = true;
      });
      mo.observe(container, { childList: true, subtree: true, characterData: true });
      return mo;
    };
    const pastPause = async () => {
      await act(async () => vi.advanceTimersByTime(62_000));
      for (let i = 0; i < 5; i++) await act(async () => {});
    };

    beforeEach(() => {
      seen = false;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    });
    afterEach(() => vi.useRealTimers());

    it.each([429, 503])('keeps the shimmer through a %i pause and shows the photo the retry finds', async (status) => {
      fetchMock.mockResolvedValueOnce({ ok: false, status, json: async () => ({ error: 'x' }) });
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      const mo = watch();
      await reveal();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(container.querySelector('.is-pending')).toBeTruthy();
      expect(container.textContent).not.toContain('No photo yet');
      await pastPause();
      mo.disconnect();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
      expect(seen).toBe(false);
    });

    it('says "No photo yet" only once the retry after the pause finds nothing', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'slow' }) });
      fetchMock.mockResolvedValueOnce(NONE);
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      const mo = watch();
      await reveal();
      expect(container.querySelector('.is-pending')).toBeTruthy();
      await pastPause();
      mo.disconnect();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(container.querySelector('.is-none')).toBeTruthy();
      expect(container.textContent).toContain('No photo yet');
    });

    // Google can stay paused (sign-in failing). 2026-12-15: a pause is
    // never "No photo yet" (that means a definite none only); the tile keeps
    // loading and asks again as each pause ends, at most a couple of times
    // per pause, and shows the photo once the server answers.
    it('keeps loading through pause after pause, never "No photo yet", asks once or twice a pause, and shows the photo once it can', async () => {
      const SLOW = { ok: false, status: 401, json: async () => ({ error: 'slow' }) };
      fetchMock.mockResolvedValue(SLOW);
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      const mo = watch();
      await reveal();
      await act(async () => vi.advanceTimersByTime(30_000));
      expect(container.querySelector('.is-pending')).toBeTruthy();
      for (let i = 0; i < 6; i++) await pastPause();
      // Six pauses: bounded asks, never a storm.
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(13);
      expect(container.querySelector('.is-pending')).toBeTruthy();
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => PHOTO });
      await pastPause();
      await pastPause();
      mo.disconnect();
      expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
      expect(seen).toBe(false);
    });

    it('a real cap pause keeps the tile loading, never "No photo yet", and the photo shows once it ends', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'cap', code: 'daily-limit', reason: 'global' }) });
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      const mo = watch();
      await reveal();
      expect(placePhotoRetryInMs()).toBe(10 * 60_000);
      for (let i = 0; i < 10; i++) await pastPause();
      mo.disconnect();
      expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
      expect(seen).toBe(false);
    });

    it('offline keeps the tile loading, never "No photo yet", and loads once back online', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      try {
        await render(<LandmarkThumb landmark={lm()} size={140} />);
        const mo = watch();
        await reveal();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(container.querySelector('.is-pending')).toBeTruthy();
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
        await pastPause();
        mo.disconnect();
        expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
        expect(seen).toBe(false);
      } finally {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      }
    });

    // The server's real daily cap (429 "daily-limit", reason 'user' or
    // 'global') pauses lookups for minutes (2026-12-15; until the next hour
    // before). A leftover street photo
    // (fallbackImage) is never shown meanwhile (owner, 2026-12-11).
    // The clock is pinned (local time, so any TZ works): "the next hour"
    // depends on the time of day, and an unpinned run in the last few
    // minutes of an hour saw the pause end mid-test (2026-12-09).
    const street = 'https://example.com/street.jpg';
    const dailyLimited = async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: 'Daily limit', code: 'daily-limit', reason: 'user' }) });
      await render(
        <>
          <LandmarkThumb landmark={lm({ fallbackImage: street })} size={140} />
          <LandmarkThumb landmark={lm({ id: 'b', name: 'Other', lat: 41, fallbackImage: street })} size={140} />
        </>
      );
      await act(async () => {});
      await act(async () => container.querySelectorAll('img').forEach((i) => i.dispatchEvent(new Event('load'))));
    };

    it('after a real daily cap 429, stops asking for minutes and never shows the street photo', async () => {
      vi.setSystemTime(new Date(2026, 0, 1, 10, 10));
      await dailyLimited();
      const asked = fetchMock.mock.calls.length;
      expect(asked).toBeGreaterThan(0);
      expect(placePhotoRetryInMs()).toBe(10 * 60_000);
      await act(async () => vi.advanceTimersByTime(5 * 60_000));
      expect(fetchMock).toHaveBeenCalledTimes(asked);
      expect(container.querySelectorAll('img')).toHaveLength(0);
      expect(container.querySelectorAll('.photo-tile')).toHaveLength(2);
    });

    // The pause is the same ten minutes at any time of the hour (a cap hit
    // at 10:58 lifts at 11:08), and lookups start again once it has.
    it('a real daily cap 429 pauses for ten minutes, then lookups start again', async () => {
      vi.setSystemTime(new Date(2026, 0, 1, 10, 58));
      await dailyLimited();
      const asked = fetchMock.mock.calls.length;
      expect(asked).toBeGreaterThan(0);
      expect(placePhotoRetryInMs()).toBe(10 * 60_000);
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => PHOTO });
      // Still paused just before it ends.
      await act(async () => vi.advanceTimersByTime(10 * 60_000 - 1000));
      expect(fetchMock).toHaveBeenCalledTimes(asked);
      expect(placePhotoRetryInMs()).toBe(1000);
      // Once it has, lookups resume.
      await act(async () => vi.advanceTimersByTime(60_000));
      for (let i = 0; i < 5; i++) await act(async () => {});
      expect(placePhotoRetryInMs()).toBe(0);
      expect(fetchMock.mock.calls.length).toBeGreaterThan(asked);
    });

    it('still says "No photo yet" at once on a plain no-match with no pause', async () => {
      fetchMock.mockResolvedValue(NONE);
      await render(<LandmarkThumb landmark={lm()} size={96} />);
      await reveal();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('No photo yet');
    });
  });

  // 2026-12-15: a transient failure (the server's quota check busy) is
  // never shown as "No photo yet"; the tile keeps loading and asks again.
  describe('a transient failure keeps the tile loading', () => {
    const BUSY = { ok: false, status: 429, json: async () => ({ code: 'daily-limit', reason: 'unavailable', error: "Photo isn't available right now." }) };
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
    afterEach(() => vi.useRealTimers());
    const wait = async (ms) => {
      for (let t = 0; t < ms; t += 1000) await act(async () => vi.advanceTimersByTime(1000));
      for (let i = 0; i < 5; i++) await act(async () => {});
    };

    it('never says "No photo yet" while it retries, and shows the photo a retry finds', async () => {
      fetchMock.mockResolvedValue(BUSY);
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      let seen = false;
      const mo = new MutationObserver(() => {
        if (container.textContent.includes('No photo yet')) seen = true;
      });
      mo.observe(container, { childList: true, subtree: true, characterData: true });
      await reveal();
      // Every backoff step used, and the place answered "not yet".
      await wait(20_000);
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(5);
      expect(container.querySelector('.is-pending')).toBeTruthy();
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => PHOTO });
      await wait(40_000);
      mo.disconnect();
      expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
      expect(seen).toBe(false);
    });
  });

  // 2026-12-15: a cached Google URL that no longer loads is asked for once
  // more before the tile gives up on it.
  it('a Google photo that fails to load is fetched once more, and its new URL shows', async () => {
    const NEW = { ...PHOTO, url: 'https://lh3.googleusercontent.com/new' };
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => PHOTO });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => NEW });
    await render(<LandmarkThumb landmark={lm()} size={140} />);
    await reveal();
    expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('img').getAttribute('src')).toBe(NEW.url);
    // Only once: a second failure is final.
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.querySelector('img')).toBeNull();
  });

  it('falls back to the placeholder when the photo URL fails to load', async () => {
    await render(<LandmarkThumb landmark={lm()} />);
    await reveal();
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.landmark-thumb-fallback')).toBeTruthy();
  });

  it('a reused tile for another landmark does not start as "No photo yet" after a broken photo', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<LandmarkThumb landmark={lm()} size={140} />));
    await reveal();
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    expect(container.textContent).toContain('No photo yet');
    await act(async () => root.render(<LandmarkThumb landmark={lm({ id: 'b', name: 'Other', lat: 41 })} size={140} />));
    expect(container.textContent).not.toContain('No photo yet');
    await reveal();
    expect(container.querySelector('img').getAttribute('src')).toBe(PHOTO.url);
  });

  it('dedupes: many tiles of the same landmark make one request', async () => {
    await render(
      <div>
        <LandmarkThumb landmark={lm()} />
        <LandmarkThumb landmark={lm()} />
        <LandmarkThumb landmark={lm()} />
      </div>
    );
    await reveal();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('img')).toHaveLength(3);
  });

  it('skips landmarks without coordinates', async () => {
    await render(<LandmarkThumb landmark={lm({ lat: undefined })} />);
    await reveal();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('loadPlacePhoto', () => {
  it('limits concurrency to 8 requests in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    const resolvers = [];
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          resolvers.push(() => {
            inFlight -= 1;
            resolve({ ok: true, status: 200, json: async () => PHOTO });
          });
        })
    );
    const all = Array.from({ length: 12 }, (_, i) => loadPlacePhoto(lm({ name: `P${i}` })));
    for (let i = 0; i < 40; i++) await Promise.resolve();
    expect(inFlight).toBe(8);
    for (let i = 0; i < 40; i++) {
      await Promise.resolve();
      while (resolvers.length) resolvers.shift()();
    }
    await Promise.all(all);
    expect(fetchMock).toHaveBeenCalledTimes(12);
    expect(peak).toBe(8);
  });

  // A pause holds the queue instead of answering "no photo": once it ends,
  // the lookups waiting run, and their photos show. (A 401; a 429 with no
  // real cap only retries its own request since 2026-12-15.)
  it('pauses all requests after a 401, then runs the waiting ones when it ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'slow' }) });
      const r1 = loadPlacePhoto(lm({ name: 'R1' }));
      for (let i = 0; i < 10; i++) await Promise.resolve();
      const r2 = loadPlacePhoto(lm({ name: 'R2' }));
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(61_000);
      expect(await r1).toEqual(PHOTO);
      expect(await r2).toEqual(PHOTO);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
