import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
const { takeDailyQuota, releaseDailyQuota, globalCap, quotaMessage, resetGlobalCacheForTests, QUOTA_COLLECTION } = await import('./usageQuota.js');

const NOW = Date.parse('2026-10-30T18:00:00Z'); // 11 AM Pacific, Oct 30
const env = {};
// The global count is spread over GLOBAL_SHARDS docs (2026-12-18).
const spendSum = (db, field, day = '2026-10-30') =>
  Object.entries(db.docs)
    .filter(([k]) => k.startsWith(`usage_spend/${day}_`))
    .reduce((sum, [, d]) => sum + (d[field] || 0), 0);
const globalCount = (db, scope) =>
  Object.entries(db.docs)
    .filter(([k]) => k.startsWith(`${QUOTA_COLLECTION}/2026-10-30_${scope}_all_`))
    .reduce((sum, [, d]) => sum + d.count, 0);

beforeEach(() => resetGlobalCacheForTests());
afterEach(() => vi.restoreAllMocks());

describe('daily usage quota', () => {
  it('lets a caller through up to the per-account cap, then stops them', async () => {
    const db = fakeDb();
    for (let i = 0; i < 60; i++) expect((await takeDailyQuota('ai-verify', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
    expect(await takeDailyQuota('ai-verify', { uid: 'u1', db, now: NOW, env })).toEqual({ ok: false, reason: 'user' });
    // Someone else still has their own allowance.
    expect((await takeDailyQuota('ai-verify', { uid: 'u2', db, now: NOW, env })).ok).toBe(true);
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_ai-verify_uid-u1`].count).toBe(60);
  });

  it('resets on the next Pacific day', async () => {
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_ai-verify_uid-u1`]: { count: 60 } });
    expect((await takeDailyQuota('ai-verify', { uid: 'u1', db, now: NOW, env })).ok).toBe(false);
    expect((await takeDailyQuota('ai-verify', { uid: 'u1', db, now: NOW + 24 * 3600 * 1000, env })).ok).toBe(true);
  });

  it('gives signed-out callers the lower per-IP cap, and none on AI routes', async () => {
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_google-nearby_ip-1.2.3.4`]: { count: 30 } });
    expect(await takeDailyQuota('google-nearby', { ip: '1.2.3.4', db, now: NOW, env })).toEqual({ ok: false, reason: 'user' });
    expect((await takeDailyQuota('google-nearby', { ip: '5.6.7.8', db, now: NOW, env })).ok).toBe(true);
    expect((await takeDailyQuota('ai-plan', { ip: '5.6.7.8', db, now: NOW, env })).ok).toBe(false);
  });

  it('trips the global breaker across all accounts', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_ai-plan_all_0`]: { count: 3 } });
    const capped = { AI_DAILY_GLOBAL_CAP: '4' };
    expect((await takeDailyQuota('ai-plan', { uid: 'a', db, now: NOW, env: capped })).ok).toBe(true);
    expect(await takeDailyQuota('ai-plan', { uid: 'b', db, now: NOW, env: capped })).toEqual({ ok: false, reason: 'global' });
    expect(globalCount(db, 'ai-plan')).toBe(4);
  });

  it('fails closed when Firestore is unavailable (anti-farming item 5)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = { collection: () => { throw new Error('down'); } };
    expect(await takeDailyQuota('ai-plan', { uid: 'u', db, now: NOW, env })).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('reads global caps from env, ignoring junk', () => {
    expect(globalCap('ai-plan', { AI_DAILY_GLOBAL_CAP: '500' })).toBe(500);
    expect(globalCap('ai-plan', { AI_DAILY_GLOBAL_CAP: 'lots' })).toBe(20000);
  });

  it('words the two limits differently', () => {
    expect(quotaMessage('user', 'Mapr')).toMatch(/today's limit for mapr/);
    expect(quotaMessage('global', 'Mapr')).toMatch(/paused for everyone/);
  });
});

// 2026-12-15: /api/place-photo charged a read-then-write transaction on the
// same two docs for every photo one caller asked for. At the app's 8 photo
// lookups at once they fought over the caller's doc, hit the 1.5 s timeout
// and came back 429 'unavailable' (4 of 24 in production, 7 of 40 at 40 at
// once), which paused every photo on the device until the next hour.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Firestore as it behaves under load: two transactions on one doc abort one
// another, and writes to one doc land one at a time.
function contendedDb(initial = {}) {
  const db = fakeDb(initial);
  let inTx = 0;
  const runTx = db.runTransaction;
  db.runTransaction = async (fn) => {
    if (inTx++ > 0) {
      inTx--;
      await sleep(2);
      throw Object.assign(new Error('10 ABORTED: Too much contention on these documents'), { code: 10 });
    }
    try {
      await sleep(2);
      return await runTx(fn);
    } finally {
      inTx--;
    }
  };
  const collection = db.collection;
  let lane = Promise.resolve();
  db.sets = 0;
  db.collection = (name) => {
    const c = collection(name);
    const doc = c.doc;
    c.doc = (id) => {
      const ref = doc(id);
      const set = ref.set;
      ref.set = (data, o) => {
        db.sets += 1;
        lane = lane.then(() => sleep(2)).then(() => set(data, o));
        return lane;
      };
      return ref;
    };
    return c;
  };
  return db;
}

describe('daily usage quota under concurrency (2026-12-15)', () => {
  it('lets 8 lookups at once from one caller through, and counts every one', async () => {
    const db = contendedDb();
    const out = await Promise.all(Array.from({ length: 8 }, () => takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })));
    expect(out).toEqual(Array(8).fill({ ok: true }));
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_google-photos_uid-u1`].count).toBe(8);
    expect(globalCount(db, 'google-photos')).toBe(8);
  });

  it('40 at once from one caller all go through too', async () => {
    const db = contendedDb();
    const out = await Promise.all(Array.from({ length: 40 }, () => takeDailyQuota('google-photos', { ip: '1.2.3.4', db, now: NOW, env })));
    expect(out.every((r) => r.ok)).toBe(true);
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_google-photos_ip-1.2.3.4`].count).toBe(40);
  });

  it('a burst shares its writes: one caller does not write its doc once per request', async () => {
    const db = contendedDb();
    await Promise.all(Array.from({ length: 8 }, () => takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })));
    // 8 requests, 2 docs: far fewer than 16 writes.
    expect(db.sets).toBeLessThan(8);
  });

  it('a real per-account cap still blocks, exactly, when requests arrive together', async () => {
    const db = contendedDb({ [`${QUOTA_COLLECTION}/2026-10-30_google-photos_uid-u1`]: { count: 1495 } });
    const out = await Promise.all(Array.from({ length: 8 }, () => takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })));
    expect(out.filter((r) => r.ok)).toHaveLength(5);
    expect(out.filter((r) => !r.ok)).toEqual(Array(3).fill({ ok: false, reason: 'user' }));
  });

  it('a real global cap still blocks', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = contendedDb({ [`${QUOTA_COLLECTION}/2026-10-30_google-photos_all_3`]: { count: 60000 } });
    expect(await takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })).toEqual({ ok: false, reason: 'global' });
  });

  it('fails open for photos and ratings when Firestore is too slow, and logs usage_quota_error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const hung = new Promise(() => {});
      const ref = { get: () => hung, set: () => hung };
      const db = { collection: () => ({ doc: () => ref }), runTransaction: () => hung };
      for (const scope of ['google-photos', 'ai-ratings']) {
        const p = takeDailyQuota(scope, { uid: 'slow', db, now: NOW, env });
        await vi.advanceTimersByTimeAsync(5000);
        expect(await p).toEqual({ ok: true });
      }
    } finally {
      vi.useRealTimers();
    }
    expect(warn.mock.calls.some(([line]) => String(line).includes('usage_quota_error'))).toBe(true);
  });

  it('fails open for photos and ratings when Firestore errors or is not set up', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = { collection: () => { throw new Error('down'); } };
    expect(await takeDailyQuota('google-photos', { ip: '1.1.1.1', db, now: NOW, env })).toEqual({ ok: true });
    expect(await takeDailyQuota('ai-ratings', { uid: 'u', db, now: NOW, env })).toEqual({ ok: true });
  });

  it('a count already known to be over the cap still blocks when Firestore then fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_google-photos_uid-u1`]: { count: 1500 } });
    expect(await takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })).toEqual({ ok: false, reason: 'user' });
    const get = vi.fn(async () => { throw new Error('down'); });
    const broken = { ...db, collection: (n) => ({ ...db.collection(n), doc: (id) => ({ ...db.collection(n).doc(id), get }) }) };
    expect(await takeDailyQuota('google-photos', { uid: 'u1', db: broken, now: NOW + 60_000, env })).toEqual({ ok: false, reason: 'user' });
  });
});

describe('releaseDailyQuota (a call that failed on our side)', () => {
  it('gives one call back to the caller and the global count, never below 0', async () => {
    const db = fakeDb();
    for (let i = 0; i < 3; i++) expect((await takeDailyQuota('account-export', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
    expect((await takeDailyQuota('account-export', { uid: 'u1', db, now: NOW, env })).ok).toBe(false);
    expect(await releaseDailyQuota('account-export', { uid: 'u1', db, now: NOW })).toBe(true);
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_account-export_uid-u1`].count).toBe(2);
    expect(globalCount(db, 'account-export')).toBe(2);
    expect((await takeDailyQuota('account-export', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
    const fresh = fakeDb();
    await releaseDailyQuota('account-export', { uid: 'u2', db: fresh, now: NOW });
    expect(fresh.docs[`${QUOTA_COLLECTION}/2026-10-30_account-export_uid-u2`]).toBeUndefined();
  });

  it('never throws when Firestore fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = { collection: () => { throw new Error('down'); } };
    expect(await releaseDailyQuota('account-export', { uid: 'u1', db: broken, now: NOW })).toBe(false);
  });
});

// Security pass 2026-12-18: reservations in a transaction, the shared burst
// limit, guest caps and the dollar breaker.
describe('atomic reservation across instances (2026-12-18)', () => {
  it('100 calls at once from two instances with 37 left: exactly 37 get through', async () => {
    // Two copies of the module, as two warm serverless instances, sharing
    // one Firestore. Transactions in the fake run one at a time, like
    // Firestore's isolation; the per-instance batching can't help here.
    vi.resetModules();
    const a = await import('./usageQuota.js');
    vi.resetModules();
    const b = await import('./usageQuota.js');
    expect(a.takeDailyQuota).not.toBe(b.takeDailyQuota);
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_ai-plan_uid-u1`]: { count: 113 } }, { serialTransactions: true });
    const out = await Promise.all(Array.from({ length: 100 }, (_, i) => (i % 2 ? a : b).takeDailyQuota('ai-plan', { uid: 'u1', db, now: NOW, env })));
    expect(out.filter((r) => r.ok)).toHaveLength(37);
    expect(out.filter((r) => !r.ok)).toEqual(Array(63).fill({ ok: false, reason: 'user' }));
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_ai-plan_uid-u1`].count).toBe(150);
    expect(globalCount(db, 'ai-plan')).toBe(37);
  });
});

describe('guest caps (2026-12-18)', () => {
  const GUEST_CAPS = {
    'ai-plan': 15,
    'ai-search': 40,
    'ai-picks': 20,
    'ai-why': 20,
    'ai-classify': 10,
    'ai-verify': 0,
    'ai-ratings': 300,
    // Above the signed-out per-IP 400: signing in as a guest never costs photos.
    'google-photos': 450,
    'google-autocomplete': 150,
    'google-details': 60,
    'google-nearby': 30,
    'google-directions': 40,
    'route-distances': 20,
  };

  it('every guest cap is below the account cap', async () => {
    const { DAILY_QUOTAS } = await import('./usageQuota.js');
    for (const [scope, cap] of Object.entries(GUEST_CAPS)) {
      expect(DAILY_QUOTAS[scope].guest).toBe(cap);
      expect(cap).toBeLessThan(DAILY_QUOTAS[scope].user);
      if (DAILY_QUOTAS[scope].anon && scope === 'google-photos') expect(cap).toBeGreaterThan(DAILY_QUOTAS[scope].anon);
    }
  });

  it('a guest stops at the guest cap; the same uid linked gets the account cap', async () => {
    const db = fakeDb();
    for (let i = 0; i < 15; i++) expect((await takeDailyQuota('ai-plan', { uid: 'g1', guest: true, db, now: NOW, env })).ok).toBe(true);
    expect(await takeDailyQuota('ai-plan', { uid: 'g1', guest: true, db, now: NOW, env })).toEqual({ ok: false, reason: 'user' });
    resetGlobalCacheForTests();
    expect((await takeDailyQuota('ai-plan', { uid: 'g1', db, now: NOW, env })).ok).toBe(true);
    expect(await takeDailyQuota('ai-verify', { uid: 'g2', guest: true, db, now: NOW, env })).toEqual({ ok: false, reason: 'user' });
  });
});

describe('shared burst limit (2026-12-18)', () => {
  const burst = { key: 'places-nearby', limit: 3, windowMs: 60_000 };

  it('counts per window in Firestore, whatever instance asks', async () => {
    const db = fakeDb({}, { serialTransactions: true });
    for (let i = 0; i < 3; i++) expect((await takeDailyQuota('google-nearby', { ip: '7.7.7.7', burst, db, now: NOW, env })).ok).toBe(true);
    // A cold start forgets nothing.
    resetGlobalCacheForTests();
    expect(await takeDailyQuota('google-nearby', { ip: '7.7.7.7', burst, db, now: NOW, env })).toEqual({ ok: false, reason: 'burst' });
    expect(db.docs['usage_burst/2026-10-30_places-nearby_ip-7.7.7.7_w' + Math.floor(NOW / 60_000)].count).toBe(3);
    // A refused burst takes nothing from the day.
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_google-nearby_ip-7.7.7.7`].count).toBe(3);
    expect((await takeDailyQuota('google-nearby', { ip: '7.7.7.7', burst, db, now: NOW + 60_000, env })).ok).toBe(true);
  });

  it('100 at once: exactly the burst limit gets through', async () => {
    const db = fakeDb({}, { serialTransactions: true });
    const out = await Promise.all(Array.from({ length: 100 }, () => takeDailyQuota('google-nearby', { uid: 'u9', burst, db, now: NOW, env })));
    expect(out.filter((r) => r.ok)).toHaveLength(3);
    expect(out.filter((r) => r.reason === 'burst')).toHaveLength(97);
  });
});

describe('Google dollar breaker (2026-12-18)', () => {
  it('refuses Google calls once the estimated spend reaches GOOGLE_DAILY_SPEND_CAP_USD', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeDb();
    const capped = { GOOGLE_DAILY_SPEND_CAP_USD: '0.05' };
    // Nearby Search Pro, $0.032 each: $0, $0.032 before calls 1-2, $0.064 before call 3.
    expect((await takeDailyQuota('google-nearby', { uid: 'u1', db, now: NOW, env: capped })).ok).toBe(true);
    expect((await takeDailyQuota('google-nearby', { uid: 'u2', db, now: NOW, env: capped })).ok).toBe(true);
    expect(await takeDailyQuota('google-nearby', { uid: 'u3', db, now: NOW, env: capped })).toEqual({ ok: false, reason: 'global', spend: true });
    // AI calls answer to their own cap.
    expect((await takeDailyQuota('ai-plan', { uid: 'u3', db, now: NOW, env: capped })).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(spendSum(db, 'googleUsd')).toBeCloseTo(0.064, 6);
  });

  it('fails closed when the spend doc cannot be read (photos and ratings excepted)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeDb();
    const collection = db.collection;
    db.collection = (name) => {
      const c = collection(name);
      return name === 'usage_spend' ? { ...c, doc: (id) => ({ ...c.doc(id), get: async () => { throw new Error('down'); } }) } : c;
    };
    db.getAll = async (...refs) => Promise.all(refs.map((r) => r.get()));
    expect(await takeDailyQuota('google-nearby', { uid: 'u1', db, now: NOW, env })).toEqual({ ok: false, reason: 'unavailable' });
    expect(await takeDailyQuota('ai-plan', { uid: 'u1', db, now: NOW, env })).toEqual({ ok: false, reason: 'unavailable' });
    expect((await takeDailyQuota('google-photos', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
  });
});

describe('photos and ratings when the caller transaction fails (2026-12-18)', () => {
  it('500 photo calls at once with the transaction timing out: the cap still holds per instance, and the spend is recorded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const db = fakeDb();
      // Firestore contended past the timeout: transactions never finish;
      // plain reads and writes still work.
      db.runTransaction = () => new Promise(() => {});
      const p = Promise.all(Array.from({ length: 500 }, () => takeDailyQuota('google-photos', { ip: '3.3.3.3', db, now: NOW, env })));
      await vi.advanceTimersByTimeAsync(5000);
      const out = await p;
      // The signed-out cap is 400 a day.
      expect(out.filter((r) => r.ok)).toHaveLength(400);
      expect(out.filter((r) => !r.ok)).toEqual(Array(100).fill({ ok: false, reason: 'user' }));
      // Every served call is in the global count and the Google spend.
      expect(globalCount(db, 'google-photos')).toBe(400);
      expect(spendSum(db, 'googleUsd')).toBeCloseTo(400 * 0.024, 6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('calls served from memory reach the caller doc with the next transaction that works', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_ai-ratings_uid-u1`]: { count: 10 } });
      expect((await takeDailyQuota('ai-ratings', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
      const tx = db.runTransaction;
      db.runTransaction = () => new Promise(() => {});
      const p = Promise.all(Array.from({ length: 5 }, () => takeDailyQuota('ai-ratings', { uid: 'u1', db, now: NOW, env })));
      await vi.advanceTimersByTimeAsync(5000);
      expect((await p).every((r) => r.ok)).toBe(true);
      db.runTransaction = tx;
      expect((await takeDailyQuota('ai-ratings', { uid: 'u1', db, now: NOW, env })).ok).toBe(true);
      expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_ai-ratings_uid-u1`].count).toBe(17);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('spend writes (2026-12-18)', () => {
  it('shards the day: writes spread over usage_spend/{day}_{n}, reads add them up', async () => {
    const { recordSpend, spendOver, SPEND_SHARDS } = await import('./spendCap.js');
    const db = fakeDb();
    for (let i = 0; i < 50; i++) await recordSpend('ai', 1, { db, now: NOW });
    const shards = Object.keys(db.docs).filter((k) => k.startsWith('usage_spend/2026-10-30_'));
    expect(shards.length).toBeGreaterThan(1);
    expect(shards.every((k) => Number(k.split('_').pop()) < SPEND_SHARDS)).toBe(true);
    expect(spendSum(db, 'aiUsd')).toBe(50);
    resetGlobalCacheForTests();
    expect(await spendOver('ai', { db, now: NOW, env: { AI_DAILY_SPEND_CAP_USD: '50' } })).toBe(true);
    resetGlobalCacheForTests();
    expect(await spendOver('ai', { db, now: NOW, env: { AI_DAILY_SPEND_CAP_USD: '51' } })).toBe(false);
  });

  it('a failed increment is retried with backoff, not dropped', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const { recordSpend } = await import('./spendCap.js');
      const db = fakeDb();
      const collection = db.collection;
      let failures = 2;
      db.collection = (name) => {
        const c = collection(name);
        return {
          ...c,
          doc: (id) => {
            const ref = c.doc(id);
            return { ...ref, set: async (...a) => (failures-- > 0 ? Promise.reject(Object.assign(new Error('14 UNAVAILABLE'), { code: 14 })) : ref.set(...a)) };
          },
        };
      };
      const p = recordSpend('google', 0.5, { db, now: NOW });
      await vi.advanceTimersByTimeAsync(3000);
      await p;
      expect(spendSum(db, 'googleUsd')).toBe(0.5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives up after the last retry with a usage_spend_error line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const { recordSpend } = await import('./spendCap.js');
      const db = fakeDb();
      const collection = db.collection;
      db.collection = (name) => {
        const c = collection(name);
        return { ...c, doc: (id) => ({ ...c.doc(id), set: async () => { throw Object.assign(new Error('14 UNAVAILABLE'), { code: 14 }); } }) };
      };
      const p = recordSpend('ai', 2, { db, now: NOW });
      await vi.advanceTimersByTimeAsync(10_000);
      await p;
      expect(warn.mock.calls.some(([line]) => String(line).includes('usage_spend_error') && String(line).includes('"droppedUsd":2'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
