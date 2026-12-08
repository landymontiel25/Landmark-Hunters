// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));

import LandmarkThumb from '../components/LandmarkThumb';
import { loadPlacePhoto, resetPlacePhotoCache } from './placePhoto';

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
  it('does not fetch until the tile is visible, then shows the photo with credit', async () => {
    await render(<LandmarkThumb landmark={lm()} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector('.landmark-thumb-fallback')).toBeTruthy();
    await reveal();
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

  it('says "No photo yet" (never an icon) on a large tile once the lookup finds nothing, not before and not on tiny ones', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ url: null, attributions: [] }) });
    await render(
      <>
        <LandmarkThumb landmark={lm({ id: 'big', name: 'Big', lat: 42 })} size={140} />
        <LandmarkThumb landmark={lm({ id: 'tiny', name: 'Tiny', lat: 43 })} size={44} />
      </>
    );
    expect(container.textContent).not.toContain('No photo yet');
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

    // Google can stay paused (daily cap, no API key, App Check failing): one
    // retry, then the tile stops shimmering and says so.
    it('gives up after one retry when the lookup is still paused, and says "No photo yet"', async () => {
      const SLOW = { ok: false, status: 429, json: async () => ({ error: 'slow' }) };
      fetchMock.mockResolvedValueOnce(SLOW).mockResolvedValueOnce(SLOW);
      await render(<LandmarkThumb landmark={lm()} size={140} />);
      await reveal();
      // Still shimmering partway through the first pause.
      await act(async () => vi.advanceTimersByTime(30_000));
      expect(container.querySelector('.is-pending')).toBeTruthy();
      expect(container.textContent).not.toContain('No photo yet');
      await pastPause();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(container.querySelector('.is-none')).toBeTruthy();
      expect(container.textContent).toContain('No photo yet');
      // No more retries after that.
      await pastPause();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('shows the street fallback once the retry is still paused', async () => {
      const SLOW = { ok: false, status: 503, json: async () => ({ error: 'off' }) };
      fetchMock.mockResolvedValue(SLOW);
      const street = 'https://example.com/street.jpg';
      await render(<LandmarkThumb landmark={lm({ fallbackImage: street })} size={140} />);
      await reveal();
      expect(container.querySelector('img')).toBeNull();
      await pastPause();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(container.querySelector('img').getAttribute('src')).toBe(street);
    });

    it('still says "No photo yet" at once on a plain no-match with no pause', async () => {
      fetchMock.mockResolvedValue(NONE);
      await render(<LandmarkThumb landmark={lm()} size={96} />);
      await reveal();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('No photo yet');
    });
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
    expect(container.querySelector('.is-pending')).toBeTruthy();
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
  it('limits concurrency to 6 requests in flight', async () => {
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
    const all = Array.from({ length: 8 }, (_, i) => loadPlacePhoto(lm({ name: `P${i}` })));
    for (let i = 0; i < 40; i++) {
      await Promise.resolve();
      while (resolvers.length) resolvers.shift()();
    }
    await Promise.all(all);
    expect(fetchMock).toHaveBeenCalledTimes(8);
    expect(peak).toBeLessThanOrEqual(6);
  });

  it('pauses all requests after a rate-limit response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: 'slow' }) });
    expect(await loadPlacePhoto(lm({ name: 'R1' }))).toBeNull();
    expect(await loadPlacePhoto(lm({ name: 'R2' }))).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
