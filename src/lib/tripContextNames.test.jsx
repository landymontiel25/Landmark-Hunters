// @vitest-environment jsdom
// Trip names on load (lib/tripNames.js): a save from before city names is
// migrated once, marked namesV, and never again.
import { describe, it, expect, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { TripProvider, useTrip } from './TripContext';
import { TRIP_NAMES_VERSION } from './tripNames';

const KEY = 'landmarkhunters.trip.v1';
let api;
function Grab() {
  api = useTrip();
  return null;
}

async function load(saved) {
  if (saved !== undefined) localStorage.setItem(KEY, typeof saved === 'string' ? saved : JSON.stringify(saved));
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
const stored = () => JSON.parse(localStorage.getItem(KEY));

beforeEach(() => localStorage.clear());

describe('loading saved trip names', () => {
  it('migrates an old save once: app-made names go, your renames stay, and it is marked', async () => {
    const root = await load({
      byRegion: { 'park-city': ['a'], miami: ['b'], philly: ['c'] },
      itineraryNames: { 'park-city': 'Your First Trip · Park City', miami: 'Miami trip', philly: 'Ski weekend with Dad' },
    });
    expect(api.trip.itineraryNames).toEqual({ philly: 'Ski weekend with Dad' });
    expect(api.itineraryName('park-city')).toBe('Park City');
    expect(api.itineraryName('miami')).toBe('Miami');
    expect(api.itineraryName('philly')).toBe('Ski weekend with Dad');
    expect(stored().namesV).toBe(TRIP_NAMES_VERSION);
    expect(stored().itineraryNames).toEqual({ philly: 'Ski weekend with Dad' });
    await act(async () => root.unmount());
  });

  it('runs only once: a name you give later, even "Park City Trip", survives the next load', async () => {
    let root = await load({ byRegion: { 'park-city': ['a'] }, itineraryNames: { 'park-city': 'Your First Trip · Park City' } });
    await act(async () => api.renameItinerary('park-city', 'Park City Trip'));
    await act(async () => root.unmount());
    root = await load();
    expect(api.trip.itineraryNames).toEqual({ 'park-city': 'Park City Trip' });
    expect(api.trip.namesV).toBe(TRIP_NAMES_VERSION);
    await act(async () => root.unmount());
    // Idempotent: loading again changes nothing.
    const before = localStorage.getItem(KEY);
    root = await load();
    expect(localStorage.getItem(KEY)).toBe(before);
    await act(async () => root.unmount());
  });

  it('keeps an empty itinerary (it exists by its name) under the new name', async () => {
    const root = await load({ itineraryNames: { 'park-city': 'Park City Trip' } });
    expect(api.regionsWithItineraries()).toEqual(['park-city']);
    expect(api.itineraryName('park-city')).toBe('Park City');
    await act(async () => root.unmount());
  });

  it('a fresh start is already on the current rule', async () => {
    const root = await load();
    expect(api.trip.namesV).toBe(TRIP_NAMES_VERSION);
    expect(api.trip.itineraryNames).toEqual({});
    await act(async () => root.unmount());
  });

  it.each([
    ['names not an object', { byRegion: { miami: ['b'] }, itineraryNames: 'Miami trip' }, {}],
    ['names an array', { byRegion: { miami: ['b'] }, itineraryNames: ['Miami trip'] }, {}],
    ['a name that is not text', { byRegion: { miami: ['b'] }, itineraryNames: { miami: 42, nyc: null, philly: 'Our trip' } }, { philly: 'Our trip' }],
    ['a marker that is not a number', { byRegion: { miami: ['b'] }, itineraryNames: { miami: 'Miami trip' }, namesV: 'x' }, {}],
  ])('survives a malformed save (%s)', async (_, saved, names) => {
    const root = await load(saved);
    expect(api.trip.itineraryNames).toEqual(names);
    expect(api.trip.namesV).toBe(TRIP_NAMES_VERSION);
    await act(async () => root.unmount());
  });

  it('survives a save that is not JSON', async () => {
    const root = await load('{not json');
    expect(api.trip.itineraryNames).toEqual({});
    expect(api.itineraryName('park-city')).toBe('Park City');
    await act(async () => root.unmount());
  });
});
