import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb, adminBucket, adminAuth } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { wipeAccountData } from './_lib/accountWipe.js';

// Account deletion, server side (owner, 2026-11-23, App Store rule
// 5.1.1(v)): POST { action: 'wipe' } removes everything the signed-in
// account owns (api/_lib/accountWipe.js), Mapr chats included. The app
// calls it from Delete Account right after asking for the password again,
// then deletes the sign-in itself. A sign-in older than 10 minutes is
// refused, so a token lifted from a device can't erase an account.
//
// A guest (anonymous account, before sign-up; owner, 2026-12-03) deletes
// without that rule: it has nothing to sign in with again. Its check-ins
// are deleted, not scrubbed (it was never on a board), and once its data
// is all gone the server deletes its sign-in too (authDeleted: true). A
// wipe with errors leaves the sign-in so the app can try again.
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

const send = (res, code, body) => res.status(code).json(body);

// auth_time (seconds) from a token Identity Toolkit has just accepted.
export function signInAgeMs(req, now = Date.now()) {
  try {
    const token = (req.headers.authorization || '').slice(7);
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return Number.isFinite(claims.auth_time) ? now - claims.auth_time * 1000 : Infinity;
  } catch {
    return Infinity;
  }
}

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : null) || {};
  if (body.action !== 'wipe') return send(res, 400, { error: 'Unknown action.' });
  // A guest (anonymous, before sign-up) has no password or Google account
  // to sign in with again, so it can't meet the recent-sign-in rule; its
  // own data is all a guest's token can erase.
  if (account.isAnonymous !== true && signInAgeMs(req) > RECENT_SIGN_IN_MS) {
    return send(res, 403, { error: 'Enter your password again, then delete your account.', code: 'recent-sign-in' });
  }
  if (isRateLimited(req, 'account-wipe', { limit: 5, windowMs: 60 * 60 * 1000, id: account.uid })) {
    return send(res, 429, { error: 'Too many requests. Try again later.' });
  }
  const guest = account.isAnonymous === true;
  try {
    const out = await wipeAccountData(adminDb(), account.uid, { bucket: await adminBucket(), deleteCheckins: guest });
    if (out.errors.length) {
      console.error('[account] wipe: some steps failed', out.errors);
      return send(res, 500, { ok: false, failed: out.errors.length, error: "Couldn't delete all your data. Try again." });
    }
    if (!guest) return send(res, 200, { ok: true, failed: 0 });
    // The wipe takes a while: look the account up again (same lookup as
    // above) and delete the sign-in only if it is still a guest. Linked in
    // the meantime, or a failed lookup: the sign-in stays (the app deletes
    // it itself when authDeleted is false).
    const now = await verifyIdToken(req);
    if (!now || now.uid !== account.uid || now.isAnonymous !== true) {
      return send(res, 200, { ok: true, failed: 0, authDeleted: false });
    }
    try {
      await (await adminAuth()).deleteUser(account.uid);
    } catch (e) {
      console.error('[account] guest sign-in delete failed', e?.message || e);
      return send(res, 500, { ok: false, failed: 0, authDeleted: false, error: "Couldn't finish deleting your account. Try again." });
    }
    return send(res, 200, { ok: true, failed: 0, authDeleted: true });
  } catch (e) {
    console.error('[account] wipe failed', e?.message || e);
    return send(res, 500, { error: "Couldn't delete your data. Try again." });
  }
}

export default withCors(handler);
