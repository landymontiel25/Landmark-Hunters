import { doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, serverTimestamp, runTransaction, increment, writeBatch } from 'firebase/firestore';
import { db, auth } from './firebase';

// In-app notifications -- the part of item i2 this project can actually
// ship right now. Real push (to a lock screen, app closed) needs Firebase
// Cloud Messaging enabled in the Firebase console plus, for iOS, Apple Push
// certificates that require the paid Apple Developer account (item a1,
// not done yet) -- neither is something this session can configure. This
// still gets the useful part in front of people today: a friend's
// submission getting approved shows up the next time they open the app.
// A notice to someone else always says who sent it (fromUid) and counts
// against the sender's 30-an-hour allowance (notify_gates/{uid}, bumped in
// the same transaction; firestore.rules checks both, anti-farming items 8
// and 9). A notice to yourself is a plain write.
export const NOTICE_WINDOW_MS = 60 * 60 * 1000;
export async function notifyUser(
  uid,
  { type, message, landmarkId = null, groupTripId = null, featureRequestId = null, bugReportId = null, maprProjectId = null, regionId = null, fromUid = null }
) {
  const me = auth?.currentUser?.uid || null;
  const data = {
    uid,
    type,
    message,
    landmarkId,
    groupTripId,
    featureRequestId,
    bugReportId,
    ...(maprProjectId ? { maprProjectId } : {}),
    ...(regionId ? { regionId } : {}),
    read: false,
    createdAt: serverTimestamp(),
  };
  if (!me || uid === me) {
    await addDoc(collection(db, 'notifications'), { ...data, ...(fromUid ? { fromUid } : {}) });
    return;
  }
  const gateRef = doc(db, 'notify_gates', me);
  const noticeRef = doc(collection(db, 'notifications'));
  await runTransaction(db, async (tx) => {
    const gate = await tx.get(gateRef);
    const start = gate.exists() ? gate.data().windowStart?.toMillis?.() : null;
    const fresh = !gate.exists() || !Number.isFinite(start) || Date.now() - start >= NOTICE_WINDOW_MS;
    // merge: a fresh hour keeps the day's invite count (sendInvite below).
    if (fresh) tx.set(gateRef, { windowStart: serverTimestamp(), count: 1, lastAt: serverTimestamp() }, { merge: true });
    else tx.update(gateRef, { count: increment(1), lastAt: serverTimestamp() });
    tx.set(noticeRef, { ...data, fromUid: me });
  });
}

// Invites and rating tags (security pass attack 7, 2026-12-18). Only to a
// friend, never from a guest, 20 a day per sender (invites and tags
// together, in notify_gates beside the hourly 30), and one invite a day to
// the same person (invite_pairs/{me}_{them}). firestore.rules checks all of
// it in the same write, and the words are fixed sentences built from stored
// names, never the sender's own text. These check first so the app can say
// why in plain words instead of a bare "permission denied".
export const INVITE_DAY_MAX = 20;
export const NOTICE_HOUR_MAX = 30;
export const INVITE_DAY_MS = 24 * 60 * 60 * 1000;
export const INVITE_DAY_LIMIT_MESSAGE = "You've sent the most invites for today. Try again tomorrow.";
export const INVITE_PAIR_LIMIT_MESSAGE = 'You already sent them an invite today. Try again tomorrow.';
export const INVITE_HOUR_LIMIT_MESSAGE = "You've sent a lot of invites this hour. Try again in a little while.";
export const INVITE_GUEST_MESSAGE = 'Create your account first, then invite friends.';
export const INVITE_FRIENDS_ONLY_MESSAGE = 'You can only invite friends. Send them a friend request first.';
export const groupInviteMessage = (tripName) => `You were invited to a group trip: ${tripName}`;
export const projectInviteMessage = (projectName) => `Shared a Mapr project with you: ${projectName}`;
export const ratingTagMessage = (username) => `@${username} tagged you in their rating.`;

function inviteError(message) {
  const e = new Error(message);
  e.userMessage = message;
  return e;
}
const msOf = (t) => (typeof t?.toMillis === 'function' ? t.toMillis() : null);

// One invite or tag, in one transaction: the day (and hour) allowance, the
// one-a-day-per-person stamp (unless `pair` is false, for tags), whatever
// `write(tx, extra)` adds (the trip or project change the invite is), and
// the notice. `read(tx)` runs first, before any write (Firestore's order),
// and its result goes to `write` and to `notice` when that is a function.
// A `notice` that comes back null sends nothing (the rest still writes).
export async function sendInvite(uid, notice, { pair = true, read, write } = {}) {
  const current = auth?.currentUser;
  if (!current) throw inviteError('Sign in to invite friends.');
  if (current.isAnonymous) throw inviteError(INVITE_GUEST_MESSAGE);
  const me = current.uid;
  const gateRef = doc(db, 'notify_gates', me);
  const pairRef = doc(db, 'invite_pairs', `${me}_${uid}`);
  const friendRef = doc(db, 'friend_edges', `${me}_${uid}`);
  const noticeRef = doc(collection(db, 'notifications'));
  await runTransaction(db, async (tx) => {
    const friend = await tx.get(friendRef);
    if (!friend.exists()) throw inviteError(INVITE_FRIENDS_ONLY_MESSAGE);
    const gate = await tx.get(gateRef);
    const lastPair = pair ? await tx.get(pairRef) : null;
    const extra = read ? await read(tx) : undefined;
    const now = Date.now();
    const g = gate.exists() ? gate.data() : {};
    const hourStart = msOf(g.windowStart);
    const freshHour = !Number.isFinite(hourStart) || now - hourStart >= NOTICE_WINDOW_MS;
    const dayStart = msOf(g.dayStart);
    const freshDay = !Number.isFinite(dayStart) || now - dayStart >= INVITE_DAY_MS;
    if (!freshDay && (g.dayCount || 0) >= INVITE_DAY_MAX) throw inviteError(INVITE_DAY_LIMIT_MESSAGE);
    const pairAt = lastPair?.exists() ? msOf(lastPair.data().lastAt) : null;
    if (Number.isFinite(pairAt) && now - pairAt < INVITE_DAY_MS) throw inviteError(INVITE_PAIR_LIMIT_MESSAGE);
    if (!freshHour && (g.count || 0) >= NOTICE_HOUR_MAX) throw inviteError(INVITE_HOUR_LIMIT_MESSAGE);
    const n = typeof notice === 'function' ? notice(extra) : notice;
    tx.set(
      gateRef,
      {
        ...(freshHour ? { windowStart: serverTimestamp(), count: 1 } : { count: increment(1) }),
        lastAt: serverTimestamp(),
        ...(freshDay ? { dayStart: serverTimestamp(), dayCount: 1 } : { dayCount: increment(1) }),
        dayLastAt: serverTimestamp(),
      },
      { merge: true }
    );
    if (pair) tx.set(pairRef, { from: me, to: uid, lastAt: serverTimestamp() });
    if (write) write(tx, extra);
    if (n) {
      tx.set(noticeRef, {
        uid,
        type: n.type,
        message: n.message,
        landmarkId: n.landmarkId ?? null,
        groupTripId: n.groupTripId ?? null,
        featureRequestId: null,
        bugReportId: null,
        ...(n.maprProjectId ? { maprProjectId: n.maprProjectId } : {}),
        ...(n.regionId ? { regionId: n.regionId } : {}),
        // A shared private place's copy (privatePlaces.js, 'place_share' only).
        ...(n.place ? { place: n.place } : {}),
        fromUid: me,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  });
}

// onError (optional) lets a screen tell "couldn't load" apart from "nothing
// here"; without it a failed read still reports an empty list, as before.
export function subscribeMyNotifications(uid, onData, onError) {
  // Single-field query (no composite index needed); sorted client-side,
  // same pattern as getLandmarkReviews/getUserCheckins.
  return onSnapshot(
    query(collection(db, 'notifications'), where('uid', '==', uid)),
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(rows.slice(0, 30));
    },
    (err) => (onError ? onError(err) : onData([]))
  );
}

export async function markNotificationRead(id) {
  await updateDoc(doc(db, 'notifications', id), { read: true });
}

// Opening the list marks what's in it read, all at once (owner, 2026-11-25:
// nobody should have to tap each one). One batched write per 450.
export async function markNotificationsRead(ids = []) {
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 450) {
    const batch = writeBatch(db);
    for (const id of list.slice(i, i + 450)) batch.update(doc(db, 'notifications', id), { read: true });
    await batch.commit();
  }
}

// Swipe a notice away (firestore.rules lets you delete your own). Undo puts
// the same document back under its id: a notice to yourself is a plain
// write, whoever sent it.
export async function deleteNotification(id) {
  await deleteDoc(doc(db, 'notifications', id));
}

export async function restoreNotification({ id, ...data }) {
  await setDoc(doc(db, 'notifications', id), data);
}
