import { SignJWT, jwtVerify } from 'jose';

// Sign-in (security pass, 2026-12-31; was one shared password,
// ADMIN_SECRET_TOKEN, until then): each person signs in with their own
// Firebase account by email link (lib/identityToolkit.ts), the server
// verifies the ID token (lib/firebaseIdToken.ts) and checks the allowlist
// (lib/admins.ts), then trades it for a signed session (JWT_SECRET) naming
// that account, kept in an httpOnly, Secure, SameSite=Strict cookie, so
// page scripts can never read it. proxy.ts checks the cookie on every
// dashboard page and API call. The shared password signs in only as an
// emergency fallback, off by default (DASHBOARD_PASSWORD_FALLBACK, below).

export const SESSION_COOKIE = 'lh_admin_session';
// 12 hours (anti-farming item 9, owner 2026-11-23; was 30 days): a stolen
// or forgotten-open session stops working by the next day.
export const SESSION_HOURS = 12;
const ISSUER = 'landmark-hunters-admin';

export const MIN_JWT_SECRET_CHARS = 32;
export const MIN_PASSWORD_CHARS = 16;

// Break-glass only (owner, 2026-12-31): the old shared password
// (ADMIN_SECRET_TOKEN) signs in only while DASHBOARD_PASSWORD_FALLBACK=1 is
// set in Vercel, for the gap before Email link sign-in is on in Firebase.
// Off by default. Each such sign-in is logged, its session is marked
// `fallback` (the dashboard shows a banner), and turning the switch off
// ends every fallback session at once (verifySession). docs/admin-access.md.
export const FALLBACK_COOKIE = 'lh_admin_fallback';
export const FALLBACK_UID = 'password-fallback';
export const passwordFallbackOn = (env: Record<string, string | undefined> = process.env) => env.DASHBOARD_PASSWORD_FALLBACK === '1';

// Why the fallback password can't work, or null.
export function fallbackConfigProblem(env: Record<string, string | undefined> = process.env): string | null {
  if (!env.ADMIN_SECRET_TOKEN) return 'ADMIN_SECRET_TOKEN must be set on the server.';
  if (env.ADMIN_SECRET_TOKEN.length < MIN_PASSWORD_CHARS) return `ADMIN_SECRET_TOKEN must be at least ${MIN_PASSWORD_CHARS} characters.`;
  return null;
}

// Constant-time compare (no early exit on the first wrong character).
export function passwordMatches(given: unknown, expected = process.env.ADMIN_SECRET_TOKEN): boolean {
  if (typeof given !== 'string' || !expected || expected.length < MIN_PASSWORD_CHARS) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

// What is wrong with the sign-in settings, or null when they can work. A
// short JWT_SECRET makes signSession throw, so the login routes report it.
// The Web API key has a committed public fallback (lib/identityToolkit.ts),
// so it is never missing.
export function authConfigProblem(env: Record<string, string | undefined> = process.env): string | null {
  if (!env.JWT_SECRET) return 'JWT_SECRET must be set on the server.';
  if (env.JWT_SECRET.length < MIN_JWT_SECRET_CHARS) return `JWT_SECRET must be at least ${MIN_JWT_SECRET_CHARS} characters.`;
  return null;
}

const key = (secret = process.env.JWT_SECRET) => {
  if (!secret || secret.length < MIN_JWT_SECRET_CHARS) throw new Error('JWT_SECRET must be set to at least 32 characters.');
  return new TextEncoder().encode(secret);
};

export type SessionWho = { uid: string; email: string; fallback?: boolean };

// `who`: the account the verified ID token named. A session always names
// one; verifySession refuses one that doesn't.
export async function signSession(who: SessionWho, secret?: string): Promise<string> {
  return new SignJWT({ admin: true, email: who.email, ...(who.fallback ? { fallback: true } : {}) })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setSubject(who.uid)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key(secret));
}

// A fallback session stops working as soon as DASHBOARD_PASSWORD_FALLBACK
// is off.
export async function verifySession(token: string | undefined | null, secret?: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, key(secret), { issuer: ISSUER, algorithms: ['HS256'] });
    if (payload.fallback === true && !passwordFallbackOn(env)) return false;
    return payload.admin === true && typeof payload.sub === 'string' && !!payload.sub;
  } catch {
    return false;
  }
}

// Failed sign-ins per IP (security pass 6). Only failures count (a bad or
// used link, a wrong code, an account not on the list) plus every link
// request; a successful sign-in clears that IP's record. Two tiers:
//   - LOGIN_SHORT_LIMIT failures within LOGIN_SHORT_WINDOW_MS: wait until
//     the oldest of them is that old (5 in 15 minutes: wait 15 minutes).
//   - LOGIN_LOCK_LIMIT failures within LOGIN_LOCK_WINDOW_MS: locked out for
//     LOGIN_LOCK_MS (10 in an hour: locked for an hour).
// Per server instance: the counts live in this instance's memory, so each
// Vercel instance keeps its own and a cold start forgets them. The map never
// grows past LOGIN_MAX_IPS and is never wiped whole (an attacker rotating
// IPs used to be able to reset everyone's count): expired records go first,
// then the oldest unlocked ones, then the oldest of all.
export const LOGIN_SHORT_LIMIT = 5;
export const LOGIN_SHORT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_LIMIT = 10;
export const LOGIN_LOCK_WINDOW_MS = 60 * 60 * 1000;
export const LOGIN_LOCK_MS = 60 * 60 * 1000;
export const LOGIN_MAX_IPS = 5000;

type FailedLogins = { times: number[]; lockedUntil: number };
// Insertion order is last-failure order: each failure re-inserts its IP.
const failures = new Map<string, FailedLogins>();

export type LoginBlock = { reason: 'wait' | 'locked'; retryAfterMs: number };

// Why this IP may not try to sign in now, or null when it may.
export function loginBlocked(ip: string, now = Date.now()): LoginBlock | null {
  const f = failures.get(ip);
  if (!f) return null;
  if (f.lockedUntil > now) return { reason: 'locked', retryAfterMs: f.lockedUntil - now };
  const recent = f.times.filter((t) => now - t < LOGIN_SHORT_WINDOW_MS);
  if (recent.length >= LOGIN_SHORT_LIMIT) return { reason: 'wait', retryAfterMs: recent[recent.length - LOGIN_SHORT_LIMIT] + LOGIN_SHORT_WINDOW_MS - now };
  return null;
}

export function recordLoginFailure(ip: string, now = Date.now()): void {
  const f = failures.get(ip) || { times: [], lockedUntil: 0 };
  f.times = f.times.filter((t) => now - t < LOGIN_LOCK_WINDOW_MS);
  f.times.push(now);
  if (f.times.length >= LOGIN_LOCK_LIMIT) {
    f.lockedUntil = now + LOGIN_LOCK_MS;
    f.times = [];
  }
  failures.delete(ip);
  failures.set(ip, f);
  evictLoginRecords(now);
}

export function recordLoginSuccess(ip: string): void {
  failures.delete(ip);
}

function evictLoginRecords(now: number) {
  if (failures.size <= LOGIN_MAX_IPS) return;
  const live = (f: FailedLogins) => f.lockedUntil > now || f.times.some((t) => now - t < LOGIN_LOCK_WINDOW_MS);
  for (const [ip, f] of failures) if (!live(f)) failures.delete(ip);
  for (const [ip, f] of failures) {
    if (failures.size <= LOGIN_MAX_IPS) return;
    if (f.lockedUntil <= now) failures.delete(ip);
  }
  for (const ip of failures.keys()) {
    if (failures.size <= LOGIN_MAX_IPS) return;
    failures.delete(ip);
  }
}

export const _loginRecordCount = () => failures.size;
export const _resetLoginLimits = () => failures.clear();

export const cookieOptions = (maxAgeSeconds = SESSION_HOURS * 3600) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: maxAgeSeconds,
});
