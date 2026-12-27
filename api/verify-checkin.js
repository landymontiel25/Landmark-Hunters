import { verifyIdToken, holdReasonFor } from './_lib/verifyAuth.js';
import { pointsAppCheckGate } from './_lib/appCheck.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { loadPlace } from './_lib/loadPlace.js';
import { checkPresence, validFix, placeTypeFor } from '../src/lib/presence.js';
import { withCors } from './_lib/cors.js';
import { toMs } from './_lib/time.js';
import { userDayKey } from './_lib/streakClock.js';
import { payVerifiedCheckin } from './_lib/checkinPayout.js';
import { stampVerifiedVisit } from './_lib/verifiedVisit.js';
import { extendLandingForHeld } from './_lib/landingBonus.js';
import { isAdmin } from '../src/lib/admins.js';
import { CHECKIN_RADIUS_ON } from '../src/lib/maprConstants.js';

// Verified presence (docs/discovery-network-plan.md, Phase 0). Right after a
// check-in is saved, the app sends a fresh GPS fix here. The server loads the
// place itself, runs checkPresence (src/lib/presence.js), and writes the
// result to the check-in's `presence` field with the Admin SDK. The rules
// stop any client from writing `presence`, so "Verified visit" means this
// endpoint said so. The raw fix goes to checkins/{id}/proof/main and the last
// verified fix to presence_state/{uid} (impossible-travel check); both are
// server-only.
//
// It is also the only place check-in points are paid (checkinPayout.js):
// a verified visit, at a place the server itself loaded from the catalog
// (an unknown place id can't be verified: 'no-place'), pays the account's
// one-time check-in points. An unverified check-in pays nothing, anywhere.
//
// A guest (anonymous account, iPhone app before sign-up; owner, 2026-12-03)
// is verified the same way, but its points are held: the check-in gets
// `payoutHeld: true` and the day it was verified, and pays only once the
// account is linked (api/release-guest-payouts.js), so a guest is never on
// a leaderboard.
//
// An account that isn't real yet (attack 4, 2026-12-18: an email nobody
// verified, so any made-up address; verifyAuth.js realAccountFromLookup)
// is held the same way: the check-in and its verified visit are saved, only
// the points wait (holdReason 'unverified'), and the same release pays them
// once the email is verified. Verified email, phone, Google and Apple
// accounts are paid as before.

export const VERIFY_RATE_LIMIT = { limit: 30, windowMs: 60 * 60 * 1000 };


async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // App Check on every endpoint that pays points (item 5; APP_CHECK_POINTS_MODE).
  if (!(await pointsAppCheckGate(req, res, 'verify-checkin'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  if (isRateLimited(req, 'verify-checkin', { ...VERIFY_RATE_LIMIT, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests -- wait a bit and try again.' });
    return;
  }
  const { checkinId, fix } = req.body || {};
  // The admin panel's switches (admin_settings/{uid}): with Admin Mode on
  // and "Check-in radius off" on, the admin's own check-ins verify without
  // being there. Admin Mode off (or never set): held to the radius like
  // everyone. Signed-in, verified admin email only; nobody else, ever.
  // The radius is off for everyone (maprConstants CHECKIN_RADIUS_ON): every
  // check-in verifies wherever it was made.
  const radiusOff = !CHECKIN_RADIUS_ON;
  let anywhere = radiusOff;
  if (!anywhere && account.emailVerified && isAdmin(account.email)) {
    const settings = await adminDb().collection('admin_settings').doc(account.uid).get().catch(() => null);
    const s = settings?.exists ? settings.data() : null;
    anywhere = s?.adminMode === true && s?.checkinAnywhere !== false;
  }
  if (typeof checkinId !== 'string' || !/^[\w.-]{1,300}$/.test(checkinId) || (!anywhere && !validFix(fix))) {
    res.status(400).json({ error: 'checkinId and a GPS fix are required.' });
    return;
  }

  try {
    const db = adminDb();
    const checkinRef = db.collection('checkins').doc(checkinId);
    const snap = await checkinRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'No such check-in.' });
      return;
    }
    const checkin = snap.data();
    if (checkin.userId !== account.uid) {
      res.status(403).json({ error: "That's not your check-in." });
      return;
    }
    if (checkin.ratingOnly || checkin.visited === false) {
      res.status(400).json({ error: 'A rating is not a visit.' });
      return;
    }
    // Once verified, it stays verified; a retry can't change it.
    if (checkin.presence?.verified === true) {
      res.status(200).json({ ok: true, verified: true, reason: null, already: true, awarded: 0 });
      return;
    }

    const place = await loadPlace(db, checkin.region, checkin.landmarkId);
    const stateRef = db.collection('presence_state').doc(account.uid);
    const stateSnap = await stateRef.get();
    const last = stateSnap.exists ? stateSnap.data() : null;
    const nowMs = Date.now();
    const real = validFix(fix);
    const result = anywhere
      ? { verified: !!place, reason: place ? null : 'no-place', placeType: place ? placeTypeFor(place) : null, distanceMeters: null, ...(radiusOff ? { radiusOff: true } : { adminAnywhere: true }) }
      : checkPresence({
      place,
      fix,
      nowMs,
      checkinAtMs: toMs(checkin.createdAt),
      last: last ? { lat: last.lat, lng: last.lng, atMs: last.atMs } : null,
    });

    // No distance or GPS accuracy on the check-in (Phase 2): anyone who may
    // read it would see them. They stay in the server-only proof below.
    const presence = result.verified
      ? { verified: true, placeType: result.placeType, verifiedAt: FieldValue.serverTimestamp(), version: 2, ...(result.adminAnywhere ? { adminAnywhere: true } : {}), ...(result.radiusOff ? { radiusOff: true } : {}) }
      : { verified: false, reason: result.reason, placeType: result.placeType, checkedAt: FieldValue.serverTimestamp(), version: 2 };

    // A guest's verified visit is held for sign-up, an unverified account's
    // for its email (see the top). Its day is the one it would have paid on,
    // so the release applies the same rules.
    const holdReason = holdReasonFor({ guest: account.isAnonymous === true, real: account.realAccount === true });
    const held = result.verified && !!holdReason;
    const heldDay = held ? await userDayKey(db, account.uid) : null;

    const batch = db.batch();
    batch.update(checkinRef, { presence, ...(held ? { payoutHeld: true, payoutHeldDay: heldDay } : {}) });
    batch.set(checkinRef.collection('proof').doc('main'), {
      uid: account.uid,
      lat: real ? fix.lat : null,
      lng: real ? fix.lng : null,
      accuracy: real ? fix.accuracy : null,
      fixAtMs: real ? fix.timestamp : null,
      mocked: real ? fix.mocked ?? null : null,
      ...(result.adminAnywhere ? { adminAnywhere: true } : {}),
      distanceMeters: result.distanceMeters,
      verified: result.verified,
      reason: result.reason,
      checkedAt: FieldValue.serverTimestamp(),
    });
    if (result.verified && real) {
      batch.set(stateRef, { lat: fix.lat, lng: fix.lng, atMs: fix.timestamp, checkinId, updatedAt: FieldValue.serverTimestamp() });
    }
    await batch.commit();

    // Paid only now, after the verified presence is saved. The board day is
    // the caller's own day, checked; anything else falls back to today.
    let awarded = 0;
    let landingBonus = 0;
    if (result.verified && held) {
      // The landing +10 waits with the held points (landingBonus.js).
      await extendLandingForHeld(db, account.uid, checkin.region, checkin.landmarkId).catch((e) =>
        console.error('verify-checkin landing hold failed', e?.message || e)
      );
    }
    if (result.verified && !held) {
      // The boards' day is the server's (the user's pinned streak zone).
      const day = await userDayKey(db, account.uid);
      const paid = await payVerifiedCheckin(db, account.uid, checkinId, day, place).catch((e) => {
        console.error('verify-checkin payout failed', e);
        return { awarded: 0 };
      });
      awarded = paid.awarded || 0;
      landingBonus = paid.landingBonus || 0;
    }
    // A review written before this visit was verified gets its "Verified
    // visit" now (api/_lib/verifiedVisit.js). Never costs the check-in.
    if (result.verified) {
      await stampVerifiedVisit(db, account.uid, checkin.landmarkId).catch((e) => console.error('verify-checkin review stamp failed', e?.message || e));
    }

    res.status(200).json({ ok: true, verified: result.verified, reason: result.reason, awarded, ...(landingBonus ? { landingBonus } : {}), ...(held ? { held: true, holdReason } : {}) });
  } catch (err) {
    console.error('verify-checkin failed', err);
    res.status(500).json({ error: 'Could not verify this check-in.' });
  }
}

export default withCors(handler);
