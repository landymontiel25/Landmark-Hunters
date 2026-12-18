import { describe, it, expect, vi, afterEach } from 'vitest';
import { verifyIdToken, tokenSignInProvider, accountIsAnonymous, tokenRevoked } from './verifyAuth.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.unstubAllEnvs();
});

describe('verifyIdToken', () => {
  it('passes a timeout signal and answers null when the lookup is aborted', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    let signal;
    globalThis.fetch = vi.fn((_url, opts) => {
      signal = opts.signal;
      return Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
    });
    const out = await verifyIdToken({ headers: { authorization: 'Bearer t' } });
    expect(out).toBeNull();
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('returns the account on success', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ users: [{ localId: 'u1', email: 'a@b.c', emailVerified: true, createdAt: '1700000000000', providerUserInfo: [{ providerId: 'password' }] }] }) }));
    expect(await verifyIdToken({ headers: { authorization: 'Bearer t' } })).toEqual({ uid: 'u1', email: 'a@b.c', emailVerified: true, createdAtMs: 1700000000000, signInProvider: null, isAnonymous: false, realAccount: true });
  });

  it('a real account: verified email, a phone, or Google/Apple; never a guest or an unverified password account', async () => {
    const { realAccountFromLookup } = await import('./verifyAuth.js');
    const pw = [{ providerId: 'password' }];
    expect(realAccountFromLookup({ emailVerified: true, providerUserInfo: pw })).toBe(true);
    expect(realAccountFromLookup({ emailVerified: false, providerUserInfo: pw })).toBe(false);
    expect(realAccountFromLookup({ phoneNumber: '+13055550100', providerUserInfo: [{ providerId: 'phone' }] })).toBe(true);
    expect(realAccountFromLookup({ providerUserInfo: [{ providerId: 'google.com' }] })).toBe(true);
    expect(realAccountFromLookup({ providerUserInfo: [{ providerId: 'apple.com' }] })).toBe(true);
    // A guest that set an email (verified or not) or a number without linking.
    expect(realAccountFromLookup({ emailVerified: true, providerUserInfo: [] })).toBe(false);
    expect(realAccountFromLookup(null)).toBe(false);
  });

  const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

  it('a guest (anonymous) account: no providers on the record, the token says anonymous', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ users: [{ localId: 'g1', createdAt: '1700000000000' }] }) }));
    const out = await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ firebase: { sign_in_provider: 'anonymous' } })}` } });
    expect(out).toMatchObject({ uid: 'g1', email: '', signInProvider: 'anonymous', isAnonymous: true });
  });

  it('a linked guest counts as linked even on a token minted while it was anonymous', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ users: [{ localId: 'g1', email: 'a@b.c', providerUserInfo: [{ providerId: 'password' }] }] }),
    }));
    const out = await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ firebase: { sign_in_provider: 'anonymous' } })}` } });
    expect(out).toMatchObject({ uid: 'g1', signInProvider: 'anonymous', isAnonymous: false });
    const google = await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ firebase: { sign_in_provider: 'google.com' } })}` } });
    expect(google).toMatchObject({ signInProvider: 'google.com', isAnonymous: false });
  });

  it('an unreadable token claim falls back to the account record', () => {
    expect(tokenSignInProvider('not-a-jwt')).toBeNull();
    expect(accountIsAnonymous({ localId: 'x' })).toBe(true);
    expect(accountIsAnonymous({ localId: 'x', passwordHash: 'UkVEQUNURUQ=' })).toBe(false);
    expect(accountIsAnonymous({ localId: 'x', providerUserInfo: [{ providerId: 'phone' }] })).toBe(false);
  });

  it.each([
    ['Google-only', { localId: 'u', email: 'a@gmail.com', providerUserInfo: [{ providerId: 'google.com' }] }, 'google.com'],
    ['phone-only', { localId: 'u', phoneNumber: '+15555550100', providerUserInfo: [{ providerId: 'phone' }] }, 'phone'],
  ])('a %s record (no password) is linked', async (_k, rec, provider) => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ users: [rec] }) }));
    const out = await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ firebase: { sign_in_provider: provider } })}` } });
    expect(out).toMatchObject({ uid: 'u', isAnonymous: false, signInProvider: provider });
    expect(accountIsAnonymous(rec)).toBe(false);
  });

  it('an anonymous account that only set an email (or phone) is still a guest', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ users: [{ localId: 'g1', email: 'a@b.c', emailVerified: true, providerUserInfo: [] }] }) }));
    const out = await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ firebase: { sign_in_provider: 'anonymous' } })}` } });
    expect(out).toMatchObject({ uid: 'g1', email: 'a@b.c', isAnonymous: true, signInProvider: 'anonymous' });
    expect(accountIsAnonymous({ localId: 'x', email: 'a@b.c' })).toBe(true);
    expect(accountIsAnonymous({ localId: 'x', phoneNumber: '+1555' })).toBe(true);
  });
});

// Security audit attack 15: a token issued before the account's validSince
// (moved by Sign out of all devices or a password change) stops working on
// our API at once, not when it expires.
describe('revoked tokens', () => {
  const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
  const lookup = (rec) => vi.fn(async () => ({ ok: true, json: async () => ({ users: [rec] }) }));
  const rec = { localId: 'u1', email: 'a@b.c', emailVerified: true, providerUserInfo: [{ providerId: 'password' }] };

  it('refuses a token issued before validSince', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = lookup({ ...rec, validSince: '1800000000' });
    expect(await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ iat: 1799999999 })}` } })).toBeNull();
  });

  it('accepts a token issued at or after validSince', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = lookup({ ...rec, validSince: '1800000000' });
    expect(await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ iat: 1800000000 })}` } })).toMatchObject({ uid: 'u1' });
    expect(await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ iat: 1800000500 })}` } })).toMatchObject({ uid: 'u1' });
  });

  it('a never-revoked account (no validSince) works as before', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'k');
    globalThis.fetch = lookup(rec);
    expect(await verifyIdToken({ headers: { authorization: `Bearer ${jwt({ iat: 1 })}` } })).toMatchObject({ uid: 'u1' });
  });

  it('with a validSince and no readable iat, the token is refused', () => {
    expect(tokenRevoked('not-a-jwt', { validSince: '1800000000' })).toBe(true);
    expect(tokenRevoked(jwt({}), { validSince: '1800000000' })).toBe(true);
    expect(tokenRevoked('not-a-jwt', {})).toBe(false);
    expect(tokenRevoked(jwt({ iat: 5 }), { validSince: 'garbage' })).toBe(false);
  });
});
