// Guest accounts (owner, 2026-12-03): a guest's verified check-in is held,
// not paid, and pays once, after the account is linked. Drives the real
// verify-checkin and release-guest-payouts handlers and the real payout
// (checkinPayout.js) against the shared in-memory Firestore.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

const DAY = '2026-11-3';
let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/appCheck.js', () => ({ pointsAppCheckGate: async () => true }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));
vi.mock('./_lib/streakClock.js', () => ({ userDayKey: async () => DAY }));
vi.mock('../src/data/regions.js', () => ({
  canonicalLandmarkId: (id) => id,
  getLandmark: (region, id) =>
    ({ bell: { id: 'bell', name: 'Liberty Bell', lat: 39.9496, lng: -75.1503 }, hall: { id: 'hall', name: 'Independence Hall', lat: 39.9489, lng: -75.15 } })[id] || null,
}));

const { default: verify } = await import('./verify-checkin.js');
const { default: release } = await import('./release-guest-payouts.js');

const call = async (handler, body = {}) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const NOW = Date.now();
const fix = () => ({ lat: 39.9496, lng: -75.1503, accuracy: 10, timestamp: NOW - 2000 });
const checkin = (landmarkId, ageMs = 30000) => ({
  userId: 'g',
  userName: 'Ann',
  landmarkId,
  region: 'philly',
  visited: true,
  ratingOnly: false,
  points: 0,
  createdAt: { toMillis: () => NOW - ageMs },
});
const GUEST = { uid: 'g', email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true };
const LINKED = { uid: 'g', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false, realAccount: true };
// Attack 4 (2026-12-18): linked with an email nobody verified (any made-up
// address), so not a real account (verifyAuth.js realAccountFromLookup).
const UNVERIFIED = { ...LINKED, emailVerified: false, realAccount: false };
const GOOGLE = { ...LINKED, emailVerified: true, signInProvider: 'google.com', realAccount: true };
const boards = () => Object.keys(db.docs).filter((p) => p.startsWith('leaderboard_entries/'));

beforeEach(() => {
  db = fakeDb({ 'checkins/g_bell': checkin('bell') });
  caller = GUEST;
});

describe('a guest check-in', () => {
  it('is verified but held: no points, no ledger, no leaderboard rows', async () => {
    const { code, body } = await call(verify, { checkinId: 'g_bell', fix: fix() });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, verified: true, awarded: 0, held: true });
    const c = db.docs['checkins/g_bell'];
    expect(c.presence).toMatchObject({ verified: true });
    expect(c).toMatchObject({ payoutHeld: true, payoutHeldDay: DAY, points: 0 });
    expect(db.docs['checkin_place_payouts/g_bell']).toBeUndefined();
    expect(boards()).toEqual([]);
  });

  it('a non-guest check-in still pays right away and is never marked held', async () => {
    caller = LINKED;
    const { body } = await call(verify, { checkinId: 'g_bell', fix: fix() });
    expect(body).toMatchObject({ verified: true, awarded: 100 });
    expect(body.held).toBeUndefined();
    expect(db.docs['checkins/g_bell'].payoutHeld).toBeUndefined();
    expect(db.docs['checkins/g_bell'].points).toBe(100);
  });
});

describe('an unverified email account (attack 4)', () => {
  it('its verified check-in is saved and verified, but the points are held for the email', async () => {
    caller = UNVERIFIED;
    const { code, body } = await call(verify, { checkinId: 'g_bell', fix: fix() });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, verified: true, awarded: 0, held: true, holdReason: 'unverified' });
    const c = db.docs['checkins/g_bell'];
    // The check-in itself is recorded: only the points wait.
    expect(c.presence).toMatchObject({ verified: true });
    expect(c).toMatchObject({ payoutHeld: true, payoutHeldDay: DAY, points: 0 });
    expect(db.docs['checkin_place_payouts/g_bell']).toBeUndefined();
    expect(boards()).toEqual([]);
  });

  it('a guest that links an unverified email gets nothing released until it verifies; then it pays once', async () => {
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    caller = UNVERIFIED;
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false, unverified: true });
    expect(db.docs['checkins/g_bell']).toMatchObject({ payoutHeld: true, points: 0 });
    expect(boards()).toEqual([]);
    // Verified now.
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect(db.docs['checkins/g_bell'].points).toBe(100);
    expect(db.docs['checkin_place_payouts/g_bell']).toMatchObject({ paidVisits: 1, points: 100 });
  });

  it('a Google account is paid right away, as before', async () => {
    caller = GOOGLE;
    const { body } = await call(verify, { checkinId: 'g_bell', fix: fix() });
    expect(body).toMatchObject({ verified: true, awarded: 100 });
    expect(body.held).toBeUndefined();
  });
});

describe('api/release-guest-payouts', () => {
  it('refuses a caller that is still a guest, and nobody signed in; nothing is paid', async () => {
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    expect((await call(release)).code).toBe(403);
    caller = null;
    expect((await call(release)).code).toBe(401);
    expect(db.docs['checkins/g_bell']).toMatchObject({ payoutHeld: true, points: 0 });
    expect(boards()).toEqual([]);
  });

  it('once linked, pays each held check-in by the usual rules, on the day it was verified', async () => {
    db.docs['checkins/g_hall'] = checkin('hall', 20000);
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    await call(verify, { checkinId: 'g_hall', fix: { ...fix(), lat: 39.9489, lng: -75.15 } });
    caller = LINKED;
    const { code, body } = await call(release);
    expect(code).toBe(200);
    expect(body).toEqual({ ok: true, released: 2, awarded: 200, more: false });
    for (const id of ['g_bell', 'g_hall']) {
      expect(db.docs[`checkins/${id}`]).toMatchObject({ points: 100, payoutHeld: false });
      expect(db.docs[`checkins/${id}`].payoutReleasedAt).toBeDefined();
    }
    expect(db.docs['checkin_place_payouts/g_bell']).toMatchObject({ paidVisits: 1, lastPaidDay: DAY, points: 100 });
    expect(Object.values(db.docs).filter((d) => d.period === 'weekly' && d.userId === 'g')[0].points).toBe(200);
  });

  it('a second call pays nothing more', async () => {
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    caller = LINKED;
    expect((await call(release)).body).toMatchObject({ released: 1, awarded: 100 });
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect(db.docs['checkins/g_bell'].points).toBe(100);
    expect(db.docs['checkin_place_payouts/g_bell']).toMatchObject({ paidVisits: 1, points: 100 });
  });

  it('two held visits to one place on the same day pay 100 then 0 (one paid visit a day), and both are released', async () => {
    db.docs['checkins/g_bell_2'] = checkin('bell', 10000);
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    await call(verify, { checkinId: 'g_bell_2', fix: fix() });
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 2, awarded: 100, more: false });
    expect(db.docs['checkins/g_bell']).toMatchObject({ points: 100, payoutHeld: false });
    expect(db.docs['checkins/g_bell_2']).toMatchObject({ points: 0, payoutHeld: false });
  });

  it('a held check-in pays nothing through the normal payout path', async () => {
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    const { payVerifiedCheckin } = await import('./_lib/checkinPayout.js');
    expect(await payVerifiedCheckin(db, 'g', 'g_bell', DAY)).toMatchObject({ awarded: 0, reason: 'held' });
    expect(await payVerifiedCheckin(db, 'g', 'g_bell', DAY, null, { releaseHeld: true })).toMatchObject({ awarded: 100 });
    expect(await payVerifiedCheckin(db, 'g', 'g_bell', DAY, null, { releaseHeld: true })).toMatchObject({ awarded: 0, reason: 'not-held' });
  });

  it("never touches another account's held check-ins", async () => {
    await call(verify, { checkinId: 'g_bell', fix: fix() });
    db.docs['checkins/o_bell'] = { ...checkin('bell'), userId: 'o', presence: { verified: true }, payoutHeld: true, payoutHeldDay: DAY };
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect(db.docs['checkins/o_bell']).toMatchObject({ payoutHeld: true, points: 0 });
    expect(db.docs['checkin_place_payouts/o_bell']).toBeUndefined();
    expect(Object.values(db.docs).filter((d) => d.period && d.userId === 'o')).toEqual([]);
  });

  it('a held check-in whose place no longer loads is released at 0, once', async () => {
    db.docs['checkins/g_gone'] = { ...checkin('gone'), presence: { verified: true }, payoutHeld: true, payoutHeldDay: DAY };
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 0, more: false });
    expect(db.docs['checkins/g_gone']).toMatchObject({ payoutHeld: false, points: 0, payoutReleaseReason: 'no-place' });
    expect(db.docs['checkin_place_payouts/g_gone']).toBeUndefined();
    expect(boards()).toEqual([]);
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
  });

  it('only POST', async () => {
    const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
    await release({ method: 'GET', headers: {} }, res);
    expect(res.status).toHaveBeenCalledWith(405);
  });
});
