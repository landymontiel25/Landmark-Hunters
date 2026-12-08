// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const photoCalls = [];
let googlePhoto = null;
vi.mock('../lib/usePlacePhoto', () => ({
  usePlacePhoto: (landmark, opts) => {
    photoCalls.push({ id: landmark.id, opts });
    return { photo: opts?.enabled ? googlePhoto : null };
  },
}));

const { COMMONS, CREDIT } = vi.hoisted(() => ({
  COMMONS: 'https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg?width=1200',
  CREDIT: {
    author: 'Jane Doe',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
  },
}));
vi.mock('../data/imageCredits', () => ({ IMAGE_CREDITS: { [COMMONS]: CREDIT } }));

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
});
