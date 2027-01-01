import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  collection,
  collectionGroup,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import { db } from './firebase';
import { geocodeLocation } from './geocode';
import { distanceMeters, nearestAttributableRegionId } from './geo';
import { filterTipText } from './tipFilter';
import { sendInvite } from './notifications';

// My Places (owner, 2026-12-31): places only you can see, like the hotel
// you're staying at, a restaurant, a bar, or a hidden gem that isn't a
// landmark. One doc per place at users/{uid}/private_places/{placeId},
// readable and writable only by you (firestore.rules), so it follows you
// across devices. A private place is never a landmark: it never goes into
// the catalog, search, anyone else's map, check-ins or a leaderboard.
// A visit here is yours alone: it pays 0 points and never writes to
// checkins.
//
// Sharing (2027-01-01): the creator may list in-app users in the doc's
// sharedWith (at most PRIVATE_SHARED_MAX uids). Each one can read that doc
// live while listed (firestore.rules), found with a collection group query
// (subscribeSharedWithMe), and never write it. A recipient who saves it
// gets their own copy at users/{them}/private_places/sv_{creatorUid}_{placeId}
// (privateCopyId): one id per origin, so saving again updates that copy
// instead of adding a second. Their rating and visits live on their copy.
// Unsharing or deleting the creator's doc ends the live read; saved copies
// stay. A friend is told with a 'place_share' notice (friends only).
// tripSharedWith: the uids in sharedWith who got it only through a group
// trip stop (groupTrips.addPrivateGroupStop); the creator's sync takes
// them off again when they're on no trip with that stop any more. A direct
// share (sharePlaceWith) takes a uid off tripSharedWith, so it stays.

export const PRIVATE_NAME_MAX = 120;
export const PRIVATE_ADDRESS_MAX = 300;
export const PRIVATE_NOTE_MAX = 500;
export const PRIVATE_DESCRIPTION_MAX = 1000;
// firestore.rules caps sharedWith at this many uids.
export const PRIVATE_SHARED_MAX = 50;
// A new place this close to one of yours with the same name is that place.
export const PRIVATE_DEDUPE_METERS = 40;
export const PRIVATE_SOURCES = ['gps', 'address', 'shared', 'pin'];
export const PRIVATE_VISITS_MAX = 200;
// Within this of the place, "Check in" logs a private visit.
export const PRIVATE_CHECKIN_METERS = 150;

export const PRIVATE_PLACE_KINDS = [
  { id: 'hotel', label: 'Hotel', icon: '\u{1F3E8}' },
  { id: 'restaurant', label: 'Restaurant', icon: '\u{1F37D}\u{FE0F}' },
  { id: 'cafe', label: 'Cafe', icon: '\u{2615}' },
  { id: 'bar', label: 'Bar', icon: '\u{1F378}' },
  { id: 'nightlife', label: 'Nightlife', icon: '\u{1F3B6}' },
  { id: 'attraction', label: 'Attraction', icon: '\u{1F3A1}' },
  { id: 'art-culture', label: 'Art & culture', icon: '\u{1F3A8}' },
  { id: 'nature', label: 'Nature', icon: '\u{1F333}' },
  { id: 'shopping', label: 'Shopping', icon: '\u{1F6CD}\u{FE0F}' },
  { id: 'hidden-gem', label: 'Hidden gem', icon: '\u{1F48E}' },
  { id: 'other', label: 'Other', icon: '\u{1F4CD}' },
];
// 'other' stays last (kindOf falls back to it). Keep in step with
// privatePlaceKind in firestore.rules.
const KIND_IDS = new Set(PRIVATE_PLACE_KINDS.map((k) => k.id));
export const kindOf = (id) => PRIVATE_PLACE_KINDS.find((k) => k.id === id) || PRIVATE_PLACE_KINDS[PRIVATE_PLACE_KINDS.length - 1];

// The words the app shows when a place can't be saved.
export const ADDRESS_NOT_FOUND_MESSAGE =
  "We couldn't find that address on the map, so nothing was saved. Check the street, city and country, then try again.";
export const NAME_NEEDED_MESSAGE = 'Give this place a name first.';
export const SHARE_FILTERED_MESSAGE = "That place's name, address or note has words we don't send to friends. Edit it, then share again.";
export const SHARE_NEEDS_USERNAME_MESSAGE = 'Pick a username first, so your friend knows who shared it.';

function userError(message) {
  const e = new Error(message);
  e.userMessage = message;
  return e;
}

// Plain text: spaces collapsed, no markup (the rules refuse a "<" that
// starts a tag), cut to `max`.
export const cleanPrivateText = (s, max) =>
  String(s ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const cleanLong = (s, max) =>
  String(s ?? '')
    .replace(/[<>]/g, '')
    .slice(0, max);
const cleanNote = (s) => cleanLong(s, PRIVATE_NOTE_MAX);
const cleanDescription = (s) => cleanLong(s, PRIVATE_DESCRIPTION_MAX);
// A doc id the rules take (letters, digits, _ and -).
const ID_RE = /^[A-Za-z0-9_-]{1,200}$/;
const cleanId = (s) => (typeof s === 'string' && ID_RE.test(s) ? s : null);
// A Firebase Storage download URL, the only photo a place may point at.
const STORAGE_URL_RE = /^https:\/\/firebasestorage\.googleapis\.com\//;
const cleanPhotoURL = (u) => (typeof u === 'string' && u.length <= 2000 && STORAGE_URL_RE.test(u) ? u : null);
// Your own copy of someone else's place: one id per origin (firestore.rules
// checks it against sharedFrom), so a second save updates the first.
export const privateCopyId = (creatorUid, placeId) => `sv_${creatorUid}_${placeId}`;

const isLat = (n) => Number.isFinite(n) && n >= -90 && n <= 90;
const isLng = (n) => Number.isFinite(n) && n >= -180 && n <= 180;
export const cleanRating = (r) => (Number.isInteger(r) && r >= 1 && r <= 5 ? r : null);

export function newPrivatePlaceId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pp_${Date.now().toString(36)}${rand}`;
}

// The doc for a new private place, or a thrown userError. Coordinates are
// never made up: a place without a real point isn't saved.
// source: 'gps' (your fix), 'address' (Nominatim), 'pin' (a pin you placed
// on the map, say with a long press) or 'shared' (a copy of someone's).
// The photo is added after the doc exists (uploadPrivatePlacePhoto); a
// shared copy may carry the creator's photoURL (photoPath stays null: the
// file is theirs).
export function privatePlaceDoc({ name, lat, lng, address = '', source, kind = 'other', note = '', description = '', photoURL = null, sharedFrom = null }) {
  const n = cleanPrivateText(name, PRIVATE_NAME_MAX);
  if (!n) throw userError(NAME_NEEDED_MESSAGE);
  if (!isLat(lat) || !isLng(lng)) throw userError(ADDRESS_NOT_FOUND_MESSAGE);
  if (!PRIVATE_SOURCES.includes(source)) throw userError('Could not save that place.');
  const from = sharedFrom?.uid && source === 'shared' ? cleanSharedFrom(sharedFrom) : null;
  return {
    name: n,
    lat,
    lng,
    address: cleanPrivateText(address, PRIVATE_ADDRESS_MAX),
    source,
    kind: KIND_IDS.has(kind) ? kind : 'other',
    note: cleanNote(note),
    description: cleanDescription(description),
    photoURL: source === 'shared' ? cleanPhotoURL(photoURL) : null,
    photoPath: null,
    myRating: null,
    visits: [],
    sharedWith: [],
    ...(from ? { sharedFrom: from } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function cleanSharedFrom(f) {
  const placeId = cleanId(f.placeId);
  return { uid: String(f.uid).slice(0, 128), name: cleanPrivateText(f.name, 80), ...(placeId ? { placeId } : {}) };
}

// Normalized for "same place": lowercase letters and digits only.
export const normalizePlaceName = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');

// The one of your places a new one would duplicate, or null: a copy of the
// same origin (sharedFrom uid and placeId, or for an older copy without a
// placeId, the same sharer), or any of yours within PRIVATE_DEDUPE_METERS
// with the same normalized name.
export function findDuplicatePlace(rows, input) {
  if (!Array.isArray(rows)) return null;
  const from = input?.sharedFrom;
  const name = normalizePlaceName(input?.name);
  const near = (p) => isLat(p?.lat) && isLng(p?.lng) && isLat(input?.lat) && isLng(input?.lng) && distanceMeters(p.lat, p.lng, input.lat, input.lng) <= PRIVATE_DEDUPE_METERS;
  if (from?.uid && from.placeId) {
    const exact = rows.find((p) => p?.id === privateCopyId(from.uid, from.placeId) || (p?.sharedFrom?.uid === from.uid && p.sharedFrom.placeId === from.placeId));
    if (exact) return exact;
  }
  if (from?.uid) {
    const old = rows.find((p) => p?.sharedFrom?.uid === from.uid && !p.sharedFrom.placeId && near(p) && normalizePlaceName(p.name) === name);
    if (old) return old;
  }
  if (!name) return null;
  // A place you make yourself only matches another of yours, never a copy
  // you saved from someone (that one is theirs, refreshed from them).
  const isCopy = (p) => !!p?.sharedFrom || p?.source === 'shared';
  return rows.find((p) => p && !isCopy(p) && normalizePlaceName(p.name) === name && near(p)) || null;
}

// The copy of a shared place you already have, or null: only ever a copy
// of the same origin (its sv_ id, the same sharedFrom uid and placeId, or
// an older copy from the same sharer with no placeId, same name, right
// there). A shared place never folds into a place of your own with the
// same name: that one is yours, not a copy.
export function findSharedCopy(rows, input) {
  const from = input?.sharedFrom;
  if (!Array.isArray(rows) || !from?.uid) return null;
  const copies = rows.filter((p) => p?.sharedFrom?.uid === from.uid);
  if (from.placeId) {
    const exact = rows.find((p) => p?.id === privateCopyId(from.uid, from.placeId)) || copies.find((p) => p.sharedFrom.placeId === from.placeId);
    if (exact) return exact;
  }
  const name = normalizePlaceName(input?.name);
  const near = (p) => isLat(p?.lat) && isLng(p?.lng) && isLat(input?.lat) && isLng(input?.lng) && distanceMeters(p.lat, p.lng, input.lat, input.lng) <= PRIVATE_DEDUPE_METERS;
  return copies.find((p) => !p.sharedFrom.placeId && near(p) && normalizePlaceName(p.name) === name) || null;
}

async function myPlaceRows(uid) {
  const snap = await getDocs(collection(db, 'users', uid, 'private_places'));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

const placeRef = (uid, id) => doc(db, 'users', uid, 'private_places', id);

// Adds a place, or, when it duplicates one of yours (findDuplicatePlace),
// updates that one instead and returns its id. `existing` is your current
// list (usePrivatePlaces) so nothing is read again; without it the list is
// read once. A copy of a place shared with a placeId always lands at its
// sv_ id.
export async function addPrivatePlace(uid, input, { existing } = {}) {
  if (!db || !uid) throw userError('Sign in to keep your own places.');
  const data = privatePlaceDoc(input);
  const rows = Array.isArray(existing) ? existing : await myPlaceRows(uid).catch(() => []);
  const probe = { ...input, name: data.name, sharedFrom: data.sharedFrom };
  const dup = data.sharedFrom ? findSharedCopy(rows, probe) : findDuplicatePlace(rows, probe);
  if (dup) {
    // A copy keeps the name you gave it; a place of yours takes the new one.
    const patch = data.sharedFrom ? { kind: data.kind } : { name: data.name, kind: data.kind };
    if (data.note && !data.sharedFrom) patch.note = data.note;
    if (data.description) patch.description = data.description;
    await updatePrivatePlace(uid, dup.id, patch);
    return dup.id;
  }
  const id = data.sharedFrom?.placeId ? privateCopyId(data.sharedFrom.uid, data.sharedFrom.placeId) : newPrivatePlaceId();
  await setDoc(placeRef(uid, id), data);
  return id;
}

// Add by address: the point comes only from OpenStreetMap (Nominatim) for
// that address. No region is passed, so a failed lookup is null, never a
// city's center standing in for the place.
export async function addPrivatePlaceByAddress(uid, { name, address, kind, note, description }, geocode = geocodeLocation, opts) {
  if (!cleanPrivateText(name, PRIVATE_NAME_MAX)) throw userError(NAME_NEEDED_MESSAGE);
  const where = cleanPrivateText(address, PRIVATE_ADDRESS_MAX);
  if (!where) throw userError('Type the address first.');
  const point = await geocode(where);
  if (!point || !isLat(point.lat) || !isLng(point.lng)) throw userError(ADDRESS_NOT_FOUND_MESSAGE);
  return addPrivatePlace(uid, { name, address: where, lat: point.lat, lng: point.lng, source: 'address', kind, note, description }, opts);
}

// Add from where you are: your GPS fix, labeled with its street address
// when the reverse lookup answers (the label is only a label).
export async function addPrivatePlaceHere(uid, { name, coords, address = '', kind, note, description }, opts) {
  if (!coords || !isLat(coords.lat) || !isLng(coords.lng)) throw userError("We don't have your location yet. Turn on Location for Landmark Hunters, then try again.");
  return addPrivatePlace(uid, { name, address, lat: coords.lat, lng: coords.lng, source: 'gps', kind, note, description }, opts);
}

// Add at a pin you placed on the map (a long press, or a pin you dragged):
// that exact point, labeled with an address when the caller has one.
export const PIN_NEEDED_MESSAGE = 'Place the pin on the map first.';
export async function addPrivatePlaceAtPin(uid, { name, lat, lng, address = '', kind, note, description }, opts) {
  if (!isLat(lat) || !isLng(lng)) throw userError(PIN_NEEDED_MESSAGE);
  return addPrivatePlace(uid, { name, address, lat, lng, source: 'pin', kind, note, description }, opts);
}

// Edit (only your own docs; the rules refuse anyone else): name,
// description, kind (category), your note, your rating, and the exact pin
// (lat and lng together, with an address label if you have one). The photo
// changes through uploadPrivatePlacePhoto / removePrivatePlacePhoto. Where
// it came from, who shared it and when it was made never change.
export async function updatePrivatePlace(uid, id, patch) {
  if (!db || !uid || !id) throw userError('Could not save that change.');
  const out = { updatedAt: serverTimestamp() };
  if ('name' in patch) {
    const n = cleanPrivateText(patch.name, PRIVATE_NAME_MAX);
    if (!n) throw userError(NAME_NEEDED_MESSAGE);
    out.name = n;
  }
  if ('kind' in patch) out.kind = KIND_IDS.has(patch.kind) ? patch.kind : 'other';
  if ('note' in patch) out.note = cleanNote(patch.note);
  if ('description' in patch) out.description = cleanDescription(patch.description);
  if ('myRating' in patch) out.myRating = cleanRating(patch.myRating);
  if ('lat' in patch || 'lng' in patch) {
    if (!isLat(patch.lat) || !isLng(patch.lng)) throw userError(PIN_NEEDED_MESSAGE);
    out.lat = patch.lat;
    out.lng = patch.lng;
  }
  if ('address' in patch) out.address = cleanPrivateText(patch.address, PRIVATE_ADDRESS_MAX);
  // On a saved copy: what you changed yourself, so "Update my copy" leaves it.
  const edits = (Array.isArray(patch.localEdits) ? patch.localEdits : []).filter((f) => LOCAL_EDIT_FIELDS.includes(f));
  if (edits.length) out.localEdits = arrayUnion(...new Set(edits));
  await updateDoc(placeRef(uid, id), out);
}
// The parts of a saved copy you can make your own (firestore.rules keeps
// localEdits to these): 'pin' is the point and its address label.
export const LOCAL_EDIT_FIELDS = ['name', 'kind', 'description', 'note', 'pin', 'photo'];
// Which fields of `place` an edit changes, for localEdits.
export function changedFields(place, next) {
  const out = [];
  for (const f of ['name', 'kind', 'description', 'note']) if (f in next && String(next[f] ?? '').trim() !== String(place?.[f] ?? '').trim()) out.push(f);
  if (('lat' in next || 'lng' in next) && (next.lat !== place?.lat || next.lng !== place?.lng)) out.push('pin');
  if (next.photo) out.push('photo');
  return out;
}

// Moves the pin: the exact point you chose, and the address label for it
// (cleared when you have none, so an old street name never sits on a new spot).
export const movePrivatePlace = (uid, id, { lat, lng, address = '' }) => updatePrivatePlace(uid, id, { lat, lng, address });

export const ratePrivatePlace = (uid, id, stars) => updatePrivatePlace(uid, id, { myRating: cleanRating(stars) });

// Remove from My Places. On the creator's doc this also ends every live
// share (the doc is gone); recipients keep only copies they saved. Pass
// the place to also remove its photo file (best effort).
export async function deletePrivatePlace(uid, id, place = null) {
  if (!db || !uid || !id) return;
  await deleteDoc(placeRef(uid, id));
  if (place?.photoPath) await deletePhotoFile(place.photoPath);
}

// ---------- Photo ----------

// private_place_photos/{uid}/{placeId}/{file}.jpg (storage.rules: your own
// folder, JPEGs under 3 MB, counted in the daily upload cap, never
// overwritten; readable by you and whoever the place is shared with).
export const privatePhotoPath = (uid, placeId, name) => `private_place_photos/${uid}/${placeId}/${name}`;

async function deletePhotoFile(path) {
  try {
    const [{ ref, deleteObject }, { storage }] = await Promise.all([import('firebase/storage'), import('./firebase')]);
    if (storage && path) await deleteObject(ref(storage, path));
  } catch {
    // Already gone, or offline: the doc no longer points at it.
  }
}

// Shrinks the photo (the same resize as tip photos), uploads it, points the
// place at it, and removes the photo it replaced. -> { photoURL, photoPath }.
export async function uploadPrivatePlacePhoto(uid, place, file) {
  const [{ ref, getDownloadURL }, { storage }, { shrinkPhoto }, { withTimeout }, { assertUploadable, IMMUTABLE_CACHE }, { uploadCapped }] = await Promise.all([
    import('firebase/storage'),
    import('./firebase'),
    import('./shrinkPhoto'),
    import('./withTimeout'),
    import('./photoLimits'),
    import('./uploadQuota'),
  ]);
  if (!storage || !db || !uid || !place?.id || !file) throw userError('Photos are not available right now.');
  const small = await shrinkPhoto(file, 1600, 0.82);
  assertUploadable(small.type ? small : { size: small.size, name: file.name });
  const photoPath = privatePhotoPath(uid, place.id, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`);
  const r = ref(storage, photoPath);
  const slow = "Couldn't upload the photo. Check your connection and try again.";
  try {
    await withTimeout(uploadCapped(r, small, { contentType: small.type || 'image/jpeg', cacheControl: IMMUTABLE_CACHE }), 30000);
  } catch (e) {
    if (e?.code === 'upload-limit') throw e;
    throw Object.assign(new Error(slow), { userMessage: slow, cause: e });
  }
  let photoURL;
  try {
    photoURL = await withTimeout(getDownloadURL(r), 10000);
    await updateDoc(placeRef(uid, place.id), { photoURL, photoPath, updatedAt: serverTimestamp() });
  } catch (e) {
    await deletePhotoFile(photoPath);
    throw Object.assign(new Error(slow), { userMessage: slow, cause: e });
  }
  if (place.photoPath && place.photoPath !== photoPath) await deletePhotoFile(place.photoPath);
  return { photoURL, photoPath };
}

export async function removePrivatePlacePhoto(uid, place) {
  if (!db || !uid || !place?.id) return;
  await updateDoc(placeRef(uid, place.id), { photoURL: null, photoPath: null, updatedAt: serverTimestamp() });
  if (place.photoPath) await deletePhotoFile(place.photoPath);
}

// Whether you're close enough to log a visit, and how far you are.
export function privateCheckInStatus(place, coords) {
  if (!coords || !isLat(coords.lat) || !isLng(coords.lng)) return { ok: false, meters: null };
  const meters = distanceMeters(coords.lat, coords.lng, place.lat, place.lng);
  return { ok: meters <= PRIVATE_CHECKIN_METERS, meters };
}

// A private visit: one more entry on the place's own visits list (the
// last 200 kept). 0 points; it never touches checkins, streaks or a
// leaderboard. Returns the points it paid, always 0.
export async function logPrivateVisit(uid, place, coords, now = Date.now()) {
  if (!db || !uid || !place?.id) throw userError('Could not save that visit.');
  const { ok } = privateCheckInStatus(place, coords);
  if (!ok) throw userError(`Check in when you're at ${place.name}.`);
  const visits = [...(Array.isArray(place.visits) ? place.visits : []), { at: now }].slice(-PRIVATE_VISITS_MAX);
  await updateDoc(placeRef(uid, place.id), { visits, updatedAt: serverTimestamp() });
  return 0;
}

/** Your own places, live, newest first. Returns the unsubscribe function. */
export function subscribePrivatePlaces(uid, onRows, onError) {
  if (!db || !uid) {
    onRows([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'users', uid, 'private_places'),
    (snap) =>
      onRows(
        snap.docs
          .map((d) => ({ ...d.data(), id: d.id, ownerUid: uid }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      ),
    (e) => onError?.(e)
  );
}

// The pins the map may draw: only the viewer's own places, and only those
// with a real point. Anyone else's never show, whatever is passed in.
export function ownPrivatePins(rows, viewerUid) {
  if (!viewerUid || !Array.isArray(rows)) return [];
  return rows.filter((p) => p && p.ownerUid === viewerUid && isLat(p.lat) && isLng(p.lng));
}

// The itinerary stop for a private place (TripContext placesByRegion),
// flagged private so it never goes into a shared link, a group trip or
// any other doc someone else can read. Null when it isn't near a city the
// app has (itineraries are by city).
export function privateTripStop(place) {
  const regionId = nearestAttributableRegionId(place.lat, place.lng);
  if (!regionId) return null;
  return {
    regionId,
    stop: { id: `private:${place.id}`, name: place.name, address: place.address || '', lat: place.lat, lng: place.lng, url: '', private: true },
  };
}

// Leaves private stops out of anything someone else can read.
export const withoutPrivate = (list) => (Array.isArray(list) ? list.filter((p) => !p?.private) : []);

// ---------- Sharing with in-app users ----------

export const placeShareMessage = (username) => `@${username} shared a place with you.`;
const SHARE_TAIL = ' shared a place with you.';
export const SHARE_FULL_MESSAGE = `A place can be shared with up to ${PRIVATE_SHARED_MAX} people.`;

// The copy a notice carries: never the visits, the rating, the photo or
// who shared it before. placeId lets the friend open your doc live and
// save one copy of it. Null when any of its words don't pass the filter.
export function placeSharePayload(place) {
  const payload = {
    name: cleanPrivateText(place.name, PRIVATE_NAME_MAX),
    address: cleanPrivateText(place.address, PRIVATE_ADDRESS_MAX),
    lat: place.lat,
    lng: place.lng,
    kind: KIND_IDS.has(place.kind) ? place.kind : 'other',
    note: cleanNote(place.note),
  };
  const placeId = cleanId(place.id);
  if (placeId) payload.placeId = placeId;
  if (!payload.name || !isLat(payload.lat) || !isLng(payload.lng)) return null;
  for (const text of [payload.name, payload.address, payload.note]) if (text && filterTipText(text).flagged) return null;
  return payload;
}

// Sends one place to one friend, by your own tap only: a notice only
// (friends only, never from a guest, never across a block, counted in the
// same daily and hourly allowance as invites and rating tags;
// firestore.rules place_share). Kept for callers that only send the copy;
// sharePlaceWith also gives live access.
export async function sharePrivatePlace({ toUid, place, username }, send = sendInvite) {
  if (!username) throw userError(SHARE_NEEDS_USERNAME_MESSAGE);
  const payload = placeSharePayload(place);
  if (!payload) throw userError(SHARE_FILTERED_MESSAGE);
  await send(toUid, { type: 'place_share', message: placeShareMessage(username), place: payload }, { pair: false });
}

// Live sharing: adds recipientUid to your place's sharedWith (they can read
// it while listed) and, with notify (the default), sends the place_share
// notice in the same write (friends only: a refused notice shares nothing).
// notify: false only adds the reader (group trip members, addPrivateGroupStop).
export async function sharePlaceWith(uid, place, recipientUid, { username, notify = true } = {}, send = sendInvite) {
  if (!db || !uid || !place?.id || !recipientUid || recipientUid === uid) throw userError('Could not share that place.');
  const already = Array.isArray(place.sharedWith) ? place.sharedWith : [];
  if (!already.includes(recipientUid) && already.length >= PRIVATE_SHARED_MAX) throw userError(SHARE_FULL_MESSAGE);
  const ref = placeRef(uid, place.id);
  // Shared directly now: no longer only through a group trip, so leaving
  // the trip won't take it away.
  const change = { sharedWith: arrayUnion(recipientUid), tripSharedWith: arrayRemove(recipientUid), updatedAt: serverTimestamp() };
  if (!notify) {
    await updateDoc(ref, change);
    return;
  }
  if (!username) throw userError(SHARE_NEEDS_USERNAME_MESSAGE);
  const payload = placeSharePayload(place);
  if (!payload) throw userError(SHARE_FILTERED_MESSAGE);
  await send(recipientUid, { type: 'place_share', message: placeShareMessage(username), place: payload }, { pair: false, write: (tx) => tx.update(ref, change) });
}

// Adds several readers at once (a group trip's members), no notice.
export async function sharePlaceWithMany(uid, place, recipientUids) {
  if (!db || !uid || !place?.id) throw userError('Could not share that place.');
  const add = [...new Set((recipientUids || []).filter((r) => typeof r === 'string' && r && r !== uid))];
  const already = Array.isArray(place.sharedWith) ? place.sharedWith : [];
  const fresh = add.filter((r) => !already.includes(r));
  if (!fresh.length) return;
  if (already.length + fresh.length > PRIVATE_SHARED_MAX) throw userError(SHARE_FULL_MESSAGE);
  await updateDoc(placeRef(uid, place.id), { sharedWith: arrayUnion(...fresh), updatedAt: serverTimestamp() });
}

// Ends live access for one recipient, or with 'all' everyone you shared it
// with directly. Someone who reads it through a group trip stop
// (tripSharedWith) keeps it until the stop comes off the trip (the
// creator's sync would only add them back): tripPeople(place) says who.
// Copies they saved stay theirs.
export const tripPeople = (place) => (Array.isArray(place?.tripSharedWith) ? place.tripSharedWith : []);
export const directPeople = (place) => (Array.isArray(place?.sharedWith) ? place.sharedWith : []).filter((u) => !tripPeople(place).includes(u));
export async function unsharePlace(uid, place, recipientUid) {
  if (!db || !uid || !place?.id || !recipientUid) return;
  const who = recipientUid === 'all' ? directPeople(place) : [recipientUid];
  if (!who.length) return;
  await updateDoc(placeRef(uid, place.id), {
    sharedWith: arrayRemove(...who),
    tripSharedWith: arrayRemove(...who),
    updatedAt: serverTimestamp(),
  });
}

// What a recipient sees of someone's place, run through the tip word
// filter (a sharer need not be a friend: a group trip member can share
// too). A name that fails hides the place; a note or description that
// fails is left out (filtered: true). Null for your own or a bad doc.
export function readLiveSharedPlace(row, viewerUid) {
  if (!row || !row.ownerUid || row.ownerUid === viewerUid) return null;
  const name = cleanPrivateText(row.name, PRIVATE_NAME_MAX);
  if (!name || filterTipText(name).flagged || !isLat(row.lat) || !isLng(row.lng)) return null;
  let filtered = false;
  const pass = (t) => {
    if (t && filterTipText(t).flagged) {
      filtered = true;
      return '';
    }
    return t;
  };
  return {
    id: row.id,
    ownerUid: row.ownerUid,
    name,
    address: pass(cleanPrivateText(row.address, PRIVATE_ADDRESS_MAX)),
    lat: row.lat,
    lng: row.lng,
    kind: KIND_IDS.has(row.kind) ? row.kind : 'other',
    note: pass(cleanNote(row.note)),
    description: pass(cleanDescription(row.description)),
    photoURL: cleanPhotoURL(row.photoURL),
    filtered,
    shared: true,
  };
}

/** Places other users share with you, live (collection group on sharedWith). */
export function subscribeSharedWithMe(uid, onRows, onError) {
  if (!db || !uid) {
    onRows([]);
    return () => {};
  }
  return onSnapshot(
    query(collectionGroup(db, 'private_places'), where('sharedWith', 'array-contains', uid)),
    (snap) =>
      onRows(
        snap.docs
          .map((d) => readLiveSharedPlace({ ...d.data(), id: d.id, ownerUid: d.ref.parent.parent?.id }, uid))
          .filter(Boolean)
      ),
    (e) => onError?.(e)
  );
}

// Who sees a place of yours, in words (the Map's pin card, rename).
export const privacyLine = (place) =>
  Array.isArray(place?.sharedWith) && place.sharedWith.length ? 'Private place. Only you and people you share with see it.' : 'Private place. Only you see it.';

// Who may show up under "Shared with me" (the rules let any creator list
// anyone; they can't check friendships or trips): a friend, or someone on
// one of your group trips, and never anyone blocked either way (the
// hidden set, safetyApi.loadHiddenPeople).
export function allowedSharedRows(rows, { friendUids, coMemberUids, hiddenUids } = {}) {
  const ok = (u) => !!u && !(hiddenUids && hiddenUids.has?.(u)) && (!!friendUids?.has?.(u) || !!coMemberUids?.has?.(u));
  return (Array.isArray(rows) ? rows : []).filter((r) => ok(r?.ownerUid));
}

// What a friend sees of a shared notice, run through the same word filter
// as tips before it shows. A name that fails hides the whole share; an
// address or note that fails is left out (filtered: true says so).
export function readSharedPlace(notice) {
  const p = notice?.place;
  if (!p || typeof p !== 'object') return null;
  const name = cleanPrivateText(p.name, PRIVATE_NAME_MAX);
  if (!name || filterTipText(name).flagged) return null;
  if (!isLat(p.lat) || !isLng(p.lng)) return null;
  let filtered = false;
  const pass = (text, max) => {
    const t = max ? cleanPrivateText(text, max) : cleanNote(text);
    if (t && filterTipText(t).flagged) {
      filtered = true;
      return '';
    }
    return t;
  };
  const msg = String(notice.message || '');
  const fromName = msg.startsWith('@') && msg.endsWith(SHARE_TAIL) ? msg.slice(1, -SHARE_TAIL.length) : '';
  return {
    name,
    address: pass(p.address, PRIVATE_ADDRESS_MAX),
    lat: p.lat,
    lng: p.lng,
    kind: KIND_IDS.has(p.kind) ? p.kind : 'other',
    note: pass(p.note, 0),
    placeId: cleanId(p.placeId),
    filtered,
    from: { uid: notice.fromUid || '', name: fromName },
  };
}

// Turns a live shared place (subscribeSharedWithMe) into what
// saveSharedPlace takes. ownerName: how you know them (say @username).
export const sharedFromLive = (row, ownerName = '') => ({
  name: row.name,
  address: row.address,
  lat: row.lat,
  lng: row.lng,
  kind: row.kind,
  note: row.note,
  description: row.description,
  photoURL: row.photoURL,
  placeId: row.id,
  from: { uid: row.ownerUid, name: ownerName },
});

// Saves someone's shared place as your own copy. With a placeId (a live
// share, a group stop, a newer notice) it is users/{you}/private_places/
// sv_{creatorUid}_{placeId}: saving again refreshes that copy's category,
// description, point and address, and its photo, except any of those you
// changed yourself (localEdits; a photo you added or removed counts). Your
// name for it, your note, your rating and visits always stay. An older notice with no placeId is matched by findSharedCopy
// (never a place of your own). `existing`: your current list, if you have
// it. -> your copy's id.
export async function saveSharedPlace(uid, shared, { existing } = {}) {
  if (!db || !uid) throw userError('Sign in to keep your own places.');
  const from = shared?.from?.uid ? { uid: shared.from.uid, name: shared.from.name, placeId: shared.placeId || undefined } : null;
  const input = {
    name: shared.name,
    address: shared.address,
    lat: shared.lat,
    lng: shared.lng,
    source: 'shared',
    kind: shared.kind,
    note: shared.note,
    description: shared.description,
    photoURL: shared.photoURL,
    sharedFrom: from,
  };
  const placeId = cleanId(shared?.placeId);
  if (!from || !placeId) return addPrivatePlace(uid, input, { existing });
  const data = privatePlaceDoc(input);
  const id = privateCopyId(from.uid, placeId);
  const ref = placeRef(uid, id);
  const refresh = (mine) => {
    const edited = new Set(Array.isArray(mine?.localEdits) ? mine.localEdits : []);
    return {
      ...(edited.has('pin') ? {} : { address: data.address, lat: data.lat, lng: data.lng }),
      ...(edited.has('kind') ? {} : { kind: data.kind }),
      ...(edited.has('description') ? {} : { description: data.description }),
      ...(edited.has('photo') || mine?.photoPath ? {} : { photoURL: data.photoURL }),
      updatedAt: serverTimestamp(),
    };
  };
  const snap = await getDoc(ref).catch(() => null);
  if (snap?.exists?.()) {
    await updateDoc(ref, refresh(snap.data?.() || null));
    return id;
  }
  // An older copy of the same place (saved before placeIds, same sharer,
  // same name right there): that one is updated instead. Never a place of
  // your own (findSharedCopy).
  const rows = Array.isArray(existing) ? existing : await myPlaceRows(uid).catch(() => []);
  const dup = findSharedCopy(rows, { ...input, name: data.name, sharedFrom: data.sharedFrom });
  if (dup && dup.id !== id) {
    const edited = new Set(Array.isArray(dup.localEdits) ? dup.localEdits : []);
    const patch = { updatedAt: serverTimestamp() };
    if (!edited.has('kind')) patch.kind = data.kind;
    if (data.description && !edited.has('description')) patch.description = data.description;
    await updateDoc(placeRef(uid, dup.id), patch);
    return dup.id;
  }
  await setDoc(ref, data);
  return id;
}

// ---------- Group trips ----------

// The stop a creator puts on a group trip for one of their places. Every
// member reads this snapshot from the trip; live details come from the
// place doc, which addPrivateGroupStop shares with the members.
export function privateGroupStop(ownerUid, place) {
  return {
    id: `private:${ownerUid}:${place.id}`,
    private: true,
    ownerUid,
    placeId: place.id,
    name: cleanPrivateText(place.name, PRIVATE_NAME_MAX),
    lat: place.lat,
    lng: place.lng,
    kind: KIND_IDS.has(place.kind) ? place.kind : 'other',
  };
}
export const isPrivateGroupStop = (s) => !!(s && s.private === true && typeof s.ownerUid === 'string' && typeof s.placeId === 'string' && s.id === `private:${s.ownerUid}:${s.placeId}`);

// A trip member's own copy of a private group stop (their rating and
// check-ins go on it, never on the creator's doc): the creator's live doc
// when it can be read, else the stop's snapshot. -> the copy's id.
export async function saveGroupStopCopy(uid, stop, { ownerName = '', existing } = {}) {
  if (!isPrivateGroupStop(stop)) throw userError('Could not save that place.');
  if (stop.ownerUid === uid) return stop.placeId;
  let live = null;
  try {
    const snap = await getDoc(placeRef(stop.ownerUid, stop.placeId));
    if (snap?.exists?.()) live = readLiveSharedPlace({ ...snap.data(), id: stop.placeId, ownerUid: stop.ownerUid }, uid);
  } catch {
    // Not shared with you (any more): the snapshot will do.
  }
  const base = live || { id: stop.placeId, ownerUid: stop.ownerUid, name: stop.name, address: '', lat: stop.lat, lng: stop.lng, kind: stop.kind, note: '', description: '', photoURL: null };
  return saveSharedPlace(uid, sharedFromLive(base, ownerName), { existing });
}

// Your @username as the rules check it (users/{uid}.username).
export async function myUsername(uid) {
  if (!db || !uid) return null;
  return getDoc(doc(db, 'users', uid))
    .then((s) => (s.exists() ? s.data().username || null : null))
    .catch(() => null);
}
