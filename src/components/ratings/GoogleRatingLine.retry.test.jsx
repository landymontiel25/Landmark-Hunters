// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./useImageAvailable', () => ({ useImageAvailable: () => 'missing' }));
vi.mock('../../lib/apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('../../lib/apiBase', () => ({ API_BASE: '' }));

const { LandmarkGoogleRatingLine } = await import('./GoogleRatingLine');
const { _resetLandmarkRatings, BACKOFF_MAX_MS } = await import('../../lib/landmarkRatings');

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const RATED = () => res(200, { sources: { google: { rating: 4.6, count: 2340 } }, googleNoRating: false });
const UNAVAILABLE = () => res(429, { code: 'daily-limit', error: "Mapr isn't available right now. Try again in a few minutes." });

let container;
let root;
let fetchMock;
const line = () => container.querySelector('.google-rating-line');
const advance = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  _resetLandmarkRatings();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  _resetLandmarkRatings();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// 2026-12-15: a transient failure keeps a calm placeholder, never a blank
// line or an error, and the real rating replaces it when a retry lands.
describe('LandmarkGoogleRatingLine through transient failures', () => {
  it('a 429 "isn\'t available right now" then success shows the rating', async () => {
    let calls = 0;
    fetchMock = vi.fn(async () => (++calls === 1 ? UNAVAILABLE() : RATED()));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(<LandmarkGoogleRatingLine landmark={{ id: 'a', regionId: 'miami' }} lazy={false} />));
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(line().dataset.source).toBe('pending');
    await advance(BACKOFF_MAX_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(line().textContent).toBe('⭐ 4.6 (2,340 reviews) Google Maps');
  });

  it('repeated transient failures keep the placeholder (never blank, never error text) until the rating lands', async () => {
    let calls = 0;
    const fails = [() => res(503), UNAVAILABLE, () => res(200, { sources: { google: null }, googleNoRating: false }), () => res(500), UNAVAILABLE, () => res(503)];
    fetchMock = vi.fn(async () => (calls < fails.length ? fails[calls++]() : RATED()));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(<LandmarkGoogleRatingLine landmark={{ id: 'b', regionId: 'miami' }} lazy={false} />));
    while (fetchMock.mock.calls.length <= fails.length) {
      expect(line()?.dataset.source).toBe('pending');
      expect(container.textContent).not.toMatch(/couldn|could not|failed|unable/i);
      await advance(1000);
    }
    await advance(0);
    expect(line().textContent).toBe('⭐ 4.6 (2,340 reviews) Google Maps');
  });

  it('a line that leaves the screen stops asking', async () => {
    fetchMock = vi.fn(async () => res(503));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(<LandmarkGoogleRatingLine landmark={{ id: 'c', regionId: 'miami' }} lazy={false} />));
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => root.render(null));
    await advance(BACKOFF_MAX_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
