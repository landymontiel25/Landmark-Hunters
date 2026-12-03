// api/account.js: the server wipe needs a sign-in under 10 minutes old,
// except for a guest (anonymous, before sign-up), which has nothing to sign
// in with again (owner, 2026-12-03). A guest's wipe deletes its check-ins
// and then its sign-in. These drive the real verifyIdToken: the account
// record comes from a stubbed Identity Toolkit lookup.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let override = null;
const wipe = vi.fn(async () => ({ errors: [] }));
const deleteUser = vi.fn(async () => true);
vi.mock('./_lib/verifyAuth.js', async (orig) => {
  const real = await orig();
  return { ...real, verifyIdToken: (req) => (override ? override(req) : real.verifyIdToken(req)) };
});
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => ({}), adminBucket: async () => ({}), adminAuth: async () => ({ deleteUser }) }));
vi.mock('./_lib/accountWipe.js', () => ({ wipeAccountData: (...a) => wipe(...a) }));
const { default: handler } = await import('./account.js');

const OLD = Math.floor((Date.now() - 60 * 60 * 1000) / 1000);
const FRESH = Math.floor(Date.now() / 1000);
const token = (authTime, provider) => `h.${Buffer.from(JSON.stringify({ auth_time: authTime, firebase: { sign_in_provider: provider } })).toString('base64url')}.s`;
const RECORDS = {
  password: { localId: 'u', email: 'a@b.co', passwordHash: 'UkVEQUNURUQ=', providerUserInfo: [{ providerId: 'password' }] },
  google: { localId: 'u', email: 'a@gmail.com', providerUserInfo: [{ providerId: 'google.com' }] },
  phone: { localId: 'u', phoneNumber: '+15555550100', providerUserInfo: [{ providerId: 'phone' }] },
  guest: { localId: 'g', providerUserInfo: [] },
};
let record;
const call = async (authTime, provider = 'password') => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${token(authTime, provider)}` }, body: { action: 'wipe' } }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

beforeEach(() => {
  override = null;
  wipe.mockReset();
  wipe.mockImplementation(async () => ({ errors: [] }));
  deleteUser.mockReset();
  deleteUser.mockImplementation(async () => true);
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ users: [record] }) })));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('api/account wipe: real accounts keep the recent sign-in rule', () => {
  it.each([
    ['password', 'password'],
    ['google', 'google.com'],
    ['phone', 'phone'],
  ])('a %s account with an old sign-in gets 403 and nothing is wiped', async (kind, provider) => {
    record = RECORDS[kind];
    expect(await call(OLD, provider)).toEqual({ code: 403, body: expect.objectContaining({ code: 'recent-sign-in' }) });
    expect(wipe).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('a real account with a fresh sign-in is wiped (check-ins scrubbed) and keeps its sign-in for the app to delete', async () => {
    record = RECORDS.password;
    expect(await call(FRESH)).toEqual({ code: 200, body: { ok: true, failed: 0 } });
    expect(wipe).toHaveBeenCalledWith(expect.anything(), 'u', expect.objectContaining({ deleteCheckins: false }));
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('a token minted while anonymous, on an account now linked, is held to the rule (403)', async () => {
    record = RECORDS.password;
    expect((await call(OLD, 'anonymous')).code).toBe(403);
    expect(wipe).not.toHaveBeenCalled();
  });

  it('an account with no isAnonymous answer at all is held to the rule (403)', async () => {
    override = async () => ({ uid: 'u' });
    expect((await call(OLD)).code).toBe(403);
    expect(wipe).not.toHaveBeenCalled();
  });
});

describe('api/account wipe: a guest', () => {
  it('with an old sign-in is wiped (check-ins deleted) and its sign-in is deleted on the server', async () => {
    record = RECORDS.guest;
    expect(await call(OLD, 'anonymous')).toEqual({ code: 200, body: { ok: true, failed: 0, authDeleted: true } });
    expect(wipe).toHaveBeenCalledWith(expect.anything(), 'g', expect.objectContaining({ deleteCheckins: true }));
    expect(deleteUser).toHaveBeenCalledWith('g');
    expect(wipe.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);
  });

  it('an account linked while the wipe ran keeps its sign-in (looked up again right before the delete)', async () => {
    const lookups = [RECORDS.guest, { ...RECORDS.password, localId: 'g' }];
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ users: [lookups.shift()] }) })));
    expect(await call(OLD, 'anonymous')).toEqual({ code: 200, body: { ok: true, failed: 0, authDeleted: false } });
    expect(wipe).toHaveBeenCalledTimes(1);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('a failed second lookup keeps the sign-in too', async () => {
    const answers = [{ ok: true, json: async () => ({ users: [RECORDS.guest] }) }, { ok: false, json: async () => ({}) }];
    vi.stubGlobal('fetch', vi.fn(async () => answers.shift()));
    expect(await call(OLD, 'anonymous')).toEqual({ code: 200, body: { ok: true, failed: 0, authDeleted: false } });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('a wipe with errors keeps the sign-in and reports the error, so the app can retry', async () => {
    record = RECORDS.guest;
    wipe.mockImplementation(async () => ({ errors: ['reviews: down'] }));
    const { code, body } = await call(OLD, 'anonymous');
    expect(code).toBe(500);
    expect(body).toMatchObject({ ok: false, failed: 1, error: expect.any(String) });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('a failed sign-in delete is reported (authDeleted: false)', async () => {
    record = RECORDS.guest;
    deleteUser.mockImplementation(async () => {
      throw new Error('Auth delete failed (500).');
    });
    const { code, body } = await call(OLD, 'anonymous');
    expect(code).toBe(500);
    expect(body).toMatchObject({ ok: false, authDeleted: false });
  });
});
