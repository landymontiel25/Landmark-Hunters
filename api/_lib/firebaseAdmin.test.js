import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase-admin/app', () => ({
  getApps: () => [],
  cert: (j) => j,
  initializeApp: () => ({ options: { projectId: 'p1', credential: { getAccessToken: async () => ({ access_token: 'tok' }) } } }),
}));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}) }));

describe('adminAuth', () => {
  beforeEach(() => {
    process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'p1' });
  });

  it('reads account creation times over REST, never loading firebase-admin/auth', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ users: [{ localId: 'u1', createdAt: '1700000000000' }, { localId: 'u2', providerUserInfo: [{ providerId: 'password' }] }] }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { adminAuth } = await import('./firebaseAdmin.js');
    const out = await (await adminAuth()).getUsers([{ uid: 'u1' }]);
    // A record with no sign-in linked is a guest (referral counts leave it out).
    expect(out.users[0]).toEqual({ uid: 'u1', metadata: { creationTime: new Date(1700000000000).toISOString() }, phoneNumber: null, isAnonymous: true, realAccount: false, customClaims: {} });
    expect(out.users[1].isAnonymous).toBe(false);
    // Linked by password, email not verified: not a real account (itinerary points).
    expect(out.users[1].realAccount).toBe(false);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/projects/p1/accounts:lookup');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ localId: ['u1'] });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('deletes one sign-in over REST; an account already gone counts as deleted; anything else throws', async () => {
    const { adminAuth } = await import('./firebaseAdmin.js');
    const ok = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', ok);
    expect(await (await adminAuth()).deleteUser('g1')).toBe(true);
    const [url, init] = ok.mock.calls[0];
    expect(url).toContain('/projects/p1/accounts:delete');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ localId: 'g1' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'USER_NOT_FOUND' } }) })));
    expect(await (await adminAuth()).deleteUser('g1')).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    await expect((await adminAuth()).deleteUser('g1')).rejects.toThrow('Auth delete failed (500).');
  });

  it('signs an account out everywhere over REST: validSince moves to now, in seconds; a failure throws', async () => {
    const { adminAuth } = await import('./firebaseAdmin.js');
    const ok = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', ok);
    expect(await (await adminAuth()).revokeRefreshTokens('u1', 1_800_000_000_999)).toBe(1_800_000_000);
    const [url, init] = ok.mock.calls[0];
    expect(url).toContain('/projects/p1/accounts:update');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ localId: 'u1', validSince: '1800000000' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({}) })));
    await expect((await adminAuth()).revokeRefreshTokens('u1')).rejects.toThrow('Auth revoke failed (400).');
  });

  it('reads and sets custom claims over REST (the Test tab claim, owner, 2026-12-25)', async () => {
    const { adminAuth } = await import('./firebaseAdmin.js');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ users: [{ localId: 'u1', customAttributes: '{"testTab":true,"x":1}' }, { localId: 'u2', customAttributes: 'not json' }] }) })));
    const { users } = await (await adminAuth()).getUsers([{ uid: 'u1' }, { uid: 'u2' }]);
    expect(users.map((u) => u.customClaims)).toEqual([{ testTab: true, x: 1 }, {}]);
    const ok = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', ok);
    expect(await (await adminAuth()).setCustomUserClaims('u1', { x: 1 })).toBe(true);
    const [url, init] = ok.mock.calls[0];
    expect(url).toContain('/projects/p1/accounts:update');
    expect(JSON.parse(init.body)).toEqual({ localId: 'u1', customAttributes: '{"x":1}' });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({}) })));
    await expect((await adminAuth()).setCustomUserClaims('u1', {})).rejects.toThrow('Auth claims update failed (400).');
  });
});
