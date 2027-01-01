// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let native = true;
const store = {
  getProducts: vi.fn(),
  purchase: vi.fn(),
  restore: vi.fn(),
  currentEntitlements: vi.fn(),
  addListener: vi.fn(),
  showManageSubscriptions: vi.fn(),
};
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native }, registerPlugin: () => store }));
vi.mock('./firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn() }));

const p = await import('./purchases');
const { isProCached } = await import('./offlineCheckins');
const { PRODUCT_IDS } = p;

const DAY = 86_400_000;
const ent = (productId, extra = {}) => ({ productId, transactionId: 't1', revoked: false, jws: 'x', ...extra });

// The server (/api/store-verify) is offline unless a test says otherwise,
// so nothing here reaches the network.
const serverFetch = vi.fn();
beforeEach(() => {
  native = true;
  localStorage.clear();
  for (const f of Object.values(store)) f.mockReset();
  serverFetch.mockReset();
  serverFetch.mockRejectedValue(new Error('offline'));
  globalThis.fetch = serverFetch;
});
// The server's appAccountToken (src/lib/appAccountToken.js, shared with
// api/store-verify): pinned, so a changed namespace can't slip through.
const TOKEN_U1 = 'bbee973a-cfc0-5361-914c-96c1cab2f8f8';
describe('appAccountToken', () => {
  it("pins uid u1 to its UUID v5 in the server's namespace", async () => {
    const t = await import('./appAccountToken');
    expect(t.APP_ACCOUNT_TOKEN_NAMESPACE).toBe('b1bcaecd-2429-4234-9f55-422690046568');
    expect(t.deriveAppAccountToken('u1')).toBe(TOKEN_U1);
  });
});
afterEach(() => vi.useRealTimers());

describe('product ids', () => {
  it('three products, and Pro is only the two subscriptions', () => {
    expect(PRODUCT_IDS).toEqual({
      monthly: 'com.landmarkhunters.app.pro.monthly',
      annual: 'com.landmarkhunters.app.pro.annual',
      tripPass: 'com.landmarkhunters.app.trippass',
    });
    expect(p.PRO_PRODUCT_IDS).toEqual([PRODUCT_IDS.monthly, PRODUCT_IDS.annual]);
  });
});

describe('loadProducts (prices from the App Store)', () => {
  it('off native: ok false with a plain message, and never calls the store', async () => {
    native = false;
    expect(await p.loadProducts()).toEqual({ ok: false, products: {}, error: "Purchases aren't available here." });
    expect(store.getProducts).not.toHaveBeenCalled();
  });

  it('asks for all three products and keys them by id', async () => {
    store.getProducts.mockResolvedValue({
      products: [
        { id: PRODUCT_IDS.monthly, displayPrice: '$9.99', type: 'autoRenewable', trialEligible: true },
        { id: PRODUCT_IDS.tripPass, displayPrice: '$4.99', type: 'consumable', trialEligible: false },
        { id: 'com.other.thing', displayPrice: '$1', type: 'consumable', trialEligible: false },
      ],
    });
    const res = await p.loadProducts();
    expect(store.getProducts).toHaveBeenCalledWith({ productIds: Object.values(PRODUCT_IDS) });
    expect(res).toEqual({
      ok: true,
      products: {
        [PRODUCT_IDS.monthly]: { displayPrice: '$9.99', type: 'autoRenewable', trialEligible: true, price: null, currencyCode: null, period: null, trialPeriod: null },
        [PRODUCT_IDS.tripPass]: { displayPrice: '$4.99', type: 'consumable', trialEligible: false, price: null, currencyCode: null, period: null, trialPeriod: null },
      },
    });
  });

  it("passes on the store's price, currency, period and trial length; a product with no price is dropped", async () => {
    store.getProducts.mockResolvedValue({
      products: [
        {
          id: PRODUCT_IDS.annual,
          displayPrice: '€49,99',
          type: 'autoRenewable',
          trialEligible: true,
          price: 49.99,
          currencyCode: 'EUR',
          period: { unit: 'year', value: 1 },
          trialPeriod: { unit: 'week', value: 1 },
        },
        { id: PRODUCT_IDS.monthly, displayPrice: '', type: 'autoRenewable' },
      ],
    });
    const res = await p.loadProducts();
    expect(res.products[PRODUCT_IDS.annual]).toEqual({
      displayPrice: '€49,99',
      type: 'autoRenewable',
      trialEligible: true,
      price: 49.99,
      currencyCode: 'EUR',
      period: { unit: 'year', value: 1 },
      trialPeriod: { unit: 'week', value: 1 },
    });
    expect(res.products[PRODUCT_IDS.monthly]).toBeUndefined();
  });

  it('a rejecting plugin or an empty answer: ok false, no throw', async () => {
    store.getProducts.mockRejectedValueOnce(new Error('boom'));
    expect(await p.loadProducts()).toEqual({ ok: false, products: {}, error: "Mapr Pro isn't available right now. Try again later." });
    store.getProducts.mockResolvedValueOnce({ products: [] });
    expect(await p.loadProducts()).toMatchObject({ ok: false, error: "Mapr Pro isn't available right now. Try again later." });
  });

  it('a hung store gives up after the timeout', async () => {
    vi.useFakeTimers();
    store.getProducts.mockReturnValue(new Promise(() => {}));
    const pending = p.loadProducts();
    await vi.advanceTimersByTimeAsync(p.STORE_TIMEOUT_MS + 1);
    expect(await pending).toMatchObject({ ok: false });
  });
});

describe('purchase', () => {
  it('off native: error, no store call', async () => {
    native = false;
    expect(await p.purchase(PRODUCT_IDS.annual, { uid: 'u1' })).toEqual({ status: 'error', message: "Purchases aren't available here." });
    expect(store.purchase).not.toHaveBeenCalled();
  });

  it('cancelled records nothing', async () => {
    store.purchase.mockResolvedValue({ status: 'cancelled', productId: PRODUCT_IDS.tripPass });
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1' })).toEqual({ status: 'cancelled' });
    expect(p.hasTripPass('u1', 'trip1')).toBe(false);
    expect(store.currentEntitlements).not.toHaveBeenCalled();
  });

  it('pending records nothing', async () => {
    store.purchase.mockResolvedValue({ status: 'pending', productId: PRODUCT_IDS.monthly });
    expect(await p.purchase(PRODUCT_IDS.monthly, { uid: 'u1' })).toEqual({ status: 'pending' });
    expect(isProCached('u1')).toBe(false);
  });

  it('a pending trip pass (Ask to Buy) is kept as pending, not recorded', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0));
    const ends = new Date(2026, 11, 11, 18, 0).getTime();
    store.purchase.mockResolvedValue({ status: 'pending', productId: PRODUCT_IDS.tripPass });
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1', tripEndsAt: ends })).toEqual({ status: 'pending' });
    expect(p.hasTripPass('u1', 'trip1')).toBe(false);
    expect(isProCached('u1')).toBe(false);
    expect(JSON.parse(localStorage.getItem('lh.tripPassPending.u1'))).toEqual([{ id: 'trip1', until: ends, at: Date.now() }]);
    // Asked again for the same trip: one record.
    await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1', tripEndsAt: ends });
    expect(JSON.parse(localStorage.getItem('lh.tripPassPending.u1'))).toHaveLength(1);
    expect(localStorage.getItem('lh.tripPassPending.u2')).toBeNull();
  });

  it('a pending trip pass survives storage that throws', async () => {
    store.purchase.mockResolvedValue({ status: 'pending', productId: PRODUCT_IDS.tripPass });
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    try {
      expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1' })).toEqual({ status: 'pending' });
    } finally {
      spy.mockRestore();
    }
  });

  it('a purchased trip pass is recorded for that trip only, and is Pro until the trip ends', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0));
    const ends = new Date(2026, 11, 11, 18, 0).getTime();
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.tripPass, transactionId: '9', jws: 'x' });
    // The server can't be reached: the phone keeps it as a hint (pending)
    // and the signed purchase waits to be sent again.
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1', tripEndsAt: ends })).toEqual({ status: 'purchased', verified: false });
    expect(store.purchase).toHaveBeenCalledWith({ productId: PRODUCT_IDS.tripPass, appAccountToken: TOKEN_U1 });
    expect(p.hasTripPass('u1', 'trip1')).toBe(true);
    expect(p.hasTripPass('u1', 'trip2')).toBe(false);
    expect(p.hasTripPass('u2', 'trip1')).toBe(false);
    expect(JSON.parse(localStorage.getItem('lh.tripPass.u1'))).toEqual([{ id: 'trip1', until: ends, pending: true }]);
    expect(JSON.parse(localStorage.getItem('lh.storeVerifyPending.u1'))).toEqual([{ jws: 'x', tripId: 'trip1', tripEndsAt: ends }]);
    expect(isProCached('u1')).toBe(true);
    expect(isProCached('u2')).toBe(false);
    expect(isProCached('u1', ends + 1)).toBe(false);
  });

  it('a trip pass for a trip with no end (or one already over) lasts until the end of the day it was bought', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0));
    const endOfDay = new Date(2026, 11, 9, 23, 59, 59, 999).getTime();
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.tripPass });
    await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1' });
    await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip2', tripEndsAt: Date.now() - DAY });
    expect(JSON.parse(localStorage.getItem('lh.tripPass.u1'))).toEqual([
      { id: 'trip1', until: endOfDay, pending: true },
      { id: 'trip2', until: endOfDay, pending: true },
    ]);
    expect(isProCached('u1')).toBe(true);
    expect(isProCached('u1', endOfDay + 1)).toBe(false);
  });

  it('a trip pass with no trip (or no account) is refused before the App Store is asked', async () => {
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: null })).toEqual({ status: 'error', message: 'Start a trip first to use a Trip Pass.' });
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1' })).toEqual({ status: 'error', message: 'Start a trip first to use a Trip Pass.' });
    expect(await p.purchase(PRODUCT_IDS.tripPass, { tripId: 'trip1' })).toMatchObject({ status: 'error' });
    expect(store.purchase).not.toHaveBeenCalled();
    expect(localStorage.getItem('lh.tripPass.u1')).toBeNull();
  });

  it('unverified: error, no Pro', async () => {
    store.purchase.mockResolvedValue({ status: 'unverified', productId: PRODUCT_IDS.annual });
    store.currentEntitlements.mockResolvedValue({ entitlements: [ent(PRODUCT_IDS.annual)] });
    expect(await p.purchase(PRODUCT_IDS.annual, { uid: 'u1' })).toEqual({ status: 'error', message: "We couldn't verify that purchase. Try Restore purchases." });
    expect(isProCached('u1')).toBe(false);
    expect(store.currentEntitlements).not.toHaveBeenCalled();
  });

  it('a rejecting purchase: error, no throw, nothing recorded', async () => {
    store.purchase.mockRejectedValue(new Error('network'));
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1' })).toMatchObject({ status: 'error' });
    expect(p.hasTripPass('u1', 'trip1')).toBe(false);
  });

  it('a purchased Pro product refreshes the store entitlements and unlocks Pro', async () => {
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.monthly });
    store.currentEntitlements.mockResolvedValue({ entitlements: [ent(PRODUCT_IDS.monthly)] });
    expect(await p.purchase(PRODUCT_IDS.monthly, { uid: 'u1' })).toEqual({ status: 'purchased', verified: false });
    expect(isProCached('u1')).toBe(true);
  });

  it('a purchased Pro product unlocks Pro even when the entitlement list fails or hangs', async () => {
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.annual });
    store.currentEntitlements.mockRejectedValueOnce(new Error('x'));
    expect(await p.purchase(PRODUCT_IDS.annual, { uid: 'u1' })).toEqual({ status: 'purchased', verified: false });
    expect(localStorage.getItem('lh.storePro.u1')).toBe('true');

    vi.useFakeTimers();
    store.currentEntitlements.mockReturnValue(new Promise(() => {}));
    const pending = p.purchase(PRODUCT_IDS.monthly, { uid: 'u2' });
    await vi.advanceTimersByTimeAsync(p.STORE_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ status: 'purchased', verified: false });
    expect(isProCached('u2')).toBe(true);
  });

  it('a purchased Pro product stays Pro when the entitlement list lags and reports no Pro', async () => {
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.monthly });
    store.currentEntitlements.mockResolvedValue({ entitlements: [] });
    expect(await p.purchase(PRODUCT_IDS.monthly, { uid: 'u1' })).toEqual({ status: 'purchased', verified: false });
    expect(store.currentEntitlements).toHaveBeenCalled();
    expect(localStorage.getItem('lh.storePro.u1')).toBe('true');
    expect(isProCached('u1')).toBe(true);
  });
});

describe('settlePendingTripPass', () => {
  it('records each pending pass (Pro until its trip ends), clears the pending list, and drops ones older than 7 days', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0));
    const now = Date.now();
    const ends = new Date(2026, 11, 11, 18, 0).getTime();
    const endOfDay = new Date(2026, 11, 9, 23, 59, 59, 999).getTime();
    localStorage.setItem(
      'lh.tripPassPending.u1',
      JSON.stringify([
        { id: 'trip1', until: ends, at: now - DAY },
        { id: 'trip2', until: null, at: now - 2 * DAY },
        { id: 'old', until: ends, at: now - 8 * DAY },
      ]),
    );
    expect(p.settlePendingTripPass('u1')).toBe(2);
    // Hints until the server has them (pending).
    expect(JSON.parse(localStorage.getItem('lh.tripPass.u1'))).toEqual([
      { id: 'trip1', until: ends, pending: true },
      { id: 'trip2', until: endOfDay, pending: true },
    ]);
    expect(p.hasTripPass('u1', 'old')).toBe(false);
    expect(localStorage.getItem('lh.tripPassPending.u1')).toBeNull();
    expect(isProCached('u1')).toBe(true);
    // Nothing left: nothing more is recorded.
    expect(p.settlePendingTripPass('u1')).toBe(0);
  });

  it('only the account that asked; nothing without an account or with bad storage', () => {
    localStorage.setItem('lh.tripPassPending.u1', JSON.stringify([{ id: 'trip1', until: null, at: Date.now() }]));
    expect(p.settlePendingTripPass('u2')).toBe(0);
    expect(p.settlePendingTripPass(null)).toBe(0);
    expect(p.hasTripPass('u1', 'trip1')).toBe(false);
    localStorage.setItem('lh.tripPassPending.u3', '{not json');
    expect(p.settlePendingTripPass('u3')).toBe(0);
  });

  it('pending then approved: the pass shows up after settling', async () => {
    store.purchase.mockResolvedValue({ status: 'pending', productId: PRODUCT_IDS.tripPass });
    await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1' });
    expect(p.hasTripPass('u1', 'trip1')).toBe(false);
    p.settlePendingTripPass('u1');
    expect(p.hasTripPass('u1', 'trip1')).toBe(true);
  });
});

describe('tripPassFor', () => {
  it('a stable id from the city and the first stop, and the end of the last stop', () => {
    const trip = {
      cityId: 'miami',
      regionId: 'miami',
      stops: [{ id: 'a' }, { id: 'b' }],
      schedule: [
        { id: 'a', start: '2026-12-10T14:00:00.000Z', minutes: 45 },
        { id: 'b', start: '2026-12-10T15:00:00.000Z', minutes: 60 },
      ],
    };
    const first = Date.parse('2026-12-10T14:00:00.000Z');
    expect(p.tripPassFor(trip)).toEqual({ tripId: `trip:miami:${first}`, tripEndsAt: Date.parse('2026-12-10T16:00:00.000Z') });
    expect(p.tripPassFor({ ...trip })).toEqual(p.tripPassFor(trip));
    expect(p.tripPassFor({ cityId: 'miami', stops: [{ id: 'a' }, { id: 'b' }] })).toEqual({ tripId: 'trip:miami:a,b', tripEndsAt: null });
    expect(p.tripPassFor(null)).toBeNull();
    expect(p.tripPassFor({ stops: [] })).toBeNull();
  });
});

describe('refreshStoreEntitlementsResult', () => {
  it('ok with the answer when the store answers, not ok when it fails (cache left alone)', async () => {
    store.currentEntitlements.mockResolvedValueOnce({ entitlements: [ent(PRODUCT_IDS.annual)] });
    expect(await p.refreshStoreEntitlementsResult('u1')).toEqual({ ok: true, pro: true });
    store.currentEntitlements.mockRejectedValueOnce(new Error('x'));
    expect(await p.refreshStoreEntitlementsResult('u1')).toEqual({ ok: false, pro: false });
    expect(localStorage.getItem('lh.storePro.u1')).toBe('true');
    store.currentEntitlements.mockResolvedValueOnce({ entitlements: [] });
    expect(await p.refreshStoreEntitlementsResult('u1')).toEqual({ ok: true, pro: false });
    expect(localStorage.getItem('lh.storePro.u1')).toBeNull();
    native = false;
    expect(await p.refreshStoreEntitlementsResult('u1')).toEqual({ ok: false, pro: false });
  });
});

describe('refreshStoreEntitlements', () => {
  it('true sets the Pro cache', async () => {
    store.currentEntitlements.mockResolvedValue({ entitlements: [ent(PRODUCT_IDS.monthly, { expirationDate: Date.now() + 5 * DAY })] });
    expect(await p.refreshStoreEntitlements('u1')).toBe(true);
    expect(localStorage.getItem('lh.storePro.u1')).toBe('true');
    expect(isProCached('u1')).toBe(true);
  });

  it('false clears only the store-set flag, never a server-granted Pro', async () => {
    store.currentEntitlements.mockResolvedValue({ entitlements: [ent(PRODUCT_IDS.annual)] });
    await p.refreshStoreEntitlements('u1');
    store.currentEntitlements.mockResolvedValue({ entitlements: [] });
    expect(await p.refreshStoreEntitlements('u1')).toBe(false);
    expect(localStorage.getItem('lh.storePro.u1')).toBeNull();
    expect(isProCached('u1')).toBe(false);

    localStorage.setItem('lh.pro.u2', 'true');
    expect(await p.refreshStoreEntitlements('u2')).toBe(false);
    expect(localStorage.getItem('lh.pro.u2')).toBe('true');
    expect(isProCached('u2')).toBe(true);
  });

  it('an expired subscription, a revoked one or a trip pass is not Pro', async () => {
    store.currentEntitlements.mockResolvedValue({
      entitlements: [
        ent(PRODUCT_IDS.monthly, { expirationDate: Date.now() - DAY }),
        ent(PRODUCT_IDS.annual, { revoked: true }),
        ent(PRODUCT_IDS.tripPass),
      ],
    });
    expect(await p.refreshStoreEntitlements('u1')).toBe(false);
    expect(isProCached('u1')).toBe(false);
  });

  it('a failing store or off native: false, cache left alone, no throw', async () => {
    localStorage.setItem('lh.storePro.u1', 'true');
    store.currentEntitlements.mockRejectedValue(new Error('x'));
    expect(await p.refreshStoreEntitlements('u1')).toBe(false);
    expect(isProCached('u1')).toBe(true);
    native = false;
    expect(await p.refreshStoreEntitlements('u1')).toBe(false);
    expect(await p.refreshStoreEntitlements(null)).toBe(false);
  });
});

describe('restorePurchases', () => {
  it('restored when an active Pro comes back, none otherwise, error on failure', async () => {
    store.restore.mockResolvedValueOnce({ entitlements: [ent(PRODUCT_IDS.annual, { expirationDate: new Date(Date.now() + DAY).toISOString() })] });
    expect(await p.restorePurchases('u1')).toEqual({ status: 'restored' });
    expect(isProCached('u1')).toBe(true);
    store.restore.mockResolvedValueOnce({ entitlements: [] });
    expect(await p.restorePurchases('u1')).toEqual({ status: 'none' });
    expect(isProCached('u1')).toBe(false);
    store.restore.mockRejectedValueOnce(new Error('x'));
    expect(await p.restorePurchases('u1')).toMatchObject({ status: 'error' });
    native = false;
    expect(await p.restorePurchases('u1')).toEqual({ status: 'error', message: "Purchases aren't available here." });
  });
});

// The server decides paid access (2026-12-31): the signed transaction goes
// to /api/store-verify and its entitlement is what the phone keeps.
const serverAnswers = (entitlement) =>
  serverFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ entitlement }) });
const ACTIVE = { pro: true, productId: PRODUCT_IDS.annual, expiresAt: Date.now() + 300 * DAY, inTrial: false, trialEndsAt: null, state: 'active', tripPasses: [] };

describe('purchase: the server verifies', () => {
  it('sends the appAccountToken, posts the signed transaction, and keeps the server entitlement', async () => {
    serverAnswers(ACTIVE);
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.annual, transactionId: '9', jws: 'signed.annual' });
    const r = await p.purchase(PRODUCT_IDS.annual, { uid: 'u1' });
    expect(store.purchase).toHaveBeenCalledWith({ productId: PRODUCT_IDS.annual, appAccountToken: TOKEN_U1 });
    expect(serverFetch).toHaveBeenCalledTimes(1);
    const [url, init] = serverFetch.mock.calls[0];
    expect(url).toMatch(/\/api\/store-verify$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ jws: 'signed.annual' });
    expect(r).toMatchObject({ status: 'purchased', verified: true, entitlement: { pro: true, state: 'active' } });
    expect(JSON.parse(localStorage.getItem('lh.entitlement.u1'))).toMatchObject({ pro: true, state: 'active' });
    expect(isProCached('u1')).toBe(true);
    // The server answered, so the phone's own flag isn't needed.
    expect(localStorage.getItem('lh.storePro.u1')).toBeNull();
    expect(localStorage.getItem('lh.storeVerifyPending.u1')).toBeNull();
  });

  it("a Trip Pass sends its trip, and the server's passes are the phone's", async () => {
    const until = Date.now() + 2 * DAY;
    serverAnswers({ pro: false, state: 'none', tripPasses: [{ transactionId: '5', tripId: 'trip1', purchasedAt: Date.now(), expiresAt: until }] });
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.tripPass, jws: 'signed.pass' });
    expect(await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1', tripEndsAt: until })).toMatchObject({ status: 'purchased', verified: true });
    // The trip's last stop end goes along with the trip.
    expect(JSON.parse(serverFetch.mock.calls[0][1].body)).toEqual({ jws: 'signed.pass', tripId: 'trip1', tripEndsAt: until });
    expect(JSON.parse(localStorage.getItem('lh.tripPass.u1'))).toEqual([{ id: 'trip1', until }]);
    expect(p.hasTripPass('u1', 'trip1')).toBe(true);
  });

  it('every purchase needs the account', async () => {
    expect(await p.purchase(PRODUCT_IDS.monthly, {})).toMatchObject({ status: 'error' });
    expect(store.purchase).not.toHaveBeenCalled();
  });

  it('a purchase the server missed is sent again later, then the server answer replaces the hint', async () => {
    store.purchase.mockResolvedValue({ status: 'purchased', productId: PRODUCT_IDS.tripPass, jws: 'signed.pass' });
    await p.purchase(PRODUCT_IDS.tripPass, { uid: 'u1', tripId: 'trip1', tripEndsAt: 1800000000000 });
    expect(JSON.parse(localStorage.getItem('lh.storeVerifyPending.u1'))).toEqual([{ jws: 'signed.pass', tripId: 'trip1', tripEndsAt: 1800000000000 }]);
    const until = Date.now() + DAY;
    serverAnswers({ pro: false, state: 'none', tripPasses: [{ transactionId: '5', tripId: 'trip1', expiresAt: until }] });
    expect(await p.retryPendingVerifications('u1')).toMatchObject({ tripPasses: [{ tripId: 'trip1', expiresAt: until }] });
    expect(JSON.parse(serverFetch.mock.calls.at(-1)[1].body)).toEqual({ jws: 'signed.pass', tripId: 'trip1', tripEndsAt: 1800000000000 });
    expect(localStorage.getItem('lh.storeVerifyPending.u1')).toBeNull();
    expect(JSON.parse(localStorage.getItem('lh.tripPass.u1'))).toEqual([{ id: 'trip1', until }]);
  });
});

describe('expired: the server wins over the phone', () => {
  it("a subscription the server says expired isn't Pro, even with the App Store flag cached", async () => {
    localStorage.setItem('lh.storePro.u1', 'true');
    expect(isProCached('u1')).toBe(true);
    const { setServerEntitlementCached } = await import('./offlineCheckins');
    setServerEntitlementCached('u1', { pro: false, state: 'expired', productId: PRODUCT_IDS.annual, expiresAt: Date.now() - DAY, tripPasses: [] });
    expect(isProCached('u1')).toBe(false);
    expect(localStorage.getItem('lh.storePro.u1')).toBeNull();
    // The App Store refresh sets its flag again: still not Pro.
    localStorage.setItem('lh.storePro.u1', 'true');
    expect(isProCached('u1')).toBe(false);
  });

  it('refunded is the same', async () => {
    const { setServerEntitlementCached } = await import('./offlineCheckins');
    localStorage.setItem('lh.storePro.u1', 'true');
    setServerEntitlementCached('u1', { pro: false, state: 'refunded' });
    localStorage.setItem('lh.storePro.u1', 'true');
    expect(isProCached('u1')).toBe(false);
  });
});

describe('restorePurchases: the server decides', () => {
  it("posts every signed entitlement and answers from the server's entitlement", async () => {
    serverAnswers(ACTIVE);
    store.restore.mockResolvedValueOnce({ entitlements: [ent(PRODUCT_IDS.annual, { jws: 'a' }), ent(PRODUCT_IDS.monthly, { jws: 'b' })] });
    expect(await p.restorePurchases('u1')).toMatchObject({ status: 'restored', entitlement: { pro: true } });
    expect(JSON.parse(serverFetch.mock.calls[0][1].body)).toEqual({ jws: ['a', 'b'] });
  });

  it('restore on a reinstall: empty phone, Apple lists nothing (a Trip Pass is a one-off), the server has the pass', async () => {
    const until = Date.now() + DAY;
    const readServer = vi.fn(async () => ({
      ok: true,
      entitlement: (await import('./offlineCheckins')).setServerEntitlementCached('u1', {
        pro: false,
        state: 'none',
        tripPasses: [{ transactionId: '7', tripId: 'trip9', purchasedAt: Date.now() - DAY, expiresAt: until }],
      }),
    }));
    store.restore.mockResolvedValueOnce({ entitlements: [] });
    expect(localStorage.length).toBe(0);
    expect(await p.restorePurchases('u1', { readServer })).toMatchObject({ status: 'restored' });
    expect(readServer).toHaveBeenCalledWith('u1');
    expect(serverFetch).not.toHaveBeenCalled();
    expect(p.hasTripPass('u1', 'trip9')).toBe(true);
    expect(isProCached('u1')).toBe(true);
  });

  it('moved to another account or revoked: its own plain line, and no Pro', async () => {
    for (const [state, text] of [
      ['moved', 'This Mapr Pro purchase is on a different Landmark Hunters account now, so Pro is off here.'],
      ['revoked', 'Apple took back access to this Mapr Pro purchase, so Pro is off.'],
    ]) {
      serverAnswers({ pro: false, state, tripPasses: [] });
      localStorage.setItem('lh.storePro.u1', 'true');
      store.restore.mockResolvedValueOnce({ entitlements: [ent(PRODUCT_IDS.monthly, { jws: 'j' })] });
      expect(await p.restorePurchases('u1')).toMatchObject({ status: 'expired', message: text });
      expect(isProCached('u1')).toBe(false);
    }
  });

  it("the server says it expired: 'expired' with a plain line, and no Pro", async () => {
    serverAnswers({ pro: false, state: 'expired', productId: PRODUCT_IDS.monthly, tripPasses: [] });
    store.restore.mockResolvedValueOnce({ entitlements: [ent(PRODUCT_IDS.monthly, { jws: 'old', expirationDate: new Date(Date.now() + DAY).toISOString() })] });
    expect(await p.restorePurchases('u1')).toMatchObject({ status: 'expired', message: 'Your Mapr Pro subscription has ended. You can subscribe again any time.' });
    expect(isProCached('u1')).toBe(false);
  });
});

describe('verifyTransactionUpdate', () => {
  it("sends an update's signed transaction (with the pending trip for a Trip Pass) and applies the answer", async () => {
    serverAnswers(ACTIVE);
    expect(await p.verifyTransactionUpdate('u1', { productId: PRODUCT_IDS.annual, jws: 'renewal' })).toBe(true);
    expect(JSON.parse(serverFetch.mock.calls[0][1].body)).toEqual({ jws: 'renewal' });
    expect(isProCached('u1')).toBe(true);
    serverAnswers({ pro: false, state: 'none', tripPasses: [] });
    await p.verifyTransactionUpdate('u1', { productId: PRODUCT_IDS.tripPass, jws: 'approved' }, { tripId: 'trip3' });
    expect(JSON.parse(serverFetch.mock.calls[1][1].body)).toEqual({ jws: 'approved', tripId: 'trip3' });
    await p.verifyTransactionUpdate('u1', { productId: PRODUCT_IDS.tripPass, jws: 'approved2' }, { tripId: 'trip3', tripEndsAt: 1800000000000 });
    expect(JSON.parse(serverFetch.mock.calls[2][1].body)).toEqual({ jws: 'approved2', tripId: 'trip3', tripEndsAt: 1800000000000 });
  });

  it('no signed transaction or no account: nothing sent', async () => {
    expect(await p.verifyTransactionUpdate('u1', { productId: PRODUCT_IDS.annual })).toBe(false);
    expect(await p.verifyTransactionUpdate(null, { jws: 'x' })).toBe(false);
    expect(serverFetch).not.toHaveBeenCalled();
  });
});

describe('manageSubscriptions', () => {
  it("Apple's sheet in the app; Apple's page when the sheet fails or off the app", async () => {
    const openUrl = vi.fn();
    store.showManageSubscriptions.mockResolvedValueOnce(undefined);
    expect(await p.manageSubscriptions({ openUrl })).toBe('native');
    expect(openUrl).not.toHaveBeenCalled();
    store.showManageSubscriptions.mockRejectedValueOnce(new Error('not implemented'));
    expect(await p.manageSubscriptions({ openUrl })).toBe('web');
    expect(openUrl).toHaveBeenLastCalledWith('https://apps.apple.com/account/subscriptions');
    native = false;
    expect(await p.manageSubscriptions({ openUrl })).toBe('web');
    expect(openUrl).toHaveBeenCalledTimes(2);
  });
});

describe('onTransactionUpdated', () => {
  it('listens on native and unsubscribes', async () => {
    const remove = vi.fn();
    let handler;
    store.addListener.mockImplementation(async (name, fn) => {
      handler = fn;
      return { remove };
    });
    const cb = vi.fn();
    const off = p.onTransactionUpdated(cb);
    await Promise.resolve();
    await Promise.resolve();
    expect(store.addListener).toHaveBeenCalledWith('transactionUpdated', expect.any(Function));
    handler({ productId: PRODUCT_IDS.monthly, transactionId: '1' });
    expect(cb).toHaveBeenCalledWith({ productId: PRODUCT_IDS.monthly, transactionId: '1' });
    off();
    expect(remove).toHaveBeenCalledOnce();
  });

  it('is a no-op off native', () => {
    native = false;
    const off = p.onTransactionUpdated(vi.fn());
    expect(store.addListener).not.toHaveBeenCalled();
    expect(() => off()).not.toThrow();
  });
});
