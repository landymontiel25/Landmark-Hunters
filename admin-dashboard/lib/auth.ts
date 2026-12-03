import { SignJWT, jwtVerify } from 'jose';

// Phase 1 auth: one owner password (ADMIN_SECRET_TOKEN) exchanged for a
// signed session (JWT_SECRET) kept in an httpOnly, Secure, SameSite=Strict
// cookie, so page scripts can never read it. proxy.ts checks the cookie on
// every dashboard page and API call.

export const SESSION_COOKIE = 'lh_admin_session';
// 12 hours (anti-farming item 9, owner 2026-11-23; was 30 days): a stolen
// or forgotten-open session stops working by the next day.
export const SESSION_HOURS = 12;
const ISSUER = 'landmark-hunters-admin';

export const MIN_PASSWORD_CHARS = 16;
export const MIN_JWT_SECRET_CHARS = 32;

// What is wrong with the login settings, or null when they can work. A short
// password could never match (passwordMatches) and a short JWT_SECRET makes
// signSession throw, so the login route reports these instead.
export function authConfigProblem(env: Record<string, string | undefined> = process.env): string | null {
  const missing = ['ADMIN_SECRET_TOKEN', 'JWT_SECRET'].filter((k) => !env[k]);
  if (missing.length) return `${missing.join(' and ')} must be set on the server.`;
  if (env.ADMIN_SECRET_TOKEN!.length < MIN_PASSWORD_CHARS) return `ADMIN_SECRET_TOKEN must be at least ${MIN_PASSWORD_CHARS} characters.`;
  if (env.JWT_SECRET!.length < MIN_JWT_SECRET_CHARS) return `JWT_SECRET must be at least ${MIN_JWT_SECRET_CHARS} characters.`;
  return null;
}

const key = (secret = process.env.JWT_SECRET) => {
  if (!secret || secret.length < MIN_JWT_SECRET_CHARS) throw new Error('JWT_SECRET must be set to at least 32 characters.');
  return new TextEncoder().encode(secret);
};

export async function signSession(secret?: string): Promise<string> {
  return new SignJWT({ admin: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key(secret));
}

export async function verifySession(token: string | undefined | null, secret?: string): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, key(secret), { issuer: ISSUER, algorithms: ['HS256'] });
    return payload.admin === true;
  } catch {
    return false;
  }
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

// Failed logins per IP (security pass 6). Only wrong passwords count; the
// right one clears that IP's record. Two tiers:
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

// Why this IP may not try a password now, or null when it may.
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
