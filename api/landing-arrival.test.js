import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue } from './_lib/fakeDb.testutil.js';

let db;
let caller = { uid: 'u', realAccount: true };
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));

const { default: handler } = await import('./landing-arrival.js');
const { FALLBACK_AIRPORTS } = await import('../src/lib/landing.js');

const SLC = FALLBACK_AIRPORTS[0];
const call = async (body) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const landingBody = () => ({
  region: 'park-city',
  landmarkId: SLC.id,
  fix: { lat: SLC.lat, lng: SLC.lng, accuracy: 30, timestamp: Date.now() },
  priorFix: { lat: 25.76, lng: -80.19, accuracy: 30, timestamp: Date.now() - 6 * 3600_000 },
});

beforeEach(() => {
  db = fakeDb();
  caller = { uid: 'u', realAccount: true };
});

describe('api/landing-arrival', () => {
  it('confirms a Utah landing on the fallback airport and pends the +10 once', async () => {
    const first = await call(landingBody());
    expect(first.code).toBe(200);
    expect(first.body).toMatchObject({ ok: true, landing: true, created: true, bonusPoints: 10 });
    expect(db.docs[`landing_bonuses/u_park-city_${SLC.id}`]).toMatchObject({ status: 'pending' });
    const again = await call(landingBody());
    expect(again.body).toMatchObject({ landing: true, already: true, created: false });
    expect(Object.values(db.docs).filter((d) => d.type === 'airport_landing')).toHaveLength(1);
  });

  it('refuses signed out, bad input, a non-airport and a drive in', async () => {
    caller = null;
    expect((await call(landingBody())).code).toBe(401);
    caller = { uid: 'u', realAccount: true };
    expect((await call({ region: '../x', landmarkId: 'y' })).code).toBe(400);
    expect((await call({ ...landingBody(), landmarkId: 'not-a-place' })).body).toMatchObject({ landing: false, reason: 'not-airport' });
    const drive = landingBody();
    drive.priorFix = { lat: 40.6461, lng: -111.498, accuracy: 30, timestamp: Date.now() - 3600_000 };
    expect((await call(drive)).body).toMatchObject({ landing: false, reason: 'not-a-landing' });
    expect(Object.keys(db.docs)).toHaveLength(0);
  });
});
