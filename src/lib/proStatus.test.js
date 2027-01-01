import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = { serverCached: false, tripPass: false, storeCached: false, ent: null, entError: false, store: { ok: false, pro: false } };
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  getDoc: async () => {
    if (state.entError) throw new Error('offline');
    return { exists: () => state.ent != null, data: () => state.ent };
  },
}));
vi.mock('./offlineCheckins', () => ({
  isServerProCached: () => state.serverCached,
  hasActiveTripPass: () => state.tripPass,
  isStoreProCached: () => state.storeCached,
}));
const refreshStoreEntitlementsResult = vi.fn(async () => state.store);
vi.mock('./purchases', () => ({ refreshStoreEntitlementsResult: (uid) => refreshStoreEntitlementsResult(uid) }));

const { userHasPro } = await import('./proStatus');

describe('userHasPro', () => {
  beforeEach(() => {
    Object.assign(state, { serverCached: false, tripPass: false, storeCached: false, ent: null, entError: false, store: { ok: false, pro: false } });
    refreshStoreEntitlementsResult.mockClear();
  });

  it("true from the phone's cache of the server's Pro, or a live Trip Pass, without asking anyone", async () => {
    state.serverCached = true;
    expect(await userHasPro('u1')).toBe(true);
    state.serverCached = false;
    state.tripPass = true;
    expect(await userHasPro('u1')).toBe(true);
    expect(refreshStoreEntitlementsResult).not.toHaveBeenCalled();
  });

  it("true from the server's entitlements doc", async () => {
    state.ent = { pro: true };
    expect(await userHasPro('u1')).toBe(true);
    expect(refreshStoreEntitlementsResult).not.toHaveBeenCalled();
  });

  it('true from the App Store when the server says no or fails', async () => {
    state.ent = { pro: false };
    state.store = { ok: true, pro: true };
    expect(await userHasPro('u1')).toBe(true);
    state.entError = true;
    expect(await userHasPro('u1')).toBe(true);
  });

  it('the server says expired or refunded: false, and the App Store is never asked', async () => {
    state.storeCached = true;
    state.store = { ok: true, pro: true };
    for (const st of ['expired', 'refunded']) {
      state.ent = { pro: false, state: st };
      expect(await userHasPro('u1')).toBe(false);
    }
    expect(refreshStoreEntitlementsResult).not.toHaveBeenCalled();
  });

  it("a cached store flag doesn't count once the store answers no", async () => {
    state.storeCached = true;
    state.store = { ok: true, pro: false };
    expect(await userHasPro('u1')).toBe(false);
    expect(refreshStoreEntitlementsResult).toHaveBeenCalledWith('u1');
  });

  it("the cached store flag stands in only when the store can't answer", async () => {
    state.storeCached = true;
    state.store = { ok: false, pro: false };
    expect(await userHasPro('u1')).toBe(true);
    refreshStoreEntitlementsResult.mockRejectedValueOnce(new Error('x'));
    expect(await userHasPro('u1')).toBe(true);
  });

  it('false when nothing says Pro, when the store throws, or with no uid', async () => {
    expect(await userHasPro('u1')).toBe(false);
    refreshStoreEntitlementsResult.mockRejectedValueOnce(new Error('x'));
    expect(await userHasPro('u1')).toBe(false);
    expect(await userHasPro(null)).toBe(false);
  });
});
