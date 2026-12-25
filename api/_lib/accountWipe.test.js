import { describe, it, expect, vi } from 'vitest';
import { fakeDb as memDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
const { storagePath, sweepDeletedAccounts, wipeAccountData } = await import('./accountWipe.js');
import { signInAgeMs, RECENT_SIGN_IN_MS } from '../account.js';

const snap = (docs) => ({ docs });
function fakeDb({ chatOwners = [], userIds = [] }) {
  return {
    collection: (name) => ({
      select: () => ({
        get: async () => (name === 'mapr_chats' ? snap(chatOwners.map((o) => ({ data: () => ({ ownerUid: o }) }))) : snap(userIds.map((id) => ({ id })))),
      }),
    }),
  };
}
const authWith = (live) => ({ getUsers: async (ids) => ({ users: ids.filter((x) => live.includes(x.uid)).map((x) => ({ uid: x.uid })) }) });

describe('account wipe (App Store rule 5.1.1(v), owner 2026-11-23)', () => {
  it('reads a Storage path out of a download URL in this bucket only', () => {
    expect(storagePath('https://firebasestorage.googleapis.com/v0/b/bk/o/checkin_photos%2Flm%2Fu1_1.jpg?alt=media&token=t', 'bk')).toBe('checkin_photos/lm/u1_1.jpg');
    expect(storagePath('https://firebasestorage.googleapis.com/v0/b/other/o/x.jpg?alt=media', 'bk')).toBeNull();
    expect(storagePath('gs://bk/avatars/u1.jpg', 'bk')).toBe('avatars/u1.jpg');
    expect(storagePath(null, 'bk')).toBeNull();
  });

  it('the nightly sweep wipes only accounts that no longer exist', async () => {
    const wipe = vi.fn(async () => ({ errors: [] }));
    const db = fakeDb({ chatOwners: ['gone1', 'alive', 'gone1'], userIds: ['alive', 'gone2'] });
    const out = await sweepDeletedAccounts(db, authWith(['alive']), { wipe });
    expect(wipe.mock.calls.map((c) => c[1]).sort()).toEqual(['gone1', 'gone2']);
    expect(out).toMatchObject({ checked: 3, wiped: 2 });
  });

  it('never wipes on a broken lookup or when too many accounts look missing', async () => {
    const wipe = vi.fn(async () => ({ errors: [] }));
    const many = Array.from({ length: 40 }, (_, i) => `u${i}`);
    expect((await sweepDeletedAccounts(fakeDb({ userIds: many }), authWith([]), { wipe })).aborted).toBeTruthy();
    expect((await sweepDeletedAccounts(fakeDb({ userIds: many }), authWith(many.slice(0, 20)), { wipe })).aborted).toBeTruthy();
    expect(wipe).not.toHaveBeenCalled();
    const failing = { getUsers: async () => { throw new Error('down'); } };
    await expect(sweepDeletedAccounts(fakeDb({ userIds: ['a'] }), failing, { wipe })).rejects.toThrow('down');
    expect(wipe).not.toHaveBeenCalled();
  });

  it('the wipe endpoint needs a sign-in from the last 10 minutes', () => {
    const tok = (authTime) => ({ headers: { authorization: `Bearer x.${Buffer.from(JSON.stringify({ auth_time: authTime })).toString('base64url')}.y` } });
    const now = 1_800_000_000_000;
    expect(signInAgeMs(tok(now / 1000 - 60), now)).toBe(60_000);
    expect(signInAgeMs(tok(now / 1000 - 3600), now)).toBeGreaterThan(RECENT_SIGN_IN_MS);
    expect(signInAgeMs({ headers: {} }, now)).toBe(Infinity);
  });
});

describe('check-ins in the wipe: scrubbed for a real account, deleted for a guest (owner, 2026-12-03)', () => {
  const seed = (uid) =>
    memDb({
      [`checkins/${uid}_a`]: { userId: uid, userName: 'Ann', landmarkId: 'a', points: 100, photoURLs: ['x'], presence: { verified: true } },
      [`checkins/${uid}_a/proof/main`]: { uid, lat: 1, lng: 2 },
      [`checkins/${uid}_b`]: { userId: uid, userName: 'Ann', landmarkId: 'b', points: 0, payoutHeld: true, payoutHeldDay: '2026-11-3' },
      [`checkins/${uid}_b/proof/main`]: { uid, lat: 1, lng: 2 },
      'checkins/other_a': { userId: 'other', userName: 'Bo', landmarkId: 'a', points: 100 },
      'checkins/other_a/proof/main': { uid: 'other', lat: 3, lng: 4 },
      [`users/${uid}`]: { uid },
    });
  const opts = { tips: async () => [200, { tips: 0 }], follows: async () => {} };

  it("a guest's check-ins and their proof docs are deleted; nobody else's are touched", async () => {
    const db = seed('g');
    const out = await wipeAccountData(db, 'g', { ...opts, deleteCheckins: true });
    expect(out.errors).toEqual([]);
    expect(out.removed.checkins_deleted).toBe(2);
    expect(out.removed.checkins_scrubbed).toBeUndefined();
    for (const p of ['checkins/g_a', 'checkins/g_a/proof/main', 'checkins/g_b', 'checkins/g_b/proof/main', 'users/g']) expect(db.docs[p]).toBeUndefined();
    expect(db.docs['checkins/other_a']).toMatchObject({ userName: 'Bo', points: 100 });
    expect(db.docs['checkins/other_a/proof/main']).toBeDefined();
  });

  it("a real account's check-ins are still scrubbed, never deleted (proof docs go)", async () => {
    const db = seed('r');
    const out = await wipeAccountData(db, 'r', opts);
    expect(out.errors).toEqual([]);
    expect(out.removed.checkins_scrubbed).toBe(2);
    expect(out.removed.checkins_deleted).toBeUndefined();
    expect(db.docs['checkins/r_a']).toMatchObject({ userName: 'Deleted User', points: 100, photoURLs: [], photoURL: null });
    expect(db.docs['checkins/r_a'].presence).toBeUndefined();
    expect(db.docs['checkins/r_a/proof/main']).toBeUndefined();
    expect(db.docs['checkins/r_b']).toMatchObject({ userName: 'Deleted User', payoutHeld: true });
    expect(db.docs['checkins/other_a/proof/main']).toBeDefined();
  });
});

describe('streak day payout ledger in the wipe (security pass 8b)', () => {
  it("deletes the deleted member's ledger docs (solo and pair), nobody else's", async () => {
    const db = memDb({
      'streaks/ann_bo': { mode: 'dual', memberIds: ['ann', 'bo'] },
      'streak_day_payouts/ann_bo_2026-12-3': { streakId: 'ann_bo', dayId: '2026-12-3', memberIds: ['ann', 'bo'], mode: 'dual' },
      'streak_day_payouts/ann_2026-12-3': { streakId: 'ann', dayId: '2026-12-3', memberIds: ['ann'], mode: 'solo' },
      'streak_day_payouts/bo_cy_2026-12-3': { streakId: 'bo_cy', dayId: '2026-12-3', memberIds: ['bo', 'cy'], mode: 'dual' },
      'users/ann': { uid: 'ann' },
    });
    const out = await wipeAccountData(db, 'ann', { tips: async () => [200, { tips: 0 }], follows: async () => {} });
    expect(out.errors).toEqual([]);
    expect(out.removed.streak_day_payouts).toBe(2);
    expect(db.docs['streak_day_payouts/ann_bo_2026-12-3']).toBeUndefined();
    expect(db.docs['streak_day_payouts/ann_2026-12-3']).toBeUndefined();
    expect(db.docs['streak_day_payouts/bo_cy_2026-12-3']).toBeDefined();
  });
});

describe('city request in the wipe (2026-12-07)', () => {
  it("deletes the account's city_requests doc, nobody else's", async () => {
    const db = memDb({
      'city_requests/ann': { uid: 'ann', cityKey: 'austin-us', cityLabel: 'Austin' },
      'city_requests/bo': { uid: 'bo', cityKey: 'austin-us', cityLabel: 'Austin' },
      'users/ann': { uid: 'ann' },
    });
    const out = await wipeAccountData(db, 'ann', { tips: async () => [200, { tips: 0 }], follows: async () => {} });
    expect(out.errors).toEqual([]);
    expect(db.docs['city_requests/ann']).toBeUndefined();
    expect(db.docs['city_requests/bo']).toBeDefined();
  });
});

describe('city quizzes in the wipe (owner, 2026-12-25)', () => {
  it("deletes the account's trivia rounds and slot progress, nobody else's", async () => {
    const db = memDb({
      'trivia_rounds/ann_r1': { userId: 'ann', cityId: 'park-city', qids: ['q1'], answers: {} },
      'trivia_rounds/bo_r2': { userId: 'bo', cityId: 'park-city', qids: ['q1'], answers: {} },
      'trivia_progress/ann_park-city': { userId: 'ann', cityId: 'park-city', slots: { 1: { best: 40 } } },
      'trivia_progress/bo_park-city': { userId: 'bo', cityId: 'park-city', slots: { 1: { best: 90 } } },
      'users/ann': { uid: 'ann' },
    });
    const out = await wipeAccountData(db, 'ann', { tips: async () => [200, { tips: 0 }], follows: async () => {} });
    expect(out.errors).toEqual([]);
    expect(db.docs['trivia_rounds/ann_r1']).toBeUndefined();
    expect(db.docs['trivia_progress/ann_park-city']).toBeUndefined();
    expect(db.docs['trivia_rounds/bo_r2']).toBeDefined();
    expect(db.docs['trivia_progress/bo_park-city']).toBeDefined();
  });
});

describe('Storage in the wipe: a big data export (account_exports/{uid}/, 2026-12-15)', () => {
  it("deletes the account's export folder, nobody else's", async () => {
    const files = new Set(['account_exports/ann/landmark-hunters-export-2026-12-15.json', 'account_exports/bo/landmark-hunters-export-2026-12-15.json']);
    const file = (name) => ({ name, delete: async () => files.delete(name) });
    const bucket = {
      name: 'bk',
      file,
      getFiles: async ({ prefix, matchGlob }) => [matchGlob ? [] : [...files].filter((f) => f.startsWith(prefix)).map(file)],
    };
    const db = memDb({ 'users/ann': { uid: 'ann' } });
    const out = await wipeAccountData(db, 'ann', { bucket, tips: async () => [200, { tips: 0 }], follows: async () => {} });
    expect(out.errors).toEqual([]);
    expect([...files]).toEqual(['account_exports/bo/landmark-hunters-export-2026-12-15.json']);
  });
});

describe('Storage in the wipe: PDF DROPPER uploads (guide_uploads/{uid}/, owner, 2026-12-25)', () => {
  it("deletes the account's unpublished guide uploads, nobody else's, and never a published guide", async () => {
    const files = new Set(['guide_uploads/ann/up1.pdf', 'guide_uploads/bo/up2.pdf', 'guides/miami/g_abc12345.pdf']);
    const file = (name) => ({ name, delete: async () => files.delete(name) });
    const bucket = {
      name: 'bk',
      file,
      getFiles: async ({ prefix, matchGlob }) => [matchGlob ? [] : [...files].filter((f) => f.startsWith(prefix)).map(file)],
    };
    const db = memDb({ 'users/ann': { uid: 'ann' } });
    const out = await wipeAccountData(db, 'ann', { bucket, tips: async () => [200, { tips: 0 }], follows: async () => {} });
    expect(out.errors).toEqual([]);
    expect([...files].sort()).toEqual(['guide_uploads/bo/up2.pdf', 'guides/miami/g_abc12345.pdf']);
  });
});
