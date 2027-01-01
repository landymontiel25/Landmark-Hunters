// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { saveTripSnapshot, saveTripSnapshots, readTripSnapshot, withSnapshot, offlineTripNote, tripOrder } from './tripSnapshot';

// 3:42 PM on Dec 31 on this device's clock: the note reads the phone's own
// time zone, so the fixture is built in local time (CI runs UTC and Eastern).
const at = new Date(2026, 11, 31, 15, 42).getTime();
const miami = [
  { id: 'vizcaya', name: 'Vizcaya', address: '3251 S Miami Ave', hours: '9:30 to 4:30', lat: 25.74, lng: -80.21, categories: ['history'], images: ['x.jpg'] },
  { id: 'wynwood', name: 'Wynwood Walls', lat: 25.8, lng: -80.2, categories: ['art'] },
];

beforeEach(() => localStorage.clear());

describe('the saved trip for airplane mode (pre-launch, 2026-12-31)', () => {
  it('keeps names, addresses, hours, notes and order, nothing that cannot be stored', () => {
    saveTripSnapshot('me', 'miami', ['wynwood', 'vizcaya'], miami, { nowMs: at, notes: (id) => (id === 'vizcaya' ? 'Go early' : null) });
    const s = readTripSnapshot('me', 'miami');
    expect(s.at).toBe(at);
    expect(s.stops.map((x) => x.id)).toEqual(['wynwood', 'vizcaya']);
    expect(s.stops[1]).toMatchObject({ name: 'Vizcaya', address: '3251 S Miami Ave', hours: '9:30 to 4:30', note: 'Go early', lat: 25.74 });
    expect(s.stops[1].images).toBeUndefined();
  });

  it('a stop that did not load this time keeps its last known copy', () => {
    saveTripSnapshot('me', 'miami', ['vizcaya', 'wynwood'], miami, { nowMs: at });
    saveTripSnapshot('me', 'miami', ['vizcaya', 'wynwood'], [miami[0]], { nowMs: at + 1000 });
    expect(readTripSnapshot('me', 'miami').stops.map((x) => x.name)).toEqual(['Vizcaya', 'Wynwood Walls']);
  });

  it('offline, fills the stops that could not load and marks them', () => {
    saveTripSnapshot('me', 'miami', ['vizcaya', 'wynwood'], miami, { nowMs: at });
    const { stops, used } = withSnapshot('miami', ['vizcaya', 'wynwood'], [miami[0]], readTripSnapshot('me', 'miami'));
    expect(used).toBe(true);
    expect(stops.map((x) => x.id)).toEqual(['vizcaya', 'wynwood']);
    expect(stops[1]).toMatchObject({ name: 'Wynwood Walls', regionId: 'miami', fromSnapshot: true });
    // A stop taken off the trip is not brought back.
    expect(withSnapshot('miami', ['vizcaya'], [miami[0]], readTripSnapshot('me', 'miami')).used).toBe(false);
  });

  it('says when the copy is from', () => {
    expect(offlineTripNote(at, at + 60000)).toBe('Offline, showing your saved trip from 3:42 PM.');
    expect(offlineTripNote(at, at + 3 * 86400000)).toBe('Offline, showing your saved trip from Dec 31, 3:42 PM.');
    // "Today" is the phone's local day: 11:50 PM is yesterday at 12:10 AM.
    const late = new Date(2026, 11, 30, 23, 50).getTime();
    expect(offlineTripNote(late, new Date(2026, 11, 31, 0, 10).getTime())).toBe('Offline, showing your saved trip from Dec 30, 11:50 PM.');
    expect(offlineTripNote(late, new Date(2026, 11, 30, 23, 59).getTime())).toBe('Offline, showing your saved trip from 11:50 PM.');
    expect(offlineTripNote(undefined)).toBe('Offline, showing your saved trip.');
  });

  it('is kept per account, and not at all when signed out', () => {
    saveTripSnapshot('me', 'miami', ['vizcaya'], miami, { nowMs: at, notes: () => 'Go early' });
    expect(localStorage.getItem('lh.tripSnapshot.v1.me')).toContain('Go early');
    expect(readTripSnapshot('other', 'miami')).toBeNull();
    saveTripSnapshot(null, 'miami', ['vizcaya'], miami, { nowMs: at });
    expect(Object.keys(localStorage).filter((k) => k.startsWith('lh.tripSnapshot'))).toEqual(['lh.tripSnapshot.v1.me']);
  });

  it('every city in the trip is saved on each change, and a removed city goes', () => {
    const trip = { byRegion: { miami: ['vizcaya'] }, placesByRegion: { miami: [{ id: 'web-1', name: 'Joe’s', address: '11 Washington Ave' }] } };
    expect(tripOrder(trip, 'miami')).toEqual(['vizcaya', 'web-1']);
    saveTripSnapshots('me', trip, () => [miami[0], { ...trip.placesByRegion.miami[0], external: true }], { nowMs: at });
    expect(readTripSnapshot('me', 'miami').stops.map((x) => [x.id, x.external])).toEqual([['vizcaya', false], ['web-1', true]]);
    saveTripSnapshots('me', { byRegion: {}, placesByRegion: {} }, () => [], { nowMs: at });
    expect(readTripSnapshot('me', 'miami')).toBeNull();
  });
});

describe('useTripSnapshot (the Itinerary in airplane mode)', () => {
  it('keeps the copy fresh online, and offline shows the saved stops with the note', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const { createRoot } = await import('react-dom/client');
    const { act, createElement } = await import('react');
    const { useTripSnapshot } = await import('./tripSnapshot');
    let seen = null;
    const Probe = (props) => {
      seen = useTripSnapshot(props);
      return null;
    };
    const el = document.createElement('div');
    const root = createRoot(el);
    const ids = ['vizcaya', 'wynwood'];
    await act(async () => root.render(createElement(Probe, { uid: 'me', regionId: 'miami', ids, stops: miami, online: true })));
    expect(seen.note).toBeNull();
    expect(readTripSnapshot('me', 'miami').stops.map((s) => s.id)).toEqual(ids);
    // Offline: the pack didn't load, so only the bundled stop is live.
    await act(async () => root.render(createElement(Probe, { uid: 'me', regionId: 'miami', ids, stops: [miami[0]], online: false })));
    expect(seen.stops.map((s) => s.name)).toEqual(['Vizcaya', 'Wynwood Walls']);
    expect(seen.note).toMatch(/^Offline, showing your saved trip from /);
    // Offline never overwrites the copy with the smaller list.
    expect(readTripSnapshot('me', 'miami').stops).toHaveLength(2);
    // Offline but every stop loaded: nothing came from the copy, so no note.
    await act(async () => root.render(createElement(Probe, { uid: 'me', regionId: 'miami', ids, stops: miami, online: false })));
    expect(seen.note).toBeNull();
    // Another account on this phone sees nothing of it.
    await act(async () => root.render(createElement(Probe, { uid: 'other', regionId: 'miami', ids, stops: [miami[0]], online: false })));
    expect(seen.stops.map((s) => s.id)).toEqual(['vizcaya']);
    expect(seen.note).toBeNull();
    await act(async () => root.unmount());
  });
});
