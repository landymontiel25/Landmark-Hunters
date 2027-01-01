import { describe, it, expect, vi } from 'vitest';

const batch = vi.hoisted(() => ({ update: vi.fn(), commit: vi.fn(async () => {}) }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, ...path) => ({ id: 't1', path: path.join('/') })),
  writeBatch: vi.fn(() => batch),
  collectionGroup: vi.fn(),
  addDoc: vi.fn(async () => ({ id: 't1' })),
  updateDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromServer: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  arrayUnion: vi.fn((...a) => ({ union: a })),
  arrayRemove: vi.fn((...a) => ({ remove: a })),
  deleteField: vi.fn(() => 'DELETE'),
  runTransaction: vi.fn(async (_db, fn) => fn(tripTx)),
}));
// refreshPrivateStopsOnTrips reads the trip and writes it back in a transaction.
const tripTx = vi.hoisted(() => ({ data: null, get: vi.fn(async () => ({ exists: () => true, data: () => tripTx.data })), update: vi.fn() }));
vi.mock('./firebase', () => ({ db: {} }));
// sendInvite runs the invite's own write against a fake transaction, so a
// test can see exactly what the trip write holds.
const tx = vi.hoisted(() => ({ set: vi.fn(), update: vi.fn(), get: vi.fn(async () => ({ exists: () => true, data: () => ({ name: 'Stored' }) })) }));
const sendInvite = vi.hoisted(() =>
  vi.fn(async (uid, notice, { read, write } = {}) => {
    const extra = read ? await read(tx) : undefined;
    write?.(tx, extra);
    return typeof notice === 'function' ? notice(extra) : notice;
  })
);
vi.mock('./notifications', () => ({
  sendInvite,
  groupInviteMessage: (n) => `You were invited to a group trip: ${n}`,
}));

import { addDoc, updateDoc, getDocsFromServer } from 'firebase/firestore';
import { createGroupTrip, addGroupMember, addGroupPlace, removeGroupMember, MAX_GROUP_MEMBERS, withUnshownIds, addPrivateGroupStop, syncPrivateStopSharing, syncMyPrivateStopSharing, refreshPrivateStopsOnTrips, removeGroupStopById } from './groupTrips';

describe('private places stay out of group trips', () => {
  it('createGroupTrip leaves private stops out of the shared places', async () => {
    addDoc.mockClear();
    await createGroupTrip({
      ownerUid: 'o',
      ownerName: 'O',
      name: 'T',
      regionId: 'miami',
      places: [
        { id: 'web1', name: 'Cafe', lat: 1, lng: 2 },
        { id: 'private:pp1', name: 'Our hotel', lat: 1, lng: 2, private: true },
      ],
    });
    expect(addDoc.mock.calls[0][1].places).toEqual([{ id: 'web1', name: 'Cafe', lat: 1, lng: 2 }]);
  });
  it('addGroupPlace refuses a private place', async () => {
    updateDoc.mockClear();
    await addGroupPlace({ id: 't', places: [] }, { id: 'private:pp1', name: 'Our hotel', private: true });
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe('a private place the creator puts on a group trip', () => {
  const place = { id: 'pp1', name: 'Our hotel', lat: 25.76, lng: -80.19, kind: 'hotel', note: 'secret', sharedWith: ['cat'] };
  const trip = { id: 'g1', memberUids: ['ann', 'bob', 'cat'], places: [] };
  const stop = { id: 'private:ann:pp1', private: true, ownerUid: 'ann', placeId: 'pp1', name: 'Our hotel', lat: 25.76, lng: -80.19, kind: 'hotel' };
  it('adds the stop and shares the place with every other member, in one write', async () => {
    batch.update.mockClear();
    batch.commit.mockClear();
    expect(await addPrivateGroupStop(trip, 'ann', place)).toEqual(stop);
    expect(batch.update.mock.calls).toEqual([
      [{ id: 't1', path: 'users/ann/private_places/pp1' }, { sharedWith: { union: ['bob'] }, tripSharedWith: { union: ['bob'] }, updatedAt: 'ts' }],
      [{ id: 't1', path: 'group_trips/g1' }, { places: { union: [stop] } }],
    ]);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });
  it('the stop never carries the note, rating or visits', async () => {
    const s = await addPrivateGroupStop(trip, 'ann', { ...place, myRating: 5, visits: [{ at: 1 }] });
    expect(Object.keys(s).sort()).toEqual(['id', 'kind', 'lat', 'lng', 'name', 'ownerUid', 'placeId', 'private']);
  });
  it('only a member adds one', async () => {
    await expect(addPrivateGroupStop(trip, 'eve', place)).rejects.toBeTruthy();
  });
  it('members who joined later are shared by the creator’s sync', async () => {
    updateDoc.mockClear();
    const n = await syncPrivateStopSharing([{ ...trip, memberUids: ['ann', 'bob', 'cat', 'dee'], places: [stop, { id: 'web1' }] }], 'ann', [{ ...place, sharedWith: ['bob', 'cat'], tripSharedWith: ['bob'] }]);
    expect(n).toBe(1);
    expect(updateDoc.mock.calls).toEqual([[{ id: 't1', path: 'users/ann/private_places/pp1' }, { sharedWith: { union: ['dee'] }, tripSharedWith: { union: ['dee'] }, updatedAt: 'ts' }]]);
    updateDoc.mockClear();
    expect(await syncPrivateStopSharing([{ ...trip, places: [stop] }], 'bob', [])).toBe(0);
    expect(updateDoc).not.toHaveBeenCalled();
  });
  it('someone who left (or was removed) loses a place they only had through the trip; a direct share stays', async () => {
    updateDoc.mockClear();
    // bob left; cat was shared directly (not on tripSharedWith).
    const n = await syncPrivateStopSharing([{ ...trip, memberUids: ['ann'], places: [stop] }], 'ann', [{ ...place, sharedWith: ['bob', 'cat'], tripSharedWith: ['bob'] }]);
    expect(n).toBe(1);
    expect(updateDoc.mock.calls).toEqual([[{ id: 't1', path: 'users/ann/private_places/pp1' }, { sharedWith: { remove: ['bob'] }, tripSharedWith: { remove: ['bob'] }, updatedAt: 'ts' }]]);
  });
  it('taking the stop off every trip takes back all trip access; on another trip it stays for those members', async () => {
    updateDoc.mockClear();
    const other = { id: 'g2', memberUids: ['ann', 'bob'], places: [stop] };
    await syncPrivateStopSharing([{ ...trip, places: [] }, other], 'ann', [{ ...place, sharedWith: ['bob', 'cat', 'dee'], tripSharedWith: ['bob', 'dee'] }]);
    expect(updateDoc.mock.calls).toEqual([[{ id: 't1', path: 'users/ann/private_places/pp1' }, { sharedWith: { remove: ['dee'] }, tripSharedWith: { remove: ['dee'] }, updatedAt: 'ts' }]]);
    updateDoc.mockClear();
    expect(await syncPrivateStopSharing([], 'ann', [{ ...place, sharedWith: ['cat'], tripSharedWith: [] }])).toBe(0);
    expect(updateDoc).not.toHaveBeenCalled();
  });
  it('only ever changes who reads it with arrayRemove / arrayUnion, so a share made at the same moment survives', async () => {
    updateDoc.mockClear();
    await syncPrivateStopSharing([{ ...trip, memberUids: ['ann', 'eve'], places: [stop] }], 'ann', [{ ...place, sharedWith: ['bob'], tripSharedWith: ['bob'] }]);
    for (const [, data] of updateDoc.mock.calls) {
      expect(Array.isArray(data.sharedWith)).toBe(false);
      expect(Array.isArray(data.tripSharedWith)).toBe(false);
    }
    expect(updateDoc.mock.calls.map(([, d]) => d.sharedWith)).toEqual([{ remove: ['bob'] }, { union: ['eve'] }]);
  });
  it('near the 50-reader cap removals still go through; only the adds are capped', async () => {
    updateDoc.mockClear();
    const others = Array.from({ length: 48 }, (_, i) => `d${i}`);
    const members = ['ann', 'n1', 'n2', 'n3', 'n4'];
    // 48 direct + 2 via trip (gone1, gone2) = 50; gone1/gone2 left; 4 new members want in: room for 2.
    await syncPrivateStopSharing([{ ...trip, memberUids: members, places: [stop] }], 'ann', [{ ...place, sharedWith: [...others, 'gone1', 'gone2'], tripSharedWith: ['gone1', 'gone2'] }]);
    const [[, removal], [, adds]] = updateDoc.mock.calls;
    expect(removal.sharedWith).toEqual({ remove: ['gone1', 'gone2'] });
    expect(adds.sharedWith).toEqual({ union: ['n1', 'n2'] });
    updateDoc.mockClear();
    // Full with direct shares: nobody is added, but a leaver still comes off.
    await syncPrivateStopSharing([{ ...trip, memberUids: ['ann', 'n1'], places: [stop] }], 'ann', [{ ...place, sharedWith: [...others, 'x1', 'gone1'], tripSharedWith: ['gone1'] }]);
    expect(updateDoc.mock.calls.map(([, d]) => d.sharedWith)).toEqual([{ remove: ['gone1'] }, { union: ['n1'] }]);
  });
  it('syncMyPrivateStopSharing reads trips and places from the server; a failed (offline) read changes nothing', async () => {
    updateDoc.mockClear();
    getDocsFromServer.mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' })).mockResolvedValueOnce({ docs: [] });
    await expect(syncMyPrivateStopSharing('ann')).rejects.toThrow('offline');
    expect(updateDoc).not.toHaveBeenCalled();
    getDocsFromServer.mockReset();
    getDocsFromServer
      .mockResolvedValueOnce({ docs: [{ id: 'g1', data: () => ({ memberUids: ['ann'], places: [] }) }] })
      .mockResolvedValueOnce({ docs: [{ id: 'pp1', data: () => ({ ...place, sharedWith: ['bob'], tripSharedWith: ['bob'] }) }] });
    expect(await syncMyPrivateStopSharing('ann')).toBe(1);
    expect(updateDoc).toHaveBeenCalledWith({ id: 't1', path: 'users/ann/private_places/pp1' }, { sharedWith: { remove: ['bob'] }, tripSharedWith: { remove: ['bob'] }, updatedAt: 'ts' });
  });
  it('after a rename, taking the stop off by id still removes it (the screen still holds the old stop)', async () => {
    tripTx.update.mockClear();
    // The trip as stored after refreshPrivateStopsOnTrips renamed the stop.
    tripTx.data = { places: [{ id: 'web1' }, { ...stop, name: 'Casa Ann' }] };
    expect(await removeGroupStopById('g1', stop.id)).toBe(true);
    expect(tripTx.update).toHaveBeenCalledWith({ id: 't1', path: 'group_trips/g1' }, { places: [{ id: 'web1' }] });
    tripTx.update.mockClear();
    tripTx.data = { places: [{ id: 'web1' }] };
    expect(await removeGroupStopById('g1', stop.id)).toBe(false);
    expect(tripTx.update).not.toHaveBeenCalled();
  });
  it('a rename replaces the stop on the trips it is on (name, point, category), nothing else', async () => {
    tripTx.update.mockClear();
    tripTx.data = { places: [{ id: 'web1' }, stop] };
    const n = await refreshPrivateStopsOnTrips('ann', { ...place, name: 'Casa Ann' }, [{ ...trip, places: [stop] }, { id: 'g9', places: [] }]);
    expect(n).toBe(1);
    expect(tripTx.update).toHaveBeenCalledWith({ id: 't1', path: 'group_trips/g1' }, { places: [{ id: 'web1' }, { ...stop, name: 'Casa Ann' }] });
    tripTx.update.mockClear();
    expect(await refreshPrivateStopsOnTrips('ann', place, [{ ...trip, places: [stop] }])).toBe(0);
    expect(tripTx.update).not.toHaveBeenCalled();
  });
  it('addGroupPlace and createGroupTrip still leave a private stop out', async () => {
    updateDoc.mockClear();
    await addGroupPlace({ id: 'g1', places: [] }, stop);
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe('group trip member cap', () => {
  it('refuses 25 invited friends (26 people) with a readable message', async () => {
    const initialMembers = Array.from({ length: MAX_GROUP_MEMBERS }, (_, i) => ({ uid: `u${i}`, name: `n${i}` }));
    await expect(createGroupTrip({ ownerUid: 'o', ownerName: 'O', name: 'T', regionId: 'r', initialMembers })).rejects.toMatchObject({
      userMessage: expect.stringContaining('25'),
    });
  });
  it('allows 24 invited friends', async () => {
    const initialMembers = Array.from({ length: MAX_GROUP_MEMBERS - 1 }, (_, i) => ({ uid: `u${i}`, name: `n${i}` }));
    await expect(createGroupTrip({ ownerUid: 'o', ownerName: 'O', name: 'T', regionId: 'r', initialMembers })).resolves.toBe('t1');
  });
  it('refuses adding to a full trip', async () => {
    const memberUids = Array.from({ length: MAX_GROUP_MEMBERS }, (_, i) => `u${i}`);
    await expect(addGroupMember({ id: 't', memberUids }, 'x', 'X')).rejects.toMatchObject({ userMessage: expect.any(String) });
  });
});

describe('withUnshownIds (group route reorder)', () => {
  it('keeps ids the route does not show, after the new order', () => {
    expect(withUnshownIds(['b', 'a'], ['a', 'custom1', 'b', 'other'])).toEqual(['b', 'a', 'custom1', 'other']);
  });
  it('still drops ids the user just removed', () => {
    expect(withUnshownIds(['b'], ['a', 'b', 'custom1'], (id) => id === 'a')).toEqual(['b', 'custom1']);
  });
  it('handles a trip with no landmarkIds', () => {
    expect(withUnshownIds(['a'], undefined)).toEqual(['a']);
  });
});

describe('no undefined in group trip writes (Firestore refuses the whole write)', () => {
  const hasUndefined = (v) => v === undefined || (v && typeof v === 'object' && Object.values(v).some(hasUndefined));
  it('create: a nameless member or a place with no address', async () => {
    tx.set.mockClear();
    await createGroupTrip({
      ownerUid: 'o',
      ownerName: undefined,
      name: 'T',
      regionId: 'r',
      places: [{ id: 'p1', name: 'P', address: undefined, lat: 1, lng: 2, url: undefined }],
      initialMembers: [{ uid: 'f', name: undefined }],
    });
    const data = tx.set.mock.calls[0][1];
    expect(hasUndefined(data)).toBe(false);
    expect(data.memberNames).toEqual({ o: null });
    // Invited, not added (anti-farming item 8): they join by accepting.
    expect(data.memberUids).toEqual(['o']);
    expect(data.invitedUids).toEqual(['f']);
    expect(data.invitedNames).toEqual({ f: null });
    expect(data.places).toEqual([{ id: 'p1', name: 'P', lat: 1, lng: 2 }]);
  });
  it('add member with no name', async () => {
    tx.update.mockClear();
    await addGroupMember({ id: 't', memberUids: ['o'] }, 'x', undefined);
    expect(hasUndefined(tx.update.mock.calls[0][1])).toBe(false);
  });
});

// Security pass attack 7 (2026-12-18): firestore.rules lets one write invite
// one friend, with its notice and the sender's allowances, in fixed words.
describe('invites go one per write, in fixed words', () => {
  it('a trip with nobody invited is a plain create, no invite', async () => {
    sendInvite.mockClear();
    addDoc.mockClear();
    await createGroupTrip({ ownerUid: 'o', ownerName: 'O', name: 'T', regionId: 'r' });
    expect(sendInvite).not.toHaveBeenCalled();
    expect(addDoc.mock.calls[0][1].invitedUids).toEqual([]);
  });
  it('the first friend rides on the create; the rest are invited one by one', async () => {
    sendInvite.mockClear();
    tx.set.mockClear();
    tx.update.mockClear();
    const initialMembers = [{ uid: 'a', name: 'A' }, { uid: 'b', name: 'B' }, { uid: 'c', name: 'C' }];
    await createGroupTrip({ ownerUid: 'o', ownerName: 'O', name: 'Miami', regionId: 'miami', initialMembers });
    expect(sendInvite.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c']);
    expect(tx.set).toHaveBeenCalledTimes(1);
    expect(tx.update).toHaveBeenCalledTimes(2);
    expect(sendInvite.mock.calls[0][1]).toEqual({ type: 'group_invite', message: 'You were invited to a group trip: Miami', groupTripId: 't1' });
  });
  it("a later refused invite doesn't undo the trip; the caller hears which", async () => {
    sendInvite.mockClear();
    const refused = Object.assign(new Error('x'), { userMessage: "You've sent the most invites for today. Try again tomorrow." });
    sendInvite.mockImplementationOnce(async (uid, notice, { write }) => write(tx)).mockRejectedValueOnce(refused);
    const onInviteError = vi.fn();
    const id = await createGroupTrip({ ownerUid: 'o', name: 'T', regionId: 'r', initialMembers: [{ uid: 'a' }, { uid: 'b', name: 'B' }], onInviteError });
    expect(id).toBe('t1');
    expect(onInviteError).toHaveBeenCalledWith({ uid: 'b', name: 'B' }, refused);
  });
  it("addGroupMember names the trip as it's stored now, and a refusal reaches the caller", async () => {
    sendInvite.mockClear();
    await addGroupMember({ id: 't', name: 'Old', memberUids: ['o'] }, 'x', 'X');
    const notice = sendInvite.mock.calls[0][1];
    expect(notice({ name: 'Stored' }).message).toBe('You were invited to a group trip: Stored');
    sendInvite.mockRejectedValueOnce(Object.assign(new Error('x'), { userMessage: 'nope' }));
    await expect(addGroupMember({ id: 't', memberUids: ['o'] }, 'y', 'Y')).rejects.toMatchObject({ userMessage: 'nope' });
  });
});

describe('removeGroupMember', () => {
  it("removes just that member, not a list copy that could drop someone invited meanwhile", async () => {
    updateDoc.mockClear();
    await removeGroupMember({ id: 't', name: 'T', memberUids: ['o', 'a'], memberNames: { o: 'O', a: 'A' } }, 'a');
    expect(updateDoc.mock.calls[0][1]).toEqual({ memberUids: { remove: ['a'] }, 'memberNames.a': 'DELETE' });
  });
});
