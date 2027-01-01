import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { fetchJson } from './friendlyError';
import { getCommunityPhoto } from './communityPhotos';
import { displayPhotoUrl } from './commonsFilePath';
import { googlePhotoBlocked } from './googlePhotoBlocked';

// Client side of the runtime photo fallback (api/place-photo.js, see
// docs/photos.md). Only ever called for a landmark with no image of its own.
//
// Google Maps Platform terms: a Google photo's URL and attributions live in
// memory for this page session only -- never localStorage/IndexedDB/Firestore
// -- and expire well before the short-lived photo URL could. What this device
// keeps between visits (localStorage, `STORE_KEY`) is only what isn't Google
// content: a place's shared community photo (our own Firebase Storage URL)
// and "this place has no photo" answers, so reopening the list doesn't ask
// again for those.
//
// Only a definite "no photo" is ever kept (2026-12-14): the server's 200
// with `none: true` (no strict match, or a match with no photos). An error,
// a timeout, a pause, a 429/502/503 or a place whose search can't run now
// ('search-unavailable', Google's daily Text Search cap) is never kept and
// never stays for long: before, those answers could leave tiles blank for
// hours even for places whose Google place ID is known (Park City, Handle).
//
// A transient 429/503 is one request's problem (2026-12-15): the server's
// daily-quota check could refuse a few of the 8 lookups at once with a 429
// 'daily-limit' that only meant "Firestore was busy" ('unavailable'), and
// that paused every photo on the device until the next hour, so the whole
// Park City list went blank. Now only a real cap (the reply's `reason` is
// 'user' or 'global') pauses everything, for CAP_PAUSE_MS; anything else is
// asked again with a short jittered exponential backoff (RATE_BACKOFF_MS),
// and a place that still fails answers "not yet" (placePhotoFailed), which
// tiles show as loading and ask again, never as "No photo yet".

// How long a Google photo's URL is reused in memory. Google documents the
// photoUri only as short-lived, and the edge may hand out a reply up to 4 h
// old (s-maxage plus stale-while-revalidate in api/place-photo.js), so this
// stays at 2 h; a URL that fails to load anyway is asked for once more
// (usePlacePhoto). Never written to the device (Google's terms, above).
export const GOOGLE_PHOTO_TTL_MS = 2 * 60 * 60 * 1000;
const SUCCESS_TTL_MS = GOOGLE_PHOTO_TTL_MS;
const FAILURE_TTL_MS = 5 * 60 * 1000;
// A place whose lookup failed (not "no photo") is asked again after this
// wait, doubling per failure in a row up to FAILURE_TTL_MS.
const FIRST_FAILURE_WAIT_MS = 30_000;
// 8 at once (was 6): the list asks for every place in it now, in order, and a
// screen of cards fills in without waiting on a long queue (2026-12-08).
const MAX_CONCURRENT = 8;
// A 401 pauses every lookup for a minute.
const PAUSE_MS = 60_000;
// The server's burst limit (a 429 with no code: too many lookups in a row
// from this device) pauses every lookup this long, instead of each place
// retrying on its own into the same limit (2026-12-15).
const BURST_PAUSE_MS = 60_000;
// The server's real daily cap (429 'daily-limit' with reason 'user' or
// 'global') pauses every lookup for this long, then they are asked again;
// not until the next hour (2026-12-15).
const CAP_PAUSE_MS = 10 * 60_000;
// Lookups queued during a pause this short wait it out and then run; a longer
// one (the server's daily cap) answers "no photo for now" at once, so tiles
// settle on their stored photo or "No photo yet" instead of waiting an hour.
const HOLD_MAX_MS = 90_000;
// Times one lookup is asked again after running into a pause.
const MAX_HELD = 1;
// A lookup that failed for this place alone (a 502, a 5xx, a timeout, the
// network) is asked again after these waits, then answers "no photo for now"
// for FAILURE_TTL_MS. It never pauses other places.
const RETRY_BACKOFF_MS = [1_000, 4_000];
// A transient 429/503 (the burst limit, the quota check busy, no code) is
// asked again after these steps, each jittered to between half and all of
// it so a list's lookups don't come back at the same moment.
const RATE_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000];
// A long pause (the server's daily cap) answers queued lookups "not now" so
// tiles stop shimmering, then asks for them again once it ends: at most this
// many times per place, each pause a longer wait than the last.
const MAX_REQUEUES = 2;

// Kept on this device between visits (see the terms note above). v2 since
// 2026-12-14: v1 could hold "no photo" answers from failed lookups, so it is
// dropped unread.
const STORE_KEY = 'lh.placePhoto.v2';
const OLD_STORE_KEYS = ['lh.placePhoto.v1'];
const KEEP_COMMUNITY_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_NONE_MS = 6 * 60 * 60 * 1000;
const STORE_MAX = 3000;

const cache = new Map(); // key -> { value, expires } | { promise, job }
const kept = new Map(); // key -> [value, expires], mirrored to localStorage
let active = 0;
const queue = [];
let pausedUntil = 0;
let resumeTimer = null;
let saveTimer = null;
const preloaded = new Set();
// key -> when this place's own failed lookup may be asked again (the hook's
// retry reads it through placePhotoRetryInMs(l)).
const retryAt = new Map();
// key -> landmark: lookups a long pause answered "not now", asked again
// when it ends; key -> how many times that happened (MAX_REQUEUES).
const held = new Map();
const requeues = new Map();
let requeueTimer = null;
const backoffTimers = new Set();
// key -> failures in a row (the wait before asking again doubles).
const failStreak = new Map();

const jittered = (ms) => Math.round(ms * (0.5 + Math.random() * 0.5));

export function placePhotoKey(l) {
  const lat = Number(l?.lat);
  const lng = Number(l?.lng);
  if (!l?.name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `${l.name}|${lat.toFixed(5)}|${lng.toFixed(5)}`;
}

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

// Picks up what an earlier visit kept, so those tiles know at once.
function hydrate() {
  const s = storage();
  if (!s) return;
  for (const old of OLD_STORE_KEYS) {
    try {
      s.removeItem(old);
    } catch {
      /* blocked storage: nothing to purge */
    }
  }
  try {
    const saved = JSON.parse(s.getItem(STORE_KEY) || '{}');
    const now = Date.now();
    for (const [key, entry] of Object.entries(saved)) {
      if (!Array.isArray(entry) || !(entry[1] > now)) continue;
      const [value, expires] = entry;
      if (value !== null && !(value?.community && typeof value.url === 'string' && /^https:\/\//.test(value.url))) continue;
      kept.set(key, [value, expires]);
      cache.set(key, { value, expires: Math.min(expires, now + SUCCESS_TTL_MS) });
    }
  } catch {
    /* a bad entry just means asking again */
  }
}
hydrate();

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const s = storage();
    if (!s) return;
    const now = Date.now();
    const out = {};
    const live = [...kept].filter(([, e]) => e[1] > now).slice(-STORE_MAX);
    for (const [key, entry] of live) out[key] = entry;
    try {
      s.setItem(STORE_KEY, JSON.stringify(out));
    } catch {
      /* storage full or blocked: memory still has it */
    }
  }, 500);
}

function keep(key, value, ms) {
  if (!ms) return;
  kept.delete(key);
  kept.set(key, [value, Date.now() + ms]);
  save();
}

function unkeep(key) {
  if (kept.delete(key)) save();
}

/** Drops a place's cached photo (its shared community photo was taken down). */
export function forgetPlacePhoto(l) {
  const key = placePhotoKey(l);
  if (!key) return;
  if (!cache.get(key)?.promise) cache.delete(key);
  unkeep(key);
}

/** Puts a just-shared community photo in the cache so tiles pick it up at once. */
export function primePlacePhoto(l, photo) {
  const key = placePhotoKey(l);
  if (!key) return;
  cache.set(key, { value: photo, expires: Date.now() + SUCCESS_TTL_MS });
  if (photo?.community) keep(key, photo, KEEP_COMMUNITY_MS);
}

/** Cached result: {url, attributions} | null (no photo) | undefined (unknown). */
export function peekPlacePhoto(l) {
  const key = placePhotoKey(l);
  const hit = key && cache.get(key);
  if (!hit || !('value' in hit)) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

/**
 * True when the cached "no photo" isn't a definite answer: a failed lookup
 * (offline, a 502, a transient 429/503) or one a pause answered "not now".
 * Tiles keep loading and ask again; only a definite none says "No photo yet".
 */
export function placePhotoFailed(l) {
  const key = placePhotoKey(l);
  const hit = key && cache.get(key);
  return !!(hit && 'value' in hit && (hit.failed || hit.notNow) && hit.expires >= Date.now());
}

// While lookups are paused (a 401 or a real cap), a place's "no photo" is kept only
// until the pause ends, then asked again: before, it stuck for 5 minutes and
// the Landmarks list showed an icon until you opened the place (owner,
// 2026-11-16).
const untilResume = () => Math.max(1000, pausedUntil - Date.now() + 500);
/**
 * ms until paused lookups resume (0 when not paused). Given a place, also
 * the wait before its own failed lookup may be asked again.
 */
export function placePhotoRetryInMs(l) {
  const now = Date.now();
  const key = l ? placePhotoKey(l) : null;
  const own = key ? (retryAt.get(key) || 0) - now : 0;
  return Math.max(0, pausedUntil - now, own);
}

// A 429 'daily-limit' is a real cap only when the server says whose:
// `reason` 'user' or 'global', or, from a server older than that field, its
// message. 'unavailable' (the quota check couldn't run) is not.
function capReason(e) {
  if (e?.reason === 'user' || e?.reason === 'global') return e.reason;
  if (e?.reason || e?.code !== 'daily-limit') return null;
  const msg = String(e?.userMessage || e?.message || '');
  if (/today's limit/i.test(msg)) return 'user';
  if (/paused for everyone/i.test(msg)) return 'global';
  return null;
}

async function request(l) {
  if (Date.now() < pausedUntil) return { paused: true };
  // Offline: not an answer; asked again shortly (the tile keeps loading).
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { value: null, ttl: 15_000, failed: true };
  const headers = await authHeaders();
  // Signed out asks too (owner, 2026-11-16); the server limits it per visitor.
  try {
    const q = new URLSearchParams({ name: l.name, lat: String(l.lat), lng: String(l.lng) });
    // Lets the server remember this landmark's Google place ID (never the photo).
    const region = l.region || l.regionId;
    if (region && l.id) {
      q.set('region', String(region));
      q.set('id', String(l.id));
    }
    // A landmark with its own Google name (googleMatch) asks on its own URL,
    // so a CDN answer cached from before it had one isn't reused.
    if (l.googleMatch) q.set('hint', '1');
    const data = await fetchJson(`${API_BASE}/api/place-photo?${q}`, { headers });
    if (data?.url && /^https:\/\//.test(data.url)) {
      const attributions = (Array.isArray(data.attributions) ? data.attributions : []).filter((a) => a?.name);
      return { value: { url: data.url, attributions }, ttl: SUCCESS_TTL_MS };
    }
    // A definite "no photo" (none: true): kept on this device for a few
    // hours (not Google content). Anything else without a URL (an older
    // edge-cached answer) is only remembered for this session.
    if (data?.none === true && data.url === null) return { value: null, ttl: SUCCESS_TTL_MS, keep: KEEP_NONE_MS };
    return { value: null, ttl: FAILURE_TTL_MS };
  } catch (e) {
    // This place's search can't run now (Google's daily Text Search cap):
    // its own "not now", never a pause for everyone, never kept.
    if (e?.status === 503 && e?.code === 'search-unavailable') return { value: null, ttl: FAILURE_TTL_MS, failed: true };
    // A real cap, no sign-in, or the server's burst limit (a 429 with no
    // code): every lookup waits.
    if (e?.status === 401 || (e?.status === 429 && (capReason(e) || !e?.code))) {
      const wait = e.status === 401 ? PAUSE_MS : capReason(e) ? CAP_PAUSE_MS : BURST_PAUSE_MS;
      pausedUntil = Math.max(pausedUntil, Date.now() + wait);
      return { paused: true };
    }
    // Any other 429/503 (the quota check busy, a 503 with no code): this
    // request alone is asked again shortly (RATE_BACKOFF_MS).
    if (e?.status === 429 || e?.status === 503) return { transient: true, limited: true };
    // Anything else (502, a timeout, the network) failed for this place
    // alone: asked again shortly (RETRY_BACKOFF_MS).
    return { transient: true };
  }
}

// A place's shared community photo (see communityPhotos.js) comes first: it
// is one cheap Firestore read and saves the Google lookup entirely. It is
// read a little ahead of the lookup (the next few in the queue), never for
// the whole list at once, and never holds up the queue's order.
const fromCommunity = (c) => ({ value: { url: c.url, attributions: [], community: true }, ttl: SUCCESS_TTL_MS, keep: KEEP_COMMUNITY_MS });
function readCommunity(job) {
  if (job.community) return job.community;
  job.community = getCommunityPhoto(job.l.region || job.l.regionId, job.l.id).catch(() => null);
  job.community.then((c) => {
    if (c && unqueue(job)) finish(job, fromCommunity(c));
  });
  return job.community;
}

// A place on the Google denylist (googlePhotoBlocked.js, 2026-12-31) never
// asks Google: its photo there showed a different place. A definite "no
// photo" for this session, so its tile settles on "No photo yet" at once.
async function run(job) {
  const c = await readCommunity(job);
  if (c) return fromCommunity(c);
  if (googlePhotoBlocked(job.l)) return { value: null, ttl: SUCCESS_TTL_MS };
  return request(job.l);
}

function unqueue(job) {
  const i = queue.indexOf(job);
  if (i < 0) return false;
  queue.splice(i, 1);
  return true;
}

function finish(job, r) {
  if (job.done) return;
  job.done = true;
  const out = r?.value ?? null;
  if (cache.get(job.key)?.job === job) {
    let ttl = r?.ttl ?? FAILURE_TTL_MS;
    if (r?.failed) {
      // Failures in a row wait longer each time: 30 s, 1 min, 2 min... 5 min.
      const n = failStreak.get(job.key) ?? 0;
      failStreak.set(job.key, n + 1);
      ttl = Math.min(ttl, FIRST_FAILURE_WAIT_MS * 2 ** n);
    } else failStreak.delete(job.key);
    cache.set(job.key, { value: out, expires: Date.now() + ttl, ...(r?.notNow ? { notNow: true } : {}), ...(r?.failed ? { failed: true } : {}) });
    // Only a definite answer is kept (r.keep); a failure never is.
    keep(job.key, out, r?.keep);
    if (r?.failed) retryAt.set(job.key, Date.now() + ttl);
    else retryAt.delete(job.key);
  }
  job.resolve(out);
}

// A long pause answered this lookup "not now": remember it, to ask again
// once the pause ends (bounded per place by MAX_REQUEUES).
function hold(job) {
  const n = (requeues.get(job.key) ?? 0) + 1;
  if (n > MAX_REQUEUES) return;
  requeues.set(job.key, n);
  held.set(job.key, job.l);
  scheduleRequeue();
}

function scheduleRequeue() {
  if (requeueTimer || !held.size) return;
  requeueTimer = setTimeout(() => {
    requeueTimer = null;
    if (Date.now() < pausedUntil) {
      scheduleRequeue();
      return;
    }
    const due = [...held];
    held.clear();
    for (const [key, l] of due) {
      const hit = cache.get(key);
      // Only a place still answered "not now" (nothing found since, no
      // lookup running) is asked again.
      if (hit && !hit.notNow) continue;
      cache.delete(key);
      lookup(l, 'list');
    }
  }, Math.max(0, pausedUntil - Date.now()) + 1_000);
}

// A lookup that failed for this place alone waits a moment, then goes back
// to the front of the queue; once its retries are used it answers "no photo
// for now" (never kept, asked again after FAILURE_TTL_MS).
function retryLater(job, limited) {
  const steps = limited ? RATE_BACKOFF_MS : RETRY_BACKOFF_MS;
  const n = limited ? job.limited : job.fails;
  if (n >= steps.length) {
    finish(job, { value: null, ttl: FAILURE_TTL_MS, failed: true });
    return;
  }
  const wait = jittered(steps[n]);
  if (limited) job.limited += 1;
  else job.fails += 1;
  const t = setTimeout(() => {
    backoffTimers.delete(t);
    if (job.done) return;
    queue.unshift(job);
    pump();
  }, wait);
  backoffTimers.add(t);
}

function pump() {
  const wait = pausedUntil - Date.now();
  if (wait > 0) {
    if (wait > HOLD_MAX_MS) {
      // Tiles stop shimmering now; each place is asked again when it ends.
      for (const job of queue.splice(0)) {
        finish(job, { value: null, ttl: untilResume(), notNow: true });
        hold(job);
      }
    } else if (!resumeTimer) {
      // Resume promptly: the held lookups run the moment the pause ends.
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        pump();
      }, wait + 50);
    }
    return;
  }
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    active += 1;
    run(job)
      .then(
        (r) => {
          // Ran into a pause: back to the front of the queue, asked again
          // when it ends (a long pause answers "no photo for now").
          if (r?.paused && job.tries < MAX_HELD && placePhotoRetryInMs() <= HOLD_MAX_MS) {
            job.tries += 1;
            queue.unshift(job);
          } else if (r?.paused) {
            finish(job, { value: null, ttl: untilResume(), notNow: true });
            hold(job);
          } else if (r?.transient) {
            retryLater(job, r.limited);
          } else {
            finish(job, r);
          }
        },
        () => finish(job, { value: null, ttl: FAILURE_TTL_MS, failed: true })
      )
      .finally(() => {
        active -= 1;
        pump();
      });
  }
  for (const job of queue.slice(0, MAX_CONCURRENT)) readCommunity(job);
}

// mode: 'keep' (a caller awaiting the answer; never dropped), 'tile' (a tile
// on screen; dropped from the queue once no tile shows it and the list no
// longer has it), 'list' (the list's prefetch).
function lookup(l, mode) {
  const key = placePhotoKey(l);
  if (!key) return Promise.resolve(null);
  const hit = cache.get(key);
  if (hit?.promise) {
    mark(hit.job, mode);
    return hit.promise;
  }
  const cached = peekPlacePhoto(l);
  if (cached !== undefined) return Promise.resolve(cached);
  const job = { key, l, tries: 0, fails: 0, limited: 0, pins: 0, kept: false, listed: false, done: false, community: null };
  const promise = new Promise((resolve) => {
    job.resolve = resolve;
  });
  mark(job, mode);
  cache.set(key, { promise, job });
  queue.push(job);
  pump();
  return promise;
}

function mark(job, mode) {
  if (!job) return;
  if (mode === 'keep') job.kept = true;
  else if (mode === 'tile') job.pins += 1;
  else job.listed = true;
}

// Takes a queued lookup nobody wants any more out of the queue (the list
// moved on before it ran: a first "All cities" page before GPS picks the
// city, a filter changed). One already running is left to finish.
function dropIfUnwanted(job) {
  if (job.kept || job.pins > 0 || job.listed || !unqueue(job)) return;
  job.done = true;
  if (cache.get(job.key)?.job === job) cache.delete(job.key);
  job.resolve(null);
}

/** Fetches (deduped per session, at most MAX_CONCURRENT in flight). Resolves to {url, attributions} or null. Never rejects. */
export function loadPlacePhoto(l, { tile = false } = {}) {
  return lookup(l, tile ? 'tile' : 'keep');
}

/** A tile that asked with { tile: true } no longer shows this place. */
export function releasePlacePhoto(l) {
  const key = placePhotoKey(l);
  const job = key && cache.get(key)?.job;
  if (!job || job.done) return;
  job.pins = Math.max(0, job.pins - 1);
  dropIfUnwanted(job);
}

/** A tile came on screen: its lookup goes to the front of the queue. */
export function promotePlacePhoto(l) {
  const key = placePhotoKey(l);
  const job = key && cache.get(key)?.job;
  if (job && unqueue(job)) {
    queue.unshift(job);
    pump();
  }
}

// The URL the tile loads first: a stored Wikimedia original through
// Special:FilePath, as LandmarkThumb does (usePhotoAttempts).
function firstImage(l) {
  if (l.images?.[0]) return displayPhotoUrl(l.images[0]);
  // Never a street or neighborhood photo (owner, 2026-12-11).
  return peekPlacePhoto(l)?.url || null;
}

function preload(src) {
  if (!src || preloaded.has(src) || typeof Image === 'undefined') return;
  preloaded.add(src);
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  img.decode?.().catch(() => {});
}

// The Landmarks list hands over every place it shows, in its order (current
// page first), as soon as it has them (2026-12-08: a photo on every tile the
// moment the list opens). Each call replaces the last: lookups still queued
// for places the list no longer shows are dropped, and the rest run in the
// new order. Places with their own stored photo never cost a lookup. The
// first `preload` places also have the photo their tile shows first (stored,
// else a Google photo already known) fetched and decoded now. Google results stay in this module's memory (Google's terms).
// lookup (true, false, or a test per place) decides which places may start a
// Google lookup; the rest are only preloaded, and their queued list lookups
// are dropped like those of places the list no longer shows (2026-12-08: the
// list holds them back until it knows your city).
export function prefetchPlacePhotos(landmarks, { preload: preloadCount = 0, lookup: mayLookUp = true } = {}) {
  const order = new Map();
  let i = 0;
  for (const l of landmarks || []) {
    if (!l || !l.name) continue;
    if (i++ < preloadCount) preload(firstImage(l));
    if (l.images?.length) continue;
    if (!mayLookUp || (typeof mayLookUp === 'function' && !mayLookUp(l))) continue;
    const key = placePhotoKey(l);
    if (!key || order.has(key)) continue;
    order.set(key, order.size);
    if (peekPlacePhoto(l) === undefined) lookup(l, 'list');
  }
  for (const job of [...queue]) {
    job.listed = order.has(job.key);
    dropIfUnwanted(job);
  }
  // Tiles on screen elsewhere first, then the list's order.
  const rank = (job) => (order.has(job.key) ? order.get(job.key) : -1);
  queue.sort((a, b) => rank(a) - rank(b));
  pump();
}

export function resetPlacePhotoCache() {
  cache.clear();
  kept.clear();
  queue.length = 0;
  pausedUntil = 0;
  preloaded.clear();
  retryAt.clear();
  failStreak.clear();
  held.clear();
  requeues.clear();
  clearTimeout(resumeTimer);
  resumeTimer = null;
  clearTimeout(requeueTimer);
  requeueTimer = null;
  for (const t of backoffTimers) clearTimeout(t);
  backoffTimers.clear();
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    storage()?.removeItem(STORE_KEY);
  } catch {
    /* nothing kept */
  }
}
