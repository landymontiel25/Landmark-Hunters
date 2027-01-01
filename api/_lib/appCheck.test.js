import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { appCheckGate, appCheckMode, platformHint, verifyAppCheckToken, resetAppCheckCacheForTests } from './appCheck.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ keys: [jwk] }) }));
const env = { FIREBASE_PROJECT_NUMBER: '123' };
const NOW = 1_800_000_000_000;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(claims = {}, header = {}) {
  const h = b64({ alg: 'RS256', typ: 'JWT', kid: 'k1', ...header });
  const p = b64({ iss: 'https://firebaseappcheck.googleapis.com/123', aud: ['projects/123', 'projects/lh'], exp: NOW / 1000 + 3600, sub: 'app', ...claims });
  const sig = createSign('RSA-SHA256').update(`${h}.${p}`).sign(privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}
function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}

beforeEach(() => resetAppCheckCacheForTests());
afterEach(() => vi.restoreAllMocks());

describe('App Check', () => {
  it('accepts a token signed by the published key for this project', async () => {
    expect(await verifyAppCheckToken(token(), { env, fetchImpl, now: NOW })).toMatchObject({ sub: 'app' });
  });

  it('rejects other projects, expired tokens, unknown keys and tampering', async () => {
    const opts = { env, fetchImpl, now: NOW };
    expect(await verifyAppCheckToken(token({ aud: ['projects/999'] }), opts)).toBeNull();
    expect(await verifyAppCheckToken(token({ iss: 'https://evil' }), opts)).toBeNull();
    expect(await verifyAppCheckToken(token({ exp: NOW / 1000 - 1 }), opts)).toBeNull();
    expect(await verifyAppCheckToken(token({}, { kid: 'nope' }), opts)).toBeNull();
    expect(await verifyAppCheckToken(token({}, { alg: 'none' }), opts)).toBeNull();
    const [h, , s] = token().split('.');
    expect(await verifyAppCheckToken(`${h}.${b64({ aud: ['projects/123'] })}.${s}`, opts)).toBeNull();
    expect(await verifyAppCheckToken('', opts)).toBeNull();
  });

  it('defaults to off and only blocks in enforce mode', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(appCheckMode({})).toBe('off');
    expect(appCheckMode({ APP_CHECK_MODE: 'bogus' })).toBe('off');
    const req = { headers: {} };
    expect(await appCheckGate(req, fakeRes(), 'k', { env: { ...env, APP_CHECK_MODE: 'monitor' }, fetchImpl })).toBe(true);
    const res = fakeRes();
    expect(await appCheckGate(req, res, 'k', { env: { ...env, APP_CHECK_MODE: 'enforce' }, fetchImpl })).toBe(false);
    expect(res.code).toBe(401);
    const good = { headers: { 'x-firebase-appcheck': token({ exp: Date.now() / 1000 + 3600 }) } };
    expect(await appCheckGate(good, fakeRes(), 'k', { env: { ...env, APP_CHECK_MODE: 'enforce' }, fetchImpl })).toBe(true);
  });
});

describe('App Check log lines (docs/app-check.md)', () => {
  const lines = (spy) => spy.mock.calls.map((c) => JSON.parse(c[0]));

  it('tells missing, invalid and valid apart, with the route and platform, never the token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const monitor = { env: { ...env, APP_CHECK_MODE: 'monitor' }, fetchImpl };
    const good = token({ exp: Date.now() / 1000 + 3600 });
    await appCheckGate({ headers: { origin: 'capacitor://localhost' } }, fakeRes(), 'plan-ai', monitor);
    await appCheckGate({ headers: { 'x-firebase-appcheck': 'forged.token.here' } }, fakeRes(), 'directions', monitor);
    await appCheckGate({ headers: { origin: 'https://landmarkhunters.com', 'x-firebase-appcheck': good } }, fakeRes(), 'why-go', monitor);
    expect(lines(warn)).toEqual([
      expect.objectContaining({ type: 'app_check', route: 'plan-ai', mode: 'monitor', outcome: 'missing', platform: 'ios-app' }),
      expect.objectContaining({ type: 'app_check', route: 'directions', mode: 'monitor', outcome: 'invalid', platform: 'none' }),
    ]);
    expect(lines(log)).toEqual([expect.objectContaining({ type: 'app_check', route: 'why-go', outcome: 'valid', platform: 'web' })]);
    const all = [...warn.mock.calls, ...log.mock.calls].map((c) => c[0]).join('\n');
    expect(all).not.toContain('forged.token.here');
    expect(all).not.toContain(good);
  });

  it('enforce: says why in the 401 and does not log valid requests', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const enforce = { env: { ...env, APP_CHECK_MODE: 'enforce' }, fetchImpl };
    const missing = fakeRes();
    expect(await appCheckGate({ headers: {} }, missing, 'k', enforce)).toBe(false);
    expect(missing.body).toMatchObject({ code: 'app-check-failed', reason: 'app-check-required' });
    const invalid = fakeRes();
    expect(await appCheckGate({ headers: { 'x-firebase-appcheck': token({ aud: ['projects/999'] }) } }, invalid, 'k', enforce)).toBe(false);
    expect(invalid.body).toMatchObject({ code: 'app-check-failed', reason: 'app-check-invalid' });
    expect(await appCheckGate({ headers: { 'x-firebase-appcheck': token({ exp: Date.now() / 1000 + 3600 }) } }, fakeRes(), 'k', enforce)).toBe(true);
    expect(log).not.toHaveBeenCalled();
  });

  it('platformHint reads the Origin only', () => {
    expect(platformHint({ headers: {} })).toBe('none');
    expect(platformHint({ headers: { origin: 'capacitor://localhost' } })).toBe('ios-app');
    expect(platformHint({ headers: { origin: 'https://www.landmarkhunters.com' } })).toBe('web');
    expect(platformHint({ headers: { origin: 'chrome-extension://x' } })).toBe('other');
  });
});

describe('App Check on the endpoints that pay points (anti-farming item 5)', () => {
  it('has its own switch: enforce by default, enforce refuses a request with no token', async () => {
    const { pointsAppCheckMode, pointsAppCheckGate } = await import('./appCheck.js');
    expect(pointsAppCheckMode({})).toBe('enforce');
    expect(pointsAppCheckMode({ APP_CHECK_POINTS_MODE: 'monitor' })).toBe('monitor');
    expect(pointsAppCheckMode({ APP_CHECK_POINTS_MODE: 'enforce' })).toBe('enforce');
    expect(pointsAppCheckMode({ APP_CHECK_POINTS_MODE: 'off' })).toBe('off');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    expect(await pointsAppCheckGate({ headers: {} }, res, 'verify-checkin', { env: { APP_CHECK_POINTS_MODE: 'monitor' } })).toBe(true);
    expect(await pointsAppCheckGate({ headers: {} }, res, 'verify-checkin', { env: { APP_CHECK_POINTS_MODE: 'enforce', FIREBASE_PROJECT_NUMBER: '1' } })).toBe(false);
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
