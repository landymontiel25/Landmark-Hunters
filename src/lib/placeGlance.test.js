// What a place's page says about checking in from where you are. It never
// claims you're close unless the radius is on and your fix really is.
import { describe, it, expect } from 'vitest';
import { glanceLines, HONOR_SYSTEM_LINE, CLOSE_ENOUGH_LINE } from './placeGlance';
import { BLOCK_MESSAGES } from './checkinRules';

// Vizcaya-ish; "here" is on top of it, "far" is miles away.
const landmark = { id: 'p', name: 'Place', lat: 25.7443, lng: -80.2105 };
const here = { lat: 25.7443, lng: -80.2105, accuracy: 5 };
const far = { lat: 25.79, lng: -80.13, accuracy: 5 };
const user = { uid: 'u', email: 'someone@example.com' };

describe('glanceLines, radius off (honor system)', () => {
  it('far away: says check-in works from anywhere, never "close enough"', () => {
    const l = glanceLines({ coords: far, landmark, user, radiusOn: false });
    expect(l.eligibility).toBe(HONOR_SYSTEM_LINE);
    expect(l.eligibility).toBe("Check in from anywhere: it's on the honor system.");
    expect(l.distance).toMatch(/ away$/);
  });

  it('no location: the same honest line, and no distance', () => {
    const l = glanceLines({ coords: null, landmark, user, radiusOn: false });
    expect(l.eligibility).toBe(HONOR_SYSTEM_LINE);
    expect(l.distance).toBeNull();
  });
});

describe('glanceLines, radius on', () => {
  it('near: close enough to check in', () => {
    expect(glanceLines({ coords: here, landmark, user, radiusOn: true }).eligibility).toBe(CLOSE_ENOUGH_LINE);
  });

  it('far: says how close to get, not "close enough"', () => {
    const l = glanceLines({ coords: far, landmark, user, radiusOn: true, units: 'metric' });
    expect(l.eligibility).toMatch(/^Check in within \d+ m of this place\.$/);
  });

  it('no location: asks to turn it on', () => {
    expect(glanceLines({ coords: null, landmark, user, radiusOn: true }).eligibility).toBe(BLOCK_MESSAGES['no-location']);
  });
});

describe('glanceLines, points', () => {
  it('states the server rule, either way', () => {
    for (const radiusOn of [true, false]) {
      expect(glanceLines({ coords: null, landmark, user, radiusOn }).points).toBe('100 points for your first verified check-in here, then 20, then 10.');
    }
  });
});
