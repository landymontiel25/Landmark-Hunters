import { FieldValue, FieldPath } from 'firebase-admin/firestore';
import { deleteMyFollows } from './follows.js';
import { deleteMine as deleteMyTips } from '../post-tip.js';
import { BY_ID, BY_FIELD, BY_ID_PREFIX, PHOTO_FOLDERS, UID_FOLDERS } from './ownedData.js';

// Everything an account owns, removed on the server when the account is
// deleted (owner, 2026-11-23, App Store rule 5.1.1(v)). The app's own wipe
// (src/lib/accountDeletion.js) can't do all of it: Mapr chats are permanent
// to every client (firestore.rules refuses a delete), and many docs are
// server-only. Two callers:
//   api/account.js         the app, during Delete Account, signed in
//   sweepDeletedAccounts   the nightly job, for accounts deleted any other
//                          way (the Firebase console)
//
// What isn't an account's to remove, and why: NOT_OWNED in ownedData.js.
// Kept on purpose: check-ins, scrubbed of name, photos and location (they
// hold leaderboard history for everyone else), referral_phones and
// photo_hashes (anti-fraud, hashes only), and chats other people own.
// A guest's check-ins (deleteCheckins, api/account.js; owner 2026-12-03)
// are deleted instead: a guest was never on a leaderboard.

const CHUNK = 400;
// What to remove: the list shared with the data export (ownedData.js).
export { OWNED_DATA } from './ownedData.js';

async function deleteRefs(db, refs) {
  for (let i = 0; i < refs.length; i += CHUNK) {
    const batch = db.batch();
    refs.slice(i, i + CHUNK).forEach((r) => batch.delete(r));
    await batch.commit();
  }
  return refs.length;
}

const docsWhere = async (db, col, field, op, value) => (await db.collection(col).where(field, op, value).get()).docs;

/** Removes everything `uid` owns. Returns counts per step and any errors. */
export async function wipeAccountData(db, uid, { bucket = null, tips = deleteMyTips, follows = deleteMyFollows, deleteCheckins = false } = {}) {
  if (!uid || typeof uid !== 'string') throw new Error('uid required');
  const out = { removed: {}, errors: [] };
  const step = async (name, fn) => {
    try {
      out.removed[name] = await fn();
    } catch (e) {
      out.errors.push(`${name}: ${e?.message || e}`);
    }
  };

  await step('tips', async () => {
    const [status, body] = await tips(db, { uid });
    if (status !== 200) throw new Error(body?.error || `tips ${status}`);
    return body.tips || 0;
  });
  await step('follows', () => follows(db, uid).then(() => 1));

  // Mapr: your chats go (permanent to clients, not to the server). Projects
  // you own go, and other people's chats in them go back to their owners.
  // Projects you joined drop you, and so do their chats.
  await step('mapr_chats', async () => deleteRefs(db, (await docsWhere(db, 'mapr_chats', 'ownerUid', '==', uid)).map((d) => d.ref)));
  await step('mapr_projects', async () => {
    let n = 0;
    for (const p of await docsWhere(db, 'mapr_projects', 'memberUids', 'array-contains', uid)) {
      const project = p.data();
      const chats = (await docsWhere(db, 'mapr_chats', 'projectId', '==', p.id)).filter((c) => c.data().ownerUid !== uid);
      const batch = db.batch();
      if (project.ownerUid === uid) {
        chats.forEach((c) => batch.update(c.ref, { projectId: null, memberUids: [c.data().ownerUid] }));
        batch.delete(p.ref);
      } else {
        const memberUids = (project.memberUids || []).filter((m) => m !== uid);
        batch.update(p.ref, { memberUids, [`memberNames.${uid}`]: FieldValue.delete() });
        chats.forEach((c) => batch.update(c.ref, { memberUids, archivedUids: FieldValue.arrayRemove(uid) }));
      }
      await batch.commit();
      n++;
    }
    return n;
  });

  // Reviews, their replies and photos.
  const photoUrls = [];
  await step('reviews', async () => {
    const reviews = await docsWhere(db, 'reviews', 'userId', '==', uid);
    for (const d of reviews) {
      const { photoURLs, photoURL } = d.data();
      photoUrls.push(...(photoURLs?.length ? photoURLs : photoURL ? [photoURL] : []));
      await db.recursiveDelete(d.ref);
    }
    return reviews.length;
  });
  // Your replies on other people's ratings (the replies.uid collection
  // group index, firestore.indexes.json; the export reads them the same way).
  await step('replies', async () => deleteRefs(db, (await db.collectionGroup('replies').where('uid', '==', uid).get()).docs.map((d) => d.ref)));

  // A guest's check-ins: deleted with their proof docs (see above).
  if (deleteCheckins) {
    await step('checkins_deleted', async () => {
      const checkins = await docsWhere(db, 'checkins', 'userId', '==', uid);
      for (const d of checkins) {
        const x = d.data();
        photoUrls.push(...(x.photoURL ? [x.photoURL] : []), ...(Array.isArray(x.photoURLs) ? x.photoURLs : []));
        await db.recursiveDelete(d.ref);
      }
      return checkins.length;
    });
  }
  // Check-ins: scrubbed, never deleted (see above). The proof doc holds the
  // raw GPS fix, so it goes.
  else await step('checkins_scrubbed', async () => {
    const checkins = await docsWhere(db, 'checkins', 'userId', '==', uid);
    for (const d of checkins) {
      const x = d.data();
      photoUrls.push(...(x.photoURL ? [x.photoURL] : []), ...(Array.isArray(x.photoURLs) ? x.photoURLs : []));
      await d.ref.update({
        userName: 'Deleted User',
        photoURL: null,
        photoURLs: [],
        distanceMeters: FieldValue.delete(),
        gpsAccuracyMeters: FieldValue.delete(),
        presence: FieldValue.delete(),
      });
      await deleteRefs(db, (await d.ref.collection('proof').listDocuments()));
    }
    return checkins.length;
  });

  await step('landmark_photos', async () => {
    const saved = await docsWhere(db, 'user_landmark_photos', 'userId', '==', uid);
    for (const d of saved) {
      photoUrls.push(...(Array.isArray(d.data().photoURLs) ? d.data().photoURLs : []));
      await db.recursiveDelete(d.ref);
    }
    return saved.length;
  });

  // Streaks you're in: solo ones and dual ones (the pair's streak ends).
  await step('streaks', async () => {
    const streaks = await docsWhere(db, 'streaks', 'memberIds', 'array-contains', uid);
    for (const d of streaks) await db.recursiveDelete(d.ref);
    return streaks.length;
  });
  // Their once-per-day payout ledger (streakPayouts.js), kept through resets
  // and leaves, goes with them: a deleted account's uid never streaks again.
  await step('streak_day_payouts', async () => deleteRefs(db, (await docsWhere(db, 'streak_day_payouts', 'memberIds', 'array-contains', uid)).map((d) => d.ref)));
  // Group trips: yours go with everything in them. One you joined drops
  // you and your shared live location; one you were invited to drops the
  // invite.
  await step('group_trips', async () => {
    const trips = await docsWhere(db, 'group_trips', 'memberUids', 'array-contains', uid);
    for (const d of trips) {
      if (d.data().ownerUid === uid) await db.recursiveDelete(d.ref);
      else {
        await d.ref.collection('live_locations').doc(uid).delete();
        await d.ref.update({ memberUids: FieldValue.arrayRemove(uid), [`memberNames.${uid}`]: FieldValue.delete() });
      }
    }
    const invited = (await docsWhere(db, 'group_trips', 'invitedUids', 'array-contains', uid)).filter((d) => !trips.some((t) => t.id === d.id));
    for (const d of invited) await d.ref.update({ invitedUids: FieldValue.arrayRemove(uid), [`invitedNames.${uid}`]: FieldValue.delete() });
    return trips.length + invited.length;
  });
  // My Places other people shared with you (their sharedWith): you come
  // off each list (the sharedWith collection group index,
  // firestore.indexes.json). Your own places go with users/{uid} below.
  await step('private_places_shared', async () => {
    const shared = (await db.collectionGroup('private_places').where('sharedWith', 'array-contains', uid).get()).docs;
    for (const d of shared) await d.ref.update({ sharedWith: FieldValue.arrayRemove(uid), tripSharedWith: FieldValue.arrayRemove(uid) });
    return shared.length;
  });
  await step('custom_landmarks', async () => {
    const mine = await docsWhere(db, 'custom_landmarks', 'createdBy', '==', uid);
    for (const d of mine) photoUrls.push(...(Array.isArray(d.data().images) ? d.data().images : []));
    return deleteRefs(db, mine.map((d) => d.ref));
  });

  for (const [col, field] of BY_FIELD) {
    await step(`${col}.${field}`, async () => deleteRefs(db, (await docsWhere(db, col, field, '==', uid)).map((d) => d.ref)));
  }
  for (const col of BY_ID_PREFIX) {
    await step(col, async () => {
      const snap = await db.collection(col).where(FieldPath.documentId(), '>=', `${uid}_`).where(FieldPath.documentId(), '<', `${uid}\``).get();
      return deleteRefs(db, snap.docs.map((d) => d.ref));
    });
  }
  await step('by_id', async () => deleteRefs(db, BY_ID.map((c) => db.collection(c).doc(uid))));

  // The profile last: its username, then users/{uid} with every
  // subcollection at every depth (private, favorites, place_scores,
  // open_days, taste_history, private_places and their visits, ...).
  await step('users', async () => {
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    const username = snap.exists ? snap.data().username : null;
    if (username) {
      const nameRef = db.collection('usernames').doc(username);
      const nameDoc = await nameRef.get();
      if (nameDoc.exists && nameDoc.data().uid === uid) await nameRef.delete();
    }
    await db.recursiveDelete(userRef);
    return 1;
  });

  // Files: the profile picture, every photo named for this account, its
  // own folders (a big data export), and any photo URL the docs above
  // pointed at.
  if (bucket) {
    await step('storage', async () => {
      let n = 0;
      const del = async (file) => {
        try {
          await file.delete();
          n++;
        } catch (e) {
          if (e?.code !== 404) throw e;
        }
      };
      await del(bucket.file(`avatars/${uid}.jpg`));
      for (const folder of PHOTO_FOLDERS) {
        const [files] = await bucket.getFiles({ prefix: `${folder}/`, matchGlob: `${folder}/*/${uid}{.jpg,_*.jpg}` });
        for (const f of files) await del(f);
      }
      for (const folder of UID_FOLDERS) {
        const [files] = await bucket.getFiles({ prefix: `${folder}/${uid}/` });
        for (const f of files) await del(f);
      }
      for (const url of photoUrls) {
        const path = storagePath(url, bucket.name);
        if (path) await del(bucket.file(path));
      }
      return n;
    });
  }
  return out;
}

// A Firebase download URL (or gs:// path) in this bucket -> its object path.
export function storagePath(url, bucketName) {
  if (typeof url !== 'string') return null;
  const m = url.match(/\/v0\/b\/([^/]+)\/o\/([^?]+)/);
  if (m && m[1] === bucketName) return decodeURIComponent(m[2]);
  const g = url.match(/^gs:\/\/([^/]+)\/(.+)$/);
  return g && g[1] === bucketName ? g[2] : null;
}

// The nightly backstop: accounts deleted without the app (the console)
// still own chats and a profile. Every uid that owns a chat or a users doc
// and has no Auth account any more is wiped, at most `max` a night.
export async function sweepDeletedAccounts(db, auth, { bucket = null, max = 25, wipe = wipeAccountData } = {}) {
  const [chats, users] = await Promise.all([db.collection('mapr_chats').select('ownerUid').get(), db.collection('users').select().get()]);
  const uids = [...new Set([...chats.docs.map((d) => d.data().ownerUid), ...users.docs.map((d) => d.id)].filter((u) => typeof u === 'string' && u))];
  const gone = [];
  for (let i = 0; i < uids.length && gone.length < max; i += 100) {
    const chunk = uids.slice(i, i + 100);
    // A failed lookup skips the chunk: never wipe on a guess.
    const { users: found } = await auth.getUsers(chunk.map((uid) => ({ uid })));
    // A lookup that finds nobody in a full chunk is far more likely broken
    // than a hundred deletions: stop.
    if (chunk.length >= 20 && !found.length) return { checked: uids.length, wiped: 0, aborted: 'lookup found no accounts' };
    const live = new Set(found.map((u) => u.uid));
    gone.push(...chunk.filter((u) => !live.has(u)));
  }
  if (uids.length >= 30 && gone.length > uids.length / 3) return { checked: uids.length, wiped: 0, aborted: 'too many missing accounts' };
  const wiped = [];
  for (const uid of gone.slice(0, max)) {
    const r = await wipe(db, uid, { bucket });
    wiped.push({ errors: r.errors.length });
  }
  return { checked: uids.length, wiped: wiped.length, withErrors: wiped.filter((w) => w.errors).length };
}
