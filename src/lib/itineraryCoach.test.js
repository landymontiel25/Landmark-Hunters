// @vitest-environment jsdom
// The Itinerary coach (owner, 2026-12-06): once onboarding ends, a gold
// pulse on the Itinerary tab, then on its +, until the first trip is built.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getCoachStage,
  startItineraryCoach,
  coachOpenedItinerary,
  coachBuiltTrip,
  coachDismissedBuilder,
  subscribeItineraryCoach,
} from './itineraryCoach';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('itineraryCoach', () => {
  it("is 'off' until onboarding starts it", () => {
    expect(getCoachStage('u1')).toBe('off');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('off');
  });

  it("walks 'tab' then 'plus' then 'done'", () => {
    startItineraryCoach('u1');
    expect(getCoachStage('u1')).toBe('tab');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('plus');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('plus');
    coachBuiltTrip('u1');
    expect(getCoachStage('u1')).toBe('done');
  });

  it("'done' is permanent: starting again or opening the tab never brings it back", () => {
    startItineraryCoach('u1');
    coachBuiltTrip('u1');
    startItineraryCoach('u1');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('done');
  });

  it('building a trip before the coach starts still ends it for good', () => {
    coachBuiltTrip('u1');
    startItineraryCoach('u1');
    expect(getCoachStage('u1')).toBe('done');
  });

  it("closing the builder with X ends it for good, like a build", () => {
    startItineraryCoach('u1');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('plus');
    coachDismissedBuilder('u1');
    expect(getCoachStage('u1')).toBe('done');
    // Stored per account on this device, so a fresh read (a remount, a
    // reload) still sees it, and nothing restarts it.
    expect(localStorage.getItem('itineraryCoach.v1.u1')).toBe('done');
    startItineraryCoach('u1');
    coachOpenedItinerary('u1');
    expect(getCoachStage('u1')).toBe('done');
  });

  it('closing the builder tells subscribers once; closing again is no change', () => {
    startItineraryCoach('u1');
    const fn = vi.fn();
    const off = subscribeItineraryCoach(fn);
    coachDismissedBuilder('u1');
    coachDismissedBuilder('u1');
    expect(fn).toHaveBeenCalledTimes(1);
    off();
  });

  it('keeps each account apart', () => {
    startItineraryCoach('u1');
    expect(getCoachStage('u2')).toBe('off');
    startItineraryCoach('u2');
    coachBuiltTrip('u2');
    expect(getCoachStage('u1')).toBe('tab');
    expect(getCoachStage('u2')).toBe('done');
  });

  it('does nothing without a uid', () => {
    startItineraryCoach(null);
    coachOpenedItinerary(undefined);
    coachDismissedBuilder(null);
    expect(getCoachStage(null)).toBe('off');
    expect(localStorage.length).toBe(0);
  });

  it("ignores a stored value it doesn't know", () => {
    startItineraryCoach('u1');
    const key = Object.keys(localStorage)[0];
    localStorage.setItem(key, 'banana');
    expect(getCoachStage('u1')).toBe('off');
  });

  it('a storage that throws never breaks the app', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => startItineraryCoach('u1')).not.toThrow();
    expect(() => coachOpenedItinerary('u1')).not.toThrow();
    expect(() => coachBuiltTrip('u1')).not.toThrow();
    expect(() => coachDismissedBuilder('u1')).not.toThrow();
    expect(getCoachStage('u1')).toBe('off');
  });

  it('tells subscribers when the stage changes, and stops after unsubscribe', () => {
    const fn = vi.fn();
    const off = subscribeItineraryCoach(fn);
    startItineraryCoach('u1');
    expect(fn).toHaveBeenCalledTimes(1);
    coachOpenedItinerary('u1');
    expect(fn).toHaveBeenCalledTimes(2);
    // No change, no call.
    coachOpenedItinerary('u1');
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    coachBuiltTrip('u1');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
