import { describe, it, expect, vi, beforeEach } from 'vitest';

// Block hides both ways everywhere content from another user is listed
// (docs/moderation.md). The server's hidden list (api/safety.js) names
// everyone on the other side of a block, either direction; these lists
// leave them out: the global and friends leaderboards, a place's shared
// picture, and (via loadHiddenPeople) comments, replies and friends.
const h = vi.hoisted(() => ({ snapCb: null, docs: [], hiddenUids: ['blocker', 'blocked'], fetch: vi.fn(), community: null }));

vi.mock('./firebase', () => ({ db: {}, storage: null, auth: null }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  getDoc: async () => ({ exists: () => !!h.community, data: () => h.community }),
  getDocs: async () => ({ docs: h.docs.map((d) => ({ id: d.id, data: () => d })) }),
  collection: () => ({}),
  query: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  onSnapshot: (_q, cb) => {
    h.snapCb = cb;
    return () => {
      h.snapCb = null;
    };
  },
  runTransaction: vi.fn(),
  serverTimestamp: () => 0,
  increment: vi.fn(),
  writeBatch: vi.fn(),
  arrayUnion: vi.fn(),
  arrayRemove: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  Timestamp: { fromMillis: (ms) => ms },
}));
vi.mock('firebase/storage', () => ({ ref: vi.fn(), uploadBytes: vi.fn(), getDownloadURL: vi.fn(), deleteObject: vi.fn() }));

const safety = await import('./safetyApi');
const { subscribeLeaderboard, getFriendsLeaderboard } = await import('./leaderboard');
const { getCommunityPhoto } = await import('./communityPhotos');

const rows = [
  { id: 'a', userId: 'me', points: 30 },
  { id: 'b', userId: 'blocker', points: 20 },
  { id: 'c', userId: 'blocked', points: 10 },
  { id: 'd', userId: 'pal', points: 5 },
];

beforeEach(() => {
  safety._resetHiddenPeople();
  h.fetch.mockReset();
  h.fetch.mockImplementation(async () => ({ ok: true, json: async () => ({ uids: h.hiddenUids }) }));
  globalThis.fetch = h.fetch;
});

describe('the hidden list', () => {
  it('comes from the server once, and a block or unblock made here changes it at once', async () => {
    expect([...(await safety.loadHiddenPeople())].sort()).toEqual(['blocked', 'blocker']);
    await safety.loadHiddenPeople();
    expect(h.fetch).toHaveBeenCalledOnce();
    expect(h.fetch.mock.calls[0][0]).toBe('/api/safety');
    expect(h.fetch.mock.calls[0][1].method).toBe('GET');
    safety.noteBlockChange('newone', true);
    expect(safety.hiddenPeopleNow().has('newone')).toBe(true);
    safety.noteBlockChange('newone', false);
    expect(safety.hiddenPeopleNow().has('newone')).toBe(false);
  });

  it('keeps what it had when the server is down', async () => {
    await safety.loadHiddenPeople();
    h.fetch.mockImplementation(async () => {
      throw new Error('offline');
    });
    expect([...(await safety.loadHiddenPeople({ force: true }))].sort()).toEqual(['blocked', 'blocker']);
  });
});

describe('leaderboards', () => {
  it('the global board leaves out both sides of a block, and sends again once the list lands', async () => {
    const got = [];
    const stop = subscribeLeaderboard('weekly', (list) => got.push(list.map((e) => e.userId)));
    h.snapCb({ docs: rows.map((r) => ({ id: r.id, data: () => r })) });
    await safety.loadHiddenPeople();
    await new Promise((r) => setTimeout(r, 0));
    expect(got.at(-1)).toEqual(['me', 'pal']);
    stop();
    expect(h.snapCb).toBeNull();
  });

  it('the friends board too', async () => {
    h.docs = rows;
    const list = await getFriendsLeaderboard('weekly', ['blocker', 'blocked', 'pal'], 'me');
    expect(list.map((e) => e.userId)).toEqual(['me', 'pal']);
  });
});

describe("a place's shared picture", () => {
  it("reads as none when it is from someone on the other side of a block", async () => {
    await safety.loadHiddenPeople();
    h.community = { url: 'https://x/p.jpg', photoUid: 'blocker' };
    expect(await getCommunityPhoto('philly', 'bell')).toBeNull();
    h.community = { url: 'https://x/q.jpg', photoUid: 'pal' };
    expect(await getCommunityPhoto('philly', 'bell2')).toEqual({ url: 'https://x/q.jpg', photoUid: 'pal' });
  });
});
