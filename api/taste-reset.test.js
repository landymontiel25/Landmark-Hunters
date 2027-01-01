import { describe, it, expect, vi, beforeEach } from 'vitest';

// "Reset what Mapr learned" (pre-launch, 2026-12-31) against a small fake
// Admin Firestore: only the signed-in account's own taste goes.
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: () => '__DELETE__', serverTimestamp: () => '__TS__' } }));
let account = { uid: 'me' };
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => account }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
const store = new Map();
const fakeDb = () => {
  const ref = (path) => ({
    path,
    collection: (c) => col(`${path}/${c}`),
    async set(data, opts) {
      const cur = opts?.merge ? { ...(store.get(path) || {}) } : {};
      for (const [k, v] of Object.entries(data)) {
        if (v === '__DELETE__') delete cur[k];
        else cur[k] = v;
      }
      store.set(path, cur);
    },
    async delete() {
      store.delete(path);
    },
  });
  const col = (path) => ({
    doc: (id) => ref(`${path}/${id}`),
    limit: (n) => ({
      async get() {
        const docs = [...store.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/')).slice(0, n).map((k) => ({ ref: ref(k) }));
        return { empty: !docs.length, size: docs.length, docs };
      },
    }),
  });
  return {
    collection: (c) => col(c),
    batch: () => {
      const ops = [];
      return { delete: (r) => ops.push(r), commit: async () => ops.forEach((r) => store.delete(r.path)) };
    },
  };
};
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => fakeDb() }));
const { default: handler, resetTaste } = await import('./taste-reset.js');

const call = async () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: {} }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

beforeEach(() => {
  store.clear();
  account = { uid: 'me' };
  store.set('users/me', { username: 'me', totalPoints: 120, tagScores: { miami: { food: 40 } }, tagCounts: { miami: { food: 2 } }, tasteBaseline: { food: {} }, swipeAnswers: [{ word: 'Pizza', answer: 'love' }], tasteRemovedKinds: ['sushi'] });
  store.set('users/me/place_scores/vizcaya', { placeScore: 1 });
  store.set('users/me/taste_history/h1', { score: 50 });
  store.set('mapr_taste/me', { loves: [] });
  store.set('reviews/me_vizcaya', { ratingTier: 'highly-recommend' });
  store.set('users/other', { tagScores: { miami: { food: 10 } } });
  store.set('mapr_taste/other', { loves: [] });
});

describe('api/taste-reset', () => {
  it("clears this account's taste fields, learning, history and Mapr memory, and stamps the reset", async () => {
    const out = await call();
    expect(out.code).toBe(200);
    expect(out.body).toMatchObject({ ok: true, placeScores: 1, history: 1 });
    const me = store.get('users/me');
    expect(me).toEqual({ username: 'me', totalPoints: 120, tasteResetAt: out.body.resetAt, updatedAt: '__TS__' });
    expect(store.has('users/me/place_scores/vizcaya')).toBe(false);
    expect(store.has('users/me/taste_history/h1')).toBe(false);
    expect(store.has('mapr_taste/me')).toBe(false);
    // Ratings stay, and nobody else's taste is touched.
    expect(store.has('reviews/me_vizcaya')).toBe(true);
    expect(store.get('users/other').tagScores).toEqual({ miami: { food: 10 } });
    expect(store.has('mapr_taste/other')).toBe(true);
  });

  it('refuses without a sign-in, and anything but POST', async () => {
    account = null;
    expect((await call()).code).toBe(401);
    const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.status).toHaveBeenCalledWith(405);
    expect(store.get('users/me').tagScores).toBeTruthy();
  });

  it('works through more place scores than one batch holds', async () => {
    for (let i = 0; i < 450; i++) store.set(`users/me/place_scores/p${i}`, {});
    const out = await resetTaste(fakeDb(), 'me', { now: 1 });
    expect(out.placeScores).toBe(451);
    expect([...store.keys()].some((k) => k.startsWith('users/me/place_scores/'))).toBe(false);
  });
});
