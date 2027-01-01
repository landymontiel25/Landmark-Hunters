// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// A queued rating syncs exactly once (pre-launch, 2026-12-31): two flushes,
// or a flush the phone closed in the middle of, never count it twice in the
// landmark's average or in what Mapr learned. A tiny fake Firestore: docs in
// `store`, a transaction's writes land together.
const store = new Map();
const writes = { reviews: 0 };
vi.mock('firebase/firestore', () => {
  const snap = (path) => ({ exists: () => store.has(path), data: () => store.get(path) });
  return {
    doc: (_db, ...parts) => ({ path: parts.join('/') }),
    getDoc: async (ref) => snap(ref.path),
    runTransaction: async (_db, fn) => {
      const pending = new Map();
      const result = await fn({
        get: async (ref) => snap(ref.path),
        set: (ref, data, opts) => {
          const base = pending.get(ref.path) ?? store.get(ref.path);
          pending.set(ref.path, opts?.merge ? { ...(base || {}), ...data } : data);
        },
        delete: (ref) => pending.set(ref.path, null),
      });
      for (const [p, v] of pending) {
        if (p.startsWith('reviews/')) writes.reviews++;
        if (v) store.set(p, v);
        else store.delete(p);
      }
      return result;
    },
    serverTimestamp: () => 0,
    arrayUnion: (x) => x,
    addDoc: vi.fn(async () => {}),
    setDoc: vi.fn(async () => {}),
    updateDoc: vi.fn(async () => {}),
    deleteDoc: vi.fn(async () => {}),
    collection: vi.fn(),
    query: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    getDocs: vi.fn(async () => ({ docs: [] })),
  };
});
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }));
vi.mock('./firebase', () => ({ db: {}, storage: null }));
vi.mock('./tasteScoreStore', () => ({ scheduleTasteRecompute: () => {} }));

const { submitReview, flushQueuedRatings } = await import('./reviews');
const { enqueueRating, queuedRatings } = await import('./ratingQueue');

const landmark = { id: 'lm1', name: 'Cafe', region: 'r', categories: ['food'] };
const QUEUE = 'lh.ratingQueue.u1';

beforeEach(() => {
  store.clear();
  store.set('users/u1', {});
  writes.reviews = 0;
  localStorage.clear();
});

describe('a rating waiting on the phone syncs exactly once', () => {
  it('two flushes at once save it once', async () => {
    enqueueRating({ userId: 'u1', userName: 'u', landmark, rating: { tier: 'highly-recommend' } });
    await Promise.all([flushQueuedRatings('u1'), flushQueuedRatings('u1')]);
    await flushQueuedRatings('u1');
    expect(writes.reviews).toBe(1);
    expect(store.get('landmark_ratings/lm1')).toMatchObject({ count: 1, sum: 5 });
    expect(queuedRatings('u1')).toEqual([]);
  });

  it('a flush the phone closed in the middle of (saved, but still queued) is skipped when it runs again', async () => {
    enqueueRating({ userId: 'u1', userName: 'u', landmark, rating: { tier: 'highly-recommend' } });
    const kept = localStorage.getItem(QUEUE);
    await flushQueuedRatings('u1');
    const after = JSON.parse(JSON.stringify(Object.fromEntries(store)));
    // The phone closed before the queue was cleared: the same entry is back.
    localStorage.setItem(QUEUE, kept);
    await expect(flushQueuedRatings('u1')).resolves.toBe(1);
    expect(writes.reviews).toBe(1);
    expect(Object.fromEntries(store)).toEqual(after);
    expect(store.get('users/u1').tagCounts.r.food).toBe(1);
    expect(queuedRatings('u1')).toEqual([]);
  });

  it('a new save of the same place (a new answer) still lands', async () => {
    enqueueRating({ userId: 'u1', userName: 'u', landmark, rating: { tier: 'highly-recommend' } });
    await flushQueuedRatings('u1');
    await submitReview({ userId: 'u1', userName: 'u', landmark, rating: { tier: 'probably-skip' } });
    expect(writes.reviews).toBe(2);
    expect(store.get('reviews/u1_lm1')).toMatchObject({ ratingTier: 'probably-skip', stars: 1 });
    expect(store.get('landmark_ratings/lm1')).toMatchObject({ count: 1, sum: 1 });
  });
});
