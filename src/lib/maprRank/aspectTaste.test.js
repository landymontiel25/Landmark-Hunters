import { describe, it, expect } from 'vitest';
import { aspectBoost } from './aspectTaste.js';
import {
  ASPECT_MAX_BOOST,
  ASPECT_MIN_PLACE_REVIEWS,
  ASPECT_FULL_CONFIDENCE_RATINGS,
  PLACE_COMMENT_CAP,
} from '../maprConstants.js';
import { WOULD_RETURN_DELTAS, WOULD_RETURN_WEIGHT } from '../tagScores.js';

const user = (n, loved = {}, disliked = {}) => ({ n, loved, disliked });
const place = (n, loved = {}, disliked = {}) => ({ n, loved, disliked });

// Loves the food (top tap), let down by service.
const foodie = user(ASPECT_FULL_CONFIDENCE_RATINGS, { food: 1, vibe: 0.5 }, { service: 1 });

describe('aspectBoost: nothing to go on', () => {
  it('is 0 when either side is missing or empty', () => {
    const p = place(5, { food: 5 });
    expect(aspectBoost(undefined, foodie)).toBe(0);
    expect(aspectBoost(null, foodie)).toBe(0);
    expect(aspectBoost(p, undefined)).toBe(0);
    expect(aspectBoost(p, null)).toBe(0);
    expect(aspectBoost(place(0), foodie)).toBe(0);
    expect(aspectBoost(p, user(0))).toBe(0);
    expect(aspectBoost(p, user(0, { food: 1 }))).toBe(0);
    expect(aspectBoost(p, user(5))).toBe(0);
    expect(aspectBoost({}, {})).toBe(0);
  });

  it(`is 0 when the place has fewer than ${ASPECT_MIN_PLACE_REVIEWS} reviews with aspects`, () => {
    expect(aspectBoost(place(ASPECT_MIN_PLACE_REVIEWS - 1, { food: 1 }), foodie)).toBe(0);
    expect(aspectBoost(place(ASPECT_MIN_PLACE_REVIEWS, { food: 2 }), foodie)).toBeGreaterThan(0);
  });

  it('is 0 when the place and user share no aspects', () => {
    expect(aspectBoost(place(4, { parking: 4 }, { price: 3 }), foodie)).toBe(0);
  });

  it('ignores junk counts and weights', () => {
    const p = place(4, { food: 'x', vibe: NaN }, { service: undefined });
    expect(aspectBoost(p, foodie)).toBe(0);
  });
});

describe('aspectBoost: direction', () => {
  const strong = place(5, { food: 5, vibe: 3 }); // strong where the user cares
  const neutral = place(5, { parking: 5 }, { price: 2 }); // nothing the user cares about
  const weakLetDown = place(5, {}, { service: 4 }); // weak where the user was let down

  it('ranks strong-in-loved > neutral > weak-in-let-down', () => {
    const a = aspectBoost(strong, foodie);
    const b = aspectBoost(neutral, foodie);
    const c = aspectBoost(weakLetDown, foodie);
    expect(a).toBeGreaterThan(0);
    expect(b).toBe(0);
    expect(c).toBeLessThan(0);
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
  });

  it('sinks a place weak in an aspect the user loved', () => {
    expect(aspectBoost(place(4, {}, { food: 4 }), foodie)).toBeLessThan(0);
  });

  it('does not reward being strong in a let-down aspect (only weakness counts)', () => {
    expect(aspectBoost(place(4, { service: 4 }), foodie)).toBe(0);
  });

  it('weighs a top-tapped aspect more than a lower one', () => {
    const u = user(ASPECT_FULL_CONFIDENCE_RATINGS, { food: 1, vibe: 0.25 });
    expect(aspectBoost(place(4, { food: 4 }), u)).toBeGreaterThan(aspectBoost(place(4, { vibe: 4 }), u));
  });

  it('is stronger the more of the place\'s reviewers agree', () => {
    expect(aspectBoost(place(4, { food: 4 }), foodie)).toBeGreaterThan(aspectBoost(place(4, { food: 2 }), foodie));
  });

  it('rounds to 0.1', () => {
    const v = aspectBoost(place(3, { food: 2, vibe: 1 }, { service: 1 }), foodie);
    expect(Math.round(v * 10) / 10).toBe(v);
  });
});

describe('aspectBoost: gets more personal as the user rates more', () => {
  const p = place(5, { food: 5 });
  it('grows with userTally.n up to full confidence, then holds', () => {
    const at = (n) => aspectBoost(p, user(n, { food: 1 }));
    const ns = [1, 2, 4, 7, ASPECT_FULL_CONFIDENCE_RATINGS];
    for (let i = 1; i < ns.length; i++) expect(at(ns[i])).toBeGreaterThan(at(ns[i - 1]));
    expect(at(ASPECT_FULL_CONFIDENCE_RATINGS * 3)).toBe(at(ASPECT_FULL_CONFIDENCE_RATINGS));
  });

  it('a negative grows too', () => {
    const q = place(5, {}, { service: 5 });
    expect(aspectBoost(q, user(2, {}, { service: 1 }))).toBeGreaterThan(
      aspectBoost(q, user(ASPECT_FULL_CONFIDENCE_RATINGS, {}, { service: 1 })),
    );
  });
});

describe('aspectBoost: bounded', () => {
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`a${i}`, 50]));
  const heavy = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`a${i}`, 1]));
  const big = user(1000, heavy, heavy);

  it(`never exceeds +/-${ASPECT_MAX_BOOST}`, () => {
    const hi = aspectBoost(place(50, many), big);
    const lo = aspectBoost(place(50, {}, many), big);
    expect(hi).toBeLessThanOrEqual(ASPECT_MAX_BOOST);
    expect(lo).toBeGreaterThanOrEqual(-ASPECT_MAX_BOOST);
    expect(hi).toBeGreaterThan(ASPECT_MAX_BOOST * 0.9);
    expect(lo).toBeLessThan(-ASPECT_MAX_BOOST * 0.9);
  });

  it('stays bounded even with counts larger than n', () => {
    const v = aspectBoost(place(2, { a0: 999 }), big);
    expect(Math.abs(v)).toBeLessThanOrEqual(ASPECT_MAX_BOOST);
  });
});

describe('weight order: come-back > aspects > comment', () => {
  it('max aspect boost is below a single "Yes!" come-back answer', () => {
    expect(ASPECT_MAX_BOOST).toBeLessThan(Math.abs(WOULD_RETURN_WEIGHT * WOULD_RETURN_DELTAS.yes));
  });

  it('max aspect boost is below a single "Never again" come-back answer', () => {
    expect(ASPECT_MAX_BOOST).toBeLessThan(Math.abs(WOULD_RETURN_WEIGHT * WOULD_RETURN_DELTAS['never-again']));
  });

  it('max aspect boost is above the place-level comment cap', () => {
    expect(ASPECT_MAX_BOOST).toBeGreaterThan(PLACE_COMMENT_CAP);
  });
});
