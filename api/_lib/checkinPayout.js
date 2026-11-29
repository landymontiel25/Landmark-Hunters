import { FieldValue } from 'firebase-admin/firestore';
import { pointsForPaidVisit, HOME_RADIUS_METERS, HOME_RADIUS_EXCLUSION_ENABLED } from '../../src/lib/checkinPoints.js';
import { haversineMeters } from '../../src/lib/haversine.js';
import { isRealCheckin } from '../../src/lib/realCheckin.js';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';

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

// Pure: was this place paid under the old once-ever rule? legacyCheckinId:
// checkin_payouts/{uid}'s check-in; others: this account's other check-ins
// at this place ({ id, points }).
export function paidUnderOldRule({ legacyCheckinId, others }) {
  return others.some((c) => c.id === legacyCheckinId || Number(c.points) > 0);
}

// place: the landmark as the server loaded it (its lat/lng).
export async function payVerifiedCheckin(db, uid, checkinId, dayId, place = null) {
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
    const checkin = c.exists ? c.data() : null;
    const ledger = l.exists ? l.data() : null;
    // A check-in already paid (a retried request) never pays twice.
    if (checkin && Number(checkin.points) > 0) return { awarded: 0, reason: 'already' };
    const paidVisits = ledger ? Number(ledger.paidVisits) || 0 : carried;
    const decision = checkinPayoutDecision({
      checkin,
      verified: checkin?.presence?.verified === true,
      nearHome,
      paidVisits,
      lastPaidDay: ledger?.lastPaidDay || null,
      day: dayId,
    });
    if (!decision.awarded) return decision;
    t.set(
      ledgerRef,
      {
        userId: uid,
        landmarkId,
        paidVisits: decision.visit,
        lastPaidDay: dayId,
        lastCheckinId: checkinId,
        points: FieldValue.increment(decision.awarded),
        ...(ledger ? {} : { carriedFromOldRule: carried, createdAt: FieldValue.serverTimestamp() }),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    t.update(checkinRef, { points: decision.awarded });
    for (const [ref, data] of leaderboardPointWrites(db, uid, cleanUserName(checkin.userName), decision.awarded, dayId)) t.set(ref, data, { merge: true });
    return decision;
  });
}
