// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Tasks A13/A14 (audit 2026-12-31): a Park City run, lift or lodge shows a
// photo of itself, credited, or the designed "No photo yet" tile. Kokopelli
// used to show Google's photo for Saddleback Express (a THE ASPENS trail
// sign) through photoFrom; 9990 Express was a blank grey box.
const h = vi.hoisted(() => ({ community: null }));
vi.mock('../lib/communityPhotos', () => ({ getCommunityPhoto: async () => h.community }));
vi.mock('../lib/apiAuth', () => ({ authHeaders: async () => ({}) }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import LandmarkPostcard from './LandmarkPostcard';
import LandmarkThumb from './LandmarkThumb';
import MaprPickImage from './MaprPickImage';
import { PickPhoto } from './nearbyPicks/PickCard';
import { noPhotoKind } from '../lib/noPhotoKind';
import { getLandmark } from '../data/regions';
import { PARK_CITY_LANDMARKS } from '../data/landmarks.parkcity.js';
import { IMAGE_CREDITS } from '../data/imageCredits';
import { loadPlacePhoto, resetPlacePhotoCache } from '../lib/placePhoto';
import { googlePhotoBlocked } from '../lib/googlePhotoBlocked';

const FREE_LICENSE = /^(public domain|cc0|cc by(-sa)? \d\.\d)\b/i;
const kokopelli = getLandmark('park-city', 'kokopelli-canyons');
const ninety = getLandmark('park-city', '9990-express-canyons');
const skiRecords = PARK_CITY_LANDMARKS.filter((l) => l.skiRun || l.lift);

let container;
let fetchMock;
beforeEach(() => {
  resetPlacePhotoCache();
  h.community = null;
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ url: 'https://lh3.googleusercontent.com/wrong', attributions: [{ name: 'X' }] }) }));
  globalThis.fetch = fetchMock;
});
afterEach(() => {
  if (container?.parentNode) container.parentNode.removeChild(container);
  container = null;
});
const render = async (ui) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(ui));
  // The lookup runs through the queue: let it settle.
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const googleAsked = () => fetchMock.mock.calls.some(([u]) => String(u).includes('/api/place-photo'));

describe('Kokopelli shows no borrowed or Google photo', () => {
  it('borrows nothing: no photoFrom, no stored photo of another place', () => {
    expect(kokopelli).toBeTruthy();
    expect('photoFrom' in kokopelli).toBe(false);
    expect(kokopelli.images || []).toEqual([]);
    expect(googlePhotoBlocked(kokopelli)).toBe(true);
  });

  it('never asks Google for it', async () => {
    expect(await loadPlacePhoto(kokopelli)).toBeNull();
    expect(googleAsked()).toBe(false);
  });

  it('its page photo is the designed "No photo yet" tile, with no image and no credit', async () => {
    await render(<LandmarkPostcard landmark={kokopelli} size="lg" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.place-photo-credit')).toBeNull();
    const tile = container.querySelector('.no-photo-tile');
    expect(tile).not.toBeNull();
    expect(tile.getAttribute('role')).toBe('img');
    expect(tile.getAttribute('aria-label')).toBe('Kokopelli, no photo yet');
    expect(tile.dataset.noPhoto).toBe('run');
    expect(tile.textContent).toContain('Kokopelli');
    expect(tile.textContent).toContain('No photo yet');
    expect(googleAsked()).toBe(false);
  });

  it('a photo a user shared of Kokopelli itself still shows', async () => {
    h.community = { url: 'https://firebasestorage.googleapis.com/kokopelli.jpg', photoUid: 'ann' };
    await render(<LandmarkThumb landmark={kokopelli} size={200} />);
    expect(container.querySelector('img').getAttribute('src')).toBe('https://firebasestorage.googleapis.com/kokopelli.jpg');
    expect(container.querySelector('img').getAttribute('alt')).toBe('Kokopelli');
    expect(googleAsked()).toBe(false);
  });
});

describe('9990 Express is never a blank box', () => {
  it('has Google blocked (its photo there shows no lift) and no stored photo', () => {
    expect(googlePhotoBlocked(ninety)).toBe(true);
    expect(ninety.images || []).toEqual([]);
  });

  it('its list thumbnail, page photo and pick card are the designed tile with a lift icon', async () => {
    for (const ui of [<LandmarkThumb key="t" landmark={ninety} size={120} />, <LandmarkPostcard key="p" landmark={ninety} size="lg" />, <MaprPickImage key="m" landmark={ninety} />]) {
      await render(ui);
      const tile = container.querySelector('.no-photo-tile');
      expect(tile, 'designed tile').not.toBeNull();
      expect(tile.dataset.noPhoto).toBe('lift');
      expect(tile.querySelector('svg.no-photo-tile-icon')).not.toBeNull();
      expect(tile.textContent).toContain('No photo yet');
      expect(tile.getAttribute('aria-label')).toBe('9990 Express, no photo yet');
      expect(container.querySelector('img')).toBeNull();
      container.parentNode.removeChild(container);
      container = null;
    }
    expect(googleAsked()).toBe(false);
  });

  it('a Picked for you row and card draw the designed tile too, never a blank box', async () => {
    for (const cls of ['mpp-row-img', 'mpp-card-img']) {
      await render(<PickPhoto pick={{ ...ninety, image: null }} className={cls} />);
      const tile = container.querySelector('.no-photo-tile');
      expect(tile, cls).not.toBeNull();
      expect(tile.classList.contains('mpp-img-tile')).toBe(true);
      expect(tile.querySelector('svg.no-photo-tile-icon')).not.toBeNull();
      expect(!!tile.querySelector('.no-image-label')).toBe(cls === 'mpp-card-img');
      expect(container.querySelector('img')).toBeNull();
      container.parentNode.removeChild(container);
      container = null;
    }
    expect(googleAsked()).toBe(false);
  });

  it('a tiny tile still draws its icon', async () => {
    await render(<LandmarkThumb landmark={ninety} size={52} />);
    const tile = container.querySelector('.no-photo-tile');
    expect(tile.querySelector('svg.no-photo-tile-icon')).not.toBeNull();
    expect(tile.querySelector('.no-image-label')).toBeNull();
  });

  it('picks the icon by kind', () => {
    expect(noPhotoKind(ninety)).toBe('lift');
    expect(noPhotoKind(kokopelli)).toBe('run');
    expect(noPhotoKind({ group: 'Eating' })).toBe('place');
  });
});

describe('Park City ski records', () => {
  it('covers every run and lift', () => {
    expect(skiRecords.filter((l) => l.skiRun).length).toBe(14);
    expect(skiRecords.filter((l) => l.lift).length).toBe(12);
  });

  it('no two run/lift records share a photo URL', () => {
    const seen = new Map();
    const shared = [];
    for (const l of skiRecords) {
      for (const u of (l.images || []).filter(Boolean)) {
        if (seen.has(u)) shared.push(`${u}: ${seen.get(u)} and ${l.id}`);
        else seen.set(u, l.id);
      }
    }
    expect(shared).toEqual([]);
  });

  it('every stored image on a ski record has a credit with a licence, author and source page', () => {
    const problems = [];
    for (const l of PARK_CITY_LANDMARKS.filter((x) => x.ski || x.skiRun || x.lift)) {
      for (const u of (l.images || []).filter(Boolean)) {
        const c = IMAGE_CREDITS[u] || l.imageCredits?.[u];
        if (!c?.license) problems.push(`${l.id}: ${u} has no licence`);
        else if (!FREE_LICENSE.test(c.license) && !(l.id === 'homerun-park-city' && c.license === 'Unsplash License')) problems.push(`${l.id}: ${u} licence "${c.license}" is not free`);
        if (!c?.author && !/^(public domain|cc0)/i.test(c?.license || '')) problems.push(`${l.id}: ${u} has no author`);
        if (!/^https:\/\//.test(c?.pageUrl || '')) problems.push(`${l.id}: ${u} has no source page`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('a run or lift with no stored photo either has Google blocked or a Google photo checked by eye', async () => {
    const verified = new Set((await import('../data/parkcityGooglePhotos.json')).default);
    const bad = skiRecords.filter((l) => !(l.images || []).some(Boolean) && !googlePhotoBlocked(l) && !verified.has(l.id)).map((l) => l.id);
    expect(bad).toEqual([]);
  });
});
