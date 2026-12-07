import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes = [];
const fb = { db: {} };
vi.mock('./firebase', () => ({
  get db() {
    return fb.db;
  },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  serverTimestamp: () => 'SERVER_TIME',
  setDoc: async (path, data, opts) => {
    writes.push({ path, data, opts });
  },
}));
const { isHomeCityId, saveHomeCity } = await import('./homeCity');

describe('saveHomeCity (the hometown picked in onboarding)', () => {
  beforeEach(() => {
    writes.length = 0;
    fb.db = {};
  });

  // updatedAt is a server timestamp, like the doc's other writers (friends.js).
  it("saves the city id to the account's private doc, merged, never the public profile", async () => {
    await saveHomeCity('u1', 'lake-como');
    expect(writes).toEqual([{ path: 'users/u1/private/main', data: { homeCity: 'lake-como', updatedAt: 'SERVER_TIME' }, opts: { merge: true } }]);
  });

  it('returns the write as a promise the caller can wait on', async () => {
    const p = saveHomeCity('u1', 'miami');
    expect(p).toBeInstanceOf(Promise);
    await expect(p).resolves.toBeUndefined();
    expect(writes).toHaveLength(1);
  });

  it('rejects an id the rules would refuse, and writes nothing', async () => {
    const bad = ['', 'Miami', 'new york', 'a'.repeat(41), 'miami!', 'é', null, undefined, 42, {}, ['miami']];
    for (const id of bad) {
      expect(isHomeCityId(id), String(id)).toBe(false);
      await expect(saveHomeCity('u1', id), String(id)).rejects.toThrow();
    }
    expect(isHomeCityId('a'.repeat(40))).toBe(true);
    expect(writes).toHaveLength(0);
  });

  it('rejects without a signed-in uid or without Firebase, and writes nothing', async () => {
    await expect(saveHomeCity('', 'miami')).rejects.toThrow();
    await expect(saveHomeCity(null, 'miami')).rejects.toThrow();
    fb.db = null;
    await expect(saveHomeCity('u1', 'miami')).rejects.toThrow();
    expect(writes).toHaveLength(0);
  });
});
