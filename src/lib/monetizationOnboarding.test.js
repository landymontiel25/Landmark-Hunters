import { describe, it, expect, vi, beforeEach } from 'vitest';

const writes = [];
const state = { data: null, readError: false, writeError: false, pro: false, native: true };
const ANNUAL = 'com.landmarkhunters.app.pro.annual';
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  serverTimestamp: () => 'SERVER_TIME',
  getDoc: async (path) => {
    if (state.readError) throw new Error('offline');
    return { path, exists: () => state.data != null, data: () => state.data };
  },
  setDoc: async (path, data, opts) => {
    if (state.writeError) throw new Error('offline');
    writes.push({ path, data, opts });
  },
}));
const userHasPro = vi.fn(async () => state.pro);
vi.mock('./proStatus', () => ({ userHasPro: (uid) => userHasPro(uid) }));
const loadProducts = vi.fn(async () => ({ ok: true, products: { [ANNUAL]: { trialEligible: true, trialPeriod: { unit: 'week', value: 1 } } } }));
vi.mock('./purchases', () => ({
  PRODUCT_IDS: { annual: 'com.landmarkhunters.app.pro.annual' },
  storeAvailable: () => state.native,
  loadProducts: () => loadProducts(),
}));

const m = await import('./monetizationOnboarding');

describe('Mapr Pro onboarding, shown once', () => {
  beforeEach(() => {
    writes.length = 0;
    Object.assign(state, { data: null, readError: false, writeError: false, pro: false, native: true });
    userHasPro.mockClear();
    loadProducts.mockClear();
  });

  it('reads seen from the private doc; a failed read counts as not seen', async () => {
    expect(await m.hasSeenMonetizationOnboarding('u1')).toBe(false);
    state.data = { monetizationOnboardingSeen: true };
    expect(await m.hasSeenMonetizationOnboarding('u1')).toBe(true);
    state.readError = true;
    expect(await m.hasSeenMonetizationOnboarding('u1')).toBe(false);
    expect(await m.hasSeenMonetizationOnboarding(null)).toBe(false);
  });

  it('marks it seen on the private doc, merged, with a server timestamp; never throws', async () => {
    await m.markMonetizationOnboardingSeen('u1');
    expect(writes).toEqual([{ path: 'users/u1/private/main', data: { monetizationOnboardingSeen: true, updatedAt: 'SERVER_TIME' }, opts: { merge: true } }]);
    state.writeError = true;
    await expect(m.markMonetizationOnboardingSeen('u1')).resolves.toBeUndefined();
    await m.markMonetizationOnboardingSeen(null);
    expect(writes).toHaveLength(1);
  });

  it('shows for a signed-in, non-Pro account that has not seen it', async () => {
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(true);
  });

  it('does not show when seen, when Pro, with no uid, or when anything fails', async () => {
    expect(await m.shouldShowMonetizationOnboarding(null)).toBe(false);
    expect(await m.shouldShowMonetizationOnboarding('')).toBe(false);
    state.pro = true;
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(false);
    state.pro = false;
    state.data = { monetizationOnboardingSeen: true };
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(false);
    expect(userHasPro).toHaveBeenCalledTimes(1);
    state.data = null;
    state.readError = true;
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(false);
    state.readError = false;
    userHasPro.mockRejectedValueOnce(new Error('x'));
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(false);
  });

  it('never shows where nothing can be bought (not the iPhone app)', async () => {
    state.native = false;
    expect(await m.shouldShowMonetizationOnboarding('u1')).toBe(false);
    expect(await m.monetizationOnboardingOffer('u1')).toEqual({ show: false, withTrial: false, products: null });
    expect(userHasPro).not.toHaveBeenCalled();
    expect(loadProducts).not.toHaveBeenCalled();
  });

  it('the offer: products loaded once; the trial screens only while the annual trial applies', async () => {
    const eligible = await m.monetizationOnboardingOffer('u1');
    expect(eligible).toEqual({ show: true, withTrial: true, products: { ok: true, products: { [ANNUAL]: { trialEligible: true, trialPeriod: { unit: 'week', value: 1 } } } } });
    expect(loadProducts).toHaveBeenCalledTimes(1);

    const used = { ok: true, products: { [ANNUAL]: { trialEligible: false } } };
    loadProducts.mockResolvedValueOnce(used);
    expect(await m.monetizationOnboardingOffer('u1')).toEqual({ show: true, withTrial: false, products: used });
  });

  it("products that don't load: only the plans (which say subscriptions aren't available), no trial screens", async () => {
    const failed = { ok: false, products: {}, error: 'x' };
    loadProducts.mockResolvedValueOnce(failed);
    // Not handed on: the paywall loads again.
    expect(await m.monetizationOnboardingOffer('u1')).toEqual({ show: true, withTrial: false, products: null });
    loadProducts.mockRejectedValueOnce(new Error('x'));
    expect(await m.monetizationOnboardingOffer('u1')).toEqual({ show: true, withTrial: false, products: null });
  });

  it('the trial screens only when the store confirms the trial (true), never on an unknown answer', async () => {
    loadProducts.mockResolvedValueOnce({ ok: true, products: { [ANNUAL]: {} } });
    expect(await m.monetizationOnboardingOffer('u1')).toMatchObject({ show: true, withTrial: false });
    loadProducts.mockResolvedValueOnce({ ok: true, products: {} });
    expect(await m.monetizationOnboardingOffer('u1')).toMatchObject({ show: true, withTrial: false });
    // Eligible but no trial length from the store: no trial screens.
    loadProducts.mockResolvedValueOnce({ ok: true, products: { [ANNUAL]: { trialEligible: true, trialPeriod: null } } });
    expect(await m.monetizationOnboardingOffer('u1')).toMatchObject({ show: true, withTrial: false });
  });

  it('the paywall switched off (PAYWALL_ON false): never shown, nothing asked', async () => {
    expect(await m.shouldShowMonetizationOnboarding('u1', { paywallOn: false })).toBe(false);
    expect(await m.monetizationOnboardingOffer('u1', { paywallOn: false })).toEqual({ show: false, withTrial: false, products: null });
    expect(userHasPro).not.toHaveBeenCalled();
    expect(loadProducts).not.toHaveBeenCalled();
  });

  it('no offer (and no product load) when it should not show', async () => {
    state.pro = true;
    expect(await m.monetizationOnboardingOffer('u1')).toMatchObject({ show: false });
    expect(loadProducts).not.toHaveBeenCalled();
  });
});
