import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { isFirestoreId, send } from './_lib/tipsServer.js';
import { stampVerifiedVisit } from './_lib/verifiedVisit.js';

// "Verified visit" on a review, after the app saves one (src/lib/reviews.js
// calls this through src/lib/verifiedVisit.js, fire-and-forget).
//   POST { landmarkId }
// Stamps the caller's own review only (reviews/{uid}_{landmarkId}, uid
// from the ID token, never the body) when the caller has a verified
// check-in there (api/_lib/verifiedVisit.js). Nothing here pays anything.

export const STAMP_RATE_LIMIT = { limit: 60, windowMs: 60 * 60 * 1000 };

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (isRateLimited(req, 'review-verified-visit', { ...STAMP_RATE_LIMIT, id: account.uid })) {
    return send(res, 429, { error: 'Too many requests. Try again later.' });
  }
  const { landmarkId } = req.body || {};
  if (!isFirestoreId(landmarkId)) return send(res, 400, { error: 'landmarkId is required.' });
  try {
    const verifiedVisit = await stampVerifiedVisit(adminDb(), account.uid, landmarkId);
    return send(res, 200, { ok: true, verifiedVisit });
  } catch (e) {
    console.error('review-verified-visit failed', e?.message || e);
    return send(res, 500, { error: 'Could not check this visit.' });
  }
}

export default withCors(handler);
