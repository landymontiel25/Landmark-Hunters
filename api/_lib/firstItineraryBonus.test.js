// The first itinerary bonus (owner, 2026-12-16): +100 once per account for
// the first trip planned in onboarding, decided by the server. Drives the
// real handler, the guest release and the shared in-memory Firestore.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

const DAY = '2026-11-16';
let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./appCheck.js', () => ({ pointsAppCheckGate: async () => true }));
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./streakClock.js', () => ({ userDayKey: async () => DAY }));
vi.mock('./placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));

const { default: handler, awardFirstItineraryBonus, firstItineraryDecision, hasOnboardingTrip, FIRST_ITINERARY_POINTS, FIRST_ITINERARY_LAUNCH_MS } = await import('./firstItineraryBonus.js');
const { default: release } = await import('../release-guest-payouts.js');

// Accounts made after launch (2026-12-16 Eastern).
const NEW_MS = Date.parse('2026-12-16T15:00:00Z');
const LINKED = { uid: 'u', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false, createdAtMs: NEW_MS, realAccount: true };
// Attack 4 (2026-12-18): an email nobody verified (any made-up address).
const UNVERIFIED = { ...LINKED, emailVerified: false, realAccount: false };
const GUEST = { uid: 'u', email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true, createdAtMs: NEW_MS };
const TRIP = { name: 'Your First Trip · Miami', stops: [{ id: 'stop-a', regionId: 'miami' }] };
const withTrip = (trip = TRIP) => ({ 'users/u': { username: 'ann', displayName: 'Ann', onboardingProgress: { version: 3, step: 'checkin', trip } } });

const call = async (h = handler, body = {}, method = 'POST') => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await h({ method, headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const boards = () => Object.entries(db.docs).filter(([p]) => p.startsWith('leaderboard_entries/'));

beforeEach(() => {
  caller = LINKED;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the decision', () => {
  it('pays once, only with a saved onboarding trip; a guest is held', () => {
    expect(firstItineraryDecision({ hasTrip: true, paid: false, guest: false })).toEqual({ awarded: 100 });
    expect(firstItineraryDecision({ hasTrip: true, paid: true, guest: false })).toMatchObject({ awarded: 0, already: true });
    expect(firstItineraryDecision({ hasTrip: false, paid: false, guest: false })).toMatchObject({ awarded: 0, reason: 'no-trip' });
    expect(firstItineraryDecision({ hasTrip: true, paid: false, guest: true })).toEqual({ awarded: 0, held: true });
    expect(firstItineraryDecision({ hasTrip: true, paid: false, guest: false, eligible: false })).toEqual({ awarded: 0, reason: 'not-eligible' });
  });

  it('a trip needs at least one stop with an id', () => {
    expect(hasOnboardingTrip({ onboardingProgress: { trip: TRIP } })).toBe(true);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: [] } } })).toBe(false);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: [{ name: 'no id' }] } } })).toBe(false);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: [{ id: '   ' }] } } })).toBe(false);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: [{ id: 'x'.repeat(201) }] } } })).toBe(false);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: [{ id: 'a' }, { id: 7 }] } } })).toBe(false);
    expect(hasOnboardingTrip({ onboardingProgress: { trip: { stops: Array.from({ length: 51 }, (_, i) => ({ id: `s${i}` })) } } })).toBe(false);
    // Kept after onboarding ended before the server answered.
    expect(hasOnboardingTrip({ firstItineraryTrip: { stops: [{ id: 'a' }] } })).toBe(true);
    expect(hasOnboardingTrip({ onboardingProgress: {} })).toBe(false);
    expect(hasOnboardingTrip(null)).toBe(false);
  });
});

describe('api/first-itinerary-bonus', () => {
  it('pays 100 once: lifetime points, the ledger and the boards; a second call is "already" and pays nothing', async () => {
    db = fakeDb(withTrip());
    const first = await call();
    expect(first).toEqual({ code: 200, body: { ok: true, awarded: FIRST_ITINERARY_POINTS, held: false, already: false } });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ userId: 'u', points: 100, held: false });
    expect(boards()).toHaveLength(3);
    expect(boards().every(([, d]) => d.points === 100 && d.userId === 'u')).toBe(true);
    const second = await call();
    expect(second).toEqual({ code: 200, body: { ok: true, awarded: 0, held: false, already: true } });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(boards().every(([, d]) => d.points === 100)).toBe(true);
  });

  it('two calls at the same time pay once', async () => {
    db = fakeDb(withTrip());
    const [a, b] = await Promise.all([call(), call()]);
    expect([a.body.awarded, b.body.awarded].sort()).toEqual([0, 100]);
    expect([a.body.already, b.body.already].sort()).toEqual([false, true]);
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(boards().every(([, d]) => d.points === 100)).toBe(true);
  });

  it('no saved onboarding trip: refused, nothing written', async () => {
    db = fakeDb({ 'users/u': { username: 'ann', onboardingProgress: { step: 'city' } } });
    expect(await call()).toMatchObject({ code: 409, body: { ok: false, awarded: 0, reason: 'no-trip' } });
    db = fakeDb(withTrip({ name: 'x', stops: [] }));
    expect((await call()).body.reason).toBe('no-trip');
    db = fakeDb({});
    expect((await call()).body.reason).toBe('no-trip');
    expect(db.writes).toEqual([]);
  });

  it('an account made before launch (rerunning onboarding, or a fake trip) gets nothing and no ledger', async () => {
    db = fakeDb(withTrip());
    for (const createdAtMs of [FIRST_ITINERARY_LAUNCH_MS - 1, Date.parse('2026-10-01T00:00:00Z'), null]) {
      caller = { ...LINKED, createdAtMs };
      expect(await call()).toEqual({ code: 200, body: { ok: true, awarded: 0, held: false, already: false, reason: 'not-eligible' } });
    }
    caller = { ...GUEST, createdAtMs: FIRST_ITINERARY_LAUNCH_MS - 1 };
    expect((await call()).body.reason).toBe('not-eligible');
    expect(db.writes).toEqual([]);
    // Launch midnight Eastern itself counts.
    caller = { ...LINKED, createdAtMs: FIRST_ITINERARY_LAUNCH_MS };
    expect((await call()).body.awarded).toBe(100);
    expect(FIRST_ITINERARY_LAUNCH_MS).toBe(Date.parse('2026-12-16T05:00:00Z'));
  });

  it('pays from the trip kept after onboarding ended (firstItineraryTrip), and drops it', async () => {
    db = fakeDb({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: [{ id: 'south-beach' }] } } });
    expect((await call()).body.awarded).toBe(100);
    expect(db.docs['users/u'].firstItineraryTrip).toBeUndefined();
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });

  it('every last word drops the kept trip (held, already, not-eligible); no-trip keeps nothing to drop', async () => {
    const kept = () => ({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: [{ id: 'south-beach' }] } } });
    db = fakeDb(kept());
    caller = GUEST;
    expect((await call()).body.held).toBe(true);
    expect(db.docs['users/u'].firstItineraryTrip).toBeUndefined();
    db = fakeDb({ ...kept(), 'first_itinerary_bonuses/u': { userId: 'u', points: 100, held: false } });
    caller = LINKED;
    expect((await call()).body.already).toBe(true);
    expect(db.docs['users/u'].firstItineraryTrip).toBeUndefined();
    db = fakeDb(kept());
    caller = { ...LINKED, createdAtMs: FIRST_ITINERARY_LAUNCH_MS - 1 };
    expect((await call()).body.reason).toBe('not-eligible');
    expect(db.docs['users/u'].firstItineraryTrip).toBeUndefined();
    expect(db.docs['first_itinerary_bonuses/u']).toBeUndefined();
  });

  it('signed out: 401; not a POST: 405; nothing written', async () => {
    db = fakeDb(withTrip());
    caller = null;
    expect((await call()).code).toBe(401);
    caller = LINKED;
    expect((await call(handler, {}, 'GET')).code).toBe(405);
    expect(db.writes).toEqual([]);
  });

  it('a guest: the ledger is held, nothing is paid, nothing on the boards', async () => {
    db = fakeDb(withTrip());
    caller = GUEST;
    expect((await call()).body).toEqual({ ok: true, awarded: 0, held: true, holdReason: 'guest', already: false });
    expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ userId: 'u', points: 100, held: true, holdReason: 'guest' });
    expect(db.docs['users/u'].bonusPoints).toBeUndefined();
    expect(boards()).toEqual([]);
    // Asking again as a guest still pays nothing.
    expect((await call()).body).toMatchObject({ awarded: 0, already: true });
  });
});

describe('a held guest bonus, released after sign-up (api/release-guest-payouts.js)', () => {
  it('pays 100 once after linking; a second release pays nothing', async () => {
    db = fakeDb(withTrip());
    caller = GUEST;
    await call();
    // Still a guest: the release refuses.
    expect((await call(release)).code).toBe(403);
    expect(db.docs['users/u'].bonusPoints).toBeUndefined();
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ held: false });
    expect(boards()).toHaveLength(3);
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    // And the bonus endpoint, now linked, says already.
    expect((await call()).body).toMatchObject({ awarded: 0, already: true });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });

  it('a guest that links an unverified email: nothing released until the email is verified', async () => {
    db = fakeDb(withTrip());
    caller = GUEST;
    await call();
    caller = UNVERIFIED;
    expect((await call(release)).body).toMatchObject({ released: 0, awarded: 0, unverified: true });
    expect(db.docs['users/u'].bonusPoints).toBeUndefined();
    caller = LINKED;
    expect((await call(release)).body).toMatchObject({ released: 1, awarded: 100 });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });

  it('a paid (not held) bonus is never paid again by the release', async () => {
    db = fakeDb(withTrip());
    await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS });
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
  });
});

describe('an unverified email account (attack 4, 2026-12-18)', () => {
  it('is held (holdReason unverified), keeps the celebration answer, and pays nothing', async () => {
    db = fakeDb(withTrip());
    caller = UNVERIFIED;
    expect((await call()).body).toEqual({ ok: true, awarded: 0, held: true, holdReason: 'unverified', already: false });
    expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ points: 100, held: true, holdReason: 'unverified' });
    expect(db.docs['users/u'].bonusPoints).toBeUndefined();
    expect(boards()).toEqual([]);
    // Still unverified: the release pays nothing, and asking again is 'already'.
    expect((await call(release)).body).toMatchObject({ released: 0, awarded: 0, unverified: true });
    expect((await call()).body).toMatchObject({ awarded: 0, already: true });
    expect(db.docs['users/u'].bonusPoints).toBeUndefined();
  });

  it('pays 100 once after the email is verified; a second release pays nothing', async () => {
    db = fakeDb(withTrip());
    caller = UNVERIFIED;
    await call();
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect(db.docs['users/u'].bonusPoints).toBe(100);
    expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ held: false });
  });

  it('Google, Apple and phone accounts are paid right away, as before', async () => {
    for (const real of [
      { ...LINKED, emailVerified: false, signInProvider: 'google.com', realAccount: true },
      { ...LINKED, emailVerified: false, signInProvider: 'apple.com', realAccount: true },
      { ...LINKED, emailVerified: false, signInProvider: 'phone', realAccount: true },
    ]) {
      db = fakeDb(withTrip());
      caller = real;
      expect((await call()).body).toMatchObject({ awarded: 100, held: false });
    }
  });

  // The scripted burst: 50 new accounts with made-up emails each plan the
  // onboarding trip. Before, each was paid 100 on the spot (5,000; with the
  // welcome +10, 5,500, scripts/rules-test.mjs); now nothing is paid.
  it('a burst of 50 new unverified accounts is paid 0 points (verified, the same burst: 5,000)', async () => {
    const burst = async (who) => {
      const seedDocs = {};
      for (let i = 0; i < 50; i++) seedDocs[`users/b${i}`] = { username: `b${i}`, onboardingProgress: { version: 3, step: 'checkin', trip: TRIP } };
      db = fakeDb(seedDocs);
      for (let i = 0; i < 50; i++) {
        caller = { ...who, uid: `b${i}` };
        await call();
      }
      return Object.entries(db.docs).filter(([p]) => /^users\/b\d+$/.test(p)).reduce((n, [, d]) => n + (d.bonusPoints || 0), 0);
    };
    expect(await burst(UNVERIFIED)).toBe(0);
    expect(await burst(LINKED)).toBe(5000);
  });
});
