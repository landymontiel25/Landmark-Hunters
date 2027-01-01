import { describe, it, expect, beforeEach } from 'vitest';
import { SignJWT } from 'jose';
import { _loginRecordCount, _resetLoginLimits, authConfigProblem, passwordMatches, cookieOptions, LOGIN_LOCK_LIMIT, LOGIN_MAX_IPS, LOGIN_SHORT_LIMIT, loginBlocked, recordLoginFailure, recordLoginSuccess, SESSION_HOURS, signSession, verifySession } from '@/lib/auth';

const SECRET = 'x'.repeat(40);
const WHO = { uid: 'owner-uid', email: 'owner@example.com' };

describe('session tokens', () => {
  it('round-trips a signed session', async () => {
    const t = await signSession(WHO, SECRET);
    expect(await verifySession(t, SECRET)).toBe(true);
  });
  it('rejects a token signed with another secret, tampered, or missing', async () => {
    const t = await signSession(WHO, SECRET);
    expect(await verifySession(t, 'y'.repeat(40))).toBe(false);
    expect(await verifySession(t.slice(0, -2) + 'aa', SECRET)).toBe(false);
    expect(await verifySession(undefined, SECRET)).toBe(false);
    expect(await verifySession('not.a.jwt', SECRET)).toBe(false);
  });
  it('a session lasts 12 hours, cookie and token alike (anti-farming item 9)', async () => {
    expect(SESSION_HOURS).toBe(12);
    expect(cookieOptions().maxAge).toBe(12 * 3600);
    const t = await signSession(WHO, SECRET);
    const p = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
    expect(p.exp - p.iat).toBe(12 * 3600);
  });
  it('refuses to sign with a short or missing secret', async () => {
    await expect(signSession(WHO, 'short')).rejects.toThrow(/JWT_SECRET/);
  });
});

describe('sessions name one signed-in account (no shared password)', () => {
  it('the session carries the account from the verified ID token', async () => {
    const t = await signSession(WHO, SECRET);
    const p = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
    expect(p).toMatchObject({ admin: true, sub: 'owner-uid', email: 'owner@example.com' });
  });
  it('refuses an old-style session with no account in it', async () => {
    const old = await new SignJWT({ admin: true }).setProtectedHeader({ alg: 'HS256' }).setIssuer('landmark-hunters-admin').setIssuedAt().setExpirationTime('12h').sign(new TextEncoder().encode(SECRET));
    expect(await verifySession(old, SECRET)).toBe(false);
  });
  it('needs only JWT_SECRET (the Web API key has a public fallback), never ADMIN_SECRET_TOKEN', () => {
    expect(authConfigProblem({ JWT_SECRET: 'j'.repeat(40), FIREBASE_WEB_API_KEY: 'k' })).toBeNull();
    expect(authConfigProblem({ JWT_SECRET: 'j'.repeat(40) })).toBeNull();
    expect(authConfigProblem({ JWT_SECRET: 'short', FIREBASE_WEB_API_KEY: 'k' })).toMatch(/JWT_SECRET must be at least 32/);
    expect(authConfigProblem({ ADMIN_SECRET_TOKEN: 'p'.repeat(32), FIREBASE_WEB_API_KEY: 'k' })).toMatch(/JWT_SECRET/);
  });
});

describe('emergency password compare', () => {
  const expected = 'a1b2c3d4e5f6a7b8c9d0';
  it('matches only the exact password, never a short or unset one', () => {
    expect(passwordMatches(expected, expected)).toBe(true);
    expect(passwordMatches(expected + 'x', expected)).toBe(false);
    expect(passwordMatches('', expected)).toBe(false);
    expect(passwordMatches(42, expected)).toBe(false);
    expect(passwordMatches('short', 'short')).toBe(false);
    expect(passwordMatches('', '')).toBe(false);
  });
});

describe('login rate limit', () => {
  const MIN = 60 * 1000;
  beforeEach(() => _resetLoginLimits());
  const fail = (ip: string, n: number, at: number) => {
    for (let i = 0; i < n; i++) recordLoginFailure(ip, at);
  };

  it(`blocks an IP for 15 minutes after ${LOGIN_SHORT_LIMIT} failed tries, and only that IP`, () => {
    fail('1.2.3.4', LOGIN_SHORT_LIMIT - 1, 1000);
    expect(loginBlocked('1.2.3.4', 1000)).toBeNull();
    recordLoginFailure('1.2.3.4', 1000);
    expect(loginBlocked('1.2.3.4', 1000)).toEqual({ reason: 'wait', retryAfterMs: 15 * MIN });
    expect(loginBlocked('5.6.7.8', 1000)).toBeNull();
    expect(loginBlocked('1.2.3.4', 1000 + 15 * MIN)).toBeNull();
  });

  it('never counts a right password, and a right password clears the failures', () => {
    // Checking whether an IP is blocked is not an attempt.
    for (let i = 0; i < 50; i++) expect(loginBlocked('1.2.3.4', 1000)).toBeNull();
    fail('1.2.3.4', LOGIN_SHORT_LIMIT - 1, 1000);
    recordLoginSuccess('1.2.3.4');
    fail('1.2.3.4', LOGIN_SHORT_LIMIT - 1, 2000);
    expect(loginBlocked('1.2.3.4', 2000)).toBeNull();
  });

  it(`locks an IP out for an hour after ${LOGIN_LOCK_LIMIT} failures within an hour`, () => {
    fail('1.2.3.4', LOGIN_SHORT_LIMIT, 0);
    const t = 15 * MIN;
    expect(loginBlocked('1.2.3.4', t)).toBeNull();
    fail('1.2.3.4', LOGIN_LOCK_LIMIT - LOGIN_SHORT_LIMIT, t);
    expect(loginBlocked('1.2.3.4', t)).toEqual({ reason: 'locked', retryAfterMs: 60 * MIN });
    expect(loginBlocked('1.2.3.4', t + 59 * MIN)?.reason).toBe('locked');
    expect(loginBlocked('1.2.3.4', t + 60 * MIN)).toBeNull();
  });

  it('forgets failures older than an hour when counting toward the lockout', () => {
    fail('1.2.3.4', LOGIN_SHORT_LIMIT, 0);
    fail('1.2.3.4', LOGIN_SHORT_LIMIT, 61 * MIN);
    expect(loginBlocked('1.2.3.4', 61 * MIN)?.reason).toBe('wait');
  });

  it('never wipes everyone when many IPs fail: locked IPs stay locked, the map stays bounded', () => {
    fail('6.6.6.6', LOGIN_LOCK_LIMIT, 0);
    for (let i = 0; i < LOGIN_MAX_IPS + 100; i++) recordLoginFailure(`10.0.${i >> 8}.${i & 255}`, 1000);
    expect(_loginRecordCount()).toBeLessThanOrEqual(LOGIN_MAX_IPS);
    expect(loginBlocked('6.6.6.6', 2000)?.reason).toBe('locked');
  });

  it('drops expired records before live ones when full', () => {
    fail('7.7.7.7', 1, 0);
    fail('8.8.8.8', LOGIN_SHORT_LIMIT, 110 * MIN);
    for (let i = 0; i < LOGIN_MAX_IPS - 1; i++) recordLoginFailure(`10.1.${i >> 8}.${i & 255}`, 120 * MIN);
    expect(_loginRecordCount()).toBe(LOGIN_MAX_IPS);
    expect(loginBlocked('8.8.8.8', 120 * MIN)?.reason).toBe('wait');
  });
});
