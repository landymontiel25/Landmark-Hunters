import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';

// One AI photo check at a time per payout (security pass, attack 6,
// 2026-12-18). The photo routes used to check who could be paid, run the
// paid AI photo check, and only then pay in a transaction, so 100 calls at
// once could each start an AI check (and each slip under a daily limit
// before any of them paid). Now each caller first RESERVES the payout in a
// transaction: a claim doc, photo_check_claims/{kind}_{payout id} (the same
// id the payout ledger uses), plus the daily slot when the route has a
// daily cap. Only the caller whose transaction wrote the claim runs the AI
// check; everyone else gets 'in-progress' (or 'already' once it paid).
//
//   pending  a caller holds it and is checking now
//   failed   the check said no or couldn't run; the daily slot went back,
//            and the next call may take it again
//   done     paid (or, for an offline check-in, saved); never again
//
// A pending claim older than PHOTO_CLAIM_STALE_MS (the caller crashed or
// timed out) can be taken over. A claim holds at most one daily slot and
// carries it over on a takeover, so a slot is never counted twice.
// Server only: no rule in firestore.rules matches the collection.
export const PHOTO_CLAIM_STALE_MS = 2 * 60 * 1000;
export const PHOTO_CLAIMS = 'photo_check_claims';
export const IN_PROGRESS_WHY = "This photo's already being checked. Give it a minute, then try again.";

const refOf = (db, path) => {
  const i = path.indexOf('/');
  return db.collection(path.slice(0, i)).doc(path.slice(i + 1));
};

export const photoClaimRef = (db, kind, id) => db.collection(PHOTO_CLAIMS).doc(`${kind}_${id}`);

// Reserves the AI check for one payout. slot: { ref, limit, data } holds one
// count on a daily counter doc (`count`), refused at `limit` (null: counted,
// never refused). Answers { ok: true, ref, token } for the caller who runs
// the check, else { ok: false, reason: 'already' | 'in-progress' | 'limit' }.
// reopen: the caller found what a done claim made is gone (an offline
// check-in deleted since), so the claim is taken again, keeping its slot.
export async function reservePhotoCheck(db, { kind, id, uid, slot = null, nowMs = Date.now(), reopen = false }) {
  const ref = photoClaimRef(db, kind, id);
  const token = randomUUID();
  try {
    return await db.runTransaction(async (t) => {
      const cur = await t.get(ref);
      const slotSnap = slot ? await t.get(slot.ref) : null;
      const old = cur.exists ? cur.data() : null;
      if (old?.status === 'done' && !reopen) return { ok: false, reason: 'already' };
      if (old?.status === 'pending' && nowMs - (Number(old.atMs) || 0) < PHOTO_CLAIM_STALE_MS) return { ok: false, reason: 'in-progress' };
      // A stale pending (or reopened done) claim still holds its slot; a
      // failed one gave it back.
      const held = old?.status === 'pending' || old?.status === 'done' ? old.slot || null : null;
      const same = !!slot && held === slot.ref.path;
      if (slot && slot.limit != null) {
        const count = Number(slotSnap.data()?.count) || 0;
        if (count - (same ? 1 : 0) >= slot.limit) return { ok: false, reason: 'limit' };
      }
      if (held && !same) t.set(refOf(db, held), { count: FieldValue.increment(-1) }, { merge: true });
      if (slot && !same) t.set(slot.ref, { ...(slot.data || {}), count: FieldValue.increment(1) }, { merge: true });
      const data = { userId: uid, kind, key: id, status: 'pending', token, atMs: nowMs, slot: slot ? slot.ref.path : null, tries: (Number(old?.tries) || 0) + 1 };
      if (old) t.set(ref, data);
      else t.create(ref, data);
      return { ok: true, ref, token };
    });
  } catch (e) {
    // Another caller created the claim between our read and our write.
    if (e?.code === 6 || e?.code === 'already-exists' || /already exists/i.test(String(e?.message))) return { ok: false, reason: 'in-progress' };
    throw e;
  }
}

// In the paying transaction: whether this caller still holds its claim (a
// stale takeover moves it to someone else). Read it with t.get(claim.ref).
export const holdsClaim = (snap, claim) => !!snap?.exists && snap.data().token === claim.token && snap.data().status === 'pending';

// In the paying transaction, after holdsClaim: the claim is used up. The
// daily slot it held stays counted (it is now the payout's).
export function finishClaim(t, claim, snap) {
  t.set(claim.ref, { ...snap.data(), status: 'done', doneAtMs: Date.now() });
}

// The check said no, couldn't run, or nothing paid: the claim is open again
// and its daily slot goes back. A no-op when someone else holds it now.
export async function releasePhotoCheck(db, claim) {
  await db.runTransaction(async (t) => {
    const snap = await t.get(claim.ref);
    if (!holdsClaim(snap, claim)) return;
    const d = snap.data();
    if (d.slot) t.set(refOf(db, d.slot), { count: FieldValue.increment(-1) }, { merge: true });
    t.set(claim.ref, { ...d, status: 'failed', slot: null, failedAtMs: Date.now() });
  });
}

// A refused reservation, as the photo routes answer it.
export const claimRefusal = (r, limitReason) =>
  r.reason === 'limit' ? { awarded: 0, reason: limitReason } : r.reason === 'already' ? { awarded: 0, reason: 'already' } : { awarded: 0, reason: 'in-progress', why: IN_PROGRESS_WHY };
