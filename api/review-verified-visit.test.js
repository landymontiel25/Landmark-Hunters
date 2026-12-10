import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue } from './_lib/fakeDb.testutil.js';

let db;
let caller = 'me';

vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => (caller ? { uid: caller } : null) }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));

const { default: handler } = await import('./review-verified-visit.js');

const call = async (body, method = 'POST') => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const verified = (uid) => ({ userId: uid, landmarkId: 'bell', visited: true, ratingOnly: false, presence: { verified: true } });
const review = (uid) => ({ userId: uid, landmarkId: 'bell', stars: 5 });

beforeEach(() => {
  caller = 'me';
  db = fakeDb({
    'checkins/me_bell': verified('me'),
    'reviews/me_bell': review('me'),
    'checkins/you_bell': verified('you'),
    'reviews/you_bell': review('you'),
  });
});

describe('api/review-verified-visit', () => {
  it('answers 401 with no sign-in and writes nothing', async () => {
    caller = null;
    expect((await call({ landmarkId: 'bell' })).code).toBe(401);
    expect(db.writes).toEqual([]);
  });

  it("stamps the caller's own review", async () => {
    const { code, body } = await call({ landmarkId: 'bell' });
    expect(code).toBe(200);
    expect(body).toEqual({ ok: true, verifiedVisit: true });
    expect(db.docs['reviews/me_bell'].verifiedVisit).toBe(true);
    expect(db.docs['reviews/you_bell'].verifiedVisit).toBeUndefined();
  });

  it("only ever stamps the caller's uid, whatever the body says", async () => {
    caller = 'eve';
    const { code, body } = await call({ landmarkId: 'bell', uid: 'you', userId: 'you' });
    expect(code).toBe(200);
    expect(body.verifiedVisit).toBe(false);
    expect(db.docs['reviews/you_bell'].verifiedVisit).toBeUndefined();
    expect(db.writes).toEqual([]);
  });

  it('refuses a bad landmarkId and other methods', async () => {
    for (const landmarkId of [undefined, '', 'a/b', '..', 5]) expect((await call({ landmarkId })).code).toBe(400);
    expect((await call({ landmarkId: 'bell' }, 'GET')).code).toBe(405);
    expect(db.writes).toEqual([]);
  });
});
