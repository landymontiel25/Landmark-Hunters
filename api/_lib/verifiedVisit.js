import { FieldValue } from 'firebase-admin/firestore';
import { isVerifiedCheckin } from '../../src/lib/realCheckin.js';

// "Verified visit" on a review: reviews/{uid}_{landmarkId} gets
// `verifiedVisit: true` (+ `verifiedVisitAt`) only when its author has a
// check-in at the same place that api/verify-checkin.js verified
// (presence.verified, never a rating-only one). Only the Admin SDK writes
// it: the rules refuse the two fields on any client create and let the
// author keep or remove them, never set or change them.
//
// Called from two places, because either can come first:
//   - api/verify-checkin.js, right after a verified presence is saved
//     (the review was written before the visit was verified);
//   - api/review-verified-visit.js, right after the app saves a review
//     (the visit was verified before the review was written).
//
// One-way: no verified check-in leaves the review as it is (a verified
// presence never goes back, so an earlier stamp stays true).
// Returns true when a verified check-in backs the review's stamp (written
// now or already there), false otherwise.
export async function stampVerifiedVisit(db, uid, landmarkId) {
  if (!uid || !landmarkId) return false;
  // Two equality filters, no orderBy: served by single-field indexes, no
  // composite index needed. Repeat visits ({uid}_{landmarkId}_{n}) count too.
  const snap = await db.collection('checkins').where('userId', '==', uid).where('landmarkId', '==', landmarkId).get();
  const verified = snap.docs.some((d) => {
    const c = d.data();
    return c?.userId === uid && c?.landmarkId === landmarkId && isVerifiedCheckin(c);
  });
  if (!verified) return false;
  const reviewRef = db.collection('reviews').doc(`${uid}_${landmarkId}`);
  const review = await reviewRef.get();
  if (!review.exists) return false;
  const data = review.data() || {};
  if (data.userId !== uid) return false;
  if (data.verifiedVisit === true) return true;
  await reviewRef.update({ verifiedVisit: true, verifiedVisitAt: FieldValue.serverTimestamp() });
  return true;
}
