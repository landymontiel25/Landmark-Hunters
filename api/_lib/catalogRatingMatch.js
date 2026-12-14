import { classifyMatch } from './ratingMatch.js';
import { searchGoogleText, isRetryableSearchError } from './customRatingMatch.js';
import { readPlaceId, writePlaceId, markSearchFailed, placeIdKey, isFresh, verifiedMs, PHOTO_ORIGIN } from './placeLookup.js';
import { PLACE_ID_NO_MATCH_RETRY_MS, SEARCH_FAILED_RETRY_MS } from './placeIdConstants.js';
import { placeTypeFor } from '../../src/lib/presence.js';
import { googleMatchFor } from './googleMatchHint.js';
import { distanceMeters, namesMatch } from './placeLookup.js';

// Google ratings for every catalog landmark (owner, 2026-10-29: every
// landmark should have ratings). The hand-picked and imported places get
// their Google IDs from scripts/match-rating-sources.mjs into
// src/data/ratingSourceIds.json; a landmark added to the catalog since (or one
// the script left for review) has none, so the first time anyone asks for its
// ratings it is matched here, like a user-added landmark
// (customRatingMatch.js): the shared place_ids/{region}__{id} cache first
// (api/place-photo.js fills it too), else one Google Text Search and the same
// strict match. Only the place ID is saved (the one thing Google lets us
// keep), or a "no match" note that is tried again after 30 days.
//
// A district or park (an "area") whose single Google match shares its name
// but sits farther off than the sure radius is accepted too: an area's pin
// is rarely at the spot Google puts it. Any other place needs a sure match.
//
// A search Google refuses with a 429 or 5xx (the daily SearchTextRequest cap,
// docs/photos.md "Owner setup") leaves a `failedAt` mark on the doc
// (markSearchFailed) and throws; for SEARCH_FAILED_RETRY_MS after that the
// lookup throws SearchUnavailableError without searching (2026-12-14:
// before, every view of every unmatched place searched again and kept the
// cap used up all day). A 'search-failed' doc the photo route wrote (same
// shape, origin 'photo') is waited out the same way: the cap is shared. A
// photo verdict on the doc (photoMatch, 'search-failed' included) is carried
// into any doc this writes, never read here.

export class SearchUnavailableError extends Error {
  constructor(message = 'google search waiting after a failed search') {
    super(message);
    this.name = 'SearchUnavailableError';
  }
}

const REVIEW_NAME_MATCH = /^name matches but/;

export async function catalogGooglePlaceId(
  { region, id, name, lat, lng, categories = [] },
  { read = readPlaceId, write = writePlaceId, search: rawSearch = searchGoogleText, markFailed = markSearchFailed, now = Date.now } = {}
) {
  const key = placeIdKey(region, id);
  if (!key) return null;
  const doc = await read(key);
  if (doc?.status === 'ok' && typeof doc.placeId === 'string' && doc.placeId) return doc.placeId;
  const hint = googleMatchFor(region, id, typeof name === 'string' ? name.trim().slice(0, 200) : '');
  // A "no match" from before the landmark had its Google name says nothing about that name.
  // One the photo route wrote (origin 'photo', or `v`, which only it writes)
  // only says its strict photo search found nothing: the rating looks for itself.
  const photoNoMatch = doc?.origin === PHOTO_ORIGIN || doc?.v != null;
  if (doc?.status === 'no-match' && !photoNoMatch && (!hint || doc.hinted) && isFresh(doc, PLACE_ID_NO_MATCH_RETRY_MS)) return null;
  if (typeof name !== 'string' || !name.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const failedAt = msOf(doc?.failedAt);
  if (failedAt != null && now() - failedAt < SEARCH_FAILED_RETRY_MS) throw new SearchUnavailableError();

  const landmark = { name: name.trim().slice(0, 200), lat, lng, categories };
  // Google refused the search (quota or outage): mark it and rethrow, so the
  // next views wait instead of searching again.
  const search = async (l) => {
    try {
      return await rawSearch(l);
    } catch (e) {
      if (isRetryableSearchError(e)) await markFailed(key, { create: !doc, matchedName: landmark.name, lat, lng, now: now() });
      throw e;
    }
  };
  // The photo route's answer stays with the doc this writes (2026-12-11):
  // its verdict, or its own no-match turned into one, so the photo route
  // doesn't search again for a doc it no longer wrote (place-photo.js).
  const verdict = photoVerdictOf(doc, photoNoMatch);
  let found = null;
  if (hint) {
    // googleMatchHint.js: the landmark names its Google listing.
    const hits = await search({ ...landmark, name: hint.name });
    found = hits.find((c) => Number.isFinite(c.lat) && distanceMeters(lat, lng, c.lat, c.lng) <= hint.withinMeters && namesMatch(hint.name, c.name)) || null;
    await write(key, { status: found ? 'ok' : 'no-match', placeId: found ? String(found.id) : null, matchedName: landmark.name, lat, lng, hinted: true, ...(found ? { match: 'hinted' } : {}), origin: 'rating', ...verdict });
    return found ? String(found.id) : null;
  }
  const match = classifyMatch(landmark, await search(landmark));
  if (match.status === 'sure') found = match.candidate || { id: match.id, name: landmark.name };
  else if (match.status === 'review' && REVIEW_NAME_MATCH.test(match.reason || '') && placeTypeFor(landmark) === 'area') {
    found = (match.candidates || []).find((c) => c.nameMatch) || null;
  }
  // match: 'rating': found by the rating matcher, which accepts more than the
  // photo route's strict rule (an area up to a kilometer or more off). The
  // photo route keeps this ID for ratings but checks a photo strictly on its
  // own (place-photo.js, photoMatch).
  await write(
    key,
    found
      ? { status: 'ok', placeId: String(found.id), matchedName: found.name || landmark.name, lat, lng, match: 'rating', origin: 'rating', ...verdict }
      : { status: 'no-match', placeId: null, matchedName: landmark.name, lat, lng, origin: 'rating', ...verdict }
  );
  return found ? String(found.id) : null;
}

// A stored time as ms: a number, a Firestore Timestamp or a Date.
function msOf(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return null;
}

// The photo fields to carry into the doc the rating writes: a photo verdict
// already on it, or the photo route's own no-match as a 'none' verdict for
// the name it searched, dated when it searched.
function photoVerdictOf(doc, photoNoMatch) {
  if (doc?.photoMatch) {
    const { photoMatch, photoPlaceId = null, photoCheckedName = null, photoCheckedAt = null, photoHinted = false } = doc;
    return { photoMatch, photoPlaceId, photoCheckedName, photoCheckedAt, photoHinted: !!photoHinted };
  }
  if (doc?.status === 'no-match' && photoNoMatch && doc.matchedName) {
    return { photoMatch: 'none', photoPlaceId: null, photoCheckedName: doc.matchedName, photoCheckedAt: verifiedMs(doc), photoHinted: !!doc.hinted };
  }
  return {};
}
