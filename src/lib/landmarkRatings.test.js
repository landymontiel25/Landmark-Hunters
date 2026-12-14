import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let headers = { Authorization: 'Bearer t' };
vi.mock('./apiAuth', () => ({ authHeaders: async () => headers }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

const { loadLandmarkRatings, _resetLandmarkRatings, RATING_PRIORITY, MAX_RETRIES, MAX_WAIT_MS } = await import('./landmarkRatings');
const lm = { id: 'liberty-bell-center', regionId: 'philly' };
const ok = (sources) => vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ sources }) }));

beforeEach(() => {
  vi.useRealTimers();
  headers = { Authorization: 'Bearer t' };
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
  for (let i = 0; i < 50 && !done; i++) await vi.advanceTimersByTimeAsync(30 * 1000);
  return value;
}

describe('loadLandmarkRatings', () => {
  it('shares one request between two rows for the same landmark', async () => {
    const fetchImpl = ok({ google: { rating: 4 } });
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
  it('asks again when the last answer had no Google data (a failure is not remembered)', async () => {
    const fetchImpl = ok({ google: null });
    await loadLandmarkRatings(lm, { fetchImpl });
    await loadLandmarkRatings(lm, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('signed out resolves to no data marked signedOut (nothing asked); a server error or a network error resolve to no data marked failed once every try failed', async () => {
    headers = {};
    const fetchImpl = ok({ google: { rating: 4 } });
    expect(await loadLandmarkRatings(lm, { fetchImpl })).toEqual({ google: null, googleNoRating: false, signedOut: true });
    expect(fetchImpl).not.toHaveBeenCalled();
    headers = { Authorization: 'Bearer t' };
    vi.useFakeTimers();
    const failed = { google: null, googleNoRating: false, failed: true };
    const server = vi.fn(async () => ({ ok: false, status: 500 }));
    expect(await settle(loadLandmarkRatings(lm, { fetchImpl: server }))).toEqual(failed);
    expect(server).toHaveBeenCalledTimes(1 + MAX_RETRIES);
    const offline = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await settle(loadLandmarkRatings(lm, { detail: true, fetchImpl: offline }))).toEqual(failed);
    expect(offline).toHaveBeenCalledTimes(1 + MAX_RETRIES);
    // The server answered, but Google's lookup failed on its side: not asked
    // again now (the server waits out a failed search), and not remembered.
    const empty = ok({ google: null });
    expect(await settle(loadLandmarkRatings(lm, { fetchImpl: empty }))).toEqual(failed);
    expect(empty).toHaveBeenCalledTimes(1);
  });
  it('a 5xx or a network error is asked again once, after a short wait, and the real answer shows (2026-12-14)', async () => {
    expect(MAX_RETRIES).toBe(1);
    for (const first of [() => ({ ok: false, status: 502 }), () => { throw new Error('offline'); }]) {
      _resetLandmarkRatings();
      vi.useFakeTimers();
      let calls = 0;
      const fetchImpl = vi.fn(async () => {
        calls += 1;
        if (calls === 1) return first();
        return { ok: true, status: 200, json: async () => ({ sources: { google: { rating: 4.2, count: 8 } } }) };
      });
      const answer = await settle(loadLandmarkRatings(lm, { fetchImpl }));
      expect(answer.google.rating).toBe(4.2);
      expect(answer.failed).toBeUndefined();
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    }
  });
  it('a pause after a 429 never blanks a place already answered; one asked near its end waits it out and then asks (2026-12-14)', async () => {
    vi.useFakeTimers();
    const other = { id: 'independence-hall', regionId: 'philly' };
    await loadLandmarkRatings(lm, { fetchImpl: ok({ google: { rating: 4.5, count: 10 } }) });
    const limited = vi.fn(async () => ({ ok: false, status: 429 }));
    // The one that hit the 429 can't ask again within MAX_WAIT_MS (the pause
    // is a minute): it settles as failed at once, which shows nothing.
    const hit = loadLandmarkRatings(other, { fetchImpl: limited });
    await vi.advanceTimersByTimeAsync(0);
    expect((await hit).failed).toBe(true);
    expect(limited).toHaveBeenCalledTimes(1);
    const fetchImpl = ok({ google: { rating: 3, count: 2 } });
    expect((await loadLandmarkRatings(lm, { fetchImpl })).google.rating).toBe(4.5);
    // 50 s into the pause, a new lookup waits out the last 10 s, then asks.
    await vi.advanceTimersByTimeAsync(50 * 1000);
    let queued = null;
    loadLandmarkRatings({ id: 'x', regionId: 'philly' }, { fetchImpl }).then((v) => {
      queued = v;
    });
    await vi.advanceTimersByTimeAsync(5 * 1000);
    expect(queued).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6 * 1000);
    expect(queued?.google.rating).toBe(3);
  });
  it('never holds a placeholder past MAX_WAIT_MS: a lookup asked early in a pause settles as failed at once, and the next view asks fresh', async () => {
    vi.useFakeTimers();
    expect(MAX_WAIT_MS).toBe(20 * 1000);
    const hit = loadLandmarkRatings({ id: 'y', regionId: 'philly' }, { fetchImpl: vi.fn(async () => ({ ok: false, status: 429 })) });
    await vi.advanceTimersByTimeAsync(0);
    await hit;
    const fetchImpl = ok({ google: { rating: 4, count: 3 } });
    const answer = await loadLandmarkRatings(lm, { fetchImpl });
    expect(answer.failed).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(61 * 1000); // the pause ends
    expect((await loadLandmarkRatings(lm, { fetchImpl })).google.rating).toBe(4);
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
    // Popular's 30 lookups: 24 run, 6 wait.
    const top = Array.from({ length: 30 }, (_, i) => place(`top${i}`));
    top.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    loadLandmarkRatings(place('next1'), { fetchImpl, priority: RATING_PRIORITY.nextPage });
    loadLandmarkRatings(place('page1'), { fetchImpl, priority: RATING_PRIORITY.page });
    loadLandmarkRatings(place('page2'), { fetchImpl, priority: RATING_PRIORITY.page });
    await tick();
    expect(order).toHaveLength(24);
    await release();
    expect(order.slice(24, 27)).toEqual(['page1', 'page2', 'next1']);
    expect(order.slice(27)).toEqual(top.slice(24).map((l) => l.id));
  });

  it('a place Popular is still waiting on moves up when the page asks for it, as one shared call', async () => {
    const { order, fetchImpl, release } = held();
    const top = Array.from({ length: 30 }, (_, i) => place(`top${i}`));
    top.forEach((l) => loadLandmarkRatings(l, { fetchImpl }));
    const shared = loadLandmarkRatings(place('top29'), { fetchImpl, priority: RATING_PRIORITY.page });
    await tick();
    await release();
    expect(order[24]).toBe('top29');
    expect(order.filter((id) => id === 'top29')).toHaveLength(1);
    expect((await shared).google.rating).toBe(4);
  });

  it("a page you leave drops its lookups that haven't started; ones another screen wants still run", async () => {
    const { order, fetchImpl, release } = held();
    const busy = Array.from({ length: 24 }, (_, i) => place(`busy${i}`));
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
    expect(order.slice(24)).toEqual(['both', 'left']);
    expect((await again).google.rating).toBe(4);
  });
});
