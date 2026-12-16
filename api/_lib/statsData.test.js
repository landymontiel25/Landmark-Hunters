import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldPath: { documentId: () => '__name__' } }));
const { readAll, loadStatsData } = await import('./statsData.js');

function fakeQuery(total) {
  const all = Array.from({ length: total }, (_, i) => ({ id: `d${i}` }));
  const calls = [];
  const make = (st) => ({
    orderBy: () => make(st),
    limit: (n) => make({ ...st, n }),
    startAfter: (doc) => make({ ...st, after: doc }),
    get: async () => {
      const from = st.after ? all.indexOf(st.after) + 1 : 0;
      calls.push(st.n);
      return { docs: all.slice(from, from + st.n) };
    },
  });
  return { q: make({}), calls };
}

describe('readAll (bounded batches)', () => {
  it('reads everything in pages of the given size', async () => {
    const { q, calls } = fakeQuery(23);
    const { rows, truncated } = await readAll(q, (d) => d.id, { pageSize: 10, maxDocs: 1000 });
    expect(rows).toHaveLength(23);
    expect(truncated).toBe(false);
    expect(calls).toEqual([10, 10, 10]);
  });
  it('stops at the maximum and says it was cut off', async () => {
    const { q } = fakeQuery(100);
    const { rows, truncated } = await readAll(q, (d) => d.id, { pageSize: 10, maxDocs: 30 });
    expect(rows).toHaveLength(30);
    expect(truncated).toBe(true);
  });
});

describe('loadStatsData', () => {
  it('keeps the NCF model on telemetry rows (metrics reads it for the v2 share)', async () => {
    const docsFor = (name) =>
      name === 'recommendation_log' ? [{ id: 'r1', data: () => ({ userId: 'u1', telemetry: true, ncfModel: 'v2', ncfScore: 0.5 }) }] : [];
    const query = (docs) => ({ orderBy: () => query(docs), limit: () => query(docs), startAfter: () => query([]), get: async () => ({ docs }) });
    const db = { collection: (n) => query(docsFor(n)), collectionGroup: (n) => query(docsFor(n)) };
    const { recommendationLog } = await loadStatsData(db);
    expect(recommendationLog[0].ncfModel).toBe('v2');
  });

  it('keeps the rating aspects and would-return on reviews (Mapr aspect tally)', async () => {
    const docsFor = (name) =>
      name === 'reviews'
        ? [
            { id: 'u1_a', data: () => ({ userId: 'u1', landmarkId: 'a', lovedOrder: ['food', 'price'], dislikedOrder: ['crowds'], wouldReturn: 'never-again' }) },
            { id: 'u1_c', data: () => ({ userId: 'u1', landmarkId: 'c', wouldReturn: true }) },
            { id: 'u1_b', data: () => ({ userId: 'u1', landmarkId: 'b' }) },
          ]
        : [];
    const query = (docs) => ({ orderBy: () => query(docs), limit: () => query(docs), startAfter: () => query([]), get: async () => ({ docs }) });
    const db = { collection: (n) => query(docsFor(n)), collectionGroup: (n) => query(docsFor(n)) };
    const { reviews } = await loadStatsData(db);
    expect(reviews[0]).toMatchObject({ lovedOrder: ['food', 'price'], dislikedOrder: ['crowds'], wouldReturn: 'never-again' });
    expect(reviews[1]).toMatchObject({ lovedOrder: [], dislikedOrder: [], wouldReturn: null });
    // Only the ratingFlow ids ('yes' | 'probably-not' | 'never-again') are kept.
    expect(reviews[2].wouldReturn).toBe(null);
  });

  it('counts only referrals whose account signed up: guests who never did are left out (2026-12-16)', async () => {
    const docsFor = (name) =>
      name === 'referrals'
        ? [
            { id: 'f1', data: () => ({ referrerUid: 'a', referredUid: 'f1' }) },
            { id: 'g1', data: () => ({ referrerUid: 'a', referredUid: 'g1' }) },
          ]
        : [];
    const query = (docs) => ({ orderBy: () => query(docs), limit: () => query(docs), startAfter: () => query([]), get: async () => ({ docs }) });
    const db = { collection: (n) => query(docsFor(n)), collectionGroup: (n) => query(docsFor(n)) };
    const auth = { getUsers: async (ids) => ({ users: ids.map(({ uid }) => ({ uid, isAnonymous: uid.startsWith('g') })) }) };
    const out = await loadStatsData(db, { auth });
    expect(out.referrals).toEqual([{ referrerUid: 'a', referredUid: 'f1' }]);
    // No Auth lookup: every referral counts, as before, and it says so.
    const none = await loadStatsData(db, { auth: null });
    expect(none.referrals).toHaveLength(2);
    expect(none.truncated).toContain('referrals (guest filter)');
  });
});
