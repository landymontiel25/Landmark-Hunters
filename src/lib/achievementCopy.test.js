// The words for sharing an achievement (item 20, 2026-12-18): exact per
// kind, no em or en dashes (contractions are the app's voice).
import { describe, it, expect } from 'vitest';
import { cardPointsLine, celebrationHeadline, celebrationSub, itineraryCardInvite, itineraryCardTitle, itineraryPhrase, pointsLabel, shareText, totalLabel, ACHIEVEMENT_COPY } from './achievementCopy';

describe('share text', () => {
  it('solo: made an itinerary, join me for a duo itinerary', () => {
    expect(shareText('solo', { city: 'Park City' })).toBe('I just made a Park City itinerary on Landmark Hunters. Join me and we can make it a duo itinerary.');
  });
  it('group: added an itinerary and wants to add you', () => {
    expect(shareText('group', { city: 'Park City' })).toBe('I added a Park City itinerary on Landmark Hunters and I want to add you.');
  });
  it('check-in: where you checked in', () => {
    expect(shareText('checkin', { place: 'Vizcaya Museum' })).toBe('I just checked in at Vizcaya Museum on Landmark Hunters.');
  });
  it('reads right with a vowel city or none', () => {
    expect(itineraryPhrase('Abacos')).toBe('an Abacos itinerary');
    expect(itineraryPhrase('')).toBe('an itinerary');
    expect(shareText('solo', {})).toBe('I just made an itinerary on Landmark Hunters. Join me and we can make it a duo itinerary.');
  });
});

describe('celebration and card words', () => {
  it('per kind', () => {
    expect(celebrationHeadline('checkin', { place: 'Vizcaya' })).toBe('You checked in at Vizcaya');
    expect(celebrationHeadline('solo', { city: 'Miami' })).toBe('You made a Miami itinerary');
    expect(celebrationHeadline('group', { city: 'Miami' })).toBe('You added a Miami itinerary');
    expect(itineraryCardTitle('solo', 'Miami')).toBe('I made a Miami itinerary on Landmark Hunters');
    expect(itineraryCardTitle('group', 'Miami')).toBe('I added a Miami itinerary on Landmark Hunters');
    expect(itineraryCardInvite('solo')).toBe('Join me and we can make it a duo itinerary.');
    expect(itineraryCardInvite('group')).toBe('I want to add you.');
  });

  it('numbers only from real values', () => {
    expect(pointsLabel(100)).toBe('+100 points');
    expect(pointsLabel(0)).toBeNull();
    expect(pointsLabel(null)).toBeNull();
    expect(totalLabel(1250)).toBe('Total: 1,250 points');
    expect(totalLabel(undefined)).toBeNull();
    expect(totalLabel(NaN)).toBeNull();
    expect(cardPointsLine({ points: 100, total: 1350 })).toBe('+100 points · 1,350 total');
    expect(cardPointsLine({ points: null, total: 1350, needsPoints: true })).toBeNull();
  });

  it('has no em or en dashes', () => {
    const all = [
      ...Object.values(ACHIEVEMENT_COPY),
      ...['checkin', 'solo', 'group'].flatMap((k) => [shareText(k, { place: 'X', city: 'Y' }), celebrationHeadline(k, { place: 'X', city: 'Y' }), celebrationSub(k), itineraryCardTitle(k, 'Y'), itineraryCardInvite(k)]),
    ];
    for (const s of all) {
      expect(s).not.toMatch(/[–—]/);
    }
  });
});
