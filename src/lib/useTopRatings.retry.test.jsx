// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

// The real loader, so its retries run (landmarkRatings.js).
const { useTopRatings, _resetTopRatings } = await import('./useTopRatings');
const { _resetLandmarkRatings, LOOKUP_DELAY_MS } = await import('./landmarkRatings');

const LIST = [
  { id: 'a', regionId: 'miami' },
  { id: 'b', regionId: 'miami' },
];
function Probe() {
  useTopRatings(LIST, true);
  return null;
}

let fetchMock;
beforeEach(() => {
  vi.useFakeTimers();
  _resetLandmarkRatings();
  _resetTopRatings();
  fetchMock = vi.fn(async () => ({ ok: false, status: 503, json: async () => null }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  _resetLandmarkRatings();
  _resetTopRatings();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Review, 2026-12-15: Popular's lookups had no signal, so a failing place
// retried every few minutes for the whole session.
describe("useTopRatings with the real loader", () => {
  it('a Popular lookup stops retrying once its list unmounts', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<Probe />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOOKUP_DELAY_MS + 10);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
