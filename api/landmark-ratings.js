import { readFileSync } from 'node:fs';
import { guardAiRequest } from './_lib/aiGuard.js';
import { withCors } from './_lib/cors.js';
import { FETCHERS } from './_lib/ratingSources.js';
import { CUSTOM_ID_PREFIX, customGooglePlaceId } from './_lib/customRatingMatch.js';
import { catalogGooglePlaceId, SearchUnavailableError } from './_lib/catalogRatingMatch.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { OUTSIDE_SOURCES, ratingKey } from '../src/lib/ratingSources.js';
import { canonicalRegionId, getLandmark } from '../src/data/regions.js';

// GET /api/landmark-ratings?region=&id=[&detail=1]
// Ratings for one landmark from each outside source (docs/ratings.md):
//   { sources: { google: {...} | null }, googleNoRating[, googleRetryAfterMs] }
// A source with no ID for this landmark, no key, no data or an error is
// null; the request itself still answers 200. googleNoRating says the null
// is final (no Google listing, or one with no rating), not an error.
// googleRetryAfterMs: Google's search failed, ask again no sooner than this.
//
// Keys stay here: GOOGLE_PLACES_API_KEY and TRIPADVISOR_API_KEY are server
// env vars and never appear in a response. Sign-in plus a per-account limit,
// the same gate the AI endpoints use (api/_lib/aiGuard.js), since every call
// is billed. No result is cached: Google and Tripadvisor allow storing only
// their IDs (src/data/ratingSourceIds.json), never ratings or reviews.
// robots.txt blocks this path: Tripadvisor requires review text to load
// through a call crawlers can't fetch.

// 300 in 10 minutes: Top Landmarks looks up up to 120 places per open
// (src/lib/useTopRatings.js), plus the rows and pages you open.
export const RATINGS_LIMIT = { limit: 300, windowMs: 10 * 60 * 1000 };

// When the Google ID couldn't be found because Text Search failed or is
// waiting out Google's cap (catalogRatingMatch.js), the answer tells the app
// to ask again no sooner than this (googleRetryAfterMs). The app asks again
// until it gets a real answer (src/lib/landmarkRatings.js, 2026-12-15);
// without this it would ask every few minutes for a search that can't run
// for hours, spending the per-account limits on nothing.
export const GOOGLE_RETRY_AFTER_MS = 30 * 60 * 1000;

let idsCache = null;
export function ratingIds() {
  if (!idsCache) {
    try {
      idsCache = JSON.parse(readFileSync(new URL('../src/data/ratingSourceIds.json', import.meta.url), 'utf8'));
    } catch (e) {
      console.warn(`landmark-ratings: no ID map (${e?.message || e})`);
      idsCache = {};
    }
  }
  return idsCache;
}
export const _setRatingIds = (map) => {
  idsCache = map;
};

let customLookup = (id) => customGooglePlaceId(adminDb(), id);
// Tests only.
export const _setCustomLookup = (fn) => {
  customLookup = fn;
};

// A catalog landmark with no ID in the map: matched here the first time
// anyone asks (api/_lib/catalogRatingMatch.js). The name and coordinates come
// from the request, as they do for photos; the match is checked against them.
let catalogLookup = (l) => catalogGooglePlaceId(l);
// Tests only.
export const _setCatalogLookup = (fn) => {
  catalogLookup = fn;
};

// A place Google has no listing for by its nature: a ski run (2026-12-14).
// Without a known ID it is answered googleNoRating with no Text Search, so
// Park City's runs don't spend the daily SearchTextRequest cap (docs/photos.md
// "Owner setup") the lifts, lodges and restaurants need. Lifts still look up.
export function cannotHaveGoogleListing(landmark) {
  return !!landmark && (!!landmark.skiRun || landmark.parkCityGroup === 'Run');
}

// The error of a failed lookup as one log line: Google's HTTP status and the
// start of its error body (customRatingMatch.js googleSearchError), or the
// error's name. Never the key.
const why = (e) => String(e?.message || e?.name || 'error').slice(0, 300);

const ID_FIELD = { google: 'googlePlaceId' };
const SAFE = /^[A-Za-z0-9_.:-]{1,100}$/;

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const account = await guardAiRequest(req, res, { key: 'landmark-ratings', ...RATINGS_LIMIT });
  if (!account) return;

  const region = String(req.query?.region || '');
  const id = String(req.query?.id || '');
  if (!SAFE.test(region) || !SAFE.test(id)) {
    res.status(400).json({ error: 'Missing or invalid landmark.' });
    return;
  }
  const detail = req.query?.detail === '1';
  let ids = ratingIds()[ratingKey(canonicalRegionId(region), id)] || {};
  // A landmark a user added: its Google ID lives on its own doc, found the
  // first time anyone asks (api/_lib/customRatingMatch.js).
  let customLookupFailed = false;
  if (!ids.googlePlaceId && id.startsWith(CUSTOM_ID_PREFIX)) {
    try {
      const googlePlaceId = await customLookup(id);
      if (googlePlaceId) ids = { ...ids, googlePlaceId };
    } catch (e) {
      customLookupFailed = true;
      console.warn(`landmark-ratings: custom match failed for ${id} (${why(e)})`);
    }
  }

  const canonical = canonicalRegionId(region);
  let searchFailed = false;
  const catalogEntry = id.startsWith(CUSTOM_ID_PREFIX) ? null : getLandmark(canonical, id);
  if (!ids.googlePlaceId && !id.startsWith(CUSTOM_ID_PREFIX) && !cannotHaveGoogleListing(catalogEntry)) {
    const name = String(req.query?.name || '').slice(0, 200);
    const lat = Number(req.query?.lat);
    const lng = Number(req.query?.lng);
    try {
      const googlePlaceId = await catalogLookup({
        region: canonical,
        id,
        name,
        lat,
        lng,
        categories: catalogEntry?.categories || [],
      });
      if (googlePlaceId) ids = { ...ids, googlePlaceId };
    } catch (e) {
      // Either way the app keeps its placeholder and asks again after
      // googleRetryAfterMs; a search waiting out a failed one
      // (SearchUnavailableError) made no Google call.
      customLookupFailed = true;
      searchFailed = true;
      if (e instanceof SearchUnavailableError) console.warn(`landmark-ratings: catalog match skipped for ${canonical}/${id} (search failed recently, waiting)`);
      else console.warn(`landmark-ratings: catalog match failed for ${canonical}/${id} (${why(e)})`);
    }
  }

  const results = await Promise.allSettled(
    OUTSIDE_SOURCES.map((s) => (ids[ID_FIELD[s]] ? FETCHERS[s](ids[ID_FIELD[s]], { detail }) : Promise.resolve(null)))
  );
  const sources = {};
  OUTSIDE_SOURCES.forEach((s, i) => {
    const r = results[i];
    if (r.status === 'rejected') console.warn(`landmark-ratings: ${s} failed for ${canonical}/${id} (${why(r.reason)})`);
    sources[s] = r.status === 'fulfilled' ? r.value || null : null;
  });

  // True only when Google has nothing to show for this place: we have no
  // Google listing for it (a ski run among them), or the listing has no
  // rating. A failed lookup leaves it false; the app then keeps its
  // placeholder and asks again until a real answer comes (2026-12-15).
  const g = results[OUTSIDE_SOURCES.indexOf('google')];
  const googleNoRating = !customLookupFailed && (!ids.googlePlaceId || (g.status === 'fulfilled' && !g.value));

  // Never cached by browsers or the CDN (see above).
  res.setHeader?.('Cache-Control', 'no-store');
  res.status(200).json({ landmarkId: id, detail, sources, googleNoRating, ...(searchFailed && !sources.google ? { googleRetryAfterMs: GOOGLE_RETRY_AFTER_MS } : {}) });
}

export default withCors(handler);
