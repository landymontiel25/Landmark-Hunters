import { createPublicKey, createVerify } from 'node:crypto';

// Firebase App Check for our own /api/* routes: proof the request came from
// the real app (reCAPTCHA Enterprise on the web, an invisible CAPTCHA), not a
// script replaying requests. The client sends its token as
// X-Firebase-AppCheck (src/lib/apiAuth.js).
//
// Verified here by hand against Google's public keys, the same way
// verifyAuth.js avoids firebase-admin's Auth module (its key fetching
// crashes on Vercel's Node).
//
// APP_CHECK_MODE in Vercel:
//   off (default)  no check at all
//   monitor        check and log `app_check` lines, never block
//   enforce        a missing or bad token gets 401
// Which route uses which switch, and the steps to turn on enforce:
// docs/app-check.md.

const JWKS_URL = 'https://firebaseappcheck.googleapis.com/v1/jwks';
const JWKS_TTL_MS = 6 * 60 * 60 * 1000;
let jwksCache = null;

export function appCheckMode(env = process.env) {
  const m = String(env.APP_CHECK_MODE || '').trim().toLowerCase();
  return m === 'monitor' || m === 'enforce' ? m : 'off';
}

// The project number, which App Check puts in the token's issuer and
// audience. Firebase's messaging sender id is the same number.
export function projectNumber(env = process.env) {
  // The project number is public (it's the messaging sender id); the
  // fallback keeps token checks working if neither variable reaches the
  // functions at runtime.
  return String(env.FIREBASE_PROJECT_NUMBER || env.VITE_FIREBASE_MESSAGING_SENDER_ID || '295564443752').trim();
}

async function loadKeys(fetchImpl, now) {
  if (jwksCache && now - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const r = await fetchImpl(JWKS_URL, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  const { keys } = await r.json();
  jwksCache = { keys: Array.isArray(keys) ? keys : [], at: now };
  return jwksCache.keys;
}

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Returns the token's claims when it is a valid App Check token for this project, else null. */
export async function verifyAppCheckToken(token, { env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const project = projectNumber(env);
  if (!token || !project) return null;
  try {
    const [h, p, sig] = String(token).split('.');
    if (!h || !p || !sig) return null;
    const header = b64json(h);
    if (header.alg !== 'RS256' || header.typ !== 'JWT') return null;
    const jwk = (await loadKeys(fetchImpl, now)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
    if (!ok) return null;
    const claims = b64json(p);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== `https://firebaseappcheck.googleapis.com/${project}`) return null;
    if (!aud.includes(`projects/${project}`)) return null;
    if (!(Number(claims.exp) * 1000 > now)) return null;
    return claims;
  } catch {
    return null;
  }
}

// Which client sent a request, from its Origin header (set by the browser
// or the native web view, so a script can fake it; a hint for reading the
// logs only, never used to decide anything): 'ios-app' for the Capacitor
// app, 'web' for an http(s) page, 'none' when there's no Origin (curl,
// servers, a browser's same-origin GET).
export function platformHint(req) {
  const o = String(req.headers?.origin || '').trim().toLowerCase();
  if (!o) return 'none';
  if (o === 'capacitor://localhost' || o === 'https://localhost') return 'ios-app';
  if (/^https?:\/\//.test(o)) return 'web';
  return 'other';
}

// The 401 sent in enforce mode. `code` stays 'app-check-failed' (the app
// keys its "couldn't confirm this device" message on it, friendlyError.js)
// and `error` stays plain words, since the app shows a server's `error` text
// as is. `reason` says why: 'app-check-required' (no token sent) or
// 'app-check-invalid' (a token that didn't verify).
export const APP_CHECK_MESSAGE = 'This request could not be verified. Update the app or reload the page and try again.';
export const APP_CHECK_REQUIRED = 'app-check-required';
export const APP_CHECK_INVALID = 'app-check-invalid';

function logOutcome(line) {
  try {
    const text = JSON.stringify(line);
    if (line.outcome === 'valid') console.log(text);
    else console.warn(text);
  } catch {
    /* logging must never break a reply */
  }
}

/**
 * Checks the request's App Check token per APP_CHECK_MODE. Sends the 401
 * itself and returns false only in enforce mode; true means carry on.
 *
 * Logs one structured `app_check` line per check, never the token itself:
 * { type, route, mode, outcome, platform }, outcome 'missing' (no
 * X-Firebase-AppCheck header), 'invalid' (a token that failed to verify:
 * wrong project, expired, forged) or 'valid'. Missing and invalid are
 * logged in both modes; valid only in monitor mode, so the share of good
 * traffic can be read off the logs before enforcing (docs/app-check.md).
 * Mostly 'missing' from 'ios-app' points at an App Attest setup gap; a
 * run of 'invalid' or 'missing' with platform 'none' is a script.
 */
export async function appCheckGate(req, res, key, opts = {}) {
  const mode = opts.mode || appCheckMode(opts.env);
  if (mode === 'off') return true;
  const token = req.headers?.['x-firebase-appcheck'];
  const claims = await verifyAppCheckToken(token, opts);
  const outcome = claims ? 'valid' : token ? 'invalid' : 'missing';
  if (outcome !== 'valid' || mode === 'monitor') {
    // `key` (the route's own name) kept for older log searches.
    logOutcome({ type: 'app_check', route: key, key, mode, outcome, result: outcome, platform: platformHint(req) });
  }
  if (claims || mode !== 'enforce') return true;
  res.status(401).json({ code: 'app-check-failed', reason: token ? APP_CHECK_INVALID : APP_CHECK_REQUIRED, error: APP_CHECK_MESSAGE });
  return false;
}

// The endpoints that pay points (anti-farming item 5): their own switch,
// APP_CHECK_POINTS_MODE (off / monitor / enforce), so they can be enforced
// before the whole API is. Enforce by default (owner, 2026-11-23: the web
// app sends reCAPTCHA Enterprise tokens): a call without a valid token gets
// 401. Set APP_CHECK_POINTS_MODE=monitor in Vercel to only log instead (the
// iOS app sends no token until App Attest is set up).
export function pointsAppCheckMode(env = process.env) {
  const m = String(env.APP_CHECK_POINTS_MODE || '').trim().toLowerCase();
  return m === 'off' || m === 'monitor' ? m : 'enforce';
}
export function pointsAppCheckGate(req, res, key, opts = {}) {
  return appCheckGate(req, res, key, { ...opts, mode: pointsAppCheckMode(opts.env) });
}

export function resetAppCheckCacheForTests() {
  jwksCache = null;
}
