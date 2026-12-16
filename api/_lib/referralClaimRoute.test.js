// api/referral-claim's counts and cap (2026-12-16): a referral is recorded
// as a new guest starts, so friends still a guest don't count as joined and
// can't crowd real friends out of the per-call cap.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

let db;
let users;
// Every uid batch the Auth lookup was asked for.
let lookups;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => ({ uid: 'ref', isAnonymous: false }) }));
vi.mock('./rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./appCheck.js', () => ({ pointsAppCheckGate: async () => true }));
vi.mock('./firebaseAdmin.js', () => ({
  adminDb: () => db,
  adminAuth: async () => ({
    getUsers: async (ids) => {
      lookups.push(ids.length);
      return { users: ids.map(({ uid }) => users[uid]).filter(Boolean) };
    },
    getUser: async (uid) => users[uid] || null,
  }),
}));

const { default: handler, REFERRALS_PER_CALL, UNCLAIMED_LOOKUP } = await import('./referralClaimRoute.js');

const call = async () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body: {} }, res);
  return res.json.mock.calls[0]?.[0];
};
let clock = 0;
const refDoc = (uid, extra = {}) => {
  const at = (clock += 1);
  return { referrerUid: 'ref', referredUid: uid, referredClaimed: false, referrerClaimed: false, createdAt: { toMillis: () => at }, ...extra };
};

beforeEach(() => {
  users = {};
  lookups = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('api/referral-claim counts', () => {
  it('joined counts friends who signed up, not guests who never did', async () => {
    db = fakeDb({
      'referrals/f1': refDoc('f1', { referredClaimed: true, referrerClaimed: true }),
      'referrals/f2': refDoc('f2'),
      'referrals/g1': refDoc('g1'),
    });
    users = { f1: { uid: 'f1', isAnonymous: false }, f2: { uid: 'f2', isAnonymous: false }, g1: { uid: 'g1', isAnonymous: true } };
    const out = await call();
    expect(out).toMatchObject({ ok: true, joined: 2, paid: 1 });
    // The guest's referral isn't even tried.
    expect(out.results.map((r) => r.referredUid)).toEqual(['f2']);
  });

  it("guests don't crowd real friends out of the per-call cap", async () => {
    const docs = {};
    for (let i = 0; i < REFERRALS_PER_CALL + 5; i += 1) {
      docs[`referrals/a${String(i).padStart(3, '0')}`] = refDoc(`a${String(i).padStart(3, '0')}`);
      users[`a${String(i).padStart(3, '0')}`] = { uid: `a${String(i).padStart(3, '0')}`, isAnonymous: true };
    }
    docs['referrals/z-friend'] = refDoc('z-friend');
    users['z-friend'] = { uid: 'z-friend', isAnonymous: false };
    db = fakeDb(docs);
    const out = await call();
    expect(out.results.map((r) => r.referredUid)).toEqual(['z-friend']);
    expect(out.joined).toBe(1);
  });

  it('when the Auth lookup fails, nothing is left out and the counts are unknown', async () => {
    db = fakeDb({ 'referrals/f1': refDoc('f1') });
    users = null;
    const out = await call();
    expect(out).toMatchObject({ ok: true, joined: null, paid: null });
    expect(out.results).toHaveLength(1);
  });

  it('referral spam is bounded: paid ones are only counted, and only the newest 100 unpaid are looked up', async () => {
    const docs = {};
    // 5 paid friends, then 250 spam guests, then the newest: a real friend.
    for (let i = 0; i < 5; i += 1) {
      docs[`referrals/p${i}`] = refDoc(`p${i}`, { referredClaimed: true, referrerClaimed: true });
      users[`p${i}`] = { uid: `p${i}`, isAnonymous: false };
    }
    for (let i = 0; i < 250; i += 1) {
      docs[`referrals/s${String(i).padStart(3, '0')}`] = refDoc(`s${i}`);
      users[`s${String(i).padStart(3, '0')}`] = { uid: `s${String(i).padStart(3, '0')}`, isAnonymous: true };
    }
    docs['referrals/new-friend'] = refDoc('new-friend');
    users['new-friend'] = { uid: 'new-friend', isAnonymous: false };
    db = fakeDb(docs);
    const out = await call();
    expect(lookups.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(UNCLAIMED_LOOKUP);
    expect(out.results.map((r) => r.referredUid)).toEqual(['new-friend']);
    expect(out).toMatchObject({ joined: 6, paid: 5 });
  });
});
