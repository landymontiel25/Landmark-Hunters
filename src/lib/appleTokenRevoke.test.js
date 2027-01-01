import { describe, it, expect, vi, afterEach } from 'vitest';

// Revoking a deleted account's Apple tokens (App Review Guideline 5.1.1(v)).
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

async function load({ currentUser = { getIdToken: vi.fn(async () => 'idt') }, tenantId = null } = {}) {
  const revokeAccessToken = vi.fn(async () => {});
  const auth = { currentUser, tenantId, config: { apiKey: 'KEY' } };
  vi.doMock('firebase/auth', () => ({ revokeAccessToken }));
  vi.doMock('./firebase', () => ({ auth }));
  vi.doMock('./appCheck', () => ({ appCheckHeaders: async () => ({ 'X-Firebase-AppCheck': 'ac' }) }));
  const fetch = vi.fn(async () => ({ ok: true, status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const { revokeAppleToken } = await import('./appleTokenRevoke');
  return { revokeAppleToken, revokeAccessToken, fetch, auth };
}

describe('revokeAppleToken', () => {
  it('web: an access token goes through the SDK revokeAccessToken', async () => {
    const { revokeAppleToken, revokeAccessToken, fetch, auth } = await load();
    expect(await revokeAppleToken({ accessToken: 'at' })).toBe(true);
    expect(revokeAccessToken).toHaveBeenCalledWith(auth, 'at');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('iPhone app: an authorization code goes to accounts:revokeToken as tokenType CODE, with the ID token and App Check', async () => {
    const { revokeAppleToken, revokeAccessToken, fetch } = await load();
    expect(await revokeAppleToken({ authorizationCode: 'code' })).toBe(true);
    expect(revokeAccessToken).not.toHaveBeenCalled();
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=KEY');
    expect(init.method).toBe('POST');
    expect(init.headers['X-Firebase-AppCheck']).toBe('ac');
    expect(JSON.parse(init.body)).toEqual({ providerId: 'apple.com', tokenType: 'CODE', token: 'code', idToken: 'idt' });
  });

  it('never throws: a refused revoke, no token or no signed-in user answer false', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { revokeAppleToken, fetch } = await load();
    fetch.mockResolvedValueOnce({ ok: false, status: 400 });
    expect(await revokeAppleToken({ authorizationCode: 'code' })).toBe(false);
    expect(await revokeAppleToken({})).toBe(false);
    vi.resetModules();
    const none = await load({ currentUser: null });
    expect(await none.revokeAppleToken({ authorizationCode: 'code' })).toBe(false);
    expect(none.fetch).not.toHaveBeenCalled();
  });
});
