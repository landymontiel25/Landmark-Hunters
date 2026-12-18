import { verifyIdToken } from './verifyAuth.js';
import { pointsAppCheckGate } from './appCheck.js';
import { isRateLimited } from './rateLimit.js';
import { adminDb } from './firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { withCors } from './cors.js';
import { userDayKey } from './streakClock.js';
import { ensureServerPlacePacks } from './placePacks.js';
import { streakActivityWrite } from './streakActivity.js';
import { ITINERARY_BONUSES_PER_DAY, holdReasonFor, itineraryDayRef, onboardingCity, soloLedgerRef } from './itineraryBonus.js';

// The first itinerary bonus (owner, 2026-12-16): +100 once per account for
// planning the first trip in onboarding ("Start Your Visit",
// src/screens/Onboarding.jsx startTrip), shown with the celebration
// (src/components/FirstItineraryCelebration.jsx). Decided here, never by the
// app: the account must be made from launch on (FIRST_ITINERARY_LAUNCH_MS),
// it must have the onboarding trip saved
// (users/{uid}.onboardingProgress.trip with at least one stop), and the
// ledger first_itinerary_bonuses/{uid} is created in the paying
// transaction, so a second or concurrent call pays nothing ('already').
// A guest's bonus is held (the ledger says held: true, nothing paid) and
// api/release-guest-payouts.js pays it once, after sign-up links the
// account, the same way as a guest's check-in points. So is an account
// that isn't real yet (attack 4, 2026-12-18: an email nobody verified, so
// any made-up address; verifyAuth.js realAccountFromLookup): held with
// holdReason 'unverified', paid by the same release once the email is
// verified (or a phone or Google/Apple sign-in is added).
//
// The itinerary bonus (itineraryBonus.js, item 19) pays +100 per city's
// first solo itinerary. So the onboarding trip is never paid twice (exactly
// 100, never 200), this one keeps the trip's city on its ledger (regionId)
// and creates that city's itinerary ledger too
// (itinerary_bonuses/{uid}_r_{regionId}, points 0, source
// 'first-itinerary'); if the itinerary bonus already paid that city, this
// one says 'already'. A paid one also counts toward the day's 3 itinerary
// bonuses and finishes the streak day (streakActivity.js). The city comes
// from the saved trip (its regionId, a stop's regionId) or, for the stop ids
// kept after onboarding ended, from which city's catalog has the stop.
// Security review (2026-12-18): it reads the day's count in its
// transaction and keeps the same cap (3 itinerary bonuses a day, paid or
// held; 'daily-limit' is not a last word, the app asks again later), and a
// trip whose city can't be found is refused ('no-city', a last word): it
// never pays without the city's ledger.

export const FIRST_ITINERARY_POINTS = 100;
// Only accounts made from launch on are doing their first itinerary in
// onboarding: an older account rerunning onboarding (or writing a trip into
// its progress by hand) gets nothing, and no ledger ('not-eligible').
export const FIRST_ITINERARY_LAUNCH_MS = Date.parse('2026-12-16T00:00:00-05:00');
// A trip's stops: a sane count and sane ids, checked cheaply.
const MAX_STOPS = 50;
const MAX_STOP_ID = 200;

// Answers that aren't a last word: the app keeps the trip and asks again.
const RETRY_REASONS = new Set(['no-trip', 'daily-limit', 'packs-unavailable']);

const ledgerRef = (db, uid) => db.collection('first_itinerary_bonuses').doc(uid);

// Pure: the trip has 1 to MAX_STOPS stops, each with a non-empty string id
// of sane length.
const validTrip = (trip) => {
  const stops = trip?.stops;
  if (!Array.isArray(stops) || stops.length < 1 || stops.length > MAX_STOPS) return false;
  return stops.every((s) => s && typeof s.id === 'string' && s.id.trim().length > 0 && s.id.length <= MAX_STOP_ID);
};

// Pure: the onboarding trip the app saved, in the progress while onboarding
// runs, or kept in firstItineraryTrip when onboarding ended before the
// server answered (src/lib/onboardingSave.js endOnboardingFlow).
export function hasOnboardingTrip(userData) {
  return validTrip(userData?.onboardingProgress?.trip) || validTrip(userData?.firstItineraryTrip);
}

// The onboarding trip's city (itineraryBonus.js, shared with its
// migration of ledgers from before this kept a city).
export { onboardingCity };

// Pure: an account made from launch on (its Auth creation time, ms).
export const eligibleAccount = (createdAtMs) => Number.isFinite(createdAtMs) && createdAtMs >= FIRST_ITINERARY_LAUNCH_MS;

// Pure: what this call does now.
export function firstItineraryDecision({ hasTrip, paid, guest, eligible = true }) {
  if (paid) return { awarded: 0, already: true, reason: 'already' };
  if (!eligible) return { awarded: 0, reason: 'not-eligible' };
  if (!hasTrip) return { awarded: 0, reason: 'no-trip' };
  if (guest) return { awarded: 0, held: true };
  return { awarded: FIRST_ITINERARY_POINTS };
}

const boardName = (user) => cleanUserName(user?.displayName || user?.username);

// The ALREADY_EXISTS a create() hits when another call made the ledger first.
const alreadyExists = (e) => e?.code === 6 || e?.code === 'already-exists' || /already exists/i.test(String(e?.message || ''));

// real: the account is real (verified email, phone or Google/Apple); a
// linked account that isn't is held like a guest ('unverified').
export async function awardFirstItineraryBonus(db, uid, { guest = false, real = true, dayId = null, createdAtMs = null } = {}) {
  const holdReason = holdReasonFor({ guest, real });
  const ledger = ledgerRef(db, uid);
  const userRef = db.collection('users').doc(uid);
  // The packs, to find a kept trip's city from its stop ids. If they didn't
  // load, a trip with no city found is asked about again later
  // ('packs-unavailable'), never refused for good.
  const packsOk = await ensureServerPlacePacks().then((ok) => ok !== false, () => false);
  try {
    return await db.runTransaction(async (t) => {
      const [paidSnap, userSnap] = await Promise.all([t.get(ledger), t.get(userRef)]);
      const user = userSnap.exists ? userSnap.data() : null;
      const city = onboardingCity(user);
      const cityRef = city ? soloLedgerRef(db, uid, city) : null;
      const dayRef = dayId ? itineraryDayRef(db, uid, dayId) : null;
      // All reads before any write.
      const [citySnap, daySnap] = await Promise.all([cityRef ? t.get(cityRef) : null, dayRef ? t.get(dayRef) : null]);
      const today = daySnap?.exists ? Number(daySnap.data()?.count) || 0 : 0;
      let decision = firstItineraryDecision({ hasTrip: hasOnboardingTrip(user), paid: paidSnap.exists, guest: !!holdReason, eligible: eligibleAccount(createdAtMs) });
      if (decision.awarded || decision.held) {
        // The itinerary bonus already paid (or holds) this city: never 200.
        if (citySnap?.exists) decision = { awarded: 0, already: true, reason: 'already' };
        // No city: never paid without the city's ledger. A last word only
        // when the whole catalog was there to look in.
        else if (!city) decision = { awarded: 0, reason: packsOk ? 'no-city' : 'packs-unavailable' };
        // The day's 3 itinerary bonuses (itineraryBonus.js) are used up.
        else if (today >= ITINERARY_BONUSES_PER_DAY) decision = { awarded: 0, reason: 'daily-limit' };
      }
      // Every last word (paid, held, already, not-eligible, no-city) drops
      // the trip kept after onboarding ended (firstItineraryTrip): nothing to
      // ask for again. 'no-trip', 'daily-limit' and 'packs-unavailable' aren't.
      if (!RETRY_REASONS.has(decision.reason) && user && 'firstItineraryTrip' in user) {
        t.set(userRef, { firstItineraryTrip: FieldValue.delete() }, { merge: true });
      }
      if (decision.already || decision.reason) return decision;
      if (decision.held) decision = { ...decision, holdReason };
      // The ledger first: if another call made it, nothing below is written.
      t.create(ledger, { userId: uid, points: FIRST_ITINERARY_POINTS, held: !!decision.held, ...(decision.held ? { holdReason } : {}), regionId: city, createdAt: FieldValue.serverTimestamp() });
      // The city's itinerary ledger: the itinerary bonus never pays it again.
      t.create(cityRef, { userId: uid, kind: 'solo', regionId: city, source: 'first-itinerary', dayId, points: 0, held: false, createdAt: FieldValue.serverTimestamp() });
      // One of the day's itinerary bonuses, paid or held ...
      if (dayRef) t.set(dayRef, { userId: uid, dayId, count: FieldValue.increment(1) }, { merge: true });
      if (decision.held) return decision;
      // ... and a paid one makes the streak day.
      if (dayRef) {
        const [actRef, actData] = streakActivityWrite(db, uid, dayId, 'itinerary');
        t.set(actRef, actData, { merge: true });
      }
      // Lifetime totals and levels (getUserStats adds bonusPoints) ...
      t.set(userRef, { bonusPoints: FieldValue.increment(decision.awarded) }, { merge: true });
      // ... and the weekly, monthly and yearly boards, on the caller's day.
      for (const [ref, data] of leaderboardPointWrites(db, uid, boardName(user), decision.awarded, dayId)) t.set(ref, data, { merge: true });
      return decision;
    });
  } catch (e) {
    if (alreadyExists(e)) return { awarded: 0, already: true, reason: 'already' };
    throw e;
  }
}

// Once the account is real (api/release-guest-payouts.js checks): a held
// bonus pays once.
// The flip to held: false is in the paying transaction, so a repeated or
// concurrent call pays nothing more.
export async function releaseHeldFirstItineraryBonus(db, uid, dayId = null) {
  const ledger = ledgerRef(db, uid);
  const userRef = db.collection('users').doc(uid);
  return db.runTransaction(async (t) => {
    const [snap, userSnap] = await Promise.all([t.get(ledger), t.get(userRef)]);
    if (!snap.exists || snap.data()?.held !== true) return { awarded: 0, released: false };
    const points = FIRST_ITINERARY_POINTS;
    t.update(ledger, { held: false, releasedAt: FieldValue.serverTimestamp() });
    t.set(userRef, { bonusPoints: FieldValue.increment(points) }, { merge: true });
    const user = userSnap.exists ? userSnap.data() : null;
    for (const [ref, data] of leaderboardPointWrites(db, uid, boardName(user), points, dayId)) t.set(ref, data, { merge: true });
    return { awarded: points, released: true };
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'first-itinerary-bonus'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  // A guest is not refused: its bonus is held until the account is real
  // (see above), as is an unverified email account's.
  if (isRateLimited(req, 'first-itinerary-bonus', { limit: 10, windowMs: 10 * 60 * 1000, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }
  try {
    const db = adminDb();
    const guest = account.isAnonymous === true;
    const real = account.realAccount === true;
    // The day for everyone, guests too: the day's cap counts a held one.
    const out = await awardFirstItineraryBonus(db, account.uid, { guest, real, dayId: await userDayKey(db, account.uid), createdAtMs: account.createdAtMs });
    if (out.reason === 'no-trip') {
      res.status(409).json({ ok: false, awarded: 0, reason: 'no-trip', error: 'Plan your first trip first.' });
      return;
    }
    // Not a last word: the app keeps the trip and asks again later.
    if (out.reason === 'daily-limit') {
      res.status(409).json({ ok: false, awarded: 0, reason: 'daily-limit', error: "You've earned itinerary points 3 times today. Plan more tomorrow for more points." });
      return;
    }
    if (out.reason === 'packs-unavailable') {
      res.status(503).json({ ok: false, awarded: 0, reason: 'packs-unavailable', error: 'Something went wrong on our side. Try again in a moment.' });
      return;
    }
    // A final answer (paid, held, already or not-eligible): the app can let
    // go of the saved trip.
    res.status(200).json({ ok: true, awarded: out.awarded, held: !!out.held, ...(out.held ? { holdReason: out.holdReason } : {}), already: !!out.already, ...(out.reason === 'not-eligible' || out.reason === 'no-city' ? { reason: out.reason } : {}) });
  } catch (e) {
    console.error('[first-itinerary-bonus] failed', e);
    res.status(500).json({ error: 'Could not check the first trip bonus.' });
  }
}

export default withCors(handler);
