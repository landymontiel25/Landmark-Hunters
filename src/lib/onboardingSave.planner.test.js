import { describe, it, expect, vi, beforeEach } from 'vitest';

// The planner-first onboarding's saves (2026-12-06): the trip's categories
// seed taste like loved swipe cards, the trip's landmarks are the
// onboarding places, and reaching the end records ONBOARDING_VERSION.
const writes = [];
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...parts) => ({ path: parts.join('/') }),
  setDoc: vi.fn(async (ref, data) => {
    writes.push({ path: ref.path, data });
  }),
  updateDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  deleteField: () => 'DELETE',
  serverTimestamp: () => 0,
}));
vi.mock('./firebase', () => ({ db: {} }));

import { categoryAnswers, endOnboardingFlow, pairsToAnswers, saveOnboardingCategories, saveOnboardingPlaces, saveOnboardingResults } from './onboardingSave';
import { onboardingTasteSeeded } from './nearbyPicks';
import { swipeKindAffinity } from './placeKinds';
import { ALL_SWIPE_CARDS } from './onboardingCards';
import { ONBOARDING_VERSION } from './onboardingVersion';
import { SWIPE_DELTAS, PLACE_DELTA } from './onboardingCards';
import { CATEGORY_DELTA } from '../screens/officialOnboardingSteps';

beforeEach(() => {
  writes.length = 0;
});

describe('endOnboardingFlow', () => {
  it('records this version when the flow reached its end, and drops the progress', async () => {
    await endOnboardingFlow('u', { complete: true, isNew: true });
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe('users/u');
    expect(writes[0].data).toEqual({ onboardingProgress: 'DELETE', onboardingVersion: ONBOARDING_VERSION });
  });

  it('a new account that left early turns into one with onboarding still to do', async () => {
    await endOnboardingFlow('u', { complete: false, isNew: true });
    expect(writes[0].data).toEqual({ onboardingProgress: 'DELETE', onboardingSource: 'signup-skipped' });
  });

  it("keeps an unanswered first itinerary's stop ids and its city (item 19: the server knows the city without the place packs)", async () => {
    await endOnboardingFlow('u', { complete: true, isNew: true, keepBonusTrip: { regionId: 'miami', stops: [{ id: 'south-beach', regionId: 'miami', name: 'South Beach' }] } });
    expect(writes[0].data.firstItineraryTrip).toEqual({ stops: [{ id: 'south-beach' }], regionId: 'miami' });
    writes.length = 0;
    await endOnboardingFlow('u', { complete: true, isNew: true, keepBonusTrip: { stops: [{ id: 'a' }] } });
    expect(writes[0].data.firstItineraryTrip).toEqual({ stops: [{ id: 'a' }] });
  });
});

describe('saveOnboardingCategories (the planner, 2026-12-06)', () => {
  it('each picked category is +CATEGORY_DELTA (a loved card), and nothing is saved as a place', async () => {
    expect(CATEGORY_DELTA).toBe(SWIPE_DELTAS.love);
    await saveOnboardingCategories('u', {}, ['food', 'parks-nature', 'food']);
    const { data } = writes[0];
    expect(data.onboardingCategories).toEqual(['food', 'parks-nature']);
    expect(data.onboardingSwipeDeltas).toEqual({ food: CATEGORY_DELTA, 'parks-nature': CATEGORY_DELTA });
    expect(data.tagScores.miami.food).toBe(CATEGORY_DELTA);
    expect(data).not.toHaveProperty('onboardingPlaces');
    expect(data).not.toHaveProperty('swipeSummary');
  });

  it('a brand-new account counts as taught by onboarding afterwards, so picks unlock without 10 ratings', async () => {
    expect(onboardingTasteSeeded({})).toBe(false);
    await saveOnboardingCategories('u', {}, ['food']);
    expect(onboardingTasteSeeded({ ...writes[0].data })).toBe(true);
  });

  it('keeps the swipes already answered, and the category loves never read as cards or kinds', async () => {
    const card = ALL_SWIPE_CARDS[0];
    await saveOnboardingCategories('u', { swipeAnswers: [{ word: card.word, answer: 'dislike' }] }, ['food']);
    const { swipeAnswers } = writes[0].data;
    expect(swipeAnswers).toEqual([{ word: card.word, answer: 'dislike' }, { word: 'category:food', answer: 'love' }]);
    expect(pairsToAnswers(swipeAnswers).map((a) => a.card.word)).toEqual([card.word]);
    expect(swipeKindAffinity([{ word: 'category:food', answer: 'love' }])).toEqual({});
  });

  it('a later swipe-card save keeps the category loves and their seed', async () => {
    await saveOnboardingResults('u', { onboardingCategories: ['food'] }, [], { complete: false, places: [] });
    const { data } = writes[0];
    expect(data.swipeAnswers).toEqual([{ word: 'category:food', answer: 'love' }]);
    expect(data.onboardingSwipeDeltas.food).toBe(CATEGORY_DELTA);
  });

  it('a later places save keeps the categories in the seed', async () => {
    const places = [{ id: 'p1', regionId: 'miami', name: 'Place One', categories: ['history-culture'] }];
    await saveOnboardingPlaces('u', { onboardingCategories: ['food'] }, places);
    expect(writes[0].data.onboardingSwipeDeltas).toEqual({ food: CATEGORY_DELTA, 'history-culture': PLACE_DELTA });
  });

  it('turns ids into love answers once each', () => {
    expect(categoryAnswers(['food', 'food', '']).map((a) => [a.card.tag, a.answer])).toEqual([['food', 'love']]);
  });
});
