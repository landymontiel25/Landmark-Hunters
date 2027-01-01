import { doc, getDoc, updateDoc, deleteDoc, getDocs, collection, query, where, limit, deleteField } from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { db, storage } from './firebase';
import { deleteMyReview } from './reviews';
import { deleteProject } from './maprChats';
import { tripSnapshotKey } from './tripSnapshot';
import { clearPickMarks } from './pickMarks';
import { clearSeen } from './maprRank/seenHistory.js';
import { clearLocalPickFeedback } from './pickFeedback';
import { deleteAllMyTips } from './tipsApi';
import { deleteAllMyFollows } from './followsApi';
import { wipeAccountOnServer } from './accountApi';

async function deletePhotoSafe(url) {
  if (!storage || !url) return;
  try {
    await deleteObject(ref(storage, url));
  } catch {
    /* already gone, or not a Storage URL -- best-effort only */
  }
}

async function safeGetDocs(col, field, op, value) {
  try {
    return await getDocs(query(collection(db, col), where(field, op, value)));
  } catch {
    // Newer collection whose rules aren't deployed yet, or a transient
    // failure: skip it rather than stopping the rest of the wipe.
    return { docs: [] };
  }
}

async function deleteAll(snap) {
  for (const d of snap.docs) {
    try {
      await deleteDoc(d.ref);
    } catch {
      /* best-effort -- account deletion shouldn't get stuck on one doc */
    }
  }
}

const deleteWhere = async (col, field, uid) => deleteAll(await safeGetDocs(col, field, '==', uid));

// True only when both reads succeed and find nothing.
async function hasNoTipData(uid) {
  try {
    const [tips, marks] = await Promise.all([
      getDocs(query(collection(db, 'tips'), where('authorUid', '==', uid), limit(1))),
      getDocs(query(collection(db, 'tip_reactions'), where('uid', '==', uid), limit(1))),
    ]);
    return tips.docs.length === 0 && marks.docs.length === 0;
  } catch {
    return false;
  }
}

/**
 * Best-effort cleanup of everything this account owns in Firestore/Storage,
 * run right before the Firebase Auth user itself is deleted (deleteAccount
 * in AuthContext). Every step is independent and swallows its own errors so
 * one failure never blocks the rest, except the tips step, which runs first
 * and stops the deletion if the server can't remove them.
 *
 * Check-ins can't be deleted outright -- firestore.rules locks them
 * permanently (allow delete: if false, kept that way so leaderboard totals
 * can't be tampered with after the fact) -- so those are scrubbed of their
 * identifying fields instead (userName, photoURL, photoURLs) plus the
 * location-derived numbers (distanceMeters, gpsAccuracyMeters), which the
 * checkins update rule lets an owner change or, for the last two, remove.
 *
 * Left alone on purpose (no rule lets this account touch them, or they
 * belong to someone else): the reverse half of a friend edge, notifications
 * this account SENT to others (they carry only the recipient's uid), the
 * referral doc, per-day streak entries (delete: false), and Mapr projects
 * the account merely joined.
 */
//
// Reports what happened: { serverWiped: true, authDeleted } when the server
// wipe finished (authDeleted: the server also deleted a guest's sign-in),
// else { serverWiped: false } after the app's own best-effort wipe. With
// requireServer (a guest: the app's own wipe can't delete check-ins or the
// sign-in), a failed server wipe throws instead, so the caller can retry.
export async function deleteAccountData(uid, { serverWipe = wipeAccountOnServer, requireServer = false } = {}) {
  if (!db) return { serverWiped: false };

  // The server wipe first (api/account.js, owner 2026-11-23, App Store rule
  // 5.1.1(v)): it removes everything this account owns, Mapr chats and
  // server-only docs included. When it can't finish, the steps below do
  // what a client may, and the nightly job (sweepDeletedAccounts) removes
  // the rest once the account is gone.
  try {
    const out = await serverWipe();
    return { serverWiped: true, authDeleted: out?.authDeleted === true };
  } catch (err) {
    if (requireServer) throw err;
    /* fall back to the app's own wipe */
  }

  // The profile picture's file (avatars/{uid}.jpg); the users doc that
  // points at it goes with the rest below.
  if (storage) {
    try {
      await deleteObject(ref(storage, `avatars/${uid}.jpg`));
    } catch {
      /* none, or already gone */
    }
  }

  let username = null;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    username = userSnap.exists() ? userSnap.data().username : null;
  } catch {
    /* best-effort */
  }

  // Tips and helpful/saved marks: server-written, so the server deletes
  // them (api/post-tip.js 'delete-mine') while the account still exists to
  // sign the request. A removed or reported tip stays hidden for the
  // owner's review, and reports the person filed stay (see that file).
  // Unlike every other step this one stops the deletion when it fails
  // (after one retry): after the account is gone nothing could sign
  // another request, and the person's tips would stay public under their
  // name. It runs first, so nothing else has been wiped yet.
  let tipsError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await deleteAllMyTips();
      tipsError = null;
      break;
    } catch (e) {
      tipsError = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  // The server can't be reached: an account that provably has no tips and
  // no marks may still go (deletion must not depend on the API for someone
  // who never used tips). Any read error counts as "might have some".
  if (tipsError && (await hasNoTipData(uid))) tipsError = null;
  if (tipsError) {
    throw Object.assign(new Error("Couldn't delete your tips, so your account was not deleted. Try again."), {
      userMessage: "Couldn't delete your tips, so your account was not deleted. Try again.",
      cause: tipsError,
    });
  }

  // Follows from and to you, on the server. Best effort: they hold only
  // uids, and the nightly job removes any left by a deleted account.
  try {
    await deleteAllMyFollows();
  } catch {
    /* best-effort */
  }

  // Taste neighbors (written nightly; the job also drops a gone account's).
  try {
    await deleteDoc(doc(db, 'mapr_neighbors', uid));
  } catch {
    /* best-effort */
  }

  // A "tell me when my city is added" request (cityRequests.js).
  try {
    await deleteDoc(doc(db, 'city_requests', uid));
  } catch {
    /* best-effort */
  }

  // Reviews (+ replies and photos)
  for (const d of (await safeGetDocs('reviews', 'userId', '==', uid)).docs) {
    const { landmarkId, photoURLs, photoURL } = d.data();
    try {
      await deleteAll(await getDocs(collection(db, 'reviews', d.id, 'replies')));
    } catch {
      /* best-effort */
    }
    try {
      await deleteMyReview(uid, landmarkId);
    } catch {
      /* best-effort */
    }
    for (const u of photoURLs?.length ? photoURLs : photoURL ? [photoURL] : []) {
      await deletePhotoSafe(u);
    }
  }

  // Check-ins: scrub, never delete (see above).
  for (const d of (await safeGetDocs('checkins', 'userId', '==', uid)).docs) {
    const { photoURL, photoURLs, distanceMeters, gpsAccuracyMeters, presence } = d.data();
    const gallery = Array.isArray(photoURLs) ? photoURLs : [];
    try {
      await updateDoc(d.ref, {
        userName: 'Deleted User',
        photoURL: null,
        ...(gallery.length ? { photoURLs: [] } : {}),
        // Location-derived: removed (firestore.rules lets an owner only
        // remove these, never set them). `verification` carries no position.
        ...(distanceMeters !== undefined ? { distanceMeters: deleteField() } : {}),
        ...(gpsAccuracyMeters !== undefined ? { gpsAccuracyMeters: deleteField() } : {}),
        // Server-written verified presence (distance and accuracy inside):
        // the owner may only remove it.
        ...(presence !== undefined ? { presence: deleteField() } : {}),
      });
    } catch {
      /* best-effort */
    }
    await deletePhotoSafe(photoURL);
    for (const u of gallery) await deletePhotoSafe(u);
  }

  await deleteWhere('leaderboard_entries', 'userId', uid);
  await deleteWhere('friend_requests', 'from', uid);
  await deleteWhere('friend_requests', 'to', uid);
  await deleteWhere('friend_edges', 'owner', uid);
  await deleteWhere('blocks', 'blockerUid', uid);
  await deleteWhere('pick_feedback', 'userId', uid);
  clearPickMarks(uid); // the on-device pick memory (pickMarks.js)
  clearSeen(uid); // the on-device "times shown" memory (maprRank/seenHistory.js)
  clearLocalPickFeedback(uid); // the device copy of taps and any still waiting to be sent (pickFeedback.js)
  await deleteWhere('planning_events', 'userId', uid);
  await deleteWhere('recommendation_log', 'userId', uid);
  // In-app notifications addressed to this account.
  await deleteWhere('notifications', 'uid', uid);

  // Streaks: a solo streak is streaks/{uid} (memberIds: [uid]); dual streaks
  // list this uid in memberIds. Rules let any member delete the doc.
  await deleteAll(await safeGetDocs('streaks', 'memberIds', 'array-contains', uid));

  // Mapr: projects this account owns (the list filters on memberUids, the
  // field firestore.rules checks). deleteProject detaches every chat in
  // them like the app's own Delete, so other members' chats aren't left
  // pointing at a missing project. The chats themselves stay: Mapr chats
  // are permanent (owner, 2026-11-23) and the rules refuse a delete.
  for (const d of (await safeGetDocs('mapr_projects', 'memberUids', 'array-contains', uid)).docs) {
    const project = { id: d.id, ...d.data() };
    if (project.ownerUid !== uid) continue;
    try {
      await deleteProject(uid, project);
    } catch {
      /* best-effort */
    }
  }

  // Group trips: delete the ones owned; leave the ones joined.
  for (const d of (await safeGetDocs('group_trips', 'memberUids', 'array-contains', uid)).docs) {
    const trip = d.data();
    try {
      if (trip.ownerUid === uid) {
        await deleteDoc(d.ref);
      } else {
        await updateDoc(d.ref, {
          memberUids: (trip.memberUids || []).filter((m) => m !== uid),
          [`memberNames.${uid}`]: deleteField(),
        });
      }
    } catch {
      /* best-effort */
    }
  }

  // Landmarks this account submitted (rules let the creator delete them).
  for (const d of (await safeGetDocs('custom_landmarks', 'createdBy', '==', uid)).docs) {
    const { images } = d.data();
    try {
      await deleteDoc(d.ref);
    } catch {
      continue;
    }
    for (const u of Array.isArray(images) ? images : []) await deletePhotoSafe(u);
  }

  // Itineraries this account shared by link (public copies).
  await deleteWhere('shared_itineraries', 'ownerUid', uid);

  // A place's public picture that was this account's photo (the photo itself
  // is deleted with the rest of its check-in and rating photos).
  await deleteAll(await safeGetDocs('community_photos', 'photoUid', '==', uid));

  if (username) {
    try {
      await deleteDoc(doc(db, 'usernames', username));
    } catch {
      /* best-effort */
    }
  }
  // Mapr's per-place scores (users/{uid}/place_scores). Subcollection docs
  // outlive users/{uid}, so each one is removed here.
  try {
    await deleteAll(await getDocs(collection(db, 'users', uid, 'place_scores')));
  } catch {
    /* best-effort */
  }
  // The taste score's history (users/{uid}/taste_history), same reason.
  try {
    await deleteAll(await getDocs(collection(db, 'users', uid, 'taste_history')));
  } catch {
    /* best-effort */
  }
  // Mapr's model doc for this user (NCF embedding, stagnation flag), written
  // by the nightly job (mapr_user_models/{uid}).
  try {
    await deleteDoc(doc(db, 'mapr_user_models', uid));
  } catch {
    /* best-effort */
  }
  // Favorite places and their notes (users/{uid}/favorites).
  try {
    await deleteAll(await getDocs(collection(db, 'users', uid, 'favorites')));
  } catch {
    /* best-effort */
  }
  // My Places (users/{uid}/private_places) and their photos
  // (private_place_photos/{uid}/{placeId}/...). Copies other people saved
  // are theirs and stay.
  try {
    const places = await getDocs(collection(db, 'users', uid, 'private_places'));
    for (const d of places.docs) {
      const path = d.data()?.photoPath;
      if (typeof path === 'string' && path.startsWith(`private_place_photos/${uid}/`)) await deletePhotoSafe(path);
    }
    await deleteAll(places);
  } catch {
    /* best-effort */
  }
  // The record of what this account reported (users/{uid}/my_reports).
  try {
    await deleteAll(await getDocs(collection(db, 'users', uid, 'my_reports')));
  } catch {
    /* best-effort */
  }
  // The daily open record (users/{uid}/open_days), same reason.
  try {
    await deleteAll(await getDocs(collection(db, 'users', uid, 'open_days')));
  } catch {
    /* best-effort */
  }
  // The owner-only private doc (email, home, location, push tokens) is a
  // subcollection doc, so deleting users/{uid} does not remove it.
  try {
    await deleteDoc(doc(db, 'users', uid, 'private', 'main'));
  } catch {
    /* best-effort */
  }
  // users/{uid} also holds push tokens, taste profile and itinerary data.
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch {
    /* best-effort */
  }
  return { serverWiped: false };
}

// Device-side leftovers of a deleted account: the cached profile (only when
// it is this account's) and every localStorage key carrying the uid
// (homeAddress.<uid>, tasteIntro.<uid>, landmarkhunters.onboarded.<uid>, ...).
// Run after deleteUser succeeds. Storage can be blocked, so never throws.
const PROFILE_CACHE_KEY = 'landmarkhunters.profile.v1';
export function clearLocalAccountStorage(uid) {
  if (!uid) return;
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    try {
      const cached = JSON.parse(ls.getItem(PROFILE_CACHE_KEY) || 'null');
      if (cached && cached.uid === uid) ls.removeItem(PROFILE_CACHE_KEY);
    } catch {
      /* unreadable cache -- leave it */
    }
    const doomed = [];
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && k.includes(uid)) doomed.push(k);
    }
    doomed.forEach((k) => ls.removeItem(k));
  } catch {
    /* blocked storage -- nothing to clean */
  }
}

// Sign-out leftovers (owner, 2026-11-29, App Store data-at-rest check): the
// home-address draft, the last GPS fix and this account's cached profile.
// Everything else stays: preferences, and anything still waiting to sync
// (the offline check-in outbox, pending pick feedback) sends on next sign-in.
// Storage can be blocked, so never throws.
// The saved trip copy (tripSnapshot.js) goes too: it holds favorite notes.
export const SIGN_OUT_KEYS = (uid) => [`homeAddress.${uid}`, 'lh-last-fix', tripSnapshotKey(uid)];
export function clearSensitiveLocalStorage(uid) {
  if (!uid) return;
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    SIGN_OUT_KEYS(uid).forEach((k) => ls.removeItem(k));
    try {
      const cached = JSON.parse(ls.getItem(PROFILE_CACHE_KEY) || 'null');
      if (cached && cached.uid === uid) ls.removeItem(PROFILE_CACHE_KEY);
    } catch {
      /* unreadable cache -- leave it */
    }
  } catch {
    /* blocked storage -- nothing to clean */
  }
}
