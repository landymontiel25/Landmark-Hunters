// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Every Google lookup the tile would make (enabled: true).
const lookups = vi.hoisted(() => []);
vi.mock('../../lib/usePlacePhoto', () => ({
  usePlacePhoto: (landmark, opts) => {
    if (opts?.enabled) lookups.push(landmark.id);
    return { photo: null, missing: !!opts?.enabled, ref: () => {} };
  },
}));

import { CityCard } from './PlanBuilder';
import { CITY_COVERS } from '../../data/cityCovers';
import { PLAN_CITIES } from '../../lib/planBuilder';

let root;
let container;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  lookups.length = 0;
  vi.useRealTimers();
});

async function renderCard(city) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<CityCard city={city} onPick={() => {}} />));
  return () => container.querySelector('.pb-city-photo img');
}

describe('CityCard (2026-12-16)', () => {
  it.each(PLAN_CITIES.map((c) => [c.id, c]))('%s shows its pinned cover at once, at high priority, credited', async (id, city) => {
    const img = (await renderCard(city))();
    expect(img.getAttribute('src')).toBe(CITY_COVERS[id].src);
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    // The loading tint until it paints, never a bare tile.
    expect(img.classList.contains('img-loading')).toBe(true);
    // The Commons credit is still the (c) badge, top-right.
    const badge = container.querySelector('.landmark-thumb-credit-top');
    expect(badge.getAttribute('href')).toBe(CITY_COVERS[id].credit.pageUrl);
    expect(badge.getAttribute('title')).toContain(CITY_COVERS[id].credit.author);
  });

  it('a slow cover never times out to Google, and one that errors falls to the Commons photo, then the tint', async () => {
    vi.useFakeTimers();
    const city = PLAN_CITIES.find((c) => c.id === 'park-city');
    const pin = CITY_COVERS['park-city'];
    const img = await renderCard(city);
    // Well past LandmarkThumb's 12 s stall timeout: still the cover.
    await act(async () => vi.advanceTimersByTime(30000));
    expect(img().getAttribute('src')).toBe(pin.src);
    // The file errors: the place's own Commons photo.
    await act(async () => img().dispatchEvent(new Event('error')));
    expect(img().getAttribute('src')).toBe(pin.original);
    // That fails too (and its FilePath retry): the loading tint, no label.
    for (let i = 0; i < 3 && img(); i += 1) await act(async () => img().dispatchEvent(new Event('error')));
    expect(img()).toBeNull();
    const tile = container.querySelector('.pb-city-photo .photo-tile');
    expect(tile.classList.contains('is-pending')).toBe(true);
    expect(tile.textContent).toBe('');
    expect(lookups).toEqual([]);
  });
});
