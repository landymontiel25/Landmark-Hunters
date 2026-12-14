// @vitest-environment jsdom
// Owner, 2026-11-05: the Landmarks list shows 25 a page, each page's ratings
// load up front, and the next page's load behind them.
import { describe, it, expect, vi, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const calls = [];
// Each lookup as asked: { id, priority, signal }.
const asked = [];
const answers = {};
// Places whose lookup is still on its way.
const slow = new Set();
vi.mock('./landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 20,
  RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 },
  loadLandmarkRatings: vi.fn(async (l, opts = {}) => {
    calls.push(l.id);
    asked.push({ id: l.id, priority: opts.priority, signal: opts.signal });
    if (slow.has(l.id)) await new Promise(() => {});
    return answers[l.id] || { google: null, googleNoRating: false };
  }),
}));

import { usePageRatings, ratingKey } from './usePageRatings';

const lm = (id) => ({ id, name: id, regionId: 'philly' });
const g = (rating, count) => ({ google: { rating, count }, googleNoRating: false });
let latest;

function Probe({ current, next, enabled = true, delayMs }) {
  latest = usePageRatings(current, next, enabled, delayMs ? { delayMs } : undefined);
  return null;
}
async function mount(props) {
  const container = document.createElement('div');
  const root = createRoot(container);
  // Lets the answers land (and a search's 20 ms wait pass).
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
  asked.length = 0;
  slow.clear();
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

  it('keeps a failed or paused answer too, so the card settles (on nothing for Google, or the community average) instead of waiting forever', async () => {
    answers.a = g(4.0, 10);
    answers.b = { google: null, googleNoRating: false, failed: true };
    await mount({ current: [lm('a'), lm('b'), lm('c')], next: [] });
    expect(Object.keys(latest).sort()).toEqual(['philly/a', 'philly/b', 'philly/c']);
    expect(latest['philly/b'].failed).toBe(true);
    expect(latest['philly/c'].google).toBeNull();
  });

  it('asks for a whole page at once, one call per place', async () => {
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

  // Owner, 2026-12-08: ratings must already be there when the tab opens.
  it('page 1 asks for pages 1 and 2 at once, on the first render, the page on screen first', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<Probe current={[lm('a'), lm('b')]} next={[lm('c'), lm('d')]} />);
    });
    // No timer has run: nothing waits for Popular's order or a delay.
    expect(asked.map((x) => [x.id, x.priority])).toEqual([
      ['a', 0],
      ['b', 0],
      ['c', 1],
      ['d', 1],
    ]);
  });

  it('moving to page 2 asks for page 3 straight away, page 2 now first in line', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    // Page 2 is still on its way when you tap Next.
    slow.add('b');
    await act(async () => {
      root.render(<Probe current={[lm('a')]} next={[lm('b')]} />);
    });
    asked.length = 0;
    await act(async () => {
      root.render(<Probe current={[lm('b')]} next={[lm('c')]} />);
    });
    expect(asked.map((x) => [x.id, x.priority])).toEqual([
      ['b', 0],
      ['c', 1],
    ]);
  });

  it('leaving a page lets go of its lookups, so ones that have not started are dropped (owner, 2026-11-10)', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<Probe current={[lm('a')]} next={[lm('b')]} />);
    });
    const first = asked.map((x) => x.signal);
    expect(first.every((s) => s && !s.aborted)).toBe(true);
    await act(async () => {
      root.render(<Probe current={[lm('c')]} next={[lm('d')]} />);
    });
    expect(first.every((s) => s.aborted)).toBe(true);
    expect(asked.slice(2).every((x) => !x.signal.aborted)).toBe(true);
  });

  it('a search waits, and looks up nothing for results you type past', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<Probe current={[lm('a')]} next={[]} delayMs={20} />);
    });
    // Typing on, before the wait is up.
    await act(async () => {
      root.render(<Probe current={[lm('c')]} next={[]} delayMs={20} />);
    });
    expect(calls).toEqual([]);
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(calls).toEqual(['c']);
  });
});
