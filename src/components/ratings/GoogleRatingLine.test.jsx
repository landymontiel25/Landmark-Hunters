// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The text credit ("Google Maps"), as while the logo files are missing.
vi.mock('./useImageAvailable', () => ({ useImageAvailable: () => 'missing' }));

import GoogleRatingLine from './GoogleRatingLine';
import { GOOGLE_SIGNED_OUT_TEXT, googleLineProps } from '../../lib/ratingSources';

let container;
afterEach(() => container?.remove());
async function render(ui) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(ui));
  return container;
}
const line = () => container.querySelector('.google-rating-line');

// Owner, 2026-12-08: everywhere a landmark shows, Google's rating with its
// review count, labeled Google; a placeholder while it loads. Owner,
// 2026-12-14: no rating or a failed lookup shows nothing, never a line.
describe('GoogleRatingLine', () => {
  it('shows the rating with its review count and Google\'s credit', async () => {
    await render(<GoogleRatingLine status="done" google={{ rating: 4.62, count: 2340 }} />);
    expect(line().textContent).toBe('⭐ 4.6 (2,340 reviews) Google Maps');
    expect(line().dataset.source).toBe('google');
    expect(line().querySelector('.gmp-attribution').textContent).toBe('Google Maps');
  });

  it('says "1 review" for one', async () => {
    await render(<GoogleRatingLine status="done" google={{ rating: 5, count: 1 }} />);
    expect(line().textContent).toBe('⭐ 5.0 (1 review) Google Maps');
  });

  it('never shows a rating without its count: no rating, a zero count or no answer shows nothing', async () => {
    for (const google of [null, { rating: 4.5, count: 0 }, { rating: 4.5 }, { count: 12 }]) {
      await render(<GoogleRatingLine status="done" google={google} />);
      expect(container.innerHTML).toBe('');
      container.remove();
    }
  });

  it('a failed lookup shows nothing, never an error line (owner, 2026-12-14)', async () => {
    await render(<GoogleRatingLine status="failed" google={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('signed out (nothing asked): "Sign in to see Google reviews", never the empty state', async () => {
    await render(<GoogleRatingLine status="signedOut" google={null} />);
    expect(line().textContent).toBe('Sign in to see Google reviews');
    expect(line().dataset.source).toBe('signedOut');
    expect(line().classList.contains('ratings-none')).toBe(true);
    expect(GOOGLE_SIGNED_OUT_TEXT).toBe('Sign in to see Google reviews');
  });

  it('holds the line with a placeholder while loading (idle too), never a blank or a number', async () => {
    for (const status of ['loading', 'idle']) {
      await render(<GoogleRatingLine status={status} google={{ rating: 4.6, count: 10 }} />);
      expect(line().dataset.source).toBe('pending');
      expect(line().querySelector('.skeleton')).toBeTruthy();
      expect(line().textContent).toBe('Loading Google Maps rating');
      container.remove();
    }
  });

  it('compact: the same words, one line at the meta size', async () => {
    await render(<GoogleRatingLine compact status="done" google={{ rating: 4.6, count: 23757 }} className="extra" />);
    expect(line().classList.contains('google-rating-line-compact')).toBe(true);
    expect(line().classList.contains('extra')).toBe(true);
    expect(line().textContent).toBe('⭐ 4.6 (23,757 reviews) Google Maps');
  });

  it('renders nothing when there is no lookup for the place (status off), and as the element asked for', async () => {
    await render(<GoogleRatingLine status="off" />);
    expect(container.innerHTML).toBe('');
    container.remove();
    await render(<GoogleRatingLine as="p" status="signedOut" google={null} />);
    expect(line().tagName).toBe('P');
  });

  it('googleLineProps maps a lookup to the line', () => {
    expect(googleLineProps(null)).toEqual({ status: 'off', google: null });
    expect(googleLineProps({ status: 'idle' })).toEqual({ status: 'idle', google: null });
    expect(googleLineProps({ status: 'done', sources: { google: { rating: 4, count: 3 } } })).toEqual({ status: 'done', google: { rating: 4, count: 3 } });
    expect(googleLineProps({ status: 'done', sources: { google: null, googleNoRating: true } })).toEqual({ status: 'done', google: null });
    expect(googleLineProps({ status: 'done', sources: { google: null, googleNoRating: false, signedOut: true } })).toEqual({ status: 'signedOut', google: null });
  });
});
