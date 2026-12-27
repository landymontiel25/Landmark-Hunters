import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (n) => ({ __inc: n }), serverTimestamp: () => 'now' } }));
vi.mock('./leaderboardPoints.js', () => ({
  cleanUserName: (n) => n || 'Explorer',
  leaderboardPointWrites: (db, uid, name, pts) => [[{ path: `leaderboard_entries/weekly_${uid}` }, { points: { __inc: pts } }]],
}));
const { checkinPayoutDecision, payVerifiedCheckin, paidUnderOldRule, laterDay } = await import('./checkinPayout.js');
const { pointsForPaidVisit, MAX_POINTS_PER_PLACE } = await import('../../src/lib/checkinPoints.js');

const visit = { userId: 'u', userName: 'Alex', landmarkId: 'x', visited: true, ratingOnly: false, points: 0 };
const verifiedAt = (landmarkId = 'x') => ({ ...visit, landmarkId, presence: { verified: true } });

const inc = (prev, v) => (v && typeof v === 'object' && '__inc' in v ? (Number(prev) || 0) + v.__inc : v);
const merge = (prev = {}, data) => Object.fromEntries([...Object.entries(prev), ...Object.entries(data).map(([k, v]) => [k, inc(prev[k], v)])]);

function fakeDb(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const ref = (path) => ({ path, id: path.split('/')[1], get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }) });
  const query = (name, filters) => ({
    where: (f, _o, v) => query(name, [...filters, [f, v]]),
    select: () => query(name, filters),
    get: async () => ({
      docs: [...docs.entries()]
        .filter(([p, d]) => p.startsWith(`${name}/`) && p.split('/').length === 2 && filters.every(([f, v]) => d[f] === v))
        .map(([p, d]) => ({ id: p.split('/')[1], data: () => d })),
    }),
  });
  return {
    docs,
    collection: (name) => ({ doc: (id) => ref(`${name}/${id}`), where: (f, o, v) => query(name, [[f, v]]) }),
    runTransaction: async (fn) =>
      fn({
        get: (r) => r.get(),
        update: (r, data) => docs.set(r.path, { ...docs.get(r.path), ...data }),
        set: (r, data) => docs.set(r.path, merge(docs.get(r.path), data)),
      }),
  };
}

// A verified check-in at `landmarkId`, saved and paid on `day`.
async function checkIn(db, id, day, landmarkId = 'x') {
  db.docs.set(`checkins/${id}`, verifiedAt(landmarkId));
  return payVerifiedCheckin(db, 'u', id, day);
}

describe('check-in points ladder (owner, 2026-11-29)', () => {
  it('pays 100, then 20, then 10, then 0 for one place: 130 at most', () => {
    expect([0, 1, 2, 3, 4, 10].map(pointsForPaidVisit)).toEqual([100, 20, 10, 0, 0, 0]);
    expect(MAX_POINTS_PER_PLACE).toBe(130);
  });

  it('the pure decision: verified real visits only, near home pays nothing, one paid visit a day, the 4th pays 0', () => {
    const base = { checkin: visit, verified: true, day: '2026-11-29' };
    expect(checkinPayoutDecision({ ...base, verified: false })).toMatchObject({ awarded: 0, reason: 'not-verified' });
    expect(checkinPayoutDecision({ ...base, checkin: { ...visit, ratingOnly: true, visited: false } }).reason).toBe('not-a-visit');
    expect(checkinPayoutDecision({ ...base, nearHome: true }).reason).toBe('near-home');
    expect(checkinPayoutDecision(base)).toEqual({ awarded: 100, visit: 1 });
    expect(checkinPayoutDecision({ ...base, paidVisits: 1, lastPaidDay: '2026-11-28' })).toEqual({ awarded: 20, visit: 2 });
    expect(checkinPayoutDecision({ ...base, paidVisits: 2, lastPaidDay: '2026-11-28' })).toEqual({ awarded: 10, visit: 3 });
    expect(checkinPayoutDecision({ ...base, paidVisits: 3, lastPaidDay: '2026-11-28' })).toMatchObject({ awarded: 0, reason: 'max-visits' });
    expect(checkinPayoutDecision({ ...base, paidVisits: 1, lastPaidDay: '2026-11-29' })).toMatchObject({ awarded: 0, reason: 'already-today' });
  });
});

describe('payVerifiedCheckin: per place, per day', () => {
  it('pays 100, 20, 10, 0 on four days at one place, and writes the check-in, the ledger and the boards', async () => {
    const db = fakeDb();
    expect(await checkIn(db, 'u_x', '2026-11-26')).toEqual({ awarded: 100, visit: 1 });
    expect(db.docs.get('checkins/u_x').points).toBe(100);
    expect(db.docs.get('leaderboard_entries/weekly_u').points).toBe(100);
    expect((await checkIn(db, 'u_x_2', '2026-11-27')).awarded).toBe(20);
    expect(db.docs.get('leaderboard_entries/weekly_u').points).toBe(120);
    expect((await checkIn(db, 'u_x_3', '2026-11-28')).awarded).toBe(10);
    const fourth = await checkIn(db, 'u_x_4', '2026-11-29');
    expect(fourth).toMatchObject({ awarded: 0, reason: 'max-visits' });
    // The 4th check-in still saved; it just paid nothing.
    expect(db.docs.get('checkins/u_x_4')).toMatchObject({ landmarkId: 'x', points: 0 });
    expect(db.docs.get('checkin_place_payouts/u_x')).toMatchObject({ userId: 'u', landmarkId: 'x', paidVisits: 3, lastPaidDay: '2026-11-28', points: 130 });
  });

  it('only one paid visit per place per day: three check-ins in an hour pay 100, then 0, then 0', async () => {
    const db = fakeDb();
    expect((await checkIn(db, 'u_x', '2026-11-29')).awarded).toBe(100);
    expect(await checkIn(db, 'u_x_2', '2026-11-29')).toMatchObject({ awarded: 0, reason: 'already-today' });
    expect(await checkIn(db, 'u_x_3', '2026-11-29')).toMatchObject({ awarded: 0, reason: 'already-today' });
    // The next day, the 2nd paid visit pays 20.
    expect((await checkIn(db, 'u_x_4', '2026-11-30')).awarded).toBe(20);
    expect(db.docs.get('checkin_place_payouts/u_x').points).toBe(120);
  });

  it('each place has its own ladder, and the same day is fine at different places', async () => {
    const db = fakeDb();
    expect((await checkIn(db, 'u_x', '2026-11-29', 'x')).awarded).toBe(100);
    expect((await checkIn(db, 'u_y', '2026-11-29', 'y')).awarded).toBe(100);
    expect((await checkIn(db, 'u_y_2', '2026-11-30', 'y')).awarded).toBe(20);
  });

  it('an unverified check-in pays nothing and leaves the ladder alone', async () => {
    const db = fakeDb({ 'checkins/u_x': { ...visit, presence: { verified: false, reason: 'too-far' } } });
    expect((await payVerifiedCheckin(db, 'u', 'u_x', '2026-11-29')).awarded).toBe(0);
    expect(db.docs.has('checkin_place_payouts/u_x')).toBe(false);
    expect((await checkIn(db, 'u_x_2', '2026-11-29')).awarded).toBe(100);
  });

  it('a check-in already paid (a retried request) never pays twice', async () => {
    const db = fakeDb();
    expect((await checkIn(db, 'u_x', '2026-11-29')).awarded).toBe(100);
    expect(await payVerifiedCheckin(db, 'u', 'u_x', '2026-11-30')).toMatchObject({ awarded: 0, reason: 'already' });
  });
});

describe('accounts paid under the old once-ever rule', () => {
  it('the place of the old paid check-in counts as paid once (next visit 20); every other place starts at 100', async () => {
    const db = fakeDb({
      'checkin_payouts/u': { checkinId: 'u_x', points: 100 },
      'checkins/u_x': { ...verifiedAt('x'), points: 100 },
    });
    expect(await checkIn(db, 'u_x_2', '2026-11-29', 'x')).toEqual({ awarded: 20, visit: 2 });
    expect(db.docs.get('checkin_place_payouts/u_x')).toMatchObject({ paidVisits: 2, carriedFromOldRule: 1 });
    expect((await checkIn(db, 'u_y', '2026-11-29', 'y')).awarded).toBe(100);
  });

  it('a check-in that carries points from the older client rule counts the same way', async () => {
    const db = fakeDb({ 'checkins/u_x': { ...visit, points: 100 } });
    expect((await checkIn(db, 'u_x_2', '2026-11-29', 'x')).awarded).toBe(20);
    expect(paidUnderOldRule({ legacyCheckinId: null, others: [{ id: 'a', points: 0 }] })).toBe(false);
    expect(paidUnderOldRule({ legacyCheckinId: 'a', others: [{ id: 'a', points: 0 }] })).toBe(true);
  });
});

describe('no check-in points near home (anti-farming item 6)', () => {
  it('a verified check-in within half a mile of the saved home pays nothing', async () => {
    const { isNearHome } = await import('./checkinPayout.js');
    const home = { lat: 25.7617, lng: -80.1918 };
    expect(isNearHome(home, { lat: 25.7617 + 500 / 111195, lng: -80.1918 })).toBe(true);
    expect(isNearHome(home, { lat: 25.7617 + 2000 / 111195, lng: -80.1918 })).toBe(false);
    expect(isNearHome(null, { lat: 1, lng: 1 })).toBe(false);
    expect(checkinPayoutDecision({ checkin: visit, verified: true, nearHome: true }).reason).toBe('near-home');
  });

  it('near home pays nothing and does not use up a paid visit', async () => {
    const home = { lat: 25.7617, lng: -80.1918 };
    const db = fakeDb({ 'users/u': { homeCoords: home } });
    db.docs.set('checkins/u_x', verifiedAt('x'));
    expect((await payVerifiedCheckin(db, 'u', 'u_x', '2026-11-29', home)).reason).toBe('near-home');
    expect(db.docs.has('checkin_place_payouts/u_x')).toBe(false);
  });
});

describe("a guest's held visit released late (owner, 2026-12-03)", () => {
  // Day keys are 'y-m-d' with a 0-based, unpadded month: '2026-11-3' sorts
  // after '2026-11-12' as a string, so this pair also checks the compare.
  const DAY1 = '2026-11-3';
  const DAY2 = '2026-11-12';

  it('never moves the ledger day back, so the newer day pays only one visit', async () => {
    const db = fakeDb();
    db.docs.set('checkins/u_x', { ...verifiedAt('x'), payoutHeld: true, payoutHeldDay: DAY1 });
    // Linked, a live visit on day 2 pays first...
    expect((await checkIn(db, 'u_x_2', DAY2)).awarded).toBe(100);
    // ...then the held day-1 visit is released: the 2nd paid visit, 20.
    expect((await payVerifiedCheckin(db, 'u', 'u_x', DAY1, null, { releaseHeld: true })).awarded).toBe(20);
    expect(db.docs.get('checkin_place_payouts/u_x')).toMatchObject({ paidVisits: 2, lastPaidDay: DAY2 });
    // Another live visit on day 2 pays nothing: day 2 already paid one.
    expect(await checkIn(db, 'u_x_3', DAY2)).toMatchObject({ awarded: 0, reason: 'already-today' });
  });

  it('laterDay compares day keys as dates, not strings', () => {
    expect(laterDay('2026-11-3', '2026-11-12')).toBe('2026-11-12');
    expect(laterDay('2026-11-12', '2026-11-3')).toBe('2026-11-12');
    expect(laterDay('2026-0-31', '2025-11-31')).toBe('2026-0-31');
    expect(laterDay(null, '2026-11-3')).toBe('2026-11-3');
    expect(laterDay('2026-11-3', 'junk')).toBe('2026-11-3');
  });
});

describe('landing bonus: airport points plus 10, once per landing (owner, 2026-12-25)', () => {
  const airport = { id: 'slc', name: 'Salt Lake City International Airport', lat: 40.7889, lng: -111.9799, categories: ['airports'], topic: 'airport' };
  const NOW = 1_800_000_000_000;
  const pending = (over = {}) => ({
    userId: 'u',
    region: 'park-city',
    landmarkId: 'slc',
    status: 'pending',
    bonusPoints: 10,
    expiresAtMs: NOW + 3600_000,
    ...over,
  });
  const airportCheckin = () => ({ ...verifiedAt('slc'), region: 'park-city' });
  async function airportVisit(db, id, day, nowMs = NOW) {
    db.docs.set(`checkins/${id}`, airportCheckin());
    return payVerifiedCheckin(db, 'u', id, day, airport, { nowMs });
  }

  it('the landing check-in pays the airport points plus 10, and claims the bonus', async () => {
    const db = fakeDb({ 'landing_bonuses/u_park-city_slc': pending() });
    expect(await airportVisit(db, 'u_slc', '2026-11-29')).toMatchObject({ awarded: 110, baseAwarded: 100, landingBonus: 10, visit: 1 });
    expect(db.docs.get('checkins/u_slc')).toMatchObject({ points: 110, landingBonus: 10 });
    expect(db.docs.get('leaderboard_entries/weekly_u').points).toBe(110);
    expect(db.docs.get('landing_bonuses/u_park-city_slc')).toMatchObject({ status: 'claimed', claimedCheckinId: 'u_slc' });
    // The place ladder still counts only its own points.
    expect(db.docs.get('checkin_place_payouts/u_slc')).toMatchObject({ paidVisits: 1, points: 100 });
  });

  it('a second check-in pays no extra 10, same day or the next', async () => {
    const db = fakeDb({ 'landing_bonuses/u_park-city_slc': pending() });
    expect((await airportVisit(db, 'u_slc', '2026-11-29')).awarded).toBe(110);
    expect(await airportVisit(db, 'u_slc_2', '2026-11-29')).toMatchObject({ awarded: 0, reason: 'already-today' });
    const nextDay = await airportVisit(db, 'u_slc_3', '2026-11-30');
    expect(nextDay).toMatchObject({ awarded: 20, visit: 2 });
    expect(nextDay.landingBonus).toBeUndefined();
    expect(db.docs.get('leaderboard_entries/weekly_u').points).toBe(130);
  });

  it('the +10 still pays when the ladder pays 0 for a repeat visit that day', async () => {
    const db = fakeDb();
    expect((await airportVisit(db, 'u_slc', '2026-11-29')).awarded).toBe(100);
    db.docs.set('landing_bonuses/u_park-city_slc', pending());
    expect(await airportVisit(db, 'u_slc_2', '2026-11-29')).toMatchObject({ awarded: 10, baseAwarded: 0, landingBonus: 10 });
    expect(db.docs.get('checkin_place_payouts/u_slc')).toMatchObject({ paidVisits: 1, points: 100 });
  });

  it('an expired or already claimed bonus pays nothing extra', async () => {
    const expired = fakeDb({ 'landing_bonuses/u_park-city_slc': pending({ expiresAtMs: NOW - 1 }) });
    expect(await airportVisit(expired, 'u_slc', '2026-11-29')).toEqual({ awarded: 100, visit: 1 });
    const claimed = fakeDb({ 'landing_bonuses/u_park-city_slc': pending({ status: 'claimed' }) });
    expect(await airportVisit(claimed, 'u_slc', '2026-11-29')).toEqual({ awarded: 100, visit: 1 });
  });

  it('no bonus near home, and none on an unverified check-in', async () => {
    const home = { lat: airport.lat, lng: airport.lng };
    const nearHome = fakeDb({ 'users/u': { homeCoords: home }, 'landing_bonuses/u_park-city_slc': pending() });
    expect(await airportVisit(nearHome, 'u_slc', '2026-11-29')).toMatchObject({ awarded: 0, reason: 'near-home' });
    expect(nearHome.docs.get('landing_bonuses/u_park-city_slc').status).toBe('pending');
    const unverified = fakeDb({ 'landing_bonuses/u_park-city_slc': pending() });
    unverified.docs.set('checkins/u_slc', { ...airportCheckin(), presence: { verified: false, reason: 'too-far' } });
    expect((await payVerifiedCheckin(unverified, 'u', 'u_slc', '2026-11-29', airport, { nowMs: NOW })).awarded).toBe(0);
    expect(unverified.docs.get('landing_bonuses/u_park-city_slc').status).toBe('pending');
  });
});
