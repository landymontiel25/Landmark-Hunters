import { adminDb } from './_lib/firebaseAdmin.js';
import { isBlocked, recordFailure } from './_lib/rateLimit.js';
import { verifyNotification, StoreConfigError } from './_lib/appStoreVerify.js';
import { handleNotification } from './_lib/appStore.js';

// App Store Server Notifications V2 (docs/storekit-server.md). Apple POSTs
// { signedPayload } here for renewals, failed renewals, the grace period,
// expiry, refunds and revokes; App Store Connect points both its
// Production and Sandbox URLs at this route. No sign-in: Apple's signature
// is the proof (api/_lib/appStoreVerify.js), and the transaction and
// renewal info inside are checked too.
//   400  the signature doesn't check out (Apple retries, so a real one that
//        failed on our side comes back)
//   200  verified, including ones we don't use or can't match to an
//        account, so Apple stops retrying; each notificationUUID is
//        handled once (api/_lib/appStore.js handleNotification)
//   503  APPLE_APP_ID isn't set for a Production notification; Apple retries
//   500  Firestore failed; Apple retries

// Bad signatures per IP, like the secret routes (rateLimit.js): after 20
// in 10 minutes that IP gets 429 before anything is checked.
export const NOTIFY_FAILURES = { limit: 20, windowMs: 10 * 60 * 1000 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isBlocked(req, 'app-store-notifications', NOTIFY_FAILURES)) return res.status(429).json({ error: 'Too many bad requests.' });
  const signedPayload = req.body && typeof req.body === 'object' ? req.body.signedPayload : null;
  let decoded;
  try {
    decoded = await verifyNotification(signedPayload);
  } catch (e) {
    // Not set up (APPLE_APP_ID missing for Production): 503, not counted,
    // and Apple retries once it is.
    if (e instanceof StoreConfigError) {
      console.error('app-store-notifications not set up:', e.message);
      return res.status(503).json({ error: 'not-configured' });
    }
    recordFailure(req, 'app-store-notifications', NOTIFY_FAILURES);
    console.warn(JSON.stringify({ type: 'app_store_notification', result: 'bad-signature', status: e?.status ?? null }));
    return res.status(400).json({ error: 'bad-signature' });
  }
  try {
    const out = await handleNotification(adminDb(), decoded);
    if (out.status !== 200) recordFailure(req, 'app-store-notifications', NOTIFY_FAILURES);
    console.log(JSON.stringify({ type: 'app_store_notification', notificationType: decoded.notificationType, subtype: decoded.subtype || null, ...out.body }));
    return res.status(out.status).json(out.body);
  } catch (e) {
    console.error('app-store-notifications failed', String(e?.message || e));
    return res.status(500).json({ error: 'failed' });
  }
}
