// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each lookup waits on a promise the test settles by hand.
const pending = [];
vi.mock('./landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  loadLandmarkRatings: vi.fn(
    () =>
      new Promise((resolve) => {
        pending.push(resolve);
      })
  ),
}));

import { useTopRatings, _resetTopRatings } from './useTopRatings';
import { loadLandmarkRatings } from './landmarkRatings';

const LIST = [{ id: 'a', regionId: 'miami' }];
const seen = [];
function Probe() {
  const { live } = useTopRatings(LIST, true);
  seen.push(live);
  return null;
}

afterEach(() => {
  pending.length = 0;
  seen.length = 0;
  loadLandmarkRatings.mockClear();
  _resetTopRatings();
  vi.restoreAllMocks();
});

async function mount() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<Probe />));
  // Let the LOOKUP_DELAY_MS timer start the lookup.
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect(loadLandmarkRatings).toHaveBeenCalledTimes(1);
  return { root, container };
}

const answer = { google: { rating: 4.5, count: 100 } };

describe('useTopRatings after unmount (a lookup that answers too late)', () => {
  it('while mounted, the answer reaches the component', async () => {
    const { root, container } = await mount();
    await act(async () => pending[0](answer));
    expect(seen.at(-1)).toEqual({ a: answer });
    await act(async () => root.unmount());
    container.remove();
  });

  it('after unmount, the answer sets no state and logs no error', async () => {
    const error = vi.spyOn(console, 'error');
    const rejections = [];
    const onRejection = (e) => rejections.push(e);
    process.on('unhandledRejection', onRejection);
    const { root, container } = await mount();
    await act(async () => root.unmount());
    container.remove();
    const renders = seen.length;
    // The lookup answers after the component is gone, as it does when a test
    // file's jsdom is torn down first (CI, 2026-12-09): a setState there
    // throws, because React reads window to pick the update's priority.
    vi.stubGlobal('window', undefined);
    try {
      pending[0](answer);
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      vi.unstubAllGlobals();
      process.off('unhandledRejection', onRejection);
    }
    expect(rejections).toEqual([]);
    expect(seen.length).toBe(renders);
    expect(error).not.toHaveBeenCalled();
  });
});
