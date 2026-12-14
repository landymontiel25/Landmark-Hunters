import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Client side of api/landmark-ratings.js (docs/ratings.md). Google's and
// Tripadvisor's terms forbid caching ratings and reviews, so nothing is
// written to storage: real answers stay in this module's memory while the
// app is open (`remembered` below) and are gone on reload: only a request already in flight is shared (two
// rows for the same landmark make one call). At most 24 run at once so a
// long list never floods the network, and a 401/429/503 pauses new calls
// for a minute.
//
// Since 2026-12-14 a failure is not final while it may pass soon (owner:
// users never see an error where a rating goes). A lookup that lands in a
// pause waits it out and then asks; one that gets another non-2xx or a
// network error is asked once more after RETRY_DELAY_MS (MAX_RETRIES, kept
// to one so a bad minute never bursts against the server's 300 calls per 10
// minutes). No wait ever runs past MAX_WAIT_MS from when the lookup was
// asked for, so a placeholder never shimmers for long: a retry or a pause
// that would end later resolves as failed at once, which every surface
// shows as nothing (and the next view asks again).

// 24 at once: Top Landmarks looks up a whole city (up to 120 places) on its
// first open, so twice the old 12 halves the wait for its order.
// How long a screen waits before it looks anything up (owner, 2026-11-10).
// Since 2026-12-08 only a search (typing) and Popular's ranking wait; the
// page on screen and the next one ask at once.
export const LOOKUP_DELAY_MS = 500;
const MAX_CONCURRENT = 24;
const PAUSE_MS = 60 * 1000;
const PAUSE_STATUSES = [401, 429, 503];
// Retries after a 5xx (other than 503) or a network error, and the wait
// before one. A 401/429/503 waits out the pause instead.
export const MAX_RETRIES = 1;
export const RETRY_DELAY_MS = 2000;
// The longest a lookup waits on retries and pauses, from when it was asked.
export const MAX_WAIT_MS = 20 * 1000;
// A lookup may wait out a pause this many times before it gives up.
const MAX_PAUSE_WAITS = 2;

// Who goes first when more than MAX_CONCURRENT are waiting (owner,
// 2026-12-08: the page on screen must never queue behind other work). The
// page you're on, then the next page, then everything else (Popular's
// ranking, a place's page, the Map sheet) in the order asked. A place already
// waiting moves up when a more urgent caller asks for it.
export const RATING_PRIORITY = { page: 0, nextPage: 1, normal: 2 };

const inFlight = new Map(); // key -> { promise, job }
// key -> answer, for as long as the app stays open (memory only, never
// storage). Every surface (the Map's preload, the Landmarks tab, its cards,
// the Map sheet, a place's page) shares it, so each place costs one Google
// lookup per app session instead of one per surface (owner, 2026-11-08:
// the daily lookup cap ran out). Only real answers are kept; a failure is
// asked again.
const remembered = new Map();
let active = 0;
const queue = []; // jobs not started yet, most urgent first
const waiting = new Set(); // jobs waiting out a pause or a backoff
let pausedUntil = 0;
let seq = 0;

const before = (a, b) => a.priority < b.priority || (a.priority === b.priority && a.seq < b.seq);
function enqueue(job) {
  let i = queue.length;
  while (i > 0 && before(job, queue[i - 1])) i -= 1;
  queue.splice(i, 0, job);
}
function unqueue(job) {
  const i = queue.indexOf(job);
  if (i < 0) return false;
  queue.splice(i, 1);
  return true;
}
// Back in the queue after `ms` (a pause or a backoff); it keeps its place
// among lookups of the same priority.
function later(job, ms) {
  waiting.add(job);
  job.timer = setTimeout(() => {
    job.timer = null;
    waiting.delete(job);
    enqueue(job);
    pump();
  }, Math.max(0, ms));
}
// Stops a lookup that is waiting to be asked again. True when it was.
function unwait(job) {
  if (!job.timer) return false;
  clearTimeout(job.timer);
  job.timer = null;
  waiting.delete(job);
  return true;
}

function pump() {
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    active += 1;
    job.run().finally(() => {
      active -= 1;
      pump();
    });
  }
}

// A caller with a `signal` (a page of the list) only wants the answer while
// it shows; one without (Popular, a place's page) always does. A lookup that
// hasn't started is dropped once nobody wants it, so flipping Next, Next,
// Next doesn't pay for pages nobody read (owner, 2026-11-10). One already
// running finishes.
function claim(job, priority, signal) {
  if (priority < job.priority && unqueue(job)) {
    job.priority = priority;
    enqueue(job);
  } else if (priority < job.priority && job.timer) {
    job.priority = priority; // goes back in at the new priority
  }
  if (!signal) {
    job.kept = true;
    return;
  }
  job.waiters += 1;
  signal.addEventListener(
    'abort',
    () => {
      job.waiters -= 1;
      if (job.kept || job.waiters > 0 || !(unqueue(job) || unwait(job))) return;
      if (inFlight.get(job.key)?.job === job) inFlight.delete(job.key);
      job.resolve(FAILED);
    },
    { once: true }
  );
}

const EMPTY = { google: null, googleNoRating: false };
// A lookup that gave up (every try failed) or was dropped: no Google answer.
// Every surface shows nothing for it (owner, 2026-12-14: never an error
// line), and it is never remembered, so the next view asks again.
const FAILED = { google: null, googleNoRating: false, failed: true };
// Signed out: no lookup is made, so no surface may say Google has none; they
// say "Sign in to see Google reviews" instead (GOOGLE_SIGNED_OUT_TEXT).
export const SIGNED_OUT = { google: null, googleNoRating: false, signedOut: true };

// Resolves to { google } (a result or null) plus
// googleNoRating (true only when the server says Google has no rating for the
// place; any failure leaves it false) and `failed` (true when the lookup
// gave up after its tries, or the server answered without Google's; signed
// out it's false) and `signedOut` (true when
// nothing was asked because you're signed out). Never throws. `priority`
// (RATING_PRIORITY) orders it among lookups still waiting; `signal` (an
// AbortSignal) lets a caller that moved on drop it before it starts.
export function loadLandmarkRatings(landmark, { detail = false, fetchImpl = fetch, priority = RATING_PRIORITY.normal, signal } = {}) {
  const region = landmark?.regionId ?? landmark?.region;
  const id = landmark?.id;
  if (!region || !id) return Promise.resolve(EMPTY);
  const key = `${region}/${id}|${detail ? 1 : 0}`;
  if (remembered.has(key)) return Promise.resolve(remembered.get(key));
  // A card can show what the place's page already got: the same rating and
  // count, with the review quotes the card never shows.
  const pageKey = `${region}/${id}|1`;
  if (!detail && remembered.has(pageKey)) return Promise.resolve(remembered.get(pageKey));
  if (signal?.aborted) return Promise.resolve(FAILED);
  const shared = inFlight.get(key);
  if (shared) {
    claim(shared.job, priority, signal);
    return shared.promise;
  }
  const job = { key, priority, seq: (seq += 1), kept: false, waiters: 0, retries: 0, pauseWaits: 0, timer: null, deadline: Date.now() + MAX_WAIT_MS };
  const promise = new Promise((resolve) => {
    job.resolve = resolve;
  });
  // Ask again after `ms`, unless nobody wants it any more (every page that
  // asked moved on) or that would run past its deadline: then it's failed.
  const again = (ms) => {
    if ((!job.kept && job.waiters <= 0) || Date.now() + ms > job.deadline) return job.resolve(FAILED);
    later(job, ms);
  };
  // Paused after a 401/429/503: places already answered still show
  // (remembered, above); the rest wait out the pause, then ask.
  const waitOutPause = () => {
    job.pauseWaits += 1;
    if (job.pauseWaits > MAX_PAUSE_WAITS) return job.resolve(FAILED);
    again(pausedUntil - Date.now());
  };
  // A 5xx or a network error: asked once more.
  const retry = () => {
    job.retries += 1;
    if (job.retries > MAX_RETRIES) return job.resolve(FAILED);
    again(RETRY_DELAY_MS);
  };
  job.run = async () => {
    if (Date.now() < pausedUntil) return waitOutPause();
    try {
      const headers = await authHeaders();
      if (!headers.Authorization) return job.resolve(SIGNED_OUT); // signed out: nothing asked
      // The name and spot let the server match a landmark it has no Google ID
      // for yet (api/_lib/catalogRatingMatch.js).
      const where = Number.isFinite(landmark.lat) && Number.isFinite(landmark.lng) && landmark.name ? { name: landmark.name, lat: String(landmark.lat), lng: String(landmark.lng) } : {};
      const qs = new URLSearchParams({ region, id, ...where, ...(detail ? { detail: '1' } : {}) });
      const r = await fetchImpl(`${API_BASE}/api/landmark-ratings?${qs}`, { headers });
      if (PAUSE_STATUSES.includes(r.status)) {
        pausedUntil = Date.now() + PAUSE_MS;
        return waitOutPause();
      }
      if (!r.ok) return retry();
      const body = await r.json().catch(() => null);
      const answer = {
        google: body?.sources?.google || null,
        googleNoRating: body?.googleNoRating === true,
      };
      // The server answered but Google's lookup failed on its side
      // (docs/ratings.md). Not asked again here: the server already waits
      // out a failed Google search (api/_lib/catalogRatingMatch.js), and the
      // next view asks again since it isn't remembered.
      if (!answer.google && !answer.googleNoRating) answer.failed = true;
      if (answer.google || answer.googleNoRating) remembered.set(key, answer);
      job.resolve(answer);
    } catch {
      retry();
    }
  };
  const done = promise.finally(() => {
    if (inFlight.get(key)?.job === job) inFlight.delete(key);
  });
  inFlight.set(key, { promise: done, job });
  claim(job, priority, signal);
  enqueue(job);
  pump();
  return done;
}

// Tests only.
export function _resetLandmarkRatings() {
  inFlight.clear();
  remembered.clear();
  queue.length = 0;
  for (const job of waiting) clearTimeout(job.timer);
  waiting.clear();
  active = 0;
  pausedUntil = 0;
  seq = 0;
}
