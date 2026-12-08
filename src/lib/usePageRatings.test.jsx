// @vitest-environment jsdom
// Owner, 2026-11-05: the Landmarks list shows 25 a page, each page's ratings
// load up front, and the next page's load behind them.
import { describe, it, expect, vi, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const calls = [];
const answers = {};
vi.mock('./landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 20,
  loadLandmarkRatings: vi.fn(async (l) => {
    calls.push(l.id);
    return answers[l.id] || { google: null, googleNoRating: false };
  }),
}));

import { usePageRatings, ratingKey } from './usePageRatings';

const lm = (id) => ({ id, name: id, regionId: 'philly' });
const g = (rating, count) => ({ google: { rating, count }, googleNoRating: false });
let latest;

function Probe({ current, next, enabled = true }) {
  latest = usePageRatings(current, next, enabled);
  return null;
}
async function mount(props) {
  const container = document.createElement('div');
  const root = createRoot(container);
  // The hook waits LOOKUP_DELAY_MS (20 ms here) before it looks anything up.
  const settle = () => new Promise((r) => setTimeout(r, 60));
  await act(async () => {
    root.render(<Probe {...props} />);
  });
  await act(settle);
  const rerender = async (p) => {
    await act(async () => {
      root.render(<Probe {...p} />);
    });
    await act(settle);
  };
  return { rerender };
}

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  latest = undefined;
});

describe('usePageRatings', () => {
  it('loads the current page first, then the next page', async () => {
    for (const id of ['a', 'b', 'c', 'd']) answers[id] = g(4.5, 100);
    await mount({ current: [lm('a'), lm('b')], next: [lm('c'), lm('d')] });
    expect(calls).toEqual(['a', 'b', 'c', 'd']);
    expect(Object.keys(latest).sort()).toEqual(['philly/a', 'philly/b', 'philly/c', 'philly/d']);
    expect(latest[ratingKey(lm('a'))].google.rating).toBe(4.5);
  });

  it('asks for nothing when it is off (signed out, or the flag is off)', async () => {
    await mount({ current: [lm('a')], next: [lm('b')], enabled: false });
    expect(calls).toEqual([]);
    expect(latest).toEqual({});
  });

  it('keeps a failed or paused answer too, so the card settles on "No ratings yet" or the community average (owner, 2026-12-08)', async () => {
    answers.a = g(4.0, 10);
    answers.b = { google: null, googleNoRating: false, failed: true };
    await mount({ current: [lm('a'), lm('b'), lm('c')], next: [] });
    expect(Object.keys(latest).sort()).toEqual(['philly/a', 'philly/b', 'philly/c']);
    expect(latest['philly/b'].failed).toBe(true);
    expect(latest['philly/c'].google).toBeNull();
  });

  it('asks for a whole page in rounds of 12, one call per place', async () => {
    const page = Array.from({ length: 25 }, (_, i) => lm(`p${i}`));
    await mount({ current: page, next: [] });
    expect(calls).toHaveLength(25);
    expect(new Set(calls).size).toBe(25);
    expect(Object.keys(latest)).toHaveLength(25);
  });

  it('a search\'s page (no next page) looks up only the results on screen', async () => {
    await mount({ current: [lm('s1'), lm('s2')], next: [] });
    expect(calls).toEqual(['s1', 's2']);
  });

  it('keeps an answer that says Google has no rating', async () => {
    answers.a = { google: null, googleNoRating: true };
    await mount({ current: [lm('a')], next: [] });
    expect(latest['philly/a'].googleNoRating).toBe(true);
  });

  it('moving to the next page reuses its answers (no second call) and drops the page left behind', async () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) answers[id] = g(4.2, 50);
    const { rerender } = await mount({ current: [lm('a'), lm('b')], next: [lm('c'), lm('d')] });
    expect(calls).toEqual(['a', 'b', 'c', 'd']);
    await rerender({ current: [lm('c'), lm('d')], next: [lm('e'), lm('f')] });
    expect(calls).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(Object.keys(latest).sort()).toEqual(['philly/c', 'philly/d', 'philly/e', 'philly/f']);
  });

  it('skips items that are not places, like a divider', async () => {
    answers.a = g(4.8, 9);
    await mount({ current: [lm('a'), { id: 'divider' }, null], next: [] });
    expect(calls).toEqual(['a']);
  });

  it('looks up nothing for a page you leave inside the delay (owner, 2026-11-10)', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<Probe current={[lm('a')]} next={[lm('b')]} />);
    });
    // Flip to another page straight away, before the delay is up.
    await act(async () => {
      root.render(<Probe current={[lm('c')]} next={[lm('d')]} />);
    });
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(calls).toEqual(['c', 'd']);
  });
});
