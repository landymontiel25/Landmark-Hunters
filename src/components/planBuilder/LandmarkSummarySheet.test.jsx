// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb">{landmark?.name}</span> }));
vi.mock('../ratings/useImageAvailable', () => ({ useImageAvailable: () => 'missing' }));

import LandmarkSummarySheet from './LandmarkSummarySheet';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function render(rating, extra = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const lm = { id: 'vizcaya', regionId: 'miami', name: 'Vizcaya Museum', summary: 'A waterfront estate.', typicalMinutes: 90, ...extra };
  await act(async () => root.render(<LandmarkSummarySheet landmark={lm} picked={false} onToggle={() => {}} onClose={() => {}} rating={rating} />));
  return document.querySelector('[role="dialog"]');
}

// Owner, 2026-12-08: the planner's quick look shows Google's line too.
describe('LandmarkSummarySheet: Google\'s line', () => {
  it('shows the rating with its review count and Google\'s credit, under the name', async () => {
    const dialog = await render({ status: 'done', google: { rating: 4.62, count: 2340 } });
    const line = dialog.querySelector('.pb-sheet-rating');
    expect(line.textContent).toBe('⭐ 4.6 (2,340 reviews) Google Maps');
    expect(line.previousElementSibling.classList.contains('pb-sheet-name')).toBe(true);
  });

  it('shows no line when Google has none (owner, 2026-12-14), and holds a placeholder while it loads', async () => {
    let dialog = await render({ status: 'done', google: null });
    expect(dialog.querySelector('.pb-sheet-rating')).toBeNull();
    expect(dialog.textContent).not.toContain('No Google reviews yet');
    act(() => root.unmount());
    container.remove();
    dialog = await render({ status: 'loading', google: null });
    expect(dialog.querySelector('.pb-sheet-rating[data-source="pending"] .skeleton')).toBeTruthy();
  });
});

// Owner, 2026-12-09: 3 to 5 of the place's facts as plain bullets, no
// heading, between the visit time and the buttons.
describe('LandmarkSummarySheet: fact bullets', () => {
  const FACTS = ['Built in 1916.', 'Sits on Biscayne Bay.', 'Gardens cover 10 acres.', 'A museum since 1952.', 'It has 34 rooms.', 'Named a landmark in 1994.'];

  it('lists up to 5 facts between the meta line and the buttons, with no heading', async () => {
    const dialog = await render(null, { facts: FACTS });
    const ul = dialog.querySelector('.pb-sheet-bullets');
    expect([...ul.querySelectorAll('li')].map((li) => li.textContent)).toEqual(FACTS.slice(0, 5));
    expect(ul.previousElementSibling.classList.contains('pb-sheet-meta')).toBe(true);
    // Last in the scrolling body; the buttons are pinned under it.
    expect(ul.nextElementSibling).toBeNull();
    expect(ul.parentElement.classList.contains('pb-sheet-body')).toBe(true);
    expect(ul.parentElement.nextElementSibling.classList.contains('pb-sheet-actions')).toBe(true);
    expect(dialog.querySelector('h3, h4, h5')).toBeNull();
    expect(dialog.textContent).not.toMatch(/why you (need|should) go/i);
  });

  it('shows only the clean facts a thin place has, sourced first, and no list when there are none', async () => {
    let dialog = await render(null, {
      facts: ['The most famous pier.', 'It opened in 1925.', 'Tickets cost $10.', 'It sits on the river.'],
      factSources: { 'It sits on the river.': 'https://example.com' },
    });
    expect([...dialog.querySelectorAll('.pb-sheet-bullets li')].map((li) => li.textContent)).toEqual(['It sits on the river.', 'It opened in 1925.']);
    act(() => root.unmount());
    container.remove();
    dialog = await render(null);
    expect(dialog.querySelector('.pb-sheet-bullets')).toBeNull();
  });
});
