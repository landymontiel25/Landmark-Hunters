import { describe, it, expect } from 'vitest';
import { focusPlaceFor, googleMapsPlaceUrl, mapFocusFromState } from './maprPlaceLinks';

describe('googleMapsPlaceUrl', () => {
  it('opens the exact place with its Google place id (the name stays as the query)', () => {
    expect(googleMapsPlaceUrl({ name: 'Mellow Moose', placeId: 'ChIJabc', lat: 40.6, lng: -111.5 })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Mellow+Moose&query_place_id=ChIJabc'
    );
  });

  it('pins the coordinates when there is no place id', () => {
    const url = googleMapsPlaceUrl({ name: 'Mellow Moose', lat: 40.677952, lng: -111.578483 });
    expect(url).toBe('https://www.google.com/maps/search/?api=1&query=40.677952%2C-111.578483');
    expect(new URL(url).searchParams.get('query')).toBe('40.677952,-111.578483');
  });

  it('searches the name and where it is when it has neither', () => {
    expect(new URL(googleMapsPlaceUrl({ name: 'Sunset Pizza', place: 'Treasure Cay' })).searchParams.get('query')).toBe('Sunset Pizza, Treasure Cay');
    expect(new URL(googleMapsPlaceUrl({ name: 'Autana', address: '9 Station Rd, Ardmore, PA' })).searchParams.get('query')).toBe('Autana, 9 Station Rd, Ardmore, PA');
    expect(googleMapsPlaceUrl({})).toBeNull();
  });
});

describe('focusPlace for the Map tab', () => {
  it('needs real coordinates', () => {
    expect(focusPlaceFor({ name: 'X', lat: 'a', lng: 2 })).toBeNull();
    expect(focusPlaceFor({ name: 'X', lat: 1, lng: 2, id: 'x', region: 'miami' })).toEqual({ lat: 1, lng: 2, name: 'X', id: 'x', region: 'miami' });
  });

  it("reads location.state.focusPlace as the map's focus point", () => {
    expect(mapFocusFromState({ focusPlace: { lat: 1, lng: 2, name: 'X', id: 'x', region: 'miami' } })).toEqual({ lat: 1, lng: 2, name: 'X', regionId: 'miami', id: 'x' });
    expect(mapFocusFromState({ focusPlace: { name: 'X' } })).toBeNull();
    expect(mapFocusFromState(null)).toBeNull();
  });
});
