// 100 offline syncs at once (security pass, attack 6): the day's slot and
// the place's visit are reserved before the AI photo check, so exactly one
// AI check runs per place and the free daily limit holds. The AI is a mock.
import { describe, it, expect, vi } from 'vitest';
import { fakeDb } from './_lib/fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', async () => {
  const m = await import('./_lib/fakeDb.testutil.js');
  return { FieldValue: m.fakeFieldValue, FieldPath: m.fakeFieldPath, Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) } };
});
const place = { id: 'hope-town-inn-marina', regionId: 'abacos', name: 'Hope Town Inn & Marina', lat: 26.5381796, lng: -76.9625748, checkInRadiusMeters: 200, categories: ['food'] };
vi.mock('./_lib/loadPlace.js', () => ({ loadPlace: async () => place }));
const { syncOfflineCheckin } = await import('./offline-checkin.js');
const { OFFLINE_FREE_PER_DAY } = await import('../src/lib/presence.js');

// Firestore runs transactions as if one after another; the shared fake
// doesn't, so these tests queue them.
function serialized(db) {
  const run = db.runTransaction;
  let chain = Promise.resolve();
  db.runTransaction = (fn) => {
    const next = chain.then(() => run(fn));
    chain = next.catch(() => {});
    return next;
  };
  return db;
}

const capturedAtMs = Date.UTC(2026, 10, 24, 1, 5);
// 500 m out: past the inn's radius, so only the photo can verify it.
const nearby = { lat: place.lat + 500 / 111320, lng: place.lng, accuracy: 10, timestamp: capturedAtMs };
// The radius on (it may be off for everyone, maprConstants CHECKIN_RADIUS_ON).
const opts = (photoCheck, pay) => ({ nowMs: capturedAtMs + 3600_000, pro: async () => false, photoCheck, pay, radiusOn: true, notify: async () => {} });
const slowAi = (answer) => vi.fn(async () => {
  await new Promise((r) => setTimeout(r, 5));
  return answer;
});
const body = (i, landmarkId = place.id) => ({ clientId: `client${String(i).padStart(4, '0')}`, region: 'abacos', landmarkId, fix: nearby, capturedAtMs, photoURL: null });
// The one day these syncs fall on.
const dayCount = (db) => Object.entries(db.docs).find(([p]) => p.startsWith('offline_checkin_days/'))[1].count;
const checkins = (db) => Object.keys(db.docs).filter((p) => /^checkins\/[^/]+$/.test(p));

describe('offline check-in, 100 syncs at once', () => {
  it('the same place: exactly 1 AI check, 1 check-in and 1 payout', async () => {
    const db = serialized(fakeDb());
    const photoCheck = slowAi({ ok: true });
    const pay = vi.fn(async () => ({ awarded: 100 }));
    const results = await Promise.all(Array.from({ length: 100 }, (_, i) => syncOfflineCheckin(db, 'u1', body(i), opts(photoCheck, pay))));
    expect(photoCheck).toHaveBeenCalledTimes(1);
    expect(pay).toHaveBeenCalledTimes(1);
    expect(checkins(db)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200 && r.body.verified && !r.body.sameDay)).toHaveLength(1);
    // The rest are told to try again, or (once it saved) that it's the same visit.
    expect(results.filter((r) => r.status === 409 ? r.body.inProgress && r.body.retry && r.body.error === "This photo's already being checked. Give it a minute, then try again." : r.body.sameDay)).toHaveLength(99);
    expect(dayCount(db)).toBe(1);
  });

  it(`${OFFLINE_FREE_PER_DAY + 50} different places on a free account: exactly ${OFFLINE_FREE_PER_DAY} AI checks and ${OFFLINE_FREE_PER_DAY} payouts`, async () => {
    const db = serialized(fakeDb());
    const photoCheck = slowAi({ ok: true });
    const pay = vi.fn(async () => ({ awarded: 100 }));
    const results = await Promise.all(Array.from({ length: OFFLINE_FREE_PER_DAY + 50 }, (_, i) => syncOfflineCheckin(db, 'u1', body(i, `place-${i}`), opts(photoCheck, pay))));
    expect(photoCheck).toHaveBeenCalledTimes(OFFLINE_FREE_PER_DAY);
    expect(pay).toHaveBeenCalledTimes(OFFLINE_FREE_PER_DAY);
    expect(checkins(db)).toHaveLength(OFFLINE_FREE_PER_DAY);
    expect(results.filter((r) => r.body.reason === 'offline-limit')).toHaveLength(50);
    expect(dayCount(db)).toBe(OFFLINE_FREE_PER_DAY);
  });

  it("a done claim whose check-in was deleted since doesn't block for good: the next sync takes it again", async () => {
    const db = serialized(fakeDb());
    const pay = vi.fn(async () => ({ awarded: 100 }));
    const first = await syncOfflineCheckin(db, 'u1', body(1), opts(slowAi({ ok: true }), pay));
    expect(first.body).toMatchObject({ saved: true, verified: true });
    for (const p of Object.keys(db.docs)) if (p.startsWith('checkins/')) delete db.docs[p];
    const photoCheck = slowAi({ ok: true });
    const again = await syncOfflineCheckin(db, 'u1', body(2), opts(photoCheck, pay));
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ saved: true, verified: true, via: 'photo' });
    expect(photoCheck).toHaveBeenCalledTimes(1);
    expect(checkins(db)).toHaveLength(1);
    // The day's slot carried over, never counted twice.
    expect(dayCount(db)).toBe(1);
  });

  it("a photo check that couldn't run gives the slot back, and the retry runs it", async () => {
    const db = serialized(fakeDb());
    const pay = vi.fn(async () => ({ awarded: 100 }));
    const first = await syncOfflineCheckin(db, 'u1', body(1), opts(slowAi({ failed: true }), pay));
    expect(first.status).toBe(503);
    expect(dayCount(db)).toBe(0);
    const again = await syncOfflineCheckin(db, 'u1', body(1), opts(slowAi({ ok: true }), pay));
    expect(again.body).toMatchObject({ saved: true, verified: true, via: 'photo', awarded: 100 });
  });
});
