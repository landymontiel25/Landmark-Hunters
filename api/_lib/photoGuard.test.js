import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'now' } }));
const { storageObjectPath, isOwnPlacePhoto, claimPhotoHash, guardPhoto, hashPhoto } = await import('./photoGuard.js');

const url = (path, bucket = 'landmark-hunters-284ab.firebasestorage.app') => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=t`;

function fakeDb() {
  const docs = new Map();
  return {
    docs,
    collection: (n) => ({ doc: (id) => ({ path: `${n}/${id}`, get: async () => ({ exists: docs.has(`${n}/${id}`), data: () => docs.get(`${n}/${id}`) }) }) }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => docs.set(r.path, d) }),
  };
}

describe('whose photo', () => {
  it("only this project's bucket, in your own folder for that place", () => {
    expect(storageObjectPath(url('checkin_photos/x/u_1.jpg'))).toBe('checkin_photos/x/u_1.jpg');
    expect(storageObjectPath(url('checkin_photos/x/u_1.jpg', 'someone-elses-app.appspot.com'))).toBeNull();
    expect(storageObjectPath('https://evil.example/v0/b/landmark-hunters-284ab.firebasestorage.app/o/x.jpg')).toBeNull();
    expect(isOwnPlacePhoto(url('checkin_photos/x/u_1.jpg'), 'u', 'x')).toBe(true);
    expect(isOwnPlacePhoto(url('review_photos/x/u_17123.jpg'), 'u', 'x')).toBe(true);
    expect(isOwnPlacePhoto(url('checkin_photos/x/someone_1.jpg'), 'u', 'x')).toBe(false);
    expect(isOwnPlacePhoto(url('checkin_photos/other-place/u_1.jpg'), 'u', 'x')).toBe(false);
    expect(isOwnPlacePhoto(url('profile_photos/u_1.jpg'), 'u', 'x')).toBe(false);
  });
});

describe('duplicate photos', () => {
  it('the same bytes again: fine for the same account and place, refused for anyone or anywhere else', async () => {
    const db = fakeDb();
    expect(await claimPhotoHash(db, 'h1', { uid: 'u', landmarkId: 'x', url: 'a' })).toEqual({ ok: true });
    expect(await claimPhotoHash(db, 'h1', { uid: 'u', landmarkId: 'x', url: 'a' })).toEqual({ ok: true });
    expect(await claimPhotoHash(db, 'h1', { uid: 'u', landmarkId: 'y', url: 'a' })).toEqual({ ok: false, reason: 'duplicate-photo' });
    expect(await claimPhotoHash(db, 'h1', { uid: 'v', landmarkId: 'x', url: 'a' })).toEqual({ ok: false, reason: 'duplicate-photo' });
    expect(await claimPhotoHash(db, null, { uid: 'u', landmarkId: 'x' })).toEqual({ ok: false, reason: 'unreadable-photo' });
  });
  it('hashes the bytes; same bytes, same hash', async () => {
    const f = async () => ({ ok: true, headers: { get: () => '3' }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
    const a = await hashPhoto('x', f);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashPhoto('y', f)).toBe(a);
    expect(await hashPhoto('z', async () => ({ ok: false }))).toBeNull();
  });
  it("guardPhoto: someone else's photo never reaches the hash check", async () => {
    const fetchImpl = vi.fn();
    expect(await guardPhoto(fakeDb(), url('checkin_photos/x/v_1.jpg'), { uid: 'u', landmarkId: 'x', fetchImpl })).toEqual({ ok: false, reason: 'not-your-photo' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

// A reused picture at a verified visit (owner, 2026-12-31): a check-in photo
// is mainly a memory, and where you were is what proves the visit.
describe('a duplicate at a verified visit passes', () => {
  // A Park City Mountain Resort, Mountain Village selfie (resort, lift, snow,
  // a building behind the people), already hashed by another account at
  // another place.
  const SELFIE = new Uint8Array([0x50, 0x43, 0x4d, 0x52, 0x2d, 0x6d, 0x76, 0x2d, 0x73, 0x65, 0x6c, 0x66, 0x69, 0x65]);
  const fetchImpl = async () => ({ ok: true, headers: { get: () => String(SELFIE.length) }, arrayBuffer: async () => SELFIE.buffer });
  const mine = url('checkin_photos/park-city-mountain-village/u_1.jpg');
  const preClaimed = async () => {
    const db = fakeDb();
    const hash = await hashPhoto(mine, fetchImpl);
    db.docs.set(`photo_hashes/${hash}`, { uid: 'someone-else', landmarkId: 'canyons-village', url: 'theirs' });
    return { db, hash };
  };

  it('Park City Mountain Village selfie hashed by another account and place: ok at a verified visit', async () => {
    const { db, hash } = await preClaimed();
    expect(await guardPhoto(db, mine, { uid: 'u', landmarkId: 'park-city-mountain-village', verifiedVisit: true, fetchImpl })).toEqual({ ok: true, duplicate: true });
    // The first claim stays theirs.
    expect(db.docs.get(`photo_hashes/${hash}`).uid).toBe('someone-else');
  });

  it('without a verified visit (the photo is the proof), the duplicate is still turned down', async () => {
    const { db } = await preClaimed();
    expect(await guardPhoto(db, mine, { uid: 'u', landmarkId: 'park-city-mountain-village', fetchImpl })).toEqual({ ok: false, reason: 'duplicate-photo' });
  });

  it("a verified visit still needs your own photo of the place, and one that can be read", async () => {
    const { db } = await preClaimed();
    expect(await guardPhoto(db, url('checkin_photos/park-city-mountain-village/v_1.jpg'), { uid: 'u', landmarkId: 'park-city-mountain-village', verifiedVisit: true, fetchImpl })).toEqual({ ok: false, reason: 'not-your-photo' });
    expect(await guardPhoto(db, mine, { uid: 'u', landmarkId: 'park-city-mountain-village', verifiedVisit: true, fetchImpl: async () => ({ ok: false }) })).toEqual({ ok: false, reason: 'unreadable-photo' });
  });

  it("the duplicate words never say the photo doesn't show the place", async () => {
    const { DUPLICATE_PHOTO_WHY } = await import('./photoGuard.js');
    expect(DUPLICATE_PHOTO_WHY).toMatch(/already used/);
    expect(DUPLICATE_PHOTO_WHY).not.toMatch(/show/);
  });
});
