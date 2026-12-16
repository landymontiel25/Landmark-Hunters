// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const writes = [];
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  setDoc: async (ref, data, opts) => writes.push([ref, data, opts]),
  deleteField: () => '__delete__',
}));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./streaks', () => ({ dayKey: () => '2026-11-16' }));
const lib = await import('./firstItineraryBonus.js');

beforeEach(() => {
  localStorage.clear();
  writes.length = 0;
});

describe('the first itinerary bonus, client side', () => {
  it("celebrates only paid or held; a final answer is the server's ok", () => {
    expect(lib.bonusCelebrates({ ok: true, awarded: 100 })).toBe(true);
    expect(lib.bonusCelebrates({ ok: true, awarded: 0, held: true })).toBe(true);
    expect(lib.bonusCelebrates({ ok: true, awarded: 0, already: true })).toBe(false);
    expect(lib.bonusCelebrates({ ok: true, awarded: 0, reason: 'not-eligible' })).toBe(false);
    expect(lib.bonusCelebrates(null)).toBe(false);
    expect(lib.isFinalBonusAnswer({ ok: true, awarded: 0, reason: 'not-eligible' })).toBe(true);
    expect(lib.isFinalBonusAnswer({ ok: false, reason: 'no-trip' })).toBe(false);
    expect(lib.isFinalBonusAnswer(null)).toBe(false);
  });

  it('claims with the sign-in headers and gives up after its timeout', async () => {
    const fetchImpl = vi.fn(async (_url, opts) => {
      expect(opts.signal).toBeDefined();
      return { json: async () => ({ ok: true, awarded: 100 }) };
    });
    expect(await lib.claimFirstItineraryBonus({ fetchImpl })).toEqual({ ok: true, awarded: 100 });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/first-itinerary-bonus');
    const hung = (_u, opts) => new Promise((_r, reject) => opts.signal.addEventListener('abort', () => reject(new Error('timeout'))));
    expect(await lib.claimFirstItineraryBonus({ fetchImpl: hung, timeoutMs: 20 })).toBeNull();
    expect(lib.CLAIM_TIMEOUT_MS).toBe(8000);
  });

  it('a pending bonus is asked again on launch; the kept trip and marker go only on a final answer', async () => {
    expect(await lib.retryPendingFirstItineraryBonus('u', { claim: vi.fn() })).toBeNull();
    lib.markFirstItineraryPending('u');
    expect(await lib.retryPendingFirstItineraryBonus('u', { claim: async () => null })).toBeNull();
    expect(lib.firstItineraryPending('u')).toBe(true);
    expect(writes).toEqual([]);
    expect(await lib.retryPendingFirstItineraryBonus('u', { claim: async () => ({ ok: true, awarded: 100 }) })).toEqual({ ok: true, awarded: 100 });
    expect(lib.firstItineraryPending('u')).toBe(false);
    expect(writes).toEqual([['users/u', { firstItineraryTrip: '__delete__' }, { merge: true }]]);
  });

  it("'no-trip' three launches running gives up (no endless retry); a network failure never does", async () => {
    lib.markFirstItineraryPending('u');
    const noTrip = async () => ({ ok: false, awarded: 0, reason: 'no-trip' });
    for (let i = 0; i < 5; i += 1) await lib.retryPendingFirstItineraryBonus('u', { claim: async () => null });
    expect(lib.firstItineraryPending('u')).toBe(true);
    await lib.retryPendingFirstItineraryBonus('u', { claim: noTrip });
    await lib.retryPendingFirstItineraryBonus('u', { claim: noTrip });
    expect(lib.firstItineraryPending('u')).toBe(true);
    await lib.retryPendingFirstItineraryBonus('u', { claim: noTrip });
    expect(lib.NO_TRIP_GIVE_UP).toBe(3);
    expect(lib.firstItineraryPending('u')).toBe(false);
  });
});
