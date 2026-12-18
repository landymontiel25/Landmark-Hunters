// The itinerary bonus (item 19): +100 for making an itinerary, judged by the
// server, with the anti-farming rule in itineraryBonus.js. Drives the real
// handler, the first itinerary bonus, the guest release and the solo streak
// close against the shared in-memory Firestore.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./appCheck.js', () => ({ pointsAppCheckGate: async () => true }));
// Other accounts' records (a group trip's owner, when a member asks).
let authUsers = {};
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => db, adminAuth: async () => ({ getUsers: async (ids) => ({ users: ids.map((x) => authUsers[x.uid]).filter(Boolean) }) }) }));
// Only the bundled catalog: real ids from src/data/regions.js.
// packsLoaded false: the place packs failed to load this time.
let packsLoaded = true;
vi.mock('./placePacks.js', () => ({ ensureServerPlacePacks: async () => packsLoaded }));

const { default: handler, awardItineraryBonus, catalogStops, ITINERARY_POINTS, ITINERARY_BONUSES_PER_DAY, RELEASE_PAGE } = await import('./itineraryBonus.js');
const { awardFirstItineraryBonus } = await import('./firstItineraryBonus.js');
const { default: release } = await import('../release-guest-payouts.js');
const { default: closeSolo } = await import('./closeSoloStreakDay.js');
const { serverDay } = await import('./streakClock.js');

const NEW_MS = Date.parse('2026-12-16T15:00:00Z');
const LINKED = { uid: 'u', email: 'a@b.co', emailVerified: true, signInProvider: 'password', isAnonymous: false, createdAtMs: NEW_MS, realAccount: true };
const GUEST = { ...LINKED, email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true, realAccount: false };
// Signed up with an email, never verified it, no phone, no Google/Apple.
const UNVERIFIED = { ...LINKED, emailVerified: false, realAccount: false };
const DAY = '2026-11-18';

// Two real stops in each bundled city.
const CITIES = {
  miami: ['south-beach', 'wynwood-walls'],
  'san-francisco': ['golden-gate-bridge', 'alcatraz-island'],
  'silicon-valley': ['nvidia-hq', 'netflix-hq'],
  nyc: ['statue-of-liberty', 'empire-state-building'],
  'cape-town': ['table-mountain', 'robben-island'],
  madrid: ['museo-del-prado', 'plaza-mayor-madrid'],
  milan: ['duomo-di-milano', 'the-last-supper'],
  philly: ['liberty-bell-center', 'independence-hall'],
  paris: ['eiffel-tower', 'louvre-museum'],
  switzerland: ['oeschinensee', 'matterhorn'],
};
const solo = (regionId, stopIds = CITIES[regionId]) => ({ kind: 'solo', regionId, stopIds });

const call = async (h = handler, body = {}, method = 'POST') => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await h({ method, headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const points = () => db.docs['users/u']?.bonusPoints || 0;
const boards = () => Object.entries(db.docs).filter(([p]) => p.startsWith('leaderboard_entries/'));
// Firestore runs transactions as if one at a time (a transaction that read
// a doc another one changed is retried) and commits each whole. The shared
// fake does neither, so the parallel tests that rely on the day count or on
// two different ledgers run them in turn, like Firestore.
const serialize = (d) => {
  const run = d.runTransaction;
  let chain = Promise.resolve();
  d.runTransaction = (fn) => {
    const p = chain.then(() => run(fn));
    chain = p.catch(() => {});
    return p;
  };
  return d;
};

beforeEach(() => {
  caller = LINKED;
  authUsers = {};
  packsLoaded = true;
  db = fakeDb({ 'users/u': { username: 'ann', displayName: 'Ann' } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the catalog check', () => {
  it('counts distinct real places in that city only', () => {
    expect(catalogStops('miami', ['south-beach', 'wynwood-walls'])).toEqual(['south-beach', 'wynwood-walls']);
    expect(catalogStops('miami', ['south-beach', 'south-beach'])).toEqual(['south-beach']);
    expect(catalogStops('miami', ['south-beach', 'made-up-place'])).toEqual(['south-beach']);
    // A real place, but in another city.
    expect(catalogStops('miami', ['south-beach', 'eiffel-tower'])).toEqual(['south-beach']);
    expect(catalogStops('miami', [7, null, 'x'.repeat(201)])).toEqual([]);
  });
});

describe('api/itinerary-bonus: the anti-farming rule', () => {
  it('pays 100 for a new city: lifetime points, the boards, the ledger, the day count', async () => {
    expect(await call(handler, solo('miami'))).toEqual({ code: 200, body: { ok: true, awarded: ITINERARY_POINTS, held: false, already: false, reason: null } });
    expect(points()).toBe(100);
    expect(boards()).toHaveLength(3);
    expect(boards().every(([, d]) => d.points === 100 && d.userId === 'u')).toBe(true);
    const ledger = Object.entries(db.docs).find(([p]) => p === 'itinerary_bonuses/u_r_miami')?.[1];
    expect(ledger).toMatchObject({ userId: 'u', kind: 'solo', regionId: 'miami', points: 100, held: false });
    const day = Object.entries(db.docs).find(([p]) => p.startsWith('itinerary_bonus_days/u_'))?.[1];
    expect(day.count).toBe(1);
  });

  it('farm: create, delete and recreate the same city 10 times pays once', async () => {
    const outs = [];
    for (let i = 0; i < 10; i++) outs.push((await call(handler, solo('miami'))).body);
    expect(outs.filter((o) => o.awarded === 100)).toHaveLength(1);
    expect(outs.slice(1).every((o) => o.awarded === 0 && o.already && o.reason === 'already')).toBe(true);
    expect(points()).toBe(100);
    // A city folded into Miami is Miami.
    expect((await call(handler, solo('key-biscayne', CITIES.miami))).body).toMatchObject({ awarded: 0, reason: 'already' });
    expect(points()).toBe(100);
  });

  it('10 different cities in one day pays 3; the rest hear daily-limit; the next day pays again', async () => {
    const outs = [];
    for (const r of Object.keys(CITIES)) outs.push((await call(handler, solo(r))).body);
    expect(outs.filter((o) => o.awarded === 100)).toHaveLength(ITINERARY_BONUSES_PER_DAY);
    expect(outs.slice(3).every((o) => o.awarded === 0 && o.reason === 'daily-limit')).toBe(true);
    expect(points()).toBe(300);
    // A capped city has no ledger, so it can pay on another day.
    const next = await awardItineraryBonus(db, 'u', { ...solo('philly'), dayId: '2099-0-1' });
    expect(next.awarded).toBe(100);
    expect(points()).toBe(400);
  });

  it('a script firing 20 calls at once: the same city pays once', async () => {
    const outs = await Promise.all(Array.from({ length: 20 }, () => call(handler, solo('miami'))));
    expect(outs.filter((o) => o.body.awarded === 100)).toHaveLength(1);
    expect(outs.every((o) => o.code === 200)).toBe(true);
    expect(points()).toBe(100);
  });

  it('a script firing 20 calls at once over 10 cities: once per city, at most 3', async () => {
    serialize(db);
    const asks = Object.keys(CITIES).flatMap((r) => [solo(r), solo(r)]);
    const outs = await Promise.all(asks.map((a) => call(handler, a)));
    const paid = outs.map((o, i) => [asks[i].regionId, o.body.awarded]).filter(([, a]) => a === 100);
    expect(paid.length).toBeLessThanOrEqual(ITINERARY_BONUSES_PER_DAY);
    expect(paid).toHaveLength(3);
    expect(new Set(paid.map(([r]) => r)).size).toBe(paid.length);
    expect(points()).toBe(300);
  });

  it('made-up stops, one real stop, or another city\'s stops are refused, nothing written', async () => {
    const before = db.writes.length;
    expect((await call(handler, solo('miami', ['fake-1', 'fake-2']))).body).toMatchObject({ awarded: 0, reason: 'too-few-stops' });
    expect((await call(handler, solo('miami', ['south-beach', 'fake-2']))).body).toMatchObject({ awarded: 0, reason: 'too-few-stops' });
    expect((await call(handler, solo('miami', ['south-beach', 'south-beach']))).body).toMatchObject({ awarded: 0, reason: 'too-few-stops' });
    expect((await call(handler, solo('miami', CITIES.paris))).body).toMatchObject({ awarded: 0, reason: 'too-few-stops' });
    expect((await call(handler, solo('miami', []))).body).toMatchObject({ awarded: 0, reason: 'too-few-stops' });
    expect((await call(handler, solo('atlantis', CITIES.miami))).body).toMatchObject({ awarded: 0, reason: 'bad-region' });
    expect(db.writes.length).toBe(before);
    expect(points()).toBe(0);
    // Refused calls don't use up the city: a real trip still pays.
    expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
  });

  it('a malformed request is a 400; signed out 401; not a POST 405; nothing written', async () => {
    for (const body of [{}, { kind: 'x', regionId: 'miami' }, { kind: 'solo' }, { kind: 'solo', regionId: 'miami', stopIds: 'a' }, { kind: 'group' }, { kind: 'group', groupTripId: '../x' }]) {
      expect((await call(handler, body)).code).toBe(400);
    }
    caller = null;
    expect((await call(handler, solo('miami'))).code).toBe(401);
    caller = LINKED;
    expect((await call(handler, solo('miami'), 'GET')).code).toBe(405);
    expect(db.writes).toEqual([]);
  });
});

describe('group itineraries', () => {
  const NOW = Date.now();
  // A trip the owner made an hour ago, with a friend who joined.
  const trip = (over = {}) => ({ ownerUid: 'u', memberUids: ['u', 'pal'], regionId: 'miami', landmarkIds: CITIES.miami, createdAt: { toMillis: () => NOW - 60 * 60 * 1000 }, ...over });
  const group = (id) => ({ kind: 'group', groupTripId: id, regionId: 'paris', stopIds: CITIES.paris });
  // The friend who joined is a real account (verified email).
  beforeEach(() => {
    authUsers.pal = { uid: 'pal', isAnonymous: false, realAccount: true };
  });

  it('pays the owner once per city for life, once a friend joined, judged on the trip doc', async () => {
    db.docs['group_trips/g1'] = trip();
    expect((await call(handler, group('g1'))).body).toMatchObject({ awarded: 100 });
    expect(db.docs['itinerary_bonuses/u_gr_miami']).toMatchObject({ kind: 'group', regionId: 'miami', tripId: 'g1' });
    expect((await call(handler, group('g1'))).body).toMatchObject({ awarded: 0, reason: 'already' });
    // Another group trip in the same city, even with a friend: nothing.
    db.docs['group_trips/g2'] = trip();
    expect((await call(handler, group('g2'))).body).toMatchObject({ awarded: 0, reason: 'already' });
    // The solo itinerary in that city is its own: 200 in all, at most.
    expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
    expect(points()).toBe(200);
  });

  it('farm: a script making 10 group trips a day with 2 real stops and no one else on them pays 0', async () => {
    const outs = [];
    for (const [i, r] of Object.keys(CITIES).entries()) {
      db.docs[`group_trips/s${i}`] = trip({ memberUids: ['u'], regionId: r, landmarkIds: CITIES[r] });
      outs.push((await call(handler, group(`s${i}`))).body);
    }
    expect(outs.every((o) => o.awarded === 0 && o.reason === 'no-member')).toBe(true);
    // An invite nobody accepted doesn't count; the owner twice isn't two people.
    db.docs['group_trips/s0'] = trip({ memberUids: ['u', 'u'], invitedUids: ['pal'] });
    expect((await call(handler, group('s0'))).body.reason).toBe('no-member');
    expect(points()).toBe(0);
    expect(Object.keys(db.docs).some((p) => p.startsWith('itinerary_bonuses/'))).toBe(false);
  });

  it("farm: the second member is the owner's own guest or unverified alt: pays 0", async () => {
    db.docs['group_trips/g1'] = trip({ memberUids: ['u', 'alt'] });
    authUsers.alt = { uid: 'alt', isAnonymous: true, realAccount: false };
    expect((await call(handler, group('g1'))).body).toMatchObject({ awarded: 0, reason: 'no-member' });
    authUsers.alt = { uid: 'alt', isAnonymous: false, realAccount: false };
    expect((await call(handler, group('g1'))).body).toMatchObject({ awarded: 0, reason: 'no-member' });
    // No Auth record at all: not real either.
    delete authUsers.alt;
    expect((await call(handler, group('g1'))).body).toMatchObject({ awarded: 0, reason: 'no-member' });
    expect(points()).toBe(0);
    // The alt verifies its email: now it unlocks it.
    authUsers.alt = { uid: 'alt', isAnonymous: false, realAccount: true };
    expect((await call(handler, group('g1'))).body.awarded).toBe(100);
  });

  it('the Auth lookup failing is try-later, nothing written', async () => {
    db.docs['group_trips/g1'] = trip();
    const { groupPayee } = await import('./itineraryBonus.js');
    const out = await groupPayee(db, LINKED, 'g1', async () => ({ getUsers: async () => Promise.reject(new Error('down')) }));
    expect(out).toEqual({ reason: 'try-later' });
  });

  it('the trip is re-read in the paying transaction: a real member who left by then unlocks nothing', async () => {
    db.docs['group_trips/g1'] = trip();
    await awardItineraryBonus(db, 'u', { kind: 'group', groupTripId: 'g1', dayId: DAY, realMembers: new Set(['someone-gone']) }).then((o) => expect(o.reason).toBe('no-member'));
    expect(points()).toBe(0);
  });

  it('the friend who just joined asks: the owner is paid, the friend sees nothing', async () => {
    db.docs['group_trips/g1'] = trip();
    authUsers.u = { uid: 'u', isAnonymous: false, realAccount: true };
    caller = { ...LINKED, uid: 'pal' };
    expect((await call(handler, group('g1'))).body).toEqual({ ok: true, awarded: 0, held: false, already: false, reason: null, forOwner: true });
    expect(points()).toBe(100);
    expect(db.docs['users/pal']?.bonusPoints).toBeUndefined();
    // Someone not on the trip can't ask.
    caller = { ...LINKED, uid: 'stranger' };
    expect((await call(handler, group('g1'))).body.reason).toBe('not-member');
  });

  it("the owner isn't a real account: held for the owner even when a friend asks", async () => {
    db.docs['group_trips/g1'] = trip();
    authUsers.u = { uid: 'u', isAnonymous: false, realAccount: false };
    caller = { ...LINKED, uid: 'pal' };
    await call(handler, group('g1'));
    expect(db.docs['itinerary_bonuses/u_gr_miami']).toMatchObject({ held: true, holdReason: 'unverified' });
    expect(points()).toBe(0);
  });

  it('refused: more than a day old, no trip, fewer than 2 real stops, no createdAt', async () => {
    db.docs['group_trips/g3'] = trip({ createdAt: { toMillis: () => NOW - 25 * 60 * 60 * 1000 } });
    db.docs['group_trips/g4'] = trip({ landmarkIds: ['south-beach', 'fake'] });
    db.docs['group_trips/g5'] = trip({ createdAt: null });
    expect((await call(handler, group('g3'))).body.reason).toBe('too-old');
    expect((await call(handler, group('nope'))).body.reason).toBe('no-trip');
    expect((await call(handler, group('g4'))).body.reason).toBe('too-few-stops');
    expect((await call(handler, group('g5'))).body.reason).toBe('too-old');
    expect(points()).toBe(0);
  });
});

describe('real accounts only', () => {
  it('an unverified account is held with its own reason, then paid once the email is verified', async () => {
    caller = UNVERIFIED;
    expect((await call(handler, solo('miami'))).body).toEqual({ ok: true, awarded: 0, held: true, already: false, reason: null, holdReason: 'unverified' });
    expect(db.docs['itinerary_bonuses/u_r_miami']).toMatchObject({ held: true, holdReason: 'unverified' });
    expect(points()).toBe(0);
    // Still unverified: the release leaves it held.
    expect((await call(release)).body).toMatchObject({ released: 0, awarded: 0 });
    expect(db.docs['itinerary_bonuses/u_r_miami'].held).toBe(true);
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect(points()).toBe(100);
  });

  it('a phone, Google or Apple account is paid without a verified email', async () => {
    caller = { ...UNVERIFIED, realAccount: true };
    expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
  });

  it('released onto the day it was earned (the boards), not today', async () => {
    caller = UNVERIFIED;
    await awardItineraryBonus(db, 'u', { ...solo('miami'), real: false, dayId: '2026-11-15' });
    caller = LINKED;
    await call(release);
    expect(Object.keys(db.docs).filter((p) => p.startsWith('leaderboard_entries/'))).toContain('leaderboard_entries/monthly_2026-12_u');
  });

  it('a held bonus older than 7 days expires unpaid; its city stays used', async () => {
    db.docs['itinerary_bonuses/u_r_miami'] = { userId: 'u', kind: 'solo', regionId: 'miami', points: 100, held: true, dayId: '2026-11-1', createdAt: { toMillis: () => Date.now() - 8 * 24 * 3600 * 1000 } };
    db.docs['itinerary_bonuses/u_r_paris'] = { userId: 'u', kind: 'solo', regionId: 'paris', points: 100, held: true, dayId: '2026-11-1', createdAt: { toMillis: () => Date.now() - 6 * 24 * 3600 * 1000 } };
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect(db.docs['itinerary_bonuses/u_r_miami']).toMatchObject({ held: false, expired: true });
    expect(points()).toBe(100);
    expect((await call(handler, solo('miami'))).body).toMatchObject({ awarded: 0, reason: 'already' });
  });

  it('`more` while held itinerary bonuses are left past the page', async () => {
    for (let i = 0; i < RELEASE_PAGE + 2; i++) {
      db.docs[`itinerary_bonuses/u_g_x${i}`] = { userId: 'u', kind: 'group', regionId: 'miami', points: 100, held: true, dayId: '2026-11-15', createdAt: { toMillis: () => Date.now() - 1000 } };
    }
    expect((await call(release)).body).toMatchObject({ released: RELEASE_PAGE, more: true });
    expect((await call(release)).body).toMatchObject({ released: 2, more: false });
  });
});

describe('guests', () => {
  it('a guest is held (counted toward the day, nothing paid), and paid once after sign-up', async () => {
    caller = GUEST;
    expect((await call(handler, solo('miami'))).body).toEqual({ ok: true, awarded: 0, held: true, already: false, reason: null, holdReason: 'guest' });
    expect(db.docs['itinerary_bonuses/u_r_miami']).toMatchObject({ held: true, holdReason: 'guest', points: 100 });
    expect(points()).toBe(0);
    expect(boards()).toEqual([]);
    expect(Object.keys(db.docs).some((p) => p.startsWith('streak_activity/'))).toBe(false);
    expect((await call(handler, solo('miami'))).body).toMatchObject({ awarded: 0, already: true });
    // Still a guest: the release refuses.
    expect((await call(release)).code).toBe(403);
    caller = LINKED;
    expect((await call(release)).body).toEqual({ ok: true, released: 1, awarded: 100, more: false });
    expect(points()).toBe(100);
    expect(db.docs['itinerary_bonuses/u_r_miami'].held).toBe(false);
    expect((await call(release)).body).toEqual({ ok: true, released: 0, awarded: 0, more: false });
    expect((await call(handler, solo('miami'))).body).toMatchObject({ awarded: 0, already: true });
    expect(points()).toBe(100);
  });
});

describe('the first itinerary bonus is never paid twice (exactly 100, never 200)', () => {
  const onboarding = (regionId = 'miami') => ({ 'users/u': { username: 'ann', onboardingProgress: { step: 'checkin', trip: { regionId, stops: CITIES[regionId].map((id) => ({ id, regionId })) } } } });

  it('the onboarding trip pays 100, then the same city here pays nothing', async () => {
    db = fakeDb(onboarding());
    expect((await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS })).awarded).toBe(100);
    expect(db.docs['first_itinerary_bonuses/u'].regionId).toBe('miami');
    expect(db.docs['itinerary_bonuses/u_r_miami']).toMatchObject({ source: 'first-itinerary', points: 0 });
    expect((await call(handler, solo('miami'))).body).toMatchObject({ awarded: 0, reason: 'already' });
    expect(points()).toBe(100);
    // Another city still pays.
    expect((await call(handler, solo('paris'))).body.awarded).toBe(100);
    expect(points()).toBe(200);
  });

  it('a kept trip (stop ids only) finds its city from the catalog', async () => {
    db = fakeDb({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: CITIES.philly.map((id) => ({ id })) } } });
    expect((await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS })).awarded).toBe(100);
    expect((await call(handler, solo('philly'))).body).toMatchObject({ awarded: 0, reason: 'already' });
    expect(points()).toBe(100);
  });

  it('a city paid here first: the onboarding trip for it says already', async () => {
    db = fakeDb(onboarding());
    expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
    expect(await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS })).toMatchObject({ awarded: 0, already: true });
    expect(points()).toBe(100);
  });

  it('both at once for the same city: 100 in all', async () => {
    db = fakeDb(onboarding());
    // Firestore commits each transaction whole; the fake writes a commit
    // op by op, so two commits could slip past each other's create check.
    serialize(db);
    await Promise.all([call(handler, solo('miami')), awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS }), call(handler, solo('miami'))]);
    expect(points()).toBe(100);
  });

  it('a first itinerary ledger with a city blocks a same-city repeat', async () => {
    db.docs['first_itinerary_bonuses/u'] = { userId: 'u', points: 100, held: false, regionId: 'miami' };
    expect((await call(handler, solo('miami'))).body).toMatchObject({ awarded: 0, reason: 'already' });
  });

  it('the first itinerary keeps the day cap: 3 itinerary bonuses already today, it waits (not a last word)', async () => {
    db = fakeDb({ ...onboarding(), [`itinerary_bonus_days/u_${DAY}`]: { userId: 'u', dayId: DAY, count: ITINERARY_BONUSES_PER_DAY } });
    expect(await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS })).toMatchObject({ awarded: 0, reason: 'daily-limit' });
    expect(db.docs['first_itinerary_bonuses/u']).toBeUndefined();
    expect(points()).toBe(0);
    // The next day it pays.
    expect((await awardFirstItineraryBonus(db, 'u', { dayId: '2099-0-1', createdAtMs: NEW_MS })).awarded).toBe(100);
  });

  it("the place packs didn't load: a trip with no city found is asked about again (503), never refused for good", async () => {
    const { default: firstHandler } = await import('./firstItineraryBonus.js');
    const kept = () => ({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: [{ id: 'a-pack-place' }] } } });
    db = fakeDb(kept());
    packsLoaded = false;
    expect(await call(firstHandler)).toEqual({ code: 503, body: expect.objectContaining({ ok: false, reason: 'packs-unavailable' }) });
    // The kept trip stays for the next try, and nothing is written.
    expect(db.docs['users/u'].firstItineraryTrip).toBeDefined();
    expect(db.docs['first_itinerary_bonuses/u']).toBeUndefined();
    // With the packs in, the same trip (still no city) is a last word.
    packsLoaded = true;
    expect((await call(firstHandler)).body).toMatchObject({ ok: true, awarded: 0, reason: 'no-city' });
    expect(db.docs['users/u'].firstItineraryTrip).toBeUndefined();
  });

  it('a kept trip that keeps its city (regionId) pays even when the packs failed', async () => {
    const { default: firstHandler } = await import('./firstItineraryBonus.js');
    db = fakeDb({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: [{ id: 'a-pack-place' }], regionId: 'paris' } } });
    packsLoaded = false;
    expect((await call(firstHandler)).body).toMatchObject({ ok: true, awarded: 100 });
    expect(db.docs['itinerary_bonuses/u_r_paris']).toMatchObject({ source: 'first-itinerary', points: 0 });
  });

  it('a first itinerary whose city cannot be found is refused, never paid without the city ledger', async () => {
    db = fakeDb({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: [{ id: 'made-up' }, { id: 'also-made-up' }] } } });
    expect(await awardFirstItineraryBonus(db, 'u', { dayId: DAY, createdAtMs: NEW_MS })).toMatchObject({ awarded: 0, reason: 'no-city' });
    expect(points()).toBe(0);
    expect(db.docs['first_itinerary_bonuses/u']).toBeUndefined();
  });

  describe('a first itinerary paid before it kept a city (no regionId)', () => {
    const legacy = () => ({ userId: 'u', points: 100, held: false, createdAt: { toMillis: () => Date.now() - 86400000 } });

    it("its city from the user doc: that city pays nothing, the ledger gets the city, another city pays", async () => {
      db = fakeDb({ 'users/u': { username: 'ann', firstItineraryTrip: { stops: CITIES.paris.map((id) => ({ id })) } }, 'first_itinerary_bonuses/u': legacy() });
      // Asked first for another city: paid, and Paris is covered on the way.
      expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
      expect(db.docs['first_itinerary_bonuses/u']).toMatchObject({ regionId: 'paris', regionBackfilled: true });
      expect(db.docs['itinerary_bonuses/u_r_paris']).toMatchObject({ points: 0, source: 'first-itinerary' });
      expect((await call(handler, solo('paris'))).body).toMatchObject({ awarded: 0, reason: 'already' });
      expect(points()).toBe(100);
    });

    it('no city to be found: the first solo claim after (whatever city) pays nothing, once', async () => {
      db.docs['first_itinerary_bonuses/u'] = legacy();
      expect((await call(handler, solo('nyc'))).body).toMatchObject({ awarded: 0, reason: 'already' });
      expect(db.docs['first_itinerary_bonuses/u'].regionId).toBe('nyc');
      expect((await call(handler, solo('nyc'))).body).toMatchObject({ awarded: 0, reason: 'already' });
      expect((await call(handler, solo('paris'))).body.awarded).toBe(100);
      expect(points()).toBe(100);
    });
  });
});

describe('the streak qualifier: made an itinerary today', () => {
  const streak = (over = {}) => ({ mode: 'solo', memberIds: ['u'], cityId: null, count: 2, best: 2, lastCompletedDay: null, frozenDays: [], tz: { zone: 'UTC', setAtMs: 0 }, ...over });
  const today = () => serverDay('UTC');

  it('a paid bonus records it, and closeSoloStreakDay closes the day on it alone', async () => {
    db.docs['streaks/u'] = streak();
    // Nothing done today: the day stays open.
    expect((await call(closeSolo, { timeZone: 'UTC' })).body).toMatchObject({ ok: true, closed: false });
    expect((await call(handler, solo('miami'))).body.awarded).toBe(100);
    expect(db.docs[`streak_activity/u_${today()}`]).toMatchObject({ userId: 'u', dayId: today(), itinerary: true });
    const out = (await call(closeSolo, { timeZone: 'UTC' })).body;
    expect(out).toMatchObject({ ok: true, closed: true, dayId: today(), count: 1 });
    expect(db.docs['streaks/u'].lastCompletedDay).toBe(today());
  });

  it('a refused or held bonus records nothing; the paid first itinerary does', async () => {
    db.docs['streaks/u'] = streak();
    await call(handler, solo('miami', ['fake', 'fake-2']));
    caller = GUEST;
    await call(handler, solo('paris'));
    expect(Object.keys(db.docs).some((p) => p.startsWith('streak_activity/'))).toBe(false);
    caller = LINKED;
    db.docs['users/u'] = { username: 'ann', onboardingProgress: { trip: { regionId: 'nyc', stops: CITIES.nyc.map((id) => ({ id })) } } };
    await awardFirstItineraryBonus(db, 'u', { dayId: today(), createdAtMs: NEW_MS });
    expect(db.docs[`streak_activity/u_${today()}`]).toMatchObject({ itinerary: true });
  });

  it('one streak_activity reader: a quiz flag (item 21) finishes the day the same way; no true flag does not', async () => {
    db.docs['streaks/u'] = streak();
    db.docs[`streak_activity/u_${today()}`] = { userId: 'u', dayId: today(), itinerary: false };
    expect((await call(closeSolo, { timeZone: 'UTC' })).body.closed).toBe(false);
    db.docs[`streak_activity/u_${today()}`] = { userId: 'u', dayId: today(), quiz: true, itinerary: true };
    expect((await call(closeSolo, { timeZone: 'UTC' })).body.closed).toBe(true);
  });
});
