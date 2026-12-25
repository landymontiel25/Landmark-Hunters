import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminAuth } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { testAccessAllowed, TEST_TAB_CLAIM } from './_lib/testAccess.js';

// The Test tab's server check (owner, 2026-12-25: only the owner and his
// dad, enforced on the server). POST {} with the signed-in account's ID
// token. Allowed (api/_lib/testAccess.js: verified email on the list):
// makes sure the account carries the custom claim `testTab: true`, merged
// into any claims it already has, and answers { allowed: true }, with
// claimGranted: true when the claim was just added (the app then refreshes
// its ID token so Firestore and Storage rules see it). Anyone else: 403
// { allowed: false }, and a testTab claim left over from before (an email
// taken off the list) is removed. The app asks once per session per
// account (src/lib/useTestAccess.js).
export const TEST_ACCESS_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };

const send = (res, code, body) => res.status(code).json(body);

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (isRateLimited(req, 'test-access', { ...TEST_ACCESS_LIMIT, id: account.uid })) {
    return send(res, 429, { error: 'Too many tries. Wait a bit, then try again.' });
  }
  const allowed = testAccessAllowed(account);
  // The claim is kept in step on a best-effort basis: without the service
  // account (or with Identity Toolkit down) the answer still stands, the
  // claim just waits for the next check.
  let claimGranted = false;
  try {
    const auth = await adminAuth();
    const claims = (await auth.getUser(account.uid))?.customClaims || {};
    if (allowed && claims[TEST_TAB_CLAIM] !== true) {
      await auth.setCustomUserClaims(account.uid, { ...claims, [TEST_TAB_CLAIM]: true });
      claimGranted = true;
    } else if (!allowed && TEST_TAB_CLAIM in claims) {
      const { [TEST_TAB_CLAIM]: _stale, ...rest } = claims;
      await auth.setCustomUserClaims(account.uid, rest);
    }
  } catch (e) {
    console.error('[test-access] claim update failed', String(e?.message || e));
  }
  if (!allowed) return send(res, 403, { allowed: false });
  return send(res, 200, { allowed: true, claimGranted });
}

export default withCors(handler);
