import { describe, it, expect, vi, beforeEach } from 'vitest';
import { guardBilledRequest, resetSessionCacheForTests, ANON_QUOTA_WEIGHT } from './billedGuard.js';
import { originAllowed } from './originCheck.js';

function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const opts = (extra) => ({ scope: 'google-nearby', what: 'Place lookup', limit: 3, anonLimit: 1, windowMs: 60000, allowSignedOut: true, ...extra });

beforeEach(() => resetSessionCacheForTests());

describe('billed guard', () => {
  it('counts signed-out callers per IP with the tighter limit', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    const req = { headers: { 'x-forwarded-for': '9.9.9.1' } };
    expect(await guardBilledRequest(req, fakeRes(), opts({ key: 'bg-anon', quota }))).toBe(true);
    expect(quota).toHaveBeenCalledWith('google-nearby', { ip: '9.9.9.1', burst: { key: 'bg-anon', limit: 1, windowMs: 60000 } });
    const res = fakeRes();
    expect(await guardBilledRequest(req, res, opts({ key: 'bg-anon', quota }))).toBe(false);
    expect(res.code).toBe(429);
  });

  it('counts signed-in callers per account and caches the sign-in check', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    const verify = vi.fn(async () => ({ uid: 'u1' }));
    const req = { headers: { authorization: 'Bearer tok', 'x-forwarded-for': '9.9.9.2' } };
    for (let i = 0; i < 3; i++) expect(await guardBilledRequest(req, fakeRes(), opts({ key: 'bg-user', quota, verify }))).toBe(true);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(quota).toHaveBeenLastCalledWith('google-nearby', { uid: 'u1', burst: { key: 'bg-user', limit: 3, windowMs: 60000 } });
    expect(await guardBilledRequest(req, fakeRes(), opts({ key: 'bg-user', quota, verify }))).toBe(false);
  });

  it('answers 429 with daily-limit once the day is used up', async () => {
    const res = fakeRes();
    const quota = async () => ({ ok: false, reason: 'global' });
    expect(await guardBilledRequest({ headers: {} }, res, opts({ key: 'bg-day', quota }))).toBe(false);
    expect(res.code).toBe(429);
    expect(res.body).toMatchObject({ code: 'daily-limit' });
    expect(res.body.error).toMatch(/paused for everyone/);
  });

  it("says which cap it was, so the app pauses only for a real one (2026-12-15)", async () => {
    for (const reason of ['user', 'global', 'unavailable']) {
      const res = fakeRes();
      expect(await guardBilledRequest({ headers: {} }, res, opts({ key: `bg-why-${reason}`, quota: async () => ({ ok: false, reason }) }))).toBe(false);
      expect(res.body).toMatchObject({ code: 'daily-limit', reason });
    }
  });

  it('requires a verified sign-in unless the route allows signed out (attack 9, 2026-12-18)', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    for (const [headers, verify] of [
      [{}, vi.fn(async () => ({ uid: 'never' }))],
      [{ authorization: 'Bearer bad' }, vi.fn(async () => null)],
    ]) {
      const res = fakeRes();
      expect(await guardBilledRequest({ headers }, res, opts({ key: 'bg-req', quota, verify, allowSignedOut: false }))).toBe(false);
      expect(res.code).toBe(401);
      expect(res.body).toEqual({ error: 'Sign in first.', code: 'sign-in' });
    }
    expect(quota).not.toHaveBeenCalled();
    const ok = { headers: { authorization: 'Bearer good' } };
    expect(await guardBilledRequest(ok, fakeRes(), opts({ key: 'bg-req', quota, verify: async () => ({ uid: 'u9' }), allowSignedOut: false }))).toBe(true);
    expect(quota).toHaveBeenCalledTimes(1);
  });

  it('counts a signed-out call twice against the daily cap, halving the per-IP cap', async () => {
    expect(ANON_QUOTA_WEIGHT).toBe(2);
    const quota = vi.fn(async () => ({ ok: true }));
    expect(await guardBilledRequest({ headers: { 'x-forwarded-for': '9.9.9.3' } }, fakeRes(), opts({ key: 'bg-half', quota }))).toBe(true);
    expect(quota.mock.calls).toEqual([
      ['google-nearby', { ip: '9.9.9.3', burst: { key: 'bg-half', limit: 1, windowMs: 60000 } }],
      ['google-nearby', { ip: '9.9.9.3' }],
    ]);
    // The second count over the cap refuses the call.
    let n = 0;
    const res = fakeRes();
    const tight = async () => (++n === 1 ? { ok: true } : { ok: false, reason: 'user' });
    expect(await guardBilledRequest({ headers: { 'x-forwarded-for': '9.9.9.4' } }, res, opts({ key: 'bg-half2', quota: tight }))).toBe(false);
    expect(res.code).toBe(429);
  });

  it('refuses a browser Origin that is not ours with 403 before anything else', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    const verify = vi.fn(async () => ({ uid: 'u1' }));
    for (const origin of ['https://evil.example', 'null', 'https://landmarkhunters.com.evil.example', 'http://landmarkhunters.com']) {
      const res = fakeRes();
      const req = { headers: { origin, authorization: 'Bearer tok' } };
      expect(await guardBilledRequest(req, res, opts({ key: 'bg-origin', quota, verify }))).toBe(false);
      expect(res.code).toBe(403);
      expect(res.body).toMatchObject({ code: 'bad-origin' });
    }
    expect(verify).not.toHaveBeenCalled();
    expect(quota).not.toHaveBeenCalled();
    for (const origin of ['https://landmarkhunters.com', 'https://www.landmarkhunters.com', 'capacitor://localhost', 'https://localhost']) {
      expect(await guardBilledRequest({ headers: { origin, authorization: 'Bearer tok' } }, fakeRes(), opts({ key: `bg-ok-${origin}`, quota, verify }))).toBe(true);
    }
  });
});

describe('origin allowlist', () => {
  it("allows this deployment's own Vercel domains, and localhost only off a deployed site", () => {
    const env = { VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_URL: 'landmark-hunters-abc123-team.vercel.app', VERCEL_BRANCH_URL: 'landmark-hunters-git-x-team.vercel.app' };
    expect(originAllowed('https://landmark-hunters-abc123-team.vercel.app', env)).toBe(true);
    expect(originAllowed('https://landmark-hunters-git-x-team.vercel.app', env)).toBe(true);
    expect(originAllowed('https://landmark-hunters.vercel.app', env)).toBe(true);
    expect(originAllowed('https://landmark-hunters-someone-else.vercel.app', env)).toBe(false);
    expect(originAllowed('http://localhost:3000', env)).toBe(false);
    expect(originAllowed('http://localhost:3000', { VERCEL: '1', VERCEL_ENV: 'development' })).toBe(true);
    expect(originAllowed('http://127.0.0.1:5173', {})).toBe(true);
    expect(originAllowed('http://evil.localhost:3000', {})).toBe(false);
  });
});
