import { createHash } from 'node:crypto';
import { wipeAccountData } from './accountWipe.js';

// Account deletion by email request (owner, 2026-12-31): someone who can't
// sign in writes to support from the account's email, and the owner deletes
// it from the admin dashboard's Tools page (api/admin-jobs.js action
// 'delete-account-on-request'). It runs the same wipe as Delete Account in
// the app (accountWipe.js, as api/account.js does), then deletes the
// sign-in. Steps for the owner: docs/account-deletion-requests.md.
//
// Guards:
//   - `confirm` must be typed exactly as `target` (the email or uid), so
//     a slip of the hand can't erase the wrong account.
//   - `reason` is required (what the request was, for the audit).
//   - The admin's own account (admin_pointer/current) is refused. With no
//     admin pointer (or one with no uid) nothing is deleted: the job can't
//     tell the admin's account apart, and the audit would have no admin.
//   - A wipe with errors leaves the sign-in, so the job can be run again
//     (the same rule as api/account.js).
// Every run that reaches the wipe writes an audit record to
// AUDIT_COLLECTION (server only: firestore.rules has no rule for it, so no
// client reads or writes it): the admin's uid, a hash of the deleted uid
// (never the uid or email), the time, the reason and the outcome.
// The reply is a summary (counts and statuses), never the account's data.

export const AUDIT_COLLECTION = 'account_deletion_audit';
export const REASON_MAX = 500;

// A one-way hash of the uid: a later request for the same account can be
// matched to its record without the record naming the account.
export const uidHash = (uid) => createHash('sha256').update(`lh-account-delete:${uid}`).digest('hex');

const bad = (error) => ({ status: 400, body: { error } });

/**
 * Deletes one account on request. `auth` is the Admin SDK Auth, `wipe` the
 * account wipe (injectable for tests). Returns { status, body }.
 */
export async function deleteAccountOnRequest(db, auth, { target, confirm, reason } = {}, { bucket = null, wipe = wipeAccountData, now = Date.now() } = {}) {
  const t = typeof target === 'string' ? target.trim() : '';
  if (!t || t.length > 254) return bad('Enter the email or uid of the account to delete.');
  if (typeof confirm !== 'string' || confirm.trim() !== t) return bad('Type the email or uid again, exactly, to confirm.');
  const why = typeof reason === 'string' ? reason.trim() : '';
  if (!why) return bad('Say why (for example: email request, date).');
  if (why.length > REASON_MAX) return bad(`Keep the reason under ${REASON_MAX} characters.`);

  let user;
  try {
    user = t.includes('@') ? await auth.getUserByEmail(t.toLowerCase()) : await auth.getUser(t);
  } catch (e) {
    if (['auth/invalid-email', 'auth/invalid-uid'].includes(e?.code)) return bad("That isn't an email or uid.");
    if (e?.code === 'auth/user-not-found') return { status: 404, body: { error: 'No account has that email or uid. Nothing was deleted.' } };
    throw e;
  }

  const pointer = await db.collection('admin_pointer').doc('current').get();
  const adminUid = pointer.exists && typeof pointer.data()?.uid === 'string' && pointer.data().uid ? pointer.data().uid : null;
  if (!adminUid) return { status: 409, body: { error: 'The admin pointer (admin_pointer/current) has no uid, so nothing was deleted. Open the app signed in as the admin once, then try again.' } };
  if (user.uid === adminUid) return { status: 409, body: { error: "That's the admin's own account. Delete it from the app instead." } };

  // A guest (no sign-in method) never reached a leaderboard: its check-ins
  // are deleted, not scrubbed, as api/account.js does for a guest.
  const guest = !user.providerData?.length && !user.email;
  const record = (fields) =>
    db.collection(AUDIT_COLLECTION).add({
      adminUid,
      via: 'admin-dashboard',
      targetUidHash: uidHash(user.uid),
      lookedUpBy: t.includes('@') ? 'email' : 'uid',
      guest,
      reason: why,
      ...fields,
      at: new Date(now),
    });
  let out;
  try {
    out = await wipe(db, user.uid, { bucket, deleteCheckins: guest });
  } catch (e) {
    // The wipe stopped part way: the sign-in stays (run it again), and the
    // audit still says it was tried.
    console.error('[admin-delete] wipe threw', e?.message || e);
    const audit = await record({ outcome: 'error', failedSteps: null });
    return { status: 500, body: { ok: false, failed: null, authDeleted: false, auditId: audit.id, error: 'The wipe stopped with an error; the sign-in was kept. Run it again.' } };
  }
  const failed = out.errors.length;
  let authDeleted = false;
  let authError = false;
  if (!failed) {
    try {
      await auth.deleteUser(user.uid);
      authDeleted = true;
    } catch (e) {
      authError = true;
      console.error('[admin-delete] sign-in delete failed', e?.message || e);
    }
  } else {
    console.error('[admin-delete] wipe: some steps failed', out.errors);
  }

  const outcome = authDeleted ? 'deleted' : failed ? 'wipe-errors' : 'sign-in-not-deleted';
  const audit = await record({ outcome, failedSteps: failed });

  const summary = { failed, authDeleted, auditId: audit.id };
  if (authDeleted) return { status: 200, body: { ok: true, ...summary } };
  if (authError) return { status: 500, body: { ok: false, ...summary, error: 'The data is gone but the sign-in could not be deleted. Run it again.' } };
  return { status: 500, body: { ok: false, ...summary, error: `${failed} wipe step(s) failed; the sign-in was kept. Run it again.` } };
}
