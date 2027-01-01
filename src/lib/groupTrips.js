import {
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  collection,
  query,
  where,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  deleteField,
  writeBatch,
  runTransaction,
  getDocsFromServer,
} from 'firebase/firestore';
import { db } from './firebase';
import { sendInvite, groupInviteMessage } from './notifications';
import { privateGroupStop, isPrivateGroupStop, PRIVATE_SHARED_MAX } from './privatePlaces';
import { screenText, textRefused } from './textFilter';

// firestore.rules caps memberUids at 25 (owner included).
export const MAX_GROUP_MEMBERS = 25;
function fullError() {
  const e = new Error(`A group trip can have up to ${MAX_GROUP_MEMBERS} people, including you.`);
  e.userMessage = e.message;
  return e;
}

// A trip a few friends build together (item i6): one shared landmark list,
// visible and editable by every member. Any member can rename it, edit the
// shared lists and invite friends; only the owner can remove members (see
// firestore.rules).
//
// Invite and accept (anti-farming item 8, owner 2026-11-23): nobody is put
// in a trip by someone else any more. An invited friend is listed in
// invitedUids, sees the trip under "Trip invitations", and joins only by
// accepting (acceptGroupInvite).
//
// initialMembers ({ uid, name }[]) lets the owner invite friends while
// creating the trip -- e.g. from Trip Setup's friend picker. The first one
// goes in the same write as the trip (so "turn this into a group trip with
// @friend" either fully happens or not at all); the rest are invited one
// by one right after, the way addGroupMember does (security pass attack 7,
// 2026-12-18: firestore.rules lets a write invite one friend, inside the
// daily allowance). An invite after the first that is refused (say the
// day's 20 are used up) doesn't undo the trip: onInviteError(member, err)
// hears about it.
// Firestore refuses a write holding `undefined` anywhere (a member with no
// name yet, a place with no address), failing the whole create. A missing
// name is stored as null (shown as "A traveler"); a place's undefined fields
// are left out, so the stored map still equals the one passed in.
const nameOrNull = (n) => (n === undefined ? null : n);
export const cleanPlace = (p) => Object.fromEntries(Object.entries(p || {}).filter(([, v]) => v !== undefined));
// A private place (My Places, private: true) is yours alone: it never goes
// into a group trip, which every member reads, through createGroupTrip or
// addGroupPlace. Its creator can put one on a trip on purpose with
// addPrivateGroupStop, which shares the place with the members too.
const notPrivate = (p) => !p?.private;

// A trip's name reaches every member and invite: the word filter's block
// tier (textFilter.js; firestore.rules checks it too).
function checkTripName(name) {
  const v = screenText(String(name || ''), 'groupName');
  if (v.verdict === 'block') throw textRefused(v);
}

export async function createGroupTrip({ ownerUid, ownerName, name, regionId, landmarkIds = [], places = [], initialMembers = [], onInviteError }) {
  if (1 + initialMembers.length > MAX_GROUP_MEMBERS) throw fullError();
  checkTripName(name);
  const data = {
    ownerUid,
    name,
    regionId,
    memberUids: [ownerUid],
    memberNames: { [ownerUid]: nameOrNull(ownerName) },
    invitedUids: [],
    invitedNames: {},
    landmarkIds,
    places: places.filter(notPrivate).map(cleanPlace),
    createdAt: serverTimestamp(),
  };
  const [first, ...rest] = initialMembers;
  if (!first) return (await addDoc(collection(db, 'group_trips'), data)).id;
  const ref = doc(collection(db, 'group_trips'));
  await sendInvite(first.uid, { type: 'group_invite', message: groupInviteMessage(name), groupTripId: ref.id }, {
    write: (tx) => tx.set(ref, { ...data, invitedUids: [first.uid], invitedNames: { [first.uid]: nameOrNull(first.name) } }),
  });
  // One at a time: they share the sender's allowance doc.
  const invited = [first.uid];
  for (const m of rest) {
    try {
      await addGroupMember({ id: ref.id, name, memberUids: [ownerUid], invitedUids: invited }, m.uid, m.name);
      invited.push(m.uid);
    } catch (e) {
      onInviteError?.(m, e);
    }
  }
  return ref.id;
}

// onData(null) = no such trip. onError gets the Firestore error -- note a
// trip you're not a member of (or one that was deleted) reads back as
// permission-denied, since the rules can't tell those two apart for you.
export function subscribeGroupTrip(tripId, onData, onError) {
  if (!db) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'group_trips', tripId),
    (snap) => onData(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    (err) => onError?.(err)
  );
}

export async function listMyGroupTrips(uid) {
  if (!db || !uid) return [];
  const snap = await getDocs(query(collection(db, 'group_trips'), where('memberUids', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Trips you've been invited to and haven't answered yet.
export async function listMyGroupInvites(uid) {
  if (!db || !uid) return [];
  const snap = await getDocs(query(collection(db, 'group_trips'), where('invitedUids', 'array-contains', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Joins a trip you were invited to: off the invite list, onto the members,
// in one write (the rules check both halves together).
export async function acceptGroupInvite(trip, uid, name) {
  if ((trip.memberUids || []).length >= MAX_GROUP_MEMBERS) throw fullError();
  await updateDoc(doc(db, 'group_trips', trip.id), {
    invitedUids: arrayRemove(uid),
    [`invitedNames.${uid}`]: deleteField(),
    memberUids: arrayUnion(uid),
    [`memberNames.${uid}`]: nameOrNull(name),
  });
}

export async function declineGroupInvite(trip, uid) {
  await updateDoc(doc(db, 'group_trips', trip.id), {
    invitedUids: arrayRemove(uid),
    [`invitedNames.${uid}`]: deleteField(),
  });
}

// `add` says which way to flip it (defaults to the opposite of what `trip`
// shows). arrayUnion/arrayRemove rather than writing the whole list, so two
// members ticking different landmarks at once don't overwrite each other,
// and a retry after a failure can't undo someone else's change.
export async function toggleGroupLandmark(trip, landmarkId, add = !(trip.landmarkIds || []).includes(landmarkId)) {
  await updateDoc(doc(db, 'group_trips', trip.id), {
    landmarkIds: add ? arrayUnion(landmarkId) : arrayRemove(landmarkId),
  });
}

// Select all / clear all in one write -- same arrayUnion/arrayRemove
// reasoning as the single toggle above.
export async function setGroupLandmarks(trip, landmarkIds, add) {
  if (!landmarkIds.length) return;
  await updateDoc(doc(db, 'group_trips', trip.id), {
    landmarkIds: add ? arrayUnion(...landmarkIds) : arrayRemove(...landmarkIds),
  });
}

// A drag reorder (see useDragReorder.js) needs the whole new order written
// at once, unlike the toggle/select-all above -- arrayUnion/arrayRemove
// only add or drop entries, they can't rearrange the ones already there.
// Two members dragging at the same moment can race and one write wins;
// acceptable here since a reorder is a personal convenience, not data
// that must never be lost the way a landmark selection is.
// The route only shows this city's catalog stops, so a reorder built from it
// would drop every other id on the trip (custom landmarks, ones that don't
// render). Keeps those, after the new order, except ids in `removed` (ones
// the user just unticked and whose removal is still saving).
export function withUnshownIds(orderedIds, currentIds, removed = () => false) {
  const shown = new Set(orderedIds);
  return [...orderedIds, ...(currentIds || []).filter((id) => !shown.has(id) && !removed(id))];
}

export async function reorderGroupLandmarks(trip, orderedIds) {
  await updateDoc(doc(db, 'group_trips', trip.id), { landmarkIds: orderedIds });
}

// Invites a friend (they join when they accept). Named for what it did
// before invites existed; callers say "Invited". The invite, its notice and
// the sender's allowances are one write (sendInvite; firestore.rules checks
// them together), so a refused invite throws with a plain-words userMessage
// ("You've sent the most invites for today...") instead of half-happening.
// The notice names the trip as it's stored right now (read in the same
// transaction), since the rules compare the words to it.
export async function addGroupMember(trip, memberUid, memberName) {
  if ((trip.memberUids || []).includes(memberUid) || (trip.invitedUids || []).includes(memberUid)) return;
  if ((trip.memberUids || []).length + (trip.invitedUids || []).length >= MAX_GROUP_MEMBERS) throw fullError();
  const ref = doc(db, 'group_trips', trip.id);
  await sendInvite(memberUid, (stored) => ({ type: 'group_invite', message: groupInviteMessage(stored?.name ?? trip.name), groupTripId: trip.id }), {
    read: async (tx) => {
      const snap = await tx.get(ref);
      return snap.exists() ? snap.data() : null;
    },
    write: (tx) =>
      tx.update(ref, {
        invitedUids: arrayUnion(memberUid),
        [`invitedNames.${memberUid}`]: nameOrNull(memberName),
      }),
  });
}

// arrayRemove/deleteField rather than writing this screen's copy of the
// lists back: someone another member invited a moment ago (not in that copy
// yet) would otherwise be dropped too.
export async function removeGroupMember(trip, memberUid) {
  await updateDoc(doc(db, 'group_trips', trip.id), {
    memberUids: arrayRemove(memberUid),
    [`memberNames.${memberUid}`]: deleteField(),
  });
}

export async function deleteGroupTrip(tripId) {
  await deleteDoc(doc(db, 'group_trips', tripId));
}

export async function renameGroupTrip(trip, name) {
  const clean = String(name || '').trim().slice(0, 80);
  if (!clean || clean === trip.name) return;
  checkTripName(clean);
  await updateDoc(doc(db, 'group_trips', trip.id), { name: clean });
}

// Real places Mapr found on the web (not in the catalog), shared with the
// whole trip. place: { id, name, address, lat, lng, url }
export async function addGroupPlace(trip, place) {
  if (!notPrivate(place)) return;
  if ((trip.places || []).some((p) => p.id === place.id)) return;
  await updateDoc(doc(db, 'group_trips', trip.id), { places: arrayUnion(cleanPlace(place)) });
}

export async function removeGroupPlace(trip, placeId) {
  const place = (trip.places || []).find((p) => p.id === placeId);
  if (!place) return;
  await updateDoc(doc(db, 'group_trips', trip.id), { places: arrayRemove(place) });
}

// One of your own My Places as a stop on the trip (2027-01-01): the stop
// ({ id: 'private:{you}:{placeId}', private, ownerUid, placeId, name, lat,
// lng, kind }) and every current member added to the place's sharedWith,
// in one write (firestore.rules checks the stop's shape and that the
// members can read the place). Members check in and rate on their own copy
// (privatePlaces.saveGroupStopCopy); only you edit the place.
export async function addPrivateGroupStop(trip, uid, place) {
  if (!db || !uid || !place?.id || !(trip.memberUids || []).includes(uid)) throw privateStopError();
  const stop = privateGroupStop(uid, place);
  const already = Array.isArray(place.sharedWith) ? place.sharedWith : [];
  const members = (trip.memberUids || []).filter((m) => m !== uid && !already.includes(m));
  if (already.length + members.length > PRIVATE_SHARED_MAX) throw privateStopError(`A place can be shared with up to ${PRIVATE_SHARED_MAX} people.`);
  const onTrip = (trip.places || []).some((p) => p.id === stop.id);
  const batch = writeBatch(db);
  if (members.length) {
    // tripSharedWith: they have it through a trip, so the creator's sync
    // can take it back when they're on no trip with it any more.
    batch.update(doc(db, 'users', uid, 'private_places', place.id), {
      sharedWith: arrayUnion(...members),
      tripSharedWith: arrayUnion(...members),
      updatedAt: serverTimestamp(),
    });
  }
  if (!onTrip) batch.update(doc(db, 'group_trips', trip.id), { places: arrayUnion(stop) });
  if (!members.length && onTrip) return stop;
  await batch.commit();
  return stop;
}
function privateStopError(message = 'Could not add that place to the trip.') {
  const e = new Error(message);
  e.userMessage = message;
  return e;
}

// Who reads each of your places through a group trip, kept right (only
// you write your places, so this runs from your client: GroupTrip and My
// Places call it on load, GroupTrip after you take a stop off). For each of
// your places that is a stop on one of `trips` (every group trip you're
// on), or that was shared through one before: members of those trips who
// can't read it yet are added (sharedWith and tripSharedWith), and anyone
// on tripSharedWith who is on none of them any more (left, removed, the
// stop or the trip gone) comes off both. A direct share (sharePlaceWith)
// is never taken away here. Removals always go through; adds only up to
// the 50-reader cap. arrayRemove then arrayUnion, so a share made at the
// same moment isn't overwritten. `trips` must be the complete, confirmed
// list (syncMyPrivateStopSharing reads it from the server): a partial one
// would take access away. -> places changed.
export async function syncPrivateStopSharing(trips, uid, myPlaces) {
  if (!db || !uid) return 0;
  const list = (Array.isArray(trips) ? trips : [trips]).filter(Boolean);
  const wanted = new Map();
  for (const t of list) {
    if (!(t.memberUids || []).includes(uid)) continue;
    for (const stop of (t.places || []).filter((s) => isPrivateGroupStop(s) && s.ownerUid === uid)) {
      const set = wanted.get(stop.placeId) || new Set();
      (t.memberUids || []).filter((m) => m !== uid).forEach((m) => set.add(m));
      wanted.set(stop.placeId, set);
    }
  }
  let n = 0;
  for (const place of myPlaces || []) {
    if (!place?.id || place.sharedFrom) continue;
    const want = wanted.get(place.id) || new Set();
    const shared = Array.isArray(place.sharedWith) ? place.sharedWith : [];
    const viaTrip = Array.isArray(place.tripSharedWith) ? place.tripSharedWith : [];
    if (!want.size && !viaTrip.length) continue;
    const drop = viaTrip.filter((m) => !want.has(m));
    const room = PRIVATE_SHARED_MAX - (shared.length - drop.length);
    const add = [...want].filter((m) => !shared.includes(m)).slice(0, Math.max(0, room));
    if (!drop.length && !add.length) continue;
    const ref = doc(db, 'users', uid, 'private_places', place.id);
    if (drop.length) await updateDoc(ref, { sharedWith: arrayRemove(...drop), tripSharedWith: arrayRemove(...drop), updatedAt: serverTimestamp() });
    if (add.length) await updateDoc(ref, { sharedWith: arrayUnion(...add), tripSharedWith: arrayUnion(...add), updatedAt: serverTimestamp() });
    n++;
  }
  return n;
}

// The same, for every group trip you're on and every place of yours, both
// read from the server (never a cached or failed read: that could look
// like "on no trip" and take access away). Throws when it can't read them;
// callers then skip it until next time.
export async function syncMyPrivateStopSharing(uid) {
  if (!db || !uid) return 0;
  const [tripSnap, placeSnap] = await Promise.all([
    getDocsFromServer(query(collection(db, 'group_trips'), where('memberUids', 'array-contains', uid))),
    getDocsFromServer(collection(db, 'users', uid, 'private_places')),
  ]);
  const trips = tripSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const places = placeSnap.docs.map((d) => ({ ...d.data(), id: d.id }));
  return syncPrivateStopSharing(trips, uid, places);
}

// Takes a stop off a trip by its id, re-reading the trip in a transaction
// (the stop stored there may have a newer name or point than the copy on
// screen, which removeGroupPlace's arrayRemove would then miss).
// -> true only if the stop was there and is now gone.
export async function removeGroupStopById(tripId, stopId) {
  if (!db || !tripId || !stopId) return false;
  const ref = doc(db, 'group_trips', tripId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const places = snap.data().places || [];
    if (!places.some((s) => s?.id === stopId)) return false;
    tx.update(ref, { places: places.filter((s) => s?.id !== stopId) });
    return true;
  });
}

// After you rename or move one of your places: its stop on each of your
// group trips takes the new name, point and category, so the trip's own
// list (and View in Map) shows them too. Best effort per trip (the rules
// refuse it while a member can't read the place yet; members' screens
// prefer the live place anyway). `place`: the place as it is now.
export async function refreshPrivateStopsOnTrips(uid, place, trips = null) {
  if (!db || !uid || !place?.id) return 0;
  const next = privateGroupStop(uid, place);
  const list = trips || (await listMyGroupTrips(uid).catch(() => []));
  let n = 0;
  for (const t of list) {
    const old = (t.places || []).find((s) => s?.id === next.id);
    if (!old || (old.name === next.name && old.lat === next.lat && old.lng === next.lng && old.kind === next.kind)) continue;
    const ref = doc(db, 'group_trips', t.id);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const places = snap.data().places || [];
        if (!places.some((s) => s?.id === next.id)) return;
        tx.update(ref, { places: places.map((s) => (s?.id === next.id ? next : s)) });
      });
      n++;
    } catch {
      // Refused or offline: members still read the live place.
    }
  }
  return n;
}
