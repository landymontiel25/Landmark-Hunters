// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '0.3 mi' }));
vi.mock('../ratings/useImageAvailable', () => ({ useImageAvailable: () => 'missing' }));
// Google's answers per id, for the lists that look their picks up.
const answers = vi.hoisted(() => ({ map: {}, calls: [] }));
vi.mock('../../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  loadLandmarkRatings: (l) => {
    answers.calls.push(l.id);
    return Promise.resolve(answers.map[l.id] || { google: null, googleNoRating: true });
  },
}));

import PickCard, { PickRow } from './PickCard';
import MealCard from './MealCard';
import { toPick } from '../../lib/nearbyPicks';
import { _resetTopRatings } from '../../lib/useTopRatings';

let container;
afterEach(() => {
  container?.remove();
  answers.map = {};
  answers.calls.length = 0;
  _resetTopRatings();
});
async function render(ui) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(<MemoryRouter>{ui}</MemoryRouter>));
  return container;
}
const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const pick = (over) => toPick({ id: 'x', regionId: 'miami', name: 'Place X', lat: 25, lng: -80, categories: ['history-culture'], distanceMeters: 480, image: 'x.jpg', ...over });

// Owner, 2026-12-08: a pick shows Google's rating with its review count,
// labeled Google; never "(23,757)" alone. Since 2026-12-14, nothing when
// Google has none.
describe('Google\'s line on a pick', () => {
  it('a card and a row show the rating with "reviews" and Google\'s credit', async () => {
    const rating = { status: 'done', google: { rating: 4.62, count: 23757 } };
    await render(<PickCard pick={pick()} rating={rating} />);
    expect(container.querySelector('.mpp-card-rating').textContent).toBe('⭐ 4.6 (23,757 reviews) Google Maps');
    expect(container.textContent).not.toMatch(/\(23,757\)/);
    container.remove();
    await render(
      <ul>
        <PickRow pick={pick()} rating={rating} />
      </ul>
    );
    expect(container.querySelector('.mpp-row-rating').textContent).toBe('⭐ 4.6 (23,757 reviews) Google Maps');
  });

  it('nothing on a card or a row when Google has none or the lookup failed, and a placeholder while the list looks up', async () => {
    for (const status of ['done', 'failed']) {
      await render(<PickCard pick={pick()} rating={{ status, google: null }} />);
      expect(container.querySelector('.mpp-card-rating')).toBeNull();
      container.remove();
      await render(
        <ul>
          <PickRow pick={pick()} rating={{ status, google: null }} />
        </ul>
      );
      expect(container.querySelector('.mpp-row-rating')).toBeNull();
      expect(container.textContent).not.toContain('No Google reviews yet');
      container.remove();
    }
    container.remove();
    await render(<PickCard pick={pick()} rating={{ status: 'loading', google: null }} />);
    expect(container.querySelector('.mpp-card-rating[data-source="pending"] .skeleton')).toBeTruthy();
  });

  it('falls back to the Google answer the pick carries (Highest rated)', async () => {
    await render(<PickCard pick={{ ...pick(), google: { rating: 3.94, count: 7398 } }} />);
    expect(container.querySelector('.mpp-card-rating').textContent).toBe('⭐ 3.9 (7,398 reviews) Google Maps');
  });

  it('signed out, a list says "Sign in to see Google reviews", never "No Google reviews yet"', async () => {
    answers.map.a = { google: null, googleNoRating: false, signedOut: true };
    await render(<MealCard places={[pick({ id: 'a', name: 'A' })]} />);
    await flush();
    await flush();
    expect([...container.querySelectorAll('.mpp-row-rating')].map((n) => n.textContent)).toEqual(['Sign in to see Google reviews']);
  });

  it('a list (the meal card) looks its picks up at once: the rated row shows its line, the other none', async () => {
    answers.map.a = { google: { rating: 4.4, count: 1 }, googleNoRating: false };
    const places = [pick({ id: 'a', name: 'A' }), pick({ id: 'b', name: 'B' })];
    await render(<MealCard places={places} />);
    await flush();
    await flush();
    const lines = [...container.querySelectorAll('.mpp-row')].map((n) => n.querySelector('.mpp-row-rating')?.textContent ?? null);
    expect(lines).toEqual(['⭐ 4.4 (1 review) Google Maps', null]);
    expect([...answers.calls].sort()).toEqual(['a', 'b']);
  });
});
