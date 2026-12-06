import { describe, it, expect, vi } from 'vitest';
import { rankPlaces, aspectScorer } from '../../lib/maprRank/surfaces.js';

vi.mock('../../lib/AuthContext', () => ({ useAuth: () => ({}) }));
const { similarScoreOf } = await import('./useMapPicks');

// "Because you liked X": similarity orders the row, the rating aspects only
// break near-ties (at most +-0.1).
describe('Because you liked row: aspect tie-break', () => {
  const aspects = { 'milan/b': { n: 4, loved: { food: 4 }, disliked: {} }, 'milan/c': { n: 4, loved: { food: 4 }, disliked: {} } };
  const myReviews = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`r${i}`, { landmarkId: `r${i}`, region: 'milan', ratingTier: 'worth-trying', lovedOrder: ['food'] }]));
  const place = (id, similarity) => ({ id, regionId: 'milan', categories: ['food'], similarity });
  const fit = similarScoreOf(aspectScorer({ aspects, myReviews }));

  it('adds at most 0.1', () => {
    const boost = fit(place('b', 0.5)) - 0.5;
    expect(boost).toBeGreaterThan(0);
    expect(boost).toBeLessThanOrEqual(0.1);
    expect(fit(place('a', 0.5))).toBe(0.5);
    expect(similarScoreOf(() => 0)(place('a', 0.4))).toBe(0.4);
  });

  it('breaks a near-tie but never beats a clearly more similar place', () => {
    const order = (places) => rankPlaces({ places, uid: 'u1', scoreOf: fit }).ranked.map((p) => p.id);
    expect(order([place('a', 0.6), place('b', 0.58)])).toEqual(['b', 'a']);
    expect(order([place('a', 0.9), place('c', 0.5)])).toEqual(['a', 'c']);
  });
});
