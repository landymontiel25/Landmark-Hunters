import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
const { takeDailyQuota, releaseDailyQuota, globalCap, quotaMessage, resetGlobalCacheForTests, QUOTA_COLLECTION } = await import('./usageQuota.js');

const NOW = Date.parse('2026-10-30T18:00:00Z'); // 11 AM Pacific, Oct 30
const env = {};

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
    const db = fakeDb({ [`${QUOTA_COLLECTION}/2026-10-30_ai-plan_all`]: { count: 3 } });
    const capped = { AI_DAILY_GLOBAL_CAP: '4' };
    expect((await takeDailyQuota('ai-plan', { uid: 'a', db, now: NOW, env: capped })).ok).toBe(true);
    expect(await takeDailyQuota('ai-plan', { uid: 'b', db, now: NOW, env: capped })).toEqual({ ok: false, reason: 'global' });
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_ai-plan_all`].count).toBe(4);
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
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_google-photos_all`].count).toBe(8);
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
    const db = contendedDb({ [`${QUOTA_COLLECTION}/2026-10-30_google-photos_all`]: { count: 60000 } });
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
    expect(db.docs[`${QUOTA_COLLECTION}/2026-10-30_account-export_all`].count).toBe(2);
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
