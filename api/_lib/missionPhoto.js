import { FieldValue } from 'firebase-admin/firestore';
import { cleanUserName, leaderboardPointWrites } from './leaderboardPoints.js';
import { photoMatchesMission } from './photoCheck.js';
import { guardPhoto, isOwnPlacePhoto, DUPLICATE_PHOTO_WHY } from './photoGuard.js';
import { canonicalRegionId, getLandmark, getRegion } from '../../src/data/regions.js';
import { isVerifiedCheckin } from '../../src/lib/realCheckin.js';
import { MISSION_POINTS } from './missionAnswer.js';
import { takeDailyQuota } from './usageQuota.js';
import { ensureServerPlacePacks } from './placePacks.js';
import { reservePhotoCheck, releasePhotoCheck, holdsClaim, finishClaim, claimRefusal, IN_PROGRESS_WHY } from './photoClaim.js';

// Photo missions (owner, 2026-11-22). Until now the phone only checked where
// and when a mission photo was taken, so any photo passed (a picture of the
// floor did). Now the photo also has to show what the mission asks for, a
// Claude check of the photo against the mission text (photoCheck.js), and
// only then does it pay +MISSION_POINTS, once per account and place. A
// turned-down photo pays nothing and can be retaken.
//
// The photo must be one of the traveler's own check-in photos at this place
// (uploaded by the app first), so nobody can send in someone else's.

const photosOf = (d) => [...(Array.isArray(d?.photoURLs) ? d.photoURLs : []), ...(d?.photoURL ? [d.photoURL] : [])];

// Pure: whether this photo can be checked at all, before asking Claude.
export function missionPhotoPrecheck({ mission, checkins, photoURL, previous, uid, landmarkId }) {
  if (mission?.type !== 'photo') return { awarded: 0, reason: 'no-photo-mission' };
  if (!checkins.some((c) => isVerifiedCheckin(c))) return { awarded: 0, reason: 'no-checkin' };
  if (previous?.passed) return { awarded: 0, reason: 'already', passed: true };
  if (!isOwnPlacePhoto(photoURL, uid, landmarkId) || !checkins.some((c) => photosOf(c).includes(photoURL))) return { awarded: 0, reason: 'not-your-photo' };
  return null;
}

export async function checkMissionPhoto(db, uid, regionId, landmarkId, photoURL, dayId, { check = photoMatchesMission, guard = guardPhoto, quota = takeDailyQuota } = {}) {
  const region = canonicalRegionId(regionId);
  if (!getLandmark(region, landmarkId)) await ensureServerPlacePacks().catch(() => {});
  const lm = getLandmark(region, landmarkId);
  const mission = lm?.mission;
  const visits = await db.collection('checkins').where('userId', '==', uid).where('landmarkId', '==', landmarkId).get();
  const checkins = visits.docs.map((d) => d.data());
  const ref = db.collection('mission_photos').doc(`${uid}_${landmarkId}`);
  const prevSnap = await ref.get();
  const pre = missionPhotoPrecheck({ mission, checkins, photoURL, previous: prevSnap.exists ? prevSnap.data() : null, uid, landmarkId });
  if (pre) return pre;
  // Reserve this mission before the guard and the AI, so 100 tries at once
  // start one photo check (photoClaim.js). Anything but a pass opens it
  // again: a turned-down photo can be retaken.
  const claim = await reservePhotoCheck(db, { kind: 'mission-photo', id: `${uid}_${landmarkId}`, uid });
  if (!claim.ok) return { ...claimRefusal(claim, 'already'), ...(claim.reason === 'already' ? { passed: true } : {}) };
  let out;
  try {
    out = await checkAndPay();
    return out;
  } finally {
    if (!out?.awarded) await releasePhotoCheck(db, claim).catch((e) => console.error('[mission-photo] claim release failed', e));
  }

  async function checkAndPay() {
    // A photo already used by someone else, or at another place, never
    // counts here. The visit is already verified, but a mission photo is the
    // proof of the mission itself (not of the location), so a copied one
    // would pass the mission for free. It gets its own plain words, never
    // "doesn't match the mission", and the check-in and the photo stay saved.
    const g = await guard(db, photoURL, { uid, landmarkId });
    if (!g.ok && g.reason === 'duplicate-photo') return { awarded: 0, reason: 'duplicate-photo', passed: false, why: DUPLICATE_PHOTO_WHY, mission: mission.text };
    if (!g.ok) return { awarded: 0, reason: 'photo-not-mission', passed: false, why: "This photo couldn't be read.", mission: mission.text };

    // A daily cap on AI photo checks per account and overall (item 5).
    // Also counted in the shared (Firestore) burst window: 30 photo checks
    // per 10 minutes, like mission-answer's own limit.
    const q = await quota('ai-photo', { uid, burst: { key: 'mission-photo', limit: 30, windowMs: 10 * 60 * 1000 } });
    if (!q.ok) return { awarded: 0, reason: 'check-limit' };
    const verdict = await check({
      url: photoURL,
      place: { name: lm.name, city: getRegion(region)?.name || '', description: lm.whatItIs || lm.summary || '', images: Array.isArray(lm.images) ? lm.images : [] },
      mission: mission.text,
    });
    if (verdict.failed) return { awarded: 0, reason: 'check-failed' };
    if (!verdict.ok) {
      // Kept for the owner: what was turned down and why. Never pays.
      await ref.set({ userId: uid, regionId: region, landmarkId, passed: false, tries: FieldValue.increment(1), lastPhoto: photoURL, lastWhy: verdict.reason, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return { awarded: 0, reason: 'photo-not-mission', passed: false, why: verdict.reason, missing: verdict.missing || '', shows: verdict.shows || '', mission: mission.text };
    }

    // Pays once, in a transaction so two quick tries can't both count.
    return db.runTransaction(async (t) => {
      const prev = await t.get(ref);
      const held = await t.get(claim.ref);
      if (prev.exists && prev.data().passed) return { awarded: 0, reason: 'already', passed: true };
      if (!holdsClaim(held, claim)) return { awarded: 0, reason: 'in-progress', why: IN_PROGRESS_WHY };
      t.set(ref, { userId: uid, regionId: region, landmarkId, passed: true, photo: photoURL, why: verdict.reason, points: MISSION_POINTS, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      finishClaim(t, claim, held);
      t.set(db.collection('users').doc(uid), { bonusPoints: FieldValue.increment(MISSION_POINTS) }, { merge: true });
      const userName = cleanUserName(checkins.find((c) => c.userName)?.userName);
      for (const [r, data] of leaderboardPointWrites(db, uid, userName, MISSION_POINTS, dayId)) t.set(r, data, { merge: true });
      return { awarded: MISSION_POINTS, reason: null, passed: true, why: verdict.reason };
    });
  }
}
