import { FieldValue } from 'firebase-admin/firestore';
import {
  LANDING_BONUS_POINTS,
  LANDING_CLAIM_WINDOW_MS,
  LANDING_COOLDOWN_MS,
  evaluateLandingEvidence,
  landingBonusId,
  landingMessage,
} from '../../src/lib/landing.js';
import { HOME_RADIUS_METERS, HOME_RADIUS_EXCLUSION_ENABLED } from '../../src/lib/checkinPoints.js';
import { homeOf } from './checkinPayout.js';
import { sendPushToUser } from './push.js';
import { notificationOn } from './notificationPrefs.js';

// The landing bonus ledger (owner, 2026-12-25): landing_bonuses/
// {uid}_{region}_{landmarkId}, one doc per account and airport, server
// only (firestore.rules). POST /api/landing-arrival asks recordLanding
// to judge a claimed landing; a pass writes one pending bonus that
// expires in LANDING_CLAIM_WINDOW_MS and sends the notification (inbox
// row plus push, under the airportLanding switch). The +10 itself is
// paid inside payVerifiedCheckin (checkinPayout.js) in the same
// transaction as the airport check-in's own points, which flips this
// doc to claimed, so a repeat check-in, a retried request and a second
// device all pay it exactly once. lastLandingAtMs enforces the
// per-airport cooldown even after the bonus is claimed or expires, so
// leaving and re-entering the radius cannot farm it.
//
// What the server judges itself: the airport is a real catalog (or
// fallback) major airport, the current fix is fresh and inside its
// radius, the prior fix is far or fast enough to be a flight and no
// faster than a plane, and the airport is not within the saved-home
// radius. The prior fix comes from the phone (its stored last fix from
// before the trip); no location history is kept here, only the
// distances the decision used.

export const landingBonusRef = (db, uid, region, landmarkId) => db.collection('landing_bonuses').doc(landingBonusId(uid, region, landmarkId));

// A guest or unverified account's check-in points are held until the
// account is real (api/verify-checkin.js); its landing bonus waits with
// them instead of expiring in 12 hours.
export const LANDING_HELD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export async function recordLanding(db, uid, { place, region, regionInfo = null, fix, priorFix, nowMs = Date.now(), push = sendPushToUser } = {}) {
  const home = HOME_RADIUS_EXCLUSION_ENABLED ? await homeOf(db, uid) : null;
  const verdict = evaluateLandingEvidence({
    place,
    fix,
    priorFix,
    nowMs,
    home,
    homeRadiusMeters: HOME_RADIUS_EXCLUSION_ENABLED ? HOME_RADIUS_METERS : 0,
  });
  if (!verdict.ok) return { landing: false, reason: verdict.reason };

  const ref = landingBonusRef(db, uid, region, place.id);
  const outcome = await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const prev = snap.exists ? snap.data() : null;
    if (prev?.status === 'pending' && Number(prev.expiresAtMs) > nowMs) {
      return { landing: true, already: true, created: false, expiresAtMs: prev.expiresAtMs };
    }
    if (prev && nowMs - (Number(prev.lastLandingAtMs) || 0) < LANDING_COOLDOWN_MS) {
      return { landing: false, reason: 'cooldown', created: false };
    }
    const expiresAtMs = nowMs + LANDING_CLAIM_WINDOW_MS;
    t.set(ref, {
      userId: uid,
      region,
      landmarkId: place.id,
      status: 'pending',
      bonusPoints: LANDING_BONUS_POINTS,
      evidence: verdict.evidence,
      priorDistanceMeters: verdict.priorDistanceMeters,
      distanceMeters: verdict.distanceMeters,
      detectedAtMs: nowMs,
      lastLandingAtMs: nowMs,
      expiresAtMs,
      claimedCheckinId: null,
      claimedAtMs: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { landing: true, already: false, created: true, expiresAtMs };
  });

  if (!outcome.created) return { ...outcome, bonusPoints: LANDING_BONUS_POINTS };

  // The notification: one inbox row and one push, only on the landing
  // that created the pending bonus, and only under its switch. The
  // in-app card shows either way (the phone asked the server first).
  // Best effort: a failed notice never unmakes the landing.
  const message = landingMessage(place, regionInfo);
  let pushed = 0;
  try {
    if (await notificationOn(db, uid, 'airportLanding')) {
      await db.collection('notifications').add({
        uid,
        type: 'airport_landing',
        message,
        read: false,
        createdAt: FieldValue.serverTimestamp(),
        createdAtMs: nowMs,
        landmarkId: place.id,
        region,
      });
      const sent = await push(uid, {
        title: 'You landed',
        body: message,
        data: { type: 'airport_landing', landmarkId: place.id, region },
        pref: 'airportLanding',
      }).catch(() => null);
      pushed = sent?.sent || 0;
    }
  } catch (e) {
    console.error('landing notification failed', e?.message || e);
  }
  return { ...outcome, bonusPoints: LANDING_BONUS_POINTS, message, pushed };
}

// Extends a pending bonus while its check-in's points are held for
// sign-up or email verification. No-op when nothing is pending.
export async function extendLandingForHeld(db, uid, region, landmarkId, nowMs = Date.now()) {
  if (!region || !landmarkId) return false;
  const ref = landingBonusRef(db, uid, region, landmarkId);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const prev = snap.exists ? snap.data() : null;
    if (!prev || prev.status !== 'pending') return false;
    const expiresAtMs = Math.max(Number(prev.expiresAtMs) || 0, nowMs + LANDING_HELD_WINDOW_MS);
    t.update(ref, { expiresAtMs, held: true, updatedAt: FieldValue.serverTimestamp() });
    return true;
  });
}
