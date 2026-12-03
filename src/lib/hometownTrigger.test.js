import { describe, it, expect } from 'vitest';
import {
  tripAreas,
  isOutsideArea,
  leftTripArea,
  usedFirstItinerary,
  shouldShowHometown,
  pickHomeRegion,
  HOMETOWN_SHOWN_FIELD,
  hometownSeenKey,
} from './hometownTrigger';
import { REGIONS, getRegion } from '../data/regions';

const miami = getRegion('miami');
const philly = getRegion('philly');

// Real landmark-free fake ids -- these tests never touch an actual catalog
// landmark, only whether its id is present in claimedMap.
const MIAMI_TRIP = { miami: ['fake-a', 'fake-b'] };
const insideMiami = { lat: miami.center.lat, lng: miami.center.lng };
const nearMiamiEdge = { lat: miami.viewbox.maxLat + 0.05, lng: -80.3 }; // ~5.5km past the edge, within the default margin
const inPhilly = { lat: philly.center.lat, lng: philly.center.lng };

describe('tripAreas', () => {
  it('is empty with no itineraries', () => {
    expect(tripAreas({}, {})).toEqual([]);
  });

  it('skips an itinerary with no check-ins', () => {
    expect(tripAreas(MIAMI_TRIP, {})).toEqual([]);
  });

  it('counts a region once any one of its stops is claimed', () => {
    expect(tripAreas(MIAMI_TRIP, { 'fake-a': true })).toEqual([miami]);
  });

  it('skips unknown region ids and worldwide catalogs', () => {
    expect(tripAreas({ nope: ['fake-a'], 'f1-circuits': ['fake-b'] }, { 'fake-a': true, 'fake-b': true })).toEqual([]);
  });
});

describe('isOutsideArea', () => {
  it('false for missing coords, region or viewbox', () => {
    expect(isOutsideArea(miami, null)).toBe(false);
    expect(isOutsideArea(null, insideMiami)).toBe(false);
    expect(isOutsideArea({ id: 'x' }, insideMiami)).toBe(false);
  });

  it('false inside the box', () => {
    expect(isOutsideArea(miami, insideMiami)).toBe(false);
  });

  it('false just past the edge, within the margin', () => {
    expect(isOutsideArea(miami, nearMiamiEdge)).toBe(false);
  });

  it('true once past the box and the margin', () => {
    expect(isOutsideArea(miami, inPhilly)).toBe(true);
  });
});

describe('leftTripArea', () => {
  it('fires once coords land outside a visited trip area', () => {
    expect(leftTripArea(MIAMI_TRIP, { 'fake-a': true }, inPhilly)).toEqual({ region: miami });
  });

  it('does not fire while still inside, or just past the edge within margin', () => {
    expect(leftTripArea(MIAMI_TRIP, { 'fake-a': true }, insideMiami)).toBeNull();
    expect(leftTripArea(MIAMI_TRIP, { 'fake-a': true }, nearMiamiEdge)).toBeNull();
  });

  it('does not fire for an itinerary that was never visited', () => {
    expect(leftTripArea(MIAMI_TRIP, {}, inPhilly)).toBeNull();
  });

  it('does not fire with no coords', () => {
    expect(leftTripArea(MIAMI_TRIP, { 'fake-a': true }, null)).toBeNull();
  });
});

describe('usedFirstItinerary', () => {
  it('fires once every stop is claimed', () => {
    expect(usedFirstItinerary(MIAMI_TRIP, { 'fake-a': true, 'fake-b': true }, {})).toEqual({ region: miami });
  });

  it('does not fire while some stops are unclaimed', () => {
    expect(usedFirstItinerary(MIAMI_TRIP, { 'fake-a': true }, {})).toBeNull();
  });

  it('a manual "Move to Past" override fires it regardless of check-ins', () => {
    expect(usedFirstItinerary(MIAMI_TRIP, {}, { miami: 'past' })).toEqual({ region: miami });
  });
});

describe('shouldShowHometown', () => {
  it('leaving the trip area wins: left-trip-area', () => {
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true }, overrides: {}, coords: inPhilly })).toEqual({
      reason: 'left-trip-area',
      region: miami,
    });
  });

  it('staying inside, or just past the edge within margin: null', () => {
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true }, overrides: {}, coords: insideMiami })).toBeNull();
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true }, overrides: {}, coords: nearMiamiEdge })).toBeNull();
  });

  it('an itinerary with no check-ins was never visited, even from far away: null', () => {
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: {}, overrides: {}, coords: inPhilly })).toBeNull();
  });

  it('every stop claimed: itinerary-used', () => {
    expect(
      shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true, 'fake-b': true }, overrides: {}, coords: insideMiami })
    ).toEqual({ reason: 'itinerary-used', region: miami });
  });

  it('a manual "past" override: itinerary-used', () => {
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: {}, overrides: { miami: 'past' }, coords: insideMiami })).toEqual({
      reason: 'itinerary-used',
      region: miami,
    });
  });

  it('alreadyShown suppresses every trigger', () => {
    const base = { alreadyShown: true, byRegion: MIAMI_TRIP, overrides: {} };
    expect(shouldShowHometown({ ...base, claimedMap: { 'fake-a': true }, coords: inPhilly })).toBeNull();
    expect(shouldShowHometown({ ...base, claimedMap: { 'fake-a': true, 'fake-b': true }, coords: insideMiami })).toBeNull();
    expect(shouldShowHometown({ ...base, claimedMap: {}, overrides: { miami: 'past' }, coords: insideMiami })).toBeNull();
  });

  it('missing coords: only the itinerary trigger can fire', () => {
    expect(
      shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true, 'fake-b': true }, overrides: {}, coords: null })
    ).toEqual({ reason: 'itinerary-used', region: miami });
    expect(shouldShowHometown({ byRegion: MIAMI_TRIP, claimedMap: { 'fake-a': true }, overrides: {}, coords: null })).toBeNull();
  });
});

describe('pickHomeRegion', () => {
  it('a stored home location wins, even over a current fix in a different supported city', () => {
    expect(pickHomeRegion({ homeCoords: inPhilly, coords: insideMiami, tripRegionIds: ['miami'] })).toBe('philly');
  });

  it('current fix still inside a trip region, with no stored home: null (never name a trip city as home)', () => {
    expect(pickHomeRegion({ homeCoords: null, coords: insideMiami, tripRegionIds: ['miami'] })).toBeNull();
  });

  it('current fix in another supported city, with no stored home: that city', () => {
    expect(pickHomeRegion({ homeCoords: null, coords: inPhilly, tripRegionIds: ['miami'] })).toBe('philly');
  });

  it('itineraries in Miami and Philly, standing in Philly, no stored home: null (every itinerary city is excluded, not just the one that triggered)', () => {
    expect(pickHomeRegion({ homeCoords: null, coords: inPhilly, tripRegionIds: ['miami', 'philly'] })).toBeNull();
  });

  it('an unsupported, far-away location resolves to nothing, whether as the stored home or the current fix: null', () => {
    expect(pickHomeRegion({ homeCoords: null, coords: { lat: 0, lng: 0 }, tripRegionIds: ['miami'] })).toBeNull();
    expect(pickHomeRegion({ homeCoords: { lat: 0, lng: 0 }, coords: insideMiami, tripRegionIds: ['miami'] })).toBeNull();
  });

  it('no stored home and no current coords: null', () => {
    expect(pickHomeRegion({ homeCoords: null, coords: null, tripRegionIds: ['miami'] })).toBeNull();
  });
});

describe('constants', () => {
  it('profile field and localStorage key', () => {
    expect(HOMETOWN_SHOWN_FIELD).toBe('hometownTransitionShownAt');
    expect(hometownSeenKey('uid123')).toBe('lh-hometown-shown-uid123');
  });
});

// Sanity check that the fixtures above are drawn from the real catalog.
describe('fixtures', () => {
  it('miami and philly are real regions', () => {
    expect(REGIONS.some((r) => r.id === 'miami')).toBe(true);
    expect(REGIONS.some((r) => r.id === 'philly')).toBe(true);
  });
});
