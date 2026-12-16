import { describe, it, expect } from 'vitest';
import { FIRST_ITINERARY_COPY as COPY } from './firstItineraryCopy';

// Every string the first itinerary celebration shows (functions called with
// and without a city).
const strings = () =>
  Object.values(COPY).flatMap((v) => (typeof v === 'function' ? [v('Miami'), v(null)] : [v]));

describe('the first itinerary celebration copy', () => {
  it('has no em or en dashes and no exclamation marks', () => {
    for (const s of strings()) {
      expect(s).not.toMatch(/[—–]/);
      expect(s).not.toContain('!');
    }
  });

  it('the headline and points are the owner\'s, exactly', () => {
    expect(COPY.headline).toBe('Congratulations on making your first itinerary');
    expect(COPY.points).toBe('+100 points');
    expect(COPY.share).toBe('Share my trip');
    expect(COPY.notNow).toBe('Not now');
  });

  it("Mapr's lines are two sentences at most, with contractions", () => {
    for (const line of [COPY.maprShare, COPY.maprShareGuest]) {
      expect(line.split(/[.?]\s/).length).toBeLessThanOrEqual(2);
      expect(line).toMatch(/you'll/);
      expect(line).toContain('100 points for each new friend');
    }
  });
});
