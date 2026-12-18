import { FieldValue } from 'firebase-admin/firestore';

// Moves what an old account still keeps on its PUBLIC profile (users/{uid},
// readable by anyone signed in) into the owner-only users/{uid}/private/main
// (anti-farming item 7, owner 2026-11-23). The app does the same for an
// account on its next launch (friends.js migratePrivateProfile); this one
// covers accounts that never open the app again. Run nightly.
export const PRIVATE_PROFILE_FIELDS = ['email', 'homeAddress', 'homeCoords', 'lastKnownLocation', 'pushTokens', 'notificationPrefs'];

// Pure: what to copy into the private doc and what to remove from the public one.
export function splitPrivate(pub) {
  const move = {};
  for (const k of PRIVATE_PROFILE_FIELDS) if (pub?.[k] !== undefined) move[k] = pub[k];
  if (typeof move.email === 'string') move.email = move.email.toLowerCase();
  return Object.keys(move).length ? move : null;
}

// Up to 2000 accounts a night (security audit attack 13, 2026-12-18; it was
// 400): the rules now refuse other users' reads of a users/{uid} doc that
// still has email/home/location, so the sooner these move the fewer friend
// profiles read as missing. Moves run CONCURRENCY at a time and stop at the
// time budget (the nightly job shares its 60 s with the Mapr report); what's
// left waits for the next night (or POST { action: 'private-profile-backfill' }
// to /api/admin-jobs).
export const PRIVATE_PROFILE_BACKFILL_LIMIT = 2000;
const CONCURRENCY = 25;

async function moveOne(db, uid) {
  const ref = db.collection('users').doc(uid);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const move = snap.exists ? splitPrivate(snap.data()) : null;
    if (!move) return false;
    t.set(ref.collection('private').doc('main'), { ...move, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    t.update(ref, Object.fromEntries(Object.keys(move).map((k) => [k, FieldValue.delete()])));
    return true;
  });
}

export async function backfillPrivateProfiles(db, { limit = PRIVATE_PROFILE_BACKFILL_LIMIT, timeBudgetMs = 25_000, now = () => Date.now() } = {}) {
  const deadline = now() + timeBudgetMs;
  // One query per field: Firestore returns only docs that have it (orderBy).
  const ids = new Set();
  for (const k of PRIVATE_PROFILE_FIELDS) {
    const snap = await db.collection('users').orderBy(k).limit(limit).select().get().catch(() => null);
    for (const d of snap?.docs || []) ids.add(d.id);
  }
  const queue = [...ids].slice(0, limit);
  let moved = 0;
  let failed = 0;
  let stoppedEarly = false;
  for (let i = 0; i < queue.length; i += CONCURRENCY) {
    if (now() >= deadline) {
      stoppedEarly = true;
      break;
    }
    const results = await Promise.allSettled(queue.slice(i, i + CONCURRENCY).map((uid) => moveOne(db, uid)));
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) moved += 1;
      else if (r.status === 'rejected') failed += 1;
    }
  }
  return { checked: ids.size, moved, failed, stoppedEarly };
}
