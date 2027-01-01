// My Places (privatePlaces.js): add by address (Nominatim's point only,
// nothing saved on a miss), add from GPS, edit, delete, rating, the private
// check-in (0 points, never checkins), the private itinerary stop, sharing
// with the word filter, and the map/search selectors that keep everyone
// else's private places out.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fs = vi.hoisted(() => ({ writes: [] }));
vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: { uid: 'ann' } } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  serverTimestamp: () => 'SERVER_TS',
  setDoc: vi.fn(async (ref, data) => fs.writes.push({ op: 'set', path: ref.path, data })),
  updateDoc: vi.fn(async (ref, data) => fs.writes.push({ op: 'update', path: ref.path, data })),
  deleteDoc: vi.fn(async (ref) => fs.writes.push({ op: 'delete', path: ref.path })),
  getDoc: vi.fn(async () => ({ exists: () => true, data: () => ({ username: 'ann' }) })),
  onSnapshot: vi.fn(),
}));
vi.mock('./geocode', () => ({ geocodeLocation: vi.fn() }));
vi.mock('./notifications', () => ({ sendInvite: vi.fn(async () => {}) }));

import { geocodeLocation } from './geocode';
import { sendInvite } from './notifications';
import {
  ADDRESS_NOT_FOUND_MESSAGE,
  SHARE_FILTERED_MESSAGE,
  addPrivatePlaceByAddress,
  addPrivatePlaceHere,
  updatePrivatePlace,
  ratePrivatePlace,
  deletePrivatePlace,
  logPrivateVisit,
  privateCheckInStatus,
  privateTripStop,
  ownPrivatePins,
  withoutPrivate,
  placeSharePayload,
  sharePrivatePlace,
  readSharedPlace,
  saveSharedPlace,
} from './privatePlaces';

// A real point in Miami's catalog area (from Nominatim in the test's mock).
const MIAMI = { lat: 25.7617, lng: -80.1918 };

beforeEach(() => {
  fs.writes = [];
  vi.clearAllMocks();
});

describe('add by address', () => {
  it('saves the point Nominatim returned for that address, with no region fallback', async () => {
    geocodeLocation.mockResolvedValueOnce({ ...MIAMI });
    const id = await addPrivatePlaceByAddress('ann', { name: 'Our hotel', address: '1 Main St, Miami', kind: 'hotel', note: 'Room 4' });
    expect(geocodeLocation).toHaveBeenCalledWith('1 Main St, Miami');
    expect(geocodeLocation.mock.calls[0]).toHaveLength(1);
    expect(fs.writes).toHaveLength(1);
    const w = fs.writes[0];
    expect(w.path).toBe(`users/ann/private_places/${id}`);
    expect(w.data).toMatchObject({ name: 'Our hotel', lat: MIAMI.lat, lng: MIAMI.lng, address: '1 Main St, Miami', source: 'address', kind: 'hotel', note: 'Room 4', myRating: null, visits: [] });
  });

  it('saves nothing and explains when the address is not found', async () => {
    geocodeLocation.mockResolvedValueOnce(null);
    await expect(addPrivatePlaceByAddress('ann', { name: 'Cafe', address: 'nowhere at all' })).rejects.toMatchObject({ userMessage: ADDRESS_NOT_FOUND_MESSAGE });
    geocodeLocation.mockResolvedValueOnce({ lat: NaN, lng: 1 });
    await expect(addPrivatePlaceByAddress('ann', { name: 'Cafe', address: 'x' })).rejects.toMatchObject({ userMessage: ADDRESS_NOT_FOUND_MESSAGE });
    expect(fs.writes).toHaveLength(0);
  });

  it('needs a name and an address before looking anything up', async () => {
    await expect(addPrivatePlaceByAddress('ann', { name: ' ', address: '1 Main' })).rejects.toBeTruthy();
    await expect(addPrivatePlaceByAddress('ann', { name: 'A', address: '' })).rejects.toBeTruthy();
    expect(geocodeLocation).not.toHaveBeenCalled();
  });

  it('keeps the words plain text', async () => {
    geocodeLocation.mockResolvedValueOnce({ ...MIAMI });
    await addPrivatePlaceByAddress('ann', { name: '<b>Bar</b>   X', address: '1 Main', kind: 'nope' });
    expect(fs.writes[0].data).toMatchObject({ name: 'bBar/b X', kind: 'other' });
  });
});

describe('add from GPS', () => {
  it('saves your fix with the street label', async () => {
    await addPrivatePlaceHere('ann', { name: 'Hidden beach', coords: { ...MIAMI }, address: '10 Ocean Dr, Miami Beach', kind: 'hidden-gem' });
    expect(fs.writes[0].data).toMatchObject({ lat: MIAMI.lat, lng: MIAMI.lng, address: '10 Ocean Dr, Miami Beach', source: 'gps', kind: 'hidden-gem' });
  });
  it('saves nothing without a fix', async () => {
    await expect(addPrivatePlaceHere('ann', { name: 'X', coords: null })).rejects.toBeTruthy();
    expect(fs.writes).toHaveLength(0);
  });
});

describe('edit, rate, delete', () => {
  it('edits only name, kind and note', async () => {
    await updatePrivatePlace('ann', 'pp1', { name: 'New', kind: 'bar', note: 'n', lat: 1 });
    expect(fs.writes[0]).toEqual({ op: 'update', path: 'users/ann/private_places/pp1', data: { name: 'New', kind: 'bar', note: 'n', updatedAt: 'SERVER_TS' } });
  });
  it('rates 1 to 5, anything else clears it', async () => {
    await ratePrivatePlace('ann', 'pp1', 4);
    await ratePrivatePlace('ann', 'pp1', 9);
    await ratePrivatePlace('ann', 'pp1', null);
    expect(fs.writes.map((w) => w.data.myRating)).toEqual([4, null, null]);
  });
  it('deletes your own doc', async () => {
    await deletePrivatePlace('ann', 'pp1');
    expect(fs.writes[0]).toEqual({ op: 'delete', path: 'users/ann/private_places/pp1' });
  });
});

describe('private check-in', () => {
  const place = { id: 'pp1', name: 'Hotel', ...MIAMI, visits: [{ at: 1 }] };
  it('logs a visit on the place, pays 0 points and never writes a check-in', async () => {
    const points = await logPrivateVisit('ann', place, { ...MIAMI }, 1000);
    expect(points).toBe(0);
    expect(fs.writes).toEqual([{ op: 'update', path: 'users/ann/private_places/pp1', data: { visits: [{ at: 1 }, { at: 1000 }], updatedAt: 'SERVER_TS' } }]);
    expect(fs.writes.some((w) => /checkins|leaderboard|points/.test(w.path))).toBe(false);
  });
  it('refuses when you are not there', async () => {
    const far = { lat: MIAMI.lat + 0.05, lng: MIAMI.lng };
    expect(privateCheckInStatus(place, far).ok).toBe(false);
    await expect(logPrivateVisit('ann', place, far)).rejects.toBeTruthy();
    expect(fs.writes).toHaveLength(0);
  });
});

describe('itinerary stop', () => {
  it('is flagged private, in the nearest city', () => {
    const at = privateTripStop({ id: 'pp1', name: 'Hotel', address: '1 Main', ...MIAMI });
    expect(at.regionId).toBe('miami');
    expect(at.stop).toMatchObject({ id: 'private:pp1', name: 'Hotel', private: true });
  });
  it('is null far from every city', () => {
    expect(privateTripStop({ id: 'pp1', name: 'X', lat: -75, lng: 0 })).toBeNull();
  });
  it('withoutPrivate leaves private stops out', () => {
    expect(withoutPrivate([{ id: 'a' }, { id: 'b', private: true }])).toEqual([{ id: 'a' }]);
  });
});

describe('sharing with a friend', () => {
  const place = { id: 'pp1', name: 'Joe’s', address: '1 Main', ...MIAMI, kind: 'restaurant', note: 'Ask for the back room', myRating: 5, visits: [{ at: 1 }] };
  it('sends a place_share copy with only the shared fields, as a tag (no one-a-day pair)', async () => {
    await sharePrivatePlace({ toUid: 'bob', place, username: 'ann' });
    expect(sendInvite).toHaveBeenCalledWith(
      'bob',
      { type: 'place_share', message: '@ann shared a place with you.', place: { name: 'Joe’s', address: '1 Main', lat: MIAMI.lat, lng: MIAMI.lng, kind: 'restaurant', note: 'Ask for the back room' } },
      { pair: false }
    );
  });
  it('refuses text the word filter flags, before sending', async () => {
    expect(placeSharePayload({ ...place, note: 'dm me on cash app' })).toBeNull();
    await expect(sharePrivatePlace({ toUid: 'bob', place: { ...place, note: 'call 215 555 0100' }, username: 'ann' })).rejects.toMatchObject({ userMessage: SHARE_FILTERED_MESSAGE });
    expect(sendInvite).not.toHaveBeenCalled();
  });
  it('needs a username', async () => {
    await expect(sharePrivatePlace({ toUid: 'bob', place, username: null })).rejects.toBeTruthy();
  });
  it('filters what the friend sees, and hides a share whose name fails', () => {
    const notice = { message: '@ann shared a place with you.', fromUid: 'ann', place: { name: 'Cafe', address: '1 Main', ...MIAMI, kind: 'bar', note: 'venmo me' } };
    expect(readSharedPlace(notice)).toMatchObject({ name: 'Cafe', address: '1 Main', note: '', filtered: true, from: { uid: 'ann', name: 'ann' } });
    expect(readSharedPlace({ ...notice, place: { ...notice.place, name: 'shit hole' } })).toBeNull();
    expect(readSharedPlace({ ...notice, place: { ...notice.place, lat: 'x' } })).toBeNull();
  });
  it('saves a friend’s share as your own private copy', async () => {
    const shared = readSharedPlace({ message: '@ann shared a place with you.', fromUid: 'ann', place: { name: 'Cafe', address: '', ...MIAMI, kind: 'bar', note: '' } });
    await saveSharedPlace('bob', shared);
    expect(fs.writes[0].path).toMatch(/^users\/bob\/private_places\/pp_/);
    expect(fs.writes[0].data).toMatchObject({ source: 'shared', sharedFrom: { uid: 'ann', name: 'ann' }, lat: MIAMI.lat });
  });
});

describe('never on anyone else’s map or in search', () => {
  const rows = [
    { id: 'a', ownerUid: 'ann', name: 'Mine', ...MIAMI },
    { id: 'b', ownerUid: 'bob', name: 'Bob’s', ...MIAMI },
    { id: 'c', ownerUid: 'ann', name: 'No point', lat: null, lng: null },
  ];
  it('the map draws only the viewer’s own places', () => {
    expect(ownPrivatePins(rows, 'ann').map((p) => p.id)).toEqual(['a']);
    expect(ownPrivatePins(rows, 'bob').map((p) => p.id)).toEqual(['b']);
    expect(ownPrivatePins(rows, 'cat')).toEqual([]);
    expect(ownPrivatePins(rows, null)).toEqual([]);
  });
  it('a saved private place never joins the landmark catalog or public search', async () => {
    geocodeLocation.mockResolvedValueOnce({ ...MIAMI });
    await addPrivatePlaceByAddress('ann', { name: 'Zzyzx Private Hideaway', address: '1 Main' });
    const { ALL_LANDMARKS } = await import('../data/regions');
    const { SEARCHABLE_PLACES } = await import('../data/places');
    const hit = (list) => list.some((l) => /Zzyzx Private Hideaway/.test(l.name || '') || String(l.id || '').startsWith('pp_') || l.private);
    expect(hit(ALL_LANDMARKS)).toBe(false);
    expect(hit(SEARCHABLE_PLACES)).toBe(false);
  });
});
