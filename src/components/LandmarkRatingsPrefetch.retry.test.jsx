// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../lib/apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('../lib/apiBase', () => ({ API_BASE: '' }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
vi.mock('../lib/ratingSources', () => ({ RATINGS_FLAGS: { cardLine: true } }));

// The real loader, so its retries run (landmarkRatings.js).
const { default: LandmarkRatingsPrefetch, PREFETCH_FOR_MS } = await import('./LandmarkRatingsPrefetch');
const { _resetLandmarkRatings } = await import('../lib/landmarkRatings');
const { _resetTopRatings } = await import('../lib/useTopRatings');
const { setMapView } = await import('../lib/nearestCity');
const { ALL_LANDMARKS } = await import('../data/regions');

let fetchMock;
let root;
beforeEach(() => {
  vi.useFakeTimers();
  _resetLandmarkRatings();
  _resetTopRatings();
  fetchMock = vi.fn(async () => ({ ok: false, status: 503, json: async () => null }));
  vi.stubGlobal('fetch', fetchMock);
  const miami = ALL_LANDMARKS.find((l) => l.regionId === 'miami');
  setMapView({ lat: miami.lat, lng: miami.lng });
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  _resetLandmarkRatings();
  _resetTopRatings();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settledCount = async (ms) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  return fetchMock.mock.calls.length;
};

// Review, 2026-12-15: the prefetch's lookups had no signal, so up to 60
// failing places retried every few minutes for the whole session.
describe('LandmarkRatingsPrefetch with the real loader', () => {
  it('stops retrying once its window ends, though still mounted', async () => {
    await act(async () => root.render(<LandmarkRatingsPrefetch />));
    const inWindow = await settledCount(PREFETCH_FOR_MS - 1000);
    expect(inWindow).toBeGreaterThan(0);
    const atEnd = await settledCount(2000);
    expect(await settledCount(60 * 60 * 1000)).toBe(atEnd);
  });

  it('stops retrying when it unmounts', async () => {
    await act(async () => root.render(<LandmarkRatingsPrefetch />));
    const asked = await settledCount(5000);
    expect(asked).toBeGreaterThan(0);
    await act(async () => root.render(null));
    expect(await settledCount(60 * 60 * 1000)).toBe(asked);
  });
});
