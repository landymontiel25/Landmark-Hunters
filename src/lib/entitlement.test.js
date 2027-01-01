// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ db: {}, storage: null, auth: null, appCheckInstance: null }));
vi.mock('firebase/firestore', async (orig) => ({ ...(await orig()), doc: (_db, ...path) => path.join('/') }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn() }));

const { normalizeEntitlement, proStatus, toMs } = await import('./entitlement');
const oc = await import('./offlineCheckins');

const DAY = 86_400_000;
const NOW = Date.UTC(2027, 0, 10, 12);

beforeEach(() => localStorage.clear());

describe('normalizeEntitlement', () => {
  it("keeps the server's shape and reads its times", () => {
    const e = normalizeEntitlement({
      pro: true,
      productId: 'p',
      expiresAt: '2027-02-01T00:00:00Z',
      inTrial: true,
      trialEndsAt: { seconds: 1800000000 },
      state: 'trial',
      tripPasses: [{ transactionId: 5, tripId: 't', purchasedAt: 1, expiresAt: { toMillis: () => 99 } }, { tripId: '' }, null],
    });
    expect(e).toEqual({
      pro: true,
      productId: 'p',
      expiresAt: Date.parse('2027-02-01T00:00:00Z'),
      inTrial: true,
      trialEndsAt: 1800000000000,
      state: 'trial',
      tripPasses: [{ transactionId: '5', tripId: 't', purchasedAt: 1, expiresAt: 99 }],
    });
  });

  it('fills in a state from an older doc that only has pro', () => {
    expect(normalizeEntitlement({ pro: true }).state).toBe('active');
    expect(normalizeEntitlement({}).state).toBe('none');
    expect(normalizeEntitlement(null)).toBeNull();
    expect(toMs('nope')).toBeNull();
  });
});

describe('proStatus: what Settings shows, in words', () => {
  const s = (raw, o = {}) => proStatus(normalizeEntitlement(raw), { nowMs: NOW, ...o });
  it('Pro, Free trial with its end, Trip Pass, Expired, Refunded, Free', () => {
    expect(s({ pro: true, state: 'active' })).toMatchObject({ kind: 'pro', label: 'Pro', subscribed: true });
    const trial = s({ pro: true, inTrial: true, state: 'trial', trialEndsAt: NOW + 3 * DAY });
    expect(trial).toMatchObject({ kind: 'trial', label: 'Free trial', subscribed: true });
    expect(trial.detail).toMatch(/^Your free trial ends /);
    expect(s({ pro: true, state: 'grace' })).toMatchObject({ kind: 'grace', label: 'Pro' });
    const pass = s({ state: 'none', tripPasses: [{ tripId: 't', expiresAt: NOW + DAY }] });
    expect(pass).toMatchObject({ kind: 'tripPass', label: 'Trip Pass', subscribed: false });
    expect(pass.detail).toMatch(/doesn't renew/);
    expect(s({ state: 'none', tripPasses: [{ tripId: 't', expiresAt: NOW - 1 }] })).toMatchObject({ kind: 'free', label: 'Free' });
    expect(s({ state: 'expired' })).toMatchObject({ kind: 'expired', label: 'Expired', subscribed: false });
    expect(s({ state: 'refunded' })).toMatchObject({ kind: 'refunded', label: 'Refunded' });
    expect(s({})).toMatchObject({ kind: 'free', label: 'Free' });
  });

  it("the phone's App Store hint only stands in while the server has nothing", () => {
    expect(s({}, { storeHint: true })).toMatchObject({ kind: 'pro' });
    expect(s({ state: 'expired' }, { storeHint: true })).toMatchObject({ kind: 'expired' });
  });
});

describe('refreshServerEntitlement (entitlements/{uid})', () => {
  it('a reinstall: an empty phone gets its Trip Pass and Pro back from the server', async () => {
    const until = Date.now() + DAY;
    const getDocFn = vi.fn(async (ref) => {
      expect(ref).toBe('entitlements/u1');
      return { exists: () => true, data: () => ({ pro: false, state: 'none', tripPasses: [{ transactionId: '1', tripId: 'trip1', expiresAt: until }] }) };
    });
    expect(localStorage.length).toBe(0);
    const r = await oc.refreshServerEntitlement('u1', { getDocFn });
    expect(r.ok).toBe(true);
    expect(oc.hasActiveTripPass('u1')).toBe(true);
    expect(oc.isProCached('u1')).toBe(true);
  });

  it("an expired doc clears the phone's App Store flag; a failed read keeps the cached copy", async () => {
    localStorage.setItem('lh.storePro.u1', 'true');
    await oc.refreshServerEntitlement('u1', { getDocFn: async () => ({ exists: () => true, data: () => ({ pro: false, state: 'expired' }) }) });
    expect(oc.isStoreProCached('u1')).toBe(false);
    expect(oc.isProCached('u1')).toBe(false);
    const failed = await oc.refreshServerEntitlement('u1', {
      getDocFn: async () => {
        throw new Error('offline');
      },
    });
    expect(failed).toMatchObject({ ok: false, entitlement: { state: 'expired' } });
  });

  it("no doc yet: state none, and a Trip Pass bought here that the server hasn't seen stays", async () => {
    oc.setTripPassCached('u1', 'mine', Date.now() + DAY, { pending: true });
    const r = await oc.refreshServerEntitlement('u1', { getDocFn: async () => ({ exists: () => false, data: () => null }) });
    expect(r).toMatchObject({ ok: true, entitlement: { state: 'none' } });
    expect(oc.hasActiveTripPass('u1')).toBe(true);
    // The server answers with its own list: the waiting one is kept until
    // the server has it, a non-pending one not on the server goes.
    oc.setTripPassCached('u1', 'gone', Date.now() + DAY);
    oc.setServerEntitlementCached('u1', { state: 'none', tripPasses: [] });
    expect(oc.tripPassesCached('u1').map((p) => p.id)).toEqual(['mine']);
  });
});
