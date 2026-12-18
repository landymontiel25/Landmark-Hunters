import { describe, it, expect, vi, beforeEach } from 'vitest';
// These cover the radius when it's on (it's off for everyone since 2026-11-24).
vi.mock('../src/lib/maprConstants.js', async (orig) => ({ ...(await orig()), CHECKIN_RADIUS_ON: true }));

// Fake firebase-admin: an in-memory doc store with batch writes, so the test
// drives the real handler end to end.
let docs;
let caller = 'me';
const NOW = Date.now();

function ref(path) {
  return {
    path,
    get: async () => ({ exists: path in docs, data: () => docs[path] }),
    collection: (n) => ({ doc: (id) => ref(`${path}/${n}/${id}`) }),
  };
}
const fakeDb = {
  collection: (n) => ({ doc: (id) => ref(`${n}/${id}`) }),
  batch: () => {
    const ops = [];
    return {
      update: (r, u) => ops.push(() => (docs[r.path] = { ...docs[r.path], ...u })),
      set: (r, d) => ops.push(() => (docs[r.path] = d)),
      commit: async () => ops.forEach((f) => f()),
    };
  },
};

vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => (caller ? (typeof caller === 'string' ? { uid: caller, realAccount: true } : caller) : null) }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
const stamp = vi.fn(async () => true);
vi.mock('./_lib/verifiedVisit.js', () => ({ stampVerifiedVisit: (...a) => stamp(...a) }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => fakeDb }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('../src/data/regions.js', () => ({
  canonicalLandmarkId: (id) => id,
  getLandmark: (region, id) => (id === 'bell' ? { id: 'bell', name: 'Liberty Bell', lat: 39.9496, lng: -75.1503, categories: ['history-culture'] } : null),
}));

const { default: handler } = await import('./verify-checkin.js');

const call = async (body) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const fix = (over = {}) => ({ lat: 39.9496, lng: -75.1503, accuracy: 10, timestamp: NOW - 2000, ...over });
const checkin = (over = {}) => ({ userId: 'me', landmarkId: 'bell', region: 'philly', visited: true, ratingOnly: false, createdAt: { toMillis: () => NOW - 30000 }, ...over });

beforeEach(() => {
  caller = 'me';
  stamp.mockReset();
  stamp.mockImplementation(async () => true);
  docs = { 'checkins/me_bell': checkin() };
});

describe('api/verify-checkin', () => {
  it('verifies a check-in at the place and writes presence, proof and the last fix', async () => {
    const { code, body } = await call({ checkinId: 'me_bell', fix: fix() });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, verified: true, reason: null });
    expect(docs['checkins/me_bell'].presence).toMatchObject({ verified: true, placeType: 'landmark', verifiedAt: 'ts' });
    // Distance and accuracy stay in the server-only proof, never on the check-in.
    expect(docs['checkins/me_bell'].presence.distanceMeters).toBeUndefined();
    expect(docs['checkins/me_bell'].presence.accuracyMeters).toBeUndefined();
    expect(docs['checkins/me_bell/proof/main']).toMatchObject({ distanceMeters: 0, accuracy: 10 });
    expect(docs['checkins/me_bell/proof/main']).toMatchObject({ uid: 'me', lat: 39.9496, verified: true });
    expect(docs['presence_state/me']).toMatchObject({ lat: 39.9496, checkinId: 'me_bell' });
  });

  it('writes the reason on a fail and keeps the last verified fix unchanged', async () => {
    const { body } = await call({ checkinId: 'me_bell', fix: fix({ lat: 39.9496 + 140 / 111195 }) });
    expect(body).toMatchObject({ verified: false, reason: 'too-far' });
    expect(docs['checkins/me_bell'].presence).toMatchObject({ verified: false, reason: 'too-far' });
    expect(docs['checkins/me_bell'].presence.distanceMeters).toBeUndefined();
    expect(body.distanceMeters).toBeUndefined();
    expect(docs['checkins/me_bell/proof/main'].distanceMeters).toBeGreaterThanOrEqual(139);
    expect(docs['presence_state/me']).toBeUndefined();
  });

  it("refuses someone else's check-in, a rating, a missing one, bad input and no sign-in", async () => {
    docs['checkins/you_bell'] = checkin({ userId: 'you' });
    expect((await call({ checkinId: 'you_bell', fix: fix() })).code).toBe(403);
    docs['checkins/me_r'] = checkin({ ratingOnly: true, visited: false });
    expect((await call({ checkinId: 'me_r', fix: fix() })).code).toBe(400);
    expect((await call({ checkinId: 'me_none', fix: fix() })).code).toBe(404);
    expect((await call({ checkinId: 'me_bell', fix: { lat: 'x' } })).code).toBe(400);
    expect((await call({ checkinId: '../x', fix: fix() })).code).toBe(400);
    caller = null;
    expect((await call({ checkinId: 'me_bell', fix: fix() })).code).toBe(401);
    expect(docs['checkins/you_bell'].presence).toBeUndefined();
  });

  it('a check-in older than 10 minutes cannot be verified', async () => {
    docs['checkins/me_bell'] = checkin({ createdAt: { toMillis: () => NOW - 11 * 60000 } });
    const { body } = await call({ checkinId: 'me_bell', fix: fix() });
    expect(body).toMatchObject({ verified: false, reason: 'stale-checkin' });
  });

  it('flags impossible travel from the last verified fix', async () => {
    docs['presence_state/me'] = { lat: 25.76, lng: -80.19, atMs: NOW - 10 * 60000 };
    const { body } = await call({ checkinId: 'me_bell', fix: fix() });
    expect(body).toMatchObject({ verified: false, reason: 'impossible-travel' });
  });

  it('once verified, stays verified', async () => {
    await call({ checkinId: 'me_bell', fix: fix() });
    const { body } = await call({ checkinId: 'me_bell', fix: fix({ accuracy: 900 }) });
    expect(body).toMatchObject({ verified: true, already: true });
    expect(docs['checkins/me_bell'].presence.verified).toBe(true);
  });

  it("stamps the review's Verified visit only after a verified presence, and a failed stamp never fails the check-in", async () => {
    await call({ checkinId: 'me_bell', fix: fix({ lat: 39.9496 + 140 / 111195 }) });
    expect(stamp).not.toHaveBeenCalled();
    docs = { 'checkins/me_bell': checkin() };
    stamp.mockImplementation(async () => {
      throw new Error('boom');
    });
    const { code, body } = await call({ checkinId: 'me_bell', fix: fix() });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, verified: true });
    expect(stamp).toHaveBeenCalledTimes(1);
    expect(stamp.mock.calls[0].slice(1)).toEqual(['me', 'bell']);
  });

  it('loads a user-added landmark from custom_landmarks', async () => {
    docs['checkins/me_c1'] = checkin({ landmarkId: 'c1', region: 'custom' });
    docs['custom_landmarks/c1'] = { name: 'Corner mural', lat: 40, lng: -75, status: 'approved' };
    const { body } = await call({ checkinId: 'me_c1', fix: fix({ lat: 40, lng: -75 }) });
    expect(body.verified).toBe(true);
  });
});

describe('a user-added landmark waiting for approval (anti-farming item 6)', () => {
  it('cannot be verified, so it pays nothing', async () => {
    docs['checkins/me_c2'] = checkin({ landmarkId: 'c2', region: 'custom' });
    docs['custom_landmarks/c2'] = { name: 'My back yard', lat: 40, lng: -75, status: 'pending', createdAt: { toMillis: () => Date.now() } };
    const { body } = await call({ checkinId: 'me_c2', fix: fix({ lat: 40, lng: -75 }) });
    expect(body).toMatchObject({ verified: false, reason: 'no-place', awarded: 0 });
  });

  it("the admin's check-in-from-anywhere switch: verifies far away, marked; nobody else", async () => {
    const far = fix({ lat: 25.77, lng: -80.19 });
    caller = { uid: 'me', email: 'landymontiel25@gmail.com', emailVerified: true, realAccount: true };
    docs['admin_settings/me'] = { adminMode: true, checkinAnywhere: true };
    const { body } = await call({ checkinId: 'me_bell', fix: far });
    expect(body).toMatchObject({ verified: true, reason: null });
    expect(docs['checkins/me_bell'].presence).toMatchObject({ verified: true, adminAnywhere: true });
    expect(docs['checkins/me_bell/proof/main']).toMatchObject({ adminAnywhere: true });
    // No GPS at all works for the admin too.
    docs = { 'checkins/me_bell': checkin(), 'admin_settings/me': { adminMode: true, checkinAnywhere: true } };
    expect((await call({ checkinId: 'me_bell' })).body).toMatchObject({ verified: true });
    // Anyone else from far away is still too far; an unverified email gets nothing extra.
    // Even with switches "on" in their own admin_settings doc (forged, or left
    // from a test): the server checks the verified admin email first.
    for (const who of [{ uid: 'me', email: 'someone@example.com', emailVerified: true, realAccount: true }, { uid: 'me', email: 'landymontiel25@gmail.com', emailVerified: false }]) {
      docs = { 'checkins/me_bell': checkin(), 'admin_settings/me': { adminMode: true, checkinAnywhere: true } };
      caller = who;
      expect((await call({ checkinId: 'me_bell', fix: far })).body).toMatchObject({ verified: false, reason: 'too-far' });
    }
  });

  it('the bypass needs Admin Mode on and the radius switch on; anything else holds the admin to the radius', async () => {
    const far = fix({ lat: 25.77, lng: -80.19 });
    caller = { uid: 'me', email: 'landymontiel25@gmail.com', emailVerified: true, realAccount: true };
    for (const [settings, verified] of [
      [{ adminMode: false, checkinAnywhere: true }, false], // Admin Mode off: a normal user
      [{ checkinAnywhere: true }, false], // never set: off
      [null, false], // no settings at all: off
      [{ adminMode: true, checkinAnywhere: false }, false], // radius switch off
      [{ adminMode: true, checkinAnywhere: true }, true],
    ]) {
      docs = { 'checkins/me_bell': checkin(), ...(settings ? { 'admin_settings/me': settings } : {}) };
      expect((await call({ checkinId: 'me_bell', fix: far })).body, JSON.stringify(settings)).toMatchObject(verified ? { verified: true } : { verified: false, reason: 'too-far' });
    }
  });
});
