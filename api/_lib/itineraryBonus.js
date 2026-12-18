import { verifyIdToken } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb, adminAuth } from './firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { withCors } from './cors.js';
import { userDayKey } from './streakClock.js';
import { ensureServerPlacePacks } from './placePacks.js';
import { streakActivityWrite } from './streakActivity.js';
import { toMs } from './time.js';
import { REGIONS, canonicalLandmarkId, getLandmark, getRegion } from '../../src/data/regions.js';

// The itinerary bonus (owner, item 19): +100 for making an itinerary, and
// the day it's paid counts toward the solo streak (streakActivity.js). Judged
// here, never by the app (solo itineraries live only on the phone, so the
// server can't see them; it pays on what it can check). The anti-farming
// rule, exactly (security review, 2026-12-18):
//
//   1. Solo: at most once per account and city, for life. Ledger
//      itinerary_bonuses/{uid}_r_{regionId}, created (t.create) in the
//      paying transaction, so deleting a city's itinerary and making it
//      again never pays again. A city folded into another (REGION_ALIASES)
//      is the same city.
//   2. Group: at most once per owner and city, for life, ledger
//      itinerary_bonuses/{ownerUid}_gr_{regionId} (apart from the solo
//      one: a real solo trip and a real group trip in a city are 200 at
//      most). Paid to the trip's owner only, and only when the trip doc
//      (read here, never the request) has a second member who joined
//      (memberUids holds 2 or more; firestore.rules let only an invited
//      person add themselves, never the owner add anyone), that member is a
//      real account too (not a guest; a verified email, phone or Google/
//      Apple, the same Auth lookup as 5 below), so a throwaway alt doesn't
//      unlock it, and the trip was created
//      under 24 h ago (createdAt, which the rules pin to the server time on
//      create). Any member may ask (the app asks when someone accepts and
//      when stops are added); the owner is the one paid.
//   3. Either needs at least 2 different stops that are real places in
//      that city's catalog: the bundled landmarks and the place packs
//      (public/places, loaded on the server). Custom places and made-up ids
//      don't count. If the packs fail to load, only bundled ids count.
//   4. At most 3 itinerary bonuses per account per day (the user's server
//      day, streakClock.js userDayKey), counted in
//      itinerary_bonus_days/{uid}_{dayId} in the same transaction, paid or
//      held. The first itinerary bonus counts toward it too.
//   5. Only a real account is paid: a verified email, a phone, or a
//      Google/Apple sign-in (verifyAuth.js realAccountFromLookup). A guest
//      or an unverified account is held (ledger held: true, no points, no
//      streak day). api/release-guest-payouts.js pays a held one once the
//      account is real, onto the day it was earned (the ledger's dayId, for
//      the boards; the day's cap was counted when it was held). A held one
//      older than 7 days is expired instead (never paid; its city or trip
//      stays used).
//   6. The first itinerary planned in onboarding is paid by
//      firstItineraryBonus.js (+100 once), which also creates the city's
//      _r_ ledger (points 0), so that city never pays a second 100 here.
//      Exactly 100 for that itinerary, never 200. A first itinerary ledger
//      from before it kept a city (no regionId) gets one: the onboarding
//      trip's city if the user doc still says, else the city of the first
//      solo claim after (that claim pays nothing, once).

export const ITINERARY_POINTS = 100;
export const ITINERARY_BONUSES_PER_DAY = 3;
export const MIN_ITINERARY_STOPS = 2;
export const GROUP_BONUS_WINDOW_MS = 24 * 60 * 60 * 1000;
export const HELD_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;
export const ITINERARY_BONUSES = 'itinerary_bonuses';
export const ITINERARY_BONUS_DAYS = 'itinerary_bonus_days';
// Held ledgers released per call; more wait for the next one (`more`).
export const RELEASE_PAGE = 20;
// Request sanity: how many stop ids are looked at, and their length.
const MAX_STOP_IDS = 100;
const MAX_STOP_ID = 200;
// Stop ids kept on the ledger (a record, not used to decide anything).
const LEDGER_STOPS = 20;

export const soloLedgerId = (uid, regionId) => `${uid}_r_${regionId}`;
export const groupLedgerId = (uid, regionId) => `${uid}_gr_${regionId}`;
export const soloLedgerRef = (db, uid, regionId) => db.collection(ITINERARY_BONUSES).doc(soloLedgerId(uid, regionId));
export const itineraryDayRef = (db, uid, dayId) => db.collection(ITINERARY_BONUS_DAYS).doc(`${uid}_${dayId}`);

// The city's own id (an alias like coral-gables is miami), or null.
export const canonicalCity = (regionId) => (typeof regionId === 'string' && /^[a-z0-9-]{1,60}$/.test(regionId) ? getRegion(regionId)?.id || null : null);

// Pure (once the packs are in): the distinct stop ids that are real places
// in that city's catalog, old ids mapped to today's.
export function catalogStops(regionId, stopIds) {
  const out = new Set();
  for (const raw of Array.isArray(stopIds) ? stopIds.slice(0, MAX_STOP_IDS) : []) {
    if (typeof raw !== 'string' || !raw || raw.length > MAX_STOP_ID) continue;
    const id = canonicalLandmarkId(raw, regionId);
    if (getLandmark(regionId, id)) out.add(id);
  }
  return [...out];
}

// A saved onboarding trip (firstItineraryBonus.js keeps the same shape).
const tripStops = (trip) => (Array.isArray(trip?.stops) && trip.stops.length >= 1 && trip.stops.length <= 50 && trip.stops.every((s) => s && typeof s.id === 'string' && s.id.trim() && s.id.length <= MAX_STOP_ID) ? trip.stops : null);

// Pure (once the packs are in): the onboarding trip's city, or null. The
// trip saved while onboarding runs, else the stop ids kept after it ended
// (firstItineraryTrip): its regionId, a stop's regionId, or the city whose
// catalog has a stop.
export function onboardingCity(userData) {
  const progress = userData?.onboardingProgress?.trip;
  const trip = tripStops(progress) ? progress : userData?.firstItineraryTrip;
  const stops = tripStops(trip);
  if (!stops) return null;
  const named = canonicalCity(trip.regionId) || stops.map((s) => canonicalCity(s.regionId)).find(Boolean);
  if (named) return named;
  for (const s of stops) {
    const r = REGIONS.find((reg) => getLandmark(reg.id, s.id));
    if (r) return r.id;
  }
  return null;
}

// Why a bonus is held: 'guest' (no sign-in linked) or 'unverified' (linked,
// but no verified email, phone or Google/Apple). null: paid.
export const holdReasonFor = ({ guest, real }) => (guest ? 'guest' : real ? null : 'unverified');

// Pure: what this call does now. paid: the ledger exists (or the first
// itinerary bonus already paid this city); today: bonuses so far today.
export function itineraryDecision({ paid, stops, today, hold = null }) {
  if (paid) return { awarded: 0, already: true, reason: 'already' };
  if (stops < MIN_ITINERARY_STOPS) return { awarded: 0, reason: 'too-few-stops' };
  if (today >= ITINERARY_BONUSES_PER_DAY) return { awarded: 0, reason: 'daily-limit' };
  if (hold) return { awarded: 0, held: true, holdReason: hold };
  return { awarded: ITINERARY_POINTS };
}

// Pure: a group trip that can pay its owner `uid` now, or why not.
export function groupTripProblem(trip, uid, nowMs) {
  if (!trip) return 'no-trip';
  if (trip.ownerUid !== uid) return 'not-owner';
  const created = toMs(trip.createdAt);
  if (!Number.isFinite(created) || nowMs - created > GROUP_BONUS_WINDOW_MS || created - nowMs > 5 * 60 * 1000) return 'too-old';
  if (!canonicalCity(trip.regionId)) return 'bad-region';
  return null;
}
// Pure: someone besides the owner has joined, and is a real account
// (realMembers: the uids the Auth lookup says are real; see groupPayee).
export const groupHasSecondMember = (trip, realMembers = new Set()) =>
  (Array.isArray(trip?.memberUids) ? trip.memberUids : []).some((u) => typeof u === 'string' && u && u !== trip.ownerUid && realMembers.has(u));

const alreadyExists = (e) => e?.code === 6 || e?.code === 'already-exists' || /already exists/i.test(String(e?.message || ''));

// One request, start to end, in a transaction: the ledger create, the day's
// count, the points, the boards and the streak day's record, or nothing.
// uid: the account paid (a group trip's owner). guest/real: that account.
export async function awardItineraryBonus(db, uid, { kind, regionId = null, stopIds = [], groupTripId = null, guest = false, real = true, realMembers = new Set(), dayId, nowMs = Date.now() }) {
  const solo = kind === 'solo';
  const city = solo ? canonicalCity(regionId) : null;
  if (solo && !city) return { awarded: 0, reason: 'bad-region' };
  const hold = holdReasonFor({ guest, real });
  const dayRef = itineraryDayRef(db, uid, dayId);
  const userRef = db.collection('users').doc(uid);
  const firstRef = db.collection('first_itinerary_bonuses').doc(uid);
  const tripRef = solo ? null : db.collection('group_trips').doc(groupTripId);
  try {
    return await db.runTransaction(async (t) => {
      // All reads first.
      const [daySnap, userSnap, firstSnap, tripSnap] = await Promise.all([t.get(dayRef), t.get(userRef), solo ? t.get(firstRef) : null, solo ? null : t.get(tripRef)]);
      const today = daySnap.exists ? Number(daySnap.data()?.count) || 0 : 0;
      const user = userSnap.exists ? userSnap.data() : null;
      let region = city;
      let stops;
      let trip = null;
      if (solo) {
        stops = catalogStops(city, stopIds);
      } else {
        trip = tripSnap.exists ? tripSnap.data() : null;
        const problem = groupTripProblem(trip, uid, nowMs);
        if (problem) return { awarded: 0, reason: problem };
        region = canonicalCity(trip.regionId);
        stops = catalogStops(region, trip.landmarkIds);
      }
      const ledger = db.collection(ITINERARY_BONUSES).doc(solo ? soloLedgerId(uid, region) : groupLedgerId(uid, region));
      const paidSnap = await t.get(ledger);
      // A first itinerary ledger from before it kept a city (see 6 above).
      const first = firstSnap?.exists ? firstSnap.data() : null;
      const legacy = solo && first && !first.regionId;
      const legacyCity = legacy ? onboardingCity(user) || city : null;
      const legacyRef = legacy && legacyCity !== city ? soloLedgerRef(db, uid, legacyCity) : null;
      const legacySnap = legacyRef ? await t.get(legacyRef) : null;

      if (legacy) {
        t.update(firstRef, { regionId: legacyCity, regionBackfilled: true });
        const cover = { userId: uid, kind: 'solo', regionId: legacyCity, source: 'first-itinerary', dayId, points: 0, held: false, createdAt: FieldValue.serverTimestamp() };
        if (legacyCity === city) {
          if (!paidSnap.exists) t.create(ledger, cover);
          return { awarded: 0, already: true, reason: 'already' };
        }
        if (!legacySnap.exists) t.create(legacyRef, cover);
      }
      const firstPaidHere = solo && first?.regionId === city;
      if (paidSnap.exists || firstPaidHere) return { awarded: 0, already: true, reason: 'already' };
      // The trip as it is now (re-read here), with a member besides the owner
      // whom the Auth lookup found real.
      if (!solo && !groupHasSecondMember(trip, realMembers)) return { awarded: 0, reason: 'no-member' };
      const decision = itineraryDecision({ paid: false, stops: stops.length, today, hold });
      if (!decision.awarded && !decision.held) return decision;
      // The ledger first: if another call made it, nothing below is written.
      t.create(ledger, {
        userId: uid,
        kind: solo ? 'solo' : 'group',
        regionId: region,
        ...(solo ? {} : { tripId: groupTripId }),
        stopIds: stops.slice(0, LEDGER_STOPS),
        dayId,
        points: ITINERARY_POINTS,
        held: !!decision.held,
        ...(decision.held ? { holdReason: decision.holdReason } : {}),
        createdAt: FieldValue.serverTimestamp(),
      });
      t.set(dayRef, { userId: uid, dayId, count: FieldValue.increment(1) }, { merge: true });
      if (decision.held) return decision;
      // Lifetime totals and levels (getUserStats adds bonusPoints) ...
      t.set(userRef, { bonusPoints: FieldValue.increment(decision.awarded) }, { merge: true });
      // ... the weekly, monthly and yearly boards, on the caller's day ...
      for (const [ref, data] of leaderboardPointWrites(db, uid, cleanUserName(user?.displayName || user?.username), decision.awarded, dayId)) t.set(ref, data, { merge: true });
      // ... and the day counts toward the solo streak.
      const [actRef, actData] = streakActivityWrite(db, uid, dayId, 'itinerary');
      t.set(actRef, actData, { merge: true });
      return decision;
    });
  } catch (e) {
    if (alreadyExists(e)) return { awarded: 0, already: true, reason: 'already' };
    throw e;
  }
}

// Once the account is real (api/release-guest-payouts.js checks): each held
// itinerary bonus pays once, onto the day it was earned (its ledger's
// dayId; `dayId` only when it has none), or, held over 7 days, expires
// unpaid. The flip to held: false is in the paying transaction, so a
// repeated or concurrent call pays nothing more. The day's cap was counted
// when it was held, so a release never counts again. `more`: a full page,
// so there may be more held.
export async function releaseHeldItineraryBonuses(db, uid, dayId = null, nowMs = Date.now()) {
  const snap = await db.collection(ITINERARY_BONUSES).where('userId', '==', uid).where('held', '==', true).limit(RELEASE_PAGE).get();
  const userRef = db.collection('users').doc(uid);
  let awarded = 0;
  let released = 0;
  let expired = 0;
  for (const d of snap.docs) {
    const out = await db.runTransaction(async (t) => {
      const [fresh, userSnap] = await Promise.all([t.get(d.ref), t.get(userRef)]);
      const data = fresh.exists ? fresh.data() : null;
      if (data?.held !== true) return null;
      const made = toMs(data.createdAt);
      if (!Number.isFinite(made) || nowMs - made > HELD_EXPIRE_MS) {
        t.update(d.ref, { held: false, expired: true, expiredAt: FieldValue.serverTimestamp() });
        return 'expired';
      }
      const points = ITINERARY_POINTS;
      t.update(d.ref, { held: false, releasedAt: FieldValue.serverTimestamp() });
      t.set(userRef, { bonusPoints: FieldValue.increment(points) }, { merge: true });
      const user = userSnap.exists ? userSnap.data() : null;
      const day = typeof data.dayId === 'string' && data.dayId ? data.dayId : dayId;
      for (const [ref, w] of leaderboardPointWrites(db, uid, cleanUserName(user?.displayName || user?.username), points, day)) t.set(ref, w, { merge: true });
      return 'paid';
    });
    if (out === 'paid') {
      released += 1;
      awarded += ITINERARY_POINTS;
    } else if (out === 'expired') expired += 1;
  }
  return { awarded, released, expired, more: snap.docs.length >= RELEASE_PAGE };
}

// Pure: the request, checked. { kind, regionId, stopIds, groupTripId } or
// null for a malformed one.
export function parseItineraryRequest(body) {
  const { kind, regionId, stopIds, groupTripId } = body || {};
  if (kind !== 'solo' && kind !== 'group') return null;
  if (stopIds != null && (!Array.isArray(stopIds) || stopIds.length > MAX_STOP_IDS)) return null;
  const ids = (stopIds || []).filter((s) => typeof s === 'string' && s.length > 0 && s.length <= MAX_STOP_ID);
  if (kind === 'solo') return typeof regionId === 'string' && regionId.length <= 60 ? { kind, regionId, stopIds: ids } : null;
  return typeof groupTripId === 'string' && /^[A-Za-z0-9]{1,128}$/.test(groupTripId) ? { kind, regionId: null, stopIds: [], groupTripId } : null;
}

// The account a group trip pays: its owner. The caller must be on the trip.
// { payee, guest, real, realMembers } or { reason } (no-trip, not-member,
// try-later). realMembers: the members besides the owner whose Auth
// records are real accounts (verifyAuth.js realAccountFromLookup), from one
// lookup; awardItineraryBonus checks them against the trip it re-reads.
export async function groupPayee(db, account, groupTripId, lookup = adminAuth) {
  const snap = await db.collection('group_trips').doc(groupTripId).get();
  const trip = snap.exists ? snap.data() : null;
  if (!trip) return { reason: 'no-trip' };
  const memberUids = (Array.isArray(trip.memberUids) ? trip.memberUids : []).filter((u) => typeof u === 'string' && u);
  if (!memberUids.includes(account.uid)) return { reason: 'not-member' };
  const owner = trip.ownerUid;
  if (typeof owner !== 'string' || !owner) return { reason: 'no-trip' };
  const others = [...new Set(memberUids.filter((u) => u !== owner))];
  // Nobody else on it: nothing to look up.
  if (!others.length && owner === account.uid) return { payee: owner, guest: account.isAnonymous === true, real: account.realAccount === true, realMembers: new Set() };
  try {
    const ids = [...new Set([...others, ...(owner === account.uid ? [] : [owner])])];
    const recs = new Map(((await (await lookup()).getUsers(ids.map((uid) => ({ uid })))).users || []).map((r) => [r.uid, r]));
    const realMembers = new Set(others.filter((u) => recs.get(u)?.isAnonymous === false && recs.get(u)?.realAccount === true));
    if (owner === account.uid) return { payee: owner, guest: account.isAnonymous === true, real: account.realAccount === true, realMembers };
    // A member asked (they just joined): the owner's own account record.
    const rec = recs.get(owner);
    if (!rec) return { reason: 'no-trip' };
    return { payee: owner, guest: rec.isAnonymous !== false, real: rec.realAccount === true, realMembers };
  } catch (e) {
    console.error('[itinerary-bonus] account lookup failed', e);
    return { reason: 'try-later' };
  }
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'itinerary-bonus'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  // A guest is not refused: its bonus is held until the account is real.
  if (isRateLimited(req, 'itinerary-bonus', { limit: 20, windowMs: 10 * 60 * 1000, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }
  const ask = parseItineraryRequest(req.body);
  if (!ask) {
    res.status(400).json({ error: 'kind and regionId (solo) or groupTripId (group) are required.' });
    return;
  }
  try {
    const db = adminDb();
    // The place packs, so a pack place counts as a real stop. If they fail
    // to load, only the bundled catalog counts (a refusal, never a payout).
    await ensureServerPlacePacks().catch(() => {});
    let payee = account.uid;
    let who = { guest: account.isAnonymous === true, real: account.realAccount === true };
    if (ask.kind === 'group') {
      const g = await groupPayee(db, account, ask.groupTripId);
      if (g.reason) {
        res.status(200).json({ ok: true, awarded: 0, held: false, already: false, reason: g.reason });
        return;
      }
      payee = g.payee;
      who = { guest: g.guest, real: g.real, realMembers: g.realMembers };
    }
    // The day (the cap, the boards, the streak) is the server's, never the phone's.
    const dayId = await userDayKey(db, payee);
    const out = await awardItineraryBonus(db, payee, { ...ask, ...who, dayId });
    // A member who asked for the owner sees nothing of the owner's points.
    if (payee !== account.uid) {
      res.status(200).json({ ok: true, awarded: 0, held: false, already: !!out.already, reason: out.reason || null, forOwner: true });
      return;
    }
    res.status(200).json({ ok: true, awarded: out.awarded, held: !!out.held, already: !!out.already, reason: out.reason || null, ...(out.held ? { holdReason: out.holdReason } : {}) });
  } catch (e) {
    console.error('[itinerary-bonus] failed', e);
    res.status(500).json({ error: 'Could not check the itinerary bonus.' });
  }
}

export default withCors(handler);
