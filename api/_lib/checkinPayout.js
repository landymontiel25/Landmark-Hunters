import { FieldValue } from 'firebase-admin/firestore';
import { pointsForPaidVisit, HOME_RADIUS_METERS, HOME_RADIUS_EXCLUSION_ENABLED } from '../../src/lib/checkinPoints.js';
import { haversineMeters } from '../../src/lib/haversine.js';
import { isRealCheckin } from '../../src/lib/realCheckin.js';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { LANDING_BONUS_POINTS, isMajorAirportPlace, landingBonusId } from '../../src/lib/landing.js';

// Check-in points are paid here, on the server, and only for a visit the
// server just verified (owner, 2026-11-23).
//
// Per place (owner, 2026-11-29): counted per account and per landmark, the
// 1st verified visit to a place pays 100, the 2nd 20, the 3rd 10, the 4th and
// later 0 (130 a place at most). Only one paid visit per place per day, so
// three check-ins in an hour can't take all 130. The ledger is
// checkin_place_payouts/{uid}_{landmarkId}: { paidVisits, lastPaidDay, ... }.
// The check-in itself always saves; streaks and missions don't look at this.
//
// Before, an account was paid once ever, for its first verified check-in
// (checkin_payouts/{uid}, or a check-in carrying points under the older
// client rule). That place counts as already paid once, so the next visit
// there pays 20; every other place starts at 100.

// Pure: what this verified check-in earns. paidVisits: paid visits to this
// place so far; lastPaidDay: the day of the last one; day: this visit's day.
export function checkinPayoutDecision({ checkin, verified, nearHome = false, paidVisits = 0, lastPaidDay = null, day = null }) {
  if (!verified) return { awarded: 0, reason: 'not-verified' };
  if (!checkin || !isRealCheckin(checkin)) return { awarded: 0, reason: 'not-a-visit' };
  if (nearHome) return { awarded: 0, reason: 'near-home' };
  const awarded = pointsForPaidVisit(paidVisits);
  if (!awarded) return { awarded: 0, reason: 'max-visits', paidVisits };
  if (day && lastPaidDay === day) return { awarded: 0, reason: 'already-today', paidVisits };
  return { awarded, visit: paidVisits + 1 };
}

// The account's saved home (the private doc, else a pre-split profile).
export async function homeOf(db, uid) {
  const read = async (get) => {
    try {
      const s = await get();
      const h = s?.exists ? s.data()?.homeCoords : null;
      return h && Number.isFinite(h.lat) && Number.isFinite(h.lng) ? h : null;
    } catch {
      return null;
    }
  };
  return (
    (await read(() => db.collection('users').doc(uid).collection('private').doc('main').get())) ||
    read(() => db.collection('users').doc(uid).get())
  );
}

export function isNearHome(home, place) {
  if (!HOME_RADIUS_EXCLUSION_ENABLED || !home || !Number.isFinite(place?.lat) || !Number.isFinite(place?.lng)) return false;
  return haversineMeters(home.lat, home.lng, place.lat, place.lng) <= HOME_RADIUS_METERS;
}

export const placePayoutId = (uid, landmarkId) => `${uid}_${landmarkId}`;

// Pure: the later of two "y-m-d" day keys (month 0-based, not zero-padded,
// so they can't be compared as strings: '2026-11-3' > '2026-11-12'). A key
// that doesn't parse loses to one that does. The ledger's lastPaidDay only
// ever moves forward: a guest's held visit released late (an older day)
// must not move it back, or the newer day could pay a second visit.
const dayOrder = (k) => {
  const m = typeof k === 'string' && /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
  return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : null;
};
export function laterDay(a, b) {
  const x = dayOrder(a);
  const y = dayOrder(b);
  if (x == null) return y == null ? b ?? a ?? null : b;
  if (y == null) return a;
  return y > x ? b : a;
}

// Pure: was this place paid under the old once-ever rule? legacyCheckinId:
// checkin_payouts/{uid}'s check-in; others: this account's other check-ins
// at this place ({ id, points }).
export function paidUnderOldRule({ legacyCheckinId, others }) {
  return others.some((c) => c.id === legacyCheckinId || Number(c.points) > 0);
}

// Landing bonus (owner, 2026-12-25): a server-confirmed landing at a
// major airport (api/landing-arrival.js) leaves one pending +10 in
// landing_bonuses/{uid}_{region}_{landmarkId}. It pays here, in the same
// transaction as the airport check-in's own points, on top of whatever
// the ladder pays (100, 20, 10 or 0 for a repeat visit), and the pending
// doc flips to claimed in that transaction, so a repeat check-in or a
// retried request never pays it twice. It never pays near home, on an
// unverified or rating-only check-in, or after it expires. A held
// check-in (guest, unverified email) pays it on release like the rest.
//
// Guest accounts (owner, 2026-12-03): a guest's verified check-in is held,
// not paid (`payoutHeld: true` and the day it was verified,
// `payoutHeldDay`, written by api/verify-checkin.js), and pays here once the
// account is linked (api/release-guest-payouts.js) with releaseHeld: true.
// The release clears `payoutHeld` in the same transaction that pays, so a
// held check-in is paid exactly once; without releaseHeld a held check-in
// pays nothing. Both fields are server-only (firestore.rules).

// place: the landmark as the server loaded it (its lat/lng).
export async function payVerifiedCheckin(db, uid, checkinId, dayId, place = null, { releaseHeld = false, nowMs = Date.now() } = {}) {
  const nearHome = isNearHome(await homeOf(db, uid), place);
  const checkinRef = db.collection('checkins').doc(checkinId);
  const first = await checkinRef.get();
  const landmarkId = first.exists ? first.data()?.landmarkId : null;
  if (!landmarkId) return { awarded: 0, reason: 'not-a-visit' };
  const ledgerRef = db.collection('checkin_place_payouts').doc(placePayoutId(uid, landmarkId));
  const legacyRef = db.collection('checkin_payouts').doc(uid);

  // Carried over from the old rule, read once, before the ledger exists:
  // this account's other check-ins at this place that the old rule paid.
  let carried = 0;
  if (!(await ledgerRef.get()).exists) {
    const [legacy, mine] = await Promise.all([
      legacyRef.get(),
      db.collection('checkins').where('userId', '==', uid).where('landmarkId', '==', landmarkId).select('points').get(),
    ]);
    const others = mine.docs.filter((d) => d.id !== checkinId).map((d) => ({ id: d.id, points: d.data().points }));
    carried = paidUnderOldRule({ legacyCheckinId: legacy.exists ? legacy.data()?.checkinId : null, others }) ? 1 : 0;
  }

  return db.runTransaction(async (t) => {
    const [c, l] = await Promise.all([t.get(checkinRef), t.get(ledgerRef)]);
    // The pending landing bonus for this place, if the server confirmed
    // a landing here. Read inside the transaction so claiming it is
    // atomic with paying it. Only an airport place can hold one; the
    // region comes from the check-in, never the caller.
    const checkinRegion = c.exists ? c.data()?.region : null;
    const landingRef =
      checkinRegion && (!place || isMajorAirportPlace(place))
        ? db.collection('landing_bonuses').doc(landingBonusId(uid, checkinRegion, landmarkId))
        : null;
    const landingSnap = landingRef ? await t.get(landingRef) : null;
    const landing = landingSnap?.exists ? landingSnap.data() : null;
    const checkin = c.exists ? c.data() : null;
    const ledger = l.exists ? l.data() : null;
    const held = checkin?.payoutHeld === true;
    if (releaseHeld && !held) return { awarded: 0, reason: 'not-held' };
    if (!releaseHeld && held) return { awarded: 0, reason: 'held' };
    // Released whatever it pays (0 near home, say): never looked at again.
    const release = releaseHeld ? { payoutHeld: false, payoutReleasedAt: FieldValue.serverTimestamp() } : null;
    // A check-in already paid (a retried request) never pays twice.
    if (checkin && Number(checkin.points) > 0) {
      if (release) t.update(checkinRef, release);
      return { awarded: 0, reason: 'already' };
    }
    const paidVisits = ledger ? Number(ledger.paidVisits) || 0 : carried;
    const decision = checkinPayoutDecision({
      checkin,
      verified: checkin?.presence?.verified === true,
      nearHome,
      paidVisits,
      lastPaidDay: ledger?.lastPaidDay || null,
      day: dayId,
    });
    // The +10 rides on a verified real visit that is not near home,
    // whatever the ladder pays. decision.reason says why the ladder
    // paid 0; only already-today and max-visits still earn the bonus.
    const landingBonus =
      landing?.status === 'pending' &&
      Number(landing.expiresAtMs) > nowMs &&
      checkin?.presence?.verified === true &&
      isRealCheckin(checkin) &&
      !nearHome &&
      (decision.awarded > 0 || decision.reason === 'already-today' || decision.reason === 'max-visits')
        ? LANDING_BONUS_POINTS
        : 0;
    const awarded = decision.awarded + landingBonus;
    if (!awarded) {
      if (release) t.update(checkinRef, release);
      return decision;
    }
    if (decision.awarded) {
      t.set(
        ledgerRef,
        {
          userId: uid,
          landmarkId,
          paidVisits: decision.visit,
          lastPaidDay: laterDay(ledger?.lastPaidDay || null, dayId),
          lastCheckinId: checkinId,
          points: FieldValue.increment(decision.awarded),
          ...(ledger ? {} : { carriedFromOldRule: carried, createdAt: FieldValue.serverTimestamp() }),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    if (landingBonus) {
      t.update(landingRef, {
        status: 'claimed',
        claimedCheckinId: checkinId,
        claimedAtMs: nowMs,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    t.update(checkinRef, { points: awarded, ...(landingBonus ? { landingBonus } : {}), ...(release || {}) });
    for (const [ref, data] of leaderboardPointWrites(db, uid, cleanUserName(checkin.userName), awarded, dayId)) t.set(ref, data, { merge: true });
    if (!landingBonus) return decision;
    return { ...decision, awarded, baseAwarded: decision.awarded, landingBonus };
  });
}

// A held check-in released without pay (its place no longer loads, so the
// near-home rule can't be checked): cleared once, in a transaction, so a
// release never pays it later either.
export async function releaseHeldUnpaid(db, checkinId, reason) {
  const checkinRef = db.collection('checkins').doc(checkinId);
  return db.runTransaction(async (t) => {
    const c = await t.get(checkinRef);
    if (!c.exists || c.data()?.payoutHeld !== true) return { awarded: 0, reason: 'not-held' };
    t.update(checkinRef, { payoutHeld: false, payoutReleasedAt: FieldValue.serverTimestamp(), payoutReleaseReason: reason });
    return { awarded: 0, reason };
  });
}
