// @vitest-environment jsdom
// The server's total, and the itinerary celebration's hook (item 20).
import { describe, it, expect, vi } from 'vitest';

vi.mock('./leaderboard', () => ({ getUserStats: vi.fn(async () => ({ totalPoints: 1350 })) }));

import { bonusAmount, celebrateItinerary, serverTotalPoints, ITINERARY_CELEBRATE_EVENT } from './achievements';
import { getUserStats } from './leaderboard';

describe('serverTotalPoints', () => {
  it("is the server's total (getUserStats), read for the account", async () => {
    expect(await serverTotalPoints({ uid: 'me' })).toBe(1350);
    expect(getUserStats).toHaveBeenCalledWith('me');
  });
  it('is null for a guest, no account, or a failed read', async () => {
    expect(await serverTotalPoints({ uid: 'g', isAnonymous: true })).toBeNull();
    expect(await serverTotalPoints(null)).toBeNull();
    expect(await serverTotalPoints({ uid: 'me' }, { getStats: async () => Promise.reject(new Error('offline')) })).toBeNull();
    expect(await serverTotalPoints({ uid: 'me' }, { getStats: async () => ({}) })).toBeNull();
  });
});

describe('celebrateItinerary', () => {
  it('announces the itinerary with its kind, city, stops and points when known', () => {
    const heard = [];
    const on = (e) => heard.push(e.detail);
    window.addEventListener(ITINERARY_CELEBRATE_EVENT, on);
    celebrateItinerary({ kind: 'solo', regionId: 'parkcity', cityName: 'Park City', stops: [{ id: 'a' }, null, { id: 'b' }] });
    celebrateItinerary({ kind: 'group', regionId: 'miami', stops: 4, awarded: 100 });
    window.removeEventListener(ITINERARY_CELEBRATE_EVENT, on);
    expect(heard[0]).toEqual({ kind: 'solo', regionId: 'parkcity', cityName: 'Park City', stops: [{ id: 'a' }, { id: 'b' }], stopCount: 2, awarded: null });
    expect(heard[1]).toMatchObject({ kind: 'group', stopCount: 4, awarded: 100 });
  });

  it("reads what the server paid from the bonus event's answer (item 19)", () => {
    expect(bonusAmount({ ok: true, awarded: 100 })).toBe(100);
    // Held, the day's limit, or not the server's yes: nothing paid.
    expect(bonusAmount({ ok: true, awarded: 0, held: true })).toBeNull();
    expect(bonusAmount({ ok: true, awarded: 0, reason: 'daily-limit' })).toBeNull();
    expect(bonusAmount({ awarded: 100 })).toBeNull();
    expect(bonusAmount(null)).toBeNull();
  });

  it('uses the same event name as the bonus', async () => {
    const { ITINERARY_BONUS_EVENT: fromBonus } = await import('./itineraryBonus');
    const { ITINERARY_BONUS_EVENT } = await import('./achievements');
    expect(ITINERARY_BONUS_EVENT).toBe(fromBonus);
  });
});
