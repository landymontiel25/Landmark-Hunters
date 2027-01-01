import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({ id: 't1' })),
  addDoc: vi.fn(async () => ({ id: 't1' })),
  updateDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  getDocs: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  arrayUnion: vi.fn((...a) => ({ union: a })),
  arrayRemove: vi.fn((...a) => ({ remove: a })),
  deleteField: vi.fn(() => 'DELETE'),
}));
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

import { addDoc, updateDoc } from 'firebase/firestore';
import { createGroupTrip, addGroupMember, addGroupPlace, removeGroupMember, MAX_GROUP_MEMBERS, withUnshownIds } from './groupTrips';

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
