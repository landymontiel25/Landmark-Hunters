// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each lookup waits until a test answers it: calls[id] is the list of
// { resolve } for every time that place was asked.
const net = vi.hoisted(() => ({ calls: {} }));
vi.mock('./landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  loadLandmarkRatings: (l) =>
    new Promise((resolve) => {
      (net.calls[l.id] ||= []).push({ resolve });
    }),
}));

const { useListGoogleRatings } = await import('./useListGoogleRatings');
const { _resetTopRatings, TOP_WAIT_MS } = await import('./useTopRatings');

const FLAGS = { cardLine: true, landmarkHunters: true };
const lm = (id) => ({ id, regionId: 'miami', name: id });
const SIGNED_OUT = { google: null, googleNoRating: false, signedOut: true };
const FAILED = { google: null, googleNoRating: false, failed: true };
const RATED = { google: { rating: 4.6, count: 2340 }, googleNoRating: false };

let container;
let root;
// The hook's latest lineFor, for the test to call.
const probe = { lineFor: null };
const lineFor = (place) => probe.lineFor(place);
function Probe({ list }) {
  const fn = useListGoogleRatings(list, { flags: FLAGS });
  useEffect(() => {
    probe.lineFor = fn;
  });
  return null;
}
const render = (list) => act(async () => root.render(<Probe list={list} />));
const tick = () =>
  act(async () => {
    vi.advanceTimersByTime(1);
    await Promise.resolve();
  });
const answer = async (id, sources, i = -1) => {
  await act(async () => {
    net.calls[id].at(i).resolve(sources);
    await Promise.resolve();
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  _resetTopRatings();
  net.calls = {};
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('useListGoogleRatings', () => {
  it('a list that changes mid-lookup asks its unanswered places again, so no line waits forever', async () => {
    const a = lm('a');
    const b = lm('b');
    const c = lm('c');
    await render([a, b]);
    await tick();
    expect(net.calls.a).toHaveLength(1);
    expect(net.calls.b).toHaveLength(1);
    // The list changes (the Map sheet expands, a new mood) while both are out.
    await render([a, b, c]);
    await tick();
    // The new list asks a and b again (the real loader shares the running call).
    expect(net.calls.a).toHaveLength(2);
    expect(net.calls.b).toHaveLength(2);
    expect(net.calls.c).toHaveLength(1);
    // The first run's answers land after it was dropped: they're ignored...
    await answer('a', SIGNED_OUT, 0);
    await answer('b', SIGNED_OUT, 0);
    expect(lineFor(a).status).toBe('loading');
    // ...and the second run's take their place.
    await answer('a', SIGNED_OUT);
    await answer('b', FAILED);
    await answer('c', RATED);
    expect(lineFor(a)).toEqual({ status: 'signedOut', google: null });
    expect(lineFor(b)).toEqual({ status: 'failed', google: null });
    expect(lineFor(c)).toEqual({ status: 'done', google: RATED.google });
  });

  it('a failed or paused lookup is marked failed (the line shows nothing)', async () => {
    const a = lm('a');
    await render([a]);
    await tick();
    await answer('a', FAILED);
    expect(lineFor(a)).toEqual({ status: 'failed', google: null });
  });

  // 2026-12-15: a lookup with no answer yet is still being asked (the loader
  // retries transient failures until a real answer), so its line stays a
  // placeholder past the wait instead of going blank.
  it('a line with no answer by the end of the wait stays a placeholder, and a late answer still lands', async () => {
    const a = lm('a');
    const b = lm('b');
    await render([a, b]);
    await tick();
    await answer('a', RATED);
    expect(lineFor(b).status).toBe('loading');
    await act(async () => {
      vi.advanceTimersByTime(TOP_WAIT_MS);
    });
    expect(lineFor(a)).toEqual({ status: 'done', google: RATED.google });
    expect(lineFor(b)).toEqual({ status: 'loading', google: null });
    await answer('b', RATED);
    expect(lineFor(b)).toEqual({ status: 'done', google: RATED.google });
  });
});
