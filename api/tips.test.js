import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue } from './_lib/fakeDb.testutil.js';

let db;
let caller;

vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => null }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));
const alertSpy = vi.hoisted(() => vi.fn(async () => true));
vi.mock('./_lib/alert.js', () => ({ sendAlert: (...a) => alertSpy(...a) }));
vi.mock('../src/data/regions.js', () => ({ canonicalRegionId: (r) => (r === 'coralgables' ? 'miami' : r), canonicalLandmarkId: (id) => (id === 'old-bell' ? 'bell' : id) }));

const { default: handler, reportTip } = await import('./tips.js');

const call = async (method, { query = {}, body = {} } = {}) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, headers: {}, query, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const tip = (authorUid, o = {}) => ({ authorUid, authorName: authorUid, landmarkId: 'bell', region: 'philly', text: `Tip from ${authorUid}.`, tags: [], status: 'live', hidden: false, reportCount: 0, counts: { helpful: 0, saved: 0 }, verified: true, createdAtMs: 1, visitMonth: '2027-01', gen: `g-${authorUid}`, heldReasons: ['x'], ...o });
const list = (landmarkId = 'bell') => call('GET', { query: { region: 'philly', landmarkId } });
const react = (tipId, kind, on) => call('POST', { body: { action: 'react', tipId, kind, on } });
const report = (tipId = 'ann_bell', reason = 'offensive') => call('POST', { body: { action: 'report', tipId, reason } });

beforeEach(() => {
  caller = { uid: 'me', emailVerified: true };
  db = fakeDb({
    'tips/ann_bell': tip('ann', { createdAtMs: 3 }),
    'tips/bob_bell': tip('bob', { createdAtMs: 2 }),
    'tips/cat_bell': tip('cat', { status: 'held' }),
    'tips/dan_bell': tip('dan', { hidden: true, reportCount: 2 }),
    'tips/eve_bell': tip('eve', { region: 'miami' }),
    'tips/me_bell': tip('me', { status: 'held' }),
    'tips/fay_bell': tip('fay'),
    'tips/gus_bell': tip('gus'),
    'blocks/me_fay': { blockerUid: 'me', blockedUid: 'fay' },
    'blocks/gus_me': { blockerUid: 'gus', blockedUid: 'me' },
  });
});

describe('api/tips: reading', () => {
  it('returns your own tip first with its status, then live tips newest first', async () => {
    const { code, body } = await list();
    expect(code).toBe(200);
    expect(body.tips.map((t) => t.id)).toEqual(['me_bell', 'ann_bell', 'bob_bell']);
    expect(body.tips[0]).toMatchObject({ mine: true, status: 'held', hidden: false });
    expect(body.tips[1].status).toBeUndefined();
  });
  it('puts tips from people you follow, friends and taste neighbors first (Phase 3), then newest', async () => {
    db.docs['follows/me_bob'] = { followerUid: 'me', followeeUid: 'bob' };
    expect((await list()).body.tips.map((t) => t.id)).toEqual(['me_bell', 'bob_bell', 'ann_bell']);
    db.docs['mapr_neighbors/me'] = { global: [{ uid: 'ann', score: 0.9 }], byRegion: {} };
    expect((await list()).body.tips.map((t) => t.id)).toEqual(['me_bell', 'ann_bell', 'bob_bell']);
  });
  it('hides tips across a block both ways, held, hidden and other-region tips', async () => {
    const ids = (await list()).body.tips.map((t) => t.id);
    for (const hidden of ['cat_bell', 'dan_bell', 'eve_bell', 'fay_bell', 'gus_bell']) expect(ids).not.toContain(hidden);
  });
  it('never returns reporters, held reasons, gens or who marked a tip', async () => {
    const t = (await list()).body.tips.find((x) => !x.mine);
    expect(Object.keys(t).sort()).toEqual(['authorName', 'authorUid', 'counts', 'edited', 'id', 'landmarkId', 'mine', 'photoURL', 'region', 'tags', 'text', 'verified', 'visitMonth'].sort());
  });
  it('gives the month of the visit, never the day or time', async () => {
    expect((await list()).body.tips.find((x) => x.id === 'ann_bell').visitMonth).toBe('2027-01');
  });
  it('always returns your own tip, even behind 50 newer ones', async () => {
    for (let i = 0; i < 60; i++) db.docs[`tips/u${i}_bell`] = tip(`u${i}`, { createdAtMs: 1000 + i });
    const ids = (await list()).body.tips.map((t) => t.id);
    expect(ids[0]).toBe('me_bell');
    expect(ids).toHaveLength(51);
  });
  it("records which of others' live tips reached your screen; a repeat writes nothing; an older post's view doesn't carry over", async () => {
    const seen = (ids) => call('POST', { body: { action: 'seen', tipIds: ids } });
    expect((await seen(['ann_bell', 'me_bell', 'cat_bell', 'fay_bell', 'gus_bell'])).body).toEqual({ ok: true, recorded: 1 });
    expect(db.docs['tip_views/me_ann_bell']).toMatchObject({ uid: 'me', tipId: 'ann_bell', authorUid: 'ann', gen: 'g-ann' });
    const rows = Object.entries(db.docs).filter(([k]) => k.startsWith('recommendation_log/'));
    expect(rows).toHaveLength(1);
    expect(rows[0][1]).toMatchObject({ userId: 'me', landmarkId: 'bell', surface: 'landmark-page', tipIds: ['ann_bell'], pickType: null, isTest: false });
    for (const id of ['me_me_bell', 'me_cat_bell', 'me_fay_bell', 'me_gus_bell']) expect(db.docs[`tip_views/${id}`]).toBeUndefined();
    const before = db.writes.length;
    await seen(['ann_bell']);
    expect(db.writes.length).toBe(before);
    db.docs['tip_views/me_ann_bell'] = { ...db.docs['tip_views/me_ann_bell'], gen: 'g-old', firstAt: 5, lastAt: 0 };
    await seen(['ann_bell']);
    expect(db.docs['tip_views/me_ann_bell'].firstAt).not.toBe(5);
    expect(db.docs['tip_views/me_ann_bell'].gen).toBe('g-ann');
    // Reading the list records nothing.
    delete db.docs['tip_views/me_ann_bell'];
    await list();
    expect(db.docs['tip_views/me_ann_bell']).toBeUndefined();
  });
  it("a guest's views aren't recorded; an unverified email's are (owner, 2026-12-09)", async () => {
    caller = { uid: 'me', emailVerified: false, isAnonymous: true };
    expect((await call('POST', { body: { action: 'seen', tipIds: ['ann_bell'] } })).body.recorded).toBe(0);
    expect(Object.keys(db.docs).filter((k) => k.startsWith('tip_views/'))).toEqual([]);
    caller = { uid: 'me', emailVerified: false, isAnonymous: false };
    expect((await call('POST', { body: { action: 'seen', tipIds: ['ann_bell'] } })).body.recorded).toBe(1);
  });
  it('finds tips under a renamed place by its current id', async () => {
    expect((await list('old-bell')).body.tips.map((t) => t.id)).toContain('ann_bell');
  });
  it("ids '.', '..' and reserved names are refused with a 400", async () => {
    for (const tipId of ['.', '..', '__x__']) expect((await call('POST', { body: { action: 'report', tipId, reason: 'spam' } })).code).toBe(400);
    expect((await call('GET', { query: { region: 'philly', landmarkId: '..' } })).code).toBe(400);
  });
  it('needs a sign-in and a place', async () => {
    expect((await call('GET', { query: { region: 'philly' } })).code).toBe(400);
    caller = null;
    expect((await list()).code).toBe(401);
  });
});

describe('api/tips: helpful, saved and reports', () => {
  it('marks a tip helpful and saved, counting each person once, and unmarks', async () => {
    expect((await react('ann_bell', 'helpful', true)).code).toBe(200);
    await react('ann_bell', 'helpful', true);
    await react('ann_bell', 'saved', true);
    expect(db.docs['tips/ann_bell'].counts).toEqual({ helpful: 1, saved: 1 });
    expect(db.docs['tip_reactions/me_ann_bell']).toMatchObject({ uid: 'me', tipId: 'ann_bell', gen: 'g-ann', helpful: true, saved: true });
    expect((await list()).body.reactions).toEqual({ ann_bell: { helpful: true, saved: true } });
    await react('ann_bell', 'helpful', false);
    await react('ann_bell', 'saved', false);
    expect(db.docs['tips/ann_bell'].counts).toEqual({ helpful: 0, saved: 0 });
    expect(db.docs['tip_reactions/me_ann_bell']).toBeUndefined();
  });
  it('ignores marks and reports from an older post at the same id', async () => {
    db.docs['tip_reactions/me_ann_bell'] = { uid: 'me', tipId: 'ann_bell', gen: 'g-old', helpful: true, saved: false };
    db.docs['tip_reports/ann_bell_g-old_me'] = { uid: 'me', tipId: 'ann_bell', gen: 'g-old' };
    expect((await list()).body.reactions).toEqual({});
    await react('ann_bell', 'helpful', true);
    expect(db.docs['tips/ann_bell'].counts.helpful).toBe(1);
    await report();
    expect(db.docs['tips/ann_bell'].reportCount).toBe(1);
  });
  it('returns the counts after a mark, and never lists a tip you reported', async () => {
    expect((await react('ann_bell', 'helpful', true)).body).toMatchObject({ reaction: { helpful: true, saved: false }, counts: { helpful: 1, saved: 0 } });
    await report();
    expect((await list()).body.tips.map((t) => t.id)).not.toContain('ann_bell');
  });
  it('takes back one mark of two on a tip that has since been deleted', async () => {
    await react('ann_bell', 'helpful', true);
    await react('ann_bell', 'saved', true);
    delete db.docs['tips/ann_bell'];
    expect((await react('ann_bell', 'helpful', false)).code).toBe(200);
    expect(db.docs['tip_reactions/me_ann_bell']).toBeUndefined();
  });
  it('takes back a mark on a tip that has since been hidden', async () => {
    await react('ann_bell', 'saved', true);
    db.docs['tips/ann_bell'].hidden = true;
    expect((await react('ann_bell', 'saved', false)).code).toBe(200);
    expect(db.docs['tip_reactions/me_ann_bell']).toBeUndefined();
    expect(db.docs['tips/ann_bell'].counts.saved).toBe(0);
  });
  it('marks and reports refuse a guest, not an unverified email (owner, 2026-12-09)', async () => {
    caller = { uid: 'me', emailVerified: false, isAnonymous: true };
    expect((await react('ann_bell', 'helpful', true)).body.code).toBe('guest');
    expect((await report()).body.code).toBe('guest');
    expect(db.docs['tips/ann_bell']).toMatchObject({ reportCount: 0, counts: { helpful: 0, saved: 0 } });
    caller = { uid: 'me', emailVerified: false, isAnonymous: false };
    expect((await react('ann_bell', 'helpful', true)).code).toBe(200);
    expect((await report()).code).toBe(200);
  });
  it("can't react to your own, a held, hidden, blocked or missing tip", async () => {
    expect((await react('me_bell', 'helpful', true)).code).toBe(400);
    for (const id of ['cat_bell', 'dan_bell', 'fay_bell', 'gus_bell', 'nope_bell']) expect((await react(id, 'helpful', true)).code).toBe(404);
    expect((await react('ann_bell', 'loved', true)).code).toBe(400);
  });
  it('hides a tip after 2 distinct reports, never twice from one person, and keeps reporters off the tip', async () => {
    expect((await report()).code).toBe(200);
    await report();
    expect(db.docs['tips/ann_bell']).toMatchObject({ reportCount: 1, hidden: false });
    expect(db.docs['tips/ann_bell'].reportedBy).toBeUndefined();
    expect(db.docs['tip_reports/ann_bell_g-ann_me']).toMatchObject({ uid: 'me', tipId: 'ann_bell', gen: 'g-ann', reason: 'offensive' });
    caller = { uid: 'zed', emailVerified: true };
    await report();
    expect(db.docs['tips/ann_bell']).toMatchObject({ reportCount: 2, hidden: true });
    caller = { uid: 'bob', emailVerified: true };
    expect((await list()).body.tips.map((t) => t.id)).not.toContain('ann_bell');
    expect((await report('ann_bell', 'because')).code).toBe(400);
  });
  it('a report also lands in the moderation queue and alerts the owner, once per person (docs/moderation.md)', async () => {
    alertSpy.mockClear();
    expect((await report()).code).toBe(200);
    await report();
    expect(db.docs['reports/tip_ann_bell_me']).toMatchObject({ kind: 'tip', targetId: 'ann_bell', reporterUid: 'me', ownerUid: 'ann', reason: 'offensive', status: 'open' });
    expect(alertSpy).toHaveBeenCalledOnce();
    expect(alertSpy.mock.calls[0][0]).toMatchObject({ route: 'safety', kind: 'report' });
  });
  it('a report never lands on a different post re-posted at the same id', async () => {
    const real = db.runTransaction;
    db.runTransaction = async (fn) => {
      db.docs['tips/ann_bell'] = { ...db.docs['tips/ann_bell'], gen: 'g-repost' };
      return real(fn);
    };
    expect((await reportTip(db, 'me', { tipId: 'ann_bell', reason: 'spam' }))[0]).toBe(404);
    db.runTransaction = real;
    expect(db.docs['tips/ann_bell'].reportCount).toBe(0);
  });
});
