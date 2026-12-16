// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { TripProvider, useTrip } from './TripContext';

const place = { id: 'pl1', name: 'Joes Pizza', address: '', lat: 25.77, lng: -80.19, url: 'https://x.test' };

let api;
function Grab() {
  api = useTrip();
  return null;
}

beforeEach(() => localStorage.clear());

describe('removing a Mapr-found place', () => {
  it('also drops its id from the saved order, so no ghost itinerary is left behind', async () => {
    const root = createRoot(document.createElement('div'));
    await act(async () => {
      root.render(
        <TripProvider>
          <Grab />
        </TripProvider>
      );
    });
    await act(async () => api.addPlace('miami', place));
    // Edit List writes every stop id (places included) into the saved order.
    await act(async () => api.reorderLandmarks('miami', ['pl1']));
    await act(async () => api.removePlace('miami', 'pl1'));
    expect(api.regionsWithItineraries()).not.toContain('miami');
    expect(api.trip.byRegion.miami).toBeUndefined();
    await act(async () => root.unmount());
  });
});

describe('loading a saved trip', () => {
  it("keeps one copy of a stop saved under both a renamed landmark's old and new id", async () => {
    localStorage.setItem(
      'landmarkhunters.trip.v1',
      JSON.stringify({ byRegion: { 'san-francisco': ['the-battery', 'the-battery-sf', 'coit-tower'] } })
    );
    const root = createRoot(document.createElement('div'));
    await act(async () => {
      root.render(
        <TripProvider>
          <Grab />
        </TripProvider>
      );
    });
    expect(api.trip.byRegion['san-francisco']).toEqual(['the-battery-sf', 'coit-tower']);
    await act(async () => root.unmount());
  });
});

// Owner, 2026-12-15: picking a start (a point) replaces the planned start of
// the city it's in, and only that city's. Typing clears nothing.
describe('picking a starting point and the planned starts (startsByRegion)', () => {
  const WALDORF = { name: 'Waldorf Astoria Park City', lat: 40.6869, lng: -111.5478 };
  const FONTAINEBLEAU = { lat: 25.8184, lng: -80.1224 };
  const PHILLY_HOTEL = { lat: 39.9509, lng: -75.1652 };
  async function mount(trip) {
    localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify(trip));
    const root = createRoot(document.createElement('div'));
    await act(async () => {
      root.render(
        <TripProvider>
          <Grab />
        </TripProvider>
      );
    });
    return root;
  }

  it('typing a start clears nothing, in any city', async () => {
    const root = await mount({ activeRegion: 'park-city', startsByRegion: { 'park-city': WALDORF, villanova: null, miami: null } });
    for (const text of ['F', 'Fo', 'Fontainebleau']) {
      await act(async () => api.updateTrip({ startingLocation: text, startingCoords: null, startingSource: 'entered' }));
    }
    expect(api.trip.startsByRegion).toEqual({ 'park-city': WALDORF, villanova: null, miami: null });
    await act(async () => root.unmount());
  });

  it("picking a start in Miami clears Miami's entry only: Park City's planned start and Villanova's null survive", async () => {
    const root = await mount({ activeRegion: 'park-city', startsByRegion: { 'park-city': WALDORF, villanova: null, miami: null } });
    await act(async () => api.updateTrip({ startingLocation: 'Fontainebleau', startingCoords: null, startingSource: 'entered' }));
    // Picked from the suggestions, with no activeRegion in the patch: the
    // city is the one nearest the point.
    await act(async () => api.updateTrip({ startingLocation: 'Fontainebleau Miami Beach', startingCoords: FONTAINEBLEAU, startingSource: 'entered' }));
    expect(api.trip.startsByRegion).toEqual({ 'park-city': WALDORF, villanova: null });
    await act(async () => root.unmount());
  });

  it("picking a Philadelphia hotel leaves Villanova's null (planned with none) alone", async () => {
    const root = await mount({ activeRegion: 'villanova', startsByRegion: { villanova: null, philly: null, 'park-city': WALDORF } });
    await act(async () =>
      api.updateTrip({ startingLocation: 'Philly hotel', startingCoords: PHILLY_HOTEL, startingSource: 'entered', activeRegion: 'philly' })
    );
    expect(api.trip.startsByRegion).toEqual({ villanova: null, 'park-city': WALDORF });
    await act(async () => root.unmount());
  });

  it('a start from GPS or your home clears nothing', async () => {
    const root = await mount({ activeRegion: 'miami', startsByRegion: { miami: null } });
    await act(async () => api.updateTrip({ startingLocation: 'Your Current Location', startingCoords: FONTAINEBLEAU, startingSource: 'gps' }));
    await act(async () => api.updateTrip({ startingLocation: 'Home', startingCoords: FONTAINEBLEAU, startingSource: 'home' }));
    expect(api.trip.startsByRegion).toEqual({ miami: null });
    await act(async () => root.unmount());
  });
});
