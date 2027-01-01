import {
  doc,
  getDoc,
  getDocs,
  runTransaction,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment,
  writeBatch,
  arrayUnion,
  arrayRemove,
  Timestamp,
} from 'firebase/firestore';
import { sharedRead, invalidating } from './sharedRead';
import { POINTS_PER_CHECKIN, HOME_RADIUS_METERS, pointsForPaidVisit } from './checkinPoints';
import { periodKeysAt } from './periods';
import { isRealCheckin, oneVisitPerDay, visitDayOf } from './realCheckin';
import { updateDoc as _updateDoc } from 'firebase/firestore';
import { ref, getDownloadURL, deleteObject } from 'firebase/storage';
import { uploadCapped } from './uploadQuota';
import { IMMUTABLE_CACHE } from './photoLimits';
import { db, storage } from './firebase';
import { isOffline, OFFLINE_MESSAGE } from './friendlyError';
import { distanceMeters } from './geo';
import { getUserProfile } from './friends';
import { backfillMyReviewUserName } from './reviews';
import { hiddenPeopleNow, loadHiddenPeople, withoutHidden } from './safetyApi';
import { screenText } from './textFilter';

// The name on a check-in or leaderboard row is public: one the word filter
// flags goes out as "A traveler" (firestore.rules userNameOk refuses it).
const boardName = (name) => (typeof name === 'string' && name && screenText(name, 'displayName').verdict !== 'ok' ? 'A traveler' : name);
import { canonicalLandmarkId, canonicalRegionId } from '../data/regions';
import { CHECKIN_RULE_METERS } from './maprConstants';

export { distanceMeters };

export { POINTS_PER_CHECKIN };
// Default "you're here" radius -- tightened down from an initial 150m
// during build/testing to balance real-world GPS accuracy against making
// the claim meaningful. Individual landmarks can widen this via
// `checkInRadiusMeters` (malls, parks, beaches, national parks, etc.).
export const CHECKIN_RADIUS_METERS = CHECKIN_RULE_METERS; // see maprConstants.js
// A landmark within this of the user's home address earns 0 points no
// matter what -- otherwise a landmark right next to home would be free
// points on demand (and blocks the obvious exploit of self-submitting a
// custom landmark, like a water tower, next door). The visit still logs in
// full either way; only the payout is zeroed.
// On again since 2026-11-23 (anti-farming item 6), decided by the server
// from the home it keeps (api/_lib/checkinPayout.js).
export { HOME_RADIUS_METERS, HOME_RADIUS_EXCLUSION_ENABLED } from './checkinPoints';

// What a verified visit to one place is worth by its paid-visit number
// (owner, 2026-11-29): 100, then 20, then 10, then 0. The server decides
// and pays (api/_lib/checkinPayout.js), with one paid visit per place per
// day; this is the same ladder for the app's own text.
export function taperedPoints(basePoints, visitNumber) {
  if (visitNumber <= 1) return basePoints;
  return pointsForPaidVisit(visitNumber - 1);
}

// "Why do you love this place" fires on the 3rd visit, then every 10th
// visit after that (13th, 23rd, 33rd, ...) -- frequent enough to build a
// real picture of what keeps someone coming back, not so often it feels
// like an interrogation every time they check in.
export function shouldPromptLoveReason(visitNumber) {
  return visitNumber === 3 || (visitNumber > 3 && (visitNumber - 3) % 10 === 0);
}

// Shared with the server (api/regional-leaderboard.js): src/lib/periods.js.
export function periodKeys(date = new Date()) {
  return periodKeysAt(date.getTime(), date.getTimezoneOffset());
}

export const PERIODS = ['weekly', 'monthly', 'yearly'];

/**
 * Claims a check-in. No longer one-and-done per landmark -- every visit
 * gets its own doc (visit #1 keeps the original uid_landmarkId id, so every
 * check-in that predates this change stays valid untouched; visit #2
 * onward is uid_landmarkId_<visitNumber>), so re-checking in somewhere is
 * always allowed and always logged with its own timestamp. What pays out
 * is a separate question from what gets logged: the phone saves every
 * check-in at 0 points, and only the server pays (the account's first
 * verified check-in, api/_lib/checkinPayout.js) -- but the visit itself is
 * always recorded in full, since Mapr learns from every visit.
 * Returns { claimed, alreadyClaimed, visitNumber?, payout?, checkinId? }.
 */

async function _claimCheckIn({
  userId,
  userName,
  landmarkId,
  landmarkName,
  region,
  points = POINTS_PER_CHECKIN,
  ratingOnly = false,
  homeCoords = null,
  landmarkCoords = null,
  // { verification: 'unverified' } from checkinLocationFields (presence is
  // server-written after the check-in, see verifyPresence.js). Saved on real check-ins only; a rating-only claim
  // is not a visit and stays untagged.
  location = null,
}) {
  // A check-in is a server transaction, so it can't be queued offline; without
  // this it spent ~25s on "Posting..." (transaction retries) before failing.
  if (isOffline()) throw Object.assign(new Error(OFFLINE_MESSAGE), { userMessage: OFFLINE_MESSAGE });
  // Visit numbering needs a count of this user's prior check-ins here -- a
  // query, which a transaction can't run (only reads by reference). This
  // happens just before the transaction; the transaction's own existence
  // check on the resulting doc id is what actually guards against a real
  // race (two taps landing on the same visit number), the same protection
  // the original single-checkin version always had.
  const priorSnap = await getDocs(
    query(collection(db, 'checkins'), where('userId', '==', userId), where('landmarkId', '==', landmarkId))
  );
  // The doc id counts every prior doc (a "Rate a Landmark" claim occupies an
  // id too), but the visit number -- which drives the payout taper and the
  // love-reason prompt -- counts only real visits. Otherwise rating a place
  // first made your first real check-in there pay as a 20% "repeat".
  // Highest existing visit index, not the doc count: deleting a check-in
  // leaves a gap, and count+1 would then collide with a surviving doc id.
  // A real check-in here already today: this is the same visit (usually
  // re-checking in to change the rating, which the sheet saves on its own),
  // so no second check-in is logged.
  if (!ratingOnly) {
    const today = visitDayOf({ createdAt: { seconds: Math.floor(Date.now() / 1000) } });
    const sameDay = priorSnap.docs.find((d) => isRealCheckin(d.data()) && visitDayOf(d.data()) === today);
    if (sameDay) return { claimed: false, alreadyClaimed: true, sameDay: true, checkinId: sameDay.id };
  }
  const base = `${userId}_${landmarkId}`;
  let maxIdx = 0;
  for (const d of priorSnap.docs) {
    if (d.id === base) maxIdx = Math.max(maxIdx, 1);
    else if (d.id?.startsWith(`${base}_`) && /^\d+$/.test(d.id.slice(base.length + 1))) {
      maxIdx = Math.max(maxIdx, Number(d.id.slice(base.length + 1)));
    }
  }
  const docNumber = Math.max(priorSnap.size, maxIdx) + 1;
  const realPrior = priorSnap.docs.filter((d) => isRealCheckin(d.data())).length;
  const visitNumber = realPrior + 1;
  const checkinId = docNumber === 1 ? `${userId}_${landmarkId}` : `${userId}_${landmarkId}_${docNumber}`;
  const checkinRef = doc(db, 'checkins', checkinId);

  const insideHomeRadius =
    !!homeCoords &&
    !!landmarkCoords &&
    distanceMeters(homeCoords.lat, homeCoords.lng, landmarkCoords.lat, landmarkCoords.lng) <= HOME_RADIUS_METERS;

  // Saved at 0 points, always (owner, 2026-11-23). Points are the server's
  // to pay, after it verifies the visit (api/verify-checkin.js,
  // api/_lib/checkinPayout.js); the rules refuse points from a phone.
  const result = await runTransaction(db, async (tx) => {
    const existing = await tx.get(checkinRef);
    if (existing.exists()) {
      return { claimed: false, alreadyClaimed: true };
    }
    tx.set(checkinRef, {
      userId,
      userName: boardName(userName),
      landmarkId,
      landmarkName,
      region,
      points: 0,
      basePoints: points,
      visitNumber,
      ratingOnly,
      // Explicit, so isRealCheckin never has to infer "was this a real
      // visit" from the points value alone.
      visited: !ratingOnly,
      insideHomeRadius,
      ...(!ratingOnly && location ? location : {}),
      createdAt: serverTimestamp(),
    });
    return { claimed: true, alreadyClaimed: false, visitNumber, payout: 0, checkinId };
  });

  return result;
}

/**
 * Adds points to a user's CURRENT weekly/monthly/yearly leaderboard entries
 * only -- for anything that awards points outside a check-in (referral and
 * onboarding bonuses), so they count toward rank the same way check-in
 * points do, without retroactively touching periods that had already closed
 * by the time the bonus was earned. Always in the caller's batch, next to
 * the bonusPoints bump that earns it: the rules only let an entry rise by a
 * bonusPoints rise made in the same write (see referrals.js, onboarding.js).
 */
export function addLeaderboardPointsToBatch(batch, userId, userName, points) {
  const keys = periodKeys();
  for (const period of PERIODS) {
    const entryRef = doc(db, 'leaderboard_entries', `${period}_${keys[period]}_${userId}`);
    batch.set(
      entryRef,
      { userId, userName: boardName(userName), period, periodKey: keys[period], points: increment(points), updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
}

/**
 * Rewrites the display name on every existing check-in, leaderboard entry and
 * review for a user — used when they set/change their username so past scores
 * and comments stop showing an email (or an old handle). Reviews go one write
 * each (reviews.js), apart from the batches, so an old review the rules
 * won't let change can't hold back the check-ins and leaderboard rows.
 */
export async function backfillUserName(userId, userName) {
  if (!db || !userId || !userName) return;
  if (boardName(userName) !== userName) return;
  const reviews = backfillMyReviewUserName(userId, userName).catch(() => 0);
  const [checkins, entries] = await Promise.all([
    getDocs(query(collection(db, 'checkins'), where('userId', '==', userId))),
    getDocs(query(collection(db, 'leaderboard_entries'), where('userId', '==', userId))),
  ]);
  // Only docs that still show another name, in batches under Firestore's
  // 500-writes-per-batch limit (one batch for everything failed for anyone
  // with more than ~500 check-ins and entries).
  const stale = [...checkins.docs, ...entries.docs].filter((d) => d.data()?.userName !== userName);
  for (let i = 0; i < stale.length; i += BACKFILL_BATCH_SIZE) {
    const batch = writeBatch(db);
    stale.slice(i, i + BACKFILL_BATCH_SIZE).forEach((d) => batch.update(d.ref, { userName }));
    await batch.commit();
  }
  await reviews;
}
const BACKFILL_BATCH_SIZE = 450;

/**
 * Saves a photo from the check-in moment onto the check-in
 * (checkins/{uid}_{landmarkId}), for check-ins that carry no rating (a dorm,
 * a campus spot, or a rating that didn't save). It adds to the same gallery
 * as addCheckinPhoto, each in its own Storage file, so a second photo (or a
 * later visit's) never overwrites the first.
 */
async function _attachCheckinPhoto(userId, landmarkId, file) {
  return addCheckinPhoto(userId, landmarkId, file);
}

/**
 * Admin Mode only -- corrects when a check-in happened (checkins/{checkinId}
 * .createdAt), on ANY check-in, not just the admin's own. Firestore rules
 * enforce this server-side against the same allow-listed admin email
 * (src/lib/admins.js); a non-admin write attempt is rejected there
 * regardless of what the client sends.
 */
async function _updateCheckinTimestamp(checkinId, date) {
  if (!db || !checkinId || !date) return;
  await _updateDoc(doc(db, 'checkins', checkinId), { createdAt: Timestamp.fromDate(date) });
}

// How many personal photos a check-in's own gallery can hold, independent of
// (and on top of) any photos attached to a review.
export const MAX_CHECKIN_PHOTOS = 9;

/**
 * Adds one photo to the check-in's own gallery
 * (checkins/{uid}_{landmarkId}.photoURLs) -- unlike attachCheckinPhoto above
 * (a single photo, meant for the check-in moment itself), this accumulates:
 * you can come back anytime after checking in and add more. Independent of
 * any rating, so it works for every landmark, rateable or not. Storage path
 * checkin_photos/{landmarkId}/{uid}_{timestamp}.jpg keeps each upload its
 * own file instead of overwriting the last one.
 */
async function _addCheckinPhoto(userId, landmarkId, file) {
  if (!db || !storage || !userId || !landmarkId || !file) return null;
  // The gallery holds MAX_CHECKIN_PHOTOS. The check-in popup adds up to 3
  // per visit, so without this a few visits filled it past the cap (and the
  // landmark page then hid "Add photo" with no word why).
  const existing = await getDoc(doc(db, 'checkins', `${userId}_${landmarkId}`)).catch(() => null);
  const data = existing?.exists() ? existing.data() : null;
  // Counted like the landmark page's "Add photo (N/9)".
  const have = (data?.photoURLs || (data?.photoURL ? [data.photoURL] : [])).length;
  if (have >= MAX_CHECKIN_PHOTOS) {
    const err = new Error(`This check-in already has ${MAX_CHECKIN_PHOTOS} photos, the most it can hold.`);
    err.userMessage = err.message;
    throw err;
  }
  const storageRef = ref(storage, `checkin_photos/${landmarkId}/${userId}_${Date.now()}${crypto.getRandomValues(new Uint32Array(2)).join('')}.jpg`);
  await uploadCapped(storageRef, file, { contentType: file.type || 'image/jpeg', cacheControl: IMMUTABLE_CACHE });
  const photoURL = await getDownloadURL(storageRef);
  await _updateDoc(doc(db, 'checkins', `${userId}_${landmarkId}`), { photoURLs: arrayUnion(photoURL) });
  return photoURL;
}

/**
 * Uploads one check-in photo and returns its download URL, without touching
 * any check-in doc: for a check-in made offline, whose doc the server only
 * creates when the phone syncs (offlineCheckins.js).
 */
export async function uploadCheckinPhotoFile(userId, landmarkId, file) {
  if (!storage || !userId || !landmarkId || !file) return null;
  const storageRef = ref(storage, `checkin_photos/${landmarkId}/${userId}_${Date.now()}${crypto.getRandomValues(new Uint32Array(2)).join('')}.jpg`);
  await uploadCapped(storageRef, file, { contentType: file.type || 'image/jpeg', cacheControl: IMMUTABLE_CACHE });
  return getDownloadURL(storageRef);
}

/** Adds an already uploaded photo to the check-in's gallery. */
export async function addCheckinPhotoURL(userId, landmarkId, photoURL) {
  if (!db || !userId || !landmarkId || !photoURL) return;
  await _updateDoc(doc(db, 'checkins', `${userId}_${landmarkId}`), { photoURLs: arrayUnion(photoURL) });
}

/** Removes one photo from the check-in's gallery, and its file in Storage. */
async function _removeCheckinPhoto(userId, landmarkId, photoURL) {
  if (!db || !userId || !landmarkId || !photoURL) return;
  await _updateDoc(doc(db, 'checkins', `${userId}_${landmarkId}`), { photoURLs: arrayRemove(photoURL) });
  if (storage) {
    try {
      await deleteObject(ref(storage, photoURL));
    } catch {
      // Already gone, or the URL didn't parse to a Storage ref -- the
      // Firestore removal above is what actually controls visibility, so
      // this is best-effort cleanup only.
    }
  }
}

/** The user's own check-in doc for a landmark (createdAt, points, photo), or null. */
export async function getMyCheckin(userId, landmarkId) {
  if (!db || !userId || !landmarkId) return null;
  const snap = await getDoc(doc(db, 'checkins', `${userId}_${landmarkId}`));
  if (!snap.exists()) return null;
  const base = { id: snap.id, ...snap.data() };
  // The first doc id is taken by a "Rate a Landmark" claim if you rated a
  // place before ever visiting it -- its date is when you RATED, not when you
  // checked in. Show the first real visit's date instead (photos and other
  // fields stay on the first doc, which is where they're written).
  if (!isRealCheckin(base)) {
    try {
      const all = await getDocs(
        query(collection(db, 'checkins'), where('userId', '==', userId), where('landmarkId', '==', landmarkId))
      );
      const real = all.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter(isRealCheckin)
        .sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0))[0];
      if (real?.createdAt) return { ...base, createdAt: real.createdAt, visitDocId: real.id };
    } catch {
      /* fall back to the rating claim's own date */
    }
  }
  return base;
}

export async function hasClaimedLandmark(userId, landmarkId) {
  const snap = await getDoc(doc(db, 'checkins', `${userId}_${landmarkId}`));
  return snap.exists();
}

/** How many times a user has visited this landmark (real visits, not ratingOnly claims). */
export async function getVisitCount(userId, landmarkId) {
  if (!db || !userId || !landmarkId) return 0;
  const snap = await getDocs(
    query(collection(db, 'checkins'), where('userId', '==', userId), where('landmarkId', '==', landmarkId))
  );
  return snap.docs.map((d) => d.data()).filter(isRealCheckin).length;
}

/**
 * Real check-ins per landmark across every user in one region, as
 * { [landmarkId]: count }. Repeat visits count: they're real demand too.
 * Reads one counter doc, region_stats/{region}, that the nightly job
 * recounts (api/_lib/checkinUpkeep.js), so today's visits show tomorrow.
 * Cached for 10 minutes per region.
 */
const regionCountsCache = new Map();
export async function getRegionCheckinCounts(region) {
  if (!db || !region) return {};
  const hit = regionCountsCache.get(region);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.counts;
  const stats = await getDoc(doc(db, 'region_stats', region)).catch(() => null);
  const counts = stats?.exists() ? stats.data().counts || {} : {};
  regionCountsCache.set(region, { at: Date.now(), counts });
  return counts;
}

/**
 * Real check-ins per landmark across every region combined, for Mapr Picks
 * when there's no region to score in yet. Reads the region_stats counter
 * docs (one per region, so this stays a handful of reads). Cached for 10
 * minutes.
 */
let globalCountsCache = null;
export async function getGlobalCheckinCounts() {
  if (!db) return {};
  if (globalCountsCache && Date.now() - globalCountsCache.at < 10 * 60 * 1000) return globalCountsCache.counts;
  const counts = {};
  const add = (map) => {
    for (const [id, n] of Object.entries(map || {})) counts[id] = (counts[id] || 0) + (Number(n) || 0);
  };
  const snap = await getDocs(collection(db, 'region_stats')).catch(() => null);
  for (const d of snap?.docs || []) add(d.data().counts);
  globalCountsCache = { at: Date.now(), counts };
  return counts;
}

/**
 * Sums a user's all-time points across every landmark they've checked into.
 * A single-field equality query, so no composite index is needed.
 */
export async function getUserTotalPoints(userId) {
  const snap = await getDocs(query(collection(db, 'checkins'), where('userId', '==', userId)));
  return snap.docs.reduce((sum, d) => sum + (d.data().points || 0), 0);
}

/**
 * One-query rollup of a user's all-time stats: total points, number of
 * check-ins, and how many distinct cities/regions they've visited.
 */
// A real, physical check-in -- excludes the 0-point claims "Rate a
// Landmark" makes (see CheckInContext's ratingOnly flag). Its checkins doc
// is real (Firestore rules require one to exist before its review can be
// written), but it isn't a visit, so it shouldn't count toward check-in/city
// stats, badges, or "already been here" map state. Checked via the
// explicit `visited`/`ratingOnly` fields claimCheckIn now writes on every
// check-in, not `points !== 0` -- a repeat visit inside the home radius or
// past the taper cutoff is still a real, physical visit at 0 payout, so
// points alone can no longer tell "real but unpaid" apart from
// "ratingOnly, never a visit at all". Data written before those fields
// existed has neither, so it falls back to the old points-based rule,
// which was always correct for that older data (no 0-payout reals existed
// yet). Same rule as streaks.js' isRealCheckin -- shared here, not
// duplicated, so every caller (leaderboard, streaks, check-in galleries,
// friend stats, Mapr ratings) agrees on what counts as a real visit.
// Lives in realCheckin.js so the API shares it.
export { isRealCheckin };

export async function getUserStats(userId) {
  const [snap, profile] = await Promise.all([
    getDocs(query(collection(db, 'checkins'), where('userId', '==', userId))),
    getUserProfile(userId).catch(() => null),
  ]);
  let totalPoints = profile?.bonusPoints || 0;
  const regions = new Set();
  const cityLastVisit = {}; // regionId -> most recent check-in, in epoch seconds
  const cityPoints = {}; // regionId -> points earned there
  let checkinsCount = 0;
  // Points from every doc; visits counted once per place per day.
  snap.docs.forEach((d) => {
    totalPoints += d.data().points || 0;
  });
  oneVisitPerDay(snap.docs.map((d) => ({ id: d.id, ...d.data() }))).forEach((x) => {
    if (!isRealCheckin(x)) return;
    checkinsCount += 1;
    if (x.region) {
      // Coral Gables and Key Biscayne count as Miami now.
      const city = canonicalRegionId(x.region);
      regions.add(city);
      const sec = x.createdAt?.seconds || 0;
      if (sec > (cityLastVisit[city] || 0)) cityLastVisit[city] = sec;
      cityPoints[city] = (cityPoints[city] || 0) + (x.points || 0);
    }
  });
  // Most-recently-visited city first, same ordering as the check-ins list.
  const cityIds = [...regions].sort((a, b) => (cityLastVisit[b] || 0) - (cityLastVisit[a] || 0));
  return { totalPoints, checkins: checkinsCount, cities: regions.size, cityIds, cityLastVisit, cityPoints };
}

/**
 * Full check-in history for a user (newest first) — id, landmark, region,
 * points, timestamp. Single-field query; sorted client-side. Includes
 * 0-point ratingOnly claims (streaks.js needs those for the daily
 * votes/ratings tally) -- callers that mean "real visits" should filter by
 * points, same as getUserStats/getUserCheckedInLandmarkIds do.
 */
export async function getUserCheckins(userId) {
  if (!db || !userId) return [];
  return sharedRead(`checkins:${userId}`, async () => {
    const snap = await getDocs(query(collection(db, 'checkins'), where('userId', '==', userId)));
    return snap.docs
      .map((d) => {
        const c = { id: d.id, ...d.data() };
        return { ...c, landmarkId: canonicalLandmarkId(c.landmarkId, c.region) };
      })
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  });
}

/**
 * Returns the set of landmark IDs a user has really (physically) checked
 * into -- excludes 0-point ratingOnly claims, so a landmark you've only
 * rated via "Rate a Landmark" doesn't show as already-visited on the map
 * or block the real "Check In" button/points once you actually go.
 */
export async function getUserCheckedInLandmarkIds(userId) {
  // Shares the one check-ins read getUserCheckins already makes at startup.
  const rows = await getUserCheckins(userId);
  return rows.filter(isRealCheckin).map((x) => canonicalLandmarkId(x.landmarkId, x.region));
}

/**
 * Subscribes to the top entries for a leaderboard period. Calls onData with a sorted array.
 * Returns an unsubscribe function.
 */
// Never render a raw email on the public board (privacy). Falls back to the
// part before the "@" for any legacy entry that predates usernames.
export function cleanName(name) {
  if (!name) return 'Explorer';
  return /@.+\./.test(name) ? name.split('@')[0] : name;
}

/**
 * Friends-scoped leaderboard: you plus everyone you follow, ranked by this
 * period's points. Unlike subscribeLeaderboard (top 50 worldwide, real-time),
 * this is a one-shot fetch by uid -- a friend outside the global top 50
 * would never show up there, so this queries leaderboard_entries directly
 * by userId instead of filtering the global top 50 client-side.
 */
export async function getFriendsLeaderboard(period, friendUids, myUid) {
  if (!db) return [];
  const keys = periodKeys();
  const ids = [...new Set([myUid, ...friendUids])].filter(Boolean);
  if (ids.length === 0) return [];
  // Firestore's `in` operator caps at 30 values -- chunk for anyone with an
  // unusually large friends list.
  const chunks = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const results = await Promise.all(
    chunks.map((chunk) =>
      getDocs(
        query(
          collection(db, 'leaderboard_entries'),
          where('period', '==', period),
          where('periodKey', '==', keys[period]),
          where('userId', 'in', chunk)
        )
      )
    )
  );
  // Nobody on the other side of a block, either way (safetyApi.js).
  const hidden = await loadHiddenPeople();
  return withoutHidden(
    results
      // `id` matters: the board rows are keyed on it (the global listener
      // path adds it too), and without it every row's key is undefined.
      .flatMap((snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (e) => e.userId,
    hidden
  ).sort((a, b) => b.points - a.points);
}

/**
 * Competition ("1224") rank of entries[idx] on a points-sorted board: people
 * on the same points share a rank, so a tie never shows one of them a worse
 * number than the other.
 */
export function rankOf(entries, idx) {
  if (idx < 0 || idx >= entries.length) return null;
  return entries.findIndex((x) => x.points === entries[idx].points) + 1;
}

/**
 * Your own entry for this period, wherever you rank -- the global board only
 * lists the top N, so someone further down would otherwise look like they
 * have no points at all.
 */
export async function getMyLeaderboardEntry(period, userId) {
  if (!db || !userId) return null;
  const keys = periodKeys();
  const snap = await getDoc(doc(db, 'leaderboard_entries', `${period}_${keys[period]}_${userId}`));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/**
 * Your own entry for this period, live: onData(entry or null) now and on
 * every server write to it (a quiz's points, a streak day's), wherever you
 * rank. The one source for "your points" on screen (useMyPoints.js).
 */
export function subscribeMyLeaderboardEntry(period, userId, onData, onError) {
  if (!db || !userId) return () => {};
  const keys = periodKeys();
  return onSnapshot(
    doc(db, 'leaderboard_entries', `${period}_${keys[period]}_${userId}`),
    (snap) => onData(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError?.(err)
  );
}

/**
 * Regional leaderboard: ranked by points earned checking in within one
 * curated region (Miami, Milan, etc.) during the current period.
 */
export async function getRegionalLeaderboard(period, regionId, topN = 100) {
  if (!db || !regionId) return [];
  // Added up by the server (api/regional-leaderboard.js): since Phase 2 a
  // phone can't read other people's check-ins across a region.
  const [{ API_BASE }, { authHeaders }] = await Promise.all([import('./apiBase'), import('./apiAuth')]);
  let zone = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    /* no Intl zone: the offset below is used */
  }
  const qs = new URLSearchParams({ region: regionId, period, tz: String(new Date().getTimezoneOffset()), ...(zone ? { zone } : {}) });
  const r = await fetch(`${API_BASE}/api/regional-leaderboard?${qs}`, { headers: await authHeaders() });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error || 'Could not load the leaderboard.'), { userMessage: body.error || null });
  return (body.entries || []).slice(0, topN);
}

/**
 * One-shot: is this user currently in the top N of a leaderboard period?
 * Feeds the "Competitor" badge. Rank isn't stored anywhere (see
 * subscribeLeaderboard below) so this is a live snapshot, not a historical
 * guarantee -- it only catches "reached top 10" if the app happens to check
 * while it's still true. Once it does, BadgesContext's badgeEarnedAt makes
 * that permanent, same as every other badge here.
 */
export async function isInTopLeaderboard(userId, period = 'weekly', topN = 10) {
  if (!db || !userId) return false;
  const keys = periodKeys();
  const snap = await getDocs(
    query(
      collection(db, 'leaderboard_entries'),
      where('period', '==', period),
      where('periodKey', '==', keys[period]),
      orderBy('points', 'desc'),
      limit(topN)
    )
  );
  return snap.docs.some((d) => d.data().userId === userId);
}

/**
 * Best-effort "Tag Team" check: did a friend check in to the same landmark
 * as you within 24 hours? Bounded to your 10 most recently first-visited
 * distinct landmarks (checkins is expected newest-first) to keep this to
 * one query instead of scanning your whole history -- a real joint visit
 * is almost always recent, and once earned this badge is permanent (see
 * BadgesContext), so it doesn't need to re-scan everything on every load.
 */
export async function hasFriendTagTeam(userId, friendUids, checkins) {
  if (!db || !userId || !friendUids?.length || !checkins?.length) return false;
  const byLandmark = new Map(); // landmarkId -> my createdAt seconds
  for (const c of checkins) {
    if (!c.landmarkId || !c.createdAt?.seconds) continue;
    if (!byLandmark.has(c.landmarkId)) byLandmark.set(c.landmarkId, c.createdAt.seconds);
  }
  const landmarkIds = [...byLandmark.keys()].slice(0, 10);
  if (!landmarkIds.length) return false;
  // One query per friend, pinned to that friend's own check-ins (since
  // Phase 2 a query across owners is refused), ten friends at a time.
  const hitFor = async (friendUid) => {
    const snap = await getDocs(query(collection(db, 'checkins'), where('userId', '==', friendUid), where('landmarkId', 'in', landmarkIds))).catch(() => null);
    return !!snap?.docs.some((d) => {
      const x = d.data();
      if (!x.createdAt?.seconds) return false;
      const mySec = byLandmark.get(x.landmarkId);
      return mySec != null && Math.abs(x.createdAt.seconds - mySec) <= 86400;
    });
  };
  for (let i = 0; i < friendUids.length; i += 10) {
    if ((await Promise.all(friendUids.slice(i, i + 10).map(hitFor))).some(Boolean)) return true;
  }
  return false;
}

// onError (optional): called if the listener fails (offline too long,
// permission change), so callers can show "couldn't load" instead of an
// endless skeleton.
export function subscribeLeaderboard(period, onData, topN = 50, onError) {
  const keys = periodKeys();
  const q = query(
    collection(db, 'leaderboard_entries'),
    where('period', '==', period),
    where('periodKey', '==', keys[period]),
    orderBy('points', 'desc'),
    limit(topN)
  );
  // Nobody on the other side of a block, either way (safetyApi.js): the
  // rows leave out whoever the hidden list names, and are sent again once
  // that list arrives.
  let last = null;
  let stopped = false;
  const emit = () => !stopped && last && onData(withoutHidden(last, (e) => e.userId, hiddenPeopleNow()));
  loadHiddenPeople().then(emit);
  const unsub = onSnapshot(
    q,
    (snap) => {
      last = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    (err) => onError?.(err)
  );
  return () => {
    stopped = true;
    unsub();
  };
}

export const claimCheckIn = invalidating(_claimCheckIn);

export const attachCheckinPhoto = invalidating(_attachCheckinPhoto);

export const updateCheckinTimestamp = invalidating(_updateCheckinTimestamp);

export const addCheckinPhoto = invalidating(_addCheckinPhoto);

export const removeCheckinPhoto = invalidating(_removeCheckinPhoto);
