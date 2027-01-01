import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

// api/safety.js (docs/moderation.md): a report from the app lands in the
// queue and alerts the owner; the hidden list is blocks both ways.
let db;
let caller;
const alertSpy = vi.hoisted(() => vi.fn(async () => true));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => null }));
vi.mock('./_lib/alert.js', () => ({ sendAlert: (...a) => alertSpy(...a) }));

const { default: handler } = await import('./safety.js');

const call = async (method, body = {}) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, headers: {}, query: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

beforeEach(() => {
  alertSpy.mockClear();
  caller = { uid: 'me', emailVerified: true, isAnonymous: false, signInProvider: 'password' };
  db = fakeDb({
    'reviews/ann_bell': { userId: 'ann', landmarkId: 'bell', comment: 'Rude.', reportedBy: [], hidden: false },
    'users/dan': { username: 'dan' },
    'blocks/me_fay': { blockerUid: 'me', blockedUid: 'fay' },
    'blocks/gus_me': { blockerUid: 'gus', blockedUid: 'me' },
    'blocks/x_y': { blockerUid: 'x', blockedUid: 'y' },
  });
});

describe('api/safety', () => {
  it('needs a sign-in', async () => {
    caller = null;
    expect((await call('GET')).code).toBe(401);
  });

  it('a report writes the queue and sends the alert', async () => {
    const out = await call('POST', { action: 'report', kind: 'profile', targetId: 'dan', reason: 'offensive' });
    expect(out).toEqual({ code: 200, body: { ok: true } });
    expect(db.docs['reports/profile_dan_me']).toMatchObject({ kind: 'profile', status: 'open', reporterUid: 'me' });
    expect(alertSpy).toHaveBeenCalledOnce();
  });

  it('a guest can neither report nor hold a reply', async () => {
    caller = { uid: 'g', isAnonymous: true, signInProvider: 'anonymous' };
    expect((await call('POST', { action: 'report', kind: 'review', targetId: 'ann_bell' })).body).toMatchObject({ code: 'guest' });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('the hidden list is everyone on the other side of a block, both ways, and no one else', async () => {
    const out = await call('GET');
    expect(out.code).toBe(200);
    expect(out.body.uids.sort()).toEqual(['fay', 'gus']);
  });

  it('refuses an unknown action', async () => {
    expect((await call('POST', { action: 'nope' })).code).toBe(400);
  });
});
