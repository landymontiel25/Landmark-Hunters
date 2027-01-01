import { queueReviewPhotos } from './photoQueue';
import {
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  updateDoc,
  deleteDoc,
  arrayUnion,
  serverTimestamp,
} from 'firebase/firestore';
import { sharedRead, invalidating } from './sharedRead';
import { ref, getDownloadURL } from 'firebase/storage';
import { uploadCapped } from './uploadQuota';
import { IMMUTABLE_CACHE } from './photoLimits';
import { db, storage } from './firebase';
import { settleWrite } from './offlineWrite';
import { tierStars, isValidTier, COMMENT_MAX } from './ratingFlow';
import { planLearning } from './maprLearning';
import { disagreementCheck, isDisagreementReason, ratedAtMs, reasonFromComment } from './rerating';
import { pickMarkFields } from './pickMarks';
import { scheduleTasteRecompute } from './tasteScoreStore';
import { canonicalLandmarkId } from '../data/regions';
import { sendInvite, ratingTagMessage } from './notifications';
import { withRetries, logSaveError, enqueueRating, dequeueRating, flushRatingQueue, newSaveId } from './ratingQueue';
import { clearPersisted } from './usePersistentState';
import { requestVerifiedVisitStamp } from './verifiedVisit';
import { screenText, textRefused } from './textFilter';
import { holdReply, reportHeldReview } from './safetyApi';
import { learnedSinceReset } from './tasteFields';

// An Error whose message was written for travelers, not developers --
// friendlyError() shows `userMessage` as-is instead of a generic fallback.
function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

// `visibility` and `hidden` are copies kept on every review so a landmark's
// Comments can be listed at all: Firestore refuses any list query it can't
// prove safe, and it can't look up each author's privacy setting mid-query
// (see the reviews list rule in firestore.rules). visibility mirrors the
// author's users/{uid}.public; hidden is "reported by 2+ people, or held
// by the word filter" (firestore.rules reviewHiddenOk).
const visibilityFor = (userData) => (userData?.public ? 'public' : 'private');
const hiddenFor = (reviewData, held = reviewData?.held === true) => (reviewData?.reportedBy?.length || 0) >= 2 || held;

// The word filter on text others will read (textFilter.js;
// docs/moderation.md). A blocked comment is refused before anything is
// written, with the plain message; true means it saves held (hidden from
// everyone else until the owner approves it).
function commentHeld(text, kind = 'review') {
  const v = screenText(text, kind);
  if (v.verdict === 'block') throw textRefused(v);
  return v.verdict === 'hold';
}
// The name shown on a rating or reply: one the filter flags shows as
// "Explorer" (firestore.rules userNameOk refuses it).
const shownName = (name) => (name && screenText(String(name), 'displayName').verdict === 'ok' ? name : 'Explorer');

// held for a save: an unchanged comment keeps the flag it had (the rules
// let only the owner's review clear it); a new one takes the filter's.
const heldAfter = (prevData, comment, newHeld) => ((prevData?.comment || '') === comment ? prevData?.held === true : !!newHeld);

// localStorage key for a rating that's been started but not saved yet
// (see RatingFlow's draftKey) -- per account AND landmark, so a shared
// device never shows one person's half-finished rating to another.
export function ratingDraftKey(userId, landmarkId) {
  return userId && landmarkId ? `rating.${userId}.${landmarkId}` : null;
}

export const MAX_REVIEW_PHOTOS = 3;

// Reject after `ms` so a stalled Storage upload (bucket not enabled, blocked by
// rules, CORS, or just slow) can never hang the whole save forever.
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), ms)),
  ]);
}


// Mapr's learning for one place (maprLearning.js), run inside the caller's
// transaction: moves the type score (tag scores on users/{uid}) and the place
// score (users/{uid}/place_scores/{landmarkId}) from what was applied before
// to what the new answers say, taking the old effect out first. `legacyRating`
// is a review saved before place_scores existed.
const placeScoresRef = (uid, landmarkId) => doc(db, 'users', uid, 'place_scores', landmarkId);

function legacyRatingOf(pd) {
  return pd?.ratingTier
    ? { tier: pd.ratingTier, frequency: pd.visitFrequency || null, wouldReturn: pd.wouldReturn || null, region: pd.region, categories: pd.categories || [] }
    : null;
}

function writeLearning(tx, { userRef, placeRef, userSnap, placeSnap, pd, landmark, next, nowMs }) {
  const user = userSnap?.exists() ? userSnap.data() : {};
  // A rating saved before "Reset what Mapr learned" had its effect wiped with
  // the reset (tasteFields.js): nothing of it is taken back out again.
  const beforeReset = pd && !learnedSinceReset(pd, user.tasteResetAt);
  const { userPatch, ledger } = planLearning({
    user,
    prev: placeSnap?.exists() ? placeSnap.data() : null,
    legacy: { rating: beforeReset ? null : legacyRatingOf(pd) },
    landmark,
    next,
    nowMs,
  });
  if (userPatch) tx.set(userRef, userPatch, { merge: true });
  if (ledger) tx.set(placeRef, { ...ledger, updatedAt: serverTimestamp() });
  else if (placeSnap?.exists()) tx.delete(placeRef);
}

/**
 * Submit (or update) a user's rating for a landmark. `rating` is the
 * RatingFlow payload: { tier, highlights, lovedOrder, dislikedOrder }. The
 * tier (I loved it / Ok / Not for me) is mandatory: every review has
 * one, and a comment is only ever saved together with it (firestore.rules
 * enforces the same). No check-in is needed -- rating a place you haven't
 * been to helps Mapr learn; a later real check-in prompts a fresh rating
 * that replaces this one. Keeps a running aggregate in `landmark_ratings`
 * so average + count are cheap to read -- `stars` is derived from the tier
 * (5/3/1) purely to feed that aggregate, which every card's star display and
 * the Top Rated sort are built on. Editing your rating adjusts the sum by
 * the delta rather than double-counting. Optional photos are uploaded to
 * Storage and their URLs saved on the review.
 */
async function _submitReview({ userId, userName, landmark, rating, photoFiles, photoFile, disagreement, saveId }) {
  const landmarkId = landmark.id;
  if (!isValidTier(rating?.tier)) throw userError('Pick how it was first: I loved it, Ok, or I didn\'t like it.');
  const stars = tierStars(rating.tier);
  // Before any upload or write: a blocked comment (or answer) goes nowhere.
  const newCommentHeld = rating.comment === undefined ? null : commentHeld((rating.comment || '').slice(0, COMMENT_MAX));
  if (disagreement?.comment) commentHeld(String(disagreement.comment), 'note');
  let heldNow = false;
  let heldChanged = false;

  // Up to 3 photos. Accepts an array (photoFiles) or a single file (photoFile).
  const files = (photoFiles && photoFiles.length ? photoFiles : photoFile ? [photoFile] : [])
    .filter(Boolean)
    .slice(0, 3);
  const photoURLs = [];
  let photoFailed = false;
  // Photos that didn't upload wait on the phone and go up on their own
  // (photoQueue.js), so a saved rating never loses its photo.
  const notUploaded = [];
  if (files.length) {
    // A review holds at most 3 photos in total; an edit appends to what's there.
    const existing = await getDoc(doc(db, 'reviews', `${userId}_${landmarkId}`)).catch(() => null);
    const have = existing?.exists() ? existing.data().photoURLs?.length || 0 : 0;
    if (have + files.length > MAX_REVIEW_PHOTOS) {
      const over = have + files.length - MAX_REVIEW_PHOTOS;
      throw userError(
        have >= MAX_REVIEW_PHOTOS
          ? `Your rating already has ${MAX_REVIEW_PHOTOS} photos, the most it can hold. Remove the new photo${files.length === 1 ? '' : 's'} to save.`
          : `A rating holds up to ${MAX_REVIEW_PHOTOS} photos and yours already has ${have}. Remove ${over} new photo${over === 1 ? '' : 's'} to save.`
      );
    }
  }
  if (files.length && storage) {
    for (let i = 0; i < files.length; i++) {
      try {
        // Unique name per upload (rules allow {uid}_{digits}.jpg): a later photo
        // must never overwrite an earlier one's file.
        // A random tail too: friends-only photos must not be guessable from
        // the uid and a timestamp.
        const path = `review_photos/${landmarkId}/${userId}_${Date.now()}${i}${crypto.getRandomValues(new Uint32Array(2)).join('')}.jpg`;
        const storageRef = ref(storage, path);
        await withTimeout(uploadCapped(storageRef, files[i], { contentType: files[i].type || 'image/jpeg', cacheControl: IMMUTABLE_CACHE }), 20000);
        photoURLs.push(await withTimeout(getDownloadURL(storageRef), 10000));
      } catch {
        // A stalled/failed upload never blocks the rating from saving.
        photoFailed = true;
        notUploaded.push(files[i]);
      }
    }
  }

  // Present only if this place was shown as a Mapr pick recently; {} otherwise
  // so an existing mark on an edited review is never wiped.
  const pickMarks = pickMarkFields(userId, landmarkId);
  const reviewRef = doc(db, 'reviews', `${userId}_${landmarkId}`);
  const aggRef = doc(db, 'landmark_ratings', landmarkId);
  const userRef = doc(db, 'users', userId);

  const writeReview = () =>
    runTransaction(db, async (tx) => {
      const prev = await tx.get(reviewRef);
      const agg = await tx.get(aggRef);
      const userSnap = await tx.get(userRef);
      const placeRef = placeScoresRef(userId, landmarkId);
      const placeSnap = await tx.get(placeRef);
      // Copied up front: everything below reads the pre-edit review.
      const pd = prev.exists() ? { ...prev.data() } : null;
      const placeData = placeSnap.exists() ? placeSnap.data() : null;
      const nowMs = Date.now();
      // This exact save already landed (a queued rating sent twice, or a
      // retry after the server took it but the answer never came back):
      // nothing is written again, so the aggregate and what Mapr learned
      // count it once (pre-launch, 2026-12-31).
      if (saveId && pd?.saveId === saveId) return 'already';

      // Re-rating and "your answer changed a lot" (docs/rerating.md). The first
      // rating's time is kept forever (ratedAt); a re-rating to a different
      // level keeps the old level and when it was given (priorTier/priorRatedAt).
      const hadTier = !!pd?.ratingTier;
      const ratedAt = pd?.ratedAt ?? (hadTier ? ratedAtMs(pd) : null) ?? nowMs;
      const tierChanged = hadTier && pd.ratingTier !== rating.tier;
      const priorFields = tierChanged ? { priorTier: pd.ratingTier, priorRatedAt: placeData?.ratingAt || ratedAtMs(pd) || ratedAt } : {};
      // Two levels apart from the user's own earlier answer: how the new
      // answer counts comes from what they said (asked), else from their
      // comment; with neither, it just replaces the old one as before.
      const check = disagreementCheck({ prev: pd, place: placeData, newTier: rating.tier });
      const commentText = rating.comment === undefined ? pd?.comment || '' : rating.comment || '';
      let resolution = null;
      let disagreementDoc = null;
      if (check.needed) {
        let reason = null;
        let note = '';
        let source = 'asked';
        if (disagreement && isDisagreementReason(disagreement.reason)) {
          reason = disagreement.reason;
          note = String(disagreement.comment || '').trim().slice(0, COMMENT_MAX);
        } else {
          reason = reasonFromComment(commentText);
          note = commentText.trim().slice(0, COMMENT_MAX);
          source = 'comment';
        }
        if (reason) {
          resolution = { reason, oldLevel: check.oldLevel, oldKind: check.oldKind };
          disagreementDoc = { reason, comment: note, at: nowMs, source };
        }
      }
      const finalComment = rating.comment === undefined && prev.exists() ? pd.comment || '' : (rating.comment || '').slice(0, COMMENT_MAX);
      const held = heldAfter(pd, finalComment, newCommentHeld);
      heldNow = held;
      heldChanged = held && (pd?.comment || '') !== finalComment;
      const prevStars = prev.exists() ? prev.data().stars || 0 : 0;
      // A legacy doc that only holds a comment or love note has no stars and
      // was never counted in the aggregate, so rating it adds to the count.
      const hadReview = prev.exists() && prevStars > 0;
      const curSum = agg.exists() ? agg.data().sum || 0 : 0;
      const curCount = agg.exists() ? agg.data().count || 0 : 0;
      const newSum = curSum - prevStars + stars;
      const newCount = curCount + (hadReview ? 0 : 1);

      tx.set(
        aggRef,
        { landmarkId, sum: newSum, count: newCount, avg: newCount ? newSum / newCount : 0, updatedAt: serverTimestamp() },
        { merge: true }
      );
      tx.set(
        reviewRef,
        {
          userId,
          userName: shownName(userName),
          landmarkId,
          landmarkName: landmark.name,
          region: landmark.region,
          stars,
          ratingTier: rating.tier,
          highlights: rating.highlights || [],
          lovedOrder: rating.lovedOrder || [],
          dislikedOrder: rating.dislikedOrder || [],
          // How often they visit (FREQUENCIES in ratingFlow.js) -- optional,
          // scales how hard this rating moves tagScores (applyRating).
          visitFrequency: rating.visitFrequency || null,
          // Would they come back? (WOULD_RETURN in ratingFlow.js) -- optional,
          // Mapr's strongest signal for the next picks (tagScores.ratingDelta).
          wouldReturn: rating.wouldReturn || null,
          ratedAt,
          // Given during sign-up onboarding: the taste score learns from it
          // but never counts it as a guess (tasteEstimate.js). A later
          // change of answer is an ordinary rating.
          fromOnboarding: tierChanged ? false : hadTier ? pd.fromOnboarding === true : rating.fromOnboarding === true,
          ...priorFields,
          // A new answer that moved two levels says why; a re-rating without
          // such a change clears the old answer's explanation.
          ...(disagreementDoc ? { disagreement: disagreementDoc } : tierChanged ? { disagreement: null } : {}),
          // Only a comment the caller actually sent changes it: a form that
          // never loaded the saved one must not blank it.
          comment: finalComment,
          // Denormalized (like landmarkName/region above) so the taste card
          // can tally categories without a read per review. A caller that
          // doesn't know them (a comment edit) keeps what's on file.
          categories: landmark.categories?.length ? landmark.categories : prev.exists() ? prev.data().categories || [] : [],
          ...(photoURLs.length ? { photoURLs: [...(prev.exists() ? prev.data().photoURLs || [] : []), ...photoURLs] } : {}),
          visibility: visibilityFor(userSnap.exists() ? userSnap.data() : null),
          held,
          hidden: hiddenFor(pd, held),
          ...pickMarks,
          ...(saveId ? { saveId } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Mapr's learning from this rating and its comment (maprLearning.js):
      // type score (per-region tag scores) and place score. Inside this
      // transaction so a retried save never counts the same rating twice; an
      // edit swaps the old answer's effect for the new one. A check-in rating
      // counts the same whether the visit was solo or with a group.
      writeLearning(tx, {
        uid: userId,
        userRef,
        placeRef,
        userSnap,
        placeSnap,
        pd,
        landmark: { ...landmark, region: landmark.region ?? landmark.regionId },
        next: {
          rating: { tier: rating.tier, frequency: rating.visitFrequency || null, wouldReturn: rating.wouldReturn || null },
          // A caller that sent no comment (undefined) keeps what's on file.
          comment: rating.comment === undefined ? undefined : (rating.comment || '').slice(0, COMMENT_MAX),
          ...(resolution ? { resolution } : {}),
        },
        nowMs,
      });
    });

  const outcome = await writeReview();
  // A newly held comment goes in the owner's queue (api/safety.js). Best
  // effort: the owner's queue also lists held ratings on its own.
  if (heldChanged) reportHeldReview(`${userId}_${landmarkId}`).catch(() => {});
  if (outcome === 'already') return { photoURLs, photoFailed: false, alreadySaved: true };
  // The taste score follows the newest answer (tasteScore.js).
  scheduleTasteRecompute(userId);
  // Friends tagged in the rating (TagFriendsPicker) hear about it.
  // Best-effort: a failed notice never fails the saved rating.
  await notifyTaggedFriends({ userId, landmark, tagged: rating.tagged });

  if (notUploaded.length) {
    const queued = await queueReviewPhotos({ userId, landmark, files: notUploaded }).catch(() => null);
    if (queued) return { photoURLs, photoFailed: false, photoQueued: true, held: heldNow };
  }
  return { photoURLs, photoFailed, held: heldNow };
}

// One notification per tagged friend (firestore.rules: type 'rating_tag'
// only goes to a friend, from yourself, not as a guest, and counts in the
// day's 20 invites; security pass attack 7, 2026-12-18). The words are
// fixed: your @username as held in usernames/ (read from your profile, so
// it matches what the rules check) and a set sentence; the place is the
// notice's landmarkId, which Notifications names. No username yet: no
// notices (the tags on the rating itself still save).
export async function notifyTaggedFriends({ userId, landmark, tagged }) {
  const seen = new Set();
  const list = (Array.isArray(tagged) ? tagged : []).filter((t) => t?.uid && t.uid !== userId && !seen.has(t.uid) && seen.add(t.uid)).slice(0, 10);
  if (!list.length) return;
  const username = await getDoc(doc(db, 'users', userId))
    .then((s) => (s.exists() ? s.data().username : null))
    .catch(() => null);
  if (!username) return;
  // One at a time: each notice bumps the same per-sender allowance doc
  // (notifications.js), and parallel transactions on it would fight.
  for (const t of list) {
    await sendInvite(
      t.uid,
      {
        type: 'rating_tag',
        message: ratingTagMessage(username),
        landmarkId: landmark?.id || null,
        regionId: landmark?.regionId || landmark?.region || null,
      },
      { pair: false }
    ).catch(() => {});
  }
}

/**
 * Read-only: would saving this rating be a big change from the user's own
 * earlier answer on the place (two levels apart)? The UI calls this before
 * submitReview so it can ask "What happened?" first. `needsAsk` is false when
 * the comment already says (reasonFromComment) or no question is due.
 */
export async function previewDisagreement({ userId, landmark, tier, comment }) {
  if (!db || !userId || !landmark?.id) return { needed: false, needsAsk: false };
  const [rv, ps] = await Promise.all([
    getDoc(doc(db, 'reviews', `${userId}_${landmark.id}`)).catch(() => null),
    getDoc(placeScoresRef(userId, landmark.id)).catch(() => null),
  ]);
  const prev = rv?.exists() ? rv.data() : null;
  const check = disagreementCheck({ prev, place: ps?.exists() ? ps.data() : null, newTier: tier });
  if (!check.needed) return { ...check, needsAsk: false };
  const text = comment === undefined ? prev?.comment || '' : comment || '';
  const auto = reasonFromComment(text);
  return { ...check, auto, needsAsk: !auto };
}

/** All of a user's review photos, as { [landmarkId]: [photoURL, ...] }. */
export async function getUserReviewPhotos(userId) {
  if (!db || !userId) return {};
  const snap = await getDocs(query(collection(db, 'reviews'), where('userId', '==', userId)));
  const map = {};
  snap.docs.forEach((d) => {
    const x = d.data();
    const photos = x.photoURLs?.length ? x.photoURLs : x.photoURL ? [x.photoURL] : [];
    if (photos.length) map[x.landmarkId] = photos;
  });
  return map;
}

/** Every review a user has written, raw. Feeds ratingsCount and the taste card. */
export async function getUserReviews(userId, { other = false } = {}) {
  if (!db || !userId) return [];
  return sharedRead(`reviews:${userId}${other ? ':other' : ''}`, async () => {
    // Someone else's reviews (a friend's, for compatibility): firestore.rules
    // only accepts a list query that proves `hidden == false` for them -- a
    // bare userId filter is rejected whole with permission-denied. Your own
    // need no such filter (and must keep your reported-hidden ones).
    const snap = await getDocs(
      other
        ? query(collection(db, 'reviews'), where('userId', '==', userId), where('hidden', '==', false))
        : query(collection(db, 'reviews'), where('userId', '==', userId))
    );
    return snap.docs.map((d) => {
      const r = { id: d.id, ...d.data() };
      // rawLandmarkId is what the doc id (`${uid}_${id}`) and aggregate were
      // written under -- deletes must target that, not the canonical id.
      return { ...r, rawLandmarkId: r.landmarkId, landmarkId: canonicalLandmarkId(r.landmarkId, r.region) };
    });
  });
}

export async function getMyReview(userId, landmarkId) {
  if (!db || !userId) return null;
  const snap = await getDoc(doc(db, 'reviews', `${userId}_${landmarkId}`));
  return snap.exists() ? snap.data() : null;
}

/** Load every landmark's aggregate rating as { [landmarkId]: { avg, count } }. */
export async function getAllRatings() {
  if (!db) return {};
  const snap = await getDocs(collection(db, 'landmark_ratings'));
  const map = {};
  snap.docs.forEach((d) => {
    const data = d.data();
    map[d.id] = { avg: data.avg || 0, count: data.count || 0 };
  });
  return map;
}

/**
 * A landmark's comments you're allowed to see: public ones, your own, and
 * your friends' (friends-only accounts) -- only reviews with written text. Three queries because Firestore
 * only runs a list query its rules can prove safe -- a plain "every review
 * of this landmark" query is always refused (see firestore.rules). Single-
 * or equality-only filters, so no composite index is needed.
 */
export async function getLandmarkReviews(landmarkId, { uid = null, friendUids = [] } = {}) {
  if (!db) return [];
  const col = collection(db, 'reviews');
  const publicQ = getDocs(
    query(col, where('landmarkId', '==', landmarkId), where('visibility', '==', 'public'), where('hidden', '==', false), limit(100))
  );
  const mineQ = uid ? getDoc(doc(db, 'reviews', `${uid}_${landmarkId}`)).catch(() => null) : Promise.resolve(null);
  const friendChunks = [];
  const friends = [...new Set(friendUids)].filter((f) => f && f !== uid);
  for (let i = 0; i < friends.length; i += 10) friendChunks.push(friends.slice(i, i + 10));
  const friendQs = friendChunks.map((chunk) =>
    getDocs(query(col, where('landmarkId', '==', landmarkId), where('userId', 'in', chunk), where('hidden', '==', false))).catch(() => null)
  );
  const [pub, mine, ...friendSnaps] = await Promise.all([publicQ, mineQ, ...friendQs]);
  const byId = new Map();
  for (const d of pub.docs) byId.set(d.id, { id: d.id, ...d.data() });
  for (const snap of friendSnaps) snap?.docs.forEach((d) => byId.set(d.id, { id: d.id, ...d.data() }));
  if (mine?.exists()) byId.set(mine.id, { id: mine.id, ...mine.data() });
  return [...byId.values()]
    // A rating on its own isn't a comment -- only reviews with written text show.
    .filter((r) => (r.comment || '').trim())
    .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
}

/**
 * Brings your own reviews' visibility/hidden copies in line with your
 * profile privacy -- after flipping Public/Private, and once per session
 * for reviews saved before those fields existed. Best effort per review.
 */
async function _syncMyReviewVisibility(uid, isPublic) {
  if (!db || !uid) return 0;
  const want = isPublic ? 'public' : 'private';
  const snap = await getDocs(query(collection(db, 'reviews'), where('userId', '==', uid)));
  const stale = snap.docs.filter((d) => d.data().visibility !== want || d.data().hidden !== hiddenFor(d.data()));
  await Promise.allSettled(stale.map((d) => updateDoc(d.ref, { visibility: want, hidden: hiddenFor(d.data()) })));
  return stale.length;
}

/**
 * Puts your new @handle on every review you've written, after a username
 * change (backfillUserName in leaderboard.js calls it), so landmark Comments
 * stop showing the old one. One write per review that still shows another
 * name; a failure on one doesn't stop the rest. Returns how many it changed.
 */
export async function backfillMyReviewUserName(uid, userName) {
  if (!db || !uid || !userName) return 0;
  const snap = await getDocs(query(collection(db, 'reviews'), where('userId', '==', uid)));
  const stale = snap.docs.filter((d) => d.data()?.userName !== userName);
  const results = await Promise.allSettled(stale.map((d) => updateDoc(d.ref, { userName })));
  return results.filter((r) => r.status === 'fulfilled').length;
}

/**
 * Flag a review. Appends the reporter's uid to the review's own `reportedBy`
 * array -- firestore.rules independently enforces that each uid can only be
 * added once and only by someone other than the review's author, so once
 * REPORT_HIDE_THRESHOLD distinct people have reported it, the read rule
 * hides it from everyone but the author and admins. No separate "reports"
 * collection needed; this is the actual enforcement, not just a client-side
 * filter.
 */
async function _reportReview({ reporterUid, review }) {
  const ref = doc(db, 'reviews', review.id);
  await runTransaction(db, async (tx) => {
    const cur = await tx.get(ref);
    if (!cur.exists()) return;
    const reportedBy = cur.data().reportedBy || [];
    if (reportedBy.includes(reporterUid)) return;
    const next = [...reportedBy, reporterUid];
    // `hidden` has to flip in the same write as the 2nd report (the rules check it).
    tx.update(ref, { reportedBy: next, hidden: hiddenFor({ ...cur.data(), reportedBy: next }) });
  });
}

/** Delete your own review and roll its stars back out of the aggregate. */
async function _deleteMyReview(userId, landmarkId) {
  const reviewRef = doc(db, 'reviews', `${userId}_${landmarkId}`);
  const aggRef = doc(db, 'landmark_ratings', landmarkId);
  const userRef = doc(db, 'users', userId);
  await runTransaction(db, async (tx) => {
    const prev = await tx.get(reviewRef);
    if (!prev.exists()) return;
    const s = prev.data().stars || 0;
    const userSnap = await tx.get(userRef);
    const placeRef = placeScoresRef(userId, landmarkId);
    const placeSnap = await tx.get(placeRef);
    // A comment-only doc was never counted in the aggregate; just delete it.
    if (!s) {
      tx.delete(reviewRef);
      return;
    }
    const agg = await tx.get(aggRef);
    // Roll the rating (and its comment) back out of Mapr's taste profile too;
    // a tap on the same place stays.
    const pd = prev.data();
    writeLearning(tx, {
      uid: userId,
      userRef,
      placeRef,
      userSnap,
      placeSnap,
      pd,
      landmark: { id: landmarkId, region: pd.region, categories: pd.categories },
      next: { rating: null },
      nowMs: Date.now(),
    });
    const curSum = agg.exists() ? agg.data().sum || 0 : 0;
    const curCount = agg.exists() ? agg.data().count || 0 : 0;
    // A total that drifted to 0 (or is missing) can't drop by the 1 the rules
    // require, and writing it would refuse the whole delete; leave it alone.
    if (curCount >= 1) {
      const newCount = curCount - 1;
      const newSum = Math.max(0, curSum - s);
      tx.set(aggRef, { sum: newSum, count: newCount, avg: newCount ? newSum / newCount : 0, updatedAt: serverTimestamp() }, { merge: true });
    }
    tx.delete(reviewRef);
  });
}

/**
 * Adds or edits the comment on your review of a place. A comment is never
 * saved on its own: it always rides with one of the three tiers. If your
 * review already has a tier this only changes the comment (a merge, so tier,
 * photos and love notes are untouched). If it has none -- a legacy
 * comment-only review, or no review yet -- `tier` is required and the save
 * goes through the full rating path so the tier, the stars and the
 * landmark_ratings aggregate stay consistent. Doesn't need a check-in.
 */
async function _saveMyComment({ userId, userName, landmark, comment, tier }) {
  const text = (comment || '').trim().slice(0, COMMENT_MAX);
  const newHeld = commentHeld(text);
  let heldChanged = false;
  const ref = doc(db, 'reviews', `${userId}_${landmark.id}`);
  const cur = await getDoc(ref).catch(() => null);
  const curData = cur?.exists() ? cur.data() : null;
  if (!curData?.ratingTier) {
    if (!isValidTier(tier)) throw userError('Pick how it was (I loved it, Ok, or Not for me) to save a comment.');
    await _submitReviewSerial({
      userId,
      userName: userName || curData?.userName || 'Explorer',
      landmark: { ...landmark, region: landmark.region ?? landmark.regionId },
      rating: { tier, comment: text },
    });
    return text;
  }
  await runTransaction(db, async (tx) => {
    const latest = await tx.get(ref);
    const userRef = doc(db, 'users', userId);
    const user = await tx.get(userRef);
    const placeRef = placeScoresRef(userId, landmark.id);
    const placeSnap = await tx.get(placeRef);
    const username = user.exists() ? user.data().username : null;
    // A changed comment changes what Mapr learned from it: the old comment's
    // effect comes out, the new one goes in (the rating itself is untouched).
    const lm = { ...landmark, region: landmark.region ?? landmark.regionId };
    if (!lm.categories?.length) lm.categories = latest.exists() ? latest.data().categories || [] : [];
    writeLearning(tx, {
      uid: userId,
      userRef,
      placeRef,
      userSnap: user,
      placeSnap,
      pd: latest.exists() ? latest.data() : null,
      landmark: lm,
      next: { comment: text },
      nowMs: Date.now(),
    });
    const prevData = latest.exists() ? latest.data() : null;
    const held = heldAfter(prevData, text, newHeld);
    heldChanged = held && (prevData?.comment || '') !== text;
    tx.set(
      ref,
      {
        userId,
        userName: shownName(username || (latest.exists() ? latest.data().userName : null)),
        landmarkId: landmark.id,
        landmarkName: landmark.name,
        region: landmark.region ?? landmark.regionId,
        comment: text,
        visibility: visibilityFor(user.exists() ? user.data() : null),
        held,
        hidden: hiddenFor(prevData, held),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  });
  if (heldChanged) reportHeldReview(`${userId}_${landmark.id}`).catch(() => {});
  return text;
}

/**
 * Stores the answer to "why do you love this place" (the repeat-visit
 * prompt at visit 3, 13, 23, ... -- see shouldPromptLoveReason in
 * leaderboard.js) on the same reviews/{uid}_{landmarkId} doc a rating
 * lives on, so maprPicks/plan-ai's trait matching -- which already reads a
 * review's `comment` -- picks it up for free by joining it in with any
 * loveNotes. Only saved onto a review that already has a tier: a review
 * never exists without one (firestore.rules), so with no rating on file the
 * note is skipped (returns false) rather than creating a tier-less doc.
 */
async function _appendLoveNote(userId, landmarkId, landmark, note) {
  const text = (note || '').trim().slice(0, 280);
  if (!db || !userId || !landmarkId || !text) return false;
  // Kept on the rating others can read: the word filter's block tier.
  commentHeld(text, 'note');
  const reviewRef = doc(db, 'reviews', `${userId}_${landmarkId}`);
  let saved = false;
  await runTransaction(db, async (tx) => {
    const cur = await tx.get(reviewRef);
    if (!cur.exists() || !cur.data().ratingTier) return;
    const user = await tx.get(doc(db, 'users', userId));
    tx.set(
      reviewRef,
      {
        userId,
        landmarkId,
        landmarkName: landmark?.name,
        region: landmark?.region ?? landmark?.regionId,
        loveNotes: arrayUnion(text),
        visibility: visibilityFor(user.exists() ? user.data() : null),
        hidden: hiddenFor(cur.data()),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    saved = true;
  });
  return saved;
}

/** The most recent "why do you love this place" answer for a landmark, or null. */
export async function getLoveNote(userId, landmarkId) {
  if (!db || !userId || !landmarkId) return null;
  const snap = await getDoc(doc(db, 'reviews', `${userId}_${landmarkId}`));
  const notes = snap.exists() ? snap.data().loveNotes : null;
  return notes?.length ? notes[notes.length - 1] : null;
}

/** One reply level on a review -- see firestore.rules for who can read/write. */
export async function getReplies(reviewId) {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, 'reviews', reviewId, 'replies'), orderBy('createdAt', 'asc'))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Returns the new reply's id, or null when the word filter held it: a held
// reply goes to the owner's queue (api/safety.js) and is posted only once
// approved. A blocked one throws the plain message.
export async function addReply(reviewId, { uid, userName, text }) {
  if (commentHeld(text.slice(0, 500), 'reply')) {
    await holdReply({ reviewId, text: text.slice(0, 500), userName: shownName(userName) });
    return null;
  }
  // The id is minted locally so a reply written offline (queued on this
  // device) still has one, instead of waiting for an addDoc that never ends.
  const replyRef = doc(collection(db, 'reviews', reviewId, 'replies'));
  await settleWrite(
    setDoc(replyRef, {
      uid,
      userName: shownName(userName),
      text: text.slice(0, 500),
      createdAt: serverTimestamp(),
    })
  );
  return replyRef.id;
}

export async function deleteReply(reviewId, replyId) {
  await settleWrite(deleteDoc(doc(db, 'reviews', reviewId, 'replies', replyId)));
}

// One save at a time per review: a double tap would otherwise run two
// read-modify-write passes over the same review and aggregate at once.
const submitQueue = new Map();
function _submitReviewSerial(args) {
  const k = `${args.userId}_${args.landmark?.id}`;
  const run = (submitQueue.get(k) || Promise.resolve()).catch(() => {}).then(() => _submitReview(args));
  submitQueue.set(k, run);
  const clear = () => submitQueue.get(k) === run && submitQueue.delete(k);
  run.then(clear, clear);
  return run;
}
// Every rating save, from every screen: retried, its real error logged, and
// kept on this device if it still can't save (ratingQueue.js). Resolves with
// { queued: true, photosDropped } in that last case instead of throwing, so
// no screen ever ends on "couldn't save". `source` names the screen in the log.
async function saveRating(args, { queue = true, source = 'app' } = {}) {
  const { userId, landmark } = args;
  // One id per save, kept through every retry and the queue on this device,
  // so a replay of the same save is recognised and skipped (_submitReview).
  if (!args.saveId) args = { ...args, saveId: newSaveId() };
  try {
    const res = await withRetries(
      () => _submitReviewSerial(args),
      { onError: (error, attempt) => logSaveError({ uid: userId, landmark, attempt, error, source }) }
    );
    // Saved: anything older waiting on this device for this place is replaced.
    dequeueRating(userId, landmark?.id);
    // "Verified visit" on the review when a verified check-in backs it
    // (api/review-verified-visit.js). Not awaited: it never holds up or
    // fails the save.
    requestVerifiedVisitStamp(landmark?.id).catch(() => {});
    return res;
  } catch (e) {
    if (!queue || e?.userMessage) throw e;
    // The rating waits on this phone (ratingQueue.js) and its photos in the
    // outbox (photoQueue.js): both send on their own, photos after the rating.
    enqueueRating(args);
    const files = (args.photoFiles?.length ? args.photoFiles : args.photoFile ? [args.photoFile] : []).filter(Boolean);
    const queued = files.length ? await queueReviewPhotos({ userId, landmark, files }).catch(() => null) : null;
    return { queued: true, photosDropped: files.length > 0 && !queued, photoQueued: !!queued, photoURLs: [], photoFailed: files.length > 0 && !queued };
  }
}
export const submitReview = invalidating(saveRating);

// Sends the ratings waiting on this device (RatingsContext calls it when the
// app opens, comes back online, or comes back to the front). A rating that
// lands clears its leftover draft too.
export const flushQueuedRatings = invalidating((userId) =>
  flushRatingQueue(userId, async (entry) => {
    await saveRating(entry, { queue: false, source: 'queue' });
    clearPersisted(ratingDraftKey(userId, entry.landmark.id));
  })
);

export const syncMyReviewVisibility = invalidating(_syncMyReviewVisibility);

export const reportReview = invalidating(_reportReview);

export const deleteMyReview = invalidating(_deleteMyReview);

export const saveMyComment = invalidating(_saveMyComment);

export const appendLoveNote = invalidating(_appendLoveNote);
