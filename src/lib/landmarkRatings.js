import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Client side of api/landmark-ratings.js (docs/ratings.md). Google's and
// Tripadvisor's terms forbid caching ratings and reviews, so nothing is
// written to storage: real answers stay in this module's memory while the
// app is open (`remembered` below) and are gone on reload; a request already
// in flight is shared (two rows for the same landmark make one call).
//
// Since 2026-12-15 a transient failure is never final. About 1 in 6 requests
// under load got a 429 "isn't available right now" from the server's quota
// store, and the old client paused every lookup for a minute and then gave
// up, so ratings vanished. Now each lookup on its own is asked again after a
// growing, jittered wait (backoffDelay) until it gets a real answer: a 429
// that isn't a genuine cap, a 401, a 408, any 5xx, a network error, a call
// that takes longer than FETCH_TIMEOUT_MS, or a 200 where Google's side
// failed (no rating and no googleNoRating). Its line stays a placeholder
// meanwhile. A lookup asked without a signal (nothing can drop it) gives up
// after MAX_UNWATCHED_ATTEMPTS failures. Only a genuine cap, read from the 429's text
// (api/_lib/usageQuota.js quotaMessage, api/_lib/aiGuard.js), pauses every
// lookup: the burst limit for BURST_PAUSE_MS, a daily cap (yours or
// everyone's) for DAILY_CAP_PAUSE_MS, then they ask again. Only a lookup
// nobody wants any more (every page that asked moved on) or a 4xx that
// can't pass (a bad landmark) resolves as failed, which shows nothing.

// At most 6 at once (2026-12-15: 24 at once set off the server's quota
// contention).
// How long a screen waits before it looks anything up (owner, 2026-11-10).
// Since 2026-12-08 only a search (typing) and Popular's ranking wait; the
// page on screen and the next one ask at once.
export const LOOKUP_DELAY_MS = 500;
export const MAX_CONCURRENT = 6;
// The wait before asking again after a transient failure: doubles each time
// from BACKOFF_BASE_MS up to BACKOFF_MAX_MS (backoffDelay).
export const BACKOFF_BASE_MS = 2000;
export const BACKOFF_MAX_MS = 5 * 60 * 1000;
// A call with no answer by then counts as a transient failure.
export const FETCH_TIMEOUT_MS = 15 * 1000;
// Genuine caps: every lookup waits this long, then asks again.
export const BURST_PAUSE_MS = 60 * 1000;
export const DAILY_CAP_PAUSE_MS = 30 * 60 * 1000;
// A lookup no caller can drop (one asked without a signal) gives up as
// failed after this many transient failures, so nothing retries all session
// for a screen that's gone. One a screen still wants (a signal) keeps trying.
export const MAX_UNWATCHED_ATTEMPTS = 5;
// The longest a server's retry hint (googleRetryAfterMs) holds a place back.
const MAX_HINT_MS = 60 * 60 * 1000;

// The wait before try number `attempt` + 1: a ceiling that doubles each
// time (BACKOFF_BASE_MS, then twice that, up to BACKOFF_MAX_MS), jittered in
// its upper half so places that failed together don't ask again together.
export function backoffDelay(attempt, random = Math.random) {
  const ceiling = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1));
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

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
// key -> { attempts, until }: a place's transient failures this session and
// when it may be asked next. Kept when the lookup is dropped, so a page you
// leave and come back to waits out the rest instead of asking at once;
// cleared by a real answer.
const backoff = new Map();
let active = 0;
const queue = []; // jobs not started yet, most urgent first
const waiting = new Set(); // jobs waiting out a backoff
let pausedUntil = 0; // a genuine cap: nothing starts before this
let pauseTimer = null;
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
// Back in the queue after `ms` (a backoff); it keeps its place among
// lookups of the same priority.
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

// Starts what's queued, up to MAX_CONCURRENT. During a cap's pause nothing
// starts; the queue is picked up again when it ends.
function pump() {
  const pause = pausedUntil - Date.now();
  if (pause > 0) {
    if (queue.length && !pauseTimer) {
      pauseTimer = setTimeout(() => {
        pauseTimer = null;
        pump();
      }, pause);
    }
    return;
  }
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    active += 1;
    job.run().finally(() => {
      active -= 1;
      pump();
    });
  }
}

// What a non-2xx answer means: { pause } for a genuine cap, { final } for a
// 4xx that can't pass, else {} (transient: asked again after a backoff).
function readFailure(status, body) {
  if (status === 429) {
    if (body?.code !== 'daily-limit') return { pause: BURST_PAUSE_MS }; // "Too many requests in a row"
    const text = String(body?.error || '');
    // Your daily limit, or everyone's. Anything else ("isn't available right
    // now": the quota store was busy) is transient.
    if (/today.s limit|paused for everyone/i.test(text)) return { pause: DAILY_CAP_PAUSE_MS };
    return {};
  }
  if (status === 401 || status === 408 || status >= 500) return {};
  return { final: true };
}

// One call, its body read, or a throw after FETCH_TIMEOUT_MS.
async function ask(fetchImpl, url, headers) {
  const ctrl = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl?.abort();
      reject(new Error('timeout'));
    }, FETCH_TIMEOUT_MS);
  });
  const call = (async () => {
    const r = await fetchImpl(url, { headers, ...(ctrl ? { signal: ctrl.signal } : {}) });
    const body = typeof r.json === 'function' ? await r.json().catch(() => null) : null;
    return { status: r.status, ok: r.ok, body };
  })();
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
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
// A lookup nobody wants any more, or one the server refused for good (a
// 4xx other than 401/408/429): no Google answer. Every surface shows nothing
// for it (owner, 2026-12-14: never an error line), and it is never
// remembered, so the next view asks again.
const FAILED = { google: null, googleNoRating: false, failed: true };
// Signed out: no lookup is made, so no surface may say Google has none; they
// say "Sign in to see Google reviews" instead (GOOGLE_SIGNED_OUT_TEXT).
export const SIGNED_OUT = { google: null, googleNoRating: false, signedOut: true };

// Resolves to { google } (a result or null) plus googleNoRating (true only
// when the server says Google has no rating for the place) and `failed`
// (true when nobody wants the answer any more, or the server refused the
// lookup for good) and `signedOut` (true when nothing was asked because
// you're signed out). A transient failure doesn't resolve: it's asked again
// until a real answer comes. Never throws. `priority` (RATING_PRIORITY)
// orders it among lookups still waiting; `signal` (an AbortSignal) lets a
// caller that moved on drop it while it isn't running.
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
  // A batch (loadLandmarkRatingsBatch) asking for this place: its answer,
  // or this lookup as usual when the batch got none.
  const batched = !detail && batchPending.get(key);
  if (batched) return batched.then((a) => a || loadLandmarkRatings(landmark, { detail, fetchImpl, priority, signal }));
  const shared = inFlight.get(key);
  if (shared) {
    claim(shared.job, priority, signal);
    return shared.promise;
  }
  const job = { key, priority, seq: (seq += 1), kept: false, waiters: 0, timer: null, tries: 0 };
  const promise = new Promise((resolve) => {
    job.resolve = resolve;
  });
  const wanted = () => job.kept || job.waiters > 0;
  // A transient failure: asked again after this place's next backoff (or
  // the server's hint, if longer), unless nobody wants it any more.
  const retry = (hintMs = 0) => {
    const b = backoff.get(key) || { attempts: 0, until: 0 };
    b.attempts += 1;
    const hint = Math.min(Math.max(0, Number(hintMs) || 0), MAX_HINT_MS);
    b.until = Date.now() + Math.max(backoffDelay(b.attempts), hint);
    backoff.set(key, b);
    job.tries += 1;
    // Past MAX_UNWATCHED_ATTEMPTS only a screen that can drop it keeps it.
    if (job.kept && job.tries >= MAX_UNWATCHED_ATTEMPTS) job.kept = false;
    if (!wanted()) return job.resolve(FAILED);
    later(job, b.until - Date.now());
  };
  job.run = async () => {
    // A batch answered it while it waited: no second call.
    if (remembered.has(key)) return job.resolve(remembered.get(key));
    try {
      const headers = await authHeaders();
      if (!headers.Authorization) return job.resolve(SIGNED_OUT); // signed out: nothing asked
      // The name and spot let the server match a landmark it has no Google ID
      // for yet (api/_lib/catalogRatingMatch.js).
      const where = Number.isFinite(landmark.lat) && Number.isFinite(landmark.lng) && landmark.name ? { name: landmark.name, lat: String(landmark.lat), lng: String(landmark.lng) } : {};
      const qs = new URLSearchParams({ region, id, ...where, ...(detail ? { detail: '1' } : {}) });
      const r = await ask(fetchImpl, `${API_BASE}/api/landmark-ratings?${qs}`, headers);
      if (!r.ok) {
        const failure = readFailure(r.status, r.body);
        if (failure.final) return job.resolve(FAILED);
        if (failure.pause) {
          // A genuine cap: every lookup waits (pump), this one back in line.
          pausedUntil = Math.max(pausedUntil, Date.now() + failure.pause);
          if (!wanted()) return job.resolve(FAILED);
          return enqueue(job);
        }
        return retry();
      }
      const answer = {
        google: r.body?.sources?.google || null,
        googleNoRating: r.body?.googleNoRating === true,
      };
      // The server answered but Google's side failed (a Text Search waiting
      // out Google's cap, api/_lib/catalogRatingMatch.js): asked again, no
      // sooner than the server's hint.
      if (!answer.google && !answer.googleNoRating) return retry(r.body?.googleRetryAfterMs);
      remembered.set(key, answer);
      backoff.delete(key);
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
  // A place that failed lately waits out the rest of its backoff first.
  const wait = (backoff.get(key)?.until || 0) - Date.now();
  if (wait > 0) later(job, wait);
  else enqueue(job);
  pump();
  return done;
}

// ---- Batch (api/landmark-ratings.js POST, 2026-12-18) ---------------------
// The trip planner's Reviews order needs every option's review count before
// it can order the list once. One request for up to BATCH_MAX places (the
// server looks them up 25 at a time) instead of one each through the queue
// above, 6 at a time, which took up to 20 s for 200. Each place still costs
// one Google call and counts once toward the per-account limits; places
// already answered this session cost nothing. Answers go in `remembered`
// (memory only, as above), so the cards reuse them, and a card asking while
// the batch runs shares it (batchPending) instead of a second call.
export const BATCH_MAX = 200;
// The server answers within 20 s (BATCH_BUDGET_MS); this is the most the
// app waits for it.
export const BATCH_TIMEOUT_MS = 30 * 1000;
// When the batch itself failed (network, timeout, a server error).
export const BATCH_FAILED_TEXT = "Google's review counts didn't load. Tap Near Me, then Reviews, to try again.";
const batchPending = new Map(); // key (card) -> Promise<answer | null>

// Resolves { answers: { [landmarkId]: { google, googleNoRating } },
// signedOut, message }: a real answer for each place that got one (from
// this session's memory or the batch), signedOut when nothing was asked
// because you're signed out, and message (plain words) when a limit stopped
// the batch or it failed. Places with no answer are left out. Never throws.
export async function loadLandmarkRatingsBatch(landmarks, { fetchImpl = fetch } = {}) {
  const answers = {};
  const ask = [];
  const seen = new Set();
  for (const l of landmarks || []) {
    const region = l?.regionId ?? l?.region;
    if (!region || !l?.id) continue;
    const key = `${region}/${l.id}|0`;
    if (seen.has(key)) continue;
    seen.add(key);
    const known = remembered.get(key) || remembered.get(`${region}/${l.id}|1`);
    if (known) answers[l.id] = known;
    else if (ask.length < BATCH_MAX) ask.push({ l, region, key });
  }
  if (!ask.length) return { answers, signedOut: false, message: '' };
  // Cards that ask for these meanwhile wait for this batch (see above).
  // Registered before the sign-in check, so a stop card that mounts with
  // the batch (the itinerary's preload, owner, 2026-12-24) rides it instead
  // of asking on its own while the token loads.
  const settle = new Map();
  for (const a of ask) {
    if (batchPending.has(a.key)) continue;
    batchPending.set(a.key, new Promise((resolve) => settle.set(a.key, resolve)));
  }
  let message = '';
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return { answers, signedOut: true, message: '' };
    const items = ask.map(({ l, region }) => ({
      region,
      id: l.id,
      ...(Number.isFinite(l.lat) && Number.isFinite(l.lng) && l.name ? { name: l.name, lat: l.lat, lng: l.lng } : {}),
    }));
    const ctrl = typeof AbortController === 'undefined' ? null : new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        ctrl?.abort();
        reject(new Error('timeout'));
      }, BATCH_TIMEOUT_MS);
    });
    const call = (async () => {
      const r = await fetchImpl(`${API_BASE}/api/landmark-ratings`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      const body = typeof r.json === 'function' ? await r.json().catch(() => null) : null;
      return { status: r.status, ok: r.ok, body };
    })();
    let r;
    try {
      r = await Promise.race([call, timeout]);
    } finally {
      clearTimeout(timer);
    }
    if (r.ok || r.status === 429) {
      for (const { l, region, key } of ask) {
        const got = r.body?.ratings?.[`${region}/${l.id}`];
        const answer = got ? { google: got.google || null, googleNoRating: got.googleNoRating === true } : null;
        // Only real answers count, as in loadLandmarkRatings.
        if (!answer || (!answer.google && !answer.googleNoRating)) continue;
        remembered.set(key, answer);
        backoff.delete(key);
        answers[l.id] = answer;
      }
      message = String(r.body?.limited?.error || (r.ok ? '' : r.body?.error) || (r.ok ? '' : BATCH_FAILED_TEXT));
    } else {
      message = BATCH_FAILED_TEXT;
    }
  } catch {
    message = BATCH_FAILED_TEXT;
  } finally {
    for (const [key, resolve] of settle) {
      batchPending.delete(key);
      resolve(remembered.get(key) || null);
    }
  }
  return { answers, signedOut: false, message };
}

// Tests only.
export function _resetLandmarkRatings() {
  batchPending.clear();
  inFlight.clear();
  remembered.clear();
  backoff.clear();
  queue.length = 0;
  for (const job of waiting) clearTimeout(job.timer);
  waiting.clear();
  clearTimeout(pauseTimer);
  pauseTimer = null;
  active = 0;
  pausedUntil = 0;
  seq = 0;
}
