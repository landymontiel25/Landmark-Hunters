import { readFileSync } from 'node:fs';
import { guardBilledRequest } from './_lib/billedGuard.js';
import { withCors } from './_lib/cors.js';
import { timeoutSignal, isTimeoutError } from './_lib/upstream.js';
import { PLACE_ID_NO_MATCH_RETRY_MS, PLACE_ID_REFRESH_MS } from './_lib/placeIdConstants.js';
import { googleMatchFor } from './_lib/googleMatchHint.js';
import {
  normalizeName,
  namesMatch,
  safeUri,
  placeIdKey,
  readPlaceId,
  writePlaceId,
  deletePlaceId,
  isFresh,
  sameLandmark,
  logFailure,
  fetchPlaceDetailsPhotos,
  textSearchMatch,
  strictlyMatched,
  writePhotoVerdict,
  clearPhotoVerdict,
  photoVerdictFor,
  markSearchFailed,
  searchFailedFresh,
  googleStatusText,
  PHOTO_ORIGIN,
  NO_MATCH_VERSION,
} from './_lib/placeLookup.js';

// Runtime photo fallback for landmarks that have no image of their own.
// Resolves the landmark to a Google place (Places API (New) Text Search,
// tight location bias + strict name match -- a wrong place's photo is never
// shown), then asks the Place Photos media endpoint for a short-lived
// photoUri and returns it with the photographer attribution Google requires
// the app to display next to the image.
//
// Google Maps Platform terms: image bytes are never re-hosted and photo
// names / photoUris are never stored -- each view fetches a fresh photo
// reference. The one thing persisted is the place ID (which the terms allow)
// in the server-only place_ids collection, so the expensive Text Search runs
// once per landmark instead of on every view. Plus the CDN's few hours on
// this JSON (Cache-Control below).
//
// Cost control: see docs/photos.md for the SKU math.

export { normalizeName, namesMatch };

// Google place IDs already known per landmark ("region/id" ->
// { googlePlaceId }), the same file the ratings use. A landmark listed there
// gets its photo straight from that ID (free Place Details, photos only), so
// it never depends on Text Search finding it. Read once per instance.
let knownIds = null;
function knownPlaceId(region, id) {
  if (!knownIds) {
    try {
      knownIds = JSON.parse(readFileSync(new URL('../src/data/ratingSourceIds.json', import.meta.url), 'utf8'));
    } catch (e) {
      console.warn(`place-photo: no known place IDs (${e?.message || e})`);
      knownIds = {};
    }
  }
  if (typeof region !== 'string' || typeof id !== 'string' || !region || !id) return null;
  const pid = knownIds[`${region}/${id}`]?.googlePlaceId;
  return typeof pid === 'string' && pid ? pid : null;
}
// Tests only.
export const _setKnownPlaceIds = (map) => {
  knownIds = map;
};

// Places whose Google photo showed a different place, or ski runs with no
// Google listing (src/data/googlePhotoBlocked.json, audit 2026-12-31): the
// app never asks for them, and this route answers a definite "no photo"
// without touching Google or Firestore, so older builds and direct callers
// stop getting the wrong photo too. Read once per instance.
let blockedIds = null;
function photoBlocked(region, id) {
  if (!blockedIds) {
    try {
      blockedIds = JSON.parse(readFileSync(new URL('../src/data/googlePhotoBlocked.json', import.meta.url), 'utf8'));
    } catch (e) {
      console.warn(`place-photo: no blocked list (${e?.message || e})`);
      blockedIds = {};
    }
  }
  if (typeof region !== 'string' || typeof id !== 'string' || !region || !id) return false;
  return Object.prototype.hasOwnProperty.call(blockedIds, `${region}/${id}`);
}
// Tests only.
export const _setBlockedPhotoIds = (map) => {
  blockedIds = map;
};

// Lookups per 10 minutes for one signed-out visitor (per IP).
export const ANON_LIMIT = 120;

// Edge only (s-maxage), never the browser's own cache: the CDN may reuse this
// JSON for a few hours across users; max-age=0 keeps clients re-asking us.
const EDGE_CACHE = 'public, max-age=0, s-maxage=10800, stale-while-revalidate=3600';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!process.env.GOOGLE_PLACES_API_KEY) {
    res.status(503).json({ error: 'Photos are not set up yet. Add GOOGLE_PLACES_API_KEY in Vercel.' });
    return;
  }
  // Signed out works too (owner, 2026-11-16: every landmark has a photo for
  // everyone). A signed-in account gets 300 lookups per 10 minutes (the
  // Landmarks list loads a page's photos and the next page's up front, 50 a
  // page turn); a signed-out visitor gets 120 per 10 minutes per IP, so one
  // visitor can't run up the bill.
  // Through the billed-request guard (anti-farming item 5): App Check, the
  // burst limit, and a daily cap per account / IP and across everyone
  // (usageQuota.js 'google-photos'), failing closed.
  // Signed out allowed (owner, 2026-11-16, kept in the attack 9 audit,
  // 2026-12-18): the website's Map and Landmarks list show photos signed
  // out; billedGuard.js halves the per-IP daily cap.
  if (!(await guardBilledRequest(req, res, { key: 'place-photo', scope: 'google-photos', what: 'Photo', limit: 300, anonLimit: ANON_LIMIT, windowMs: 10 * 60 * 1000, allowSignedOut: true }))) return;

  const name = String(req.query?.name ?? '').trim();
  const rawLat = req.query?.lat;
  const rawLng = req.query?.lng;
  const lat = rawLat === '' || rawLat == null ? NaN : Number(rawLat);
  const lng = rawLng === '' || rawLng == null ? NaN : Number(rawLng);
  if (!name || name.length > 150 || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: 'Missing or invalid name or location.' });
    return;
  }

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const cacheKey = placeIdKey(req.query?.region, req.query?.id);
  // Failures say whose they are (2026-12-14). 502 'upstream': this place's
  // lookup failed this time (a Google 5xx, a timeout); worth asking again
  // soon. 503 'search-unavailable': this place needs a Text Search and none
  // can run now (Google's daily SearchTextRequest cap, or a recent failure's
  // marker); other places, a known place ID's included, are unaffected, so
  // the client never pauses everything over it. Neither is a "no photo", and
  // neither is cached anywhere. Only a 200 with `none: true` is a definite
  // "no photo".
  const fail = () => res.status(502).json({ error: 'Could not look up a photo.', code: 'upstream' });
  const searchUnavailable = () => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({ error: 'Photo search is unavailable for this place right now.', code: 'search-unavailable' });
  };
  let step = 'photo lookup'; // which Google call the catch below was in
  const noPhoto = () => {
    // A confident "no photo" is cacheable too -- saves paying again.
    res.setHeader('Cache-Control', EDGE_CACHE);
    res.status(200).json({ url: null, attributions: [], none: true });
  };
  if (photoBlocked(req.query?.region, req.query?.id)) {
    noPhoto();
    return;
  }
  try {
    const cached = cacheKey ? await readPlaceId(cacheKey) : null;
    const hint = googleMatchFor(req.query?.region, req.query?.id, name);
    const trusted = cached && sameLandmark(cached, name, lat, lng);
    // Who may touch a stored doc (2026-12-11):
    // - direct: an 'ok' ID whose match is strict, hinted or known
    //   (STRICT_MATCHES) is used for the photo as it is. Nothing else is.
    // - kept: EVERY other 'ok' doc (a rating match from catalogRatingMatch.js,
    //   an older doc with no `match`, or an unknown one) keeps its placeId,
    //   status and match untouched, because the Google ratings use it. Its
    //   photo is only ever served through a strict verdict stored beside it
    //   (photoMatch / photoPlaceId, writePhotoVerdict).
    // - own: only a doc this route wrote itself (origin 'photo'; a no-match
    //   with `v` too) may be deleted (its ID went obsolete) or replaced. The
    //   route never writes a no-match over an 'ok' doc, and never replaces
    //   another writer's no-match (catalogRatingMatch.js): its own "no photo"
    //   goes beside it as a verdict, so neither writer undoes the other and
    //   each searches at most once per window.
    // - A direct ID from another writer (a rating 'hinted' doc) is kept too:
    //   a verdict beside it, once there is one, wins over its ID (say the ID
    //   went obsolete).
    let okDoc = cached?.status === 'ok' && !!cached.placeId;
    const own = cached?.origin === PHOTO_ORIGIN;
    const ownNoMatch = cached?.status === 'no-match' && (own || cached.v != null);
    const foreignNoMatch = cached?.status === 'no-match' && !ownNoMatch;
    const direct = okDoc && trusted && strictlyMatched(cached);
    let kept = (okDoc && !(direct && own)) || foreignNoMatch;
    let verdict = kept ? photoVerdictFor(cached, name, lat, lng, { noneMs: PLACE_ID_NO_MATCH_RETRY_MS, strictMs: PLACE_ID_REFRESH_MS, hinted: !!hint }) : null;
    const storedId = verdict === 'strict' ? cached.photoPlaceId : direct && !verdict ? cached.placeId : null;
    let placeId = null;
    let photo = null;

    if (storedId) {
      // Place Details with the photos field only = the free "IDs Only" SKU.
      const details = await fetchPlaceDetailsPhotos(storedId, apiKey);
      if (details.ok) {
        placeId = storedId;
        photo = details.photo;
        // Past the refresh window: this free call just re-verified the ID.
        if (direct && own && !isFresh(cached, PLACE_ID_REFRESH_MS)) await writePlaceId(cacheKey, cached);
      } else if (details.stale && storedId === cached.placeId && own) {
        console.warn(`place-photo: stored place ID for ${cacheKey} is obsolete; re-searching once`);
        await deletePlaceId(cacheKey);
        okDoc = false; // gone: the search below may store a new one
      } else if (details.stale) {
        // Not ours to remove (the ratings may use it): clear only the photo
        // verdict, and check the photo again as a kept doc. The verdict that
        // check stores is what the next view reads, not the dead ID.
        console.warn(`place-photo: photo place ID for ${cacheKey} is obsolete; re-searching once`);
        if (cacheKey) await clearPhotoVerdict(cacheKey);
        kept = true;
        verdict = null;
      } else {
        logFailure('photo lookup', `Google status ${googleStatusText(details)}`, cacheKey);
        fail();
        return;
      }
    }

    // No trusted stored ID: a known Google place ID for this landmark
    // (ratingSourceIds.json) comes before any stored no-match or Text Search.
    // Obsolete, or no photo on it: Text Search as before.
    const knownId = placeId ? null : knownPlaceId(req.query?.region, req.query?.id);
    if (knownId) {
      const details = await fetchPlaceDetailsPhotos(knownId, apiKey);
      if (details.ok && details.photo?.name) {
        placeId = knownId;
        photo = details.photo;
        // A kept doc keeps its ID: the known one goes beside it as the
        // photo's. Otherwise stored under the catalog name, so the next view
        // trusts it.
        if (cacheKey && kept) await writePhotoVerdict(cacheKey, { photoMatch: 'strict', photoPlaceId: placeId, photoCheckedName: name.slice(0, 200), photoHinted: !!hint });
        else if (cacheKey) await writePlaceId(cacheKey, { status: 'ok', placeId, matchedName: name.slice(0, 200), lat, lng, match: 'known', origin: PHOTO_ORIGIN });
      } else if (details.stale) {
        console.warn(`place-photo: known place ID for ${req.query?.region}/${req.query?.id} is obsolete; searching`);
      } else if (!details.ok) {
        logFailure('photo lookup', `Google status ${googleStatusText(details)}`, cacheKey);
        fail();
        return;
      }
    }

    // A "no match" from before the landmark had its Google name
    // (googleMatchHint.js) says nothing about that name: search again.
    // Likewise one older than NO_MATCH_VERSION.
    if (!placeId && trusted && ownNoMatch && (hint ? cached.hinted : cached.hinted || cached.v >= NO_MATCH_VERSION) && isFresh(cached, PLACE_ID_NO_MATCH_RETRY_MS)) {
      noPhoto();
      return;
    }
    // A kept ID whose strict photo check found nothing within the same
    // window (and with the same hint): no photo, and no search on every view.
    if (!placeId && verdict === 'none') {
      noPhoto();
      return;
    }

    // A recent Text Search for this place failed (a Google 429/5xx, most
    // often the daily SearchTextRequest cap): no new one before failedAt +
    // SEARCH_FAILED_RETRY_MS, so one failing place can't burn the cap again
    // on every view. Whichever writer marked it (the cap is shared), or an
    // older photoMatch 'search-failed' verdict beside a kept doc.
    if (!placeId && (verdict === 'search-failed' || searchFailedFresh(cached, name, lat, lng))) {
      searchUnavailable();
      return;
    }

    if (!placeId) {
      step = 'search';
      const found = await textSearchMatch(name, lat, lng, apiKey, hint);
      if (found.error) {
        logFailure('search', `Google status ${googleStatusText(found)}`, cacheKey);
        if (found.status === 429 || found.status >= 500) {
          // Mark it (markSearchFailed, shared with catalogRatingMatch.js), so
          // the next views, and the rating, wait out SEARCH_FAILED_RETRY_MS:
          // a 'search-failed' doc where there is none, else only `failedAt`
          // merged in, so a doc's status, ID and verdict stay.
          if (cacheKey) await markSearchFailed(cacheKey, { create: true, matchedName: name.slice(0, 200), lat, lng, origin: PHOTO_ORIGIN });
          searchUnavailable();
          return;
        }
        fail();
        return;
      }
      // Nothing strict: no photo. There is no looser second try (owner,
      // 2026-12-11): a nearby place sharing a word or two ("Coral Gables ...")
      // is not this place, and its photo would be the wrong one.
      if (!found.match) {
        if (cacheKey && kept) await writePhotoVerdict(cacheKey, { photoMatch: 'none', photoCheckedName: name.slice(0, 200), photoHinted: !!hint });
        // Never over an 'ok' doc or another writer's no-match (kept above).
        // origin 'photo': catalogRatingMatch.js ignores this no-match, so a
        // rating is never hidden by it (and carries it over as a verdict).
        else if (cacheKey && !okDoc) await writePlaceId(cacheKey, { status: 'no-match', placeId: null, matchedName: name.slice(0, 200), lat, lng, ...(hint ? { hinted: true } : {}), v: NO_MATCH_VERSION, origin: PHOTO_ORIGIN });
        noPhoto();
        return;
      }
      placeId = found.match.id || null;
      photo = found.match.photos[0];
      if (cacheKey && placeId && kept) {
        // The kept ID stays (ratings); the photo's own ID goes beside it.
        await writePhotoVerdict(cacheKey, { photoMatch: 'strict', photoPlaceId: placeId, photoCheckedName: name.slice(0, 200), photoHinted: !!hint });
      } else if (cacheKey && placeId && !okDoc && !foreignNoMatch) {
        // A hinted match is stored under the catalog name, so the next view
        // trusts it (sameLandmark compares names).
        const matchedName = hint ? name : String(found.match.displayName?.text || '');
        await writePlaceId(cacheKey, { status: 'ok', placeId, matchedName: matchedName.slice(0, 200), lat, lng, ...(hint ? { hinted: true } : {}), match: hint ? 'hinted' : 'strict', origin: PHOTO_ORIGIN });
      }
    }

    if (!photo?.name) {
      noPhoto();
      return;
    }
    step = 'image fetch';
    const media = await fetch(`https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=800&skipHttpRedirect=true`, {
      signal: timeoutSignal(),
      headers: { 'X-Goog-Api-Key': apiKey },
    });
    if (!media.ok) {
      logFailure('image fetch', `Google status ${media.status}`, cacheKey);
      fail();
      return;
    }
    const url = safeUri((await media.json())?.photoUri);
    if (!url) {
      logFailure('image fetch', 'no https photoUri in the reply', cacheKey);
      fail();
      return;
    }
    const attributions = (photo.authorAttributions || [])
      .map((a) => ({ name: String(a?.displayName || '').slice(0, 100), uri: safeUri(a?.uri) }))
      .filter((a) => a.name);

    res.setHeader('Cache-Control', EDGE_CACHE);
    res.status(200).json({ url, attributions });
  } catch (e) {
    if (isTimeoutError(e)) logFailure('timeout', `during ${step}`, cacheKey);
    else logFailure(step, `error ${e?.name || 'Error'}`, cacheKey);
    fail();
  }
}

export default withCors(handler);
