// "Export my data" (api/account-export.js, owner 2026-12-15): the file holds
// the signed-in account's own data and nobody else's. Two accounts are
// seeded side by side; Ann's export must carry Ann's docs, and Bob shows up
// only as a uid (and public username) in the few places a person is named:
// follows, friends, blocks, trip and streak partners, tags.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
let account = null;
let db = null;
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => account }));
let bucket = null;
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => bucket }));
const { default: handler, EXPORTS_PER_DAY, EXPORT_LINK_TYPE } = await import('./account-export.js');
const { buildAccountExport, OWNED_DATA: exportOwned, MAX_INLINE_BYTES, LINK_TTL_MS } = await import('./_lib/accountExport.js');
import { readFileSync } from 'node:fs';
const { OWNED_DATA: wipeOwned } = await import('./_lib/accountWipe.js');
const owned = await import('./_lib/ownedData.js');
const { resetRateLimitsForTests } = await import('./_lib/rateLimit.js');
const { resetGlobalCacheForTests } = await import('./_lib/usageQuota.js');

const ANN = 'uidAnn';
const BOB = 'uidBob';
const SECRET = 'BOBSECRET';
const ts = (iso) => ({ toMillis: () => Date.parse(iso) });

function seed() {
  return fakeDb({
    // Ann
    [`users/${ANN}`]: { uid: ANN, username: 'ann', displayName: 'Ann', pushTokens: ['annToken1'], createdAt: ts('2026-01-02T03:04:05.000Z') },
    [`users/${ANN}/private/main`]: { email: 'ann@example.com', homeAddress: '1 Ann St', pushTokens: ['annToken2'] },
    [`users/${ANN}/favorites/miami__vizcaya`]: { region: 'miami', id: 'vizcaya', name: 'Vizcaya' },
    [`users/${ANN}/taste_history/h1`]: { note: 'a taste note' },
    'usernames/ann': { uid: ANN },
    [`checkins/${ANN}_a`]: { userId: ANN, userName: 'Ann', landmarkId: 'a', points: 100, createdAt: ts('2026-02-01T00:00:00.000Z') },
    [`checkins/${ANN}_a/proof/main`]: { uid: ANN, lat: 1, lng: 2, accuracy: 5, fixAtMs: 9, mocked: false },
    [`reviews/${ANN}_a`]: { userId: ANN, landmarkId: 'a', comment: 'Ann liked it', reportedBy: [BOB], tagged: [{ uid: BOB, name: 'Bob' }] },
    [`reviews/${ANN}_a/replies/r1`]: { uid: BOB, userName: SECRET, text: `${SECRET} reply` },
    [`reviews/${ANN}_a/replies/r2`]: { uid: ANN, userName: 'Ann', text: 'thanks' },
    [`reviews/${BOB}_b/replies/r3`]: { uid: ANN, userName: 'Ann', text: 'Ann on a rating of Bob' },
    'group_trips/t1': { ownerUid: BOB, memberUids: [BOB, ANN], memberNames: { [BOB]: SECRET, [ANN]: 'Ann' }, invitedUids: ['uidCy'], invitedNames: { uidCy: 'Cy' }, name: 'Lisbon', landmarkIds: ['a'] },
    [`group_trips/t1/live_locations/${ANN}`]: { uid: ANN, lat: 1, lng: 2 },
    [`group_trips/t1/live_locations/${BOB}`]: { uid: BOB, lat: 9, lng: 9, name: SECRET },
    'mapr_chats/c1': { ownerUid: ANN, memberUids: [ANN], projectId: null, title: 'Ann chat', messagesJson: JSON.stringify([{ role: 'user', text: 'coffee near me' }]), archivedUids: [ANN] },
    'mapr_chats/c2': { ownerUid: BOB, memberUids: [BOB, ANN], projectId: 'p1', title: `${SECRET} title`, messagesJson: JSON.stringify([{ role: 'user', text: SECRET }]) },
    'mapr_projects/p1': { ownerUid: BOB, memberUids: [BOB, ANN], memberNames: { [BOB]: SECRET }, name: 'Weekend', instructions: `${SECRET} instructions` },
    [`streaks/${ANN}_${BOB}`]: { mode: 'dual', memberIds: [ANN, BOB], memberNames: { [BOB]: SECRET }, count: 3 },
    [`streaks/${ANN}_${BOB}/days/d1`]: { scores: { [BOB]: SECRET } },
    [`streaks/${ANN}_${BOB}/days/d1/entries/${ANN}`]: { uid: ANN, ratings: { a: 1 } },
    [`streaks/${ANN}_${BOB}/days/d1/entries/${BOB}`]: { uid: BOB, guesses: SECRET },
    [`streak_day_payouts/${ANN}_${BOB}_d1`]: { streakId: `${ANN}_${BOB}`, dayId: 'd1', memberIds: [ANN, BOB] },
    [`follows/${ANN}_${BOB}`]: { followerUid: ANN, followeeUid: BOB, createdAt: ts('2026-03-01T00:00:00.000Z') },
    [`follows/${BOB}_${ANN}`]: { followerUid: BOB, followeeUid: ANN },
    [`friend_edges/${ANN}_${BOB}`]: { owner: ANN, friend: BOB, friendName: SECRET },
    [`friend_edges/${BOB}_${ANN}`]: { owner: BOB, friend: ANN, friendName: 'Ann' },
    [`friend_requests/${BOB}_${ANN}`]: { from: BOB, fromName: SECRET, to: ANN, toName: 'Ann', status: 'accepted' },
    // Bob blocked Ann: never in her file (it would say who blocked her).
    [`blocks/${BOB}_${ANN}`]: { blockerUid: BOB, blockedUid: ANN, blockedName: 'Ann' },
    [`blocks/${ANN}_uidCy`]: { blockerUid: ANN, blockedUid: 'uidCy', blockedName: 'Cy' },
    'notifications/n1': { uid: ANN, fromUid: BOB, type: 'rating_tag', message: 'You were tagged.' },
    'leaderboard_entries/e1': { userId: ANN, points: 100 },
    [`checkin_payouts/${ANN}`]: { total: 100 },
    [`entitlements/${ANN}`]: { pro: false },
    [`mapr_neighbors/${ANN}`]: { global: [BOB] },
    [`photo_bonus_days/${ANN}_2026-12-1`]: { count: 1 },
    [`follow_alerted/${ANN}_${BOB}`]: { at: 1 },
    [`tips/${ANN}_a`]: { authorUid: ANN, text: 'Ann tip' },
    [`tip_reactions/${ANN}_${BOB}_b`]: { uid: ANN, tipId: `${BOB}_b`, helpful: true },
    'custom_landmarks/l1': { createdBy: ANN, name: 'Ann spot', reportedBy: [BOB, 'uidCy'] },
    'photo_hashes/h1': { uid: ANN },
    'referral_phones/p1': { uid: ANN },
    // Bob, everywhere Ann has something
    [`users/${BOB}`]: { uid: BOB, username: 'bob', bio: `${SECRET} bio`, pushTokens: ['bobToken'] },
    [`users/${BOB}/private/main`]: { email: `${SECRET}@example.com` },
    'usernames/bob': { uid: BOB },
    [`checkins/${BOB}_a`]: { userId: BOB, userName: SECRET, landmarkId: 'a' },
    [`reviews/${BOB}_b`]: { userId: BOB, landmarkId: 'b', landmarkName: 'Bee Hall', comment: `${SECRET} review` },
    'mapr_chats/c3': { ownerUid: BOB, memberUids: [BOB], title: SECRET, messagesJson: '[]' },
    'notifications/n2': { uid: BOB, message: SECRET },
    'leaderboard_entries/e2': { userId: BOB, userName: SECRET },
    [`checkin_payouts/${BOB}`]: { total: SECRET },
    [`photo_bonus_days/${BOB}_2026-12-1`]: { note: SECRET },
    [`tips/${BOB}_b`]: { authorUid: BOB, text: SECRET },
    [`mapr_neighbors/${BOB}`]: { global: [ANN], note: SECRET },
    'custom_landmarks/l2': { createdBy: BOB, name: SECRET, reportedBy: [ANN] },
    [`tip_reactions/${BOB}_${ANN}_a`]: { uid: BOB, tipId: `${ANN}_a`, note: SECRET },
    'group_trips/t2': { ownerUid: BOB, memberUids: [BOB], name: SECRET, invitedUids: [] },
    'mapr_projects/p2': { ownerUid: BOB, memberUids: [BOB], name: SECRET, instructions: SECRET },
  });
}

// Every place Bob's uid may appear in Ann's file: a person named by uid.
const ALLOWED_BOB_PATHS = new Set([
  'follows.following[].uid',
  'follows.followers[].uid',
  'friends[].uid',
  'friend_requests.received[].from.uid',
  'group_trips[].otherMembers[].uid',
  'mapr_projects[].otherMembers[].uid',
  'streaks[]._id',
  'streaks[].partners[].uid',
  'streak_day_payouts[]._id',
  'streak_day_payouts[].streakId',
  'ratings[].tagged[].uid',
  'notifications[].fromUid',
  'tip_reactions[]._id',
  'tip_reactions[].tipId',
]);

function pathsWith(value, needle, path = '', out = []) {
  if (typeof value === 'string') {
    if (value.includes(needle)) out.push(path);
  } else if (Array.isArray(value)) value.forEach((v) => pathsWith(v, needle, `${path}[]`, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k.includes(needle)) out.push(`${path}{key ${k}}`);
      pathsWith(v, needle, path ? `${path}.${k}` : k, out);
    }
  }
  return out;
}

const call = async (method = 'GET', extraHeaders = {}) => {
  const headers = {};
  const res = {
    setHeader: (k, v) => {
      headers[k.toLowerCase()] = v;
    },
    status: vi.fn(() => res),
    json: vi.fn(() => res),
    send: vi.fn(() => res),
    end: vi.fn(() => res),
  };
  await handler({ method, headers: { authorization: 'Bearer t', ...extraHeaders } }, res);
  const sent = res.send.mock.calls[0]?.[0];
  return { code: res.status.mock.calls[0]?.[0], headers, raw: sent, body: sent ? JSON.parse(sent) : res.json.mock.calls[0]?.[0] };
};

// A Storage bucket in memory: files by path, with what save and
// getSignedUrl were given.
function fakeBucket(initial = []) {
  const files = new Map(initial.map((p) => [p, { saved: 'old' }]));
  const file = (name) => ({
    name,
    save: vi.fn(async (data, opts) => files.set(name, { saved: data, opts })),
    delete: vi.fn(async () => files.delete(name)),
    getSignedUrl: vi.fn(async (opts) => {
      files.get(name).signed = opts;
      return [`https://storage.example/${name}?sig=1`];
    }),
  });
  return { files, file, getFiles: async ({ prefix }) => [[...files.keys()].filter((k) => k.startsWith(prefix)).map(file)] };
}

beforeEach(() => {
  account = { uid: ANN, isAnonymous: false };
  bucket = null;
  db = seed();
  resetRateLimitsForTests();
  resetGlobalCacheForTests();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe("export holds only the caller's data", () => {
  it("carries Ann's docs, with Timestamps as ISO strings", async () => {
    const out = await buildAccountExport(db, ANN, { now: new Date('2026-12-15T12:00:00Z') });
    expect(out).toMatchObject({ format: 'landmark-hunters-export', uid: ANN, exportedAt: '2026-12-15T12:00:00.000Z' });
    expect(out.profile).toMatchObject({ _id: ANN, username: 'ann', createdAt: '2026-01-02T03:04:05.000Z' });
    const subs = out.profile._subcollections;
    expect(subs.private[0]).toMatchObject({ _id: 'main', email: 'ann@example.com', homeAddress: '1 Ann St' });
    expect(subs.favorites[0]).toMatchObject({ name: 'Vizcaya' });
    expect(subs.taste_history).toEqual([{ _id: 'h1', note: 'a taste note' }]);
    expect(out.username).toEqual({ _id: 'ann', uid: ANN });
    expect(out.checkins).toEqual([expect.objectContaining({ _id: `${ANN}_a`, points: 100, createdAt: '2026-02-01T00:00:00.000Z', proof: [{ _id: 'main', lat: 1, lng: 2, accuracy: 5, fixAtMs: 9 }] })]);
    expect(out.ratings).toEqual([expect.objectContaining({ comment: 'Ann liked it', reportCount: 1, repliesFromOthers: 1, yourReplies: [expect.objectContaining({ text: 'thanks' })] })]);
    expect(out.ratings[0].reportedBy).toBeUndefined();
    expect(out.ratingReplies).toEqual([expect.objectContaining({ text: 'Ann on a rating of Bob', landmarkId: 'b', landmarkName: 'Bee Hall' })]);
    expect(out.group_trips).toEqual([expect.objectContaining({ name: 'Lisbon', youOwnIt: false, otherMembers: [{ uid: BOB, username: 'bob' }], yourLiveLocation: expect.objectContaining({ lat: 1 }) })]);
    expect(out.mapr_chats).toEqual([expect.objectContaining({ _id: 'c1', title: 'Ann chat', archived: true, messages: [{ role: 'user', text: 'coffee near me' }] })]);
    expect(out.mapr_chats_others_own).toBe(1);
    expect(out.mapr_projects).toEqual([{ _id: 'p1', name: 'Weekend', youOwnIt: false, otherMembers: [{ uid: BOB, username: 'bob' }] }]);
    expect(out.streaks[0]).toMatchObject({ count: 3, partners: [{ uid: BOB, username: 'bob' }], yourDays: [expect.objectContaining({ dayId: 'd1', ratings: { a: 1 } })] });
    expect(out.streak_day_payouts).toHaveLength(1);
    expect(out.follows.following).toEqual([{ uid: BOB, username: 'bob', since: '2026-03-01T00:00:00.000Z' }]);
    expect(out.follows.followers).toEqual([{ uid: BOB, username: 'bob', since: null }]);
    expect(out.friends).toEqual([{ uid: BOB, username: 'bob', since: null }]);
    expect(out.friend_requests.received).toEqual([{ from: { uid: BOB, username: 'bob' }, status: 'accepted', createdAt: null }]);
    expect(out.blocked).toEqual([{ uid: 'uidCy', username: null, since: null }]);
    expect(out.notifications).toHaveLength(1);
    expect(out.leaderboard_entries).toEqual([{ _id: 'e1', userId: ANN, points: 100 }]);
    expect(out.checkin_payouts).toEqual({ _id: ANN, total: 100 });
    expect(out.entitlements).toEqual({ _id: ANN, pro: false });
    expect(out.photo_bonus_days).toEqual([{ _id: `${ANN}_2026-12-1`, count: 1 }]);
    expect(out.tips).toEqual([expect.objectContaining({ text: 'Ann tip' })]);
    // Who reported Ann's landmark is a count, never their uids.
    expect(out.custom_landmarks).toEqual([{ _id: 'l1', createdBy: ANN, name: 'Ann spot', reportCount: 2 }]);
    expect(out.tip_reactions).toHaveLength(1);
    expect(out.group_trips).toHaveLength(1);
    expect(out.mapr_projects).toHaveLength(1);
    expect(out.reputation_scores).toBeUndefined();
  });

  it("has nothing of Bob's: his uid only where a person is named, and none of his data", async () => {
    const out = await buildAccountExport(db, ANN);
    const json = JSON.stringify(out);
    expect(json).not.toContain(SECRET);
    const found = pathsWith(out, BOB);
    expect(new Set(found).size).toBe(ALLOWED_BOB_PATHS.size); // the scan sees every named spot
    for (const p of found) expect(ALLOWED_BOB_PATHS, `Bob's uid at ${p}`).toContain(p);
    // Who blocked Ann, Bob's copy of the friendship, and other people lists stay out.
    expect(out.blocks).toBeUndefined();
    expect(out.friend_edges).toBeUndefined();
    expect(out.mapr_neighbors).toBeUndefined();
    expect(out.follow_alerted).toBeUndefined();
  });

  it('leaves out push tokens and server-only anti-fraud data', async () => {
    const json = JSON.stringify(await buildAccountExport(db, ANN));
    for (const s of ['annToken1', 'annToken2', 'pushTokens', 'mocked', 'photo_hashes', 'referral_phones']) expect(json).not.toContain(s);
  });

  it("a replies lookup that fails (index still building) leaves those out and says so, instead of no file", async () => {
    const group = db.collectionGroup;
    db.collectionGroup = () => ({ where: () => ({ get: async () => Promise.reject(new Error('FAILED_PRECONDITION')) }) });
    const out = await buildAccountExport(db, ANN);
    db.collectionGroup = group;
    expect(out.ratingReplies).toEqual([]);
    expect(out.leftOut.join(' ')).toMatch(/Your replies couldn't be read/);
    expect(out.ratings).toEqual([expect.objectContaining({ yourReplies: [], repliesFromOthers: 1 })]);
  });
});

describe('export and wipe share one owned-data list', () => {
  it('both import the same list from ownedData.js', () => {
    expect(wipeOwned).toBe(owned.OWNED_DATA);
    expect(exportOwned).toBe(owned.OWNED_DATA);
  });

  it('every collection on the list is exported, or skipped with a reason', async () => {
    const { BY_ID, BY_FIELD, BY_ID_PREFIX } = owned.OWNED_DATA;
    const docs = {};
    BY_ID.forEach((c) => (docs[`${c}/${ANN}`] = { x: 1 }));
    BY_FIELD.forEach(([c, f], i) => (docs[`${c}/doc${i}`] = { [f]: ANN }));
    BY_ID_PREFIX.forEach((c) => (docs[`${c}/${ANN}_1`] = { x: 1 }));
    const out = await buildAccountExport(fakeDb(docs), ANN);
    const PEOPLE = { 'friend_edges.owner': out.friends, 'friend_requests.from': out.friend_requests.sent, 'friend_requests.to': out.friend_requests.received, 'blocks.blockerUid': out.blocked };
    for (const c of BY_ID) {
      if (owned.EXPORT_SKIP[c]) expect(out[c], c).toBeUndefined();
      else expect(out[c], c).toMatchObject({ _id: ANN });
    }
    for (const [c, f] of BY_FIELD) {
      const key = `${c}.${f}`;
      if (owned.EXPORT_SKIP[key]) continue;
      expect(PEOPLE[key] || out[c], key).toHaveLength(1);
    }
    for (const c of BY_ID_PREFIX) {
      if (owned.EXPORT_SKIP[c]) expect(out[c], c).toBeUndefined();
      else expect(out[c], c).toHaveLength(1);
    }
    for (const why of Object.values(owned.EXPORT_SKIP)) expect(why.length).toBeGreaterThan(10);
  });
});

// The collections the wipe handles step by step (accountWipe.js), not
// through the shared list: each must reach the export too, and be gone
// (or scrubbed) after the wipe. [path, doc] for Ann, and the export key.
const STEP_BY_STEP = [
  [`users/${ANN}`, { username: 'ann' }, 'profile'],
  ['usernames/ann', { uid: ANN }, 'username'],
  [`checkins/${ANN}_a`, { userId: ANN, userName: 'Ann' }, 'checkins'],
  [`reviews/${ANN}_a`, { userId: ANN }, 'ratings'],
  [`streaks/${ANN}`, { mode: 'solo', memberIds: [ANN] }, 'streaks'],
  [`streak_day_payouts/${ANN}_d1`, { memberIds: [ANN] }, 'streak_day_payouts'],
  ['group_trips/t9', { ownerUid: ANN, memberUids: [ANN] }, 'group_trips'],
  ['mapr_chats/c9', { ownerUid: ANN, memberUids: [ANN], messagesJson: '[]' }, 'mapr_chats'],
  ['mapr_projects/p9', { ownerUid: ANN, memberUids: [ANN] }, 'mapr_projects'],
  ['custom_landmarks/l9', { createdBy: ANN }, 'custom_landmarks'],
  [`tips/${ANN}_a`, { authorUid: ANN }, 'tips'],
  [`follows/${ANN}_x`, { followerUid: ANN, followeeUid: 'x' }, 'follows.following'],
];

describe('the collections the wipe handles step by step', () => {
  it('are all in the export, and all gone (check-ins scrubbed) after the wipe', async () => {
    const docs = Object.fromEntries(STEP_BY_STEP.map(([p, d]) => [p, d]));
    const out = await buildAccountExport(fakeDb(docs), ANN);
    for (const [, , key] of STEP_BY_STEP) {
      const v = key.split('.').reduce((o, k) => o?.[k], out);
      expect(Array.isArray(v) ? v.length : v, key).toBeTruthy();
    }
    const wiped = fakeDb(docs);
    const { wipeAccountData } = await import('./_lib/accountWipe.js');
    const { deleteMyFollows } = await import('./_lib/follows.js');
    const r = await wipeAccountData(wiped, ANN, { tips: async (d) => {
      await d.collection('tips').doc(`${ANN}_a`).delete();
      return [200, { tips: 1 }];
    }, follows: deleteMyFollows });
    expect(r.errors).toEqual([]);
    for (const [p] of STEP_BY_STEP) {
      if (p.startsWith('checkins/')) expect(wiped.docs[p]).toMatchObject({ userName: 'Deleted User' });
      else expect(wiped.docs[p], p).toBeUndefined();
    }
  });
});

describe('api/account-export', () => {
  it('signed out: 401, no data', async () => {
    account = null;
    const r = await call();
    expect(r.code).toBe(401);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('only GET', async () => {
    expect((await call('POST')).code).toBe(405);
  });

  it('sends a dated JSON file, never cached', async () => {
    const r = await call();
    expect(r.code).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="landmark-hunters-export-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({ uid: ANN, profile: { username: 'ann' } });
    // Compact: no indent.
    expect(r.raw).not.toMatch(/\n/);
  });

  it('from the iPhone app (cross-origin), the file name header is readable', async () => {
    const r = await call('GET', { origin: 'capacitor://localhost' });
    expect(r.headers['access-control-expose-headers']).toBe('Content-Disposition');
  });

  it('a failed export gives back its count: 3 more still work the same day', async () => {
    const collection = db.collection;
    db.collection = (name) => {
      if (name === 'checkins') throw new Error('down');
      return collection(name);
    };
    expect((await call()).code).toBe(500);
    db.collection = collection;
    for (let i = 0; i < EXPORTS_PER_DAY; i++) expect((await call()).code).toBe(200);
    expect((await call()).code).toBe(429);
    resetRateLimitsForTests();
    expect((await call()).code).toBe(429); // the shared daily count too
  });

  it(`${EXPORTS_PER_DAY} a day per account; the next is refused`, async () => {
    for (let i = 0; i < EXPORTS_PER_DAY; i++) expect((await call()).code).toBe(200);
    const r = await call();
    expect(r.code).toBe(429);
    expect(r.body.error).toMatch(/Try again tomorrow/);
  });

  it('the shared daily quota holds across instances too (in-memory limiter reset)', async () => {
    for (let i = 0; i < EXPORTS_PER_DAY; i++) {
      resetRateLimitsForTests();
      expect((await call()).code).toBe(200);
    }
    resetRateLimitsForTests();
    expect((await call()).code).toBe(429);
    // Another account has its own allowance.
    account = { uid: BOB, isAnonymous: false };
    expect((await call()).code).toBe(200);
  });

  it('a failed read is a 500, not a partial file', async () => {
    const collection = db.collection;
    db.collection = (name) => {
      if (name === 'checkins') throw new Error('down');
      return collection(name);
    };
    const r = await call();
    expect(r.code).toBe(500);
    expect(r.body.error).toMatch(/Try again/);
  });
});

describe('a file too big for one response (Vercel caps it at 4.5 MB)', () => {
  const makeBig = () => {
    db.docs['mapr_chats/c1'].messagesJson = JSON.stringify([{ role: 'user', text: 'x'.repeat(MAX_INLINE_BYTES) }]);
  };

  it('goes to Storage under account_exports/{uid}/ and the answer is a 15-minute signed link', async () => {
    makeBig();
    bucket = fakeBucket([`account_exports/${ANN}/landmark-hunters-export-2026-01-01.json`, `account_exports/${BOB}/keep.json`]);
    const before = Date.now();
    const r = await call();
    expect(r.code).toBe(200);
    expect(r.headers['content-type']).toMatch(new RegExp(`^${EXPORT_LINK_TYPE.replace(/[.+]/g, '\\$&')}`));
    expect(r.headers['content-disposition']).toBeUndefined();
    expect(r.headers['cache-control']).toBe('no-store');
    const name = r.body.filename;
    expect(name).toMatch(/^landmark-hunters-export-\d{4}-\d{2}-\d{2}\.json$/);
    expect(r.body.url).toBe(`https://storage.example/account_exports/${ANN}/${name}?sig=1`);
    const saved = bucket.files.get(`account_exports/${ANN}/${name}`);
    expect(JSON.parse(saved.saved)).toMatchObject({ uid: ANN, mapr_chats: [expect.objectContaining({ _id: 'c1' })] });
    expect(saved.opts).toMatchObject({ contentType: expect.stringMatching(/^application\/json/), resumable: false });
    expect(saved.signed).toMatchObject({ version: 'v4', action: 'read', responseDisposition: `attachment; filename="${name}"` });
    expect(saved.signed.expires - before).toBeGreaterThanOrEqual(LINK_TTL_MS - 1000);
    expect(saved.signed.expires - before).toBeLessThanOrEqual(LINK_TTL_MS + 5000);
    // The last big export is replaced; nobody else's folder is touched.
    expect(bucket.files.has(`account_exports/${ANN}/landmark-hunters-export-2026-01-01.json`)).toBe(false);
    expect(bucket.files.has(`account_exports/${BOB}/keep.json`)).toBe(true);
  });

  it('with no bucket configured: a 500, not a response Vercel would refuse', async () => {
    makeBig();
    expect((await call()).code).toBe(500);
  });

  it('a normal-size export never touches Storage', async () => {
    bucket = fakeBucket();
    expect((await call()).headers['content-type']).toMatch(/^application\/json/);
    expect(bucket.files.size).toBe(0);
  });

  it("the app knows the link's content type", () => {
    expect(readFileSync(new URL('../src/lib/exportData.js', import.meta.url), 'utf8')).toContain(`'${EXPORT_LINK_TYPE}'`);
  });

  it('storage.rules lets no client read or write account_exports (signed link only)', () => {
    const rules = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8');
    const block = /match \/account_exports\/\{uid\}\/\{fileName\} \{([^}]*)\}/.exec(rules);
    expect(block).not.toBeNull();
    expect(block[1].replace(/\/\/.*$/gm, '').trim()).toBe('allow read, write: if false;');
  });
});
