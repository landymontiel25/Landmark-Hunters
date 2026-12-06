import { describe, it, expect } from 'vitest';
import { clampAspectBoost, placeAspectBoost, placeKey } from './placeKey.js';
import { aspectScorer } from './surfaces.js';
import { summaryScorer } from '../../../api/_lib/maprChatRanking.js';

describe('placeKey', () => {
  it('is "<canonical region>/<id>", the nightly job\'s key', () => {
    expect(placeKey('milan', 'a')).toBe('milan/a');
    expect(placeKey(null, 'a')).toBeNull();
    expect(placeKey('milan', '')).toBeNull();
    // Legacy ids map to the current one (regions.js canonicalLandmarkId).
    expect(placeKey('san-francisco', 'the-battery')).toBe('san-francisco/the-battery-sf');
  });
});

describe('clampAspectBoost: aspects never lift a kind the user turned against', () => {
  it('keeps the boost when the kind boost is >= 0', () => {
    expect(clampAspectBoost(8, 0)).toBe(8);
    expect(clampAspectBoost(8, 6)).toBe(8);
    expect(clampAspectBoost(-3, 0)).toBe(-3);
  });
  it('clamps it when the user turned against the kind (blocked), even with the kind boost at 0 or above', () => {
    expect(clampAspectBoost(8, 0, true)).toBe(0);
    expect(clampAspectBoost(8, 4, true)).toBe(0);
    expect(clampAspectBoost(-3, 4, true)).toBe(-3);
    expect(clampAspectBoost(8, 0, false)).toBe(8);
  });
  it('clamps it to min(boost, 0) when the kind boost is negative', () => {
    expect(clampAspectBoost(8, -2)).toBe(0);
    expect(clampAspectBoost(-3, -2)).toBe(-3);
    expect(clampAspectBoost(0, -8)).toBe(0);
  });

  const aspects = { 'milan/b': { n: 4, loved: { food: 4 }, disliked: {} } };
  const place = { id: 'b', regionId: 'milan', categories: ['food'] };
  const userTally = { n: 10, loved: { food: 10 }, disliked: {} };
  it('placeAspectBoost applies it', () => {
    expect(placeAspectBoost(aspects, place, userTally)).toBeGreaterThan(0);
    expect(placeAspectBoost(aspects, place, userTally, -2)).toBe(0);
    expect(placeAspectBoost(aspects, place, userTally, 0, true)).toBe(0);
  });

  it('every scorer applies the same clamp (aspectScorer, Mapr chat)', () => {
    const steak = { id: 'b', regionId: 'milan', name: 'Bistecca Steakhouse', categories: ['food'] };
    const reviews = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`r${i}`, { landmarkId: `r${i}`, region: 'milan', ratingTier: 'worth-trying', lovedOrder: ['food'] }]));
    const never = { ...reviews, s: { landmarkId: 's', region: 'milan', ratingTier: 'highly-recommend', wouldReturn: 'never-again', landmarkName: 'Old Steakhouse', categories: ['food'] } };
    expect(aspectScorer({ aspects, myReviews: reviews })(steak)).toBeGreaterThan(0);
    expect(aspectScorer({ aspects, myReviews: never })(steak)).toBe(0);
    // "Worth trying" + "Probably not": kind boost 0, come-back -1, no lift.
    const probablyNot = { ...reviews, s: { landmarkId: 's', region: 'milan', ratingTier: 'worth-trying', wouldReturn: 'probably-not', landmarkName: 'Old Steakhouse', categories: ['food'] } };
    expect(aspectScorer({ aspects, myReviews: probablyNot })(steak)).toBe(0);
    expect(summaryScorer({ all: { food: 5 } }, null, { aspects, myReviews: probablyNot })(steak)).toBe(5);
    // A "Yes!" steakhouse still lifts.
    const yes = { ...reviews, s: { ...probablyNot.s, wouldReturn: 'yes' } };
    expect(aspectScorer({ aspects, myReviews: yes })(steak)).toBeGreaterThan(0);
    // "Never again" is absolute: two Yes! steakhouses don't undo it.
    const steakhouse = (id, wouldReturn) => ({ landmarkId: id, region: 'milan', ratingTier: 'highly-recommend', wouldReturn, landmarkName: `Steakhouse ${id}`, categories: ['food'] });
    const mixed = { ...reviews, y1: steakhouse('y1', 'yes'), y2: steakhouse('y2', 'yes'), n1: steakhouse('n1', 'never-again') };
    expect(aspectScorer({ aspects, myReviews: mixed })(steak)).toBe(0);
    expect(aspectScorer({ aspects, myReviews: reviews, affinity: { steakhouse: -1 } })(steak)).toBe(0);
    // Mapr chat: tag 5 + kind -2 (one affinity point x KIND_POINTS), no aspect lift.
    expect(summaryScorer({ all: { food: 5 } }, { steakhouse: -1 }, { aspects, myReviews: never })(steak)).toBe(3);
    expect(summaryScorer({ all: { food: 5 } }, null, { aspects, myReviews: reviews })(steak)).toBeGreaterThan(5);
  });
});
