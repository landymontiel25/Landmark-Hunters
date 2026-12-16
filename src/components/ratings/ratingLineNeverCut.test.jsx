// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The text credit ("Google Maps"), as while the logo files are missing.
vi.mock('./useImageAvailable', () => ({ useImageAvailable: () => 'missing' }));
// No lookups: every line here is handed its answer.
vi.mock('../../lib/useLandmarkRatings', () => ({ useLandmarkRatings: () => ({ ref: null, status: 'idle', sources: null }) }));

import GoogleRatingLine from './GoogleRatingLine';
import RatingsCardLine from './RatingsCardLine';
import HeaderRating from './HeaderRating';
import GoogleRatingRow from './GoogleRatingRow';
import LandmarkHuntersRatingRow from './LandmarkHuntersRatingRow';

// Owner, 2026-12-15: an iPhone showed only "⭐ 4.3 (43": the compact line
// (pick cards, planner tiles, Mapr stops) hid its overflow on one line and
// cut the review count with an ellipsis, so at a large Text Size or on a
// narrow phone the count was a couple of digits or nothing. The stars, the
// number and the count must always be readable in full: never inside an
// ellipsis, and never inside a box that hides overflow on a single line.
// The app's own rating styles are loaded so the check is on real CSS.
const STYLES = [
  './GoogleRatingLine.css',
  './MaprStopRatings.css',
  '../../styles/ux-3.css',
  '../nearbyPicks/nearbyPicks.css',
  '../planBuilder/PlanBuilder.css',
];

const google = { rating: 4.3, count: 2340 };
const lh = { avg: 4.3, count: 12 };
const landmark = { id: 'vizcaya', name: 'Vizcaya Museum and Gardens', regionId: 'miami' };

let container;
beforeAll(() => {
  for (const file of STYLES) {
    const style = document.createElement('style');
    style.textContent = readFileSync(new URL(file, import.meta.url), 'utf8');
    document.head.appendChild(style);
  }
});
afterEach(() => container?.remove());
async function render(ui) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(ui));
  return container;
}

// What would cut el's text: an ellipsis on it or any box around it, or a
// box around it that hides overflow while keeping its content on one line.
function cutBy(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const s = getComputedStyle(node);
    const hides = [s.overflow, s.overflowX].some((v) => v === 'hidden' || v === 'clip');
    const oneLine = s.whiteSpace === 'nowrap' || (s.display.includes('flex') && s.flexWrap === 'nowrap' && !s.flexDirection.startsWith('column'));
    if (s.textOverflow === 'ellipsis') return `${node.className}: text-overflow ellipsis`;
    if (hides && oneLine) return `${node.className}: overflow hidden on one line`;
  }
  return null;
}

const SURFACES = [
  ['planner pick tile (compact)', () => <span className="pb-pick-text"><GoogleRatingLine compact className="pb-pick-rating" status="done" google={google} /></span>],
  ['nearby pick row (compact)', () => <span className="mpp-row-body"><GoogleRatingLine compact className="mpp-row-rating" status="done" google={google} /></span>],
  ['nearby pick card (compact)', () => <span className="mpp-card-body"><GoogleRatingLine compact className="mpp-card-rating" status="done" google={google} /></span>],
  ['Mapr stop card (compact)', () => <span className="chatlab-stop-ratings"><GoogleRatingLine compact className="chatlab-stop-google" status="done" google={google} /></span>],
  ['itinerary stop card', () => <GoogleRatingLine className="it-stop-rating" status="done" google={google} />],
  ['map pin popup', () => <GoogleRatingLine as="p" className="map-popup-rating" status="done" google={google} />],
  ['Landmarks list tile', () => <div className="lr-meta lr-rate-row"><RatingsCardLine landmark={landmark} community={lh} preloaded={{ google }} fetchOwn={false} /></div>],
  ['place page header', () => <HeaderRating outside={{ status: 'done', sources: { google } }} agg={lh} />],
];

describe('the rating line is never cut', () => {
  it.each(SURFACES)('%s: the star, 4.3 and the full review count, nothing cut', async (_, make) => {
    await render(make());
    const line = container.querySelector('.google-rating-line');
    expect(line.textContent).toBe('⭐ 4.3 (2,340 reviews) Google Maps');
    for (const sel of ['.google-rating-star', '.google-rating-score', '.ratings-count', '.gmp-attribution']) {
      expect(cutBy(line.querySelector(sel)), sel).toBeNull();
    }
  });

  it('the compact line keeps no ellipsis and no single-line overflow box', async () => {
    await render(<GoogleRatingLine compact status="done" google={{ rating: 4.3, count: 43512 }} />);
    const line = container.querySelector('.google-rating-line');
    expect(getComputedStyle(line).flexWrap).toBe('wrap');
    expect(getComputedStyle(line).overflow).not.toBe('hidden');
    const count = line.querySelector('.ratings-count');
    expect(count.textContent).toBe('(43,512 reviews)');
    expect(getComputedStyle(count).textOverflow).not.toBe('ellipsis');
  });

  it('the Landmark Hunters average reads in full, with its spoken label', async () => {
    await render(<RatingsCardLine landmark={landmark} community={lh} preloaded={{ google }} fetchOwn={false} />);
    const chip = container.querySelector('.ratings-chip-lh');
    expect(chip.textContent).toBe('⭐ 4.3 · 12 Landmark Hunters ratings');
    expect(chip.getAttribute('aria-label')).toBe('Rated 4.3 out of 5 by 12 Landmark Hunters');
    expect(cutBy(chip)).toBeNull();
  });

  it("the place page's Ratings rows show the score and full count, uncut", async () => {
    await render(
      <div>
        <GoogleRatingRow data={{ ...google, snippets: [], url: 'https://maps.google.com' }} />
        <LandmarkHuntersRatingRow agg={lh} />
      </div>
    );
    const counts = [...container.querySelectorAll('.ratings-row-head .ratings-count')];
    expect(counts.map((c) => c.textContent)).toEqual(['(2,340 reviews)', '(12 ratings)']);
    for (const c of counts) expect(cutBy(c)).toBeNull();
  });
});
