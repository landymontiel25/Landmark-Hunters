import { describe, it, expect } from 'vitest';
import { ALL_BADGES } from './streaks';
import { badgeProgress, nextTier, progressText } from './badgeProgress';

const byId = (id) => ALL_BADGES.find((b) => b.id === id);

describe('badge progress', () => {
  it('fills the ring by how far along the count is', () => {
    expect(badgeProgress(byId('checkins-25'), { checkins: 10 })).toEqual({ count: 10, earned: false, pct: 0.4 });
    expect(badgeProgress(byId('checkins-5'), { checkins: 10 })).toEqual({ count: 10, earned: true, pct: 1 });
  });

  it('counts an earned date as earned even when the count has dropped', () => {
    expect(badgeProgress(byId('streak-7'), { streak: 0 }, { 'streak-7': { seconds: 1 } }).earned).toBe(true);
  });

  it('reads yes/no kinds as 1/0 and missing ones as 0', () => {
    expect(badgeProgress(byId('night-owl'), { nightOwl: true }).earned).toBe(true);
    expect(badgeProgress(byId('night-owl'), {}).pct).toBe(0);
    expect(progressText(byId('night-owl'), 0)).toBe('Not yet');
    expect(progressText(byId('checkins-25'), 12)).toBe('12 of 25 check-ins');
  });

  it('finds the next badge of the same kind', () => {
    expect(nextTier(byId('checkins-10')).id).toBe('checkins-25');
    expect(nextTier(byId('cartographer'))).toBeNull();
    expect(nextTier(byId('planner')).id).toBe('route-optimizer');
  });
});
