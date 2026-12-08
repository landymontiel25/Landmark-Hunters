// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const photoCalls = [];
let googlePhoto = null;
let googleMissing = false;
let googleAnswered = false;
vi.mock('../lib/usePlacePhoto', () => ({
  usePlacePhoto: (landmark, opts) => {
    photoCalls.push({ id: landmark.id, opts });
    return {
      photo: opts?.enabled ? googlePhoto : null,
      missing: !!opts?.enabled && !googlePhoto && googleMissing,
      answered: !!opts?.enabled && googleAnswered,
      ref: () => {},
    };
  },
}));

const { COMMONS, STREET, CREDIT, ORIGINAL, THUMB } = vi.hoisted(() => ({
  COMMONS: 'https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg?width=1200',
  ORIGINAL: 'https://upload.wikimedia.org/wikipedia/commons/5/5e/Steele_Mini_Park%2C_Miami.jpg',
  THUMB: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7a/Paradise_Park.jpg/1280px-Paradise_Park.jpg',
  STREET: 'https://commons.wikimedia.org/wiki/Special:FilePath/Street.jpg?width=1200',
  CREDIT: {
    author: 'Jane Doe',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
  },
}));
vi.mock('../data/imageCredits', () => ({ IMAGE_CREDITS: { [COMMONS]: CREDIT, [STREET]: CREDIT, [ORIGINAL]: CREDIT, [THUMB]: CREDIT } }));

import LandmarkThumb from './LandmarkThumb';

describe('LandmarkThumb', () => {
  it('falls through to the next image when the first fails', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'x', name: 'X', categories: [], images: ['a.jpg', 'b.jpg'] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} />));
    const img = container.querySelector('img');
    expect(img.getAttribute('src')).toBe('a.jpg');
    await act(async () => img.dispatchEvent(new Event('error')));
    expect(container.querySelector('img')?.getAttribute('src')).toBe('b.jpg');
  });

  it('an imported place with no photo looks one up in a list, before it is opened (owner, 2026-11-08)', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'osm-w1', name: 'Imported', source: 'osm', categories: [], images: [] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} />));
    const call = photoCalls.filter((c) => c.id === 'osm-w1').at(-1);
    expect(call.opts.enabled).toBe(true);
    expect(call.opts.lookup).not.toBe(false);
  });

  it('credits a Commons photo with its author and license, linked to the file page and terms', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} width={228} height={110} />));
    const credit = container.querySelector('.place-photo-credit');
    expect(credit.textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    const links = [...credit.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([CREDIT.pageUrl, CREDIT.licenseUrl]);
    expect(links.map((a) => a.textContent)).toEqual(['Jane Doe', 'CC BY-SA 4.0']);
  });

  it('a tiny tile shows the Commons credit as a (c) badge, and tapping it does not open the row', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const rowClick = vi.fn();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () =>
      root.render(
        <button type="button" onClick={rowClick}>
          <LandmarkThumb landmark={landmark} size={52} />
        </button>
      )
    );
    const badge = container.querySelector('.place-photo-credit-compact');
    expect(badge.getAttribute('href')).toBe(CREDIT.pageUrl);
    expect(badge.getAttribute('aria-label')).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    await act(async () => badge.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(rowClick).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(CREDIT.pageUrl, '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });

  it('creditPlacement="badge-top": a wide tile shows the (c) badge top-right and no bottom strip, so overlaid text stays clear', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} width="100%" height={112} creditPlacement="badge-top" />));
    const badges = container.querySelectorAll('.place-photo-credit-compact');
    expect(badges).toHaveLength(1);
    expect(badges[0].classList.contains('landmark-thumb-credit-top')).toBe(true);
    expect(badges[0].getAttribute('href')).toBe(CREDIT.pageUrl);
    expect(badges[0].getAttribute('aria-label')).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    expect(badges[0].getAttribute('title')).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    expect(container.querySelector('.landmark-thumb-credit')).toBeNull();
    expect(container.querySelector('.landmark-thumb-credit-badge')).toBeNull();
  });

  it('a wide tile keeps the bottom strip by default', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} width="100%" height={112} />));
    expect(container.querySelector('.landmark-thumb-credit').textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    expect(container.querySelector('.landmark-thumb-credit-top')).toBeNull();
  });

  it('a photo with no credit entry shows no Commons credit', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'u', name: 'U', categories: [], images: ['https://example.com/u.jpg'] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} width={228} height={110} />));
    expect(container.querySelector('img').getAttribute('src')).toBe('https://example.com/u.jpg');
    expect(container.querySelector('.place-photo-credit')).toBeNull();
    expect(container.textContent).not.toContain('Photo:');
  });

  it('a first-screen tile (priority) loads its photo at once, at high priority; others load lazily', async () => {
    const landmark = { id: 'e', name: 'E', categories: [], images: ['e.jpg'] };
    const eager = document.createElement('div');
    await act(async () => createRoot(eager).render(<LandmarkThumb landmark={landmark} priority />));
    expect(eager.querySelector('img').getAttribute('loading')).toBe('eager');
    expect(eager.querySelector('img').getAttribute('fetchpriority')).toBe('high');
    const lazy = document.createElement('div');
    await act(async () => createRoot(lazy).render(<LandmarkThumb landmark={landmark} />));
    expect(lazy.querySelector('img').getAttribute('loading')).toBe('lazy');
    expect(lazy.querySelector('img').getAttribute('fetchpriority')).toBeNull();
  });

  it('a Google photo still shows its Google Maps credit', async () => {
    googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam', uri: 'https://maps.google.com/maps/contrib/1' }] };
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'g', name: 'G', categories: [], images: [] };
    await act(async () => root.render(<LandmarkThumb landmark={landmark} width={228} height={110} />));
    googlePhoto = null;
    expect(container.querySelector('img').getAttribute('src')).toBe('https://lh3.googleusercontent.com/p');
    expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Sam via Google Maps');
  });

  describe('street fallback photo', () => {
    const render = async (landmark) => {
      const container = document.createElement('div');
      await act(async () => createRoot(container).render(<LandmarkThumb landmark={landmark} width={228} height={110} />));
      return container;
    };
    const base = { id: 'f', name: 'F', lat: 25.7, lng: -80.2, categories: [], images: [], fallbackImage: STREET };

    it('shows the fallback with its credit once Google has settled on nothing', async () => {
      googleMissing = true;
      const container = await render(base);
      googleMissing = false;
      expect(container.querySelector('img').getAttribute('src')).toBe(STREET);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Nearby view · Photo: Jane Doe, CC BY-SA 4.0');
      expect(container.textContent).not.toContain('No photo yet');
    });

    // Honest about what it is: a street near the place, not the place.
    it('says the fallback is a nearby view: in its alt text, and in its credit line', async () => {
      googleMissing = true;
      const container = await render(base);
      googleMissing = false;
      expect(container.querySelector('img').getAttribute('alt')).toBe('Street near F');
      expect(container.querySelector('.landmark-thumb-credit').textContent).toMatch(/^Nearby view · /);
      expect(container.querySelector('.photo-nearby-pill')).toBeNull();
    });

    it('a mid-size tile (credit only a badge) wears a small "Nearby" pill; a tiny one only the alt text', async () => {
      googleMissing = true;
      const at = async (size) => {
        const container = document.createElement('div');
        await act(async () => createRoot(container).render(<LandmarkThumb landmark={base} size={size} />));
        return container;
      };
      const mid = await at(120);
      const tiny = await at(52);
      googleMissing = false;
      expect(mid.querySelector('.photo-nearby-pill').textContent).toBe('Nearby');
      expect(mid.querySelector('.place-photo-credit-compact')).not.toBeNull();
      expect(tiny.querySelector('img').getAttribute('alt')).toBe('Street near F');
      expect(tiny.textContent).not.toContain('Nearby');
    });

    it('a fallback with no credit entry still wears the "Nearby" pill', async () => {
      const container = await render({ ...base, lat: undefined, lng: undefined, fallbackImage: 'https://example.com/street.jpg' });
      expect(container.querySelector('img').getAttribute('alt')).toBe('Street near F');
      expect(container.querySelector('.photo-nearby-pill').textContent).toBe('Nearby');
    });

    it('stored and Google photos are not called nearby', async () => {
      const stored = await render({ ...base, images: [COMMONS] });
      expect(stored.querySelector('img').getAttribute('alt')).toBe('F');
      expect(stored.textContent).not.toContain('Nearby');
      googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam' }] };
      const google = await render(base);
      googlePhoto = null;
      expect(google.querySelector('img').getAttribute('alt')).toBe('F');
      expect(google.textContent).not.toContain('Nearby');
    });

    // Never blank (2026-12-08): the street photo shows at once, while Google
    // is still being asked, not a shimmer.
    it('shows the fallback at once while the Google lookup is pending, never "No photo yet"', async () => {
      const container = await render(base);
      expect(container.querySelector('img').getAttribute('src')).toBe(STREET);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Nearby view · Photo: Jane Doe, CC BY-SA 4.0');
      expect(container.querySelector('.photo-tile')).toBeNull();
      expect(container.textContent).not.toContain('No photo yet');
    });

    it('a Google photo that arrives later loads hidden over the fallback, then fades in and takes over', async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      await act(async () => root.render(<LandmarkThumb landmark={base} width={228} height={110} />));
      await act(async () => container.querySelector('img').dispatchEvent(new Event('load')));
      googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam' }] };
      await act(async () => root.render(<LandmarkThumb landmark={{ ...base }} width={228} height={110} />));
      // The street photo stays on screen, credited, while Google's loads.
      const [shown, incoming] = container.querySelectorAll('img');
      expect(shown.getAttribute('src')).toBe(STREET);
      expect(container.querySelector('.place-photo-credit').textContent).toMatch(/^Nearby view · /);
      expect(incoming.getAttribute('src')).toBe('https://lh3.googleusercontent.com/p');
      expect(incoming.classList.contains('photo-incoming')).toBe(true);
      expect(incoming.classList.contains('is-in')).toBe(false);
      expect(incoming.getAttribute('aria-hidden')).toBe('true');
      // Loaded: it fades in over the street photo, then replaces it.
      await act(async () => incoming.dispatchEvent(new Event('load')));
      expect(container.querySelector('.photo-incoming').classList.contains('is-in')).toBe(true);
      expect(container.querySelector('img').getAttribute('src')).toBe(STREET);
      await act(async () => new Promise((r) => setTimeout(r, 260)));
      googlePhoto = null;
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(['https://lh3.googleusercontent.com/p']);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Sam via Google Maps');
      expect(container.textContent).not.toContain('Nearby');
    });

    it('a Google photo that arrives before the fallback has loaded simply replaces it', async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      await act(async () => root.render(<LandmarkThumb landmark={base} width={228} height={110} />));
      googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam' }] };
      await act(async () => root.render(<LandmarkThumb landmark={{ ...base }} width={228} height={110} />));
      googlePhoto = null;
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(['https://lh3.googleusercontent.com/p']);
    });

    it('a stored photo that fails shows the fallback at once while Google is asked', async () => {
      const container = await render({ ...base, images: ['dead.jpg'] });
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(container.querySelector('img').getAttribute('src')).toBe(STREET);
      expect(photoCalls.filter((c) => c.id === 'f').at(-1).opts.enabled).toBe(true);
    });

    it('shows the fallback when no lookup can run (no coordinates)', async () => {
      const container = await render({ ...base, lat: undefined, lng: undefined });
      expect(container.querySelector('img').getAttribute('src')).toBe(STREET);
    });

    it('a stored image wins over the fallback', async () => {
      googleMissing = true;
      const container = await render({ ...base, images: [COMMONS] });
      googleMissing = false;
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual([COMMONS]);
    });

    it('a Google photo wins over the fallback', async () => {
      googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam' }] };
      const container = await render(base);
      googlePhoto = null;
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(['https://lh3.googleusercontent.com/p']);
    });

    it('a fallback that fails to load drops to "No photo yet"', async () => {
      googleMissing = true;
      const container = await render(base);
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      googleMissing = false;
      expect(container.querySelector('img')).toBeNull();
      expect(container.textContent).toContain('No photo yet');
    });

    it('a fallback that fails with no lookup possible also says "No photo yet"', async () => {
      const container = await render({ ...base, lat: undefined, lng: undefined });
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(container.querySelector('img')).toBeNull();
      expect(container.textContent).toContain('No photo yet');
    });
  });

  // 2026-12-08: Wikimedia throttles hotlinked originals (429); the same file
  // through Special:FilePath loads.
  describe('Wikimedia retry through Special:FilePath', () => {
    const FP = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
    const render = async (landmark, props = {}) => {
      const container = document.createElement('div');
      await act(async () => createRoot(container).render(<LandmarkThumb landmark={landmark} width={228} height={110} {...props} />));
      return container;
    };
    const src = (c) => c.querySelector('img')?.getAttribute('src');

    it('loads an original through FilePath up front, still credited by its stored URL', async () => {
      const container = await render({ id: 'o', name: 'Steele Mini Park', categories: [], images: [ORIGINAL] });
      expect(src(container)).toBe(`${FP}Steele_Mini_Park%2C_Miami.jpg?width=1200`);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    });

    it('retries a failing thumb once via FilePath before the next photo, keeping its credit', async () => {
      const container = await render({ id: 't', name: 'Paradise Park', categories: [], images: [THUMB, 'b.jpg'] });
      expect(src(container)).toBe(THUMB);
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(src(container)).toBe(`${FP}Paradise_Park.jpg?width=1200`);
      expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(src(container)).toBe('b.jpg');
    });

    it('retries a stalled thumb via FilePath, restarting the stall timer', async () => {
      vi.useFakeTimers();
      try {
        const container = await render({ id: 's', name: 'Paradise Park', categories: [], images: [THUMB, 'b.jpg'] });
        await act(async () => vi.advanceTimersByTime(12000));
        expect(src(container)).toBe(`${FP}Paradise_Park.jpg?width=1200`);
        await act(async () => vi.advanceTimersByTime(11000));
        expect(src(container)).toBe(`${FP}Paradise_Park.jpg?width=1200`);
        await act(async () => vi.advanceTimersByTime(1000));
        expect(src(container)).toBe('b.jpg');
      } finally {
        vi.useRealTimers();
      }
    });

    it('retries the street fallback the same way', async () => {
      const container = await render({ id: 'f', name: 'F', categories: [], images: [], lat: 25.7, lng: -80.2, fallbackImage: THUMB });
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(src(container)).toBe(`${FP}Paradise_Park.jpg?width=1200`);
      expect(container.querySelector('img').getAttribute('alt')).toBe('Street near F');
    });

    it('stops shimmering once Google has answered with none, a retry still due', async () => {
      googleAnswered = true;
      const container = await render({ id: 'g', name: 'G', categories: [], images: [], lat: 25.7, lng: -80.2 });
      googleAnswered = false;
      const tile = container.querySelector('.photo-tile');
      expect(tile.classList.contains('is-none')).toBe(true);
      expect(container.textContent).toContain('No photo yet');
    });
  });
});
