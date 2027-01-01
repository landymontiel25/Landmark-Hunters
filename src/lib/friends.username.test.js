import { describe, it, expect, vi, beforeEach } from 'vitest';

// claimUsername's 30-day rule (Edit Profile, owner 2026-12-08) and the new
// @handle shape: letters, numbers, _ and ., 3 to 30.
const state = vi.hoisted(() => ({ docs: {}, writes: [] }));
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./reviews', () => ({ syncMyReviewVisibility: async () => {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  getDoc: async (ref) => ({ exists: () => !!state.docs[ref.path], data: () => state.docs[ref.path] }),
  runTransaction: async (_db, fn) =>
    fn({
      get: async (ref) => ({ exists: () => !!state.docs[ref.path], data: () => state.docs[ref.path] }),
      set: (ref, data) => state.writes.push({ op: 'set', path: ref.path, data }),
      delete: (ref) => state.writes.push({ op: 'delete', path: ref.path }),
    }),
  serverTimestamp: () => 'ts',
}));
const {
  claimUsername,
  usernameProblem,
  usernameUnlockDate,
  usernameVariations,
  isUsernameAvailable,
  suggestUsernames,
  USERNAME_RE,
} = await import('./friends.js');

const DAY = 24 * 60 * 60 * 1000;
const me = { uid: 'u1', email: 'a@b.co', displayName: 'Ann From Google' };
const userWrite = () => state.writes.find((w) => w.path === 'users/u1' && w.op === 'set')?.data;

beforeEach(() => {
  state.docs = {};
  state.writes = [];
});

describe('username shape', () => {
  it('takes letters, numbers, _ and . from 3 to 30 characters', () => {
    expect(USERNAME_RE.test('ann.lee_9')).toBe(true);
    expect(USERNAME_RE.test('a'.repeat(30))).toBe(true);
    expect(USERNAME_RE.test('a'.repeat(31))).toBe(false);
    expect(USERNAME_RE.test('ab')).toBe(false);
    expect(USERNAME_RE.test('Ann')).toBe(false);
    expect(USERNAME_RE.test('ann-lee')).toBe(false);
  });

  it('turns down dots at the ends, two in a row, and reserved ids', () => {
    expect(usernameProblem('ann.lee')).toBe('');
    expect(usernameProblem('.ann')).toMatch(/dot/);
    expect(usernameProblem('ann.')).toMatch(/dot/);
    expect(usernameProblem('ann..lee')).toMatch(/two dots/);
    expect(usernameProblem('__ann__')).toMatch(/reserved/);
  });

  it('turns down a handle with a slur, profanity or threat in it, squeezed or split (docs/moderation.md)', () => {
    for (const bad of ['fuckface', 'big_shit', 'f.u.c.k.er', 'n1gger', 'killyourself', 'ilovenigga', 'bigfuckguy', 'shitlord']) expect(usernameProblem(bad)).toMatch(/different username/);
    for (const ok of ['peacock_fan', 'therapist', 'dickens.reader', 'pornthip', 'scunthorpe_fan', 'yamashita']) expect(usernameProblem(ok)).toBe('');
  });
});

describe('claimUsername, once every 30 days', () => {
  it('a first handle is free and starts no clock', async () => {
    state.docs['users/u1'] = { uid: 'u1' };
    expect(await claimUsername(me, 'ann.lee')).toBe('ann.lee');
    expect(userWrite()).toMatchObject({ username: 'ann.lee', displayName: 'Ann From Google' });
    expect(userWrite()).not.toHaveProperty('usernameChangedAt');
  });

  it('a change stamps usernameChangedAt and frees the old name', async () => {
    state.docs['users/u1'] = { uid: 'u1', username: 'ann', displayName: 'Ann' };
    await claimUsername(me, 'ann.lee');
    expect(userWrite().usernameChangedAt).toBe('ts');
    // The name set in Edit Profile stays.
    expect(userWrite()).not.toHaveProperty('displayName');
    expect(state.writes).toContainEqual({ op: 'delete', path: 'usernames/ann' });
  });

  it('refuses a second change inside 30 days, naming the date', async () => {
    const at = Date.now() - 5 * DAY;
    state.docs['users/u1'] = { uid: 'u1', username: 'ann', usernameChangedAt: { toMillis: () => at } };
    const err = await claimUsername(me, 'ann.lee').catch((e) => e);
    expect(err.userMessage).toMatch(/^You can change this again on /);
    expect(state.writes).toHaveLength(0);
  });

  it('allows it again after 30 days', async () => {
    const at = Date.now() - 31 * DAY;
    state.docs['users/u1'] = { uid: 'u1', username: 'ann', usernameChangedAt: { toMillis: () => at } };
    expect(await claimUsername(me, 'ann.lee')).toBe('ann.lee');
    expect(userWrite().usernameChangedAt).toBe('ts');
  });

  it('re-saving the same handle is not a change', async () => {
    const at = Date.now() - DAY;
    state.docs['users/u1'] = { uid: 'u1', username: 'ann', usernameChangedAt: { toMillis: () => at } };
    expect(await claimUsername(me, '@Ann')).toBe('ann');
    expect(userWrite()).not.toHaveProperty('usernameChangedAt');
  });

  it("refuses a name someone else holds", async () => {
    state.docs['usernames/bob'] = { uid: 'u2' };
    const err = await claimUsername(me, 'bob').catch((e) => e);
    expect(err.userMessage).toBe('That username is already taken.');
  });
});

describe('usernameUnlockDate', () => {
  it('is null with no handle, no stamp, or a stamp over 30 days old', () => {
    expect(usernameUnlockDate({})).toBeNull();
    expect(usernameUnlockDate({ username: 'ann' })).toBeNull();
    expect(usernameUnlockDate({ username: 'ann', usernameChangedAt: { toMillis: () => Date.now() - 40 * DAY } })).toBeNull();
  });

  it('is 30 days after the last change while that is still ahead', () => {
    const at = Date.UTC(2026, 11, 1);
    const unlock = usernameUnlockDate({ username: 'ann', usernameChangedAt: { toMillis: () => at } }, Date.UTC(2026, 11, 8));
    expect(unlock.getTime()).toBe(at + 30 * DAY);
  });
});

describe('availability and variations', () => {
  it('a name is free when unclaimed or already yours', async () => {
    state.docs['usernames/mine'] = { uid: 'u1' };
    state.docs['usernames/theirs'] = { uid: 'u2' };
    expect(await isUsernameAvailable('new.one', 'u1')).toBe(true);
    expect(await isUsernameAvailable('mine', 'u1')).toBe(true);
    expect(await isUsernameAvailable('theirs', 'u1')).toBe(false);
  });

  it('variations are valid handles other than the taken one', () => {
    const list = usernameVariations('ann', 12345);
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const v of list) {
      expect(usernameProblem(v)).toBe('');
      expect(v).not.toBe('ann');
    }
  });

  it('suggests three free ones, skipping any that are taken', async () => {
    state.docs['usernames/ann_'] = { uid: 'u2' };
    const picks = await suggestUsernames('ann', 'u1', 3);
    expect(picks).toHaveLength(3);
    expect(picks).not.toContain('ann_');
  });
});
