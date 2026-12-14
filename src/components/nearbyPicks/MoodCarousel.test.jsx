// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { TEST_MOODS } from '../../lib/nearbyPicks';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../../lib/UnitsContext', () => ({
  useUnits: () => ({ units: 'imperial' }),
  formatDistance: (m) => `${(m / 1609.34).toFixed(1)} mi`,
}));
// Google's answers per landmark id (the Highest rated sort looks them up).
const googleAnswers = {};
vi.mock('../../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  loadLandmarkRatings: (l) => Promise.resolve({ google: googleAnswers[l.id] || null, googleNoRating: !googleAnswers[l.id] }),
}));

import MoodCarousel from './MoodCarousel';

let container;
afterEach(() => container?.remove());
const render = async (props) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    createRoot(container).render(
      <MemoryRouter>
        <MoodCarousel pool={[]} ratings={{}} {...props} />
      </MemoryRouter>
    )
  );
  return container;
};

// Lets the lookups start (LOOKUP_DELAY_MS is a 0 ms timer) and their
// answers land: a real macrotask, so a busy full-suite run can't beat it.
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  });

const tab = (el, label) => [...el.querySelectorAll('[role="tab"]')].find((b) => b.textContent.includes(label));
const labels = (el) => [...el.querySelectorAll('.mpp-mood')].map((b) => b.textContent);

describe('MoodCarousel', () => {
  it('opens on Top landmarks with Places beside it, and the moods only show under Places', async () => {
    const el = await render();
    expect([...el.querySelectorAll('[role="tab"]')].map((b) => b.textContent)).toEqual([expect.stringContaining('Popular landmarks'), expect.stringContaining('Places')]);
    expect(tab(el, 'Popular landmarks').getAttribute('aria-selected')).toBe('true');
    expect(labels(el)).toEqual([]);
    await act(async () => tab(el, 'Places').click());
    expect(tab(el, 'Places').getAttribute('aria-selected')).toBe('true');
    expect(labels(el)[0]).toContain('Something to eat');
    expect(labels(el).some((l) => l.includes('Tech spots'))).toBe(true);
  });

  it('shows the moods it is given: eating first, and no tech spots or Fresh air on the Map', async () => {
    const el = await render({ moods: TEST_MOODS });
    await act(async () => tab(el, 'Places').click());
    const l = labels(el);
    expect(l[0]).toContain('Something to eat');
    expect(l[1]).toContain('Art & culture');
    expect(l.some((x) => x.includes('Tech spots'))).toBe(false);
    expect(l.some((x) => x.includes('Fresh air'))).toBe(false);
    expect(el.querySelector('.mpp-section-title').textContent).toBe('Discover popular landmarks');
  });

  it('Top landmarks lists the best places, highest rated first, without restaurants', async () => {
    const mk = (id, categories, d) => ({ id, region: 'miami', regionId: 'miami', name: id, lat: 25.76, lng: -80.19, categories, distanceMeters: d, image: null });
    const pool = [mk('near-cafe', ['food'], 100), mk('park', ['parks-nature'], 300), mk('museum', ['history-culture'], 500)];
    Object.assign(googleAnswers, { museum: { rating: 4.8, count: 200 }, park: { rating: 5, count: 1 } });
    // The app's own ratings never count (owner, 2026-11-08): park's 5.0 here changes nothing.
    const ratings = { park: { avg: 5, count: 500 } };
    const el = await render({ pool, ratings, moods: TEST_MOODS });
    await act(async () => {});
    const names = [...el.querySelectorAll('.mpp-card, .mpp-row')].map((c) => c.textContent);
    for (const k of Object.keys(googleAnswers)) delete googleAnswers[k];
    expect(names[0]).toContain('museum');
    expect(names.some((n) => n.includes('park'))).toBe(true);
    // Owner, 2026-11-05: restaurants and malls are not top landmarks.
    expect(names.some((n) => n.includes('near-cafe'))).toBe(false);
  });

  it('Highest rated goes by Google reviews, weighted by how many there are; a place with none comes last and shows no line', async () => {
    const mk = (id, d) => ({ id, region: 'miami', regionId: 'miami', name: id, lat: 25.76, lng: -80.19, categories: ['history-culture'], distanceMeters: d, image: null });
    const pool = [mk('closest', 100), mk('few-reviews', 200), mk('many-reviews', 300), mk('no-google', 50)];
    Object.assign(googleAnswers, {
      closest: { rating: 3.8, count: 900 },
      'few-reviews': { rating: 5, count: 2 },
      'many-reviews': { rating: 4.7, count: 5000 },
    });
    // The app's own ratings no longer decide the order when Google has one.
    const ratings = { closest: { avg: 5, count: 50 } };
    const el = await render({ pool, ratings, moods: TEST_MOODS });
    await settle();
    const names = [...el.querySelectorAll('.mpp-card-name')].map((c) => c.textContent);
    expect(names).toEqual(['many-reviews', 'few-reviews', 'closest', 'no-google']);
    // Google's line on each card: the rating with its review count, or
    // nothing when Google has none (owner, 2026-12-14).
    const lines = [...el.querySelectorAll('.mpp-card')].map((c) => c.querySelector('.mpp-card-rating')?.textContent ?? null);
    expect(lines[0]).toBe('⭐ 4.7 (5,000 reviews) Google Maps');
    expect(lines[1]).toBe('⭐ 5.0 (2 reviews) Google Maps');
    expect(lines[3]).toBeNull();
    expect(el.textContent).not.toContain('No Google reviews yet');
    for (const k of Object.keys(googleAnswers)) delete googleAnswers[k];
  });

  it('fills Google\'s line on every sort, not just Highest rated, and shows nothing for a place Google has none for', async () => {
    const mk = (id, d) => ({ id, region: 'miami', regionId: 'miami', name: id, lat: 25.76, lng: -80.19, categories: ['food'], distanceMeters: d, image: null });
    const pool = [mk('cafe-a', 100), mk('cafe-b', 200)];
    Object.assign(googleAnswers, { 'cafe-a': { rating: 4.4, count: 1 } });
    const el = await render({ pool, moods: TEST_MOODS, initialMood: 'eat', initialSort: 'closest' });
    await settle();
    const lines = [...el.querySelectorAll('.mpp-card')].map((c) => c.querySelector('.mpp-card-rating')?.textContent ?? null);
    expect(lines).toEqual(['⭐ 4.4 (1 review) Google Maps', null]);
    for (const k of Object.keys(googleAnswers)) delete googleAnswers[k];
  });

  it('switches between carousel and list, and remembers the choice', async () => {
    localStorage.removeItem('lh.moodView');
    const pool = Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`,
      region: 'miami',
      regionId: 'miami',
      name: `Place ${i}`,
      lat: 25.76,
      lng: -80.19,
      categories: ['food'],
      distanceMeters: 100 * (i + 1),
      image: null,
    }));
    const el = await render({ pool, moods: TEST_MOODS, initialMood: 'eat' });
    expect(el.querySelector('.mpp-carousel:not(.mpp-moods)')).toBeTruthy();
    expect(el.querySelector('.mpp-mood-list')).toBeNull();
    const list = [...el.querySelectorAll('.mpp-view-toggle button')].find((b) => b.textContent === 'List');
    await act(async () => list.click());
    expect(el.querySelector('.mpp-mood-list').querySelectorAll('.mpp-row').length).toBe(4);
    expect(el.querySelector('.mpp-carousel:not(.mpp-moods)')).toBeNull();
    expect(localStorage.getItem('lh.moodView')).toBe('list');
    container.remove();
    const again = await render({ pool, moods: TEST_MOODS, initialMood: 'eat' });
    expect(again.querySelector('.mpp-mood-list')).toBeTruthy();
    localStorage.removeItem('lh.moodView');
  });
});
