import { describe, it, expect } from 'vitest';
import { ASPECT_TALLY_LIMIT, ASPECT_WEIGHTS, tallyPlaceAspects, userAspectTally } from './aspectTally.js';

const keyOf = (r) => `${r.region}/${r.landmarkId}`;
const review = (landmarkId, lovedOrder = [], dislikedOrder = [], extra = {}) => ({ userId: 'u', landmarkId, region: 'milan', lovedOrder, dislikedOrder, ...extra });

describe('tallyPlaceAspects', () => {
  it('counts loved and disliked aspects per place', () => {
    const out = tallyPlaceAspects(
      [review('duomo', ['atmosphere', 'location'], ['price']), review('duomo', ['atmosphere'], []), review('brera', [], ['food'])],
      keyOf,
    );
    expect(out).toEqual({
      'milan/duomo': { n: 2, loved: { atmosphere: 2, location: 1 }, disliked: { price: 1 } },
      'milan/brera': { n: 1, loved: {}, disliked: { food: 1 } },
    });
  });

  it('dedupes ids within a review and ignores non-string ids', () => {
    const out = tallyPlaceAspects([review('duomo', ['food', 'food', 3, null, ''], ['price', { id: 'x' }, 'price'])], keyOf);
    expect(out['milan/duomo']).toEqual({ n: 1, loved: { food: 1 }, disliked: { price: 1 } });
  });

  it('skips reviews with no aspects, missing arrays or no key', () => {
    const out = tallyPlaceAspects(
      [review('duomo'), { landmarkId: 'duomo', region: 'milan' }, review('brera', [7, null]), null, review('navigli', ['food'])],
      (r) => (r.landmarkId === 'navigli' ? null : keyOf(r)),
    );
    expect(out).toEqual({});
  });

  it('keeps only the top places by n, up to the limit', () => {
    const reviews = [];
    for (let i = 0; i < 5; i++) for (let k = 0; k <= i; k++) reviews.push(review(`p${i}`, ['food']));
    const out = tallyPlaceAspects(reviews, keyOf, { limit: 2 });
    expect(Object.keys(out).sort()).toEqual(['milan/p3', 'milan/p4']);
    expect(out['milan/p4'].n).toBe(5);
  });

  it('defaults to a cap that keeps the doc well under 1 MB', () => {
    expect(ASPECT_TALLY_LIMIT).toBe(3000);
    const reviews = Array.from({ length: ASPECT_TALLY_LIMIT + 10 }, (_, i) => review(`p${i}`, ['atmosphere', 'location', 'food', 'price'], ['service', 'crowds', 'value', 'noise']));
    const out = tallyPlaceAspects(reviews, keyOf);
    expect(Object.keys(out)).toHaveLength(ASPECT_TALLY_LIMIT);
    expect(JSON.stringify(out).length).toBeLessThan(700000);
  });

  it('handles an empty or missing list', () => {
    expect(tallyPlaceAspects([], keyOf)).toEqual({});
    expect(tallyPlaceAspects(undefined, keyOf)).toEqual({});
  });
});

describe('userAspectTally', () => {
  it('weights aspects by tap order', () => {
    expect(ASPECT_WEIGHTS).toEqual([1, 0.75, 0.5, 0.25]);
    const out = userAspectTally([review('a', ['food', 'atmosphere', 'location', 'price'], ['service', 'crowds'])]);
    expect(out).toEqual({ n: 1, loved: { food: 1, atmosphere: 0.75, location: 0.5, price: 0.25 }, disliked: { service: 1, crowds: 0.75 } });
  });

  it('sums across reviews and accepts a map keyed by landmark id', () => {
    const out = userAspectTally({ a: review('a', ['food', 'price']), b: review('b', ['price']), c: review('c') });
    expect(out).toEqual({ n: 2, loved: { food: 1, price: 1.75 }, disliked: {} });
  });

  it('weights only the first tap of a repeated id and skips non-string ids', () => {
    const out = userAspectTally([review('a', ['food', 'food', 5, 'price'])]);
    expect(out.loved).toEqual({ food: 1, price: 0.75 });
  });

  it('ignores positions past the fourth', () => {
    const out = userAspectTally([review('a', ['a1', 'a2', 'a3', 'a4', 'a5'])]);
    expect(out.loved).toEqual({ a1: 1, a2: 0.75, a3: 0.5, a4: 0.25 });
  });

  it('returns an empty tally for nothing', () => {
    expect(userAspectTally(null)).toEqual({ n: 0, loved: {}, disliked: {} });
    expect(userAspectTally([review('a'), null])).toEqual({ n: 0, loved: {}, disliked: {} });
  });
});
