import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { quotaDay } from './photoBackfill.js';

// Daily usage caps shared by every serverless instance, on top of the
// in-memory burst limiter in rateLimit.js (which each warm instance keeps
// on its own). Two layers, both counted per Pacific-time day so they line
// up with Google's own quota reset:
//
//   - per caller: usage_quota/{day}_{scope}_{uid or ip}. One account (or
//     one signed-out IP) can't run up more than `limit` billed calls a day,
//     however many instances serve it.
//   - global: usage_quota/{day}_{scope}_all, a circuit breaker across every
//     caller. It catches abuse spread over many accounts.
//
// No transactions (2026-12-15). Each count is a plain FieldValue.increment
// with the cap checked against a per-instance copy of the doc, re-read at
// most every CALLER_REFRESH_MS / GLOBAL_REFRESH_MS, plus what this instance
// has added since. Requests that arrive together share one read and one
// write per doc. Before, every photo a caller asked for ran a read-then-write
// transaction on that caller's doc: the app's 8 lookups at once aborted one
// another, hit the timeout and were refused (4 of 24 photos at 8 at once in
// production), and the app then paused every photo until the next hour.
// What this costs in accuracy: each instance checks against a copy up to
// CALLER_REFRESH_MS (5 s) old per caller and GLOBAL_REFRESH_MS (10 s) old
// globally, so a cap can be overshot by up to that much of the other
// instances' traffic, per instance. A fresh read also starts this
// instance's own count over from the doc, so increments still in flight
// when it was read are missed until the next read. Both are bounded by the
// burst limiter and small next to a daily cap; contention aborts are not.
//
// Server-only collection: firestore.rules has no match for it, so clients
// can't read or write it. Each doc carries expireAt for a Firestore TTL
// policy (owner step in docs/rate-limits.md).
//
// Firestore slow, down, or no FIREBASE_SERVICE_ACCOUNT: a `usage_quota_error`
// line goes to the function log, and then
//   - scopes marked `failOpen` (the photos and the Google ratings, which
//     every list card asks for) serve the call (2026-12-15): the burst
//     limiter still holds each caller back, and a count already known to be
//     over its cap still blocks;
//   - every other scope fails closed (anti-farming item 5, owner
//     2026-11-23): the billed call is refused ('unavailable').

export const QUOTA_COLLECTION = 'usage_quota';
const FIRESTORE_TIMEOUT_MS = 1500;
const GLOBAL_REFRESH_MS = 10 * 1000;
const CALLER_REFRESH_MS = 5 * 1000;
// Per-instance copies of the caller docs kept at most (oldest dropped).
const CALLER_CACHE_MAX = 5000;
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

// Daily caps. `user` is per signed-in account, `anon` per signed-out IP
// (only the Google endpoints allow signed-out use), `global` across
// everyone. Each env var overrides its global cap without a deploy.
export const DAILY_QUOTAS = {
  'ai-plan': { user: 150, global: 20000, env: 'AI_DAILY_GLOBAL_CAP' },
  'ai-search': { user: 400, global: 40000, env: 'AI_SEARCH_DAILY_GLOBAL_CAP' },
  'ai-picks': { user: 200, global: 20000, env: 'AI_PICKS_DAILY_GLOBAL_CAP' },
  // The trip stop cards' "Why you need to go" lines (api/why-go.js), one
  // model call per request; same caps as the pick reasons (security pass 6).
  'ai-why': { user: 200, global: 20000, env: 'AI_WHY_DAILY_GLOBAL_CAP' },
  'ai-classify': { user: 100, global: 10000, env: 'AI_CLASSIFY_DAILY_GLOBAL_CAP' },
  'ai-verify': { user: 60, global: 5000, env: 'AI_VERIFY_DAILY_GLOBAL_CAP' },
  // 800 lookups a day per account (owner, 2026-11-10; was 4,000, and 1,500
  // before that). The Landmarks tab looks up two pages (up to 50 places) per
  // visit, so this is about 16 fresh pages a day. Change `user` here to raise
  // or lower it. Google's own daily quota in Cloud console is the spending
  // limit.
  // failOpen: a Firestore hiccup serves the call (2026-12-15, see above).
  'ai-ratings': { user: 800, global: 60000, env: 'AI_RATINGS_DAILY_GLOBAL_CAP', failOpen: true },
  'google-autocomplete': { user: 600, anon: 150, global: 20000, env: 'GOOGLE_AUTOCOMPLETE_DAILY_GLOBAL_CAP' },
  'google-details': { user: 300, anon: 60, global: 10000, env: 'GOOGLE_DETAILS_DAILY_GLOBAL_CAP' },
  'google-nearby': { user: 150, anon: 30, global: 5000, env: 'GOOGLE_NEARBY_DAILY_GLOBAL_CAP' },
  'google-directions': { user: 200, anon: 40, global: 8000, env: 'GOOGLE_DIRECTIONS_DAILY_GLOBAL_CAP' },
  // Runtime place photos (api/place-photo.js): every landmark card asks.
  'google-photos': { user: 1500, anon: 400, global: 60000, env: 'GOOGLE_PHOTOS_DAILY_GLOBAL_CAP', failOpen: true },
  // The AI photo checks behind the photo bonus and photo missions
  // (photoCheck.js): one Opus call with up to 3 images each.
  'ai-photo': { user: 30, global: 3000, env: 'AI_PHOTO_DAILY_GLOBAL_CAP' },
  // Landmark cards' real travel distance (api/travel-distances.js): one
  // Google route matrix call of up to 25 places per request, so 60 a day is
  // up to 1,500 places per account. Boat distances are free and not counted.
  'route-distances': { user: 60, anon: 20, global: 2000, env: 'ROUTE_DISTANCES_DAILY_GLOBAL_CAP' },
  // "Export my data" (api/account-export.js): reads every doc an account
  // owns, so 3 a day per account (owner, 2026-12-15).
  'account-export': { user: 3, global: 5000, env: 'ACCOUNT_EXPORT_DAILY_GLOBAL_CAP' },
};

export function globalCap(scope, env = process.env) {
  const q = DAILY_QUOTAS[scope];
  const fromEnv = Number(env[q.env]);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : q.global;
}

// docId -> { count, readAt, local, reading }: the doc's count when this
// instance last read it, and what this instance has added since.
const counters = new Map();
// docId -> { queued, waiting, running }: increments waiting for one write.
const writers = new Map();

function withTimeout(promise) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('usage quota timeout')), FIRESTORE_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

const safeId = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);

function forgetOldCounters(day) {
  for (const k of counters.keys()) if (!k.startsWith(day)) counters.delete(k);
  while (counters.size > CALLER_CACHE_MAX) counters.delete(counters.keys().next().value);
}

// This instance's view of a counter doc. A stale copy is re-read (one read
// shared by every request waiting on it); if that read fails, the stale copy
// is still used, so a count known to be over its cap keeps blocking.
async function counterFor(ref, id, day, now, refreshMs) {
  let c = counters.get(id);
  if (c && now - c.readAt <= refreshMs) return c;
  if (!c?.reading) {
    const reading = withTimeout(ref.get()).then((snap) => {
      const fresh = { count: Number(snap.exists ? snap.data()?.count : 0) || 0, readAt: now, local: 0, reading: null };
      counters.set(id, fresh);
      forgetOldCounters(day);
      return fresh;
    });
    if (c) c.reading = reading;
    else counters.set(id, (c = { count: 0, readAt: -Infinity, local: 0, reading, unread: true }));
    reading.catch(() => {
      if (counters.get(id)?.reading === reading) counters.get(id).reading = null;
      if (counters.get(id)?.unread) counters.delete(id);
    });
  }
  try {
    return await c.reading;
  } catch (e) {
    if (c.unread) throw e;
    return c;
  }
}

// Adds n to a counter doc with FieldValue.increment. Increments that arrive
// while a write is in flight wait for it and go out together as one write.
function addToCounter(ref, id, scope, n, now) {
  let w = writers.get(id);
  if (!w) writers.set(id, (w = { queued: 0, waiting: null, running: null }));
  w.queued += n;
  if (!w.waiting) {
    w.waiting = (w.running || Promise.resolve())
      .catch(() => {})
      .then(() => {
        const add = w.queued;
        w.queued = 0;
        w.waiting = null;
        const running = ref.set({ scope, count: FieldValue.increment(add), expireAt: new Date(now + KEEP_MS) }, { merge: true });
        w.running = running;
        running
          .finally(() => {
            if (w.running === running && !w.waiting) writers.delete(id);
          })
          .catch(() => {});
        return running;
      });
  }
  return w.waiting;
}

// Takes one call from a counter if it's under `cap`: { over: true } when
// the count is known to be at the cap, else { write } (the pending
// increment).
async function take(db, id, scope, cap, now, refreshMs) {
  const ref = db.collection(QUOTA_COLLECTION).doc(id);
  const c = await counterFor(ref, id, id.slice(0, 10), now, refreshMs);
  if (c.count + c.local >= cap) return { over: true };
  c.local += 1;
  const write = addToCounter(ref, id, scope, 1, now);
  // Awaited by the caller when it gets that far; never an unhandled rejection.
  write.catch(() => {});
  return { write };
}

function logQuotaError(scope, e) {
  try {
    console.warn(JSON.stringify({ type: 'usage_quota_error', scope, error: String(e?.message || e).slice(0, 200) }));
  } catch {
    /* logging must never break a reply */
  }
}

/**
 * Counts one billed call against today's caps. `uid` for a signed-in
 * caller, `ip` otherwise. Returns { ok: true } or
 * { ok: false, reason: 'user' | 'global' | 'unavailable' } ('unavailable'
 * only for scopes that fail closed); never throws.
 */
export async function takeDailyQuota(scope, { uid, ip, db = null, now = Date.now(), env = process.env } = {}) {
  const q = DAILY_QUOTAS[scope];
  if (!q) throw new Error(`Unknown quota scope: ${scope}`);
  const limit = uid ? q.user : q.anon;
  if (!limit) return { ok: false, reason: 'user' };
  const day = quotaDay(now);
  const callerId = `${day}_${scope}_${safeId(uid ? `uid-${uid}` : `ip-${ip || 'unknown'}`)}`;
  const writes = [];
  try {
    const store = db || adminDb();
    const mine = await take(store, callerId, scope, limit, now, CALLER_REFRESH_MS);
    if (mine.over) return { ok: false, reason: 'user' };
    writes.push(mine.write);
    const all = await take(store, `${day}_${scope}_all`, scope, globalCap(scope, env), now, GLOBAL_REFRESH_MS);
    if (all.over) {
      // Not used after all: the caller's call is given back.
      const c = counters.get(callerId);
      if (c && c.local > 0) c.local -= 1;
      addToCounter(store.collection(QUOTA_COLLECTION).doc(callerId), callerId, scope, -1, now).catch(() => {});
      console.warn(JSON.stringify({ type: 'usage_quota_global_cap', scope }));
      return { ok: false, reason: 'global' };
    }
    writes.push(all.write);
    await withTimeout(Promise.all(writes));
    return { ok: true };
  } catch (e) {
    logQuotaError(scope, e);
    return q.failOpen ? { ok: true } : { ok: false, reason: 'unavailable' };
  }
}

/**
 * Gives back one call taken by takeDailyQuota, for work that failed on our
 * side (an export that errored shouldn't use up one of the day's 3). The
 * caller's count never goes below 0. Best effort: never throws.
 */
export async function releaseDailyQuota(scope, { uid, ip, db = null, now = Date.now() } = {}) {
  if (!DAILY_QUOTAS[scope]) throw new Error(`Unknown quota scope: ${scope}`);
  try {
    const store = db || adminDb();
    const day = quotaDay(now);
    const caller = uid ? `uid-${uid}` : `ip-${ip || 'unknown'}`;
    const ref = store.collection(QUOTA_COLLECTION).doc(`${day}_${scope}_${safeId(caller)}`);
    await withTimeout(
      store.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const count = Number(snap.exists ? snap.data()?.count : 0) || 0;
        if (count > 0) tx.set(ref, { count: count - 1 }, { merge: true });
      })
    );
    await withTimeout(store.collection(QUOTA_COLLECTION).doc(`${day}_${scope}_all`).set({ count: FieldValue.increment(-1) }, { merge: true }));
    // This instance's copies are re-read next time.
    counters.delete(`${day}_${scope}_${safeId(caller)}`);
    counters.delete(`${day}_${scope}_all`);
    return true;
  } catch (e) {
    console.warn(JSON.stringify({ type: 'usage_quota_release_error', scope, error: String(e?.message || e).slice(0, 200) }));
    return false;
  }
}

export function quotaMessage(reason, what) {
  if (reason === 'unavailable') return `${what} isn't available right now. Try again in a few minutes.`;
  return reason === 'global'
    ? `${what} is paused for everyone for the rest of today. Try again tomorrow.`
    : `You've hit today's limit for ${what.toLowerCase()}. It resets at midnight Pacific time.`;
}

export function resetGlobalCacheForTests() {
  counters.clear();
  writers.clear();
}
