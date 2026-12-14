import { timeoutSignal } from './upstream.js';
import { haversineMeters } from '../../src/lib/haversine.js';
import { adminDb } from './firebaseAdmin.js';
import { FieldValue } from 'firebase-admin/firestore';
import { PLACE_ID_COLLECTION, PLACE_ID_FIRESTORE_TIMEOUT_MS, SEARCH_FAILED_RETRY_MS } from './placeIdConstants.js';

// Shared by api/place-photo.js (a tile's runtime lookup) and the admin photo
// backfill (api/_lib/photoBackfill.js): the same strict Google place matching
// and the same place_ids cache, so a backfill can never save a match the app
// would reject.

export const SEARCH_RADIUS_M = 250;
export const MAX_DISTANCE_M = 250;

export function normalizeName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'at', 'in', 'on', 'de', 'la', 'le', 'el', 'los', 'las']);
const tokens = (s) => normalizeName(s).split(' ').filter((t) => t && !STOP.has(t));

// Strict enough that "Joe's Pizza" never matches "Joe's Pizza Supply" by
// accident, loose enough that "Liberty Bell" matches "Liberty Bell Center".
export function namesMatch(wanted, found) {
  const a = tokens(wanted);
  const b = tokens(found);
  if (!a.length || !b.length) return false;
  if (a.join(' ') === b.join(' ')) return true;
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = [...setA].filter((t) => setB.has(t)).length;
  const [small, large] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  // One name wholly contained in the other, and the shorter one is
  // distinctive (2+ words, or a single long word) and covers half of it.
  if (shared === small.size && (small.size >= 2 || [...small][0].length >= 6) && small.size / large.size >= 0.5) return true;
  // Otherwise require strong overlap both ways.
  return shared / setA.size >= 0.8 && shared / setB.size >= 0.8;
}

// Only namesMatch is ever accepted, within MAX_DISTANCE_M of the pin (owner,
// 2026-12-11: a photo must show the place itself). The looser second try
// (namesMatchLoose, any place within 600 m sharing two words) is gone: it
// gave a place a different nearby place's photo.

// Only photo "no match" docs with this version (or a hinted one) are
// trusted; older ones are searched again once (owner, 2026-11-18). A v2
// no-match from before 2026-12-11 also had the loose try fail, so it still
// means the strict search found nothing.
export const NO_MATCH_VERSION = 2;

export const distanceMeters = haversineMeters;

export function safeUri(uri) {
  if (typeof uri !== 'string' || !uri) return null;
  const full = uri.startsWith('//') ? `https:${uri}` : uri;
  try {
    const u = new URL(full);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

// ---- Place-ID cache (Firestore place_ids/{region}__{landmarkId}) -----------
// Read and written ONLY here, via the Admin SDK (which bypasses rules; the
// rules deny every client read/write). Holds no user data, so account
// deletion has nothing to remove. Google's terms allow storing place IDs; we
// never store photo bytes, photo names or photoUris. Any failure here
// (credentials missing, Firestore down) degrades to the uncached behavior.

let warnedNoAdmin = false;

export function placeIdKey(region, id) {
  const ok = (v) => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(v) && v !== '.' && v !== '..';
  return ok(region) && ok(id) ? `${region}__${id}` : null;
}

function withTimeout(promise) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => {
      t = setTimeout(() => rej(new Error('Firestore timed out')), PLACE_ID_FIRESTORE_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(t));
}

function placeIdDoc(key) {
  try {
    return adminDb().collection(PLACE_ID_COLLECTION).doc(key);
  } catch (e) {
    if (!warnedNoAdmin) {
      warnedNoAdmin = true;
      console.warn(`place-photo: place-ID cache disabled, doing a Text Search every time (${e?.message || e})`);
    }
    return null;
  }
}

export async function readPlaceId(key) {
  const ref = placeIdDoc(key);
  if (!ref) return null;
  try {
    const snap = await withTimeout(ref.get());
    return snap.exists ? snap.data() : null;
  } catch (e) {
    console.warn(`place-photo: place-ID cache read failed for ${key}: ${e?.message || e}`);
    return null;
  }
}

export async function writePlaceId(
  key,
  { status, placeId, matchedName, lat, lng, hinted = false, v = null, match = null, origin = null, photoMatch = null, photoPlaceId = null, photoCheckedName = null, photoCheckedAt = null, photoHinted = false }
) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    // Exactly these fields; never photo names, URIs or bytes. `hinted`: found
    // with the landmark's own Google name (googleMatchHint.js). `match`: how
    // an 'ok' ID was found (STRICT_MATCHES or 'rating'), and `origin` which
    // writer made the doc ('photo' or 'rating'), since 2026-12-11.
    // photo*: the photo verdict on a kept ID (writePhotoVerdict), carried
    // over when the doc is rewritten.
    const verdict = photoMatch ? { photoMatch, photoPlaceId, photoCheckedName, photoCheckedAt, photoHinted: !!photoHinted } : {};
    await withTimeout(
      ref.set({
        placeId, matchedName, lat, lng, verifiedAt: FieldValue.serverTimestamp(), source: 'text-search', status,
        ...(hinted ? { hinted: true } : {}), ...(v ? { v } : {}), ...(match ? { match } : {}), ...(origin ? { origin } : {}), ...verdict,
      })
    );
  } catch (e) {
    console.warn(`place-photo: place-ID cache write failed for ${key}: ${e?.message || e}`);
  }
}

// A rating search that failed with a 429 or 5xx (catalogRatingMatch.js):
// with no doc yet, one is created as { status: 'search-failed', failedAt,
// placeId: null, matchedName, lat, lng, origin: 'rating' } (the same shape
// the photo route writes for its own failed search, origin 'photo'); a doc
// whose status means something to the photo route and the backfill ('ok',
// 'no-match') is never given a 'search-failed' status. Created only if it
// still doesn't exist, so a doc the read missed (Firestore slow) is never
// overwritten. On an existing doc only `failedAt` (ms) is merged in, so the
// rating waits SEARCH_FAILED_RETRY_MS before searching again and nothing
// else on it changes. The next real verdict (writePlaceId, a full set)
// clears it.
export async function markSearchFailed(key, { create = false, matchedName = null, lat = null, lng = null, now = Date.now() } = {}) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    if (create) {
      try {
        await withTimeout(ref.create({ status: 'search-failed', placeId: null, matchedName, lat, lng, origin: 'rating', failedAt: now }));
        return;
      } catch {
        // It exists after all: mark it as below.
      }
    }
    await withTimeout(ref.set({ failedAt: now }, { merge: true }));
  } catch (e) {
    console.warn(`place-photo: place-ID cache write failed for ${key}: ${e?.message || e}`);
  }
}

// The photo route's own verdict on an 'ok' doc whose ID it does not trust
// for a photo (a rating match, or an older doc that may be from the removed
// loose try): merged into the doc, never touching placeId, status or match,
// so the ID keeps working for ratings (catalogRatingMatch.js).
//   photoMatch: 'strict' (a strict Text Search found photoPlaceId) | 'none'
//     | 'search-failed' (the search failed with a Google 429/5xx; searched
//     again after SEARCH_FAILED_RETRY_MS)
//   photoCheckedName: the name that was searched; the verdict holds only for it
//   photoCheckedAt: ms since epoch
//   photoHinted: the search used the landmark's own Google name
//     (googleMatchHint.js); a 'none' found without one is checked again once
//     the landmark has one
export async function writePhotoVerdict(key, { photoMatch, photoPlaceId = null, photoCheckedName, photoHinted = false }) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    await withTimeout(ref.set({ photoMatch, photoPlaceId, photoCheckedName, photoCheckedAt: Date.now(), photoHinted: !!photoHinted }, { merge: true }));
  } catch (e) {
    console.warn(`place-photo: place-ID cache write failed for ${key}: ${e?.message || e}`);
  }
}

// A photo verdict whose own place ID went obsolete: only the verdict goes;
// placeId, status and match stay.
export async function clearPhotoVerdict(key) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    await withTimeout(ref.set({ photoMatch: null, photoPlaceId: null, photoCheckedName: null, photoCheckedAt: null, photoHinted: null }, { merge: true }));
  } catch (e) {
    console.warn(`place-photo: place-ID cache write failed for ${key}: ${e?.message || e}`);
  }
}

// The stored photo verdict on a kept 'ok' doc, if it still answers this
// request: same name searched, same spot, and young enough ('none' for
// noneMs, like a no-match; 'strict' for strictMs, like a stored ID;
// 'search-failed' for SEARCH_FAILED_RETRY_MS).
// hinted: the landmark has its own Google name now.
export function photoVerdictFor(doc, name, lat, lng, { noneMs, strictMs, hinted = false }) {
  if (!doc?.photoMatch || !Number.isFinite(doc.photoCheckedAt)) return null;
  if (!Number.isFinite(doc.lat) || !Number.isFinite(doc.lng) || distanceMeters(lat, lng, doc.lat, doc.lng) > MAX_DISTANCE_M) return null;
  if (normalizeName(doc.photoCheckedName) !== normalizeName(name) || !normalizeName(name)) return null;
  const age = Date.now() - doc.photoCheckedAt;
  if (doc.photoMatch === 'none') return age < noneMs && (!hinted || doc.photoHinted) ? 'none' : null;
  if (doc.photoMatch === 'strict' && doc.photoPlaceId) return age < strictMs ? 'strict' : null;
  if (doc.photoMatch === 'search-failed') return age < SEARCH_FAILED_RETRY_MS ? 'search-failed' : null;
  return null;
}

// A Text Search for this place failed with a Google 429/5xx (2026-12-14).
// A doc the route may replace gets the marker as its status:
// { status: 'search-failed', failedAt: <ms>, placeId: null, ... }, the same
// shape catalogRatingMatch.js writes; no place ID yet, and no new search
// before failedAt + SEARCH_FAILED_RETRY_MS. A kept doc (an 'ok' rating ID,
// another writer's no-match) keeps its status: the marker goes beside it as
// a photoMatch 'search-failed' verdict (writePhotoVerdict).
export async function writeSearchFailed(key, { matchedName, lat, lng, hinted = false }) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    await withTimeout(
      ref.set({
        status: 'search-failed', failedAt: Date.now(), placeId: null, matchedName, lat, lng,
        verifiedAt: FieldValue.serverTimestamp(), source: 'text-search', origin: 'photo', ...(hinted ? { hinted: true } : {}),
      })
    );
  } catch (e) {
    console.warn(`place-photo: place-ID cache write failed for ${key}: ${e?.message || e}`);
  }
}

// A 'search-failed' marker still inside its window: don't search yet. Honors
// another writer's marker (catalogRatingMatch.js) too, which may carry no
// name or spot; one that does only answers that name, near that spot, so a
// request with a junk name can't hold back the real landmark.
export function searchFailedFresh(doc, name, lat, lng) {
  if (doc?.status !== 'search-failed' || !Number.isFinite(doc.failedAt)) return false;
  if (Date.now() - doc.failedAt >= SEARCH_FAILED_RETRY_MS) return false;
  if (doc.matchedName == null) return true;
  if (normalizeName(doc.matchedName) !== normalizeName(name)) return false;
  return !Number.isFinite(doc.lat) || !Number.isFinite(doc.lng) || distanceMeters(lat, lng, doc.lat, doc.lng) <= MAX_DISTANCE_M;
}

export async function deletePlaceId(key) {
  const ref = placeIdDoc(key);
  if (!ref) return;
  try {
    await withTimeout(ref.delete());
  } catch (e) {
    console.warn(`place-photo: place-ID cache delete failed for ${key}: ${e?.message || e}`);
  }
}

export function verifiedMs(doc) {
  const v = doc?.verifiedAt;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' ? v : 0;
}
export const isFresh = (doc, windowMs) => Date.now() - verifiedMs(doc) < windowMs;

// The request's name/coordinates come from the client, so only trust a stored
// doc when they still describe the place it was verified for. A no-match doc
// stores the name that was searched (matchedName) and is only trusted for that
// same name, so a request with a junk name can't hide a real landmark's photo;
// an older no-match doc without a name is searched again once.
export function sameLandmark(doc, name, lat, lng) {
  if (!Number.isFinite(doc?.lat) || !Number.isFinite(doc?.lng)) return false;
  if (distanceMeters(lat, lng, doc.lat, doc.lng) > MAX_DISTANCE_M) return false;
  if (doc.status === 'no-match') {
    const searched = normalizeName(doc.matchedName);
    return !!searched && searched === normalizeName(name);
  }
  return namesMatch(name, doc.matchedName);
}

// How a stored 'ok' place ID was found, written on every new doc: 'strict'
// (Google's name passed namesMatch; matchedName is Google's name), 'hinted'
// (the landmark's own Google name) or 'known' (ratingSourceIds.json). The
// rating matcher writes 'rating', which is not enough for a photo.
export const STRICT_MATCHES = new Set(['strict', 'hinted', 'known']);

// Whether a stored 'ok' place ID may be used for a photo as it is: only when
// it records a strict, hinted or known match (2026-12-11). Every other doc
// (no `match`, from before this rule, which may be a rating match up to a
// kilometer off or a loose match; 'rating'; anything else) is kept for the
// ratings and gets its photo only through a strict verdict (place-photo.js).
export function strictlyMatched(doc) {
  return STRICT_MATCHES.has(doc?.match);
}

// The `origin` of a doc the photo route (or the admin photo backfill) wrote.
// Only such a doc may be deleted or replaced by the photo route, and
// catalogRatingMatch.js ignores a no-match with this origin (or with `v`,
// which only the photo route has ever written), so a photo verdict never
// hides a Google rating.
export const PHOTO_ORIGIN = 'photo';

// One short line per failed Google step, so a 502 can be diagnosed from
// Vercel's Logs. Step + HTTP status (or error name) + Google's own status
// word (RESOURCE_EXHAUSTED for a spent daily cap) + the landmark's cache key
// only: never the API key, the request headers or the rest of the body.
export function logFailure(step, detail, key) {
  console.warn(`place-photo: ${step} failed (${detail})${key ? ` for ${key}` : ''}`);
}

// Google's status word from an error reply ({ error: { status } }), or ''.
export async function googleErrorStatus(r) {
  try {
    const word = (await r.json())?.error?.status;
    return typeof word === 'string' && /^[A-Z_]{1,40}$/.test(word) ? word : '';
  } catch {
    return '';
  }
}

// "429 RESOURCE_EXHAUSTED", or just "429".
export const googleStatusText = (found) => [found?.status, found?.googleStatus].filter(Boolean).join(' ');

export async function fetchPlaceDetailsPhotos(placeId, apiKey) {
  const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    signal: timeoutSignal(),
    headers: { 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'photos' },
  });
  // 404 NOT_FOUND = obsolete ID; 400 = malformed/invalid ID.
  if (r.status === 404 || r.status === 400) return { ok: false, stale: true };
  if (!r.ok) return { ok: false, stale: false, status: r.status, googleStatus: await googleErrorStatus(r) };
  const data = await r.json();
  return { ok: true, photo: data?.photos?.[0] || null };
}

// `hint` (googleMatchHint.js): search for the landmark's Google name and
// accept a match up to `withinMeters` from its pin. Always namesMatch.
export async function textSearchMatch(name, lat, lng, apiKey, hint = null) {
  const query = hint?.name || name;
  const maxDistance = hint?.withinMeters || MAX_DISTANCE_M;
  const search = await fetch('https://places.googleapis.com/v1/places:searchText', {
    signal: timeoutSignal(),
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      // places.id is IDs-only (free tier), so it adds nothing on top of the Pro fields.
      'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.photos',
    },
    body: JSON.stringify({
      textQuery: query,
      maxResultCount: 5,
      locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: Math.max(SEARCH_RADIUS_M, maxDistance) } },
    }),
  });
  if (!search.ok) return { error: true, status: search.status, googleStatus: await googleErrorStatus(search) };
  const data = await search.json();
  const match = (data.places || []).find(
    (p) =>
      p?.photos?.[0]?.name &&
      p.location &&
      distanceMeters(lat, lng, p.location.latitude, p.location.longitude) <= maxDistance &&
      namesMatch(query, p.displayName?.text)
  );
  return { match: match || null };
}

