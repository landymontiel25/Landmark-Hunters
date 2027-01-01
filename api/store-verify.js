import { verifyIdToken } from './_lib/verifyAuth.js';
import { appCheckGate } from './_lib/appCheck.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { verifyAndRecord, StoreRequestError } from './_lib/appStore.js';
import { entitlementView } from './_lib/entitlements.js';

// The phone's App Store purchases, checked on the server
// (docs/storekit-server.md). After a purchase the app sends that
// transaction's signed JWS; a restore sends every one it has. Each is
// checked against Apple's certificates (api/_lib/appStoreVerify.js), then
// written to entitlements/{uid} (api/_lib/appStore.js), which is what Pro
// is from then on, on any phone the account signs in on.
//
// POST { jws: string | string[], tripId?: string, tripEndsAt?: number }
//   200 { entitlement }  (api/_lib/entitlements.js entitlementView)
//   400 bad signature, wrong app, a product that isn't ours
//   403 bought for a different account (appAccountToken)
//   503 not set up (APPLE_APP_ID missing for a Production purchase)
// Guests may buy too. Signing up links the guest's anonymous account, so
// the uid and the purchase stay. A purchase made with an appAccountToken is
// bound to the uid it was made on: a guest who instead signs in to a
// different, existing account gets 403 restoring it there (not supported;
// docs/storekit-server.md).

export const STORE_VERIFY_RATE_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
const MAX_JWS = 50;
const send = (res, code, body) => res.status(code).json(body);

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!(await appCheckGate(req, res, 'store-verify'))) return;
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (isRateLimited(req, 'store-verify', { ...STORE_VERIFY_RATE_LIMIT, id: account.uid })) return send(res, 429, { error: 'Too many requests. Try again in a few minutes.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : null) || {};
  const { jws } = body;
  const list = Array.isArray(jws) ? jws : [jws];
  if (!list.length || list.length > MAX_JWS || !list.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 20000)) {
    return send(res, 400, { error: 'jws must be a signed transaction or a list of them.' });
  }
  if (body.tripId != null && (typeof body.tripId !== 'string' || !body.tripId || body.tripId.length > 200)) return send(res, 400, { error: 'tripId must be a short string.' });
  if (body.tripEndsAt != null && !Number.isFinite(body.tripEndsAt)) return send(res, 400, { error: 'tripEndsAt must be a time in ms.' });
  try {
    const doc = await verifyAndRecord(adminDb(), account.uid, { jws, tripId: body.tripId ?? null, tripEndsAt: body.tripEndsAt ?? null });
    return send(res, 200, { entitlement: entitlementView(doc) });
  } catch (e) {
    if (e instanceof StoreRequestError) {
      if (e.code === 503) console.error('store-verify not set up:', e.message);
      return send(res, e.code, { error: e.code === 503 ? "Purchases can't be checked right now. Try again later." : e.message });
    }
    console.error('store-verify failed', e);
    return send(res, 500, { error: "Couldn't check this purchase. Try again." });
  }
}

export default withCors(handler);
