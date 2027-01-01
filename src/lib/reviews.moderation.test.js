import { describe, it, expect, vi, beforeEach } from 'vitest';

// The word filter on ratings and replies (docs/moderation.md): a blocked
// comment is refused before anything is written; a held one saves with
// held: true (hidden from everyone else) and goes to the owner's queue; an
// unchanged comment keeps the held flag it had. Mirrors firestore.rules'
// reviewCommentNewOk / reviewCommentEditOk / reviewHiddenOk.
const store = new Map();
const h = vi.hoisted(() => ({ reportHeldReview: vi.fn(async () => ({ ok: true })), holdReply: vi.fn(async () => ({ ok: true, held: true })), setDoc: vi.fn() }));

vi.mock('firebase/firestore', () => {
  const snap = (path) => ({ exists: () => store.has(path), data: () => store.get(path) });
  return {
    doc: (_db, ...parts) => ({ path: parts.filter((p) => typeof p === 'string').join('/'), id: 'newid' }),
    getDoc: async (ref) => snap(ref.path),
    runTransaction: async (_db, fn) => {
      const writes = new Map();
      const out = await fn({
        get: async (ref) => snap(ref.path),
        set: (ref, data, opts) => {
          const base = writes.get(ref.path) || store.get(ref.path);
          writes.set(ref.path, opts?.merge ? { ...(base || {}), ...data } : data);
        },
        update: (ref, data) => writes.set(ref.path, { ...(writes.get(ref.path) || store.get(ref.path)), ...data }),
        delete: (ref) => writes.set(ref.path, null),
      });
      for (const [p, v] of writes) {
        if (p.startsWith('reviews/') && v) {
          // reviewHiddenOk
          if (v.hidden !== ((v.reportedBy?.length || 0) >= 2 || v.held === true)) throw new Error('rules: hidden');
        }
        if (v) store.set(p, v);
        else store.delete(p);
      }
      return out;
    },
    setDoc: async (...a) => h.setDoc(...a),
    deleteDoc: vi.fn(),
    serverTimestamp: () => 0,
    arrayUnion: (x) => x,
    collection: (_db, ...parts) => ({ path: parts.join('/') }),
    query: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    getDocs: vi.fn(),
    updateDoc: vi.fn(),
    addDoc: vi.fn(),
  };
});
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn() }));
vi.mock('./firebase', () => ({ db: {}, storage: null }));
vi.mock('./safetyApi', () => ({ reportHeldReview: (...a) => h.reportHeldReview(...a), holdReply: (...a) => h.holdReply(...a) }));
vi.mock('./verifiedVisit', () => ({ requestVerifiedVisitStamp: async () => ({}) }));

import { submitReview, saveMyComment, addReply, reportReview } from './reviews';

const landmark = { id: 'lm1', name: 'Cafe', region: 'r', categories: ['food'] };
const rate = (comment) => submitReview({ userId: 'u1', userName: 'u1', landmark, rating: { tier: 'worth-trying', comment } }, { queue: false });

beforeEach(() => {
  store.clear();
  h.reportHeldReview.mockClear();
  h.holdReply.mockClear();
  h.setDoc.mockClear();
});

describe('ratings', () => {
  it('saves a clean comment live', async () => {
    const res = await rate('Lovely coffee.');
    expect(res.held).toBe(false);
    expect(store.get('reviews/u1_lm1')).toMatchObject({ comment: 'Lovely coffee.', held: false, hidden: false });
    expect(h.reportHeldReview).not.toHaveBeenCalled();
  });

  it('refuses a blocked comment with the plain message, writing nothing', async () => {
    await expect(rate('the staff are n1ggers')).rejects.toMatchObject({ userMessage: "That has words we don't allow here. Change them and try again." });
    expect(store.size).toBe(0);
  });

  it('holds a flagged comment: saved hidden, and queued for the owner', async () => {
    const res = await rate('the coffee is shit');
    expect(res.held).toBe(true);
    expect(store.get('reviews/u1_lm1')).toMatchObject({ comment: 'the coffee is shit', held: true, hidden: true });
    expect(h.reportHeldReview).toHaveBeenCalledWith('u1_lm1');
  });

  it('an unchanged comment keeps the flag it had: the author cannot approve their own, nor lose an approval', async () => {
    await rate('the coffee is shit');
    h.reportHeldReview.mockClear();
    await submitReview({ userId: 'u1', userName: 'u1', landmark, rating: { tier: 'highly-recommend' } }, { queue: false });
    expect(store.get('reviews/u1_lm1')).toMatchObject({ held: true, hidden: true, stars: 5 });
    // The owner approved it (api/admin-jobs.js): the same words stay live.
    store.set('reviews/u1_lm1', { ...store.get('reviews/u1_lm1'), held: false, hidden: false });
    await rate('the coffee is shit');
    expect(store.get('reviews/u1_lm1')).toMatchObject({ held: false, hidden: false });
    expect(h.reportHeldReview).not.toHaveBeenCalled();
    // A clean rewrite is live again.
    store.set('reviews/u1_lm1', { ...store.get('reviews/u1_lm1'), held: true, hidden: true });
    await saveMyComment({ userId: 'u1', userName: 'u1', landmark, comment: 'Great beans.', tier: 'worth-trying' });
    expect(store.get('reviews/u1_lm1')).toMatchObject({ comment: 'Great beans.', held: false, hidden: false });
  });

  it('a report keeps a held rating hidden', async () => {
    store.set('reviews/u1_lm1', { userId: 'u1', landmarkId: 'lm1', comment: 'x', held: true, hidden: true, reportedBy: [] });
    await reportReview({ reporterUid: 'u2', review: { id: 'u1_lm1' } });
    expect(store.get('reviews/u1_lm1')).toMatchObject({ reportedBy: ['u2'], hidden: true });
  });
});

describe('replies', () => {
  it('posts a clean reply under the rating', async () => {
    expect(await addReply('u1_lm1', { uid: 'u2', userName: 'u2', text: 'Agreed!' })).toBe('newid');
    expect(h.setDoc).toHaveBeenCalledOnce();
    expect(h.holdReply).not.toHaveBeenCalled();
  });

  it('sends a flagged reply to the owner instead of posting it', async () => {
    expect(await addReply('u1_lm1', { uid: 'u2', userName: 'u2', text: 'what a shit take' })).toBeNull();
    expect(h.holdReply).toHaveBeenCalledWith({ reviewId: 'u1_lm1', text: 'what a shit take', userName: 'u2' });
    expect(h.setDoc).not.toHaveBeenCalled();
  });

  it('refuses a blocked reply outright', async () => {
    await expect(addReply('u1_lm1', { uid: 'u2', userName: 'u2', text: 'I will kill you' })).rejects.toMatchObject({ code: 'text-refused' });
    expect(h.setDoc).not.toHaveBeenCalled();
    expect(h.holdReply).not.toHaveBeenCalled();
  });
});
