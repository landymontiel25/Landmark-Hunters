// api/sign-out-everywhere.js (security audit attack 15): moves the account's
// validSince to now through adminAuth().revokeRefreshTokens. These drive the
// real verifyIdToken against a stubbed Identity Toolkit lookup, so a token
// issued before the new validSince is refused on the next call.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const revoke = vi.fn();
let limited = false;
const refund = vi.fn();
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => limited, refundRateLimit: (...a) => refund(...a) }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminAuth: async () => ({ revokeRefreshTokens: (...a) => revoke(...a) }),
  SERVICE_ACCOUNT_MISSING: 'FIREBASE_SERVICE_ACCOUNT is not set',
}));
const { default: handler, SIGN_OUT_EVERYWHERE_LIMIT } = await import('./sign-out-everywhere.js');

const NOW_S = 1_800_000_000;
const token = (iat, provider = 'password') => `h.${Buffer.from(JSON.stringify({ iat, auth_time: iat, firebase: { sign_in_provider: provider } })).toString('base64url')}.s`;
const PASSWORD = { localId: 'u1', email: 'a@b.co', passwordHash: 'x', providerUserInfo: [{ providerId: 'password' }] };
let record;
const realFetch = globalThis.fetch;

const call = async ({ iat = NOW_S, provider = 'password', method = 'POST' } = {}) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, headers: { authorization: `Bearer ${token(iat, provider)}` }, body: {} }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

beforeEach(() => {
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
  record = { ...PASSWORD };
  limited = false;
  revoke.mockReset();
  refund.mockReset();
  // revokeRefreshTokens moves validSince on the record, like Identity Toolkit.
  revoke.mockImplementation(async () => {
    record = { ...record, validSince: String(NOW_S + 10) };
    return NOW_S + 10;
  });
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ users: [record] }) }));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.unstubAllEnvs();
});

describe('POST /api/sign-out-everywhere', () => {
  it('revokes the account, and the old token stops working on our API at once', async () => {
    const first = await call({ iat: NOW_S });
    expect(first).toEqual({ code: 200, body: { ok: true, validSince: NOW_S + 10 } });
    expect(revoke).toHaveBeenCalledWith('u1');
    // The same (stolen) token again: issued before validSince, refused.
    expect((await call({ iat: NOW_S })).code).toBe(401);
    // A token from signing in again after it works.
    expect((await call({ iat: NOW_S + 11 })).code).toBe(200);
  });

  it('needs a sign-in', async () => {
    const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {} };
    await handler({ method: 'POST', headers: {}, body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('refuses a guest (signed out, it could never get back in)', async () => {
    record = { localId: 'g1', providerUserInfo: [] };
    const out = await call({ provider: 'anonymous' });
    expect(out.code).toBe(403);
    expect(out.body.code).toBe('guest');
    expect(revoke).not.toHaveBeenCalled();
  });

  it('is rate limited per account', async () => {
    expect(SIGN_OUT_EVERYWHERE_LIMIT).toEqual({ limit: 5, windowMs: 60 * 60 * 1000 });
    limited = true;
    expect((await call()).code).toBe(429);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('POST only', async () => {
    expect((await call({ method: 'GET' })).code).toBe(405);
  });

  it('a failed revoke says so plainly, gives the try back and never leaks the error', async () => {
    revoke.mockImplementation(async () => {
      throw new Error('Auth revoke failed (500).');
    });
    const out = await call();
    expect(out).toEqual({ code: 500, body: { error: "Couldn't sign out of all devices. Try again." } });
    expect(refund).toHaveBeenCalledOnce();
  });

  it('without the service account it answers 503', async () => {
    revoke.mockImplementation(async () => {
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
    });
    expect((await call()).code).toBe(503);
  });
});
