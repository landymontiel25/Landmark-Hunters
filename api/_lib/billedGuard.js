import { createHash } from 'node:crypto';
import { verifyIdToken } from './verifyAuth.js';
import { clientIp, isRateLimited } from './rateLimit.js';
import { appCheckGate } from './appCheck.js';
import { quotaMessage, takeDailyQuota } from './usageQuota.js';
import { refuseBadOrigin } from './originCheck.js';

// Gate for the Google-billed routes (address search, place details, place
// lookup, directions, place photos, travel distances): an Origin check
// (originCheck.js), App Check per APP_CHECK_MODE, a verified sign-in, a
// burst limit (in memory, then shared in Firestore), the daily Google
// dollar breaker and a daily cap (usageQuota.js), all before Google is
// called. Signed in, both count per account (guests get the lower guest
// cap).
//
// Sign-in is required unless the route passes `allowSignedOut: true`, which
// a route may only do for a real signed-out flow in the app, named next to
// the call (security pass, attack 9, 2026-12-18). Today all six billed
// routes do: the website is used signed out (the Map, the Landmarks list,
// trip planning and directions, Where am I), and only the iPhone app signs
// visitors in as guests. Signed out, the burst limit and the daily cap count
// per IP, with the route's lower `anonLimit` and each call counted twice
// against the daily cap (ANON_QUOTA_WEIGHT), which halves every per-IP
// daily cap in usageQuota.js without touching its table. Side effect: a
// signed-out call also counts twice toward the scope's global cap (and the
// Google dollar breaker). The shared burst window counts it once.
//
// Verified sign-ins are cached for a few minutes by token hash, so typing
// in the address box doesn't add an Identity Toolkit round trip per letter.
const SESSION_CACHE_MS = 5 * 60 * 1000;
const sessions = new Map();

async function optionalAccount(req, verify) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const now = Date.now();
  const k = createHash('sha256').update(header).digest('base64url');
  const hit = sessions.get(k);
  if (hit && now - hit.at < SESSION_CACHE_MS) return hit.account;
  const account = await verify(req);
  if (sessions.size > 5000) for (const [key, e] of sessions) if (now - e.at > SESSION_CACHE_MS) sessions.delete(key);
  sessions.set(k, { account, at: now });
  return account;
}

export const ANON_QUOTA_WEIGHT = 2;
export const SIGN_IN_REQUIRED = { error: 'Sign in first.', code: 'sign-in' };

/**
 * Returns false (after sending the response) when the request should stop.
 * `limit` is the per-account burst limit; signed-out callers (only with
 * `allowSignedOut`) get `anonLimit`.
 */
export async function guardBilledRequest(req, res, { key, scope, what, limit, anonLimit, windowMs, allowSignedOut = false, verify = verifyIdToken, quota = takeDailyQuota }) {
  if (refuseBadOrigin(req, res)) return false;
  if (!(await appCheckGate(req, res, key))) return false;
  const account = await optionalAccount(req, verify);
  const uid = account?.uid || null;
  if (!uid && !allowSignedOut) {
    res.status(401).json(SIGN_IN_REQUIRED);
    return false;
  }
  const burstLimit = uid ? limit : anonLimit;
  const burstBody = { error: `Too many ${what.toLowerCase()} requests in a row — slow down a bit.` };
  if (isRateLimited(req, key, { limit: burstLimit, windowMs, id: uid })) {
    res.status(429).json(burstBody);
    return false;
  }
  const who = uid ? { uid, ...(account.isAnonymous === true ? { guest: true } : {}) } : { ip: clientIp(req) };
  let taken = await quota(scope, { ...who, burst: { key, limit: burstLimit, windowMs } });
  if (!taken.ok && taken.reason === 'burst') {
    res.status(429).json(burstBody);
    return false;
  }
  // Signed out: the same call counted again (ANON_QUOTA_WEIGHT, above),
  // without the shared burst count, which the first call already took.
  for (let i = 1; !uid && taken.ok && i < ANON_QUOTA_WEIGHT; i++) taken = await quota(scope, who);
  if (!taken.ok) {
    // `reason` ('user' | 'global' | 'unavailable') lets the app pause only
    // for a real cap (2026-12-15).
    res.status(429).json({ code: 'daily-limit', reason: taken.reason, error: quotaMessage(taken.reason, what) });
    return false;
  }
  return true;
}

export function resetSessionCacheForTests() {
  sessions.clear();
}
