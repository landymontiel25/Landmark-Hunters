import { FieldPath } from 'firebase-admin/firestore';
import { BY_ID, BY_FIELD, BY_ID_PREFIX, EXPORT_SKIP } from './ownedData.js';

// "Export my data" (Settings, owner 2026-12-15): everything the signed-in
// account owns, as one JSON file (api/account-export.js). Only theirs:
// what the wipe would remove (ownedData.js, shared with accountWipe.js so
// the two can't drift), plus the docs the wipe handles step by step.
// Other people show up only as a uid and a public username (follows,
// friends, blocks, trip and streak partners), never with their own data.
//
// Left out on purpose:
//   push tokens            device secrets (users/{uid}, private/main)
//   photo_hashes, referral_phones   anti-fraud, server only, hashes only
//   EXPORT_SKIP            (ownedData.js) other people's data or copies
//   check-in proof flags   only the GPS fix itself is yours to see
//   replies by others      a count per rating, not their words
//   chats others own       shared Mapr chats don't say who wrote each
//                          message, so only a count (yours are in full)
//   tip_views, tip_photo_claims   server logs of who saw a tip

export { OWNED_DATA } from './ownedData.js';

export const EXPORT_FORMAT = 'landmark-hunters-export';
const SECRET_FIELDS = new Set(['pushTokens']);
const PROOF_FIELDS = ['lat', 'lng', 'accuracy', 'fixAtMs'];

const isTimestamp = (v) => typeof v?.toDate === 'function' || typeof v?.toMillis === 'function';
const iso = (v) => {
  const ms = typeof v.toMillis === 'function' ? v.toMillis() : v.toDate().getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

/** Firestore values -> plain JSON: Timestamps as ISO strings, GeoPoints as
 * { latitude, longitude }, references as their path. Drops secret fields. */
export function plain(v) {
  if (v == null || typeof v !== 'object') return v;
  if (v instanceof Date) return v.toISOString();
  if (isTimestamp(v)) return iso(v);
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof Uint8Array) return Buffer.from(v).toString('base64');
  if (v.constructor?.name === 'GeoPoint') return { latitude: v.latitude, longitude: v.longitude };
  if (v.constructor?.name === 'DocumentReference') return v.path;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!SECRET_FIELDS.has(k) && typeof x !== 'function') out[k] = plain(x);
  return out;
}

const row = (d, fields = d.data()) => ({ _id: d.id, ...plain(fields) });
const omit = (data, keys) => Object.fromEntries(Object.entries(data || {}).filter(([k]) => !keys.includes(k)));
const docsWhere = async (db, col, field, op, value) => (await db.collection(col).where(field, op, value).get()).docs;

// Runs fn over items, at most `limit` at a time, results in order.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
const READ_LIMIT = 8;

// getAll in chunks of 100 (one round trip each), snapshots in order.
async function getAllChunked(db, refs) {
  const chunks = [];
  for (let i = 0; i < refs.length; i += 100) chunks.push(refs.slice(i, i + 100));
  return (await mapLimit(chunks, READ_LIMIT, (c) => db.getAll(...c))).flat();
}

// users/{uid} and every subcollection under it, at every depth (private,
// favorites, taste_history, private_places and their visits, and any
// added later), so a new one is never left out. A doc that exists only
// to hold a subcollection is listed too. FLAT_SUBCOLLECTIONS grow without
// bound (a place score per place, a doc per day, a taste score per
// answer, a report per report), so they're read in one query each and not
// searched deeper: firestore.rules matches nothing under them
// (ownedData.test.js checks).
export const FLAT_SUBCOLLECTIONS = new Set(['place_scores', 'open_days', 'taste_history', 'my_reports']);

async function subcollections(fs, ref) {
  const cols = await ref.listCollections();
  if (!cols.length) return null;
  const lists = await mapLimit(cols, READ_LIMIT, async (col) => {
    if (FLAT_SUBCOLLECTIONS.has(col.id)) return (await col.get()).docs.map((d) => row(d));
    const refs = await col.listDocuments();
    const snaps = await getAllChunked(fs, refs);
    const rows = await mapLimit(refs, READ_LIMIT, async (r, i) => {
      const below = await subcollections(fs, r);
      if (!snaps[i]?.exists && !below) return null;
      return { _id: r.id, ...(snaps[i]?.exists ? plain(snaps[i].data()) : {}), ...(below ? { _subcollections: below } : {}) };
    });
    return rows.filter(Boolean);
  });
  const out = {};
  cols.forEach((col, i) => {
    out[col.id] = lists[i];
  });
  return out;
}
async function profileTree(fs, ref) {
  const [snap, below] = await Promise.all([ref.get(), subcollections(fs, ref)]);
  return { _id: ref.id, ...(snap.exists ? plain(snap.data()) : {}), ...(below ? { _subcollections: below } : {}) };
}

// Other people, as a uid and their public username (users/{uid} is
// readable by any signed-in account), nothing else.
async function people(db, uids) {
  const ids = [...new Set(uids.filter((u) => typeof u === 'string' && u))];
  const names = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const snaps = await db.getAll(...ids.slice(i, i + 100).map((u) => db.collection('users').doc(u)));
    for (const s of snaps) if (s.exists && typeof s.data()?.username === 'string') names.set(s.id, s.data().username);
  }
  return (uid) => ({ uid, username: names.get(uid) ?? null });
}

/** Everything `uid` owns, ready for JSON.stringify. Throws if any read
 * fails: half an export would look like a whole one. */
export async function buildAccountExport(db, uid, { now = new Date() } = {}) {
  if (!uid || typeof uid !== 'string') throw new Error('uid required');
  const out = {
    format: EXPORT_FORMAT,
    version: 1,
    exportedAt: now.toISOString(),
    uid,
    leftOut: [
      'Push notification tokens (device secrets).',
      "Other people's data: their replies to your ratings are a count, and Mapr chats other people own in a shared project are a count.",
      'Anti-fraud records the server keeps (photo fingerprints, phone hashes).',
      ...Object.values(EXPORT_SKIP).map((why) => `${why[0].toUpperCase()}${why.slice(1)}.`),
    ],
  };

  const userRef = db.collection('users').doc(uid);
  const [profile, checkins, reviews, myReplies, trips, ownChats, seenChats, projects, streaks, streakPayouts, customLandmarks, tips, tipMarks, following, followers, landmarkPhotos] =
    await Promise.all([
      profileTree(db, userRef),
      docsWhere(db, 'checkins', 'userId', '==', uid),
      docsWhere(db, 'reviews', 'userId', '==', uid),
      // Needs the replies.uid collection-group index (firestore.indexes.json).
      // Until it's built the query fails: that part is left out and the
      // file says so, rather than no export at all.
      db
        .collectionGroup('replies')
        .where('uid', '==', uid)
        .get()
        .then((s) => s.docs)
        .catch((e) => {
          console.error('[account-export] replies lookup failed', e?.message || e);
          return null;
        }),
      docsWhere(db, 'group_trips', 'memberUids', 'array-contains', uid),
      docsWhere(db, 'mapr_chats', 'ownerUid', '==', uid),
      docsWhere(db, 'mapr_chats', 'memberUids', 'array-contains', uid),
      docsWhere(db, 'mapr_projects', 'memberUids', 'array-contains', uid),
      docsWhere(db, 'streaks', 'memberIds', 'array-contains', uid),
      docsWhere(db, 'streak_day_payouts', 'memberIds', 'array-contains', uid),
      docsWhere(db, 'custom_landmarks', 'createdBy', '==', uid),
      docsWhere(db, 'tips', 'authorUid', '==', uid),
      docsWhere(db, 'tip_reactions', 'uid', '==', uid),
      docsWhere(db, 'follows', 'followerUid', '==', uid),
      docsWhere(db, 'follows', 'followeeUid', '==', uid),
      docsWhere(db, 'user_landmark_photos', 'userId', '==', uid),
    ]);
  out.profile = profile;

  const username = typeof profile.username === 'string' ? profile.username : null;
  const nameDoc = username ? await db.collection('usernames').doc(username).get() : null;
  out.username = nameDoc?.exists && nameDoc.data().uid === uid ? row(nameDoc) : null;

  // Check-ins, each with the GPS fix behind it (only the fix, not the
  // server's checks on it). The fix is always proof/main, so one getAll
  // per hundred check-ins.
  const proofs = await getAllChunked(db, checkins.map((d) => d.ref.collection('proof').doc('main')));
  out.checkins = checkins.map((d, i) => {
    const p = proofs[i];
    const fix = p?.exists ? row(p, Object.fromEntries(PROOF_FIELDS.filter((k) => k in p.data()).map((k) => [k, p.data()[k]]))) : null;
    return { ...row(d), ...(fix ? { proof: [fix] } : {}) };
  });

  // Ratings: yours in full; who reported one becomes a count. Your replies
  // come from the one replies.uid query above; other people's are a count
  // (an aggregate, no reply is read).
  const repliesByReview = new Map();
  for (const r of myReplies || []) {
    const parent = r.ref.parent?.parent?.path;
    if (parent) repliesByReview.set(parent, [...(repliesByReview.get(parent) || []), r]);
  }
  const otherCounts = await mapLimit(reviews, READ_LIMIT, async (d) => (await d.ref.collection('replies').where('uid', '!=', uid).count().get()).data().count);
  out.ratings = reviews.map((d, i) => {
    const x = d.data();
    return {
      ...row(d, omit(x, ['reportedBy'])),
      reportCount: Array.isArray(x.reportedBy) ? x.reportedBy.length : 0,
      yourReplies: (repliesByReview.get(d.ref.path) || []).map((r) => row(r)),
      repliesFromOthers: otherCounts[i],
    };
  });
  // Your replies on other people's ratings: the place and your words.
  if (!myReplies) out.leftOut.push("Your replies couldn't be read this time. Try again later to include them.");
  const ownReviews = new Set(reviews.map((v) => v.ref.path));
  const elsewhere = (myReplies || []).filter((r) => r.ref.parent?.parent?.path && !ownReviews.has(r.ref.parent.parent.path));
  const parents = await getAllChunked(db, elsewhere.map((r) => r.ref.parent.parent));
  out.ratingReplies = elsewhere.map((r, i) => {
    const p = parents[i]?.exists ? parents[i].data() : {};
    return { ...row(r, omit(r.data(), ['uid'])), landmarkId: p.landmarkId ?? null, landmarkName: p.landmarkName ?? null };
  });

  const otherUids = [
    ...trips.flatMap((d) => d.data().memberUids || []),
    ...projects.flatMap((d) => d.data().memberUids || []),
    ...streaks.flatMap((d) => d.data().memberIds || []),
    ...following.map((d) => d.data().followeeUid),
    ...followers.map((d) => d.data().followerUid),
  ];
  const byField = {};
  await Promise.all(
    BY_FIELD.map(async ([col, field]) => {
      if (EXPORT_SKIP[`${col}.${field}`]) return;
      byField[`${col}.${field}`] = await docsWhere(db, col, field, '==', uid);
    })
  );
  const edgeUids = [
    ...byField['friend_edges.owner'].map((d) => d.data().friend),
    ...byField['friend_requests.from'].map((d) => d.data().to),
    ...byField['friend_requests.to'].map((d) => d.data().from),
    ...byField['blocks.blockerUid'].map((d) => d.data().blockedUid),
  ];
  const person = await people(db, [...otherUids, ...edgeUids].filter((u) => u !== uid));
  const others = (list) => (list || []).filter((u) => u !== uid).map(person);
  const since = (d) => plain(d.data().createdAt ?? null);

  // Shared trips: the trip, and who else is in it as uid and username.
  const liveFixes = await getAllChunked(db, trips.map((d) => d.ref.collection('live_locations').doc(uid)));
  out.group_trips = trips.map((d, i) => {
    const x = d.data();
    const mine = liveFixes[i];
    return {
      ...row(d, omit(x, ['ownerUid', 'memberUids', 'memberNames', 'invitedUids', 'invitedNames'])),
      youOwnIt: x.ownerUid === uid,
      otherMembers: others(x.memberUids),
      ...(mine?.exists ? { yourLiveLocation: row(mine) } : {}),
    };
  });

  // Mapr: your chats in full. A chat someone else owns in a project you
  // share is theirs (its messages don't say who wrote which), so a count.
  out.mapr_chats = ownChats.map((d) => {
    const x = d.data();
    let messages = [];
    try {
      messages = JSON.parse(x.messagesJson || '[]');
    } catch {
      messages = [];
    }
    return { ...row(d, omit(x, ['messagesJson', 'memberUids', 'archivedUids', 'updatedBy'])), archived: (x.archivedUids || []).includes(uid), messages: plain(messages) };
  });
  out.mapr_chats_others_own = seenChats.filter((d) => d.data().ownerUid !== uid).length;
  out.mapr_projects = projects.map((d) => {
    const x = d.data();
    const yours = x.ownerUid === uid;
    return {
      ...row(d, yours ? omit(x, ['ownerUid', 'memberUids', 'memberNames']) : { name: x.name ?? null }),
      youOwnIt: yours,
      otherMembers: others(x.memberUids),
    };
  });

  // Streaks: the streak, your partner as uid and username, and your own
  // answers for each day (never your partner's).
  // One listing of day ids per streak, then your entry for every day in
  // getAll batches.
  out.streaks = await mapLimit(streaks, READ_LIMIT, async (d) => {
    const x = d.data();
    const days = await d.ref.collection('days').listDocuments();
    const entries = (await getAllChunked(db, days.map((day) => day.collection('entries').doc(uid)))).filter((e) => e.exists);
    return {
      ...row(d, omit(x, ['memberIds', 'memberNames'])),
      partners: others(x.memberIds),
      yourDays: entries.map((e) => ({ dayId: e.ref.parent.parent.id, ...row(e) })),
    };
  });
  out.streak_day_payouts = streakPayouts.map((d) => row(d, omit(d.data(), ['memberIds'])));
  // Who reported a landmark you added becomes a count, as on ratings.
  out.custom_landmarks = customLandmarks.map((d) => ({
    ...row(d, omit(d.data(), ['reportedBy'])),
    reportCount: Array.isArray(d.data().reportedBy) ? d.data().reportedBy.length : 0,
  }));
  out.tips = tips.map((d) => row(d));
  out.tip_reactions = tipMarks.map((d) => row(d));
  // A place page's own photo gallery (user_landmark_photos).
  out.landmark_photos = landmarkPhotos.map((d) => row(d));
  // Every photo of yours the file mentions, in one list: where it is, and
  // its link (the photo itself stays in the app's storage).
  const urls = (x) => [...(Array.isArray(x?.photoURLs) ? x.photoURLs : []), ...(typeof x?.photoURL === 'string' ? [x.photoURL] : [])];
  out.photos = [
    ...(typeof profile.photoURL === 'string' ? [{ from: 'profile', id: uid, url: profile.photoURL }] : []),
    ...checkins.flatMap((d) => urls(d.data()).map((url) => ({ from: 'checkin', id: d.id, url }))),
    ...reviews.flatMap((d) => urls(d.data()).map((url) => ({ from: 'rating', id: d.id, url }))),
    ...landmarkPhotos.flatMap((d) => urls(d.data()).map((url) => ({ from: 'landmark_photos', id: d.id, url }))),
    ...customLandmarks.flatMap((d) => (Array.isArray(d.data().images) ? d.data().images : []).map((url) => ({ from: 'custom_landmark', id: d.id, url }))),
    ...tips.flatMap((d) => (typeof d.data().photoURL === 'string' ? [{ from: 'tip', id: d.id, url: d.data().photoURL }] : [])),
  ].filter((p) => typeof p.url === 'string' && p.url);

  // People: follows, friends, requests and blocks are uid and username only.
  out.follows = {
    following: following.map((d) => ({ ...person(d.data().followeeUid), since: since(d) })),
    followers: followers.map((d) => ({ ...person(d.data().followerUid), since: since(d) })),
  };
  out.friends = byField['friend_edges.owner'].map((d) => ({ ...person(d.data().friend), since: since(d) }));
  out.friend_requests = {
    sent: byField['friend_requests.from'].map((d) => ({ to: person(d.data().to), status: d.data().status ?? null, createdAt: since(d) })),
    received: byField['friend_requests.to'].map((d) => ({ from: person(d.data().from), status: d.data().status ?? null, createdAt: since(d) })),
  };
  out.blocked = byField['blocks.blockerUid'].map((d) => ({ ...person(d.data().blockedUid), since: since(d) }));

  // The rest of the shared list, as stored.
  const PEOPLE_DONE = new Set(['friend_edges', 'friend_requests', 'blocks']);
  for (const [col, field] of BY_FIELD) {
    if (PEOPLE_DONE.has(col) || EXPORT_SKIP[`${col}.${field}`]) continue;
    out[col] = [...(out[col] || []), ...byField[`${col}.${field}`].map((d) => row(d))];
  }
  const byId = BY_ID.filter((c) => !EXPORT_SKIP[c]);
  const idSnaps = await getAllChunked(db, byId.map((c) => db.collection(c).doc(uid)));
  byId.forEach((c, i) => {
    out[c] = idSnaps[i]?.exists ? row(idSnaps[i]) : null;
  });
  await Promise.all(
    BY_ID_PREFIX.filter((c) => !EXPORT_SKIP[c]).map(async (col) => {
      const snap = await db.collection(col).where(FieldPath.documentId(), '>=', `${uid}_`).where(FieldPath.documentId(), '<', `${uid}\``).get();
      out[col] = snap.docs.map((d) => row(d));
    })
  );
  return out;
}

export const exportFileName = (now = new Date()) => `landmark-hunters-export-${now.toISOString().slice(0, 10)}.json`;

// Vercel refuses a response over 4.5 MB. A file bigger than this goes to
// Storage instead, at account_exports/{uid}/, and the app gets a signed
// link to it (owner, 2026-12-15). storage.rules lets no client read or
// write there: the link is the only way in, and it lasts 15 minutes. Each
// new big export replaces the last, and the account wipe removes the
// folder (UID_FOLDERS in ownedData.js).
export const MAX_INLINE_BYTES = 4 * 1024 * 1024;
export const LINK_TTL_MS = 15 * 60 * 1000;

export async function saveLargeExport(bucket, uid, json, filename, { now = Date.now() } = {}) {
  const prefix = `account_exports/${uid}/`;
  const [old] = await bucket.getFiles({ prefix });
  await Promise.all(old.map((f) => f.delete().catch(() => null)));
  const file = bucket.file(`${prefix}${filename}`);
  const disposition = `attachment; filename="${filename}"`;
  await file.save(json, { resumable: false, contentType: 'application/json; charset=utf-8', metadata: { cacheControl: 'no-store', contentDisposition: disposition } });
  const expires = now + LINK_TTL_MS;
  const [url] = await file.getSignedUrl({ version: 'v4', action: 'read', expires, responseDisposition: disposition, responseType: 'application/json' });
  return { url, filename, expiresAt: new Date(expires).toISOString() };
}
