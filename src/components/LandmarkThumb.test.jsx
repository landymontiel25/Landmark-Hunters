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

  // Owner, 2026-12-11: every photo must show the place itself. A street or
  // neighborhood photo (the old `fallbackImage`) is never shown, even if a
  // landmark still carries one: shimmer while Google is asked, Google's photo,
  // else "No photo yet".
  describe('never a street photo (fallbackImage)', () => {
    const render = async (landmark) => {
      const container = document.createElement('div');
      await act(async () => createRoot(container).render(<LandmarkThumb landmark={landmark} width={228} height={110} />));
      return container;
    };
    const base = { id: 'f', name: 'F', lat: 25.7, lng: -80.2, categories: [], images: [], fallbackImage: STREET };

    it('shimmers while Google is asked, never showing the street photo', async () => {
      const container = await render(base);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('.photo-tile').classList.contains('is-pending')).toBe(true);
      expect(container.textContent).not.toContain('Nearby');
    });

    it('says "No photo yet" once Google has none', async () => {
      googleMissing = true;
      const container = await render(base);
      googleMissing = false;
      expect(container.querySelector('img')).toBeNull();
      expect(container.textContent).toContain('No photo yet');
    });

    // 2026-12-16: the planner's pick cards size the photo width="100%"; a
    // definite none there said nothing and looked like a blank tile.
    it('a full-width tile (width="100%") says "No photo yet" on a definite none, and shimmers while pending', async () => {
      const at = async (landmark) => {
        const container = document.createElement('div');
        await act(async () => createRoot(container).render(<LandmarkThumb landmark={landmark} width="100%" height={90} />));
        return container;
      };
      const pending = await at(base);
      expect(pending.querySelector('.photo-tile').classList.contains('is-pending')).toBe(true);
      expect(pending.textContent).not.toContain('No photo yet');
      googleMissing = true;
      const none = await at(base);
      googleMissing = false;
      const tile = none.querySelector('.photo-tile');
      expect(tile.classList.contains('is-none')).toBe(true);
      expect(tile.classList.contains('is-pending')).toBe(false);
      expect(none.textContent).toContain('No photo yet');
    });

    it('a small tile stays a plain tile on a definite none (no room for the label)', async () => {
      googleMissing = true;
      const container = document.createElement('div');
      await act(async () => createRoot(container).render(<LandmarkThumb landmark={base} size={56} />));
      googleMissing = false;
      expect(container.querySelector('.photo-tile').classList.contains('is-none')).toBe(true);
      expect(container.textContent).not.toContain('No photo yet');
    });

    it("shows Google's photo of the place", async () => {
      googlePhoto = { url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Sam' }] };
      const container = await render(base);
      googlePhoto = null;
      expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(['https://lh3.googleusercontent.com/p']);
      expect(container.querySelector('img').getAttribute('alt')).toBe('F');
    });

    it('a stored photo that fails asks Google, never the street photo', async () => {
      const container = await render({ ...base, images: ['dead.jpg'] });
      await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
      expect(container.querySelector('img')).toBeNull();
      expect(photoCalls.filter((c) => c.id === 'f').at(-1).opts.enabled).toBe(true);
    });

    it('with no lookup possible (no coordinates) says "No photo yet"', async () => {
      const container = await render({ ...base, lat: undefined, lng: undefined });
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

    // 2026-12-15: "No photo yet" only for a definite none; an answer with a
    // retry still due (a failure, a pause) keeps the loading state.
    it('keeps shimmering while a retry is still due, never "No photo yet"', async () => {
      googleAnswered = true;
      const container = await render({ id: 'g', name: 'G', categories: [], images: [], lat: 25.7, lng: -80.2 });
      googleAnswered = false;
      const tile = container.querySelector('.photo-tile');
      expect(tile.classList.contains('is-pending')).toBe(true);
      expect(container.textContent).not.toContain('No photo yet');
    });
  });
});
