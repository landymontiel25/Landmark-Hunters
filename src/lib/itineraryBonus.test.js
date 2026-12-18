// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
const lib = await import('./itineraryBonus.js');

const paid = { ok: true, awarded: 100, held: false, already: false, reason: null };

describe('the itinerary bonus, client side', () => {
  it('shows the server amount, a note for held or the day limit, nothing otherwise', () => {
    expect(lib.itineraryBonusNotice(paid)).toEqual({ pop: 100 });
    expect(lib.itineraryBonusNotice({ ok: true, awarded: 0, held: true })).toEqual({ note: lib.ITINERARY_BONUS_COPY.held });
    expect(lib.itineraryBonusNotice({ ok: true, awarded: 0, reason: 'daily-limit' })).toEqual({
      note: "You've earned itinerary points 3 times today. Plan more tomorrow for more points.",
    });
    for (const out of [{ ok: true, awarded: 0, already: true, reason: 'already' }, { ok: true, awarded: 0, reason: 'too-few-stops' }, { ok: false }, null]) {
      expect(lib.itineraryBonusNotice(out)).toBeNull();
    }
  });

  it('words: contractions, no em or en dashes, no exclamation marks', () => {
    const words = [lib.ITINERARY_BONUS_COPY.points(100), lib.ITINERARY_BONUS_COPY.label, lib.ITINERARY_BONUS_COPY.dailyLimit, lib.ITINERARY_BONUS_COPY.held, lib.ITINERARY_BONUS_COPY.heldUnverified].join(' ');
    expect(words).not.toMatch(/[–—!]/);
    expect(lib.ITINERARY_BONUS_COPY.points(100)).toBe('+100 points');
  });

  it('asks the server with the sign-in headers', async () => {
    const fetchImpl = vi.fn(async () => ({ json: async () => paid }));
    expect(await lib.claimItineraryBonus({ kind: 'solo', regionId: 'miami', stopIds: ['a', 'b'] }, { fetchImpl })).toEqual(paid);
    const [url, opts] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/itinerary-bonus');
    expect(opts.headers.Authorization).toBe('Bearer t');
    expect(JSON.parse(opts.body)).toEqual({ kind: 'solo', regionId: 'miami', stopIds: ['a', 'b'] });
    expect(await lib.claimItineraryBonus({}, { fetchImpl: async () => Promise.reject(new Error('offline')) })).toBeNull();
  });

  it('after points: the pop event and the streak close; nothing shown or closed for 0', async () => {
    const seen = [];
    const on = (e) => seen.push(e.detail);
    window.addEventListener(lib.ITINERARY_BONUS_EVENT, on);
    const closeDay = vi.fn();
    await lib.claimItineraryBonusAndTell({}, { claim: async () => paid, closeDay });
    expect(seen).toEqual([paid]);
    expect(closeDay).toHaveBeenCalledTimes(1);
    await lib.claimItineraryBonusAndTell({}, { claim: async () => ({ ok: true, awarded: 0, already: true, reason: 'already' }), closeDay });
    await lib.claimItineraryBonusAndTell({}, { claim: async () => null, closeDay });
    expect(seen).toHaveLength(1);
    expect(closeDay).toHaveBeenCalledTimes(1);
    window.removeEventListener(lib.ITINERARY_BONUS_EVENT, on);
  });

  it('a solo itinerary asks only signed in with 2 or more different stops', async () => {
    const claim = vi.fn(async () => paid);
    const closeDay = vi.fn();
    expect(await lib.claimSoloItineraryBonus({ uid: null, regionId: 'miami', stopIds: ['a', 'b'] }, { claim, closeDay })).toBeNull();
    expect(await lib.claimSoloItineraryBonus({ uid: 'u', regionId: 'miami', stopIds: ['a', 'a'] }, { claim, closeDay })).toBeNull();
    expect(claim).not.toHaveBeenCalled();
    await lib.claimSoloItineraryBonus({ uid: 'u', regionId: 'miami', stopIds: ['a', 'b', 'a'] }, { claim, closeDay });
    expect(claim).toHaveBeenCalledWith({ kind: 'solo', regionId: 'miami', stopIds: ['a', 'b'] });
  });

  it('a group trip asks only once a friend joined, from any member, under a day old, with 2 or more stops, until a last word', async () => {
    const claim = vi.fn(async () => ({ ok: true, awarded: 0, already: true, reason: 'already' }));
    const opts = { claim, closeDay: vi.fn() };
    const now = Date.now();
    const trip = (over = {}) => ({ id: `g${Math.random().toString(36).slice(2)}`, ownerUid: 'u', memberUids: ['u', 'pal'], landmarkIds: ['a', 'b'], createdAt: { toMillis: () => now - 1000 }, ...over });
    // Alone on it (no friend joined): never asks.
    expect(await lib.claimGroupItineraryBonus({ uid: 'u', trip: trip({ memberUids: ['u'] }) }, opts)).toBeNull();
    // Not on it, too old, too few stops.
    expect(await lib.claimGroupItineraryBonus({ uid: 'x', trip: trip() }, opts)).toBeNull();
    expect(await lib.claimGroupItineraryBonus({ uid: 'u', trip: trip({ createdAt: { toMillis: () => now - 25 * 3600 * 1000 } }) }, opts)).toBeNull();
    expect(await lib.claimGroupItineraryBonus({ uid: 'u', trip: trip({ landmarkIds: ['a'] }) }, opts)).toBeNull();
    expect(claim).not.toHaveBeenCalled();
    const t = trip();
    await lib.claimGroupItineraryBonus({ uid: 'u', trip: t }, opts);
    expect(claim).toHaveBeenCalledWith({ kind: 'group', groupTripId: t.id });
    await lib.claimGroupItineraryBonus({ uid: 'u', trip: t, landmarkIds: ['a', 'b', 'c'] }, opts);
    expect(claim).toHaveBeenCalledTimes(1);
    // The friend who just accepted asks, before the trip doc shows them.
    await lib.claimGroupItineraryBonus({ uid: 'pal', trip: trip({ memberUids: ['u'] }), joinedUid: 'pal' }, opts);
    expect(claim).toHaveBeenCalledTimes(2);
    // 'no-member' isn't a last word: asked again later.
    const open = vi.fn(async () => ({ ok: true, awarded: 0, reason: 'no-member' }));
    const t2 = trip();
    await lib.claimGroupItineraryBonus({ uid: 'u', trip: t2 }, { claim: open, closeDay: vi.fn() });
    await lib.claimGroupItineraryBonus({ uid: 'u', trip: t2 }, { claim: open, closeDay: vi.fn() });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('an unverified account hears how to get its held points', () => {
    expect(lib.itineraryBonusNotice({ ok: true, awarded: 0, held: true, holdReason: 'unverified' })).toEqual({ note: 'Your 100 points are waiting. Verify your email to get them.' });
  });
});
