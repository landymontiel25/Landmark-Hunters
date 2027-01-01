// Guests (owner, 2026-12-03): until sign-up links the account, every
// endpoint that pays points, writes the leaderboards or publishes something
// refuses a guest with 403 { code: 'guest' } (verify-checkin holds a guest's
// check-in points instead: release-guest-payouts.test.js). The same request
// from a linked account gets past that gate (whatever it answers next).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false, clientIp: () => 'ip' }));
vi.mock('./_lib/appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true, appCheckGate: async () => true }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => ({}), adminMessaging: () => ({}), adminAuth: () => ({}) }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));

const GUEST = { uid: 'g', email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true };
const LINKED = { uid: 'g', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false };

const call = async (handler, body = {}) => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

const ENDPOINTS = [
  ['offline-checkin', './offline-checkin.js', {}],
  ['photo-bonus', './photo-bonus.js', {}],
  ['community-photo-bonus', './community-photo-bonus.js', {}],
  ['landmark-bonus', './landmark-bonus.js', {}],
  ['landmark-quiz', './landmark-quiz.js', {}],
  ['mission-answer (and its photo missions)', './mission-answer.js', {}],
  ['close-streak-day', './close-streak-day.js', {}],
  ['close-solo-streak-day', './close-solo-streak-day.js', {}],
  ['referral-claim', './referral-claim.js', {}],
  ['post-tip: post', './post-tip.js', { checkinId: 'g_x', text: 'Go early.' }],
  ['post-tip: edit', './post-tip.js', { action: 'edit', landmarkId: 'x', region: 'r', text: 'Go early.' }],
  ['follow', './follow.js', { action: 'follow', uid: 'someone' }],
  ['tips: react', './tips.js', { action: 'react', tipId: 'x_y', kind: 'helpful', on: true }],
  ['tips: report', './tips.js', { action: 'report', tipId: 'x_y' }],
  ['safety: report', './safety.js', { action: 'report', kind: 'review', targetId: 'x_y' }],
  ['safety: hold-reply', './safety.js', { action: 'hold-reply', reviewId: 'x_y', text: 'this is shit' }],
];

beforeEach(() => {
  db = fakeDb();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('guests are refused until they sign up', () => {
  it.each(ENDPOINTS)('%s: a guest gets 403 and nothing is written; a linked account gets past the gate', async (_name, path, body) => {
    const { default: handler } = await import(path);
    caller = GUEST;
    expect(await call(handler, body)).toEqual({ code: 403, body: { error: 'Sign up first.', code: 'guest' } });
    expect(db.writes).toEqual([]);
    caller = LINKED;
    const linked = await call(handler, body);
    expect(linked.body?.code).not.toBe('guest');
  });

  it("a guest can still delete its tips with its account (post-tip 'delete-mine')", async () => {
    const { default: handler } = await import('./post-tip.js');
    caller = GUEST;
    const { body } = await call(handler, { action: 'delete-mine' });
    expect(body?.code).not.toBe('guest');
  });

  it('refuseGuest only stops an anonymous account', async () => {
    const { refuseGuest } = await import('./_lib/verifyAuth.js');
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    expect(refuseGuest(LINKED, res)).toBe(false);
    expect(refuseGuest({ uid: 'old' }, res)).toBe(false);
    expect(res.status).not.toHaveBeenCalled();
    expect(refuseGuest(GUEST, res)).toBe(true);
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
