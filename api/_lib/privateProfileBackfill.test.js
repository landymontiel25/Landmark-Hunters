import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'now', delete: () => '__delete__' } }));
const { splitPrivate, backfillPrivateProfiles, PRIVATE_PROFILE_BACKFILL_LIMIT } = await import('./privateProfileBackfill.js');

describe('private fields on old public profiles (anti-farming item 7)', () => {
  it('picks out only the private fields', () => {
    expect(splitPrivate({ uid: 'u', username: 'n', email: 'A@B.com', homeCoords: { lat: 1, lng: 2 } })).toEqual({ email: 'a@b.com', homeCoords: { lat: 1, lng: 2 } });
    expect(splitPrivate({ uid: 'u', username: 'n' })).toBeNull();
  });
  it('moves them to the private doc and deletes them from the public one', async () => {
    const docs = new Map([['users/u1', { uid: 'u1', username: 'n', email: 'x@y.com' }], ['users/u2', { uid: 'u2' }]]);
    const ref = (path) => ({
      path,
      collection: (c) => ({ doc: (id) => ref(`${path}/${c}/${id}`) }),
    });
    const db = {
      collection: () => ({
        doc: (id) => ref(`users/${id}`),
        orderBy: (k) => ({ limit: () => ({ select: () => ({ get: async () => ({ docs: [...docs.entries()].filter(([p, d]) => p.split('/').length === 2 && d[k] !== undefined).map(([p]) => ({ id: p.split('/')[1] })) }) }) }) }),
      }),
      runTransaction: async (fn) =>
        fn({
          get: async (r) => ({ exists: docs.has(r.path), data: () => docs.get(r.path) }),
          set: (r, d) => docs.set(r.path, { ...(docs.get(r.path) || {}), ...d }),
          update: (r, d) => {
            const cur = { ...docs.get(r.path) };
            for (const [k, v] of Object.entries(d)) if (v === '__delete__') delete cur[k];
            docs.set(r.path, cur);
          },
        }),
    };
    expect(await backfillPrivateProfiles(db)).toEqual({ checked: 1, moved: 1, failed: 0, stoppedEarly: false });
    expect(docs.get('users/u1')).toEqual({ uid: 'u1', username: 'n' });
    expect(docs.get('users/u1/private/main')).toMatchObject({ email: 'x@y.com' });
  });

  // A fake db holding `n` legacy profiles, each with an email on the public doc.
  function legacyDb(n, { failUid = null } = {}) {
    const docs = new Map();
    for (let i = 0; i < n; i += 1) docs.set(`users/u${i}`, { uid: `u${i}`, email: `u${i}@x.co` });
    const limits = [];
    const ref = (path) => ({ path, collection: (c) => ({ doc: (id) => ref(`${path}/${c}/${id}`) }) });
    const db = {
      collection: () => ({
        doc: (id) => ref(`users/${id}`),
        orderBy: (k) => ({
          limit: (lim) => {
            limits.push(lim);
            return {
              select: () => ({
                get: async () => ({
                  docs: [...docs.entries()]
                    .filter(([p, d]) => p.split('/').length === 2 && d[k] !== undefined)
                    .slice(0, lim)
                    .map(([p]) => ({ id: p.split('/')[1] })),
                }),
              }),
            };
          },
        }),
      }),
      runTransaction: async (fn) =>
        fn({
          get: async (r) => {
            if (r.path === `users/${failUid}`) throw new Error('contention');
            return { exists: docs.has(r.path), data: () => docs.get(r.path) };
          },
          set: (r, d) => docs.set(r.path, { ...(docs.get(r.path) || {}), ...d }),
          update: (r, d) => {
            const cur = { ...docs.get(r.path) };
            for (const [k, v] of Object.entries(d)) if (v === '__delete__') delete cur[k];
            docs.set(r.path, cur);
          },
        }),
    };
    return { db, docs, limits };
  }

  it('does up to 2000 accounts a night (was 400)', async () => {
    expect(PRIVATE_PROFILE_BACKFILL_LIMIT).toBe(2000);
    const { db, docs, limits } = legacyDb(2100);
    const out = await backfillPrivateProfiles(db, { timeBudgetMs: 60_000 });
    expect(limits.every((l) => l === 2000)).toBe(true);
    expect(out).toEqual({ checked: 2000, moved: 2000, failed: 0, stoppedEarly: false });
    const left = [...docs.entries()].filter(([p, d]) => p.split('/').length === 2 && d.email !== undefined);
    expect(left).toHaveLength(100);
  });

  it('stops at its time budget and leaves the rest for the next night', async () => {
    const { db } = legacyDb(100);
    let t = 0;
    // Each batch of 25 "takes" 10 s of a 25 s budget: batches start at 0, 10 and 20 s, then it stops.
    const now = () => t;
    const realRun = db.runTransaction;
    db.runTransaction = async (fn) => {
      t += 10_000 / 25;
      return realRun(fn);
    };
    const out = await backfillPrivateProfiles(db, { timeBudgetMs: 25_000, now });
    expect(out).toMatchObject({ checked: 100, stoppedEarly: true });
    expect(out.moved).toBe(75);
  });

  it('one failed move is counted and the others still go', async () => {
    const { db } = legacyDb(5, { failUid: 'u2' });
    expect(await backfillPrivateProfiles(db)).toEqual({ checked: 5, moved: 4, failed: 1, stoppedEarly: false });
  });
});
