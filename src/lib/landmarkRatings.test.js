import { describe, it, expect, vi, beforeEach } from 'vitest';

let headers = { Authorization: 'Bearer t' };
vi.mock('./apiAuth', () => ({ authHeaders: async () => headers }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

const { loadLandmarkRatings, _resetLandmarkRatings } = await import('./landmarkRatings');
const lm = { id: 'liberty-bell-center', regionId: 'philly' };
const ok = (sources) => vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ sources }) }));

beforeEach(() => {
  headers = { Authorization: 'Bearer t' };
  _resetLandmarkRatings();
});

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
  it('signed out resolves to no data; a server error or a network error resolve to no data marked failed', async () => {
    headers = {};
    const fetchImpl = ok({ google: { rating: 4 } });
    expect(await loadLandmarkRatings(lm, { fetchImpl })).toEqual({ google: null, googleNoRating: false });
    expect(fetchImpl).not.toHaveBeenCalled();
    headers = { Authorization: 'Bearer t' };
    const failed = { google: null, googleNoRating: false, failed: true };
    expect(await loadLandmarkRatings(lm, { fetchImpl: vi.fn(async () => ({ ok: false, status: 500 })) })).toEqual(failed);
    expect(await loadLandmarkRatings(lm, { detail: true, fetchImpl: vi.fn(async () => { throw new Error('offline'); }) })).toEqual(failed);
    // The server answered, but Google's lookup failed on its side.
    expect(await loadLandmarkRatings(lm, { fetchImpl: ok({ google: null }) })).toEqual(failed);
  });
  it('a pause after a 429 never blanks a place already answered; the rest resolve as failed', async () => {
    const other = { id: 'independence-hall', regionId: 'philly' };
    await loadLandmarkRatings(lm, { fetchImpl: ok({ google: { rating: 4.5, count: 10 } }) });
    await loadLandmarkRatings(other, { fetchImpl: vi.fn(async () => ({ ok: false, status: 429 })) });
    const fetchImpl = ok({ google: { rating: 3, count: 2 } });
    expect((await loadLandmarkRatings(lm, { fetchImpl })).google.rating).toBe(4.5);
    expect(await loadLandmarkRatings({ id: 'x', regionId: 'philly' }, { fetchImpl })).toEqual({ google: null, googleNoRating: false, failed: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('a card reuses the rating the place\'s page already loaded', async () => {
    await loadLandmarkRatings(lm, { detail: true, fetchImpl: ok({ google: { rating: 4.1, count: 9, snippets: [] } }) });
    const fetchImpl = ok({ google: { rating: 1, count: 1 } });
    expect((await loadLandmarkRatings(lm, { fetchImpl })).google.rating).toBe(4.1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
