import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { quotaDay } from './photoBackfill.js';
import { GOOGLE_PRICES, recordSpend, resetSpendCacheForTests, spendOver, spendOverCached } from './spendCap.js';

// Daily usage caps shared by every serverless instance, on top of the
// in-memory burst limiter in rateLimit.js (which each warm instance keeps
// on its own). Counted per Pacific-time day so they line up with Google's
// own quota reset. In the order takeDailyQuota checks them:
//
//   1. the daily dollar breaker (spendCap.js): AI or Google spend so far
//      today at its cap refuses the call ('global', with `spend: true`).
//   2. a shared burst limit (security pass, 2026-12-18) when the route
//      passes `burst`: usage_burst/{day}_{route}_{uid or ip}_w{window},
//      one fixed window per doc, the same limit as the route's in-memory
//      one. In-memory counts start over on every cold start and are per
//      instance; this one is not ('burst').
//   3. global: a circuit breaker across every caller, the sum of
//      GLOBAL_SHARDS docs usage_quota/{day}_{scope}_all_{n} ('global').
//   4. per caller: usage_quota/{day}_{scope}_{uid or ip}. One account (or
//      one signed-out IP) can't run up more than its daily `limit` of
//      billed calls, however many instances serve it ('user'). Guests
//      (anonymous accounts) get the lower `guest` limit.
//
// Atomic reservation (security pass, 2026-12-18). The per-caller and burst
// counts are taken in a Firestore transaction (read, check the cap, write
// the new count) BEFORE the paid call starts, so calls in parallel can't
// all pass: N calls left means exactly N get through. Requests for the same
// doc that arrive together on one instance share one transaction, which
// reserves as many of them as fit (reserve below). That keeps the reason
// for the 2026-12-15 change (no transactions then): the app's 8 photo
// lookups at once each ran their own transaction on one doc, aborted one
// another, hit the timeout and were refused. Now they are one transaction.
//
// The global count is not a transaction: every call would contend on one
// doc. It is FieldValue.increment on one of GLOBAL_SHARDS shards (chosen by
// caller, so one caller's increments coalesce), checked against the sum of
// the shards as this instance last read it (at most GLOBAL_REFRESH_MS old)
// plus what this instance has added since. The global cap can therefore be
// overshot by what the other instances let through in the last 10 s
// (docs/rate-limits.md has the numbers); the dollar breaker bounds that.
//
// Server-only collections: firestore.rules has no match for them, so
// clients can't read or write them. Each doc carries expireAt for a
// Firestore TTL policy (owner step in docs/rate-limits.md).
//
// Firestore slow, down, or no FIREBASE_SERVICE_ACCOUNT: a `usage_quota_error`
// line goes to the function log, and then
//   - scopes marked `failOpen` (the photos and the Google ratings, which
//     every list card asks for) serve the call (2026-12-15; kept 2026-12-18
//     because usageQuota.test.js pins it), but not without a count: the
//     spend, burst and global reads pass, while the caller's own count, if
//     its transaction fails or times out, goes on in this instance's memory
//     at the same cap (takeLocal) and reaches the doc with the next
//     transaction that works. The Google spend is recorded either way, the
//     in-memory burst limiter still holds each caller back, and a cap this
//     instance already saw reached still blocks;
//   - every other scope fails closed (anti-farming item 5, owner
//     2026-11-23): the billed call is refused ('unavailable').

export const QUOTA_COLLECTION = 'usage_quota';
export const BURST_COLLECTION = 'usage_burst';
export const GLOBAL_SHARDS = 10;
const FIRESTORE_TIMEOUT_MS = 1500;
const GLOBAL_REFRESH_MS = 10 * 1000;
// Caps this instance has seen reached, kept at most (then forgotten).
const FULL_MAX = 5000;
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

// Daily caps. `user` is per signed-in account, `guest` per guest
// (anonymous) account, `anon` per signed-out IP (only the Google endpoints
// allow signed-out use), `global` across everyone. Each env var overrides
// its global cap without a deploy. `spend` says which dollar breaker the
// scope answers to; `price` is a Google scope's estimated cost per call
// (spendCap.js GOOGLE_PRICES), added to the day's Google spend when a call
// is let through. AI spend is added from each response's real usage.
export const DAILY_QUOTAS = {
  'ai-plan': { user: 150, guest: 15, global: 20000, env: 'AI_DAILY_GLOBAL_CAP', spend: 'ai' },
  'ai-search': { user: 400, guest: 40, global: 40000, env: 'AI_SEARCH_DAILY_GLOBAL_CAP', spend: 'ai' },
  'ai-picks': { user: 200, guest: 20, global: 20000, env: 'AI_PICKS_DAILY_GLOBAL_CAP', spend: 'ai' },
  // The trip stop cards' "Why you need to go" lines (api/why-go.js), one
  // model call per request; same caps as the pick reasons (security pass 6).
  'ai-why': { user: 200, guest: 20, global: 20000, env: 'AI_WHY_DAILY_GLOBAL_CAP', spend: 'ai' },
  'ai-classify': { user: 100, guest: 10, global: 10000, env: 'AI_CLASSIFY_DAILY_GLOBAL_CAP', spend: 'ai' },
  // Guests can't add a landmark (verify-landmark refuses them first), so 0.
  'ai-verify': { user: 60, guest: 0, global: 5000, env: 'AI_VERIFY_DAILY_GLOBAL_CAP', spend: 'ai' },
  // 800 lookups a day per account (owner, 2026-11-10; was 4,000, and 1,500
  // before that). The Landmarks tab looks up two pages (up to 50 places) per
  // visit, so this is about 16 fresh pages a day. Change `user` here to raise
  // or lower it. Google's own daily quota in Cloud console is the spending
  // limit. Billed by Google (Place Details), not Anthropic.
  // failOpen: a Firestore hiccup serves the call (2026-12-15, see above).
  'ai-ratings': { user: 800, guest: 300, global: 60000, env: 'AI_RATINGS_DAILY_GLOBAL_CAP', failOpen: true, spend: 'google', price: GOOGLE_PRICES['ai-ratings'] },
  'google-autocomplete': { user: 600, guest: 150, anon: 150, global: 20000, env: 'GOOGLE_AUTOCOMPLETE_DAILY_GLOBAL_CAP', spend: 'google', price: GOOGLE_PRICES['google-autocomplete'] },
  'google-details': { user: 300, guest: 60, anon: 60, global: 10000, env: 'GOOGLE_DETAILS_DAILY_GLOBAL_CAP', spend: 'google', price: GOOGLE_PRICES['google-details'] },
  'google-nearby': { user: 150, guest: 30, anon: 30, global: 5000, env: 'GOOGLE_NEARBY_DAILY_GLOBAL_CAP', spend: 'google', price: GOOGLE_PRICES['google-nearby'] },
  'google-directions': { user: 200, guest: 40, anon: 40, global: 8000, env: 'GOOGLE_DIRECTIONS_DAILY_GLOBAL_CAP', spend: 'google', price: GOOGLE_PRICES['google-directions'] },
  // Runtime place photos (api/place-photo.js): every landmark card asks.
  'google-photos': { user: 1500, guest: 450, anon: 400, global: 60000, env: 'GOOGLE_PHOTOS_DAILY_GLOBAL_CAP', failOpen: true, spend: 'google', price: GOOGLE_PRICES['google-photos'] },
  // The AI photo checks behind the photo bonus and photo missions
  // (photoCheck.js): one Opus call with up to 3 images each. Guests are
  // refused before this is counted (api/guestRefused.test.js).
  'ai-photo': { user: 30, global: 3000, env: 'AI_PHOTO_DAILY_GLOBAL_CAP', spend: 'ai' },
  // PDF DROPPER's guide reading (api/guide-analyze.js, owner, 2026-12-25):
  // one model call per dropped PDF, Test tab accounts only (the owner and
  // his dad), so a small cap. Guests never get past the Test tab check.
  'ai-guide': { user: 40, guest: 0, global: 200, env: 'AI_GUIDE_DAILY_GLOBAL_CAP', spend: 'ai' },
  // Landmark cards' real travel distance (api/travel-distances.js): one
  // Google route matrix call of up to 25 places per request, so 60 a day is
  // up to 1,500 places per account. Boat distances are free and not counted.
  'route-distances': { user: 60, guest: 20, anon: 20, global: 2000, env: 'ROUTE_DISTANCES_DAILY_GLOBAL_CAP', spend: 'google', price: GOOGLE_PRICES['route-distances'] },
  // "Export my data" (api/account-export.js): reads every doc an account
  // owns, so 3 a day per account (owner, 2026-12-15). Not billed.
  'account-export': { user: 3, global: 5000, env: 'ACCOUNT_EXPORT_DAILY_GLOBAL_CAP' },
  // Phone code texts (api/phone-send-check.js, the preflight the app calls
  // before Firebase sends an SMS). Firebase bills each text, and toll fraud
  // pumps texts to costly numbers, so three counts: per account (guests
  // fewer), per number (`uid` is the number's keyed hash there, never the
  // number), and per IP (`anon`). Not billed through our own spend breaker.
  'sms-account': { user: 5, guest: 3, global: 2000, env: 'SMS_DAILY_GLOBAL_CAP' },
  'sms-number': { user: 5, global: 100000, env: 'SMS_NUMBER_DAILY_GLOBAL_CAP' },
  'sms-ip': { anon: 10, global: 100000, env: 'SMS_IP_DAILY_GLOBAL_CAP' },
};

export function globalCap(scope, env = process.env) {
  const q = DAILY_QUOTAS[scope];
  const fromEnv = Number(env[q.env]);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : q.global;
}

// docId -> { count, readAt, local, reading }: the global count (summed over
// its shards) when this instance last read it, and what it has added since.
const globals = new Map();
// docId -> { queued, waiting, running }: increments waiting for one write.
const writers = new Map();
// docId -> { queue, running }: reservations waiting for one transaction.
const reservers = new Map();
// Per-caller and burst docs this instance has seen at their cap. Their ids
// carry the day (and window), so a new day or window starts clean.
const full = new Set();
// Per-caller docs: the count the last transaction left (lastKnown), and calls
// served from memory since while Firestore failed (unwritten; failOpen
// scopes only, see takeLocal).
const lastKnown = new Map();
const unwritten = new Map();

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

function markFull(id) {
  if (full.size >= FULL_MAX) full.clear();
  full.add(id);
}

function remember(id, count) {
  if (lastKnown.size >= FULL_MAX) lastKnown.clear();
  lastKnown.set(id, count);
}

// Reserves one call on a counter doc if it is under `cap`: resolves true
// (counted) or false (at the cap); rejects when Firestore fails. Requests
// for one doc that arrive while a transaction is running wait and go in
// the next one together: it reads the count once and reserves as many of
// them as still fit, in arrival order.
function reserve(store, collection, id, cap, fields, now) {
  let r = reservers.get(id);
  if (!r) reservers.set(id, (r = { queue: [], running: false }));
  const p = new Promise((resolve, reject) => r.queue.push({ resolve, reject }));
  if (!r.running) runReservations(store, collection, id, cap, fields, now, r);
  return p;
}

async function runReservations(store, collection, id, cap, fields, now, r) {
  r.running = true;
  // Let every request that arrives in this tick join the first transaction.
  await Promise.resolve();
  while (r.queue.length) {
    const batch = r.queue.splice(0);
    const extra = unwritten.get(id) || 0;
    try {
      const ref = store.collection(collection).doc(id);
      const granted = await withTimeout(
        store.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const count = (Number(snap.exists ? snap.data()?.count : 0) || 0) + extra;
          const n = Math.max(0, Math.min(batch.length, cap - count));
          if (n > 0 || extra > 0) tx.set(ref, { ...fields, count: count + n, expireAt: new Date(now + KEEP_MS) }, { merge: true });
          return { n, count: count + n };
        })
      ).then((out) => {
        // Calls served from memory while Firestore failed are in the doc now.
        const left = (unwritten.get(id) || 0) - extra;
        if (left > 0) unwritten.set(id, left);
        else unwritten.delete(id);
        remember(id, out.count);
        return out.n;
      });
      if (granted < batch.length) markFull(id);
      batch.forEach((b, i) => b.resolve(i < granted));
    } catch (e) {
      for (const b of batch) b.reject(e);
    }
  }
  r.running = false;
  if (reservers.get(id) === r) reservers.delete(id);
}

// This instance's view of a global count: re-read (one read of every shard,
// shared by every request waiting on it) when older than GLOBAL_REFRESH_MS.
// If that read fails, a copy already over its cap still blocks.
async function globalFor(store, scope, day, now) {
  const id = `${day}_${scope}_all`;
  let g = globals.get(id);
  if (g && now - g.readAt <= GLOBAL_REFRESH_MS) return g;
  if (!g?.reading) {
    const refs = Array.from({ length: GLOBAL_SHARDS }, (_, n) => store.collection(QUOTA_COLLECTION).doc(`${id}_${n}`));
    const reading = withTimeout(store.getAll(...refs)).then((snaps) => {
      const fresh = { count: snaps.reduce((sum, s) => sum + (Number(s.exists ? s.data()?.count : 0) || 0), 0), readAt: now, local: 0, reading: null };
      for (const k of globals.keys()) if (!k.startsWith(day)) globals.delete(k);
      globals.set(id, fresh);
      return fresh;
    });
    if (g) g.reading = reading;
    else globals.set(id, (g = { count: 0, readAt: -Infinity, local: 0, reading, unread: true }));
    reading.catch(() => {
      if (globals.get(id)?.reading === reading) globals.get(id).reading = null;
      if (globals.get(id)?.unread) globals.delete(id);
    });
  }
  try {
    return await g.reading;
  } catch (e) {
    if (g.unread) throw e;
    return g;
  }
}

// The shard a caller's global increments go to.
function shardOf(who) {
  let h = 0;
  for (const ch of who) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % GLOBAL_SHARDS;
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

function logQuotaError(scope, e) {
  try {
    console.warn(JSON.stringify({ type: 'usage_quota_error', scope, error: String(e?.message || e).slice(0, 200) }));
  } catch {
    /* logging must never break a reply */
  }
}

/**
 * Counts one billed call against today's caps, before the call is made.
 * `uid` for a signed-in caller (`guest: true` for a guest account), `ip`
 * otherwise. `burst` ({ key, limit, windowMs }, the route's own burst
 * limit) also counts the call in the shared burst window. Returns
 * { ok: true } or { ok: false, reason: 'burst' | 'user' | 'global' |
 * 'unavailable' } ('unavailable' only for scopes that fail closed; the
 * dollar breaker answers 'global' with `spend: true`); never throws.
 */
export async function takeDailyQuota(scope, { uid, ip, guest = false, burst = null, db = null, now = Date.now(), env = process.env } = {}) {
  const q = DAILY_QUOTAS[scope];
  if (!q) throw new Error(`Unknown quota scope: ${scope}`);
  const limit = !uid ? q.anon : guest && q.guest !== undefined ? q.guest : q.user;
  if (!limit) return { ok: false, reason: 'user' };
  const day = quotaDay(now);
  const who = safeId(uid ? `uid-${uid}` : `ip-${ip || 'unknown'}`);
  const callerId = `${day}_${scope}_${who}`;
  const burstId = burst ? `${day}_${safeId(burst.key)}_${who}_w${Math.floor(now / burst.windowMs)}` : null;
  // Caps already seen reached cost no Firestore round trip (and still block
  // when Firestore is down).
  if (q.spend && spendOverCached(q.spend, { now, env })) return spent(scope);
  if (burstId && full.has(burstId)) return { ok: false, reason: 'burst' };
  if (full.has(callerId)) return { ok: false, reason: 'user' };
  const allId = `${day}_${scope}_all`;
  const known = globals.get(allId);
  if (known && known.count + known.local >= globalCap(scope, env)) return { ok: false, reason: 'global' };
  // A failOpen scope's Firestore failure is soft: the spend and global reads
  // count as under the cap, the shared burst count as passed (the in-memory
  // one still holds), and the caller's own count falls back to this
  // instance's memory at the same cap (takeLocal). Every other scope fails
  // closed: the first failure refuses the call ('unavailable').
  const soft = async (step, fallback) => {
    try {
      return await step();
    } catch (e) {
      if (!q.failOpen) throw e;
      logQuotaError(scope, e);
      return fallback();
    }
  };
  let g = null;
  try {
    const store = await soft(
      () => db || adminDb(),
      () => null
    );
    if (q.spend && (await soft(() => spendOver(q.spend, { db: store, now, env }), () => false))) return spent(scope);
    if (burstId && !(await soft(() => reserve(store, BURST_COLLECTION, burstId, burst.limit, { scope: burst.key }, now), () => true))) return { ok: false, reason: 'burst' };
    g = await soft(() => globalFor(store, scope, day, now), () => null);
    if (g && g.count + g.local >= globalCap(scope, env)) {
      console.warn(JSON.stringify({ type: 'usage_quota_global_cap', scope }));
      return { ok: false, reason: 'global' };
    }
    // Held for this call (so calls together on this instance see it) and
    // given back if the caller's own cap refuses it.
    if (g) g.local += 1;
    const mine = await soft(
      () => reserve(store, QUOTA_COLLECTION, callerId, limit, { scope }, now),
      () => takeLocal(callerId, limit)
    );
    if (!mine) {
      if (g) g.local -= 1;
      return { ok: false, reason: 'user' };
    }
    // Counted whatever happens to the writes below.
    if (q.spend === 'google') recordSpend('google', q.price, { db: store, now });
    await soft(async () => {
      const shard = `${allId}_${shardOf(who)}`;
      const write = addToCounter(store.collection(QUOTA_COLLECTION).doc(shard), shard, scope, 1, now);
      write.catch(() => {});
      await withTimeout(write);
    }, () => undefined);
    return { ok: true };
  } catch (e) {
    logQuotaError(scope, e);
    return { ok: false, reason: 'unavailable' };
  }
}

// The caller's count in this instance's memory, for a failOpen scope whose
// transaction failed: what the doc last said plus the calls served since
// without it (`unwritten`, added to the doc by the next transaction that
// works). Same cap, so calls sprayed in parallel while Firestore struggles
// stay bounded per instance.
function takeLocal(id, cap) {
  const extra = unwritten.get(id) || 0;
  if ((lastKnown.get(id) || 0) + extra >= cap) {
    markFull(id);
    return false;
  }
  if (unwritten.size >= FULL_MAX) unwritten.clear();
  unwritten.set(id, extra + 1);
  return true;
}

function spent(scope) {
  try {
    console.warn(JSON.stringify({ type: 'usage_spend_cap', scope }));
  } catch {
    /* logging must never break a reply */
  }
  return { ok: false, reason: 'global', spend: true };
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
    const who = safeId(uid ? `uid-${uid}` : `ip-${ip || 'unknown'}`);
    const ref = store.collection(QUOTA_COLLECTION).doc(`${day}_${scope}_${who}`);
    await withTimeout(
      store.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const count = Number(snap.exists ? snap.data()?.count : 0) || 0;
        if (count > 0) tx.set(ref, { count: count - 1 }, { merge: true });
      })
    );
    await withTimeout(store.collection(QUOTA_COLLECTION).doc(`${day}_${scope}_all_${shardOf(who)}`).set({ count: FieldValue.increment(-1) }, { merge: true }));
    // This instance's copies are re-read next time.
    full.delete(`${day}_${scope}_${who}`);
    lastKnown.delete(`${day}_${scope}_${who}`);
    globals.delete(`${day}_${scope}_all`);
    return true;
  } catch (e) {
    console.warn(JSON.stringify({ type: 'usage_quota_release_error', scope, error: String(e?.message || e).slice(0, 200) }));
    return false;
  }
}

export function quotaMessage(reason, what) {
  if (reason === 'burst') return 'Too many requests in a row — take a short break and try again.';
  if (reason === 'unavailable') return `${what} isn't available right now. Try again in a few minutes.`;
  return reason === 'global'
    ? `${what} is paused for everyone for the rest of today. Try again tomorrow.`
    : `You've hit today's limit for ${what.toLowerCase()}. It resets at midnight Pacific time.`;
}

export function resetGlobalCacheForTests() {
  globals.clear();
  writers.clear();
  reservers.clear();
  full.clear();
  lastKnown.clear();
  unwritten.clear();
  resetSpendCacheForTests();
}
