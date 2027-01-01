import { describe, it, expect } from 'vitest';
import { learnedSinceReset, reviewsSinceReset, removedKindsOf, savedAtMs, TASTE_USER_FIELDS } from './tasteFields';
import { tasteKindAffinity } from './placeKinds';

const RESET = Date.UTC(2026, 11, 1);
const before = { seconds: (RESET - 86400000) / 1000 };
const after = { seconds: (RESET + 86400000) / 1000 };
const pizza = (id, updatedAt) => ({ landmarkId: id, landmarkName: `${id} Pizza`, categories: ['food'], ratingTier: 'highly-recommend', wouldReturn: 'yes', updatedAt });

describe('what Mapr learned, after a reset or a correction (pre-launch, 2026-12-31)', () => {
  it('reads the save time from a Firestore or plain timestamp', () => {
    expect(savedAtMs({ updatedAt: after })).toBe(RESET + 86400000);
    expect(savedAtMs({ updatedAt: { toMillis: () => 5 } })).toBe(5);
    expect(savedAtMs({ ratedAt: 7 })).toBe(7);
    expect(savedAtMs({})).toBeNull();
  });

  it('drops ratings saved before the reset, keeps later ones and undated ones', () => {
    expect(learnedSinceReset({ updatedAt: before }, RESET)).toBe(false);
    expect(learnedSinceReset({ updatedAt: after }, RESET)).toBe(true);
    expect(learnedSinceReset({}, RESET)).toBe(true);
    expect(learnedSinceReset({ updatedAt: before }, undefined)).toBe(true);
    const map = { a: pizza('a', before), b: pizza('b', after) };
    expect(Object.keys(reviewsSinceReset(map, RESET))).toEqual(['b']);
    expect(reviewsSinceReset(Object.values(map), RESET).map((r) => r.landmarkId)).toEqual(['b']);
  });

  it('every Mapr surface (tasteKindAffinity) forgets old ratings and removed kinds', () => {
    const reviews = { a: pizza('a', before) };
    const found = (r) => ({ name: r.landmarkName, categories: r.categories });
    expect(tasteKindAffinity(reviews, found, {}).pizza).toBeGreaterThan(0);
    expect(tasteKindAffinity(reviews, found, { tasteResetAt: RESET }).pizza).toBeUndefined();
    expect(tasteKindAffinity({ b: pizza('b', after) }, found, { tasteRemovedKinds: ['pizza'] }).pizza).toBeUndefined();
    expect([...removedKindsOf({ tasteRemovedKinds: ['pizza', 3] })]).toEqual(['pizza']);
  });

  it('a reset names every taste field, and never ratings or points', () => {
    expect(TASTE_USER_FIELDS).toEqual(expect.arrayContaining(['tagScores', 'tagCounts', 'tasteBaseline', 'swipeAnswers', 'tasteIntro', 'tasteRemovedKinds']));
    for (const f of ['totalPoints', 'username', 'reviews', 'bonusPoints']) expect(TASTE_USER_FIELDS).not.toContain(f);
  });
});
