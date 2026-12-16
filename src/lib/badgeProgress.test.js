import { describe, it, expect } from 'vitest';
import { ALL_BADGES } from './streaks';
import { badgeProgress, nextTier, progressText } from './badgeProgress';

const byId = (id) => ALL_BADGES.find((b) => b.id === id);

describe('badge progress', () => {
  it('fills the ring by how far along the count is', () => {
    expect(badgeProgress(byId('rank-4'), { landmarks: 10 })).toEqual({ count: 10, earned: false, pct: 0.5 });
    expect(badgeProgress(byId('rank-2'), { landmarks: 10 })).toEqual({ count: 10, earned: true, pct: 1 });
  });

  it('counts an earned date as earned even when the count has dropped', () => {
    expect(badgeProgress(byId('streak-7'), { streak: 0 }, { 'streak-7': { seconds: 1 } }).earned).toBe(true);
  });

  it('reads yes/no kinds as 1/0 and missing ones as 0', () => {
    expect(badgeProgress(byId('night-owl'), { nightOwl: true }).earned).toBe(true);
    expect(badgeProgress(byId('night-owl'), {}).pct).toBe(0);
    expect(progressText(byId('night-owl'), 0)).toBe('Not yet');
    expect(progressText(byId('rank-4'), 12)).toBe('12 of 20 landmarks visited');
  });

  it('finds the next badge of the same kind', () => {
    expect(nextTier(byId('rank-7')).id).toBe('rank-8');
    expect(nextTier(byId('rank-20'))).toBeNull();
    expect(nextTier(byId('planner')).id).toBe('route-optimizer');
  });
});
