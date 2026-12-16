// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

const loadPlacePhoto = vi.fn(async () => ({ url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Jane' }] }));
vi.mock('../lib/placePhoto', () => ({
  placePhotoKey: (l) => (l?.name ? `${l.name}|${l.lat}|${l.lng}` : null),
  peekPlacePhoto: () => undefined,
  loadPlacePhoto: (...a) => loadPlacePhoto(...a),
  placePhotoRetryInMs: () => 0,
  placePhotoFailed: () => false,
  promotePlacePhoto: () => {},
  releasePlacePhoto: () => {},
  forgetPlacePhoto: () => {},
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import LandmarkPostcard, { CommonsCredit } from './LandmarkPostcard';

let container;
afterEach(() => document.body.removeChild(container));

describe('LandmarkPostcard as a view-transition hero', () => {
  it('tells the waiting transition once it is in the DOM with the name', async () => {
    const vt = await import('../lib/viewTransition');
    const done = vi.fn();
    vt.waitForHero(vt.HERO_NAME).then(done);
    container = document.createElement('div');
    document.body.appendChild(container);
    const lm = { id: 'h', name: 'H', categories: [], images: ['a.jpg'] };
    await act(async () => createRoot(container).render(<LandmarkPostcard landmark={lm} size="lg" heroName={vt.HERO_NAME} />));
    expect(done).toHaveBeenCalledTimes(1);
    vt.resetViewTransitionState();
  });
});

describe('LandmarkPostcard', () => {
  it('keeps the active dot in range when the last photo fails to load', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const lm = { id: 'x', name: 'X', categories: [], images: ['a.jpg', 'b.jpg', 'c.jpg'] };
    await act(async () => createRoot(container).render(<LandmarkPostcard landmark={lm} swipeable />));
    const scroll = container.querySelector('.postcard-gallery-scroll');
    Object.defineProperty(scroll, 'clientWidth', { value: 100, configurable: true });
    scroll.scrollLeft = 200;
    await act(async () => scroll.dispatchEvent(new Event('scroll', { bubbles: true })));
    expect(container.querySelectorAll('.postcard-gallery-dot')[2].className).toContain('active');
    await act(async () => container.querySelectorAll('img')[2].dispatchEvent(new Event('error')));
    const dots = container.querySelectorAll('.postcard-gallery-dot');
    expect(dots).toHaveLength(2);
    expect([...dots].filter((d) => d.className.includes('active'))).toHaveLength(1);
  });

  it('falls back to a Google photo when its only stored photo fails to load', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const lm = { id: 'x', name: 'X', lat: 1, lng: 2, categories: [], images: ['dead.jpg'] };
    await act(async () => createRoot(container).render(<LandmarkPostcard landmark={lm} />));
    expect(container.querySelector('img').getAttribute('src')).toBe('dead.jpg');
    expect(loadPlacePhoto).not.toHaveBeenCalled();
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    await act(async () => {});
    expect(loadPlacePhoto).toHaveBeenCalled();
    expect(container.querySelector('img').getAttribute('src')).toBe('https://lh3.googleusercontent.com/p');
  });

  it('shows the author and license credit for a Commons photo, linked to its page and terms', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const credit = { author: 'Jane Doe', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg' };
    await act(async () => createRoot(container).render(<CommonsCredit credit={credit} />));
    const links = [...container.querySelectorAll('a')];
    expect(container.textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([credit.pageUrl, credit.licenseUrl]);
  });

  // Owner, 2026-12-11: every photo must show the place itself. A street or
  // neighborhood photo (the old `fallbackImage`) is never shown, even if a
  // landmark still carries one.
  describe('never a street photo (fallbackImage)', () => {
    const STREET = 'https://commons.wikimedia.org/wiki/Special:FilePath/Street.jpg?width=1200';
    const credit = { author: 'Jane Doe', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', pageUrl: 'https://commons.wikimedia.org/wiki/File:Street.jpg' };
    const lm = { id: 'f', name: 'F', lat: 3, lng: 4, categories: [], images: [], fallbackImage: STREET, imageCredits: { [STREET]: credit } };
    const render = async (landmark) => {
      container = document.createElement('div');
      document.body.appendChild(container);
      await act(async () => createRoot(container).render(<LandmarkPostcard landmark={landmark} size="lg" />));
      await act(async () => {});
    };

    it('shimmers while the Google lookup is pending, never showing the street photo', async () => {
      loadPlacePhoto.mockReturnValueOnce(new Promise(() => {}));
      await render({ ...lm, name: 'P' });
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('.photo-tile').classList.contains('is-pending')).toBe(true);
      expect(container.textContent).not.toContain('Jane Doe');
    });

    it('says "No photo yet" once Google has none', async () => {
      loadPlacePhoto.mockResolvedValueOnce(null);
      await render({ ...lm, name: 'N' });
      expect(container.querySelector('img')).toBeNull();
      expect(container.textContent).toContain('No photo yet');
      expect(container.textContent).not.toContain('Nearby');
    });

    it("shows Google's photo of the place, credited to Google", async () => {
      await render({ ...lm, name: 'G' });
      expect(container.querySelector('img').getAttribute('src')).toBe('https://lh3.googleusercontent.com/p');
      expect(container.querySelector('img').getAttribute('alt')).toBe('G');
      expect(container.querySelector('.place-photo-credit').textContent).not.toContain('Jane Doe');
    });

    it("the landmark page's photo (lg) loads at once, at high priority", async () => {
      await render({ ...lm, name: 'Eager', images: ['a.jpg'] });
      expect(container.querySelector('img').getAttribute('loading')).toBe('eager');
      expect(container.querySelector('img').getAttribute('fetchpriority')).toBe('high');
    });

    it('a stored image shows on its own', async () => {
      await render({ ...lm, name: 'S', images: ['a.jpg'] });
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(['a.jpg']);
    });
  });

  // 2026-12-08: Wikimedia throttles hotlinked originals (429); the same file
  // through Special:FilePath loads.
  describe('Wikimedia retry through Special:FilePath', () => {
    const FP = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
    const ORIGINAL = 'https://upload.wikimedia.org/wikipedia/commons/9/9a/Ruth_Bryan_Owen_Waterway_Park.jpg';
    const THUMB = 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/Fewell%20Park.jpg/1280px-Fewell%20Park.jpg';
    const credit = { author: 'Jane Doe', license: 'CC BY 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg' };
    const render = async (lm, props = {}) => {
      container = document.createElement('div');
      document.body.appendChild(container);
      await act(async () => createRoot(container).render(<LandmarkPostcard landmark={lm} size="lg" {...props} />));
    };

    it('loads an original through FilePath, credited and opened by its stored URL', async () => {
      const open = vi.fn();
      await render({ id: 'o', name: 'O', lat: 1, lng: 2, categories: [], images: [ORIGINAL], imageCredits: { [ORIGINAL]: credit } }, { onImageClick: open });
      expect(container.querySelector('img').getAttribute('src')).toBe(`${FP}Ruth_Bryan_Owen_Waterway_Park.jpg?width=1200`);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Jane Doe, CC BY 4.0');
      await act(async () => container.querySelector('img').click());
      expect(open).toHaveBeenCalledWith(ORIGINAL, container.querySelector('img'));
    });

    it('retries a failing thumb once via FilePath (name decoded), then moves on', async () => {
      await render({ id: 't', name: 'T', lat: 1, lng: 2, categories: [], images: [THUMB, 'b.jpg'], imageCredits: { [THUMB]: credit } });
      expect(container.querySelector('img').getAttribute('src')).toBe(THUMB);
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(container.querySelector('img').getAttribute('src')).toBe(`${FP}Fewell_Park.jpg?width=1200`);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Jane Doe, CC BY 4.0');
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(container.querySelector('img').getAttribute('src')).toBe('b.jpg');
    });

    it('a gallery retries its photos the same way', async () => {
      await render({ id: 'g', name: 'G', lat: 1, lng: 2, categories: [], images: [THUMB, 'b.jpg'] }, { swipeable: true });
      await act(async () => container.querySelectorAll('img')[0].dispatchEvent(new Event('error')));
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual([`${FP}Fewell_Park.jpg?width=1200`, 'b.jpg']);
    });
  });
});

