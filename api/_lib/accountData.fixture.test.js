// One throwaway-shaped account with data in EVERY collection an account
// owns (ownedData.js: the shared lists and the step-by-step ones), its
// profile's subcollections at every depth (private places and their
// visits), friends both ways, group trips it owns, joined and was invited
// to, Pro, quiz scores and files in Storage. A second account mirrors all
// of it. "Export my data" must carry each of Ann's; deleting Ann must
// leave nothing of hers (check-ins scrubbed, anti-fraud hashes kept on
// purpose) and Bob's own data as it was (owner, 2026-12-31).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
let bucket = null;
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => null, adminBucket: async () => bucket }));
const { wipeAccountData } = await import('./accountWipe.js');
const { buildAccountExport } = await import('./accountExport.js');
const { deleteMyFollows } = await import('./follows.js');
const { BY_ID, BY_FIELD, BY_ID_PREFIX, EXPORT_SKIP, STEP_BY_STEP, PHOTO_FOLDERS, UID_FOLDERS } = await import('./ownedData.js');

const ANN = 'uidAnn';
const BOB = 'uidBob';
const BK = 'bk';
const url = (path) => `https://firebasestorage.googleapis.com/v0/b/${BK}/o/${encodeURIComponent(path)}?alt=media&token=t`;
const name = (u) => (u === ANN ? 'ann' : 'bob');

// Everything one account owns, `p` being the other account.
function account(u, p) {
  const d = {};
  // The shared lists, one doc each.
  for (const c of BY_ID) d[`${c}/${u}`] = { note: `${u} ${c}` };
  BY_FIELD.forEach(([c, f]) => (d[`${c}/${u}_${f}`] = { [f]: u, note: `${u} ${c}` }));
  for (const c of BY_ID_PREFIX) d[`${c}/${u}_1`] = { note: `${u} ${c}` };
  Object.assign(d, {
    [`entitlements/${u}`]: { pro: true, source: 'app_store', expiresAt: 1 },
    [`mapr_taste/${u}`]: { likes: ['museums'] },
    [`landmark_quiz_scores/${u}_a`]: { userId: u, landmarkId: 'a', best: 4, runs: 2 },
    // The profile, at every depth.
    [`users/${u}`]: { uid: u, username: name(u), photoURL: url(`avatars/${u}.jpg`), tasteProfile: { museums: 3 }, followerCount: 1, followingCount: 1, pushTokens: ['tok'] },
    [`users/${u}/private/main`]: { email: `${name(u)}@example.com` },
    [`users/${u}/favorites/miami__a`]: { name: 'A' },
    [`users/${u}/taste_history/h1`]: { score: 3 },
    [`users/${u}/place_scores/a`]: { score: 0.5 },
    [`users/${u}/open_days/2026-12-01`]: { opened: true },
    [`users/${u}/private_places/pp1`]: { name: `${u} secret garden` },
    [`users/${u}/private_places/pp1/visits/v1`]: { at: 1 },
    // A place doc that exists only as the parent of its visits.
    [`users/${u}/private_places/pp2/visits/v2`]: { at: 2 },
    [`usernames/${name(u)}`]: { uid: u },
    [`checkins/${u}_a`]: { userId: u, userName: name(u), landmarkId: 'a', points: 100, photoURLs: [url(`checkin_photos/a/${u}_1.jpg`)] },
    [`checkins/${u}_a/proof/main`]: { uid: u, lat: 1, lng: 2 },
    [`reviews/${u}_a`]: { userId: u, landmarkId: 'a', comment: `${u} liked it`, photoURLs: [url(`review_photos/a/${u}.jpg`)] },
    // A reply on the other account's rating.
    [`reviews/${p}_a/replies/from_${u}`]: { uid: u, text: `${u} reply` },
    [`tips/${u}_a`]: { authorUid: u, text: `${u} tip`, status: 'live', gen: 1, counts: { helpful: 1, saved: 0 } },
    [`tip_reactions/${u}_${p}_a`]: { uid: u, tipId: `${p}_a`, gen: 1, helpful: true },
    [`tip_views/${u}_${p}_a`]: { uid: u, tipId: `${p}_a`, authorUid: p, gen: 1 },
    [`tip_photo_claims/claim_${u}`]: { uid: u, path: `tip_photos/${u}/t.jpg` },
    [`follows/${u}_${p}`]: { followerUid: u, followeeUid: p },
    // Friends both ways, a request and a block, each from this side.
    [`friend_edges/${u}_${p}`]: { owner: u, friend: p },
    [`friend_requests/${u}_${p}`]: { from: u, to: p, status: 'accepted' },
    [`blocks/${u}_x`]: { blockerUid: u, blockedUid: 'x' },
    [`streaks/${u}`]: { mode: 'solo', memberIds: [u] },
    [`streaks/${u}/days/d1/entries/${u}`]: { uid: u, ok: true },
    [`streak_day_payouts/${u}_d1`]: { memberIds: [u] },
    // A trip it owns that the other account joined (both share a live
    // location there), and one it invited the other account to.
    [`group_trips/trip_${u}`]: { ownerUid: u, memberUids: [u, p], memberNames: { [u]: name(u), [p]: name(p) }, name: `${u} trip` },
    [`group_trips/trip_${u}/live_locations/${u}`]: { uid: u, lat: 1, lng: 2 },
    [`group_trips/trip_${u}/live_locations/${p}`]: { uid: p, lat: 3, lng: 4 },
    [`group_trips/invite_${u}`]: { ownerUid: u, memberUids: [u], invitedUids: [p], invitedNames: { [p]: name(p) }, name: `${u} invite` },
    [`mapr_chats/chat_${u}`]: { ownerUid: u, memberUids: [u, p], projectId: `proj_${u}`, title: `${u} chat`, messagesJson: JSON.stringify([{ role: 'user', text: `${u} asks` }]) },
    [`mapr_projects/proj_${u}`]: { ownerUid: u, memberUids: [u, p], memberNames: { [u]: name(u), [p]: name(p) }, name: `${u} project` },
    [`custom_landmarks/cl_${u}`]: { createdBy: u, name: `${u} spot`, images: [url(`landmark_photos/cl/${u}_9.jpg`)] },
    [`user_landmark_photos/${u}_a`]: { userId: u, landmarkId: 'a', photoURLs: [url(`landmark_photos/a/${u}_2.jpg`)] },
    // Kept on purpose (accountWipe.js): anti-fraud hashes.
    [`photo_hashes/h_${u}`]: { uid: u },
    [`referral_phones/r_${u}`]: { uid: u },
  });
  return d;
}

const FILES = (u) => [
  `avatars/${u}.jpg`,
  `checkin_photos/a/${u}_1.jpg`,
  `review_photos/a/${u}.jpg`,
  `landmark_photos/a/${u}_2.jpg`,
  `landmark_photos/cl/${u}_9.jpg`,
  `account_exports/${u}/e.json`,
  `guide_uploads/${u}/g.pdf`,
  `private_place_photos/${u}/pp_1/p.jpg`,
  `tip_photos/${u}/t.jpg`,
];

// Storage in memory, with the prefix and matchGlob listing the wipe uses.
function fakeBucket(paths) {
  const files = new Set(paths);
  const file = (p) => ({ name: p, delete: async () => files.delete(p) });
  const globRe = (g) => new RegExp(`^${g.replace(/[.]/g, '\\.').replace(/\{([^}]*)\}/g, (_, alts) => `(${alts.split(',').join('|')})`).replace(/\*/g, '[^/]*')}$`);
  return {
    name: BK,
    files,
    file,
    getFiles: async ({ prefix, matchGlob }) => [[...files].filter((f) => f.startsWith(prefix) && (!matchGlob || globRe(matchGlob).test(f))).map(file)],
  };
}

let db;
let seeded;
beforeEach(() => {
  seeded = { ...account(ANN, BOB), ...account(BOB, ANN), [`streaks/${ANN}_${BOB}`]: { mode: 'dual', memberIds: [ANN, BOB] } };
  db = fakeDb(structuredClone(seeded));
  bucket = fakeBucket([...FILES(ANN), ...FILES(BOB), 'guides/miami/g.pdf']);
});

describe("Ann's export carries everything she owns", () => {
  it('every owned collection, the whole profile tree, friends, trips, Pro and quiz scores', async () => {
    const out = await buildAccountExport(db, ANN);
    // The shared lists.
    const PEOPLE = { 'friend_edges.owner': out.friends, 'friend_requests.from': out.friend_requests.sent, 'friend_requests.to': out.friend_requests.received, 'blocks.blockerUid': out.blocked };
    for (const c of BY_ID) if (!EXPORT_SKIP[c]) expect(out[c], c).toMatchObject({ _id: ANN });
    for (const [c, f] of BY_FIELD) {
      const key = `${c}.${f}`;
      if (EXPORT_SKIP[key]) continue;
      expect((PEOPLE[key] || out[c] || []).length, key).toBeGreaterThan(0);
    }
    for (const c of BY_ID_PREFIX) if (!EXPORT_SKIP[c]) expect(out[c], c).toEqual(expect.arrayContaining([expect.objectContaining({ _id: `${ANN}_1` })]));
    // Profile with taste fields and every subcollection, nested ones too.
    expect(out.profile).toMatchObject({ _id: ANN, username: 'ann', tasteProfile: { museums: 3 } });
    expect(out.profile.pushTokens).toBeUndefined();
    const subs = out.profile._subcollections;
    expect(Object.keys(subs).sort()).toEqual(['favorites', 'open_days', 'place_scores', 'private', 'private_places', 'taste_history']);
    expect(subs.private_places).toEqual(
      expect.arrayContaining([
        { _id: 'pp1', name: `${ANN} secret garden`, _subcollections: { visits: [{ _id: 'v1', at: 1 }] } },
        { _id: 'pp2', _subcollections: { visits: [{ _id: 'v2', at: 2 }] } },
      ])
    );
    expect(out.username).toEqual({ _id: 'ann', uid: ANN });
    expect(out.checkins).toEqual([expect.objectContaining({ _id: `${ANN}_a`, proof: [expect.objectContaining({ lat: 1 })] })]);
    expect(out.ratings).toEqual([expect.objectContaining({ comment: `${ANN} liked it` })]);
    expect(out.ratingReplies).toEqual([expect.objectContaining({ text: `${ANN} reply` })]);
    expect(out.tips).toEqual([expect.objectContaining({ text: `${ANN} tip` })]);
    expect(out.tip_reactions).toHaveLength(1);
    expect(out.follows.following).toEqual([expect.objectContaining({ uid: BOB })]);
    expect(out.follows.followers).toEqual([expect.objectContaining({ uid: BOB })]);
    expect(out.friends).toEqual(expect.arrayContaining([expect.objectContaining({ uid: BOB, username: 'bob' })]));
    expect(out.friend_requests.sent).toEqual(expect.arrayContaining([expect.objectContaining({ to: { uid: BOB, username: 'bob' } })]));
    expect(out.friend_requests.received).toEqual(expect.arrayContaining([expect.objectContaining({ from: { uid: BOB, username: 'bob' } })]));
    expect(out.streaks.map((s) => s._id).sort()).toEqual([ANN, `${ANN}_${BOB}`]);
    expect(out.streak_day_payouts).toHaveLength(1);
    expect(out.group_trips.map((t) => [t._id, t.youOwnIt]).sort()).toEqual([
      ['invite_uidAnn', true],
      ['trip_uidAnn', true],
      ['trip_uidBob', false],
    ]);
    expect(out.group_trips.find((t) => t._id === `trip_${BOB}`).yourLiveLocation).toMatchObject({ lat: 3 });
    expect(out.mapr_chats).toEqual([expect.objectContaining({ _id: `chat_${ANN}`, messages: [{ role: 'user', text: `${ANN} asks` }] })]);
    expect(out.mapr_projects.map((x) => x._id).sort()).toEqual([`proj_${ANN}`, `proj_${BOB}`]);
    expect(out.custom_landmarks).toEqual([expect.objectContaining({ name: `${ANN} spot` })]);
    expect(out.landmark_photos).toEqual([expect.objectContaining({ _id: `${ANN}_a` })]);
    // Pro, taste and quizzes.
    expect(out.entitlements).toMatchObject({ _id: ANN, pro: true });
    expect(out.mapr_taste).toMatchObject({ _id: ANN, likes: ['museums'] });
    expect(out.landmark_quiz_scores).toEqual(expect.arrayContaining([expect.objectContaining({ _id: `${ANN}_a`, best: 4 })]));
    // One list of every photo.
    expect(out.photos.map((x) => x.from).sort()).toEqual(['checkin', 'custom_landmark', 'landmark_photos', 'profile', 'rating']);
    // Nothing of Bob's beyond his uid and username.
    const json = JSON.stringify(out);
    for (const s of [`${BOB} secret garden`, `${BOB} liked it`, `${BOB} tip`, `${BOB} asks`, 'bob@example.com', `${BOB} spot`]) expect(json).not.toContain(s);
  });

  it('covers every step-by-step collection', async () => {
    const out = await buildAccountExport(db, ANN);
    const KEY = { users: 'profile', usernames: 'username', reviews: 'ratings', follows: 'follows', user_landmark_photos: 'landmark_photos' };
    // Server logs the export leaves out on purpose (accountExport.js header).
    const LEFT_OUT = new Set(['tip_views', 'tip_photo_claims']);
    for (const c of STEP_BY_STEP) {
      if (LEFT_OUT.has(c)) continue;
      const v = out[KEY[c] || c];
      expect(v && (Array.isArray(v) ? v.length : Object.keys(v).length), c).toBeTruthy();
    }
  });
});

describe('deleting Ann leaves nothing of hers and all of Bob', () => {
  const wipe = () => wipeAccountData(db, ANN, { bucket, follows: deleteMyFollows });

  it('no doc of hers is left: only her scrubbed check-in and the anti-fraud hashes name her', async () => {
    const r = await wipe();
    expect(r.errors).toEqual([]);
    const KEPT = new Set([`checkins/${ANN}_a`, `photo_hashes/h_${ANN}`, `referral_phones/r_${ANN}`]);
    const left = Object.entries(db.docs).filter(([p, d]) => (p.includes(ANN) || JSON.stringify(d).includes(ANN)) && !KEPT.has(p));
    expect(left.map(([p]) => p)).toEqual([]);
    expect(db.docs[`checkins/${ANN}_a`]).toMatchObject({ userName: 'Deleted User', photoURLs: [] });
    expect(db.docs[`checkins/${ANN}_a/proof/main`]).toBeUndefined();
    // Every owned collection is empty of her (the scan above), and these
    // in particular.
    for (const p of [`users/${ANN}/private_places/pp1/visits/v1`, `users/${ANN}/private_places/pp2/visits/v2`, `landmark_quiz_scores/${ANN}_a`, `entitlements/${ANN}`, `friend_edges/${BOB}_${ANN}`, `friend_requests/${BOB}_${ANN}`, `group_trips/trip_${BOB}/live_locations/${ANN}`, `reviews/${BOB}_a/replies/from_${ANN}`]) {
      expect(db.docs[p], p).toBeUndefined();
    }
  });

  it("removes her files and nobody else's", async () => {
    await wipe();
    expect([...bucket.files].sort()).toEqual([...FILES(BOB), 'guides/miami/g.pdf'].sort());
  });

  it("Bob's own data is untouched; the shared things just lose Ann", async () => {
    await wipe();
    const bobOnly = Object.entries(seeded).filter(([p, d]) => !p.includes(ANN) && !JSON.stringify(d).includes(ANN));
    // His profile loses a follower and a following (follows.js); the rest is as it was.
    for (const [p, d] of bobOnly) {
      if (p === `users/${BOB}`) expect(db.docs[p]).toMatchObject({ username: 'bob', followerCount: 0, followingCount: 0 });
      else if (p === `tips/${BOB}_a`) expect(db.docs[p]).toMatchObject({ text: `${BOB} tip`, counts: { helpful: 0 } });
      else expect(db.docs[p], p).toEqual(d);
    }
    expect(db.docs[`group_trips/trip_${BOB}`]).toMatchObject({ memberUids: [BOB], memberNames: { [BOB]: 'bob' } });
    expect(db.docs[`group_trips/trip_${BOB}/live_locations/${BOB}`]).toBeDefined();
    expect(db.docs[`group_trips/invite_${BOB}`]).toMatchObject({ invitedUids: [], invitedNames: {} });
    expect(db.docs[`mapr_projects/proj_${BOB}`]).toMatchObject({ memberUids: [BOB] });
    expect(db.docs[`mapr_chats/chat_${BOB}`]).toMatchObject({ memberUids: [BOB] });
    expect(db.docs[`friend_edges/${BOB}_${ANN}`]).toBeUndefined();
  });

  it('Storage folders on the shared list are all in the fixture', () => {
    for (const f of [...PHOTO_FOLDERS, ...UID_FOLDERS]) expect(FILES(ANN).some((p) => p.startsWith(`${f}/`)), f).toBe(true);
  });
});
