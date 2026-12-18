import { verifyIdToken, refuseGuest } from './_lib/verifyAuth.js';
import { isRateLimited, refundRateLimit } from './_lib/rateLimit.js';
import { adminAuth, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';

// "Sign out of all devices" (security audit attack 15, 2026-12-18):
// POST {} signs the signed-in account out everywhere, this device too.
// Settings calls it from its button (after a confirm), and a password
// change calls it right after the new password is set (then signs this
// device back in with the new password).
//
// It moves the account's validSince to now (adminAuth().revokeRefreshTokens),
// so:
//   - every refresh token stops working: no device can get a new ID token;
//   - our API refuses any ID token issued before (verifyAuth.js tokenRevoked);
//   - Firestore and Storage still accept an ID token already issued until
//     it expires, up to an hour (a Firebase limit; docs/open-work.md).
// No recent-sign-in rule: signing out can't hurt the account, and a stolen
// session that calls it only signs itself out too. Guests are refused: a
// guest signed out has no way back in, so it would lose everything.
export const SIGN_OUT_EVERYWHERE_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 };

const send = (res, code, body) => res.status(code).json(body);

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (refuseGuest(account, res)) return;
  if (isRateLimited(req, 'sign-out-everywhere', { ...SIGN_OUT_EVERYWHERE_LIMIT, id: account.uid })) {
    return send(res, 429, { error: 'Too many tries. Wait a bit, then try again.' });
  }
  try {
    const validSince = await (await adminAuth()).revokeRefreshTokens(account.uid);
    return send(res, 200, { ok: true, validSince });
  } catch (e) {
    const msg = String(e?.message || e);
    refundRateLimit(req, 'sign-out-everywhere', { id: account.uid });
    console.error('[sign-out-everywhere] failed', msg);
    if (msg.includes(SERVICE_ACCOUNT_MISSING)) return send(res, 503, { error: "Signing out everywhere isn't available right now." });
    return send(res, 500, { error: "Couldn't sign out of all devices. Try again." });
  }
}

export default withCors(handler);
