import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_EMAILS } from '../src/lib/admins.js';

// POST /api/test-access (owner, 2026-12-25): the Test tab is decided here,
// and the testTab claim goes only on allowed accounts.
let caller = null;
let limited = false;
let claims = {};
let failGet = false;
let failSet = false;
const setClaims = vi.fn();
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => limited }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminAuth: async () => ({
    getUser: async (uid) => {
      if (failGet) throw new Error('lookup down');
      return { uid, customClaims: claims };
    },
    setCustomUserClaims: async (uid, c) => {
      setClaims(uid, c);
      if (failSet) throw new Error('update down');
      claims = c;
    },
  }),
}));
const { default: handler } = await import('./test-access.js');

const call = async (method = 'POST') => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader: vi.fn(), end: vi.fn() };
  await handler({ method, headers: {}, body: {} }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const OWNER = { uid: 'owner', email: ADMIN_EMAILS[0], emailVerified: true };
const LISTED = { uid: 'fam', email: 'family@example.com', emailVerified: true };
const THIRD = { uid: 'third', email: 'stranger@example.com', emailVerified: true };

describe('POST /api/test-access', () => {
  beforeEach(() => {
    caller = null;
    limited = false;
    claims = {};
    failGet = false;
    failSet = false;
    setClaims.mockReset();
    vi.stubEnv('TEST_TAB_EMAILS', 'family@example.com');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('refuses no sign-in (401), GET (405) and too many tries (429)', async () => {
    expect((await call()).code).toBe(401);
    caller = OWNER;
    expect((await call('GET')).code).toBe(405);
    limited = true;
    expect((await call()).code).toBe(429);
    expect(setClaims).not.toHaveBeenCalled();
  });

  it('answers 403 and puts no claim on a third account', async () => {
    caller = THIRD;
    expect(await call()).toEqual({ code: 403, body: { allowed: false } });
    expect(setClaims).not.toHaveBeenCalled();
  });

  it('refuses an unverified copy of the owner email', async () => {
    caller = { ...OWNER, uid: 'fake', emailVerified: false };
    expect((await call()).code).toBe(403);
    expect(setClaims).not.toHaveBeenCalled();
  });

  it('removes a stale testTab claim, keeping the other claims', async () => {
    caller = THIRD;
    claims = { testTab: true, other: 1 };
    expect((await call()).code).toBe(403);
    expect(setClaims).toHaveBeenCalledWith('third', { other: 1 });
  });

  it('sets testTab on an allowed account, merged with its claims, once', async () => {
    caller = LISTED;
    claims = { other: 1 };
    expect(await call()).toEqual({ code: 200, body: { allowed: true, claimGranted: true } });
    expect(setClaims).toHaveBeenCalledWith('fam', { other: 1, testTab: true });
    expect(await call()).toEqual({ code: 200, body: { allowed: true, claimGranted: false } });
    expect(setClaims).toHaveBeenCalledTimes(1);
  });

  it('the answer holds when getUser throws: 200 for allowed, 403 for refused, no claim written', async () => {
    failGet = true;
    caller = LISTED;
    expect(await call()).toEqual({ code: 200, body: { allowed: true, claimGranted: false } });
    caller = THIRD;
    expect(await call()).toEqual({ code: 403, body: { allowed: false } });
    expect(setClaims).not.toHaveBeenCalled();
  });

  it('the answer holds when setCustomUserClaims throws', async () => {
    failSet = true;
    caller = LISTED;
    expect(await call()).toEqual({ code: 200, body: { allowed: true, claimGranted: false } });
    caller = THIRD;
    claims = { testTab: true };
    expect(await call()).toEqual({ code: 403, body: { allowed: false } });
    expect(setClaims).toHaveBeenCalledTimes(2);
  });

  it('allows the owner with TEST_TAB_EMAILS empty', async () => {
    vi.stubEnv('TEST_TAB_EMAILS', '');
    caller = OWNER;
    expect(await call()).toMatchObject({ code: 200, body: { allowed: true } });
    expect(setClaims).toHaveBeenCalledWith('owner', { testTab: true });
    caller = LISTED;
    expect((await call()).code).toBe(403);
  });
});
