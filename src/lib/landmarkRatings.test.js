import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let headers = { Authorization: 'Bearer t' };
// A promise to hold the sign-in token on, when a test sets one.
let authGate = null;
vi.mock('./apiAuth', () => ({
  authHeaders: async () => {
    if (authGate) await authGate;
    return headers;
  },
}));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

const { loadLandmarkRatings, _resetLandmarkRatings, RATING_PRIORITY, MAX_CONCURRENT, MAX_UNWATCHED_ATTEMPTS, BACKOFF_MAX_MS, BURST_PAUSE_MS, DAILY_CAP_PAUSE_MS, FETCH_TIMEOUT_MS, backoffDelay, loadLandmarkRatingsBatch, BATCH_FAILED_TEXT } = await import('./landmarkRatings');
const lm = { id: 'liberty-bell-center', regionId: 'philly' };
const ok = (sources, extra = {}) => vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ sources, ...extra }) }));
const res = (status, body = null) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const RATED = (rating = 4.6, count = 2340) => res(200, { sources: { google: { rating, count } }, googleNoRating: false });
// The quota store's contention answer (api/_lib/usageQuota.js quotaMessage
// 'unavailable'), and the two genuine daily caps and the burst limit.
const UNAVAILABLE = () => res(429, { code: 'daily-limit', error: "Mapr isn't available right now. Try again in a few minutes." });
const USER_CAP = () => res(429, { code: 'daily-limit', error: "You've hit today's limit for mapr. It resets at midnight Pacific time." });
const GLOBAL_CAP = () => res(429, { code: 'daily-limit', error: 'Mapr is paused for everyone for the rest of today. Try again tomorrow.' });
const BURST = () => res(429, { error: 'Too many requests in a row — take a short break and try again.' });
// A fetch that answers each call with the next of `steps` (a function that
// returns a response or throws), then `last` for every call after.
const scripted = (steps, last = RATED) => {
  let i = 0;
  return vi.fn(async () => (i < steps.length ? steps[i++]() : last()));
};

beforeEach(() => {
  vi.useRealTimers();
  headers = { Authorization: 'Bearer t' };
  authGate = null;
  _resetLandmarkRatings();
});
afterEach(() => {
  _resetLandmarkRatings();
  vi.useRealTimers();
});
// Runs every retry and pause timer until `promise` settles.
async function settle(promise) {
  let done = false;
  let value;
  promise.then((v) => {
    done = true;
    value = v;
  });
  for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(30 * 1000);
  return value;
}

describe('loadLandmarkRatings', () => {
  it('shares one request between two rows for the same landmark', async () => {
    const fetchImpl = ok({ google: { rating: 4 } }, { googleNoRating: false });
    const [a, b] = await Promise.all([loadLandmarkRatings(lm, { fetchImpl }), loadLandmarkRatings(lm, { fetchImpl })]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/landmark-ratings?region=philly&id=liberty-bell-center');
  });
  it('remembers a real answer in memory for the session, so each place costs one lookup (owner, 2026-11-08)', async () => {
    const fetchImpl = ok({ google: { rating: 4.5, count: 10 } });
    await loadLandmarkRatings(lm, { fetchImpl });
    const again = await loadLandmarkRatings(lm, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(again.google.rating).toBe(4.5);
  });
  it("remembers Google's final no-rating answer too", async () => {
    const fetchImpl = ok({ google: null }, { googleNoRating: true });
    expect((await loadLandmarkRatings(lm, { fetchImpl })).googleNoRating).toBe(true);
    expect((await loadLandmarkRatings(lm, { fetchImpl })).googleNoRating).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('signed out resolves to no data marked signedOut (nothing asked)', async () => {
    headers = {};
    const fetchImpl = ok({ google: { rating: 4 } });
    expect(await loadLandmarkRatings(lm, { fetchImpl })).toEqual({ google: null, googleNoRating: false, signedOut: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('a 400 is final: no data marked failed, not asked again in that lookup', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => res(400, { error: 'Missing or invalid landmark.' }));
    expect(await settle(loadLandmarkRatings(lm, { fetchImpl }))).toEqual({ google: null, googleNoRating: false, failed: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('a page you leave drops its lookup while it waits to be asked again', async () => {
    vi.useFakeTimers();
    const ctrl = new AbortController();
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 500 }));
    const left = loadLandmarkRatings(lm, { fetchImpl, signal: ctrl.signal, priority: RATING_PRIORITY.page });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    ctrl.abort();
    expect((await left).failed).toBe(true);
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('a card reuses the rating the place\'s page already loaded', async () => {
    await loadLandmarkRatings(lm, { detail: true, fetchImpl: ok({ google: { rating: 4.1, count: 9, snippets: [] } }) });
    const fetchImpl = ok({ google: { rating: 1, count: 1 } });
    expect((await loadLandmarkRatings(lm, { fetchImpl })).google.rating).toBe(4.1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// 2026-12-15: about 1 in 6 requests got a 429 "isn't available right now"
// from the server's quota store under load, and the old client paused every
// lookup for a minute and then gave up, so ratings vanished. A transient
// failure is never final now; only a genuine cap pauses everyone.
describe('transient failures are never final', () => {
  it('a 429 "isn\'t available right now" then success shows the rating, and pauses nobody else', async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted([UNAVAILABLE]);
    const first = loadLandmarkRatings(lm, { fetchImpl });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // Another place asked right after is asked at once: no global pause.
    const other = loadLandmarkRatings({ id: 'independence-hall', regionId: 'philly' }, { fetchImpl: vi.fn(async () => RATED(4.7, 50)) });
    await vi.advanceTimersByTimeAsync(0);
    expect((await other).google.rating).toBe(4.7);
    const answer = await settle(first);
    expect(answer.google).toEqual({ rating: 4.6, count: 2340 });
    expect(answer.failed).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('repeated transient failures never end in a blank final state, and each wait grows (backoff with jitter)', async () => {
    vi.useFakeTimers();
    const steps = [
      () => res(503),
      () => {
        throw new Error('offline');
      },
      () => res(500),
      UNAVAILABLE,
      () => res(200, { sources: { google: null }, googleNoRating: false }),
      () => res(401, { code: 'sign-in-required' }),
      () => res(502),
      UNAVAILABLE,
      () => res(503),
      UNAVAILABLE,
      () => res(200, { sources: { google: null }, googleNoRating: false }),
      UNAVAILABLE,
    ];
    const at = [];
    let i = 0;
    const fetchImpl = vi.fn(async () => {
      at.push(Date.now());
      return i < steps.length ? steps[i++]() : RATED();
    });
    const settled = [];
    // A line on screen wants it (a signal that never aborts).
    loadLandmarkRatings(lm, { fetchImpl, signal: new AbortController().signal }).then((v) => settled.push(v));
    while (fetchImpl.mock.calls.length <= steps.length) {
      // Not settled while it keeps failing: the line stays a placeholder.
      expect(settled).toEqual([]);
      await vi.advanceTimersByTimeAsync(1000);
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveLength(1);
    expect(settled[0].google).toEqual({ rating: 4.6, count: 2340 });
    expect(settled[0].failed).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(steps.length + 1);
    const gaps = at.slice(1).map((t, k) => t - at[k]);
    // The wait after failure n is within backoffDelay(n)'s jitter range.
    gaps.forEach((g, k) => {
      expect(g).toBeGreaterThanOrEqual(backoffDelay(k + 1, () => 0));
      expect(g).toBeLessThanOrEqual(backoffDelay(k + 1, () => 1));
    });
  });

  // Review, 2026-12-15: a caller with no signal (nothing can drop it) would
  // keep a failing place retrying all session.
  it('a lookup nobody can drop (no signal) gives up as failed after MAX_UNWATCHED_ATTEMPTS failures', async () => {
    vi.useFakeTimers();
    expect(MAX_UNWATCHED_ATTEMPTS).toBe(5);
    const fetchImpl = vi.fn(async () => res(503));
    expect(await settle(loadLandmarkRatings(lm, { fetchImpl }))).toEqual({ google: null, googleNoRating: false, failed: true });
    expect(fetchImpl).toHaveBeenCalledTimes(MAX_UNWATCHED_ATTEMPTS);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(fetchImpl).toHaveBeenCalledTimes(MAX_UNWATCHED_ATTEMPTS);
  });

  it('past MAX_UNWATCHED_ATTEMPTS a lookup a screen still wants (signal) keeps trying', async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted(Array.from({ length: 8 }, () => () => res(503)));
    const kept = loadLandmarkRatings(lm, { fetchImpl });
    const ctrl = new AbortController();
    const shown = loadLandmarkRatings(lm, { fetchImpl, signal: ctrl.signal });
    expect((await settle(shown)).google.rating).toBe(4.6);
    expect((await kept).google.rating).toBe(4.6);
    expect(fetchImpl).toHaveBeenCalledTimes(9);
  });

  it('backoffDelay doubles with jitter in its upper half, up to BACKOFF_MAX_MS', () => {
    expect(backoffDelay(1, () => 0)).toBe(1000);
    expect(backoffDelay(1, () => 1)).toBe(2000);
    expect(backoffDelay(3, () => 0)).toBe(4000);
    expect(backoffDelay(3, () => 1)).toBe(8000);
    expect(backoffDelay(30, () => 1)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelay(30, () => 0)).toBe(BACKOFF_MAX_MS / 2);
  });

  it('a lookup that never answers times out and is asked again', async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted([() => new Promise(() => {})]);
    const p = loadLandmarkRatings(lm, { fetchImpl });
    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS - 1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await settle(p)).google.rating).toBe(4.6);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("a 200 with no Google answer is asked again, no sooner than the server's retry hint", async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted([() => res(200, { sources: { google: null }, googleNoRating: false, googleRetryAfterMs: 10 * 60 * 1000 })]);
    const p = loadLandmarkRatings(lm, { fetchImpl });
    await vi.advanceTimersByTimeAsync(9 * 60 * 1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await settle(p)).google.rating).toBe(4.6);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('a genuine cap (burst limit, your daily limit, everyone\'s daily limit) pauses every lookup, then they all ask again', async () => {
    for (const [cap, pause] of [
      [BURST, BURST_PAUSE_MS],
      [USER_CAP, DAILY_CAP_PAUSE_MS],
      [GLOBAL_CAP, DAILY_CAP_PAUSE_MS],
    ]) {
      _resetLandmarkRatings();
      vi.useFakeTimers();
      const fetchImpl = scripted([cap]);
      const capped = loadLandmarkRatings(lm, { fetchImpl });
      await vi.advanceTimersByTimeAsync(1000);
      const other = vi.fn(async () => RATED(4.1, 9));
      const queued = loadLandmarkRatings({ id: 'x', regionId: 'philly' }, { fetchImpl: other });
      await vi.advanceTimersByTimeAsync(pause - 2000);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(other).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect((await queued).google.rating).toBe(4.1);
      expect((await capped).google.rating).toBe(4.6);
    }
  });

  it('a page that also asks for a place and then leaves never drops the lookup another screen still wants', async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted([() => res(503), () => res(503), () => res(503)]);
    // Three failures, so its next wait is several seconds.
    const keep = loadLandmarkRatings(lm, { fetchImpl });
    while (fetchImpl.mock.calls.length < 3) await vi.advanceTimersByTimeAsync(100);
    // A page asks for it too, then leaves: the kept lookup is unaffected.
    const ctrl = new AbortController();
    loadLandmarkRatings(lm, { fetchImpl, signal: ctrl.signal });
    ctrl.abort();
    await vi.advanceTimersByTimeAsync(1500);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect((await settle(keep)).google.rating).toBe(4.6);
  });

  it('a page you leave and come back to waits out the place\'s backoff instead of asking at once', async () => {
    vi.useFakeTimers();
    const fetchImpl = scripted([() => res(503), () => res(503), () => res(503)]);
    let ctrl = new AbortController();
    loadLandmarkRatings(lm, { fetchImpl, signal: ctrl.signal, priority: RATING_PRIORITY.page });
    while (fetchImpl.mock.calls.length < 3) await vi.advanceTimersByTimeAsync(100);
    ctrl.abort();
    ctrl = new AbortController();
    const back = loadLandmarkRatings(lm, { fetchImpl, signal: ctrl.signal, priority: RATING_PRIORITY.page });
    await vi.advanceTimersByTimeAsync(1500);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect((await settle(back)).google.rating).toBe(4.6);
  });
});

// Owner, 2026-12-08: the page on screen must never queue behind other work.
describe('which lookup goes first', () => {
  // A fetch that holds every call until release(); `order` lists the ids in
  // the order they reached the server.
  function held() {
    const order = [];
    const waiting = [];
    const fetchImpl = vi.fn((url) => {
      order.push(new URLSearchParams(url.split('?')[1]).get('id'));
      return new Promise((r) => waiting.push(() => r({ ok: true, status: 200, json: async () => ({ sources: { google: { rating: 4, count: 1 } } }) })));
    });
    // Lets every call through, the ones that start meanwhile too.
    const release = async () => {
      do {
        while (waiting.length) waiting.shift()();
        for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
      } while (waiting.length);
    };
    return { order, fetchImpl, release };
  }
  const place = (id) => ({ id, regionId: 'miami' });
  const tick = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  it("the page on screen, then the next page, go ahead of Popular's ranking asked before them", async () => {
    const { order, fetchImpl, release } = held();
    // Popular's 30 lookups: MAX_CONCURRENT run, the rest wait.
    const top = Array.from({ length: 30 }, (_, i) => place(`top${i}`));
    top.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    loadLandmarkRatings(place('next1'), { fetchImpl, priority: RATING_PRIORITY.nextPage });
    loadLandmarkRatings(place('page1'), { fetchImpl, priority: RATING_PRIORITY.page });
    loadLandmarkRatings(place('page2'), { fetchImpl, priority: RATING_PRIORITY.page });
    await tick();
    expect(order).toHaveLength(MAX_CONCURRENT);
    await release();
    expect(order.slice(MAX_CONCURRENT, MAX_CONCURRENT + 3)).toEqual(['page1', 'page2', 'next1']);
    expect(order.slice(MAX_CONCURRENT + 3)).toEqual(top.slice(MAX_CONCURRENT).map((l) => l.id));
  });

  it('a place Popular is still waiting on moves up when the page asks for it, as one shared call', async () => {
    const { order, fetchImpl, release } = held();
    const top = Array.from({ length: 30 }, (_, i) => place(`top${i}`));
    top.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    const shared = loadLandmarkRatings(place('top29'), { fetchImpl, priority: RATING_PRIORITY.page });
    await tick();
    await release();
    expect(order[MAX_CONCURRENT]).toBe('top29');
    expect(order.filter((id) => id === 'top29')).toHaveLength(1);
    expect((await shared).google.rating).toBe(4);
  });

  it("a page you leave drops its lookups that haven't started; ones another screen wants still run", async () => {
    const { order, fetchImpl, release } = held();
    const busy = Array.from({ length: MAX_CONCURRENT }, (_, i) => place(`busy${i}`));
    busy.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    const ctrl = new AbortController();
    const left = loadLandmarkRatings(place('left'), { fetchImpl, priority: RATING_PRIORITY.page, signal: ctrl.signal });
    loadLandmarkRatings(place('both'), { fetchImpl, priority: RATING_PRIORITY.page, signal: ctrl.signal });
    loadLandmarkRatings(place('both'), { fetchImpl });
    ctrl.abort();
    expect((await left).failed).toBe(true);
    // Asked again later, it's a fresh lookup, not the dropped one.
    const again = loadLandmarkRatings(place('left'), { fetchImpl, priority: RATING_PRIORITY.page });
    await tick();
    await release();
    expect(order.slice(MAX_CONCURRENT)).toEqual(['both', 'left']);
    expect((await again).google.rating).toBe(4);
  });

  it('at most 6 lookups run at once (2026-12-15: 24 at once overran the server)', async () => {
    expect(MAX_CONCURRENT).toBe(6);
    const { order, fetchImpl, release } = held();
    const many = Array.from({ length: 20 }, (_, i) => place(`p${i}`));
    many.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    await tick();
    expect(order).toHaveLength(6);
    await release();
    expect(order).toHaveLength(20);
  });
});

describe('loadLandmarkRatingsBatch (the planner\'s Reviews order)', () => {
  const places = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, regionId: 'philly', name: `P${i}`, lat: 40, lng: -75 }));
  const batchAnswer = (ids, extra = {}) =>
    res(200, { ratings: Object.fromEntries(ids.map((id, i) => [`philly/${id}`, { google: { rating: 4.5, count: 100 + i }, googleNoRating: false }])), ...extra });

  it('one POST for every place not answered yet; answers are kept in memory, so the cards make no second call', async () => {
    const list = places(3);
    await loadLandmarkRatings(list[0], { fetchImpl: ok({ google: { rating: 4, count: 7 } }) });
    const fetchImpl = vi.fn(async () => batchAnswer(['p1', 'p2']));
    const { answers, signedOut, message } = await loadLandmarkRatingsBatch(list, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/landmark-ratings');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body).items.map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(Object.keys(answers).sort()).toEqual(['p0', 'p1', 'p2']);
    expect(answers.p2.google.count).toBe(101);
    expect(signedOut).toBe(false);
    expect(message).toBe('');
    const card = vi.fn();
    expect((await loadLandmarkRatings(list[2], { fetchImpl: card })).google.count).toBe(101);
    expect(card).not.toHaveBeenCalled();
  });

  it('a card asking while the batch runs shares it instead of a second call', async () => {
    const list = places(2);
    let release;
    const fetchImpl = vi.fn(
      () =>
        new Promise((r) => {
          release = () => r(batchAnswer(['p0', 'p1']));
        })
    );
    const batch = loadLandmarkRatingsBatch(list, { fetchImpl });
    await Promise.resolve();
    await Promise.resolve();
    const card = vi.fn();
    const line = loadLandmarkRatings(list[1], { fetchImpl: card });
    release();
    await batch;
    expect((await line).google.count).toBe(101);
    expect(card).not.toHaveBeenCalled();
  });

  it('a partial answer and a limit: what came back counts, the limit is in plain words, failures are not kept', async () => {
    const list = places(3);
    const fetchImpl = vi.fn(async () =>
      res(200, {
        ratings: { 'philly/p0': { google: { rating: 4.1, count: 9 }, googleNoRating: false }, 'philly/p1': { google: null, googleNoRating: false } },
        limited: { kind: 'burst', error: 'Too many Google review lookups in a row. Try Reviews again in a few minutes.' },
      })
    );
    const { answers, message } = await loadLandmarkRatingsBatch(list, { fetchImpl });
    expect(Object.keys(answers)).toEqual(['p0']);
    expect(message).toBe('Too many Google review lookups in a row. Try Reviews again in a few minutes.');
    // p1 failed, so the next batch asks it again.
    const again = vi.fn(async () => batchAnswer([]));
    await loadLandmarkRatingsBatch(list, { fetchImpl: again });
    expect(JSON.parse(again.mock.calls[0][1].body).items.map((x) => x.id)).toEqual(['p1', 'p2']);
  });

  it('a 429 shows its words; a failed request says it didn\'t load; signed out asks nothing', async () => {
    const capped = await loadLandmarkRatingsBatch(places(2), { fetchImpl: vi.fn(async () => res(429, { code: 'daily-limit', error: "You've hit today's limit for Google review lookups." })) });
    expect(capped.message).toBe("You've hit today's limit for Google review lookups.");
    expect((await loadLandmarkRatingsBatch(places(2), { fetchImpl: vi.fn(async () => res(500)) })).message).toBe(BATCH_FAILED_TEXT);
    expect(
      (
        await loadLandmarkRatingsBatch(places(2), {
          fetchImpl: vi.fn(async () => {
            throw new Error('offline');
          }),
        })
      ).message
    ).toBe(BATCH_FAILED_TEXT);
    headers = {};
    const fetchImpl = vi.fn();
    expect(await loadLandmarkRatingsBatch(places(2), { fetchImpl })).toEqual({ answers: {}, signedOut: true, message: '' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(BATCH_FAILED_TEXT).not.toMatch(/[—!]/);
  });

  // The itinerary's preload (owner, 2026-12-24) starts the batch as the stop
  // cards mount; a card asking while the batch waits on the sign-in token
  // rides it, and signed out it still gets its answer (nothing stuck).
  it('signed out: a card asking while the batch waits on sign-in resolves signed out, with no call', async () => {
    headers = {};
    let release;
    authGate = new Promise((r) => (release = r));
    const fetchImpl = vi.fn();
    const batch = loadLandmarkRatingsBatch(places(1), { fetchImpl });
    const card = vi.fn();
    const line = loadLandmarkRatings(places(1)[0], { fetchImpl: card });
    release();
    expect(await batch).toEqual({ answers: {}, signedOut: true, message: '' });
    expect(await line).toEqual({ google: null, googleNoRating: false, signedOut: true });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(card).not.toHaveBeenCalled();
  });

  it('signed in: a card asking while the batch waits on sign-in rides the batch, no second call', async () => {
    let release;
    authGate = new Promise((r) => (release = r));
    const fetchImpl = vi.fn(async () => batchAnswer(['p0']));
    const batch = loadLandmarkRatingsBatch(places(1), { fetchImpl });
    const card = vi.fn();
    const line = loadLandmarkRatings(places(1)[0], { fetchImpl: card });
    release();
    await batch;
    expect((await line).google.count).toBe(100);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(card).not.toHaveBeenCalled();
  });
});
