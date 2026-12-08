import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { fetchJson } from './friendlyError';
import { getCommunityPhoto } from './communityPhotos';
import { displayPhotoUrl } from './commonsFilePath';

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

const SUCCESS_TTL_MS = 2 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 5 * 60 * 1000;
// 8 at once (was 6): the list asks for every place in it now, in order, and a
// screen of cards fills in without waiting on a long queue (2026-12-08).
const MAX_CONCURRENT = 8;
// A 401/429/503 pauses every lookup for a minute, to protect the quota.
const PAUSE_MS = 60_000;
// Lookups queued during a pause this short wait it out and then run; a longer
// one (the server's daily cap) answers "no photo for now" at once, so tiles
// settle on their stored or street photo instead of waiting an hour.
const HOLD_MAX_MS = 90_000;
// Times one lookup is asked again after running into a pause.
const MAX_HELD = 1;

// Kept on this device between visits (see the terms note above).
const STORE_KEY = 'lh.placePhoto.v1';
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

// While lookups are paused (a 401/429/503), a place's "no photo" is kept only
// until the pause ends, then asked again: before, it stuck for 5 minutes and
// the Landmarks list showed an icon until you opened the place (owner,
// 2026-11-16).
const untilResume = () => Math.max(1000, pausedUntil - Date.now() + 500);
/** ms until paused lookups resume (0 when not paused). */
export function placePhotoRetryInMs() {
  return Math.max(0, pausedUntil - Date.now());
}

// The server's daily cap won't lift in a minute: wait for the next hour.
function nextHour() {
  const d = new Date();
  d.setMinutes(60, 0, 0);
  return Math.max(d.getTime(), Date.now() + PAUSE_MS);
}

async function request(l) {
  if (Date.now() < pausedUntil) return { paused: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { value: null, ttl: 15_000 };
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
    // No photo: kept on this device for a few hours (not Google content).
    if (!data?.url || !/^https:\/\//.test(data.url)) return { value: null, ttl: SUCCESS_TTL_MS, keep: KEEP_NONE_MS };
    const attributions = (Array.isArray(data.attributions) ? data.attributions : []).filter((a) => a?.name);
    return { value: { url: data.url, attributions }, ttl: SUCCESS_TTL_MS };
  } catch (e) {
    // Back off entirely on auth/rate-limit/unconfigured so a long list can't storm the API.
    if ([401, 429, 503].includes(e?.status)) {
      const until = e?.code === 'daily-limit' ? nextHour() : Date.now() + PAUSE_MS;
      pausedUntil = Math.max(pausedUntil, until);
      return { paused: true };
    }
    return { value: null, ttl: FAILURE_TTL_MS };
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

async function run(job) {
  const c = await readCommunity(job);
  return c ? fromCommunity(c) : request(job.l);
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
    cache.set(job.key, { value: out, expires: Date.now() + (r?.ttl ?? FAILURE_TTL_MS) });
    keep(job.key, out, r?.keep);
  }
  job.resolve(out);
}

function pump() {
  const wait = pausedUntil - Date.now();
  if (wait > 0) {
    if (wait > HOLD_MAX_MS) {
      for (const job of queue.splice(0)) finish(job, { value: null, ttl: untilResume() });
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
          } else {
            finish(job, r?.paused ? { value: null, ttl: untilResume() } : r);
          }
        },
        () => finish(job, { value: null, ttl: FAILURE_TTL_MS })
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
  const job = { key, l, tries: 0, pins: 0, kept: false, listed: false, done: false, community: null };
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
  const google = peekPlacePhoto(l)?.url;
  if (google) return google;
  return l.fallbackImage ? displayPhotoUrl(l.fallbackImage) : null;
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
// else a Google photo already known, else the street fallback) fetched and
// decoded now. Google results stay in this module's memory (Google's terms).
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
  clearTimeout(resumeTimer);
  resumeTimer = null;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    storage()?.removeItem(STORE_KEY);
  } catch {
    /* nothing kept */
  }
}
