import {
  doc,
  getDoc,
  getDocFromServer,
  waitForPendingWrites,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  getDocs,
  collection,
  query,
  where,
  writeBatch,
  runTransaction,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { settleWrite } from './offlineWrite';
import { syncMyReviewVisibility } from './reviews';
import { HOMETOWN_SHOWN_FIELD } from './hometownTrigger';
import { screenText } from './textFilter';

const PENDING_WRITES_WAIT_MS = 8000;
// An @handle (Edit Profile, owner 2026-12-08): 3 to 30 lowercase letters,
// numbers, _ or . (firestore.rules usernames/ checks the same). The app
// also turns down a dot at either end or two in a row, and Firestore's
// reserved __name__ ids.
export const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;
export const USERNAME_HINT = '3 to 30 characters: lowercase letters, numbers, _ or .';
export const DISPLAY_NAME_MAX = 30;
// A handle can change once every 30 days (users.usernameChangedAt, enforced
// in firestore.rules too). The first one is free and starts no clock.
export const USERNAME_COOLDOWN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeUsername(raw) {
  return (raw || '').trim().toLowerCase().replace(/^@/, '');
}

// '' when the name is fine, otherwise the reason, written for people.
// A first display name taken from the sign-in: one the word filter flags
// is saved as "Explorer" instead (firestore.rules refuses it).
export const safeFirstName = (name) => (screenText(name, 'displayName').verdict === 'ok' ? name : 'Explorer');

export function usernameProblem(name) {
  if (!USERNAME_RE.test(name)) return USERNAME_HINT;
  if (name.startsWith('.') || name.endsWith('.')) return "It can't start or end with a dot.";
  if (name.includes('..')) return "It can't have two dots in a row.";
  if (/^__.*__$/.test(name)) return "That one's reserved.";
  // The word filter (textFilter.js; firestore.rules usernames/ checks it too).
  const check = screenText(name, 'username');
  if (check.verdict !== 'ok') return 'Pick a different username. That one has words we don\'t allow.';
  return '';
}

function toMillis(v) {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' ? v : null;
}

// When a profile's handle can change again, or null when it can now.
export function usernameUnlockDate(profile, now = Date.now()) {
  if (!profile?.username) return null;
  const at = toMillis(profile.usernameChangedAt);
  if (at == null) return null;
  const unlock = at + USERNAME_COOLDOWN_DAYS * DAY_MS;
  return unlock > now ? new Date(unlock) : null;
}

export function formatUnlockDate(date) {
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// Our own validation errors are already written for people -- tagging them
// with userMessage lets friendlyError() show them as-is instead of falling
// back to a generic "Something went wrong".
function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

// users/{uid} is the PUBLIC profile -- any signed-in user can read it. What
// must not be public lives in the owner-only users/{uid}/private/main doc
// (see firestore.rules): email, home address/coords, last known location,
// push tokens. Everything here that reads or writes one of those goes
// through privateRef; the app's own profile reads (FriendsContext) merge it
// back in so screens still see myProfile.homeCoords and friends.
export const PRIVATE_PROFILE_FIELDS = ['email', 'homeAddress', 'homeCoords', 'lastKnownLocation', 'pushTokens', 'notificationPrefs'];
const privateRef = (uid) => doc(db, 'users', uid, 'private', 'main');

// Live subscription to your own private doc (never call it for anyone else's
// uid -- the rules deny it).
export function subscribeMyPrivateProfile(uid, onData, onError) {
  if (!db || !uid) return () => {};
  return onSnapshot(
    privateRef(uid),
    (snap) => onData(snap.exists() ? snap.data() : {}),
    (err) => onError?.(err)
  );
}

// An account made before the split still has its private fields on the
// public doc, where every signed-in user can read them. On the owner's next
// launch: copy them to the private doc (never over a value already there),
// then delete them from the public one -- and, since displayName used to
// default to the email address, replace one that IS the email. Safe to run
// every launch (no-ops once clean) and to retry (copy happens first).
const migratedPrivate = new Set();
export async function migratePrivateProfile(uid, pub, authEmail) {
  if (!db || !uid || !pub || migratedPrivate.has(uid)) return;
  const legacy = PRIVATE_PROFILE_FIELDS.filter((k) => pub[k] !== undefined);
  const email = (pub.email || authEmail || '').toLowerCase();
  const nameIsEmail = !!pub.displayName && !!email && pub.displayName.toLowerCase() === email;
  if (!legacy.length && !nameIsEmail) {
    migratedPrivate.add(uid);
    return;
  }
  migratedPrivate.add(uid);
  try {
    if (legacy.length) {
      const existing = await getDoc(privateRef(uid));
      const have = existing.exists() ? existing.data() : {};
      const copy = {};
      for (const k of legacy) {
        if (k === 'pushTokens') copy.pushTokens = { ...(pub.pushTokens || {}), ...(have.pushTokens || {}) };
        else if (have[k] === undefined) copy[k] = pub[k];
      }
      await setDoc(privateRef(uid), { ...copy, updatedAt: serverTimestamp() }, { merge: true });
    }
    const patch = {};
    for (const k of legacy) patch[k] = deleteField();
    if (nameIsEmail) patch.displayName = pub.username || email.split('@')[0] || 'Explorer';
    await updateDoc(doc(db, 'users', uid), patch);
  } catch (e) {
    migratedPrivate.delete(uid); // try again next launch
    throw e;
  }
}

// The admin account's uid, so a feature request / bug report can notify
// them (the admin's email is no longer searchable on public profiles).
// Falls back to the old email lookup until the admin has opened a build that
// publishes the pointer.
export async function publishAdminPointer(uid) {
  if (!db || !uid) return;
  await setDoc(doc(db, 'admin_pointer', 'current'), { uid, updatedAt: serverTimestamp() });
}
export async function findAdminUid(adminEmail) {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'admin_pointer', 'current'));
    if (snap.exists() && snap.data().uid) return snap.data().uid;
  } catch {
    /* fall through to the legacy lookup */
  }
  return (await findUserByEmail(adminEmail))?.uid || null;
}

// Signed in as someone other than `uid`? A test's firebase mock may have no
// `auth`, so reading it can throw: then nobody is signed in.
function isOtherUser(uid) {
  try {
    return auth?.currentUser?.uid !== uid;
  } catch {
    return true;
  }
}

// Another user's users/{uid} that the rules refuse to show: a pre-split
// profile still holding their email, home or last location (until their own
// app moves those to private/main, or the nightly privateProfileBackfill
// does). Reads as "no profile" (null) on every friend / follow / profile
// screen instead of an error. Your own doc never hits this.
function othersProfileDenied(uid, e) {
  return e?.code === 'permission-denied' && isOtherUser(uid);
}

export async function getUserProfile(uid) {
  if (!db || !uid) return null;
  const ref = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (e) {
    if (othersProfileDenied(uid, e)) return null;
    throw e;
  }
  // A fresh session writes to this doc at sign-in (touchLastActive,
  // upsertUserProfile) before the first read lands. With nothing cached yet,
  // getDoc then answers from those pending local merges alone -- a 5-field
  // doc, `fromCache` false -- and the caller took it for the real profile:
  // onboarding looked unfinished, so "Onboarding has been updated" was
  // re-sent (and its write to an existing notification denied) on every
  // sign-in. Let those writes land, then ask the server for the real thing;
  // if that fails or stalls, throw so the caller retries or falls back to its
  // cached copy instead of trusting this.
  if (snap.metadata?.hasPendingWrites) {
    let timer;
    await Promise.race([
      waitForPendingWrites(db),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Profile read timed out')), PENDING_WRITES_WAIT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    snap = await getDocFromServer(ref);
  }
  return snap.exists() ? snap.data() : null;
}

// Live subscription to your own users/{uid} doc. A one-shot getDoc fired
// the instant auth restores on app open can lose that race (and then
// nothing ever asks again); a listener can't -- Firestore re-syncs it on
// its own once auth/connection are ready, and pushes every later write
// (a taste baseline save, a username claim) the moment it lands, with no
// manual reload() needed anywhere. `onProfile(data, { fresh })` -- fresh is
// false only for a snapshot served purely from the local cache.
export function subscribeUserProfile(uid, onProfile, onError) {
  if (!db || !uid) return () => {};
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) return;
      onProfile(snap.data(), { fresh: !snap.metadata.fromCache });
    },
    (err) => onError?.(err)
  );
}

// Claim a unique username. `usernames/{name}` doubles as the uniqueness lock.
export const GUEST_USERNAME_MESSAGE = 'Create your account first, then pick a username.';
export async function claimUsername(user, rawName) {
  // A guest (anonymous, before sign-up) can't hold a username: the rules
  // refuse it (firestore.rules usernames, isGuest), so say why up front.
  if (user?.isAnonymous) throw userError(GUEST_USERNAME_MESSAGE);
  // The app shows handles as "@name", so a typed leading @ is dropped
  // (findUserByUsername does the same).
  const username = normalizeUsername(rawName);
  const problem = usernameProblem(username);
  if (problem) throw userError(problem);
  const unameRef = doc(db, 'usernames', username);
  const userRef = doc(db, 'users', user.uid);
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(unameRef);
    if (existing.exists() && existing.data().uid !== user.uid) {
      throw userError('That username is already taken.');
    }
    const me = await tx.get(userRef);
    const mine = me.exists() ? me.data() : {};
    const oldName = mine.username || null;
    const renaming = !!oldName && oldName !== username;
    // Once every 30 days (the rules refuse it sooner too).
    const unlock = renaming ? usernameUnlockDate(mine) : null;
    if (unlock) throw userError(`You can change this again on ${formatUnlockDate(unlock)}.`);
    tx.set(unameRef, { uid: user.uid });
    tx.set(
      userRef,
      {
        uid: user.uid,
        username,
        // A name set in Edit Profile stays; only a profile without one gets
        // a default (at most 30 characters, as the rules allow).
        ...(mine.displayName ? {} : { displayName: (user.displayName || username).slice(0, DISPLAY_NAME_MAX) }),
        // The first handle is free; a change starts the 30-day clock.
        ...(renaming ? { usernameChangedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    // An account without an email writes nothing here: firestore.rules only
    // accepts the sign-in email.
    if (user.email) tx.set(privateRef(user.uid), { email: user.email.toLowerCase(), updatedAt: serverTimestamp() }, { merge: true });
    if (oldName && oldName !== username) tx.delete(doc(db, 'usernames', oldName));
  });
  return username;
}

// Whether `name` is free for this account (unclaimed, or already yours).
export async function isUsernameAvailable(rawName, uid) {
  if (!db) return false;
  const snap = await getDoc(doc(db, 'usernames', normalizeUsername(rawName)));
  return !snap.exists() || snap.data()?.uid === uid;
}

// Up to `count` free handles close to a taken one, for Edit Profile's chips.
export function usernameVariations(name, seed = Date.now()) {
  const base = normalizeUsername(name).replace(/[^a-z0-9_.]/g, '').replace(/^\.+|\.+$/g, '').slice(0, 24) || 'hunter';
  const n2 = String(10 + (seed % 90));
  const n3 = String(100 + (Math.floor(seed / 90) % 900));
  const list = [`${base}_`, `${base}.${n2}`, `${base}${n3}`, `${base}_${n2}`, `the.${base}`, `${base}.travels`, `${base}.hunts`];
  return [...new Set(list.map((c) => c.slice(0, 30)))].filter((c) => !usernameProblem(c) && c !== base);
}
export async function suggestUsernames(name, uid, count = 3) {
  const picks = [];
  for (const candidate of usernameVariations(name)) {
    if (picks.length >= count) break;
    if (await isUsernameAvailable(candidate, uid).catch(() => false)) picks.push(candidate);
  }
  return picks;
}

export async function findUserByUsername(rawName) {
  if (!db) return null;
  const username = normalizeUsername(rawName);
  if (!username) return null;
  const unameSnap = await getDoc(doc(db, 'usernames', username));
  if (!unameSnap.exists()) return null;
  const otherUid = unameSnap.data().uid;
  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', otherUid));
  } catch (e) {
    if (othersProfileDenied(otherUid, e)) return null;
    throw e;
  }
  return userSnap.exists() ? userSnap.data() : null;
}

// Minimal searchable profile so friends can find each other by email.
export async function upsertUserProfile(user) {
  if (!db || !user) return;
  // displayName used to fall back to the full email address, which anyone
  // signed in could then read -- use its local part instead. Only a profile
  // without a name gets one: a name set in Edit Profile isn't put back to
  // the sign-in name on the next launch. If the read fails, the name waits.
  const ref = doc(db, 'users', user.uid);
  const existing = await getDoc(ref).catch(() => null);
  const needsName = !!existing && !(existing.exists() && existing.data()?.displayName);
  await setDoc(
    ref,
    {
      uid: user.uid,
      ...(needsName
        ? { displayName: safeFirstName((user.displayName || (user.email || '').split('@')[0] || 'Explorer').slice(0, DISPLAY_NAME_MAX)) }
        : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  // A guest (anonymous) account has no email yet (see claimUsername).
  if (!user.email) return;
  await setDoc(
    privateRef(user.uid),
    { email: user.email.toLowerCase(), updatedAt: serverTimestamp() },
    { merge: true }
  );
}

// Public: your reviews (comments, stars, photos) are visible to everyone.
// Private (default): only friends can see them -- matches the original
// friends-only photo rule this generalizes, now enforced in firestore.rules
// rather than just hidden client-side.
export async function setProfileVisibility(uid, isPublic) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { public: !!isPublic, updatedAt: serverTimestamp() }, { merge: true }));
  // Your reviews carry a copy of this for comment lists (see reviews.js).
  await syncMyReviewVisibility(uid, !!isPublic).catch(() => {});
}

// Turns off Mapr's on-device "you keep going here" habit prompt (see
// src/lib/habitTracking.js) -- defaults to on, so absence of this field
// means enabled.
export async function setHabitTrackingEnabled(uid, enabled) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { habitTrackingEnabled: !!enabled, updatedAt: serverTimestamp() }, { merge: true }));
}

// Whether Mapr keeps learning location even with the app closed (see
// src/lib/backgroundLocation.js + useBackgroundLocationSync.js) -- opt-in,
// asked once during onboarding and toggleable anytime from Settings.
// Defaults to off, unlike habit tracking, since this one asks for iOS's
// "Always" location permission rather than something already granted.
export async function setBackgroundLocationEnabled(uid, enabled) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { backgroundLocationEnabled: !!enabled, updatedAt: serverTimestamp() }, { merge: true }));
}

// Written by the background watcher itself (throttled -- see
// useBackgroundLocationSync.js), not by anything the user directly triggers.
// Lets Mapr Picks/plan-ai use a fresh location for someone who hasn't opened
// the app since arriving in a new city, instead of waiting for their next
// GPS fix inside the app.
export async function saveLastKnownLocation(uid, { lat, lng, accuracy, at }) {
  if (!db || !uid) return;
  await setDoc(
    privateRef(uid),
    { lastKnownLocation: { lat, lng, accuracy: accuracy ?? null, at: at || Date.now() }, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

// Whether this account wants push notifications at all -- opt-in, off by
// default, same reasoning as background location: turning it on means an
// OS permission prompt. Checked server-side by api/_lib/push.js before it
// bothers sending anything (see usePushNotificationsSync.js).
export async function setPushNotificationsEnabled(uid, enabled) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { pushNotificationsEnabled: !!enabled, updatedAt: serverTimestamp() }, { merge: true }));
}

// One entry per device that's ever registered, keyed by its own FCM token --
// re-registering the same device overwrites its own entry (idempotent), and
// a dead token can be dropped by key alone (see sendPushToUser in
// api/_lib/push.js) without touching any other device's.
export async function savePushToken(uid, token, platform) {
  if (!db || !uid || !token) return;
  await setDoc(
    privateRef(uid),
    { pushTokens: { [token]: { platform, updatedAt: serverTimestamp() } }, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function removePushToken(uid, token) {
  if (!db || !uid || !token) return;
  // The public doc too: a not-yet-migrated account still has it there.
  const results = await Promise.allSettled([
    updateDoc(privateRef(uid), { [`pushTokens.${token}`]: deleteField() }),
    updateDoc(doc(db, 'users', uid), { [`pushTokens.${token}`]: deleteField() }),
  ]);
  if (results.every((r) => r.status === 'rejected')) throw results[0].reason;
}

// The free-text "tell Mapr what you already love" blurb -- optional, set at
// onboarding (its notes step) or anytime after from Settings. Same
// users/{uid} doc getUserProfile already reads, so it's available for free
// via FriendsContext's myProfile once saved. Fed to the AI verbatim (see
// api/plan-ai.js's TASTE INTRO section) rather than
// parsed into categories -- "I love racing, steak, pickleball, the boat...
// I like fancy things" is exactly the kind of free-form context an LLM
// reads better than any keyword list could.
export async function saveTasteIntro(uid, text) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { tasteIntro: (text || '').trim().slice(0, 2000), updatedAt: serverTimestamp() }, { merge: true }));
}

// Answer to "You really love [tag]. Want us to lean more into it?" (see
// TagCapPrompt). One answer per tag, applied in every region. Either answer
// is stored, which is what stops it asking again.
export async function answerTagCapPrompt(uid, tag, answer, note) {
  if (!db || !uid || !tag) return;
  const text = (note || '').trim().slice(0, 500);
  await setDoc(
    doc(db, 'users', uid),
    {
      capAnswers: { [tag]: answer === 'yes' ? 'yes' : 'no' },
      ...(text ? { capNotes: { [tag]: text } } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// One-time replay of ratings saved before the current tag-score version.
// Replaces the maps whole (updateDoc, not a deep merge) since the replay
// covers every review the user has.
export async function saveRebuiltTagScores(uid, { tagScores, tagScoresAt, tagCounts }, version) {
  if (!db || !uid) return;
  await updateDoc(doc(db, 'users', uid), { tagScores, tagScoresAt, tagCounts, tagScoresVersion: version });
}

// Marks Mapr Picks as seen today, so a later day can count them as ignored
// if the user never went (see settleShownPicks in tagScores.js).
export async function recordShownPicks(uid, picks, today) {
  if (!db || !uid || !picks.length) return;
  const picksShown = {};
  for (const p of picks) (picksShown[p.region] ||= {})[p.id] = today;
  await setDoc(doc(db, 'users', uid), { picksShown }, { merge: true });
}

// Writes settleShownPicks' result: both ignore maps replaced whole, plus a
// small tag-score nudge for any pick ignored IGNORE_LIMIT times.
export async function saveSettledPicks(uid, { picksShown, timesShownNotVisited, scorePatches }) {
  if (!db || !uid) return;
  const update = { picksShown, timesShownNotVisited };
  for (const { region, tag, value, at } of scorePatches) {
    update[`tagScores.${region}.${tag}`] = value;
    update[`tagScoresAt.${region}.${tag}`] = at;
  }
  await updateDoc(doc(db, 'users', uid), update);
}

// The structured like/dislike answers from TasteNudgeCard -- separate from
// the free-text tasteIntro above so re-editing it (see TasteProfileCard's
// Edit button) cleanly REPLACES the old picks instead of appending onto a
// growing sentence. { [categoryId]: { [example]: 'like' | 'dislike' } };
// setDoc with merge:true replaces this whole field's value (it's a single
// top-level key), so an edit-and-resubmit never leaves stale picks behind.
// categoryNotes ({ [categoryId]: string }) is the per-category "Comment"
// field next to each question -- e.g. "no pepper on my steak" under Food --
// same replace-on-resubmit behavior as baseline itself.
export async function saveTasteBaseline(uid, { baseline, notes, categoryNotes }) {
  if (!db || !uid) return;
  await setDoc(
    doc(db, 'users', uid),
    {
      tasteBaseline: baseline || {},
      tasteBaselineNotes: (notes || '').trim().slice(0, 2000),
      tasteBaselineCategoryNotes: categoryNotes || {},
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Home address + coords, used to zero out points for check-ins within
// HOME_RADIUS_METERS (see src/lib/leaderboard.js) -- also closes the
// self-submitted-landmark-near-home exploit. Same users/{uid} doc
// getUserProfile already reads, so it's available for free via
// FriendsContext's myProfile once saved.
export async function saveHomeLocation(uid, { address, lat, lng }) {
  if (!db || !uid) return;
  await setDoc(
    privateRef(uid),
    { homeAddress: address || '', homeCoords: { lat, lng }, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

// Stamps when this account was last seen. Written once per session (on
// auth), not per action -- enough to answer "did they come back within 30
// days?" for the retention-by-ratings-count analysis without write spam.
export async function touchLastActive(uid) {
  if (!db || !uid) return;
  await setDoc(doc(db, 'users', uid), { lastActiveAt: serverTimestamp() }, { merge: true });
}

// Marks the Hometown Transition as shown for good, the moment its real-app
// trigger fires (see HometownTransitionGate.jsx) -- same users/{uid} doc
// getUserProfile/subscribeUserProfile already read, so it gates the next
// launch too, alongside the localStorage key (hometownTrigger.js's
// hometownSeenKey) a caller sets on the same device right away.
export async function markHometownShown(uid) {
  if (!db || !uid) return;
  await settleWrite(setDoc(doc(db, 'users', uid), { [HOMETOWN_SHOWN_FIELD]: serverTimestamp() }, { merge: true }));
}

export async function findUserByEmail(email) {
  if (!db) return null;
  const e = (email || '').trim().toLowerCase();
  if (!e) return null;
  // The rules refuse this query now (users docs still holding an email
  // can't be read by others), so it only answers null. Kept for
  // findAdminUid's old fallback until that goes.
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('email', '==', e)));
    return snap.docs[0]?.data() || null;
  } catch {
    return null;
  }
}

// Have I already sent toUid a request? A direct getDoc on the deterministic
// friend_requests/{fromUid}_{toUid} id would throw permission-denied when the
// doc doesn't exist yet (rules can't tell "not found" from "not yours" on a
// null resource), so this queries by "from" instead -- list rules evaluate
// per returned (i.e. existing) document, sidestepping that.
export async function hasPendingRequestTo(fromUid, toUid) {
  if (!db || !fromUid || !toUid) return false;
  const snap = await getDocs(query(collection(db, 'friend_requests'), where('from', '==', fromUid)));
  return snap.docs.some((d) => d.data().to === toUid);
}

// Are we friends? Your own half of the friendship (friend_edges/{me}_{them})
// is the one firestore.rules checks before an invite or a tag.
export async function isFriend(uid, otherUid) {
  if (!db || !uid || !otherUid) return false;
  const snap = await getDoc(doc(db, 'friend_edges', `${uid}_${otherUid}`));
  return snap.exists();
}

export async function sendFriendRequest(fromUser, toUser) {
  if (fromUser.uid === toUser.uid) throw userError("That's your own account.");
  const edge = await getDoc(doc(db, 'friend_edges', `${fromUser.uid}_${toUser.uid}`));
  if (edge.exists()) throw userError('You two are already friends.');
  // They already asked you: a second, crossing request would leave one of
  // the two stuck pending forever after the other is accepted.
  const theirs = await getDocs(query(collection(db, 'friend_requests'), where('to', '==', fromUser.uid)));
  if (theirs.docs.some((d) => d.data().from === toUser.uid)) {
    throw userError(`@${toUser.username || toUser.displayName || 'They'} already sent you a request. Accept it under Requests.`);
  }
  // Re-sending over your own pending request would be an update, which the
  // rules don't allow -- it surfaced as a generic "couldn't send" error.
  if (await hasPendingRequestTo(fromUser.uid, toUser.uid)) {
    throw userError(`You already sent @${toUser.username || toUser.displayName || 'them'} a request -- waiting on them to accept.`);
  }
  await settleWrite(setDoc(doc(db, 'friend_requests', `${fromUser.uid}_${toUser.uid}`), {
    from: fromUser.uid,
    // Never the full email (the recipient would see it) and never undefined
    // (Firestore rejects it) -- same fallbacks as upsertUserProfile.
    fromName: fromUser.username || fromUser.displayName || (fromUser.email || '').split('@')[0] || 'Explorer',
    to: toUser.uid,
    toName: toUser.username || toUser.displayName || 'Explorer',
    status: 'pending',
    createdAt: serverTimestamp(),
  }));
}

export async function listIncomingRequests(uid) {
  // Single-field query (no composite index). Accepted/declined requests are
  // deleted, so everything addressed to you is a pending request.
  const snap = await getDocs(query(collection(db, 'friend_requests'), where('to', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// A request's doc id is deterministic (from_to), so a re-sent request after a
// decline reuses the same id. Screens that hide "just answered" requests key
// on this instead, so the new request isn't swallowed by the old answer.
export function requestKey(req) {
  const t = req?.createdAt;
  const stamp = t?.seconds != null ? `${t.seconds}.${t.nanoseconds ?? 0}` : '';
  return `${req?.id}|${stamp}`;
}

export async function acceptRequest(req) {
  const batch = writeBatch(db);
  // Two directed edges so each user can query their own friends.
  batch.set(doc(db, 'friend_edges', `${req.to}_${req.from}`), {
    owner: req.to,
    friend: req.from,
    friendName: req.fromName,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'friend_edges', `${req.from}_${req.to}`), {
    owner: req.from,
    friend: req.to,
    friendName: req.toName,
    createdAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'friend_requests', req.id));
  await settleWrite(batch.commit());
}

export async function declineRequest(req) {
  await settleWrite(deleteDoc(doc(db, 'friend_requests', req.id)));
}

const prunedEdges = new Set();

export async function listFriends(uid) {
  const snap = await getDocs(query(collection(db, 'friend_edges'), where('owner', '==', uid)));
  const edges = snap.docs.map((d) => d.data());
  // An edge's friendName is the handle at the moment the request was
  // accepted; a friend who changed their username since would otherwise
  // keep showing under the old (now unsearchable) name everywhere friends
  // are listed. Prefer the live username, fall back to the stored one.
  const live = await Promise.allSettled(edges.map((e) => getDoc(doc(db, 'users', e.friend))));
  const out = [];
  edges.forEach((e, i) => {
    const r = live[i];
    // A friend who deleted their account: their half of the friendship (the
    // edge you own) can't be removed by them -- firestore.rules only lets an
    // owner delete their own edge -- so it would list a ghost forever. Drop it
    // from the list and clear your own half. Only on a real "no such user"
    // answer from the server, never a failed read or a cache-only miss.
    if (r.status === 'fulfilled' && r.value?.exists?.() === false && !r.value?.metadata?.fromCache) {
      // Once per edge: listFriends runs from several places at once, and a
      // second delete of an already-deleted doc is a (harmless) permission-denied.
      const edgeId = `${e.owner}_${e.friend}`;
      if (!prunedEdges.has(edgeId)) {
        prunedEdges.add(edgeId);
        deleteDoc(doc(db, 'friend_edges', edgeId)).catch(() => {});
      }
      return;
    }
    const username = r.status === 'fulfilled' && r.value?.exists?.() ? r.value.data()?.username : null;
    out.push(username ? { ...e, friendName: username } : e);
  });
  return out;
}
