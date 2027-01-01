import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => null, adminBucket: async () => null }));

const { recordReport, recordHeldReview, holdReply, reportsQueue, decideReport, closeTipReports } = await import('./moderationQueue.js');

let db;
let alert;
const reports = () => Object.entries(db.docs).filter(([k]) => k.startsWith('reports/')).map(([k, v]) => ({ id: k.slice(8), ...v }));

beforeEach(() => {
  alert = vi.fn(async () => true);
  db = fakeDb({
    'reviews/ann_bell': { userId: 'ann', landmarkId: 'bell', landmarkName: 'Liberty Bell', region: 'philly', comment: 'Rude guards.', photoURLs: ['https://x/p1.jpg', 'https://x/p2.jpg'], reportedBy: [], hidden: false },
    'reviews/ann_bell/replies/r1': { uid: 'bob', userName: 'bob', text: 'Agreed.' },
    'reviews/me_bell': { userId: 'me', landmarkId: 'bell', comment: 'this is sh1t', held: true, hidden: true, reportedBy: [] },
    'tips/ann_bell': { authorUid: 'ann', text: 'Go early.', landmarkName: 'Liberty Bell', region: 'philly', status: 'live', hidden: false, reportCount: 1, gen: 'g1', photoURL: null },
    'custom_landmarks/custom-1': { id: 'custom-1', name: 'My dorm', summary: 'A dorm.', createdBy: 'cat', images: ['https://x/l.jpg'], region: 'philly', status: 'approved' },
    'users/dan': { username: 'dan', displayName: 'Dan', bio: 'Hi there', avatarURL: 'https://x/a.jpg', link: 'https://dan.example' },
    'shared_itineraries/s1': { ownerUid: 'eve', title: 'Beach day', regionId: 'miami', stopIds: ['a'], stopNames: ['A'], start: null },
    'community_photos/philly__bell': { url: 'https://x/c.jpg', photoUid: 'fay' },
    'blocks/gus_ann': { blockerUid: 'gus', blockedUid: 'ann' },
  });
});

describe('recordReport: a report from each surface writes the queue and alerts', () => {
  const surfaces = [
    ['review', 'ann_bell', 'ann', 'Rude guards.'],
    ['photo', 'ann_bell', 'ann', ''],
    ['place-photo', 'philly__bell', 'fay', ''],
    ['reply', 'ann_bell/r1', 'bob', 'Agreed.'],
    ['tip', 'ann_bell', 'ann', 'Go early.'],
    ['landmark', 'custom-1', 'cat', 'My dorm\nA dorm.'],
    ['profile', 'dan', 'dan', '@dan\nDan\nHi there\nhttps://dan.example'],
    ['itinerary', 's1', 'eve', 'Beach day\nA'],
  ];
  it.each(surfaces)('%s', async (kind, targetId, ownerUid, text) => {
    const [code, body] = await recordReport(db, { kind, targetId, reporterUid: 'zq9', reason: 'offensive' }, { alert, nowMs: 5 });
    expect(code).toBe(200);
    expect(body).toEqual({ ok: true });
    const [r] = reports();
    expect(r).toMatchObject({ kind, targetId, targetKey: `${kind}:${targetId}`, reporterUid: 'zq9', ownerUid, reason: 'offensive', source: 'report', status: 'open', text, createdAtMs: 5 });
    expect(r.id).not.toContain('/');
    expect(alert).toHaveBeenCalledOnce();
    const sent = alert.mock.calls[0][0];
    expect(sent).toMatchObject({ route: 'safety', kind: 'report' });
    // No user text or account ids in the alert.
    expect(sent.text).not.toContain('zq9');
    expect(sent.text).not.toContain(ownerUid);
    if (text) expect(sent.text).not.toContain(text.split('\n')[0]);
  });

  it('counts one report per person: a second one writes nothing new and sends no alert', async () => {
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    expect(reports()).toHaveLength(1);
    expect(alert).toHaveBeenCalledOnce();
  });

  it('refuses your own content, something gone, an unknown kind or reason, and a photo not on the rating', async () => {
    expect((await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'ann' }, { alert }))[0]).toBe(400);
    expect((await recordReport(db, { kind: 'review', targetId: 'zed_bell', reporterUid: 'me' }, { alert }))[0]).toBe(404);
    expect((await recordReport(db, { kind: 'nope', targetId: 'ann_bell', reporterUid: 'me' }, { alert }))[0]).toBe(400);
    expect((await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me', reason: 'meh' }, { alert }))[0]).toBe(400);
    expect((await recordReport(db, { kind: 'photo', targetId: 'ann_bell', reporterUid: 'me', photoURL: 'https://x/other.jpg' }, { alert }))[0]).toBe(404);
    expect((await recordReport(db, { kind: 'reply', targetId: 'ann_bell/../x', reporterUid: 'me' }, { alert }))[0]).toBe(404);
    expect(reports()).toHaveLength(0);
    expect(alert).not.toHaveBeenCalled();
  });

  it('a failing alert never fails the report', async () => {
    const [code] = await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert: vi.fn(async () => { throw new Error('down'); }) });
    expect(code).toBe(200);
    expect(reports()).toHaveLength(1);
  });
});

describe('held by the word filter', () => {
  it('queues your held rating and alerts once per comment', async () => {
    expect(await recordHeldReview(db, 'me', 'me_bell', { alert })).toEqual([200, { ok: true, held: true }]);
    await recordHeldReview(db, 'me', 'me_bell', { alert });
    expect(reports()).toEqual([expect.objectContaining({ id: 'review_me_bell_filter', kind: 'review', source: 'filter', ownerUid: 'me', reporterUid: null, text: 'this is sh1t', reasons: ['profanity'] })]);
    expect(alert).toHaveBeenCalledOnce();
    expect(alert.mock.calls[0][0]).toMatchObject({ kind: 'held' });
  });

  it("won't queue someone else's rating, or one that isn't held", async () => {
    expect((await recordHeldReview(db, 'me', 'ann_bell', { alert }))[0]).toBe(400);
    expect((await recordHeldReview(db, 'ann', 'ann_bell', { alert }))[0]).toBe(404);
  });

  it('holds a flagged reply in the queue, refuses a blocked one, and sends a clean one back', async () => {
    const [code, body] = await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'what a shit take', userName: 'me' }, { alert, nowMs: 7 });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, held: true });
    const [r] = reports();
    expect(r).toMatchObject({ kind: 'reply-held', source: 'filter', ownerUid: 'me', status: 'open', reply: { uid: 'me', userName: 'me', text: 'what a shit take' } });
    expect(r.targetId.startsWith('ann_bell/')).toBe(true);
    expect(alert).toHaveBeenCalledOnce();
    expect((await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'I will kill you' }, { alert }))[1]).toMatchObject({ code: 'blocked' });
    expect((await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'Lovely spot' }, { alert }))[1]).toMatchObject({ code: 'clean' });
    // The name it posts under is filtered as the rules filter a reply's userName.
    await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'shit view', userName: 'ilovenigga' }, { alert });
    await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'shit view 2', userName: 'Kei Yamashita' }, { alert });
    expect(reports().filter((x) => x.kind === 'reply-held').map((x) => x.reply.userName).sort()).toEqual(['Explorer', 'Kei Yamashita', 'me']);
    // Across a block, the rating isn't there for you.
    expect((await holdReply(db, { uid: 'gus' }, { reviewId: 'ann_bell', text: 'what a shit take' }, { alert }))[0]).toBe(404);
  });
});

describe('the admin queue and its decisions', () => {
  it('groups reports by what they point at, most reported first, and lists held ratings', async () => {
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me', reason: 'spam' }, { alert, nowMs: 1 });
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'zoe', reason: 'offensive' }, { alert, nowMs: 2 });
    await recordReport(db, { kind: 'profile', targetId: 'dan', reporterUid: 'me' }, { alert, nowMs: 3 });
    const { rows } = await reportsQueue(db);
    expect(rows.map((r) => [r.key, r.reportCount, r.held])).toEqual([
      ['review:ann_bell', 2, false],
      ['profile:dan', 1, false],
      ['review:me_bell', 0, true],
    ]);
    expect(rows[0].reasons).toEqual(['spam', 'offensive']);
    // Never who reported.
    expect(JSON.stringify(rows)).not.toContain('zoe');
  });

  it('remove takes the content down and closes every open report on it', async () => {
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'photo', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'reply', targetId: 'ann_bell/r1', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'profile', targetId: 'dan', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'itinerary', targetId: 's1', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'place-photo', targetId: 'philly__bell', reporterUid: 'me' }, { alert });
    await recordReport(db, { kind: 'landmark', targetId: 'custom-1', reporterUid: 'me' }, { alert });
    for (const [kind, targetId] of [['review', 'ann_bell'], ['photo', 'ann_bell'], ['reply', 'ann_bell/r1'], ['profile', 'dan'], ['itinerary', 's1'], ['place-photo', 'philly__bell'], ['landmark', 'custom-1']]) {
      expect((await decideReport(db, { kind, targetId, decision: 'remove' })).status).toBe(200);
    }
    expect(db.docs['reviews/ann_bell']).toMatchObject({ comment: '', held: false, hidden: false, photoURLs: [] });
    expect(db.docs['reviews/ann_bell/replies/r1']).toBeUndefined();
    expect(db.docs['users/dan'].bio).toBeUndefined();
    expect(db.docs['users/dan'].avatarURL).toBeUndefined();
    expect(db.docs['users/dan'].username).toBe('dan');
    expect(db.docs['shared_itineraries/s1']).toBeUndefined();
    expect(db.docs['community_photos/philly__bell']).toBeUndefined();
    expect(db.docs['custom_landmarks/custom-1'].status).toBe('rejected');
    expect(reports().every((r) => r.status === 'removed')).toBe(true);
  });

  it('remove on a tip goes through the tips queue (removed, hidden)', async () => {
    await recordReport(db, { kind: 'tip', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    expect((await decideReport(db, { kind: 'tip', targetId: 'ann_bell', decision: 'remove' })).status).toBe(200);
    expect(db.docs['tips/ann_bell']).toMatchObject({ status: 'removed', hidden: true });
    expect(reports()[0].status).toBe('removed');
  });

  it('dismiss brings back what reports or the filter hid, and posts a held reply', async () => {
    db.docs['reviews/ann_bell'] = { ...db.docs['reviews/ann_bell'], reportedBy: ['x', 'y'], hidden: true };
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    expect((await decideReport(db, { kind: 'review', targetId: 'ann_bell', decision: 'dismiss' })).status).toBe(200);
    expect(db.docs['reviews/ann_bell']).toMatchObject({ reportedBy: [], hidden: false, held: false, comment: 'Rude guards.' });
    expect((await decideReport(db, { kind: 'review', targetId: 'me_bell', decision: 'dismiss' })).status).toBe(200);
    expect(db.docs['reviews/me_bell']).toMatchObject({ held: false, hidden: false });
    await holdReply(db, { uid: 'me' }, { reviewId: 'ann_bell', text: 'what a shit take', userName: 'me' }, { alert });
    const held = reports().find((r) => r.kind === 'reply-held');
    expect((await decideReport(db, { kind: 'reply-held', targetId: held.targetId, decision: 'dismiss' })).status).toBe(200);
    expect(db.docs[`reviews/${held.targetId.replace('/', '/replies/')}`]).toMatchObject({ uid: 'me', userName: 'me', text: 'what a shit take' });
    expect(reports().filter((r) => r.status === 'open')).toHaveLength(0);
  });

  it('eject disables the account behind it and closes the reports; the content stays until removed', async () => {
    await recordReport(db, { kind: 'review', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    const auth = { disableUser: vi.fn(async () => true) };
    const out = await decideReport(db, { kind: 'review', targetId: 'ann_bell', decision: 'eject' }, { auth, nowMs: 9 });
    expect(out).toEqual({ status: 200, body: { ok: true, ejected: 'ann', closed: 1 } });
    expect(auth.disableUser).toHaveBeenCalledWith('ann', 9);
    expect(db.docs['reviews/ann_bell'].comment).toBe('Rude guards.');
    expect(reports()[0].status).toBe('ejected');
  });

  it('refuses an unknown kind or decision', async () => {
    expect((await decideReport(db, { kind: 'nope', targetId: 'x', decision: 'remove' })).status).toBe(400);
    expect((await decideReport(db, { kind: 'review', targetId: 'x', decision: 'nuke' })).status).toBe(400);
  });

  it('a tip decision on the tips queue closes its reports here too', async () => {
    await recordReport(db, { kind: 'tip', targetId: 'ann_bell', reporterUid: 'me' }, { alert });
    expect(await closeTipReports(db, 'ann_bell', 'approve')).toBe(1);
    expect(reports()[0].status).toBe('dismissed');
  });
});
