import { describe, it, expect, vi } from 'vitest';

// After a username change, your reviews show the new @handle in landmark
// Comments (backfillUserName in leaderboard.js calls this).
const state = vi.hoisted(() => ({ docs: [], updates: [], failOn: null }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  collection: (_db, name) => ({ name }),
  where: (field, op, value) => ({ field, op, value }),
  query: (c, ...constraints) => ({ c, constraints }),
  getDocs: async () => ({ docs: state.docs }),
  getDoc: vi.fn(),
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  updateDoc: async (ref, data) => {
    if (ref === state.failOn) throw new Error('permission-denied');
    state.updates.push({ ref, data });
  },
  deleteDoc: vi.fn(),
  addDoc: vi.fn(),
  arrayUnion: vi.fn(),
  serverTimestamp: vi.fn(),
}));
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }));
vi.mock('./firebase', () => ({ db: {}, storage: null }));

import { backfillMyReviewUserName } from './reviews';

describe('backfillMyReviewUserName', () => {
  it('rewrites only the reviews still showing another name, and one failure does not stop the rest', async () => {
    state.docs = [
      { ref: 'r1', data: () => ({ userName: 'ann' }) },
      { ref: 'r2', data: () => ({ userName: 'ann.lee' }) },
      { ref: 'r3', data: () => ({ userName: 'ann' }) },
      { ref: 'r4', data: () => ({}) },
    ];
    state.failOn = 'r3';
    const changed = await backfillMyReviewUserName('u1', 'ann.lee');
    expect(state.updates).toEqual([
      { ref: 'r1', data: { userName: 'ann.lee' } },
      { ref: 'r4', data: { userName: 'ann.lee' } },
    ]);
    expect(changed).toBe(2);
  });

  it('does nothing without a uid or a name', async () => {
    state.updates = [];
    expect(await backfillMyReviewUserName('', 'x')).toBe(0);
    expect(await backfillMyReviewUserName('u1', '')).toBe(0);
    expect(state.updates).toEqual([]);
  });
});
