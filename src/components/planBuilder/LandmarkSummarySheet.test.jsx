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
async function render(rating) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const lm = { id: 'vizcaya', regionId: 'miami', name: 'Vizcaya Museum', summary: 'A waterfront estate.', typicalMinutes: 90 };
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

  it('says "No Google reviews yet" when Google has none, and holds a placeholder while it loads', async () => {
    let dialog = await render({ status: 'done', google: null });
    expect(dialog.querySelector('.pb-sheet-rating').textContent).toBe('No Google reviews yet');
    act(() => root.unmount());
    container.remove();
    dialog = await render({ status: 'loading', google: null });
    expect(dialog.querySelector('.pb-sheet-rating[data-source="pending"] .skeleton')).toBeTruthy();
  });
});
