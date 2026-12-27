import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { quotaDay } from './photoBackfill.js';

// The daily DOLLAR breaker (security pass, 2026-12-18), on top of the
// call-count quotas in usageQuota.js. A call count can't tell a one-line
// Haiku reply from a Sonnet reply with 4 tool rounds and 3 web searches,
// so every paid call also adds what it cost to usage_spend/{day}_{shard}
// (Pacific day, like the quotas; SPEND_SHARDS docs, summed on read):
//
//   - aiUsd: after each Anthropic response, from response.usage (input,
//     output, cache write and cache read tokens at AI_PRICES, plus
//     server_tool_use.web_search_requests at $10 per 1,000).
//   - googleUsd: when a Google-billed call is let through, its SKU's
//     estimated price (GOOGLE_PRICES; Mapr's own lookups GOOGLE_TOOL_PRICES).
//
// Before each paid call, usageQuota.js takeDailyQuota refuses it once
// today's total for its kind is at AI_DAILY_SPEND_CAP_USD (default 200) or
// GOOGLE_DAILY_SPEND_CAP_USD (default 150). The doc is read at most every
// SPEND_REFRESH_MS per instance, plus what this instance has added since;
// a read that fails refuses the call (fail closed), except for the scopes
// marked failOpen in DAILY_QUOTAS. Increments that arrive together go out
// as one write; a write that fails for a passing reason is tried again
// (SPEND_RETRY_MS) before it is dropped.
//
// Server-only collection (no match in firestore.rules). Each doc carries
// expireAt for a TTL policy (owner step in docs/rate-limits.md).

export const SPEND_COLLECTION = 'usage_spend';
// usage_spend/{day}_{0-9}: each write goes to a random shard; a read sums them.
export const SPEND_SHARDS = 10;
const SPEND_REFRESH_MS = 5 * 1000;
// Backoff before each retry of a failed increment, then it is dropped.
const SPEND_RETRY_MS = [200, 600, 1800];
// How long an AI route waits for its spend to be written before answering.
const SPEND_WAIT_MS = 1000;
const FIRESTORE_TIMEOUT_MS = 1500;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export const DEFAULT_SPEND_CAPS = { ai: 200, google: 150 };
const CAP_ENV = { ai: 'AI_DAILY_SPEND_CAP_USD', google: 'GOOGLE_DAILY_SPEND_CAP_USD' };
const FIELD = { ai: 'aiUsd', google: 'googleUsd' };

// USD per token (price per MTok / 1e6), and $10 per 1,000 web searches.
// Mapr's running cost estimate (api/plan-ai.js) uses these too. Update them
// when a model or its pricing changes; a model not listed is priced at
// UNKNOWN_MODEL_PRICE, the dearest tier, so a new model can't slip past
// the breaker by costing nothing.
export const AI_PRICES = {
  'claude-sonnet-5': { input: 2 / 1_000_000, output: 10 / 1_000_000, cacheWrite: 2.5 / 1_000_000, cacheRead: 0.2 / 1_000_000 },
  'claude-haiku-4-5': { input: 1 / 1_000_000, output: 5 / 1_000_000, cacheWrite: 1.25 / 1_000_000, cacheRead: 0.1 / 1_000_000 },
  'muse-spark-1.3': { input: 1.25 / 1_000_000, output: 4.25 / 1_000_000, cacheWrite: 1.25 / 1_000_000, cacheRead: 0.15 / 1_000_000 },
};
const UNKNOWN_MODEL_PRICE = { input: 5 / 1_000_000, output: 25 / 1_000_000, cacheWrite: 6.25 / 1_000_000, cacheRead: 0.5 / 1_000_000 };
export const PRICE_PER_WEB_SEARCH = 10 / 1000;

// Estimated Google price per call let through, by quota scope (Places API
// (New) and Routes API list prices per 1,000, past the free tier; the
// field masks in each route decide the SKU):
//   autocomplete   Autocomplete Requests                 $2.83
//   details        Place Details Pro (displayName)       $17
//   nearby         Nearby Search Pro                     $32
//   directions     Compute Routes Pro (traffic aware)    $10
//   photos         Place Details Pro (photos) + Photo    $17 + $7
//   distances      Route Matrix Pro, 25 elements         25 x $10
//   ratings        Place Details Enterprise + Atmosphere (reviews) $25
export const GOOGLE_PRICES = {
  'google-autocomplete': 0.00283,
  'google-details': 0.017,
  'google-nearby': 0.032,
  'google-directions': 0.01,
  'google-photos': 0.024,
  'route-distances': 0.25,
  'ai-ratings': 0.025,
};
// Mapr chat's own Google lookups (api/plan-ai.js tools), worst case each:
//   route_between  2 Text Searches Pro + 1 Compute Routes Pro
//   place_hours    1 Text Search Enterprise (opening hours)
//   best_order     up to 9 Text Searches Pro + a 9 x 9 Route Matrix Pro
export const GOOGLE_TOOL_PRICES = {
  route_between: 2 * 0.032 + 0.01,
  place_hours: 0.035,
  best_order: 9 * 0.032 + 81 * 0.01,
};

// What Mapr says while the AI breaker is tripped (a normal chat reply).
export const MAPR_SPEND_BREAK = "Mapr's taking a break for the rest of today. Try again tomorrow.";

export function spendCap(kind, env = process.env) {
  const fromEnv = Number(env[CAP_ENV[kind]]);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_SPEND_CAPS[kind];
}

/** Estimated USD for one Anthropic response's usage. */
export function aiCallCostUsd(model, usage) {
  if (!usage) return 0;
  const p = AI_PRICES[model] || UNKNOWN_MODEL_PRICE;
  return (
    (Number(usage.input_tokens) || 0) * p.input +
    (Number(usage.output_tokens) || 0) * p.output +
    (Number(usage.cache_creation_input_tokens) || 0) * p.cacheWrite +
    (Number(usage.cache_read_input_tokens) || 0) * p.cacheRead +
    (Number(usage.server_tool_use?.web_search_requests) || 0) * PRICE_PER_WEB_SEARCH
  );
}

// What this instance last read: { day, ai, google, readAt } summed over the
// shards, plus `local` (what this instance has added since).
let seen = null;
let reading = null;
// day -> { ai, google, attempt } waiting for the next write, the write in
// flight, retries waiting out their backoff, and who waits for it all.
let queued = new Map();
let flushing = null;
let retrying = 0;
let idleWaiters = [];

function withTimeout(promise, ms = FIRESTORE_TIMEOUT_MS) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('usage spend timeout')), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const totalOf = (s, kind) => (Number(s?.[kind]) || 0) + (Number(s?.local?.[kind]) || 0);
const shardRefs = (store, day) => Array.from({ length: SPEND_SHARDS }, (_, n) => store.collection(SPEND_COLLECTION).doc(`${day}_${n}`));

/** True when this instance already knows today's spend is at the cap (no read). */
export function spendOverCached(kind, { now = Date.now(), env = process.env } = {}) {
  return !!seen && seen.day === quotaDay(now) && totalOf(seen, kind) >= spendCap(kind, env);
}

/**
 * True when today's spend for `kind` ('ai' | 'google') is at its cap.
 * Throws when the shards can't be read (the caller fails closed).
 */
export async function spendOver(kind, { db = null, now = Date.now(), env = process.env } = {}) {
  const day = quotaDay(now);
  if (!seen || seen.day !== day || now - seen.readAt > SPEND_REFRESH_MS) {
    if (!reading || reading.day !== day) {
      const store = db || adminDb();
      const p = withTimeout(store.getAll(...shardRefs(store, day))).then((snaps) => {
        const sum = { ai: 0, google: 0 };
        for (const snap of snaps) {
          const d = snap.exists ? snap.data() || {} : {};
          for (const kind of ['ai', 'google']) sum[kind] += Number(d[FIELD[kind]]) || 0;
        }
        seen = { day, ...sum, readAt: now, local: { ai: 0, google: 0 } };
        return seen;
      });
      reading = { day, p };
      p.finally(() => {
        if (reading?.p === p) reading = null;
      }).catch(() => {});
    }
    await reading.p;
  }
  return totalOf(seen, kind) >= spendCap(kind, env);
}

// Worth another try: our timeout, or Firestore's DEADLINE_EXCEEDED,
// RESOURCE_EXHAUSTED, ABORTED, INTERNAL or UNAVAILABLE.
const TRANSIENT_CODES = new Set([4, 8, 10, 13, 14, 'deadline-exceeded', 'resource-exhausted', 'aborted', 'internal', 'unavailable']);
const transient = (e) => e?.message === 'usage spend timeout' || TRANSIENT_CODES.has(e?.code);

function logSpend(type, extra) {
  try {
    console.warn(JSON.stringify({ type, ...extra }));
  } catch {
    /* logging must never break a reply */
  }
}

function settleIdle() {
  if (flushing || queued.size || retrying) return;
  const waiters = idleWaiters;
  idleWaiters = [];
  for (const resolve of waiters) resolve();
}

function whenIdle() {
  if (!flushing && !queued.size && !retrying) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

// One increment on a random shard of the day's spend, so the doc is never
// one hot spot.
function writeShard(store, day, add) {
  const data = { expireAt: new Date(Date.parse(`${day}T12:00:00Z`) + KEEP_MS) };
  for (const kind of ['ai', 'google']) if (add[kind] > 0) data[FIELD[kind]] = FieldValue.increment(add[kind]);
  const shard = Math.floor(Math.random() * SPEND_SHARDS);
  return Promise.resolve().then(() => withTimeout(store.collection(SPEND_COLLECTION).doc(`${day}_${shard}`).set(data, { merge: true })));
}

// A failed increment goes back in the queue after a backoff (SPEND_RETRY_MS),
// joined by anything recorded meanwhile; past the last try, or on an error
// a retry can't fix, it is dropped with a usage_spend_error line.
function retryLater(db, day, add, e) {
  const attempt = add.attempt || 0;
  if (!transient(e) || attempt >= SPEND_RETRY_MS.length) {
    logSpend('usage_spend_error', { day, droppedUsd: add.ai + add.google, error: String(e?.message || e).slice(0, 200) });
    return;
  }
  retrying += 1;
  setTimeout(() => {
    retrying -= 1;
    const q = queued.get(day) || { ai: 0, google: 0, attempt: 0 };
    q.ai += add.ai;
    q.google += add.google;
    q.attempt = Math.max(q.attempt, attempt + 1);
    queued.set(day, q);
    flush(db);
    settleIdle();
  }, SPEND_RETRY_MS[attempt]);
}

function flush(db) {
  if (flushing || !queued.size) return flushing;
  const batch = [...queued];
  queued = new Map();
  let store;
  try {
    store = db || adminDb();
  } catch {
    // No FIREBASE_SERVICE_ACCOUNT: nothing to write to (the reads then fail
    // closed on their own).
    settleIdle();
    return null;
  }
  flushing = Promise.all(batch.map(([day, add]) => writeShard(store, day, add).catch((e) => retryLater(db, day, add, e)))).finally(() => {
    flushing = null;
    if (queued.size) flush(db);
    settleIdle();
  });
  return flushing;
}

/**
 * Adds `usd` to today's spend for `kind`. Never throws, never rejects; the
 * returned promise settles once this instance has nothing left to write
 * (spendWritten bounds the wait).
 */
export function recordSpend(kind, usd, { db = null, now = Date.now() } = {}) {
  const n = Number(usd);
  if (!FIELD[kind] || !(n > 0)) return Promise.resolve();
  try {
    const day = quotaDay(now);
    if (seen && seen.day === day) seen.local[kind] += n;
    if (!queued.has(day)) queued.set(day, { ai: 0, google: 0, attempt: 0 });
    queued.get(day)[kind] += n;
    const done = whenIdle();
    Promise.resolve().then(() => flush(db));
    return done;
  } catch {
    return Promise.resolve();
  }
}

/** recordSpend for one Anthropic response. */
export function recordAiSpend(model, usage, opts) {
  return recordSpend('ai', aiCallCostUsd(model, usage), opts);
}

/**
 * Waits (at most `ms`) for this instance's spend writes to land. Every AI
 * route awaits it before answering: Vercel can freeze a function once the
 * response is sent, and a write still queued then would be lost
 * (@vercel/functions waitUntil isn't a dependency here). Never throws.
 */
export function spendWritten(ms = SPEND_WAIT_MS) {
  return withTimeout(whenIdle(), ms).catch(() => {});
}

export function resetSpendCacheForTests() {
  seen = null;
  reading = null;
  queued = new Map();
  flushing = null;
  retrying = 0;
  idleWaiters = [];
}
