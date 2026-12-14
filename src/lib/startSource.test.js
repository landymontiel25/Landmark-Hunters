import { describe, it, expect } from 'vitest';
import { CURRENT_LOCATION_LABEL, startSource } from './startSource';
import { CURRENT_LOCATION_LABEL as FROM_HOOK } from './useGpsStartLocation';

const AT = { lat: 40.6869, lng: -111.5478 };

describe('startSource', () => {
  it('reads the saved source', () => {
    expect(startSource({ startingLocation: 'Waldorf Astoria Park City', startingCoords: AT, startingSource: 'entered' })).toBe('entered');
    expect(startSource({ startingLocation: '2100 Frostwood Dr', startingCoords: AT, startingSource: 'gps' })).toBe('gps');
    expect(startSource({ startingLocation: '1 Main St', startingCoords: AT, startingSource: 'home' })).toBe('home');
  });

  it('an older save with no source: the GPS label is gps, anything else entered', () => {
    expect(startSource({ startingLocation: CURRENT_LOCATION_LABEL, startingCoords: AT })).toBe('gps');
    expect(startSource({ startingLocation: 'Waldorf Astoria Park City', startingCoords: AT })).toBe('entered');
    expect(startSource({ startingLocation: 'Waldorf Astoria Park City', startingCoords: null })).toBe('entered');
  });

  it('no start, no source', () => {
    expect(startSource({ startingLocation: '', startingCoords: null, startingSource: 'entered' })).toBeNull();
    expect(startSource(null)).toBeNull();
  });

  it('is the same GPS label "Use My Current Location" saves', () => {
    expect(FROM_HOOK).toBe(CURRENT_LOCATION_LABEL);
    expect(CURRENT_LOCATION_LABEL).toBe('Your Current Location');
  });
});
