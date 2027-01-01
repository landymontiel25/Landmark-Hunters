// My Places (privatePlaces.js): add by address (Nominatim's point only,
// nothing saved on a miss), add from GPS, edit, delete, rating, the private
// check-in (0 points, never checkins), the private itinerary stop, sharing
// with the word filter, and the map/search selectors that keep everyone
// else's private places out.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fs = vi.hoisted(() => ({ writes: [], rows: [], docs: {} }));
vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: { uid: 'ann' } } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  collection: (_db, ...path) => ({ path: path.join('/') }),
  collectionGroup: (_db, id) => ({ group: id }),
  query: (q, ...w) => ({ ...q, where: w }),
  where: (...a) => a,
  arrayUnion: (...a) => ({ union: a }),
  arrayRemove: (...a) => ({ remove: a }),
  serverTimestamp: () => 'SERVER_TS',
  getDocs: vi.fn(async () => ({ docs: fs.rows.map((r) => ({ id: r.id, data: () => r })) })),
  setDoc: vi.fn(async (ref, data) => fs.writes.push({ op: 'set', path: ref.path, data })),
  updateDoc: vi.fn(async (ref, data) => fs.writes.push({ op: 'update', path: ref.path, data })),
  deleteDoc: vi.fn(async (ref) => fs.writes.push({ op: 'delete', path: ref.path })),
  getDoc: vi.fn(async (ref) =>
    ref.path in fs.docs
      ? { exists: () => fs.docs[ref.path] != null, data: () => fs.docs[ref.path] }
      : { exists: () => true, data: () => ({ username: 'ann' }) }
  ),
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
  movePrivatePlace,
  addPrivatePlaceAtPin,
  findDuplicatePlace,
  privateCopyId,
  sharePlaceWith,
  sharePlaceWithMany,
  unsharePlace,
  findSharedCopy,
  changedFields,
  allowedSharedRows,
  privacyLine,
  subscribeSharedWithMe,
  readLiveSharedPlace,
  sharedFromLive,
  privateGroupStop,
  saveGroupStopCopy,
  PRIVATE_PLACE_KINDS,
  PRIVATE_SHARED_MAX,
  kindOf,
} from './privatePlaces';
import { onSnapshot } from 'firebase/firestore';

// A real point in Miami's catalog area (from Nominatim in the test's mock).
const MIAMI = { lat: 25.7617, lng: -80.1918 };

beforeEach(() => {
  fs.writes = [];
  fs.rows = [];
  fs.docs = {};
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
  it('edits name, kind, note and description, nothing else it is not given', async () => {
    await updatePrivatePlace('ann', 'pp1', { name: 'New', kind: 'bar', note: 'n', description: 'Rooftop <b>view</b>', source: 'gps', sharedFrom: { uid: 'x' } });
    expect(fs.writes[0]).toEqual({ op: 'update', path: 'users/ann/private_places/pp1', data: { name: 'New', kind: 'bar', note: 'n', description: 'Rooftop bview/b', updatedAt: 'SERVER_TS' } });
  });
  it('moves the exact pin (lat and lng together, with its label)', async () => {
    await movePrivatePlace('ann', 'pp1', { lat: 25.77, lng: -80.2, address: '2 Main' });
    expect(fs.writes[0].data).toEqual({ lat: 25.77, lng: -80.2, address: '2 Main', updatedAt: 'SERVER_TS' });
    await expect(updatePrivatePlace('ann', 'pp1', { lat: 1 })).rejects.toBeTruthy();
    await expect(updatePrivatePlace('ann', 'pp1', { lat: 91, lng: 0 })).rejects.toBeTruthy();
    expect(fs.writes).toHaveLength(1);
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
      { type: 'place_share', message: '@ann shared a place with you.', place: { name: 'Joe’s', address: '1 Main', lat: MIAMI.lat, lng: MIAMI.lng, kind: 'restaurant', note: 'Ask for the back room', placeId: 'pp1' } },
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
    const notice = { message: '@ann shared a place with you.', fromUid: 'ann', place: { name: 'Cafe', address: '1 Main', ...MIAMI, kind: 'bar', note: 'dm me' } };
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

describe('kinds', () => {
  it('match the app categories, with other last', () => {
    expect(PRIVATE_PLACE_KINDS.map((k) => k.id)).toEqual(['hotel', 'restaurant', 'cafe', 'bar', 'nightlife', 'attraction', 'art-culture', 'nature', 'shopping', 'hidden-gem', 'other']);
    expect(kindOf('nope').id).toBe('other');
  });
  it('are the same list firestore.rules takes', async () => {
    const { readFileSync } = await import('node:fs');
    const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
    const m = /function privatePlaceKind\(k\) \{\s*return k in \[([^\]]*)\]/.exec(rules);
    expect(m[1].split(',').map((x) => x.trim().replace(/'/g, ''))).toEqual(PRIVATE_PLACE_KINDS.map((k) => k.id));
  });
});

describe('add at a placed pin', () => {
  it('saves that exact point with source pin and the new fields', async () => {
    const id = await addPrivatePlaceAtPin('ann', { name: 'Secret cove', lat: 25.7, lng: -80.1, kind: 'nature', description: 'Down the stairs' });
    expect(fs.writes[0].path).toBe(`users/ann/private_places/${id}`);
    expect(fs.writes[0].data).toMatchObject({ lat: 25.7, lng: -80.1, source: 'pin', kind: 'nature', description: 'Down the stairs', photoURL: null, photoPath: null, sharedWith: [] });
  });
  it('saves nothing without a pin', async () => {
    await expect(addPrivatePlaceAtPin('ann', { name: 'X', lat: null, lng: 1 })).rejects.toBeTruthy();
    expect(fs.writes).toHaveLength(0);
  });
});

describe('no duplicates', () => {
  it('a new place with the same name within 40 m updates the one you have', async () => {
    const existing = [{ id: 'pp_old', name: 'Joe’s Cafe', ...MIAMI }];
    const id = await addPrivatePlaceAtPin('ann', { name: 'joes cafe', lat: MIAMI.lat + 0.0002, lng: MIAMI.lng, kind: 'cafe', note: 'again' }, { existing });
    expect(id).toBe('pp_old');
    expect(fs.writes).toEqual([{ op: 'update', path: 'users/ann/private_places/pp_old', data: { name: 'joes cafe', kind: 'cafe', note: 'again', updatedAt: 'SERVER_TS' } }]);
  });
  it('the same name far away, or another name close by, is a new place', async () => {
    const rows = [{ id: 'a', name: 'Cafe', ...MIAMI }];
    expect(findDuplicatePlace(rows, { name: 'Cafe', lat: MIAMI.lat + 0.01, lng: MIAMI.lng })).toBeNull();
    expect(findDuplicatePlace(rows, { name: 'Bar', ...MIAMI })).toBeNull();
    expect(findDuplicatePlace(rows, { name: 'CAFE!', ...MIAMI }).id).toBe('a');
  });
  it('reads your list when the caller has none', async () => {
    fs.rows = [{ id: 'pp_x', name: 'Hotel', ...MIAMI }];
    expect(await addPrivatePlaceHere('ann', { name: 'Hotel', coords: { ...MIAMI } })).toBe('pp_x');
    expect(fs.writes.map((w) => w.op)).toEqual(['update']);
  });
  it('a copy of the same origin is found by sharedFrom', () => {
    const rows = [{ id: 'pp_a', name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'bob', name: 'bob', placeId: 'pp1' } }];
    expect(findDuplicatePlace(rows, { name: 'Renamed', lat: 0, lng: 0, sharedFrom: { uid: 'bob', placeId: 'pp1' } }).id).toBe('pp_a');
    // Another of the sharer's places with the same name is another place.
    expect(findDuplicatePlace(rows, { name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'bob', placeId: 'pp2' } })).toBeNull();
  });
});

describe('saving a shared place: one copy per origin (sv_ ids)', () => {
  const shared = { name: 'Cafe', address: '1 Main', ...MIAMI, kind: 'cafe', note: 'theirs', description: 'd', photoURL: 'https://firebasestorage.googleapis.com/v0/b/x/o/p?token=t', placeId: 'pp1', from: { uid: 'ann', name: 'ann' } };
  it('the first save creates sv_{creator}_{placeId}, yours to edit', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = null;
    const id = await saveSharedPlace('bob', shared, { existing: [] });
    expect(id).toBe(privateCopyId('ann', 'pp1'));
    expect(id).toBe('sv_ann_pp1');
    expect(fs.writes[0]).toMatchObject({ op: 'set', path: 'users/bob/private_places/sv_ann_pp1' });
    expect(fs.writes[0].data).toMatchObject({ source: 'shared', sharedFrom: { uid: 'ann', name: 'ann', placeId: 'pp1' }, photoURL: shared.photoURL, photoPath: null, myRating: null, visits: [], sharedWith: [] });
  });
  it('saving again updates that copy, keeping your note, rating and visits', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = { name: 'Cafe', note: 'mine', myRating: 5, visits: [{ at: 1 }] };
    const id = await saveSharedPlace('bob', { ...shared, name: 'Cafe 2' });
    expect(id).toBe('sv_ann_pp1');
    expect(fs.writes).toHaveLength(1);
    expect(fs.writes[0].op).toBe('update');
    expect(fs.writes[0].data).not.toHaveProperty('note');
    expect(fs.writes[0].data).not.toHaveProperty('myRating');
    expect(fs.writes[0].data).not.toHaveProperty('visits');
    // Your name for it stays; their details refresh.
    expect(fs.writes[0].data).not.toHaveProperty('name');
    expect(fs.writes[0].data).toMatchObject({ description: 'd', kind: 'cafe', photoURL: shared.photoURL });
  });
  it('updating your copy keeps a photo of your own', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = { name: 'Our cafe', photoURL: 'https://firebasestorage.googleapis.com/mine', photoPath: 'private_place_photos/bob/sv_ann_pp1/1.jpg' };
    await saveSharedPlace('bob', shared);
    expect(fs.writes[0].data).not.toHaveProperty('photoURL');
    expect(fs.writes[0].data).not.toHaveProperty('photoPath');
    expect(fs.writes[0].data).not.toHaveProperty('name');
  });
  it('a shared place never folds into a place of your own with the same name', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = null;
    const mine = { id: 'pp_mine', name: 'Cafe', ...MIAMI, note: 'my own', source: 'gps' };
    const id = await saveSharedPlace('bob', shared, { existing: [mine] });
    expect(id).toBe('sv_ann_pp1');
    expect(fs.writes.map((w) => `${w.op} ${w.path}`)).toEqual(['set users/bob/private_places/sv_ann_pp1']);
  });
  it('an older notice (no placeId) also never folds into your own place, only an older copy from the same sharer', async () => {
    const mine = { id: 'pp_mine', name: 'Cafe', ...MIAMI, source: 'gps' };
    const old = { ...shared, placeId: null };
    const id = await saveSharedPlace('bob', old, { existing: [mine] });
    expect(id).not.toBe('pp_mine');
    expect(fs.writes[0].op).toBe('set');
    fs.writes = [];
    const copy = { id: 'pp_copy', name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'ann', name: 'ann' } };
    expect(await saveSharedPlace('bob', old, { existing: [mine, copy] })).toBe('pp_copy');
    expect(fs.writes[0]).toMatchObject({ op: 'update', path: 'users/bob/private_places/pp_copy' });
    expect(fs.writes[0].data).not.toHaveProperty('name');
  });
  it('a place you make yourself never folds into a copy you saved with the same name', async () => {
    const copy = { id: 'sv_bob_pp1', name: 'Cafe', ...MIAMI, source: 'shared', sharedFrom: { uid: 'bob', name: 'bob', placeId: 'pp1' } };
    expect(findDuplicatePlace([copy], { name: 'Cafe', ...MIAMI })).toBeNull();
    const id = await addPrivatePlaceAtPin('ann', { name: 'Cafe', ...MIAMI }, { existing: [copy] });
    expect(id).not.toBe('sv_bob_pp1');
    expect(fs.writes[0].op).toBe('set');
  });
  it('Update my copy leaves what you changed yourself (localEdits), and a photo you removed stays removed', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = { name: 'Mine', kind: 'bar', description: 'my words', lat: 1, lng: 1, photoURL: null, photoPath: null, localEdits: ['kind', 'description', 'pin', 'photo'] };
    await saveSharedPlace('bob', shared);
    expect(fs.writes).toHaveLength(1);
    const d = fs.writes[0].data;
    for (const k of ['name', 'kind', 'description', 'lat', 'lng', 'address', 'photoURL', 'photoPath']) expect(d).not.toHaveProperty(k);
    fs.writes = [];
    fs.docs['users/bob/private_places/sv_ann_pp1'] = { name: 'Mine', localEdits: ['name'] };
    await saveSharedPlace('bob', shared);
    expect(fs.writes[0].data).toMatchObject({ kind: 'cafe', description: 'd', lat: MIAMI.lat, photoURL: shared.photoURL });
  });
  it('an edit records which fields changed (localEdits, kept to the known ones)', async () => {
    const before = { name: 'Cafe', kind: 'cafe', description: '', note: '', lat: 1, lng: 2 };
    expect(changedFields(before, { name: 'Cafe', kind: 'bar', description: 'x', note: '', lat: 1, lng: 3, photo: true })).toEqual(['kind', 'description', 'pin', 'photo']);
    await updatePrivatePlace('bob', 'sv_ann_pp1', { kind: 'bar', localEdits: ['kind', 'kind', 'sharedFrom'] });
    expect(fs.writes[0].data.localEdits).toEqual({ union: ['kind'] });
  });
  it('findSharedCopy: sv_ id or the same origin only', () => {
    const rows = [
      { id: 'pp_mine', name: 'Cafe', ...MIAMI },
      { id: 'sv_ann_pp1', name: 'Renamed', lat: 0, lng: 0, sharedFrom: { uid: 'ann', name: 'ann', placeId: 'pp1' } },
    ];
    expect(findSharedCopy(rows, { name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'ann', placeId: 'pp1' } }).id).toBe('sv_ann_pp1');
    expect(findSharedCopy(rows, { name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'ann', placeId: 'pp2' } })).toBeNull();
    expect(findSharedCopy(rows, { name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'cal' } })).toBeNull();
  });
  it('an older copy saved before placeIds is updated, not doubled', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = null;
    const id = await saveSharedPlace('bob', shared, { existing: [{ id: 'pp_old', name: 'Cafe', ...MIAMI, sharedFrom: { uid: 'ann', name: 'ann' } }] });
    expect(id).toBe('pp_old');
    expect(fs.writes.map((w) => `${w.op} ${w.path}`)).toEqual(['update users/bob/private_places/pp_old']);
  });
  it('never touches the creator’s doc', async () => {
    fs.docs['users/bob/private_places/sv_ann_pp1'] = null;
    await saveSharedPlace('bob', shared, { existing: [] });
    expect(fs.writes.some((w) => w.path.startsWith('users/ann/'))).toBe(false);
  });
  it('a notice with a placeId reads back with it', () => {
    const s = readSharedPlace({ message: '@ann shared a place with you.', fromUid: 'ann', place: { name: 'Cafe', address: '', ...MIAMI, kind: 'cafe', note: '', placeId: 'pp1' } });
    expect(s).toMatchObject({ placeId: 'pp1', from: { uid: 'ann' } });
    expect(readSharedPlace({ message: '', fromUid: 'ann', place: { name: 'Cafe', address: '', ...MIAMI, kind: 'cafe', note: '', placeId: 'a/b' } }).placeId).toBeNull();
  });
});

describe('live sharing', () => {
  const place = { id: 'pp1', name: 'Cafe', address: '', ...MIAMI, kind: 'cafe', note: '', sharedWith: [] };
  it('sharePlaceWith adds the reader and sends the notice in the same write', async () => {
    const tx = { update: vi.fn() };
    const send = vi.fn(async (_to, _n, opts) => opts.write(tx));
    await sharePlaceWith('ann', place, 'bob', { username: 'ann' }, send);
    expect(send.mock.calls[0][0]).toBe('bob');
    expect(send.mock.calls[0][1]).toMatchObject({ type: 'place_share', place: { placeId: 'pp1' } });
    expect(send.mock.calls[0][2].pair).toBe(false);
    expect(tx.update).toHaveBeenCalledWith({ path: 'users/ann/private_places/pp1' }, { sharedWith: { union: ['bob'] }, tripSharedWith: { remove: ['bob'] }, updatedAt: 'SERVER_TS' });
  });
  it('a refused notice (not a friend) shares nothing', async () => {
    const send = vi.fn(async () => {
      throw new Error('friends only');
    });
    await expect(sharePlaceWith('ann', place, 'eve', { username: 'ann' }, send)).rejects.toThrow('friends only');
    expect(fs.writes).toHaveLength(0);
  });
  it('without a notice it only adds the reader; never yourself; at most 50', async () => {
    await sharePlaceWith('ann', place, 'bob', { notify: false });
    expect(fs.writes[0]).toEqual({ op: 'update', path: 'users/ann/private_places/pp1', data: { sharedWith: { union: ['bob'] }, tripSharedWith: { remove: ['bob'] }, updatedAt: 'SERVER_TS' } });
    await expect(sharePlaceWith('ann', place, 'ann', { notify: false })).rejects.toBeTruthy();
    const full = { ...place, sharedWith: Array.from({ length: PRIVATE_SHARED_MAX }, (_, i) => `u${i}`) };
    await expect(sharePlaceWith('ann', full, 'bob', { notify: false })).rejects.toBeTruthy();
    await expect(sharePlaceWithMany('ann', full, ['bob'])).rejects.toBeTruthy();
  });
  it('sharePlaceWithMany adds only new readers, in one write', async () => {
    await sharePlaceWithMany('ann', { ...place, sharedWith: ['bob'] }, ['bob', 'cat', 'ann', 'cat']);
    expect(fs.writes[0].data.sharedWith).toEqual({ union: ['cat'] });
  });
  it('unshare removes one reader, or everyone you shared it with directly', async () => {
    const p = { ...place, sharedWith: ['bob', 'cat', 'dee'], tripSharedWith: ['dee'] };
    await unsharePlace('ann', p, 'bob');
    await unsharePlace('ann', p, 'all');
    expect(fs.writes.map((w) => w.data.sharedWith)).toEqual([{ remove: ['bob'] }, { remove: ['bob', 'cat'] }]);
    expect(fs.writes.map((w) => w.data.tripSharedWith)).toEqual([{ remove: ['bob'] }, { remove: ['bob', 'cat'] }]);
    fs.writes = [];
    // Only trip readers left: Unshare all has nothing to do (the trip would share it again).
    await unsharePlace('ann', { ...place, sharedWith: ['dee'], tripSharedWith: ['dee'] }, 'all');
    expect(fs.writes).toHaveLength(0);
  });
  it('"Shared with me" shows only friends and trip co-members, never anyone blocked', () => {
    const rows = [{ ownerUid: 'bob' }, { ownerUid: 'eve' }, { ownerUid: 'cy' }, { ownerUid: 'dee' }, { ownerUid: null }];
    const out = allowedSharedRows(rows, { friendUids: new Set(['bob', 'dee']), coMemberUids: new Set(['cy']), hiddenUids: new Set(['dee']) });
    expect(out.map((r) => r.ownerUid)).toEqual(['bob', 'cy']);
    expect(allowedSharedRows(rows, {})).toEqual([]);
  });
  it('says who sees it', () => {
    expect(privacyLine({ sharedWith: [] })).toBe('Private place. Only you see it.');
    expect(privacyLine({ sharedWith: ['bob'] })).toBe('Private place. Only you and people you share with see it.');
  });
  it('subscribeSharedWithMe queries the collection group on sharedWith and filters what shows', () => {
    const rows = [];
    onSnapshot.mockImplementationOnce((q, next) => {
      expect(q).toEqual({ group: 'private_places', where: [['sharedWith', 'array-contains', 'bob']] });
      const d = (owner, id, data) => ({ id, data: () => data, ref: { parent: { parent: { id: owner } } } });
      next({
        docs: [
          d('ann', 'pp1', { name: 'Cafe', ...MIAMI, kind: 'cafe', note: 'dm me', description: 'ok', photoURL: 'javascript:x' }),
          d('ann', 'pp2', { name: 'shit hole', ...MIAMI }),
          d('bob', 'pp3', { name: 'Mine', ...MIAMI }),
        ],
      });
      return () => {};
    });
    subscribeSharedWithMe('bob', (r) => rows.push(...r));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'pp1', ownerUid: 'ann', name: 'Cafe', note: '', description: 'ok', photoURL: null, filtered: true, shared: true });
    expect(sharedFromLive(rows[0], 'ann')).toMatchObject({ placeId: 'pp1', from: { uid: 'ann', name: 'ann' } });
  });
  it('a live shared place never reads as your own', () => {
    expect(readLiveSharedPlace({ id: 'x', ownerUid: 'bob', name: 'A', ...MIAMI }, 'bob')).toBeNull();
  });
});

describe('group trip private stop', () => {
  it('has the fixed shape', () => {
    expect(privateGroupStop('ann', { id: 'pp1', name: 'Hotel', ...MIAMI, kind: 'hotel', note: 'secret' })).toEqual({ id: 'private:ann:pp1', private: true, ownerUid: 'ann', placeId: 'pp1', name: 'Hotel', lat: MIAMI.lat, lng: MIAMI.lng, kind: 'hotel' });
  });
  it('a member saves their own sv_ copy from the live doc (or the snapshot)', async () => {
    const stop = privateGroupStop('ann', { id: 'pp1', name: 'Hotel', ...MIAMI, kind: 'hotel' });
    fs.docs['users/ann/private_places/pp1'] = { name: 'Hotel Live', ...MIAMI, kind: 'hotel', note: '', description: 'desc' };
    fs.docs['users/bob/private_places/sv_ann_pp1'] = null;
    expect(await saveGroupStopCopy('bob', stop, { ownerName: 'ann', existing: [] })).toBe('sv_ann_pp1');
    expect(fs.writes[0]).toMatchObject({ op: 'set', path: 'users/bob/private_places/sv_ann_pp1', data: { name: 'Hotel Live', description: 'desc', sharedFrom: { uid: 'ann', name: 'ann', placeId: 'pp1' } } });
    fs.writes = [];
    fs.docs['users/ann/private_places/pp1'] = null;
    fs.docs['users/cat/private_places/sv_ann_pp1'] = null;
    await saveGroupStopCopy('cat', stop, { existing: [] });
    expect(fs.writes[0].data.name).toBe('Hotel');
  });
  it('the creator has nothing to copy', async () => {
    const stop = privateGroupStop('ann', { id: 'pp1', name: 'Hotel', ...MIAMI, kind: 'hotel' });
    expect(await saveGroupStopCopy('ann', stop)).toBe('pp1');
    expect(fs.writes).toHaveLength(0);
  });
});
