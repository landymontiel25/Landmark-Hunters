import { describe, it, expect } from 'vitest';
import { getLandmark, getRegion } from '../data/regions';
import { MIN_RATINGS_FOR_PICKS, picksUnlocked, rankNearbyCandidates } from './nearbyPicks';
import { ASPECT_MAX_BOOST } from './maprConstants.js';

// "What made it great?" / "What let it down?" on the Map sheet's picks
// (maprRank/aspectTaste.js through rankNearbyCandidates).
const ORIGIN = getRegion('villanova').center;
const NOW = Date.now();
// Every Villanova food place scores the same on taste, so distance and the
// boosts decide: Campus Corner (closest) leads The Grog Grill (a bar) by
// under 2 points.
const profile = { tagScores: { villanova: { food: 20 } }, tagScoresAt: { villanova: { food: NOW } } };
// Everyone who rated The Grog Grill loved its atmosphere.
const models = { aspects: { 'villanova/the-grog-grill': { n: 5, loved: { atmosphere: 5 }, disliked: {} } } };
// n reviews elsewhere (no kind of place), each loving atmosphere first.
const lovesAtmosphere = (n) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`elsewhere-${i}`, { landmarkId: `elsewhere-${i}`, region: 'philly', ratingTier: 'worth-trying', lovedOrder: ['atmosphere'], dislikedOrder: [] }]));
const order = (args) => rankNearbyCandidates({ profile, origin: ORIGIN, miles: 5, now: NOW, ...args }).usual.map((p) => p.id);
const grog = (args) => rankNearbyCandidates({ profile, origin: ORIGIN, miles: 5, now: NOW, ...args }).usual.find((p) => p.id === 'the-grog-grill');

describe('rating aspects on the Map picks', () => {
  it('without the aspects doc the order is unchanged', () => {
    const myReviews = lovesAtmosphere(10);
    expect(order({ myReviews, models: { aspects: {} } })).toEqual(order({ myReviews }));
    expect(order({ myReviews })[0]).toBe('campus-corner');
  });

  it('the order flips as the user rates more places with aspects', () => {
    // One rating: little confidence yet, Campus Corner stays first.
    const one = order({ myReviews: lovesAtmosphere(1), models });
    expect(one[0]).toBe('campus-corner');
    expect(one.indexOf('the-grog-grill')).toBeGreaterThan(0);
    // Ten: full weight, the place strong in what they love leads.
    expect(order({ myReviews: lovesAtmosphere(10), models })[0]).toBe('the-grog-grill');
    // And the boost itself grows with them, capped at ASPECT_MAX_BOOST.
    const base = grog({ myReviews: lovesAtmosphere(10) }).tagScore;
    const b1 = grog({ myReviews: lovesAtmosphere(1), models }).tagScore - base;
    const b10 = grog({ myReviews: lovesAtmosphere(10), models }).tagScore - base;
    expect(b1).toBeGreaterThan(0);
    expect(b10).toBeGreaterThan(b1);
    expect(b10).toBeLessThanOrEqual(ASPECT_MAX_BOOST);
  });

  // A bar rated elsewhere with a come-back answer; The Grog Grill is a bar.
  const bar = (ratingTier, wouldReturn) => ({ landmarkId: 'rusty-nail', region: 'philly', ratingTier, wouldReturn, landmarkName: 'Rusty Nail Bar', categories: ['food'] });

  it('the full aspect tally is worth the whole +8 when nothing holds it back', () => {
    const myReviews = lovesAtmosphere(20);
    expect(grog({ myReviews, models }).tagScore - grog({ myReviews }).tagScore).toBeCloseTo(ASPECT_MAX_BOOST, 1);
  });

  // "Never again: never pick a place like it", whatever the tier said, even
  // with the full +8 aspect tally (maprRank/placeKey.js clampAspectBoost).
  for (const tier of ['probably-skip', 'worth-trying', 'highly-recommend']) {
    it(`"${tier}" + "Never again" on a bar: The Grog Grill stays below Campus Corner`, () => {
      const myReviews = { ...lovesAtmosphere(20), 'rusty-nail': bar(tier, 'never-again') };
      const ids = order({ myReviews, models });
      expect(ids.indexOf('the-grog-grill')).toBeGreaterThan(ids.indexOf('campus-corner'));
      // The aspects never lift it: same score as without them.
      expect(grog({ myReviews, models }).tagScore).toBe(grog({ myReviews }).tagScore);
      expect(grog({ myReviews, models }).tagScore).toBeLessThan(profile.tagScores.villanova.food);
    });
  }

  it('"Probably not" on a bar it didn\'t like: no lift either', () => {
    const myReviews = { ...lovesAtmosphere(20), 'rusty-nail': bar('probably-skip', 'probably-not') };
    const ids = order({ myReviews, models });
    expect(ids.indexOf('the-grog-grill')).toBeGreaterThan(ids.indexOf('campus-corner'));
    expect(grog({ myReviews, models }).tagScore).toBe(grog({ myReviews }).tagScore);
  });

  // "Probably not" = strongly avoid places like it: no lift even when the
  // tier cancels it out and the kind boost lands on 0.
  it('"Worth trying" + "Probably not" on a bar: no lift, The Grog Grill stays below Campus Corner', () => {
    const myReviews = { ...lovesAtmosphere(20), 'rusty-nail': bar('worth-trying', 'probably-not') };
    const ids = order({ myReviews, models });
    expect(ids.indexOf('the-grog-grill')).toBeGreaterThan(ids.indexOf('campus-corner'));
    expect(grog({ myReviews, models }).tagScore).toBe(grog({ myReviews }).tagScore);
  });

  it('a kind with a "Yes!" and no negatives still lifts', () => {
    const myReviews = { ...lovesAtmosphere(20), 'rusty-nail': bar('worth-trying', 'yes') };
    expect(grog({ myReviews, models }).tagScore - grog({ myReviews }).tagScore).toBeCloseTo(ASPECT_MAX_BOOST, 1);
    const ids = order({ myReviews, models });
    expect(ids.indexOf('the-grog-grill')).toBeLessThan(ids.indexOf('campus-corner'));
  });

  it('a kind the user never rated still lifts (a "Never again" on another kind does not block it)', () => {
    const pizza = { landmarkId: 'some-pizza', region: 'philly', ratingTier: 'worth-trying', wouldReturn: 'never-again', landmarkName: 'Joe Pizza', categories: ['food'] };
    const myReviews = { ...lovesAtmosphere(20), 'some-pizza': pizza };
    expect(grog({ myReviews, models }).tagScore - grog({ myReviews }).tagScore).toBeCloseTo(ASPECT_MAX_BOOST, 1);
  });

  it('"Never again" is absolute: 2 x Yes! + 1 x Never again on bars gives no lift', () => {
    const myReviews = { ...lovesAtmosphere(20), y1: { ...bar('highly-recommend', 'yes'), landmarkId: 'y1' }, y2: { ...bar('highly-recommend', 'yes'), landmarkId: 'y2' }, n1: { ...bar('highly-recommend', 'never-again'), landmarkId: 'n1' } };
    expect(grog({ myReviews, models }).tagScore).toBe(grog({ myReviews }).tagScore);
  });

  it('"Probably not" is net: 1 x Yes! + 1 x Probably not on bars still lifts', () => {
    const myReviews = { ...lovesAtmosphere(20), y1: { ...bar('worth-trying', 'yes'), landmarkId: 'y1' }, p1: { ...bar('worth-trying', 'probably-not'), landmarkId: 'p1' } };
    expect(grog({ myReviews, models }).tagScore - grog({ myReviews }).tagScore).toBeCloseTo(ASPECT_MAX_BOOST, 1);
  });

  it('let-down aspects still push a turned-against kind further down', () => {
    const letDown = { aspects: { 'villanova/the-grog-grill': { n: 5, loved: {}, disliked: { atmosphere: 5 } } } };
    const myReviews = {
      ...Object.fromEntries(Object.entries(lovesAtmosphere(10)).map(([k, r]) => [k, { ...r, lovedOrder: [], dislikedOrder: ['atmosphere'] }])),
      'rusty-nail': bar('worth-trying', 'never-again'),
    };
    expect(grog({ myReviews, models: letDown }).tagScore).toBeLessThan(grog({ myReviews }).tagScore);
  });
});

describe('reviews saved under an old landmark id still count', () => {
  // Washington Square Park was renamed washington-square-park-sf (regions.js
  // LEGACY_LANDMARK_IDS); a review under the old id must still find its kind
  // of place, so its "Never again" blocks the aspect lift for places like it.
  const sfNow = Date.now();
  const sfProfile = { tagScores: { 'san-francisco': { 'parks-nature': 20 } }, tagScoresAt: { 'san-francisco': { 'parks-nature': sfNow } } };
  const park = getLandmark('san-francisco', 'washington-square-park-sf');
  const beach = getLandmark('san-francisco', 'baker-beach');
  const sfModels = { aspects: { 'san-francisco/baker-beach': { n: 5, loved: { atmosphere: 5 }, disliked: {} } } };
  const pick = (myReviews, models) =>
    rankNearbyCandidates({ profile: sfProfile, origin: { lat: beach.lat, lng: beach.lng }, miles: 10, now: sfNow, myReviews, models }).usual.find((p) => p.id === 'baker-beach');
  const neverAgain = (landmarkId) => ({ ...lovesAtmosphere(20), old: { landmarkId, region: 'san-francisco', ratingTier: 'worth-trying', wouldReturn: 'never-again' } });

  it('a "Never again" under the legacy id blocks the lift for the same kind', () => {
    expect(park).toBeTruthy();
    const myReviews = neverAgain('washington-square-park');
    expect(pick(myReviews, sfModels).tagScore).toBe(pick(myReviews).tagScore);
  });

  it('control: the same review on a place the catalog does not know leaves the lift', () => {
    const myReviews = neverAgain('no-such-place');
    expect(pick(myReviews, sfModels).tagScore - pick(myReviews).tagScore).toBeCloseTo(ASPECT_MAX_BOOST, 1);
  });
});

describe('the 10-rating gate is unchanged', () => {
  it('locked at 9 ratings without onboarding answers, open at 10', () => {
    expect(MIN_RATINGS_FOR_PICKS).toBe(10);
    expect(picksUnlocked(9, null)).toBe(false);
    expect(picksUnlocked(9, {})).toBe(false);
    expect(picksUnlocked(10, null)).toBe(true);
  });
});
