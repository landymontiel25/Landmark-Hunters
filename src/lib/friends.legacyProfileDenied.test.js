import { describe, it, expect, vi, beforeEach } from 'vitest';

// Security audit attack 13 (2026-12-18): firestore.rules refuse another
// user's users/{uid} while it still holds email/home/location (a pre-split
// account). Every friend / follow / profile screen reads it through these,
// so a refusal must read as "no profile", never an error. Your own doc never
// hits this, so a refusal there still throws.
const state = { me: 'me', fail: null, emailQueryFails: true };
const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

vi.mock('./firebase', () => ({
  db: {},
  get auth() {
    return { currentUser: state.me ? { uid: state.me } : null };
  },
}));
vi.mock('./reviews', () => ({ syncMyReviewVisibility: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ col, id }),
  getDoc: async (ref) => {
    if (ref.col === 'usernames') return { exists: () => true, data: () => ({ uid: 'legacy' }), metadata: {} };
    if (state.fail) throw state.fail();
    return { exists: () => true, data: () => ({ uid: ref.id, username: 'x' }), metadata: {} };
  },
  waitForPendingWrites: vi.fn(),
  getDocFromServer: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDocs: async () => {
    if (state.emailQueryFails) throw denied();
    return { docs: [] };
  },
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  runTransaction: vi.fn(),
  writeBatch: vi.fn(),
  arrayUnion: vi.fn(),
  arrayRemove: vi.fn(),
  deleteField: vi.fn(),
  serverTimestamp: () => 'ts',
  limit: vi.fn(),
  orderBy: vi.fn(),
}));

const { getUserProfile, findUserByUsername, findUserByEmail } = await import('./friends');

describe('a refused legacy profile (attack 13)', () => {
  beforeEach(() => {
    state.me = 'me';
    state.fail = null;
  });

  it("another user's refused profile reads as null", async () => {
    state.fail = denied;
    await expect(getUserProfile('legacy')).resolves.toBeNull();
    await expect(findUserByUsername('legacyuser')).resolves.toBeNull();
  });

  it('signed out, a refused profile reads as null too', async () => {
    state.me = null;
    state.fail = denied;
    await expect(getUserProfile('legacy')).resolves.toBeNull();
  });

  it('your own refused profile still throws (callers retry or keep their copy)', async () => {
    state.fail = denied;
    await expect(getUserProfile('me')).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('other failures still throw', async () => {
    state.fail = () => Object.assign(new Error('offline'), { code: 'unavailable' });
    await expect(getUserProfile('legacy')).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('a readable profile still reads', async () => {
    await expect(getUserProfile('friend')).resolves.toEqual({ uid: 'friend', username: 'x' });
  });

  it('the old lookup by email, now refused by the rules, answers null', async () => {
    await expect(findUserByEmail('a@b.co')).resolves.toBeNull();
  });
});
