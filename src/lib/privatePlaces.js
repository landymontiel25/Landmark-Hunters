import { doc, setDoc, updateDoc, deleteDoc, getDoc, collection, onSnapshot, serverTimestamp } from 'firebase/firestore';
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
// checkins. Sharing one with a friend is a copy you send on purpose
// (a 'place_share' notice), never a link to yours.

export const PRIVATE_NAME_MAX = 120;
export const PRIVATE_ADDRESS_MAX = 300;
export const PRIVATE_NOTE_MAX = 500;
export const PRIVATE_VISITS_MAX = 200;
// Within this of the place, "Check in" logs a private visit.
export const PRIVATE_CHECKIN_METERS = 150;

export const PRIVATE_PLACE_KINDS = [
  { id: 'hotel', label: 'Hotel', icon: '\u{1F3E8}' },
  { id: 'restaurant', label: 'Restaurant', icon: '\u{1F37D}\u{FE0F}' },
  { id: 'bar', label: 'Bar', icon: '\u{1F378}' },
  { id: 'hidden-gem', label: 'Hidden gem', icon: '\u{1F48E}' },
  { id: 'other', label: 'Other', icon: '\u{1F4CD}' },
];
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
const cleanNote = (s) =>
  String(s ?? '')
    .replace(/[<>]/g, '')
    .slice(0, PRIVATE_NOTE_MAX);

const isLat = (n) => Number.isFinite(n) && n >= -90 && n <= 90;
const isLng = (n) => Number.isFinite(n) && n >= -180 && n <= 180;
export const cleanRating = (r) => (Number.isInteger(r) && r >= 1 && r <= 5 ? r : null);

export function newPrivatePlaceId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pp_${Date.now().toString(36)}${rand}`;
}

// The doc for a new private place, or a thrown userError. Coordinates are
// never made up: a place without a real point isn't saved.
export function privatePlaceDoc({ name, lat, lng, address = '', source, kind = 'other', note = '', sharedFrom = null }) {
  const n = cleanPrivateText(name, PRIVATE_NAME_MAX);
  if (!n) throw userError(NAME_NEEDED_MESSAGE);
  if (!isLat(lat) || !isLng(lng)) throw userError(ADDRESS_NOT_FOUND_MESSAGE);
  if (!['gps', 'address', 'shared'].includes(source)) throw userError('Could not save that place.');
  return {
    name: n,
    lat,
    lng,
    address: cleanPrivateText(address, PRIVATE_ADDRESS_MAX),
    source,
    kind: KIND_IDS.has(kind) ? kind : 'other',
    note: cleanNote(note),
    myRating: null,
    visits: [],
    ...(sharedFrom?.uid
      ? { sharedFrom: { uid: String(sharedFrom.uid).slice(0, 128), name: cleanPrivateText(sharedFrom.name, 80) } }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

const placeRef = (uid, id) => doc(db, 'users', uid, 'private_places', id);

export async function addPrivatePlace(uid, input) {
  if (!db || !uid) throw userError('Sign in to keep your own places.');
  const data = privatePlaceDoc(input);
  const id = newPrivatePlaceId();
  await setDoc(placeRef(uid, id), data);
  return id;
}

// Add by address: the point comes only from OpenStreetMap (Nominatim) for
// that address. No region is passed, so a failed lookup is null, never a
// city's center standing in for the place.
export async function addPrivatePlaceByAddress(uid, { name, address, kind, note }, geocode = geocodeLocation) {
  if (!cleanPrivateText(name, PRIVATE_NAME_MAX)) throw userError(NAME_NEEDED_MESSAGE);
  const where = cleanPrivateText(address, PRIVATE_ADDRESS_MAX);
  if (!where) throw userError('Type the address first.');
  const point = await geocode(where);
  if (!point || !isLat(point.lat) || !isLng(point.lng)) throw userError(ADDRESS_NOT_FOUND_MESSAGE);
  return addPrivatePlace(uid, { name, address: where, lat: point.lat, lng: point.lng, source: 'address', kind, note });
}

// Add from where you are: your GPS fix, labeled with its street address
// when the reverse lookup answers (the label is only a label).
export async function addPrivatePlaceHere(uid, { name, coords, address = '', kind, note }) {
  if (!coords || !isLat(coords.lat) || !isLng(coords.lng)) throw userError("We don't have your location yet. Turn on Location for Landmark Hunters, then try again.");
  return addPrivatePlace(uid, { name, address, lat: coords.lat, lng: coords.lng, source: 'gps', kind, note });
}

// Edit: name, kind, note and your rating. The point and address stay as
// they were found (the rules keep them fixed).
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
  if ('myRating' in patch) out.myRating = cleanRating(patch.myRating);
  await updateDoc(placeRef(uid, id), out);
}

export const ratePrivatePlace = (uid, id, stars) => updatePrivatePlace(uid, id, { myRating: cleanRating(stars) });

export async function deletePrivatePlace(uid, id) {
  if (!db || !uid || !id) return;
  await deleteDoc(placeRef(uid, id));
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

// ---------- Sharing with a friend ----------

export const placeShareMessage = (username) => `@${username} shared a place with you.`;
const SHARE_TAIL = ' shared a place with you.';

// The copy that travels: never the visits, the rating or who shared it
// before. Null when any of its words don't pass the filter.
export function placeSharePayload(place) {
  const payload = {
    name: cleanPrivateText(place.name, PRIVATE_NAME_MAX),
    address: cleanPrivateText(place.address, PRIVATE_ADDRESS_MAX),
    lat: place.lat,
    lng: place.lng,
    kind: KIND_IDS.has(place.kind) ? place.kind : 'other',
    note: cleanNote(place.note),
  };
  if (!payload.name || !isLat(payload.lat) || !isLng(payload.lng)) return null;
  for (const text of [payload.name, payload.address, payload.note]) if (text && filterTipText(text).flagged) return null;
  return payload;
}

// Sends one place to one friend, by your own tap only. Friends only, never
// from a guest, never across a block, counted in the same daily and hourly
// allowance as invites and rating tags (firestore.rules place_share).
export async function sharePrivatePlace({ toUid, place, username }, send = sendInvite) {
  if (!username) throw userError(SHARE_NEEDS_USERNAME_MESSAGE);
  const payload = placeSharePayload(place);
  if (!payload) throw userError(SHARE_FILTERED_MESSAGE);
  await send(toUid, { type: 'place_share', message: placeShareMessage(username), place: payload }, { pair: false });
}

// What a friend sees of a shared place, run through the same word filter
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
    filtered,
    from: { uid: notice.fromUid || '', name: fromName },
  };
}

// Saves a friend's shared place into your own private places (a copy).
export function saveSharedPlace(uid, shared) {
  return addPrivatePlace(uid, {
    name: shared.name,
    address: shared.address,
    lat: shared.lat,
    lng: shared.lng,
    source: 'shared',
    kind: shared.kind,
    note: shared.note,
    sharedFrom: shared.from?.uid ? shared.from : null,
  });
}

// Your @username as the rules check it (users/{uid}.username).
export async function myUsername(uid) {
  if (!db || !uid) return null;
  return getDoc(doc(db, 'users', uid))
    .then((s) => (s.exists() ? s.data().username || null : null))
    .catch(() => null);
}
