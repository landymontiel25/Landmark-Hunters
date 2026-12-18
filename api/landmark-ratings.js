import { readFileSync } from 'node:fs';
import { guardAiAccount, guardAiRequest, takeAiCall } from './_lib/aiGuard.js';
import { withCors } from './_lib/cors.js';
import { FETCHERS } from './_lib/ratingSources.js';
import { CUSTOM_ID_PREFIX, customGooglePlaceId } from './_lib/customRatingMatch.js';
import { catalogGooglePlaceId, SearchUnavailableError } from './_lib/catalogRatingMatch.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { OUTSIDE_SOURCES, ratingKey } from '../src/lib/ratingSources.js';
import { canonicalRegionId, getLandmark } from '../src/data/regions.js';

// GET /api/landmark-ratings?region=&id=[&detail=1]
// POST /api/landmark-ratings { items } (a batch, see batchHandler below)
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

// One place's answer, the body of a single GET:
//   { landmarkId, detail, sources, googleNoRating[, googleRetryAfterMs] }
// The batch (POST) runs the same lookup for each of its places, so the
// place_id lookup, the Text Search match and Google's field mask live here
// once. `name`, `lat` and `lng` let a catalog place with no known ID be
// matched (api/_lib/catalogRatingMatch.js).
export async function lookupRatings({ region, id, name = '', lat, lng, detail = false }) {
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
    try {
      const googlePlaceId = await catalogLookup({
        region: canonical,
        id,
        name: String(name || '').slice(0, 200),
        lat: Number(lat),
        lng: Number(lng),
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
  return { landmarkId: id, detail, sources, googleNoRating, ...(searchFailed && !sources.google ? { googleRetryAfterMs: GOOGLE_RETRY_AFTER_MS } : {}) };
}

// ---- Batch: POST { items: [{ region, id, name?, lat?, lng? }] } ------------
// The trip planner's Reviews order (src/lib/useTopRatings.js
// usePickerReviews, 2026-12-18) asks for up to BATCH_MAX places at once
// instead of one request each, 6 at a time, which took up to 20 s for 200.
// Here they run BATCH_CONCURRENCY at a time. Same gates as a single GET,
// and each place counts toward them exactly as one GET does: the sign-in
// and App Check once, then the burst limit (RATINGS_LIMIT) and the daily
// allowance (ai-ratings) once per place, taken just before its lookup. The
// first place a limit refuses stops the rest (they cost nothing); what was
// already answered is still sent, with `limited` saying why in plain words.
// Nothing answered and a limit hit: a 429 with the same words. Google's
// terms are unchanged: nothing is stored, Cache-Control: no-store.
//
// Answers: { ratings: { 'region/id': { google, googleNoRating[,
// googleRetryAfterMs] } }[, limited: { kind, reason?, error }] }, keyed by
// the region and id as sent. google is { rating, count, url, snippets: [] }
// or null. A place whose lookup failed (googleNoRating false, google null)
// or didn't finish within BATCH_BUDGET_MS is left out or sent as a failure;
// the app orders it with the unanswered ones.
export const BATCH_MAX = 200;
export const BATCH_CONCURRENCY = 25;
// Every Google call has its own 6 s timeout (RATINGS_TIMEOUT_MS in
// api/_lib/ratingSources.js). The batch answers by this time with what's
// in, well under the function's maxDuration (30 s in vercel.json), and
// starts no lookup after it.
export const BATCH_BUDGET_MS = 20 * 1000;

// What the picker says when a limit stops the batch (no dashes or
// exclamation marks: the picker's lines are plain).
export const BATCH_LIMIT_TEXT = {
  burst: 'Too many Google review lookups in a row. Try Reviews again in a few minutes.',
  user: "You've hit today's limit for Google review lookups. It resets at midnight Pacific time.",
  global: 'Google review lookups are paused for everyone for the rest of today. Try again tomorrow.',
  unavailable: "Google review lookups aren't available right now. Try again in a few minutes.",
};
const limitText = (call) => BATCH_LIMIT_TEXT[call.kind === 'burst' ? 'burst' : call.reason] || BATCH_LIMIT_TEXT.unavailable;

function batchItems(body) {
  let parsed = body;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  const raw = parsed?.items;
  if (!Array.isArray(raw) || !raw.length || raw.length > BATCH_MAX) return null;
  const seen = new Set();
  const items = [];
  for (const it of raw) {
    const region = String(it?.region || '');
    const id = String(it?.id || '');
    if (!SAFE.test(region) || !SAFE.test(id)) continue;
    const key = `${region}/${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ key, region, id, name: String(it?.name || '').slice(0, 200), lat: it?.lat, lng: it?.lng });
  }
  return items.length ? items : null;
}

async function batchHandler(req, res, account) {
  const items = batchItems(req.body);
  if (!items) {
    res.status(400).json({ error: `Send 1 to ${BATCH_MAX} landmarks.` });
    return;
  }
  const deadline = Date.now() + BATCH_BUDGET_MS;
  const ratings = {};
  let limited = null;
  let next = 0;
  const worker = async () => {
    while (!limited && next < items.length && Date.now() < deadline) {
      const it = items[next];
      next += 1;
      const call = await takeAiCall(req, account, { key: 'landmark-ratings', ...RATINGS_LIMIT });
      if (!call.ok) {
        limited = limited || { kind: call.kind, ...(call.reason ? { reason: call.reason } : {}), error: limitText(call) };
        return;
      }
      try {
        const one = await lookupRatings({ ...it, detail: false });
        ratings[it.key] = { google: one.sources.google, googleNoRating: one.googleNoRating, ...(one.googleRetryAfterMs ? { googleRetryAfterMs: one.googleRetryAfterMs } : {}) };
      } catch (e) {
        console.warn(`landmark-ratings: batch lookup failed for ${it.key} (${why(e)})`);
      }
    }
  };
  const workers = Promise.all(Array.from({ length: Math.min(BATCH_CONCURRENCY, items.length) }, worker));
  let timer;
  const budget = new Promise((resolve) => {
    timer = setTimeout(resolve, Math.max(0, deadline - Date.now()));
  });
  await Promise.race([workers, budget]);
  clearTimeout(timer);
  // A copy: a lookup still running past the budget can't change what's sent.
  const answered = { ...ratings };
  res.setHeader?.('Cache-Control', 'no-store');
  if (limited && !Object.keys(answered).length) {
    res.status(429).json({ ...(limited.kind === 'daily' ? { code: 'daily-limit', reason: limited.reason } : {}), error: limited.error, limited });
    return;
  }
  res.status(200).json({ ratings: answered, ...(limited ? { limited } : {}) });
}

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (req.method === 'POST') {
    const account = await guardAiAccount(req, res, { key: 'landmark-ratings' });
    if (!account) return;
    await batchHandler(req, res, account);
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
  const body = await lookupRatings({ region, id, name: req.query?.name, lat: req.query?.lat, lng: req.query?.lng, detail: req.query?.detail === '1' });
  // Never cached by browsers or the CDN (see above).
  res.setHeader?.('Cache-Control', 'no-store');
  res.status(200).json(body);
}

export default withCors(handler);
